import { NextRequest, NextResponse } from "next/server";
import { createSupabaseAdmin } from "@/lib/supabase";
import { BOT_CONFIG } from "@/lib/config";
import { isAuthorizedAdminRequest } from "@/lib/adminAuth";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

type SendMode = "post_bot" | "post_channels" | "message_all" | "message_user";
type MediaType = "text" | "photo" | "video" | "document";

const TELEGRAM_API = "https://api.telegram.org";

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isValidButtonUrl(url: string): boolean {
  return /^(https?:\/\/|tg:\/\/)/i.test(url.trim());
}

function extractFileId(mediaType: MediaType, result: any): string | null {
  if (!result) return null;
  if (mediaType === "photo" && Array.isArray(result.photo) && result.photo.length > 0) {
    return result.photo[result.photo.length - 1]?.file_id || null;
  }
  if (mediaType === "video") {
    return result.video?.file_id || result.animation?.file_id || result.document?.file_id || null;
  }
  if (mediaType === "document") {
    return result.document?.file_id || null;
  }
  return null;
}

async function fetchAllBotUserIds(): Promise<number[]> {
  const supabase = createSupabaseAdmin();
  const ids = new Set<number>();
  const pageSize = 1000;
  let from = 0;

  while (true) {
    const { data, error } = await supabase
      .from("users")
      .select("user_id")
      .range(from, from + pageSize - 1);

    if (error) {
      throw new Error(`Supabase query failed: ${error.message}`);
    }

    const rows = data || [];
    for (const row of rows) {
      if (row?.user_id !== null && row?.user_id !== undefined) {
        const num = Number(row.user_id);
        if (!Number.isNaN(num)) ids.add(num);
      }
    }

    if (rows.length < pageSize) break;
    from += pageSize;
  }

  return Array.from(ids);
}

export async function GET(req: NextRequest) {
  if (!isAuthorizedAdminRequest(req)) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }
  try {
    const userIds = await fetchAllBotUserIds();
    return NextResponse.json({
      ok: true,
      channelCount: BOT_CONFIG.channels.length,
      channels: BOT_CONFIG.channels,
      userCount: userIds.length,
    });
  } catch (error: any) {
    return NextResponse.json(
      { ok: false, error: error?.message || "Failed to load admin metadata" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  if (!isAuthorizedAdminRequest(req)) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }
  try {
    const token = BOT_CONFIG.botToken;
    if (!token) {
      return NextResponse.json(
        { ok: false, error: "Telegram bot token is not configured." },
        { status: 500 }
      );
    }

    const contentType = req.headers.get("content-type") || "";
    let mode: SendMode = "post_bot";
    let mediaType: MediaType = "text";
    let text = "";
    let mediaUrl = "";
    let targetUserId = "";
    let includeAdminHeader = false;
    let buttonText = "";
    let buttonUrl = "";
    let selectedChannels: number[] = [];
    let uploadedFileBuffer: Buffer | null = null;
    let uploadedFileName = "upload";
    let uploadedFileType = "application/octet-stream";

    if (contentType.includes("multipart/form-data")) {
      const formData = await req.formData();
      mode = (String(formData.get("mode") || "post_bot") as SendMode);
      mediaType = (String(formData.get("mediaType") || "text") as MediaType);
      text = String(formData.get("text") || "").trim();
      mediaUrl = String(formData.get("mediaUrl") || "").trim();
      targetUserId = String(formData.get("targetUserId") || "").trim();
      includeAdminHeader = String(formData.get("includeAdminHeader") || "false") === "true";
      buttonText = String(formData.get("buttonText") || "").trim();
      buttonUrl = String(formData.get("buttonUrl") || "").trim();

      const rawChannels = formData.get("channelIds");
      if (rawChannels && typeof rawChannels === "string" && rawChannels.trim()) {
        try {
          const parsed = JSON.parse(rawChannels);
          if (Array.isArray(parsed)) {
            selectedChannels = parsed.map(Number).filter((n) => !Number.isNaN(n));
          }
        } catch {
          // Ignore malformed channelIds and fall back to all channels
        }
      }

      const fileEntry = formData.get("file");
      if (
        fileEntry &&
        typeof fileEntry !== "string" &&
        typeof fileEntry.arrayBuffer === "function" &&
        fileEntry.size > 0
      ) {
        const arrBuf = await fileEntry.arrayBuffer();
        uploadedFileBuffer = Buffer.from(arrBuf);
        uploadedFileName = fileEntry.name || "upload";
        uploadedFileType = fileEntry.type || "application/octet-stream";
      }
    } else {
      const body = await req.json();
      mode = (body.mode || "post_bot") as SendMode;
      mediaType = (body.mediaType || "text") as MediaType;
      text = String(body.text || "").trim();
      mediaUrl = String(body.mediaUrl || "").trim();
      targetUserId = String(body.targetUserId || "").trim();
      includeAdminHeader = Boolean(body.includeAdminHeader);
      buttonText = String(body.buttonText || "").trim();
      buttonUrl = String(body.buttonUrl || "").trim();
      if (Array.isArray(body.channelIds)) {
        selectedChannels = body.channelIds.map(Number).filter((n: number) => !Number.isNaN(n));
      }
    }

    if (!["post_bot", "post_channels", "message_all", "message_user"].includes(mode)) {
      return NextResponse.json({ ok: false, error: "Invalid send mode." }, { status: 400 });
    }

    if (!["text", "photo", "video", "document"].includes(mediaType)) {
      return NextResponse.json({ ok: false, error: "Invalid media type." }, { status: 400 });
    }

    if (mediaType === "text" && !text) {
      return NextResponse.json(
        { ok: false, error: "Please enter a message text to send." },
        { status: 400 }
      );
    }

    if (mediaType !== "text" && !uploadedFileBuffer && !mediaUrl) {
      return NextResponse.json(
        { ok: false, error: `Please upload a ${mediaType} file or provide a direct URL / file_id.` },
        { status: 400 }
      );
    }

    let targets: Array<number | string> = [];
    if (mode === "message_user") {
      if (!/^-?\d+$/.test(targetUserId)) {
        return NextResponse.json(
          { ok: false, error: "Please enter a valid numeric Telegram User ID." },
          { status: 400 }
        );
      }
      targets = [targetUserId];
    } else if (mode === "post_channels") {
      targets = selectedChannels.length > 0 ? selectedChannels : BOT_CONFIG.channels;
    } else {
      targets = await fetchAllBotUserIds();
    }

    if (targets.length === 0) {
      return NextResponse.json(
        { ok: false, error: "No recipients found for this target." },
        { status: 404 }
      );
    }

    const finalText = includeAdminHeader && text
      ? `🔔 <b>ከ Admin የተላከ መልእክት</b>\n\n${text}`
      : includeAdminHeader && !text
      ? `🔔 <b>ከ Admin የተላከ መልእክት</b>`
      : text;

    const replyMarkup =
      buttonText && buttonUrl && isValidButtonUrl(buttonUrl)
        ? { inline_keyboard: [[{ text: buttonText, url: buttonUrl }]] }
        : undefined;

    let cachedFileId: string | null = null;
    let sent = 0;
    let failed = 0;
    const errorSet = new Set<string>();

    const sendSingle = async (chatId: number | string, useHtml = true): Promise<any> => {
      if (mediaType === "text") {
        const payload: Record<string, any> = {
          chat_id: chatId,
          text: finalText,
        };
        if (useHtml) payload.parse_mode = "HTML";
        if (replyMarkup) payload.reply_markup = replyMarkup;

        const res = await fetch(`${TELEGRAM_API}/bot${token}/sendMessage`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        return res.json();
      }

      const endpoint =
        mediaType === "photo"
          ? "sendPhoto"
          : mediaType === "video"
          ? "sendVideo"
          : "sendDocument";
      const mediaField = mediaType;

      const directRef = cachedFileId || mediaUrl;
      if (directRef) {
        const payload: Record<string, any> = {
          chat_id: chatId,
          [mediaField]: directRef,
        };
        if (finalText) {
          payload.caption = finalText;
          if (useHtml) payload.parse_mode = "HTML";
        }
        if (mediaType === "video") {
          payload.supports_streaming = true;
        }
        if (replyMarkup) {
          payload.reply_markup = replyMarkup;
        }

        const res = await fetch(`${TELEGRAM_API}/bot${token}/${endpoint}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        return res.json();
      }

      // First upload via multipart FormData
      const form = new FormData();
      form.append("chat_id", String(chatId));
      const blob = new Blob([new Uint8Array(uploadedFileBuffer!)], { type: uploadedFileType });
      form.append(mediaField, blob, uploadedFileName);
      if (finalText) {
        form.append("caption", finalText);
        if (useHtml) form.append("parse_mode", "HTML");
      }
      if (mediaType === "video") {
        form.append("supports_streaming", "true");
      }
      if (replyMarkup) {
        form.append("reply_markup", JSON.stringify(replyMarkup));
      }

      const res = await fetch(`${TELEGRAM_API}/bot${token}/${endpoint}`, {
        method: "POST",
        body: form,
      });
      return res.json();
    };

    const deliverToTarget = async (chatId: number | string) => {
      try {
        let data = await sendSingle(chatId, true);

        // Retry without HTML parse_mode if formatting tags caused parse error
        if (
          !data?.ok &&
          typeof data?.description === "string" &&
          data.description.toLowerCase().includes("parse entities")
        ) {
          data = await sendSingle(chatId, false);
        }

        // Handle Telegram 429 flood control
        if (!data?.ok && data?.error_code === 429) {
          const retrySec = Number(data?.parameters?.retry_after || 2);
          await sleep(Math.min(retrySec, 10) * 1000);
          data = await sendSingle(chatId, true);
        }

        if (data?.ok) {
          sent++;
          if (!cachedFileId && mediaType !== "text" && uploadedFileBuffer) {
            cachedFileId = extractFileId(mediaType, data.result);
          }
        } else {
          failed++;
          if (data?.description && errorSet.size < 10) {
            errorSet.add(`${chatId}: ${data.description}`);
          }
        }
      } catch (err: any) {
        failed++;
        if (errorSet.size < 10) {
          errorSet.add(`${chatId}: ${err?.message || "Network error"}`);
        }
      }
    };

    // If uploading a file to multiple recipients, deliver to recipients sequentially
    // until we obtain a reusable Telegram file_id from the first successful send.
    let startIndex = 0;
    if (uploadedFileBuffer && mediaType !== "text" && targets.length > 1) {
      while (startIndex < targets.length && !cachedFileId) {
        await deliverToTarget(targets[startIndex]);
        startIndex++;
      }
    }

    // Deliver remaining targets in safe concurrent batches
    const batchSize = mode === "post_channels" ? 5 : 15;
    for (let i = startIndex; i < targets.length; i += batchSize) {
      const batch = targets.slice(i, i + batchSize);
      await Promise.all(batch.map((chatId) => deliverToTarget(chatId)));
      if (i + batchSize < targets.length) {
        await sleep(mode === "post_channels" ? 200 : 350);
      }
    }

    return NextResponse.json({
      ok: sent > 0 || mode !== "message_user",
      mode,
      totalTargets: targets.length,
      sent,
      failed,
      usedCachedFileId: Boolean(cachedFileId),
      errors: Array.from(errorSet),
    });
  } catch (error: any) {
    console.error("Admin send API error:", error);
    return NextResponse.json(
      { ok: false, error: error?.message || "Unexpected error while sending." },
      { status: 500 }
    );
  }
}
