import crypto from "crypto";
import { NextRequest } from "next/server";
import { BOT_CONFIG, isAdminUser } from "@/lib/config";
import { createSupabaseAdmin } from "@/lib/supabase";

export const ADMIN_COOKIE_NAME = "wonde_admin_session";
const SESSION_MAX_AGE_SEC = 7 * 24 * 60 * 60; // 7 days
const SYSTEM_PASSWORD_TID = "__WONDE_ADMIN_PW_V1__";

export function getAdminPassword(): string {
  return (
    process.env.ADMIN_PASSWORD ||
    process.env.ADMIN_PIN ||
    "wonde2026"
  ).trim();
}

export function safeEqualStrings(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

export function hashAdminPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 32).toString("hex");
  return `scrypt$${salt}$${derived}`;
}

export function verifyPasswordHash(password: string, stored: string): boolean {
  const parts = stored.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const [, salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 32);
    const expected = Buffer.from(expectedHex, "hex");
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export async function getStoredAdminPasswordHash(): Promise<string | null> {
  try {
    const supabase = createSupabaseAdmin();

    // 1. Check dedicated admin_settings table if present
    const { data: settingRow, error: settingErr } = await supabase
      .from("admin_settings")
      .select("value")
      .eq("key", "admin_password_hash")
      .maybeSingle();

    if (!settingErr && settingRow?.value) {
      return String(settingRow.value);
    }

    // 2. Fallback: reserved hidden system row in payments table (zero-migration persistent storage)
    const { data: sysRow } = await supabase
      .from("payments")
      .select("payer_name")
      .eq("transaction_id", SYSTEM_PASSWORD_TID)
      .maybeSingle();

    if (sysRow?.payer_name && String(sysRow.payer_name).startsWith("scrypt$")) {
      return String(sysRow.payer_name);
    }
  } catch {
    // Ignore DB errors and fall back to env/default password
  }
  return null;
}

export async function saveStoredAdminPasswordHash(
  hash: string
): Promise<{ ok: boolean; error?: string }> {
  try {
    const supabase = createSupabaseAdmin();

    // Try admin_settings table first
    const { error: settingErr } = await supabase.from("admin_settings").upsert(
      {
        key: "admin_password_hash",
        value: hash,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "key" }
    );

    if (!settingErr) {
      return { ok: true };
    }

    // Fallback to reserved system row in payments table
    const { error: payErr } = await supabase.from("payments").upsert(
      {
        user_id: null,
        payer_name: hash,
        phone: "SYSTEM",
        transaction_id: SYSTEM_PASSWORD_TID,
        amount: 0,
        bank: "SYSTEM",
        status: "system",
      },
      { onConflict: "transaction_id" }
    );

    if (payErr) {
      return { ok: false, error: payErr.message };
    }
    return { ok: true };
  } catch (err: any) {
    return { ok: false, error: err?.message || "Failed to persist password" };
  }
}

export async function verifyAdminPassword(candidate: string): Promise<boolean> {
  const trimmed = candidate.trim();
  if (!trimmed) return false;

  const storedHash = await getStoredAdminPasswordHash();
  if (storedHash) {
    return verifyPasswordHash(trimmed, storedHash);
  }
  return safeEqualStrings(trimmed, getAdminPassword());
}

function getSigningSecret(): string {
  return (
    process.env.ADMIN_SESSION_SECRET ||
    process.env.TELEGRAM_WEBHOOK_SECRET ||
    `${BOT_CONFIG.botToken}:${getAdminPassword()}`
  );
}

export function createSessionToken(subject = "admin"): string {
  const exp = Math.floor(Date.now() / 1000) + SESSION_MAX_AGE_SEC;
  const payload = Buffer.from(JSON.stringify({ sub: subject, exp })).toString("base64url");
  const sig = crypto
    .createHmac("sha256", getSigningSecret())
    .update(payload)
    .digest("base64url");
  return `${payload}.${sig}`;
}

export function verifySessionToken(token?: string | null): boolean {
  if (!token || !token.includes(".")) return false;
  const [payload, sig] = token.split(".", 2);
  if (!payload || !sig) return false;

  const expectedSig = crypto
    .createHmac("sha256", getSigningSecret())
    .update(payload)
    .digest("base64url");

  try {
    const a = Buffer.from(sig);
    const b = Buffer.from(expectedSig);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return false;
    }
    const decoded = JSON.parse(Buffer.from(payload, "base64url").toString("utf-8"));
    if (!decoded?.exp || Number(decoded.exp) < Math.floor(Date.now() / 1000)) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function verifyTelegramWebAppInitData(initData: string): { valid: boolean; userId?: number } {
  if (!initData || !BOT_CONFIG.botToken) return { valid: false };
  try {
    const params = new URLSearchParams(initData);
    const hash = params.get("hash");
    if (!hash) return { valid: false };

    params.delete("hash");
    const entries = Array.from(params.entries()).sort(([a], [b]) => a.localeCompare(b));
    const dataCheckString = entries.map(([k, v]) => `${k}=${v}`).join("\n");

    const secretKey = crypto
      .createHmac("sha256", "WebAppData")
      .update(BOT_CONFIG.botToken)
      .digest();

    const calculatedHash = crypto
      .createHmac("sha256", secretKey)
      .update(dataCheckString)
      .digest("hex");

    const a = Buffer.from(hash, "hex");
    const b = Buffer.from(calculatedHash, "hex");
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return { valid: false };
    }

    const userStr = params.get("user");
    const userObj = userStr ? JSON.parse(userStr) : null;
    const uid = Number(userObj?.id);
    if (!uid || !isAdminUser(uid)) {
      return { valid: false };
    }

    return { valid: true, userId: uid };
  } catch {
    return { valid: false };
  }
}

export function isAuthorizedAdminRequest(req: NextRequest): boolean {
  const cookieToken = req.cookies.get(ADMIN_COOKIE_NAME)?.value;
  return verifySessionToken(cookieToken);
}
