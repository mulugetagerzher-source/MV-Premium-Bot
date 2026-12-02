import crypto from "crypto";
import { NextRequest } from "next/server";
import { BOT_CONFIG, isAdminUser } from "@/lib/config";

export const ADMIN_COOKIE_NAME = "wonde_admin_session";
const SESSION_MAX_AGE_SEC = 7 * 24 * 60 * 60; // 7 days

export function getAdminPassword(): string {
  return (
    process.env.ADMIN_PASSWORD ||
    process.env.ADMIN_PIN ||
    "wonde2026"
  ).trim();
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
