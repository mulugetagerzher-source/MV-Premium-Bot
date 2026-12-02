import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  ADMIN_COOKIE_NAME,
  createSessionToken,
  getAdminPassword,
  isAuthorizedAdminRequest,
  verifyTelegramWebAppInitData,
} from "@/lib/adminAuth";

export const dynamic = "force-dynamic";

function safeCompare(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

export async function GET(req: NextRequest) {
  const authenticated = isAuthorizedAdminRequest(req);
  return NextResponse.json({ ok: true, authenticated });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const password = typeof body.password === "string" ? body.password.trim() : "";
    const telegramInitData =
      typeof body.telegramInitData === "string" ? body.telegramInitData.trim() : "";

    let subject: string | null = null;

    if (telegramInitData) {
      const tgCheck = verifyTelegramWebAppInitData(telegramInitData);
      if (tgCheck.valid && tgCheck.userId) {
        subject = `tg:${tgCheck.userId}`;
      }
    }

    if (!subject && password) {
      if (safeCompare(password, getAdminPassword())) {
        subject = "password";
      }
    }

    if (!subject) {
      return NextResponse.json(
        { ok: false, error: "የገቡት የይለፍ ቃል (Password/PIN) ትክክል አይደለም።" },
        { status: 401 }
      );
    }

    const token = createSessionToken(subject);
    const res = NextResponse.json({ ok: true, authenticated: true });
    res.cookies.set({
      name: ADMIN_COOKIE_NAME,
      value: token,
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 7 * 24 * 60 * 60,
    });
    return res;
  } catch (error: any) {
    return NextResponse.json(
      { ok: false, error: error?.message || "Authentication failed" },
      { status: 500 }
    );
  }
}

export async function DELETE() {
  const res = NextResponse.json({ ok: true, authenticated: false });
  res.cookies.set({
    name: ADMIN_COOKIE_NAME,
    value: "",
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  return res;
}
