import { NextRequest, NextResponse } from "next/server";
import { BOT_CONFIG, isAdminUser } from "@/lib/config";
import { banChatMember, unbanChatMember } from "@/lib/telegram/bot";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const userId = Number(body.userId);
    const action = body.action === "grant" ? "grant" : "revoke";

    if (!userId || Number.isNaN(userId)) {
      return NextResponse.json({ ok: false, error: "Invalid userId" }, { status: 400 });
    }

    if (action === "revoke" && isAdminUser(userId)) {
      return NextResponse.json({ ok: false, error: "Cannot ban admin user" }, { status: 400 });
    }

    const token = BOT_CONFIG.botToken;
    for (let i = 0; i < BOT_CONFIG.channels.length; i += 15) {
      const batch = BOT_CONFIG.channels.slice(i, i + 15);
      await Promise.all(
        batch.map(async (chId) => {
          if (action === "grant") {
            await unbanChatMember(chId, userId, token).catch(() => {});
          } else {
            await banChatMember(chId, userId, token).catch(() => {});
          }
        })
      );
    }

    return NextResponse.json({ ok: true, userId, action });
  } catch (error: any) {
    return NextResponse.json(
      { ok: false, error: error?.message || "Failed to update channel access" },
      { status: 500 }
    );
  }
}
