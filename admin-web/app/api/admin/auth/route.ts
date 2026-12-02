import { NextRequest, NextResponse } from "next/server";
import {
  ADMIN_COOKIE_NAME,
  createSessionToken,
  hashAdminPassword,
  isAuthorizedAdminRequest,
  saveStoredAdminPasswordHash,
  verifyAdminPassword,
  verifyTelegramWebAppInitData,
} from "@/lib/adminAuth";

export const dynamic = "force-dynamic";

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
      if (await verifyAdminPassword(password)) {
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

export async function PATCH(req: NextRequest) {
  if (!isAuthorizedAdminRequest(req)) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const currentPassword =
      typeof body.currentPassword === "string" ? body.currentPassword.trim() : "";
    const newPassword =
      typeof body.newPassword === "string" ? body.newPassword.trim() : "";

    if (!currentPassword) {
      return NextResponse.json(
        { ok: false, error: "እባክዎ የአሁኑን የይለፍ ቃል ያስገቡ።" },
        { status: 400 }
      );
    }

    const validCurrent = await verifyAdminPassword(currentPassword);
    if (!validCurrent) {
      return NextResponse.json(
        { ok: false, error: "የአሁኑ የይለፍ ቃል ትክክል አይደለም።" },
        { status: 400 }
      );
    }

    if (newPassword.length < 4) {
      return NextResponse.json(
        { ok: false, error: "አዲሱ የይለፍ ቃል ቢያንስ 4 ቁምፊዎች መሆን አለበት።" },
        { status: 400 }
      );
    }

    const newHash = hashAdminPassword(newPassword);
    const saved = await saveStoredAdminPasswordHash(newHash);
    if (!saved.ok) {
      return NextResponse.json(
        { ok: false, error: saved.error || "ፓስወርዱን ማስቀመጥ አልተቻለም።" },
        { status: 500 }
      );
    }

    const token = createSessionToken("password");
    const res = NextResponse.json({
      ok: true,
      message: "የአድሚን የይለፍ ቃል በተሳካ ሁኔታ ተቀይሯል!",
    });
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
      { ok: false, error: error?.message || "Failed to update password" },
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
