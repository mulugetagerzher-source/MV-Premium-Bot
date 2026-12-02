import { NextRequest, NextResponse } from "next/server";
import zlib from "zlib";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
import { createSupabaseAdmin } from "@/lib/supabase";
import { BOT_CONFIG, MULE_VIP_CHANNELS, WONDE_VIP_CHANNELS, isAdminUser } from "@/lib/config";
import {
  sendMessage,
  editMessageText,
  deleteMessage,
  answerCallbackQuery,
  forwardMessage,
  getFile,
  getChat,
  createChatInviteLink,
  exportChatInviteLink,
  banChatMember,
  unbanChatMember,
  approveChatJoinRequest,
  declineChatJoinRequest,
} from "@/lib/telegram/bot";
import { verifyPayment, verifyRecipientMatchesConfig } from "@/lib/payments/receiptVerifier";
import { parseBankSms } from "@/lib/sms/bankParser";
import { e, e_id } from "@/lib/telegram/emoji";

function extractVerificationTargetFromPdf(pdfBuf: Buffer): string | null {
  const chunks: string[] = [pdfBuf.toString("latin1")];
  const raw = chunks[0];
  let idx = 0;
  let streamsChecked = 0;
  while (streamsChecked < 20) {
    const sPos = raw.indexOf("stream", idx);
    if (sPos === -1) break;
    const ePos = raw.indexOf("endstream", sPos + 6);
    if (ePos === -1) break;
    let start = sPos + 6;
    if (raw[start] === "\r" && raw[start + 1] === "\n") start += 2;
    else if (raw[start] === "\n" || raw[start] === "\r") start += 1;
    const slice = pdfBuf.subarray(start, ePos);
    try {
      const inflated = zlib.inflateSync(slice).toString("latin1");
      chunks.push(inflated);
      // Also decode hex-encoded PDF text strings (<...>) used by CBE PDFs
      const hexs = inflated.match(/<([0-9A-Fa-f]{4,})>/g);
      if (hexs && hexs.length > 0) {
        const decodedHex = hexs
          .map((h) => {
            const inner = h.slice(1, -1);
            return Buffer.from(inner.length % 2 === 0 ? inner : `${inner}0`, "hex").toString("latin1");
          })
          .join(" ");
        chunks.push(decodedHex);
      }
    } catch {
      // Not a zlib stream
    }
    idx = ePos + 9;
    streamsChecked++;
  }

  const combined = chunks.join("\n");
  const urlMatch = combined.match(
    /(https?:\/\/[^\s<>()"']*(?:cbe\.com\.et|ethiotelecom\.et|bankofabyssinia\.com|awashbank\.com)[^\s<>()"']*)/i
  );
  if (urlMatch?.[1]) return urlMatch[1];

  const ftMatch = combined.match(/\b(FT[A-Z0-9]{10})\b/);
  if (ftMatch?.[1]) return ftMatch[1];

  const teleMatch = combined.match(/\b([BCDE][A-Z0-9]{9,14})\b/);
  if (teleMatch?.[1]) return teleMatch[1];

  return null;
}

const pendingUserPackage = new Map<number, string>();

// Helper to calculate expiry date based on package or amount (preserving remaining VIP days if renewing early)
function calculateStackedExpiry(existingExpiry: string | null | undefined, days: number): string {
  const now = Date.now();
  const baseMs = existingExpiry ? new Date(existingExpiry).getTime() : 0;
  const start = baseMs > now ? new Date(baseMs) : new Date(now);
  start.setDate(start.getDate() + days);
  return start.toISOString();
}

function getPackageForAmount(amount: number) {
  if (amount >= 3000) return BOT_CONFIG.packages["1year"];
  if (amount >= 1600) return BOT_CONFIG.packages["6month"];
  if (amount >= 800)  return BOT_CONFIG.packages["3month"];
  if (amount >= 600)  return BOT_CONFIG.packages["2month"];
  return BOT_CONFIG.packages["1month"];
}

async function unbanFromAllVipChannels(userId: number, token: string) {
  for (let i = 0; i < BOT_CONFIG.channels.length; i += 15) {
    const batch = BOT_CONFIG.channels.slice(i, i + 15);
    await Promise.all(
      batch.map((chId) => unbanChatMember(chId, userId, token).catch(() => {}))
    );
  }
}

const warnedNonVipUsers = new Set<number>();

async function tryClaimNonVipWarning(
  supabase: ReturnType<typeof createSupabaseAdmin>,
  userId: number
): Promise<boolean> {
  if (warnedNonVipUsers.has(userId)) {
    return false;
  }
  warnedNonVipUsers.add(userId);
  if (warnedNonVipUsers.size > 5000) {
    warnedNonVipUsers.clear();
  }

  try {
    const { error } = await supabase.from("payments").insert({
      user_id: null,
      payer_name: "SYSTEM_GUARD_WARN",
      phone: String(userId),
      transaction_id: `GUARD_WARN_${userId}`,
      amount: 0,
      bank: "SYSTEM",
      status: "system",
    });
    return !error;
  } catch {
    return false;
  }
}

async function clearNonVipWarning(
  supabase: ReturnType<typeof createSupabaseAdmin>,
  userId: number
) {
  warnedNonVipUsers.delete(userId);
  try {
    await supabase
      .from("payments")
      .delete()
      .eq("transaction_id", `GUARD_WARN_${userId}`);
  } catch {}
}

async function sendVipStatusMessage(
  supabase: ReturnType<typeof createSupabaseAdmin>,
  chatId: number | string,
  userId: number,
  token: string
) {
  if (isAdminUser(userId)) {
    await sendMessage(
      chatId,
      `👑 <b>የአድሚን ሁኔታ (Admin VIP)</b>\n\n✅ አካውንትዎ ቋሚ የAdmin VIP መዳረሻ አለው።`,
      {
        parse_mode: "HTML",
        reply_markup: {
          inline_keyboard: [
            [{ text: "VIP ቻናሉን ለመቀላቀል", url: BOT_CONFIG.vipLink, icon_custom_emoji_id: e_id("vip_door") }],
          ],
        },
        botToken: token,
      }
    );
    return;
  }

  const { data: userRow } = await supabase
    .from("users")
    .select("is_vip, start_date, expiry_date")
    .eq("user_id", userId)
    .maybeSingle();

  const nowMs = Date.now();
  const expMs = userRow?.expiry_date ? new Date(userRow.expiry_date).getTime() : 0;
  const active = userRow?.is_vip === 1 && (!userRow.expiry_date || expMs > nowMs);

  if (active) {
    const daysLeft = userRow?.expiry_date ? Math.max(1, Math.ceil((expMs - nowMs) / 86400000)) : null;
    const startStr = userRow?.start_date
      ? new Date(userRow.start_date).toLocaleDateString("en-GB", { year: "numeric", month: "short", day: "numeric" })
      : "—";
    const expStr = userRow?.expiry_date
      ? new Date(userRow.expiry_date).toLocaleDateString("en-GB", { year: "numeric", month: "short", day: "numeric" })
      : "ያልተገደበ (Unlimited)";

    await sendMessage(
      chatId,
      `${e("green_check")} <b>የVIP አባልነት ሁኔታ: ንቁ (Active)</b>\n\n` +
      `🆔 User ID: <code>${userId}</code>\n` +
      `📅 የተጀመረበት ቀን: <b>${startStr}</b>\n` +
      `⏳ የሚያበቃበት ቀን: <b>${expStr}</b>\n` +
      (daysLeft !== null ? `🔋 የቀረዎት ጊዜ: <b>${daysLeft} ቀን</b>\n` : "") +
      `\n<i>አስቀድመው ካደሱ የቀረዎት ቀናት አይጠፉም — አዲሱ ጊዜ ከቀረዎት ላይ ይደመርልዎታል!</i>`,
      {
        parse_mode: "HTML",
        protect_content: true,
        reply_markup: {
          inline_keyboard: [
            [{ text: "VIP ቻናሉን ለመቀላቀል", url: BOT_CONFIG.vipLink, icon_custom_emoji_id: e_id("vip_door") }],
            [{ text: "➕ ጊዜ ማራዘም (Renew VIP)", callback_data: "buy_vip" }],
          ],
        },
        botToken: token,
      }
    );
    return;
  }

  await sendMessage(
    chatId,
    `${e("error")} <b>የVIP አባልነት የለዎትም / ጊዜው አልቋል</b>\n\n` +
    `🆔 User ID: <code>${userId}</code>\n` +
    `ሁሉንም የቪአይፒ ቻናሎች ለመቀላቀል ከታች ያለውን በተን ተጭነው ይመዝገቡ።`,
    {
      parse_mode: "HTML",
      reply_markup: {
        inline_keyboard: [
          [{ text: "VIP ቻናሉን ለመቀላቀል", callback_data: "buy_vip", icon_custom_emoji_id: e_id("vip_door") }],
        ],
      },
      botToken: token,
    }
  );
}

const processedUpdates = new Set<number>();

function escapeHtml(text: string): string {
  return (text || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

const PROTECTED_CHANNEL_SET = new Set<number>([
  ...MULE_VIP_CHANNELS,
  ...WONDE_VIP_CHANNELS,
]);

async function isVipActiveUser(supabase: ReturnType<typeof createSupabaseAdmin>, userId: number): Promise<boolean> {
  if (isAdminUser(userId)) return true;

  const { data: dbUser } = await supabase
    .from("users")
    .select("is_vip, expiry_date")
    .eq("user_id", userId)
    .maybeSingle();

  if (dbUser) {
    if (dbUser.is_vip === 1) {
      if (!dbUser.expiry_date || new Date(dbUser.expiry_date).getTime() > Date.now()) {
        return true;
      }
      // Subscription expired -> deactivate now
      await supabase
        .from("users")
        .update({ is_vip: 0, updated_at: new Date().toISOString() })
        .eq("user_id", userId);
      return false;
    }

    // Explicitly deactivated/expired user (has expiry_date) must not re-enter via old payments
    if (dbUser.expiry_date) {
      return false;
    }
  }

  // Fallback only for newly created rows missing is_vip flag: check recent (30d) approved payment
  const cutoffIso = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
  const { data: paid } = await supabase
    .from("payments")
    .select("id")
    .eq("user_id", userId)
    .eq("status", "approved")
    .gte("created_at", cutoffIso)
    .limit(1)
    .maybeSingle();

  return Boolean(paid);
}

async function generateDirectChannelLinks(userId: number, token: string): Promise<Array<{ title: string; url: string }>> {
  const results: Array<{ title: string; url: string }> = [];
  const batchSize = 10;

  for (let i = 0; i < BOT_CONFIG.channels.length; i += batchSize) {
    const batch = BOT_CONFIG.channels.slice(i, i + batchSize);
    const batchRes = await Promise.all(
      batch.map(async (chId, offset) => {
        try {
          await unbanChatMember(chId, userId, token).catch(() => {});
          const [chatInfo, inviteRes] = await Promise.all([
            getChat(chId, token).catch(() => null),
            createChatInviteLink(chId, { creates_join_request: true }, token).catch(() => null),
          ]);

          const title = chatInfo?.ok && chatInfo?.result?.title
            ? String(chatInfo.result.title)
            : `VIP Channel ${i + offset + 1}`;

          let link = inviteRes?.ok ? inviteRes?.result?.invite_link : "";
          if (!link && chatInfo?.ok && chatInfo?.result?.invite_link) {
            link = chatInfo.result.invite_link;
          }
          if (!link) {
            const exported = await exportChatInviteLink(chId, token).catch(() => null);
            if (exported?.ok && exported?.result) {
              link = String(exported.result);
            }
          }

          if (link) {
            return { title, url: link };
          }
        } catch {
          // Skip channels where bot lacks admin permission
        }
        return null;
      })
    );

    for (const item of batchRes) {
      if (item) results.push(item);
    }
  }

  return results;
}

export async function POST(req: NextRequest) {
  try {
    const update = await req.json();

    // Prevent Telegram retry loops from delivering the same message multiple times
    if (update.update_id) {
      if (processedUpdates.has(update.update_id)) {
        return NextResponse.json({ ok: true, note: "duplicate acknowledged" });
      }
      processedUpdates.add(update.update_id);
      if (processedUpdates.size > 2000) {
        processedUpdates.clear();
      }
    }

    const supabase = createSupabaseAdmin();
    const token = BOT_CONFIG.botToken;

    // ─────────────────────────────────────────────────────────────
    // 1. CALLBACK QUERIES
    // ─────────────────────────────────────────────────────────────
    if (update.callback_query) {
      const cq = update.callback_query;
      const data = cq.data as string;
      const chatId = cq.message?.chat?.id;
      const messageId = cq.message?.message_id;
      const userId = cq.from.id;
      const fullName = cq.from.first_name || "User";

      await answerCallbackQuery(cq.id, undefined, false, token);

      if (!chatId || !messageId) {
        return NextResponse.json({ ok: true });
      }

      // Action: Cancel Order / Back to Start
      if (data === "cancel_order") {
        await editMessageText(
          chatId,
          messageId,
          `ሰላም <b>${fullName}</b> ${e("wave")}\n\nወደ <b>Wonde ${e("smile")}</b> ቦት እንኳን ደህና መጡ።\n\nሁሉንም የቪአይፒ ቻናሎች ለመቀላቀል ከታች ያለውን በተን ይጫኑ።`,
          {
            parse_mode: "HTML",
            reply_markup: {
              inline_keyboard: [
                [{ text: "VIP ቻናሉን ለመቀላቀል", callback_data: "buy_vip", icon_custom_emoji_id: e_id("vip_door") }],
                [{ text: "📅 የVIP ጊዜዬ", callback_data: "my_status" }],
              ],
            },
            botToken: token,
          }
        );
        return NextResponse.json({ ok: true });
      }

      // Action: buy_vip -> Check if already active VIP first, otherwise show Deposit / Info
      if (data === "buy_vip") {
        const alreadyVip = await isVipActiveUser(supabase, userId);
        if (alreadyVip) {
          await editMessageText(
            chatId,
            messageId,
            `${e("star")} <b>የVIP አባልነትዎ ንቁ (Active) ነው!</b>\n\n` +
            `ቻናሎቹን ለመቀላቀል ከታች ያለውን በተን ይጠቀሙ፦`,
            {
              parse_mode: "HTML",
              reply_markup: {
                inline_keyboard: [
                  [{ text: "🚪 VIP ቻናሉን ለመቀላቀል", url: BOT_CONFIG.vipLink, icon_custom_emoji_id: e_id("vip_door") }],
                  [{ text: "💳 አዲስ ጥቅል / Deposit", callback_data: "make_deposit", icon_custom_emoji_id: e_id("wallet") }],
                  [{ text: "Cancel Order", callback_data: "cancel_order", icon_custom_emoji_id: e_id("cancel") }],
                ],
              },
              botToken: token,
            }
          );
          return NextResponse.json({ ok: true });
        }

        await editMessageText(
          chatId,
          messageId,
          `${e("down_arrow")} የሚፈልጉትን ይምረጡ:`,
          {
            parse_mode: "HTML",
            reply_markup: {
              inline_keyboard: [
                [{ text: "Deposit", callback_data: "make_deposit", icon_custom_emoji_id: e_id("wallet") }],
                [{ text: "ስለ VIP ቻናሎቻችን ለማወቅ", callback_data: "vip_info", icon_custom_emoji_id: e_id("smile") }],
                [{ text: "Cancel Order", callback_data: "cancel_order", icon_custom_emoji_id: e_id("cancel") }],
              ],
            },
            botToken: token,
          }
        );
        return NextResponse.json({ ok: true });
      }

      // Action: get_channel_links -> Generate direct channel invite links for active VIP users
      if (data === "get_channel_links") {
        const isVip = await isVipActiveUser(supabase, userId);
        if (!isVip) {
          await sendMessage(
            chatId,
            `⚠️ <b>ይቅርታ!</b> የVIP ቻናሎችን ሊንክ ለማግኘት መጀመሪያ ክፍያ መፈጸም አለብዎት።`,
            {
              parse_mode: "HTML",
              reply_markup: {
                inline_keyboard: [[{ text: "💳 Deposit", callback_data: "make_deposit" }]],
              },
              botToken: token,
            }
          );
          return NextResponse.json({ ok: true });
        }

        const waitMsg = await sendMessage(
          chatId,
          `${e("processing")} የ VIP ቻናል ሊንኮችን በማዘጋጀት ላይ ነኝ...`,
          { parse_mode: "HTML", botToken: token }
        );

        const links = await generateDirectChannelLinks(userId, token);

        if (waitMsg?.ok && waitMsg?.result?.message_id) {
          deleteMessage(chatId, waitMsg.result.message_id, token).catch(() => {});
        }

        if (links.length === 0) {
          await sendMessage(
            chatId,
            `⚠️ <b>ቀጥታ የቻናል ሊንኮችን ማውጣት አልተቻለም።</b>\n\n` +
            `• ቦቱ በቻናሎቹ ውስጥ <b>Admin</b> ሆኖ <i>"Invite Users via Link"</i> ፈቃድ መሰጠቱን ያረጋግጡ።\n` +
            `• ወይም ትክክለኛውን የ Addlist ሊንክ ከ Admin (${BOT_CONFIG.supportContact}) ይጠይቁ።`,
            {
              parse_mode: "HTML",
              reply_markup: {
                inline_keyboard: [
                  [{ text: "🚪 VIP ቻናሉን ለመቀላቀል", url: BOT_CONFIG.vipLink }],
                ],
              },
              botToken: token,
            }
          );
          return NextResponse.json({ ok: true });
        }

        const chunkSize = 20;
        for (let i = 0; i < links.length; i += chunkSize) {
          const chunk = links.slice(i, i + chunkSize);
          const lines = chunk.map(
            (item, idx) => `${i + idx + 1}. <a href="${item.url}">${escapeHtml(item.title)}</a>`
          );
          const header =
            i === 0
              ? `${e("green_check")} <b>የ VIP ቻናሎች ቀጥታ መግቢያ (${links.length} ቻናሎች):</b>\n\n`
              : `<b>ቀጣይ ቻናሎች (${i + 1}–${i + chunk.length}):</b>\n\n`;
          await sendMessage(chatId, header + lines.join("\n"), {
            parse_mode: "HTML",
            protect_content: true,
            disable_web_page_preview: true,
            botToken: token,
          });
        }
        return NextResponse.json({ ok: true });
      }

      // Action: vip_info
      if (data === "vip_info") {
        await editMessageText(
          chatId,
          messageId,
          `${e("star")} <b>Wonde VIP Channels Info</b>\n\n• ዕለታዊ የቪአይፒ መረጃዎችና አዳዲስ ጥቆማዎች\n• 49+ ፕሪሚየም ቻናሎችን በአንድ ሊንክ ያገኛሉ\n• ፈጣንና አስተማማኝ አውቶማቲክ አሰራር\n\nእርዳታ ከፈለጉ ➡️ ${BOT_CONFIG.supportContact}`,
          {
            parse_mode: "HTML",
            reply_markup: {
              inline_keyboard: [
                [{ text: "Deposit", callback_data: "make_deposit", icon_custom_emoji_id: e_id("wallet") }],
                [{ text: "Back", callback_data: "buy_vip", icon_custom_emoji_id: e_id("back") }],
              ],
            },
            botToken: token,
          }
        );
        return NextResponse.json({ ok: true });
      }

      // Action: make_deposit -> Show packages
      if (data === "make_deposit") {
        const pkgButtons: any[][] = Object.values(BOT_CONFIG.packages).map((pkg) => [
          { text: pkg.label, callback_data: `pkg_${pkg.key}`, icon_custom_emoji_id: e_id("pkg_check") },
        ]);
        pkgButtons.push([
          { text: "Back", callback_data: "buy_vip", icon_custom_emoji_id: e_id("back") },
          { text: "Cancel Order", callback_data: "cancel_order", icon_custom_emoji_id: e_id("cancel") },
        ]);

        await editMessageText(
          chatId,
          messageId,
          `${e("dollar")} ከታች ከተዘረዘሩት ጥቅሎች የሚፈልጉትን ይምረጡ:`,
          {
            parse_mode: "HTML",
            reply_markup: { inline_keyboard: pkgButtons },
            botToken: token,
          }
        );
        return NextResponse.json({ ok: true });
      }

      // Action: Select Package -> Check Phone -> Show Payment Methods
      if (data.startsWith("pkg_")) {
        const pkgKey = data.replace("pkg_", "");
        const pkg = BOT_CONFIG.packages[pkgKey] || BOT_CONFIG.packages["1month"];

        // Check if user already has phone registered in Supabase
        const { data: userRow } = await supabase
          .from("users")
          .select("phone")
          .eq("user_id", userId)
          .single();

        const hasPhone = Boolean(
          userRow?.phone &&
          userRow.phone.trim() &&
          userRow.phone !== "None" &&
          userRow.phone !== "Not shared"
        );

        // Remember selected package in memory (users table does not require a package column)
        pendingUserPackage.set(userId, pkgKey);

        if (!hasPhone) {
          // Ask user to share their phone number
          await sendMessage(
            chatId,
            `📱 <b>ስልክ ቁጥርዎን ያጋሩ</b>\n\n` +
            `ክፍያዎን በራስ-ሰር ለማረጋገጥ እና የቪአይፒ ምዝገባዎን ለማጠናቀቅ እባክዎ ከታች ያለውን <b>"📲 ስልክ ቁጥሬን ላክ"</b> የሚለውን በተን ይጫኑ ወይም ስልክ ቁጥርዎን በፅሁፍ ይላኩ (ምሳሌ፡ 0911223344)።`,
            {
              parse_mode: "HTML",
              reply_markup: {
                keyboard: [
                  [{ text: "📲 ስልክ ቁጥሬን ላክ", request_contact: true }],
                ],
                resize_keyboard: true,
                one_time_keyboard: true,
              },
              botToken: token,
            }
          );
          return NextResponse.json({ ok: true });
        }

        await editMessageText(
          chatId,
          messageId,
          `${e("wallet")} የክፍያ ዘዴ ይምረጡ:`,
          {
            parse_mode: "HTML",
            reply_markup: {
              inline_keyboard: [
                [{ text: "Telebirr", callback_data: `pay_tele_${pkgKey}`, icon_custom_emoji_id: e_id("telebirr") }],
                [{ text: "CBE Birr", callback_data: `pay_cbe_${pkgKey}`, icon_custom_emoji_id: e_id("cbe") }],
                [{ text: "Bank of Abyssinia", callback_data: `pay_boa_${pkgKey}`, icon_custom_emoji_id: e_id("abyssinia") }],
                [{ text: "Awash Bank", callback_data: `pay_awash_${pkgKey}` }],
                [
                  { text: "Back", callback_data: "make_deposit", icon_custom_emoji_id: e_id("back") },
                  { text: "Cancel Order", callback_data: "cancel_order", icon_custom_emoji_id: e_id("cancel") },
                ],
              ],
            },
            botToken: token,
          }
        );
        return NextResponse.json({ ok: true });
      }

      // Action: Payment Details (Telebirr, CBE, BOA, Awash)
      if (data.startsWith("pay_")) {
        const parts = data.split("_");
        const method = parts[1];
        const pkgKey = parts[2] || "1month";
        const pkg = BOT_CONFIG.packages[pkgKey] || BOT_CONFIG.packages["1month"];

        let title = `${e("telebirr")} <b>Telebirr</b>`;
        let acct = `ቁጥር: <code>${BOT_CONFIG.telebirrNumber}</code>`;
        let tip = `${e("paid_check")} ከከፈሉ በኋላ TID ቁጥሩን ወይም screenshot ለቦቱ ይላኩ\nምሳሌ TID: <code>CD68C1BD7V</code>`;

        if (method === "cbe") {
          title = `${e("cbe")} <b>CBE Birr</b>`;
          acct = `Account: <code>${BOT_CONFIG.cbeAccount}</code>`;
          tip = `${e("paid_check")} ከከፈሉ በኋላ CBE app ደረሰኝ ሊንክ ወይም screenshot ይላኩ\nምሳሌ: <code>https://mbreciept.cbe.com.et/v2-AbCdXyz</code>`;
        } else if (method === "boa") {
          title = `${e("abyssinia")} <b>Bank of Abyssinia</b>`;
          acct = `Account: <code>${BOT_CONFIG.abyssiniaAccount}</code>`;
          tip = `${e("paid_check")} ከከፈሉ በኋላ ደረሰኝ ሊንክ ወይም screenshot ይላኩ\nምሳሌ: <code>https://cs.bankofabyssinia.com/slip/?trx=...</code>`;
        } else if (method === "awash") {
          title = `🏦 <b>Awash Bank</b>`;
          acct = `Account: <code>${BOT_CONFIG.awashAccount}</code>`;
          tip = `${e("paid_check")} ከከፈሉ በኋላ ደረሰኝ ሊንክ ወይም screenshot ይላኩ።`;
        }

        const msg =
          `${title}\n\n` +
          `${acct}\n` +
          `ስም ➡️ <b>${BOT_CONFIG.accountName}</b>\n\n` +
          `${e("dollar")} ሊከፍሉ ያለው: <b>${pkg.price} ብር</b>\n\n` +
          `${tip}\n\n` +
          `${e("bell")} ለተጨማሪ መረጃ ➡️ ${BOT_CONFIG.supportContact} ያናግሩን።`;

        await editMessageText(chatId, messageId, msg, {
          parse_mode: "HTML",
          reply_markup: {
            inline_keyboard: [
              [{ text: "I have paid ✅", callback_data: `confirm_${method}_${pkgKey}`, icon_custom_emoji_id: e_id("paid_check") }],
              [
                { text: "Back", callback_data: `pkg_${pkgKey}`, icon_custom_emoji_id: e_id("back") },
                { text: "Cancel Order", callback_data: "cancel_order", icon_custom_emoji_id: e_id("cancel") },
              ],
            ],
          },
          botToken: token,
        });
        return NextResponse.json({ ok: true });
      }

      // Action: Confirm Prompt
      if (data.startsWith("confirm_")) {
        const parts = data.split("_");
        const method = parts[1];
        const pkgKey = parts[2] || "1month";

        await editMessageText(
          chatId,
          messageId,
          `📩 እባክዎ አሁን የደረሰኙን ስክሪንሾት (Screenshot) ወይም የትራንዛክሽን ቁጥር (TID / SMS) ይላኩ።\n\nቦቱ አውቶማቲክ አረጋግጦ የቪአይፒ ሊንኩን ይሰጥዎታል።`,
          {
            parse_mode: "HTML",
            reply_markup: {
              inline_keyboard: [
                [
                  { text: "Back", callback_data: `pay_${method}_${pkgKey}`, icon_custom_emoji_id: e_id("back") },
                  { text: "Cancel Order", callback_data: "cancel_order", icon_custom_emoji_id: e_id("cancel") },
                ],
              ],
            },
            botToken: token,
          }
        );
        return NextResponse.json({ ok: true });
      }

      // Action: My VIP Status (/status button)
      if (data === "my_status") {
        await sendVipStatusMessage(supabase, chatId, userId, token);
        return NextResponse.json({ ok: true });
      }

      // Action: Send failed receipt to Admin Manual Review Queue
      if (data.startsWith("manual_")) {
        const origMsgId = Number(data.replace("manual_", ""));
        const senderFullName =
          [cq.from.first_name, cq.from.last_name].filter(Boolean).join(" ") ||
          cq.from.username ||
          "Telegram User";
        const senderUsername = cq.from.username ? `@${cq.from.username}` : "No_username";
        const txId = `PENDING-${userId}-${origMsgId || messageId}`;

        // Avoid duplicate pending tickets for the same receipt message
        const { data: existingTicket } = await supabase
          .from("payments")
          .select("id, status")
          .eq("transaction_id", txId)
          .maybeSingle();

        if (existingTicket?.status === "approved") {
          await editMessageText(
            chatId,
            messageId,
            `${e("green_check")} <b>ይህ ደረሰኝ አስቀድሞ በAdmin ጸድቋል!</b>`,
            {
              parse_mode: "HTML",
              reply_markup: {
                inline_keyboard: [[{ text: "📅 የVIP ጊዜዬ", callback_data: "my_status" }]],
              },
              botToken: token,
            }
          );
          return NextResponse.json({ ok: true });
        }

        if (existingTicket?.status === "pending") {
          await editMessageText(
            chatId,
            messageId,
            `⏳ <b>ደረሰኝዎ አስቀድሞ ለAdmin ተልኳል!</b>\n\nእባክዎ Admin እስኪያረጋግጡ በትዕግስት ይጠብቁ። ሲጸድቅ ወዲያውኑ መልእክት ይደርስዎታል።`,
            { parse_mode: "HTML", botToken: token }
          );
          return NextResponse.json({ ok: true });
        }

        const { data: insertedPay, error: pendingErr } = await supabase
          .from("payments")
          .insert({
            user_id: userId,
            payer_name: senderFullName,
            phone: senderUsername,
            transaction_id: txId,
            amount: 0,
            bank: "Manual",
            status: "pending",
          })
          .select("id")
          .single();

        if (pendingErr) {
          console.error("Manual review insert error:", pendingErr);
        }

        const paymentId = insertedPay?.id || 0;
        const reviewKeyboard = [
          [
            { text: "✅ 1 ወር (300)", callback_data: `adm_ok_${userId}_1month_${paymentId}` },
            { text: "✅ 2 ወር (600)", callback_data: `adm_ok_${userId}_2month_${paymentId}` },
          ],
          [
            { text: "✅ 3 ወር (800)", callback_data: `adm_ok_${userId}_3month_${paymentId}` },
            { text: "✅ 6 ወር (1600)", callback_data: `adm_ok_${userId}_6month_${paymentId}` },
          ],
          [
            { text: "✅ 1 አመት (3000)", callback_data: `adm_ok_${userId}_1year_${paymentId}` },
            { text: "❌ አይደለም (Reject)", callback_data: `adm_no_${userId}_${paymentId}` },
          ],
        ];

        for (const adminIdStr of BOT_CONFIG.adminIds) {
          try {
            if (origMsgId > 0) {
              await forwardMessage(adminIdStr, chatId, origMsgId, token).catch(() => {});
            }
            await sendMessage(
              adminIdStr,
              `📩 <b>አዲስ Manual የክፍያ ማረጋገጫ ጥያቄ</b>\n\n` +
              `👤 ስም: <b>${escapeHtml(senderFullName)}</b> (${escapeHtml(senderUsername)})\n` +
              `🆔 User ID: <code>${userId}</code>\n` +
              `🧾 Ticket ID: <code>#${paymentId || origMsgId}</code>\n\n` +
              `ከላይ የተላከውን ደረሰኝ አይተው ፓኬጁን በመምረጥ VIP ያጽድቁ ወይም ይሰርዙ:`,
              {
                parse_mode: "HTML",
                reply_markup: { inline_keyboard: reviewKeyboard },
                botToken: token,
              }
            );
          } catch (err) {
            console.warn(`Failed to notify admin ${adminIdStr}:`, err);
          }
        }

        await editMessageText(
          chatId,
          messageId,
          `✅ <b>ደረሰኝዎ ለAdmin ተልኳል!</b>\n\n` +
          `Admin እንዳረጋገጡ ወዲያውኑ የVIP መዳረሻዎ ተከፍቶ መልእክት ይደርስዎታል።\n` +
          `${e("bell")} አስቸኳይ ከሆነ ➡️ ${BOT_CONFIG.supportContact}`,
          {
            parse_mode: "HTML",
            reply_markup: {
              inline_keyboard: [[{ text: "📅 የVIP ጊዜዬ", callback_data: "my_status" }]],
            },
            botToken: token,
          }
        );
        return NextResponse.json({ ok: true });
      }

      // Action: Admin Approves Manual Payment (adm_ok_<userId>_<pkgKey>_<paymentId>)
      if (data.startsWith("adm_ok_")) {
        if (!isAdminUser(userId)) {
          return NextResponse.json({ ok: true });
        }
        const parts = data.split("_");
        const targetUserId = Number(parts[2]);
        const pkgKey = parts[3] || "1month";
        const paymentId = Number(parts[4] || 0);
        const pkg = BOT_CONFIG.packages[pkgKey] || BOT_CONFIG.packages["1month"];

        if (!Number.isFinite(targetUserId) || targetUserId <= 0) {
          return NextResponse.json({ ok: true });
        }

        if (paymentId > 0) {
          const { data: existingPay } = await supabase
            .from("payments")
            .select("status")
            .eq("id", paymentId)
            .maybeSingle();

          if (existingPay?.status === "approved") {
            await editMessageText(
              chatId,
              messageId,
              `✅ <b>ይህ ክፍያ (Ticket #${paymentId}) አስቀድሞ ጸድቋል።</b>`,
              { parse_mode: "HTML", botToken: token }
            );
            return NextResponse.json({ ok: true });
          }
        }

        const { data: targetUser } = await supabase
          .from("users")
          .select("full_name, username, expiry_date")
          .eq("user_id", targetUserId)
          .maybeSingle();

        const nowIso = new Date().toISOString();
        const expiryDate = calculateStackedExpiry(targetUser?.expiry_date, pkg.days);
        const targetName = targetUser?.full_name || `User ${targetUserId}`;
        const targetUsername = targetUser?.username || "No_username";

        await supabase.from("users").upsert(
          {
            user_id: targetUserId,
            full_name: targetName,
            username: targetUsername,
            is_vip: 1,
            start_date: nowIso,
            expiry_date: expiryDate,
            updated_at: nowIso,
          },
          { onConflict: "user_id" }
        );

        if (paymentId > 0) {
          await supabase
            .from("payments")
            .update({ status: "approved", amount: pkg.price })
            .eq("id", paymentId);
        }

        await unbanFromAllVipChannels(targetUserId, token);
        await clearNonVipWarning(supabase, targetUserId);

        const expFormatted = new Date(expiryDate).toLocaleDateString("en-GB", {
          year: "numeric",
          month: "short",
          day: "numeric",
        });

        // Notify the user
        await sendMessage(targetUserId, "🔐 <b>የVIP አባልነትዎ በAdmin ጸድቋል!</b>", {
          parse_mode: "HTML",
          reply_markup: { remove_keyboard: true },
          botToken: token,
        }).catch(() => {});

        await sendMessage(
          targetUserId,
          `${e("green_check")} <b>ክፍያዎ በAdmin ተረጋግጦ ጸድቋል!</b>\n\n` +
          `📦 ፓኬጅ: <b>${pkg.label}</b>\n` +
          `📅 የሚያበቃበት ቀን: <b>${expFormatted}</b>\n` +
          `🆔 User ID: <code>${targetUserId}</code>\n\n` +
          `🎉 <b>እንኳን ደስ አለዎት! ከታች ያለውን ቁልፍ ተጭነው ቻናሎቹን ይቀላቀሉ:</b>`,
          {
            parse_mode: "HTML",
            protect_content: true,
            reply_markup: {
              inline_keyboard: [
                [{ text: "VIP ቻናሉን ለመቀላቀል", url: BOT_CONFIG.vipLink, icon_custom_emoji_id: e_id("vip_door") }],
                [{ text: "📅 የVIP ጊዜዬ", callback_data: "my_status" }],
              ],
            },
            botToken: token,
          }
        ).catch(() => {});

        await editMessageText(
          chatId,
          messageId,
          `✅ <b>በAdmin ጸድቋል!</b>\n\n` +
          `👤 ተጠቃሚ: <b>${escapeHtml(targetName)}</b> (<code>${targetUserId}</code>)\n` +
          `📦 ፓኬጅ: <b>${pkg.label}</b>\n` +
          `📅 የVIP ማብቂያ: <b>${expFormatted}</b>\n` +
          `👮 ያጸደቀው: <b>${escapeHtml(fullName)}</b>`,
          { parse_mode: "HTML", botToken: token }
        );
        return NextResponse.json({ ok: true });
      }

      // Action: Admin Rejects Manual Payment (adm_no_<userId>_<paymentId>)
      if (data.startsWith("adm_no_")) {
        if (!isAdminUser(userId)) {
          return NextResponse.json({ ok: true });
        }
        const parts = data.split("_");
        const targetUserId = Number(parts[2]);
        const paymentId = Number(parts[3] || 0);

        if (paymentId > 0) {
          await supabase
            .from("payments")
            .update({ status: "rejected" })
            .eq("id", paymentId);
        }

        if (Number.isFinite(targetUserId) && targetUserId > 0) {
          await sendMessage(
            targetUserId,
            `${e("error")} <b>የላኩት ደረሰኝ በAdmin ተቀባይነት አላገኘም</b>\n\n` +
            `እባክዎ ትክክለኛ የክፍያ ደረሰኝ/SMS መሆኑን አረጋግጠው እንደገና ይላኩ ወይም ${BOT_CONFIG.supportContact} ያናግሩን።`,
            {
              parse_mode: "HTML",
              reply_markup: {
                inline_keyboard: [
                  [{ text: "እንደገና ሞክር", callback_data: "buy_vip", icon_custom_emoji_id: e_id("back") }],
                ],
              },
              botToken: token,
            }
          ).catch(() => {});
        }

        await editMessageText(
          chatId,
          messageId,
          `❌ <b>ክፍያው ውድቅ ተደርጓል (Rejected)</b>\n\n` +
          `🆔 User ID: <code>${targetUserId}</code>\n` +
          `👮 የወሰነው Admin: <b>${escapeHtml(fullName)}</b>`,
          { parse_mode: "HTML", botToken: token }
        );
        return NextResponse.json({ ok: true });
      }

      return NextResponse.json({ ok: true });
    }

    // ─────────────────────────────────────────────────────────────
    // 2. CHAT MEMBER UPDATES (Channel Guard: Auto-kick expired/non-VIP)
    // ─────────────────────────────────────────────────────────────
    if (update.chat_member) {
      const cm = update.chat_member;
      const channelId = cm.chat.id;
      const user = cm.new_chat_member?.user;
      const userId = user?.id;

      if (user && !user.is_bot && !isAdminUser(userId)) {
        const oldStatus = cm.old_chat_member?.status;
        const newStatus = cm.new_chat_member?.status;
        const joined =
          ["left", "kicked"].includes(oldStatus || "") &&
          ["member", "restricted", "administrator"].includes(newStatus || "");

        if (joined && PROTECTED_CHANNEL_SET.has(Number(channelId))) {
          const isVip = await isVipActiveUser(supabase, userId);
          if (!isVip) {
            // Ban non-VIP user so leaked invite/addlist links cannot be reused until they pay
            await banChatMember(channelId, userId, token).catch(() => {});
            console.log(`Banned non-VIP user ${userId} from channel ${channelId}`);

            // Atomic lock ensures only ONE DM warning is sent even when 49 addlist channels trigger concurrently
            const shouldWarn = await tryClaimNonVipWarning(supabase, userId);
            if (shouldWarn) {
              await sendMessage(
                userId,
                `⚠️ <b>ያለ ክፍያ ወደ VIP ቻናል መግባት አይቻልም!</b>\n\n` +
                `ቻናሎቹን ለመቀላቀል /start ብለው የቪአይፒ ክፍያ ይፈጽሙ።`,
                {
                  parse_mode: "HTML",
                  reply_markup: {
                    inline_keyboard: [[{ text: "💳 VIP ለመቀላቀል / Deposit", callback_data: "buy_vip" }]],
                  },
                  botToken: token,
                }
              ).catch(() => {});
            }
          }
        }
      }
      return NextResponse.json({ ok: true });
    }

    // ─────────────────────────────────────────────────────────────
    // 2. CHAT JOIN REQUESTS (Auto-approve paid VIP users)
    // ─────────────────────────────────────────────────────────────
    if (update.chat_join_request) {
      const cjr = update.chat_join_request;
      const channelId = cjr.chat?.id;
      const user = cjr.from;
      const userId = user?.id;

      if (userId && !user.is_bot) {
        if (isAdminUser(userId)) {
          await approveChatJoinRequest(channelId, userId, token);
          return NextResponse.json({ ok: true });
        }

        const isVip = await isVipActiveUser(supabase, userId);

        if (isVip) {
          await approveChatJoinRequest(channelId, userId, token);
          console.log(`Auto-approved VIP user ${userId} in chat ${channelId}`);
        } else {
          await declineChatJoinRequest(channelId, userId, token);
          console.log(`Declined non-VIP user ${userId} in chat ${channelId}`);
        }
      }
      return NextResponse.json({ ok: true });
    }

    // ─────────────────────────────────────────────────────────────
    // 3. MESSAGES (Text, Photo, Commands)
    // ─────────────────────────────────────────────────────────────
    if (update.message) {
      const msg = update.message;
      const chatId = msg.chat.id;
      const userId = msg.from.id;
      const fullName = [msg.from.first_name, msg.from.last_name].filter(Boolean).join(" ");
      const username = msg.from.username || "No_username";
      const text = (msg.text || "").trim();

      // Ensure user is recorded in Supabase
      try {
        await supabase.from("users").upsert(
          {
            user_id: userId,
            full_name: fullName,
            username: username,
          },
          { onConflict: "user_id" }
        );
      } catch (err) {
        console.warn("User upsert note:", err);
      }

      // Command: /start
      if (text === "/start") {
        if (isAdminUser(userId)) {
          await sendMessage(
            chatId,
            `እንኳን ደህና መጡ አድሚን <b>${fullName}</b>! 👋\n\nየአድሚን ገጽዎን በዌብ ወይም ቦት መጠቀም ይችላሉ።\n\n` +
            `🔗 <b>Vercel Web Dashboard:</b> ን ይክፈቱ\n• ተጠቃሚዎችን ማየት\n• ክፍያዎችን ማፅደቅ\n• VIP ማስጀመር`,
            {
              parse_mode: "HTML",
              reply_markup: {
                inline_keyboard: [
                  [{ text: "📊 Open Web Dashboard", web_app: { url: process.env.NEXT_PUBLIC_APP_URL || "https://wonde-vip-admin.vercel.app" } }],
                  [{ text: "🚪 VIP ቻናሉን ለመቀላቀል", callback_data: "buy_vip" }],
                  [{ text: "📅 የVIP ጊዜዬ", callback_data: "my_status" }],
                ],
              },
              botToken: token,
            }
          );
          return NextResponse.json({ ok: true });
        }

        // Regular User /start
        await sendMessage(
          chatId,
          `ሰላም <b>${fullName}</b> ${e("wave")}\n\n` +
          `ወደ <b>Wonde ${e("smile")}</b> ቦት እንኳን ደህና መጡ።\n\n` +
          `ሁሉንም የቪአይፒ ቻናሎች ለመቀላቀል ከታች ያለውን በተን ይጫኑ።`,
          {
            parse_mode: "HTML",
            reply_markup: {
              inline_keyboard: [
                [{ text: "VIP ቻናሉን ለመቀላቀል", callback_data: "buy_vip", icon_custom_emoji_id: e_id("vip_door") }],
                [{ text: "📅 የVIP ጊዜዬ", callback_data: "my_status" }],
              ],
            },
            botToken: token,
          }
        );
        return NextResponse.json({ ok: true });
      }

      // Command: /status
      if (text === "/status" || text === "📅 የVIP ጊዜዬ") {
        await sendVipStatusMessage(supabase, chatId, userId, token);
        return NextResponse.json({ ok: true });
      }

      // User tapped the bottom persistent menu button: "VIP ቻናሉን ለመቀላቀል"
      if (text.includes("VIP ቻናሉን ለመቀላቀል")) {
        const isVipActive = await isVipActiveUser(supabase, userId);

        if (isVipActive) {
          await sendMessage(chatId, "🔐 <b>VIP መዳረሻ:</b>", {
            parse_mode: "HTML",
            reply_markup: { remove_keyboard: true },
            botToken: token,
          });
          await sendMessage(
            chatId,
            `🚪 <b>VIP ቻናሉን ለመቀላቀል ከታች ያለውን ቁልፍ ይጫኑ:</b>`,
            {
              parse_mode: "HTML",
              protect_content: true,
              reply_markup: {
                inline_keyboard: [
                  [{ text: "VIP ቻናሉን ለመቀላቀል", url: BOT_CONFIG.vipLink, icon_custom_emoji_id: e_id("vip_door") }],
                ],
              },
              botToken: token,
            }
          );
        } else {
          await sendMessage(chatId, "⚠️ <b>ክፍያ ያስፈልጋል:</b>", {
            parse_mode: "HTML",
            reply_markup: { remove_keyboard: true },
            botToken: token,
          });
          await sendMessage(
            chatId,
            `⚠️ <b>ይቅርታ! VIP ቻናሉን ለመቀላቀል ንቁ የቪአይፒ ክፍያ ያስፈልጋል።</b>\n\nከታች ከተዘረዘሩት ጥቅሎች የሚፈልጉትን ይምረጡ:`,
            {
              parse_mode: "HTML",
              reply_markup: {
                inline_keyboard: [
                  [{ text: "VIP ቻናሉን ለመቀላቀል", callback_data: "buy_vip", icon_custom_emoji_id: e_id("vip_door") }],
                ],
              },
              botToken: token,
            }
          );
        }
        return NextResponse.json({ ok: true });
      }

      // 1. Check if user shared phone via Telegram Contact
      if (msg.contact) {
        let phone = msg.contact.phone_number;
        if (phone && !phone.startsWith("+") && !phone.startsWith("0")) {
          phone = "+" + phone;
        }

        const { data: userRow } = await supabase
          .from("users")
          .update({ phone })
          .eq("user_id", userId)
          .select()
          .single();

        const selectedPkg = pendingUserPackage.get(userId) || "1month";

        await sendMessage(
          chatId,
          `✅ <b>ስልክዎ ተመዝግቧል:</b> <code>${phone}</code>\n\nአሁን የክፍያ ዘዴዎን ይምረጡ:`,
          {
            parse_mode: "HTML",
            reply_markup: { remove_keyboard: true },
            botToken: token,
          }
        );

        await sendMessage(
          chatId,
          `${e("wallet")} የክፍያ ዘዴ ይምረጡ:`,
          {
            parse_mode: "HTML",
            reply_markup: {
              inline_keyboard: [
                [{ text: "Telebirr", callback_data: `pay_tele_${selectedPkg}`, icon_custom_emoji_id: e_id("telebirr") }],
                [{ text: "CBE Birr", callback_data: `pay_cbe_${selectedPkg}`, icon_custom_emoji_id: e_id("cbe") }],
                [{ text: "Bank of Abyssinia", callback_data: `pay_boa_${selectedPkg}`, icon_custom_emoji_id: e_id("abyssinia") }],
                [{ text: "Awash Bank", callback_data: `pay_awash_${selectedPkg}` }],
                [
                  { text: "Back", callback_data: "make_deposit", icon_custom_emoji_id: e_id("back") },
                  { text: "Cancel Order", callback_data: "cancel_order", icon_custom_emoji_id: e_id("cancel") },
                ],
              ],
            },
            botToken: token,
          }
        );
        return NextResponse.json({ ok: true });
      }

      // 2. Check if user typed a phone number (e.g. 0911223344, 0711223344, +251911223344)
      const cleanPhoneCandidate = text.replace(/[\s\-]/g, "");
      if (/^(?:\+?251|0)?[79]\d{8}$/.test(cleanPhoneCandidate)) {
        let formattedPhone = cleanPhoneCandidate;
        if (formattedPhone.startsWith("251")) formattedPhone = "+" + formattedPhone;
        else if (formattedPhone.startsWith("9") || formattedPhone.startsWith("7")) formattedPhone = "0" + formattedPhone;

        const { data: userRow } = await supabase
          .from("users")
          .update({ phone: formattedPhone })
          .eq("user_id", userId)
          .select()
          .single();

        const selectedPkg = pendingUserPackage.get(userId) || "1month";

        await sendMessage(
          chatId,
          `✅ <b>ስልክዎ ተመዝግቧል:</b> <code>${formattedPhone}</code>\n\nአሁን የክፍያ ዘዴዎን ይምረጡ:`,
          {
            parse_mode: "HTML",
            reply_markup: { remove_keyboard: true },
            botToken: token,
          }
        );

        await sendMessage(
          chatId,
          `${e("wallet")} የክፍያ ዘዴ ይምረጡ:`,
          {
            parse_mode: "HTML",
            reply_markup: {
              inline_keyboard: [
                [{ text: "Telebirr", callback_data: `pay_tele_${selectedPkg}`, icon_custom_emoji_id: e_id("telebirr") }],
                [{ text: "CBE Birr", callback_data: `pay_cbe_${selectedPkg}`, icon_custom_emoji_id: e_id("cbe") }],
                [{ text: "Bank of Abyssinia", callback_data: `pay_boa_${selectedPkg}`, icon_custom_emoji_id: e_id("abyssinia") }],
                [{ text: "Awash Bank", callback_data: `pay_awash_${selectedPkg}` }],
                [
                  { text: "Back", callback_data: "make_deposit", icon_custom_emoji_id: e_id("back") },
                  { text: "Cancel Order", callback_data: "cancel_order", icon_custom_emoji_id: e_id("cancel") },
                ],
              ],
            },
            botToken: token,
          }
        );
        return NextResponse.json({ ok: true });
      }

      // Receipt Verification Trigger: (Photo, Document/PDF, or Text matching TID / SMS / Link)
      let verifyInput: Buffer | string | null = null;

      if (msg.photo && msg.photo.length > 0) {
        const highestPhoto = msg.photo[msg.photo.length - 1];
        const fileInfo = await getFile(highestPhoto.file_id, token);
        if (fileInfo?.ok && fileInfo?.result?.file_path) {
          const downloadUrl = `https://api.telegram.org/file/bot${token}/${fileInfo.result.file_path}`;
          const res = await fetch(downloadUrl);
          if (res.ok) {
            const arrayBuf = await res.arrayBuffer();
            verifyInput = Buffer.from(arrayBuf);
          }
        }
      } else if (msg.document) {
        const doc = msg.document;
        const mime = (doc.mime_type || "").toLowerCase();
        const fileName = (doc.file_name || "").toLowerCase();
        const fileInfo = await getFile(doc.file_id, token);
        if (fileInfo?.ok && fileInfo?.result?.file_path) {
          const downloadUrl = `https://api.telegram.org/file/bot${token}/${fileInfo.result.file_path}`;
          const res = await fetch(downloadUrl);
          if (res.ok) {
            const docBuf = Buffer.from(await res.arrayBuffer());
            if (mime.startsWith("image/") || /\.(png|jpe?g|webp)$/i.test(fileName)) {
              verifyInput = docBuf;
            } else if (mime.includes("pdf") || fileName.endsWith(".pdf")) {
              const pdfTarget = extractVerificationTargetFromPdf(docBuf);
              if (pdfTarget) {
                verifyInput = pdfTarget;
              } else {
                await sendMessage(
                  chatId,
                  `${e("error")} ከ PDF ፋይሉ ላይ የክፍያ ሊንክ ወይም ቁጥር ማንበብ አልተቻለም። እባክዎ የደረሰኙን ሊንክ ወይም screenshot ይላኩ።`,
                  { parse_mode: "HTML", botToken: token }
                );
                return NextResponse.json({ ok: true });
              }
            }
          }
        }
      } else if (text && text.length >= 6) {
        // User sent a text (TID, bank SMS, or URL)
        verifyInput = text;
      }

      if (verifyInput) {
        const procMsg = await sendMessage(
          chatId,
          `${e("processing")} ደረሰኙን በማረጋገጥ ላይ ነኝ ${e("black_circle")}`,
          { parse_mode: "HTML", botToken: token }
        );

        let verification = await verifyPayment(verifyInput);

        // If not verified directly via URL/QR, check if it's a full Bank SMS paste
        if (!verification.verified && typeof verifyInput === "string") {
          const parsedSms = parseBankSms(verifyInput);
          if (parsedSms.isBankSms && (parsedSms.receiptUrl || parsedSms.txnReference)) {
            const smsTarget = parsedSms.receiptUrl || parsedSms.txnReference;
            verification = await verifyPayment(smsTarget);

            if (!verification.verified && parsedSms.amount >= 300) {
              if (parsedSms.direction === "credit") {
                verification = {
                  verified: false,
                  bank: parsedSms.bank as any,
                  txnReference: parsedSms.txnReference || smsTarget,
                  amount: parsedSms.amount,
                  currency: "ETB",
                  status: "FAILED",
                  error: "❌ የገቢ (Credit) SMS አይደለም — እባክዎ ክፍያ የከፈሉበትን የወጪ (Debit) SMS ይላኩ።",
                };
              } else {
                verification = {
                  verified: true,
                  bank: parsedSms.bank as any,
                  txnReference: (parsedSms.txnReference || smsTarget).toUpperCase(),
                  amount: parsedSms.amount,
                  currency: "ETB",
                  senderName: parsedSms.senderName || parsedSms.account || undefined,
                  senderAccount: parsedSms.account,
                  recipientName: parsedSms.recipientName,
                  status: "SUCCESS",
                };
              }
            }
          }
        }

        // Clean up "Verifying..." message
        if (procMsg?.ok && procMsg?.result?.message_id) {
          deleteMessage(chatId, procMsg.result.message_id, token).catch(() => {});
        }

        // Validate recipient & minimum amount on verified result
        if (verification.verified) {
          const recipientCheck = verifyRecipientMatchesConfig(verification);
          if (!recipientCheck.ok) {
            verification = {
              ...verification,
              verified: false,
              status: "FAILED",
              error: recipientCheck.reason,
            };
          } else if ((verification.amount || 0) < 300) {
            verification = {
              ...verification,
              verified: false,
              status: "FAILED",
              error: `❌ የከፈሉት ${verification.amount} ብር ከዝቅተኛው የ 1 ወር ጥቅል (300 ብር) ያነሰ ነው።`,
            };
          }
        }

        // If verified successfully!
        if (verification.verified && verification.txnReference) {
          const tid = verification.txnReference;
          const amount = verification.amount || 300;
          const pkg = getPackageForAmount(amount);
          
          // 1. Check duplicate payment in Supabase
          const { data: existingPayment } = await supabase
            .from("payments")
            .select("id")
            .eq("transaction_id", tid)
            .maybeSingle();

          if (existingPayment) {
            await sendMessage(
              chatId,
              `${e("error")} <b>ትራንዛክሽን ቁጥሩ አስቀድሞ ጥቅም ላይ ውሏል!</b>\nእባክዎ ትክክለኛ አዲስ ቁጥር ይላኩ።`,
              { parse_mode: "HTML", botToken: token }
            );
            return NextResponse.json({ ok: true });
          }

          // 2. Fetch user's registered profile (phone & name)
          const { data: userProfile } = await supabase
            .from("users")
            .select("phone, full_name")
            .eq("user_id", userId)
            .maybeSingle();

          const finalPhone =
            (userProfile?.phone && userProfile.phone !== "None" && userProfile.phone.trim())
              ? userProfile.phone
              : (verification.senderPhone || "None");

          const payerName =
            verification.senderName?.trim() ||
            verification.senderAccount?.trim() ||
            (verification.senderPhone ? `Account (${verification.senderPhone})` : (userProfile?.full_name || fullName || "N/A"));

          const bankName = verification.bank.toUpperCase();

          // Save payment to Supabase
          const { error: payInsertErr } = await supabase.from("payments").insert({
            user_id: userId,
            payer_name: payerName,
            phone: finalPhone,
            transaction_id: tid,
            amount: amount,
            bank: bankName,
            status: "approved",
          });

          if (payInsertErr) {
            console.error("Payment insert error:", payInsertErr);
            if (payInsertErr.code === "23505") {
              await sendMessage(
                chatId,
                `${e("error")} <b>ትራንዛክሽን ቁጥሩ አስቀድሞ ጥቅም ላይ ውሏል!</b>`,
                { parse_mode: "HTML", botToken: token }
              );
              return NextResponse.json({ ok: true });
            }
          }

          // 3. Activate VIP Subscription in Supabase (stacking remaining days if already active)
          const { data: existingVipRow } = await supabase
            .from("users")
            .select("expiry_date")
            .eq("user_id", userId)
            .maybeSingle();

          const nowIso = new Date().toISOString();
          const expiryDate = calculateStackedExpiry(existingVipRow?.expiry_date, pkg.days);
          const { error: vipErr } = await supabase.from("users").upsert(
            {
              user_id: userId,
              full_name: fullName,
              username: username,
              is_vip: 1,
              start_date: nowIso,
              expiry_date: expiryDate,
              updated_at: nowIso,
            },
            { onConflict: "user_id" }
          );

          if (vipErr) {
            console.error("VIP activation upsert error:", vipErr);
          }

          // Unban from all VIP channels in batches so previously expired users can rejoin
          await unbanFromAllVipChannels(userId, token);
          await clearNonVipWarning(supabase, userId);

          // 4. Send Success and VIP Link with authentic premium emojis
          const methodIcon =
            bankName === "CBE" ? e("cbe") : bankName === "BOA" || bankName === "ABYSSINIA" ? e("abyssinia") : e("telebirr");
          const expFormatted = new Date(expiryDate).toLocaleDateString("en-GB", {
            year: "numeric",
            month: "short",
            day: "numeric",
          });

          const successMsg =
            `${e("green_check")} <b>ክፍያዎ ተረጋግጧል!</b>\n\n` +
            `የክፍያ ዘዴ: ${methodIcon} <b>${bankName}</b>\n` +
            `${e("msg_tele")} ቴሌ ስም: <b>${fullName}</b>\n` +
            `${e("msg_payer")} ከፋይ ስም (Bank): <b>${payerName}</b>\n` +
            `${e("msg_phone")} ስልክ: <b>${finalPhone}</b>\n` +
            `${e("msg_amount")} መጠን: <b>${amount} ብር</b>\n` +
            `${e("msg_tid")} TID: <code>${tid}</code>\n` +
            `${e("msg_userid")} User ID: <code>${userId}</code>\n` +
            `📅 የሚያበቃበት ቀን: <b>${expFormatted}</b>\n\n` +
            `🎉 <b>እንኳን ደስ አለዎት! የVIP አባልነትዎ ተጀምሯል።</b>\n\n` +
            `ከታች ያለውን <b>"VIP ቻናሉን ለመቀላቀል"</b> የሚለውን ቁልፍ በመጫን ቻናሎቹን ይቀላቀሉ:`;

          // 1. Remove the bottom reply keyboard
          await sendMessage(chatId, "🔐 <b>የVIP አባልነትዎ ነቅቷል!</b>", {
            parse_mode: "HTML",
            reply_markup: { remove_keyboard: true },
            botToken: token,
          });

          // 2. Send success message with the INLINE button below it
          const vipMsgRes = await sendMessage(chatId, successMsg, {
            parse_mode: "HTML",
            protect_content: true,
            reply_markup: {
              inline_keyboard: [
                [
                  {
                    text: "🚪 VIP ቻናሉን ለመቀላቀል",
                    url: BOT_CONFIG.vipLink,
                    icon_custom_emoji_id: e_id("vip_door"),
                  },
                ],
              ],
            },
            botToken: token,
          });
          if (!vipMsgRes?.ok) {
            await sendMessage(chatId, successMsg, {
              parse_mode: "HTML",
              protect_content: true,
              reply_markup: {
                inline_keyboard: [
                  [{ text: "🚪 VIP ቻናሉን ለመቀላቀል", url: BOT_CONFIG.vipLink }],
                ],
              },
              botToken: token,
            });
          }

          // 5. Notify Admins
          for (const adminId of BOT_CONFIG.adminIds) {
            try {
              await sendMessage(
                adminId,
                `${e("bell")} <b>አዲስ ክፍያ ተረጋግጧል!</b>\n\n` +
                `👤 User: <b>${fullName}</b> (@${username})\n` +
                `🆔 User ID: <code>${userId}</code>\n` +
                `🏦 Bank: <b>${bankName}</b>\n` +
                `💵 Amount: <b>${amount} ETB</b>\n` +
                `🔢 TID: <code>${tid}</code>`,
                { parse_mode: "HTML", botToken: token }
              );
            } catch (err) {
              console.warn(`Notify admin ${adminId} error:`, err);
            }
          }

          return NextResponse.json({ ok: true });
        } else {
          // Verification failed — offer manual admin forwarding + retry
          await sendMessage(
            chatId,
            `${e("error")} <b>ደረሰኙ አልተረጋገጠም</b>\n\n${verification.error || "የተላከው መረጃ ትክክለኛ የክፍያ ደረሰኝ አይደለም።"}\n\n` +
            `📩 ትክክለኛ ክፍያ ከፈጸሙ ከታች ያለውን <b>"ለ Admin ላክ"</b> በተን በመጫን ደረሰኙን በቀጥታ ለAdmin መላክ ይችላሉ።\n` +
            `${e("bell")} ችግር ካጋጠመዎት ➡️ ${BOT_CONFIG.supportContact} ያናግሩን።`,
            {
              parse_mode: "HTML",
              reply_markup: {
                inline_keyboard: [
                  [{ text: "📩 ለ Admin ላክ (Manual Review)", callback_data: `manual_${msg.message_id}` }],
                  [{ text: "እንደገና ሞክር", callback_data: "buy_vip", icon_custom_emoji_id: e_id("back") }],
                ],
              },
              botToken: token,
            }
          );
          return NextResponse.json({ ok: true });
        }
      }

      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ ok: true });
  } catch (error: any) {
    console.error("Telegram webhook error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function GET() {
  return NextResponse.json({
    status: "online",
    bot: BOT_CONFIG.botUsername,
    message: "Wonde VIP Telegram Webhook is active and running on Vercel.",
  });
}
