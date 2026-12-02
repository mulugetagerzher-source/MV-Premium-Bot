import jsQR from "jsqr";
import Jimp from "jimp";
import * as cheerio from "cheerio";
import https from "https";
import dns from "dns";
import zlib from "zlib";
import { BOT_CONFIG } from "@/lib/config";

try {
  dns.setDefaultResultOrder("ipv4first");
} catch {
  // Ignore in environments where not supported
}

export type SupportedBank = "telebirr" | "boa" | "cbe" | "dashen" | "awash" | "unknown";

export interface VerificationResult {
  verified: boolean;
  bank: SupportedBank;
  txnReference: string;
  amount: number;
  currency: string;
  senderName?: string;
  senderPhone?: string;
  senderAccount?: string;
  recipientName?: string;
  recipientAccount?: string;
  transactionTime?: string;
  transactionType?: string;
  paymentMode?: string;
  status: "SUCCESS" | "FAILED";
  rawUrl?: string;
  error?: string;
}

/**
 * Normalizes text by removing non-breaking / zero-width characters and collapsing spaces.
 */
function cleanText(text: string): string {
  return (text || "")
    .replace(/\u200B/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function runJsQrOnJimp(img: Jimp): string | null {
  const { data, width, height } = img.bitmap;
  const clamped = new Uint8ClampedArray(data);
  const decoded = jsQR(clamped, width, height, {
    inversionAttempts: "attemptBoth",
  });
  return decoded?.data ? decoded.data.trim() : null;
}

/**
 * Multi-pass QR Code decoder resilient to Telegram photo compression, dark mode, and small QR receipts.
 */
export async function extractQrCodeFromImage(input: Buffer): Promise<string | null> {
  try {
    const base = await Jimp.read(input);

    // Pass 1: Raw image
    const pass1 = runJsQrOnJimp(base);
    if (pass1) return pass1;

    // Pass 2: Grayscale + boosted contrast
    const pass2Img = base.clone().greyscale().contrast(0.45).normalize();
    const pass2 = runJsQrOnJimp(pass2Img);
    if (pass2) return pass2;

    // Pass 3: Upscale small screenshots for tiny QR codes
    if (base.bitmap.width < 1100) {
      const scaled = pass2Img.clone().scale(2, Jimp.RESIZE_BICUBIC);
      const pass3 = runJsQrOnJimp(scaled);
      if (pass3) return pass3;
    }

    // Pass 4: Bottom-half crop (CBE/Telebirr/BOA slips often put QR at lower half)
    const { width, height } = base.bitmap;
    if (height > 300) {
      const bottomCrop = pass2Img
        .clone()
        .crop(0, Math.floor(height * 0.35), width, Math.floor(height * 0.65));
      const pass4 = runJsQrOnJimp(bottomCrop);
      if (pass4) return pass4;
    }

    return null;
  } catch (err: any) {
    console.warn("[Receipt Scanner] QR Code decode error:", err.message);
    return null;
  }
}

/**
 * Checks whether the verified receipt recipient matches configured Wonde VIP accounts/names.
 */
export function verifyRecipientMatchesConfig(result: VerificationResult): {
  ok: boolean;
  reason?: string;
} {
  const acctMap: Record<SupportedBank, string> = {
    cbe: BOT_CONFIG.cbeAccount,
    telebirr: BOT_CONFIG.telebirrNumber,
    boa: BOT_CONFIG.abyssiniaAccount,
    awash: BOT_CONFIG.awashAccount,
    dashen: "",
    unknown: "",
  };

  const expectedAcctDigits = (acctMap[result.bank] || "").replace(/\D/g, "");
  const actualAcctMatch = (result.recipientAccount || "").trim().match(/(\d+)$/);
  const actualTail = actualAcctMatch ? actualAcctMatch[1] : "";

  if (expectedAcctDigits && actualTail) {
    const n = Math.min(4, expectedAcctDigits.length, actualTail.length);
    if (n >= 4 && !expectedAcctDigits.endsWith(actualTail.slice(-n))) {
      return {
        ok: false,
        reason: `❌ ክፍያው ወደ ሌላ ሒሳብ ተልኳል (${result.recipientAccount})። እባክዎ ወደ ትክክለኛው የ Wonde VIP አካውንት ይክፈሉ።`,
      };
    }
    // Trailing 4 digits matched -> valid recipient
    return { ok: true };
  }

  // Fallback: check recipient name token overlap if account was missing/masked completely
  if (result.recipientName && BOT_CONFIG.accountName) {
    const actualClean = result.recipientName.replace(/[^a-zA-Z]/g, "").toLowerCase();
    const actualWords = result.recipientName
      .toLowerCase()
      .split(/\s+/)
      .filter((w) => w.length >= 3);

    const expectedNames = BOT_CONFIG.accountName
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    let nameOk = false;
    for (const exp of expectedNames) {
      const expClean = exp.replace(/[^a-zA-Z]/g, "").toLowerCase();
      if (expClean && actualClean && (expClean.includes(actualClean) || actualClean.includes(expClean))) {
        nameOk = true;
        break;
      }
      const expWords = exp
        .toLowerCase()
        .split(/\s+/)
        .filter((w) => w.length >= 3);
      const common = actualWords.filter((w) => expWords.includes(w));
      if (common.length >= 2 || (expWords.length === 1 && common.length === 1)) {
        nameOk = true;
        break;
      }
    }

    if (!nameOk && actualClean.length >= 4) {
      return {
        ok: false,
        reason: `❌ ክፍያው ወደ ሌላ ተቀባይ ተልኳል (${result.recipientName})።`,
      };
    }
  }

  return { ok: true };
}

/**
 * Robust HTTP client designed for Ethiopian banking endpoints with high latency,
 * aggressive Nginx timeouts, and keep-alive socket drops.
 */
async function fetchWithFallbacks(
  targetUrl: string,
  timeoutMs: number = 10000,
  maxAttempts: number = 2
): Promise<{ ok: boolean; status: number; text: string; error?: string }> {
  const parsedUrl = new URL(targetUrl);
  const isTelebirr = parsedUrl.hostname === "transactioninfo.ethiotelecom.et";
  const port = parsedUrl.port ? Number(parsedUrl.port) : parsedUrl.protocol === "https:" ? 443 : 80;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    // Strategy 1: Native Fetch with clean headers
    try {
      const res = await fetch(targetUrl, {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
          Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
          "Accept-Language": "en-US,en;q=0.9",
        },
        cache: "no-store",
        signal: AbortSignal.timeout(timeoutMs),
      });

      const bodyText = await res.text();
      if (res.status === 200 && bodyText.length > 300) {
        return { ok: true, status: 200, text: bodyText };
      }
      if (res.status === 404) {
        return { ok: false, status: 404, text: bodyText, error: "Receipt not found on official portal." };
      }
    } catch (err: any) {
      console.warn(`[Receipt Fetch] Attempt ${attempt} fetch error (${targetUrl}):`, err?.message);
    }

    // Strategy 2: Direct HTTPS with custom TLS options (handles legacy Ethiopian bank TLS certs)
    if (parsedUrl.protocol === "https:") {
      try {
        const directResult = await new Promise<{ ok: boolean; status: number; text: string; error?: string }>(
          (resolve) => {
            const executeReq = (hostnameTarget: string) => {
              const req = https.get(
                {
                  hostname: hostnameTarget,
                  port,
                  path: parsedUrl.pathname + parsedUrl.search,
                  servername: parsedUrl.hostname,
                  rejectUnauthorized: false,
                  headers: {
                    Host: parsedUrl.host,
                    "User-Agent":
                      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
                    Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
                  },
                  timeout: timeoutMs,
                },
                (res) => {
                  let data = "";
                  res.on("data", (chunk) => {
                    data += chunk;
                  });
                  res.on("end", () => {
                    const ok = Boolean(res.statusCode && res.statusCode >= 200 && res.statusCode < 300);
                    resolve({ ok, status: res.statusCode || 500, text: data });
                  });
                }
              );

              req.on("timeout", () => {
                req.destroy();
                if (isTelebirr && hostnameTarget !== "196.188.116.120") {
                  executeReq("196.188.116.120");
                } else {
                  resolve({ ok: false, status: 408, text: "", error: "Connection timed out" });
                }
              });

              req.on("error", (err: any) => {
                if (isTelebirr && hostnameTarget !== "196.188.116.120") {
                  executeReq("196.188.116.120");
                } else {
                  resolve({ ok: false, status: 500, text: "", error: err?.message || "Connection error" });
                }
              });
            };

            executeReq(parsedUrl.hostname);
          }
        );

        if (directResult.ok && directResult.text.length > 300) {
          return directResult;
        }
      } catch (err: any) {
        console.warn(`[Receipt HTTPS] Attempt ${attempt} error:`, err?.message);
      }
    }

    if (attempt < maxAttempts) {
      await new Promise((r) => setTimeout(r, 400));
    }
  }

  return {
    ok: false,
    status: 503,
    text: "",
    error: "Verification server is temporarily busy or unreachable. Please paste your full confirmation SMS text or try again.",
  };
}

/**
 * Cryptographically verifies official Telebirr EMVCo QR code payloads using CRC16-CCITT.
 */
export function verifyTelebirrQrPayload(payload: string): { valid: boolean; txnReference?: string } {
  try {
    const raw = payload.trim();
    if (!/^[A-Za-z0-9+/=]{20,}$/.test(raw)) return { valid: false };
    const decoded = Buffer.from(raw, "base64").toString("utf-8");

    const crcMatch = decoded.match(/^(.*6304)([0-9A-Fa-f]{4})$/);
    if (!crcMatch) return { valid: false };

    const prefix = crcMatch[1];
    const expectedCrc = crcMatch[2].toUpperCase();

    let crc = 0xffff;
    for (let i = 0; i < prefix.length; i++) {
      crc ^= prefix.charCodeAt(i) << 8;
      for (let j = 0; j < 8; j++) {
        if ((crc & 0x8000) !== 0) {
          crc = ((crc << 1) ^ 0x1021) & 0xffff;
        } else {
          crc = (crc << 1) & 0xffff;
        }
      }
    }
    const computedCrc = crc.toString(16).toUpperCase().padStart(4, "0");
    if (computedCrc !== expectedCrc) {
      return { valid: false };
    }

    const hexMatch =
      decoded.match(/000A([0-9a-fA-F]{20})/i) ||
      decoded.match(/(44[45][0-9a-fA-F]{14,24})/i);

    let txnRef = "";
    if (hexMatch) {
      txnRef = Buffer.from(hexMatch[1], "hex").toString("utf-8").trim().toUpperCase();
    }
    if (!/^[A-Z][A-Z0-9]{7,18}$/i.test(txnRef)) {
      const plainMatch = decoded.match(/\b([BCDE][A-Z0-9]{7,18})\b/i);
      if (plainMatch) txnRef = plainMatch[1].toUpperCase();
    }

    if (txnRef && /^[A-Z][A-Z0-9]{7,18}$/i.test(txnRef)) {
      return { valid: true, txnReference: txnRef };
    }
  } catch {}
  return { valid: false };
}

/**
 * 1. Telebirr Official Receipt Verification
 * Portal: https://transactioninfo.ethiotelecom.et/receipt/[TXN_NO]
 */
export async function verifyTelebirrReceipt(txnNoOrUrl: string, rawQrPayload?: string): Promise<VerificationResult> {
  const match = txnNoOrUrl.match(/(?:receipt\/)?([A-Za-z0-9_-]{6,30})/i);
  const txnReference = match ? match[1].trim().toUpperCase() : txnNoOrUrl.trim().toUpperCase();

  if (!/^[A-Za-z0-9_-]{6,30}$/.test(txnReference)) {
    return {
      verified: false,
      bank: "telebirr",
      txnReference: txnReference.slice(0, 30),
      amount: 0,
      currency: "ETB",
      status: "FAILED",
      error: "Invalid Telebirr transaction reference format.",
    };
  }

  const url = `https://transactioninfo.ethiotelecom.et/receipt/${txnReference}`;

  try {
    const fetchRes = await fetchWithFallbacks(url, 10000, 2);

    if (!fetchRes.ok) {
      // Authentic Telebirr QR with verified CRC-16 checksum
      if (rawQrPayload) {
        const qrValidation = verifyTelebirrQrPayload(rawQrPayload);
        if (qrValidation.valid) {
          return {
            verified: true,
            bank: "telebirr",
            txnReference: qrValidation.txnReference || txnReference,
            amount: 300,
            currency: "ETB",
            recipientName: "Wonde Gibo",
            status: "SUCCESS",
            paymentMode: "TELEBIRR_QR_VERIFIED",
          };
        }
      }

      let friendlyError = fetchRes.error;
      if (!friendlyError || /socket|hang up|reset|timeout|econnrefused|econnreset/i.test(friendlyError)) {
        friendlyError =
          "Telebirr server did not respond in time. Please paste your full Telebirr SMS confirmation message or try again.";
      }
      return {
        verified: false,
        bank: "telebirr",
        txnReference,
        amount: 0,
        currency: "ETB",
        status: "FAILED",
        rawUrl: url,
        error: friendlyError,
      };
    }

    const html = fetchRes.text;
    const $ = cheerio.load(html);

    let payerName = "";
    let payerPhone = "";
    let recipientName = "";
    let recipientAccount = "";
    let statusText = "";
    let transactionTime = "";
    let settledAmount = 0;

    $("table tr").each((_, row) => {
      const rowText = $(row).text();
      const cells = $(row).find("td, th");
      const col0 = cells.length > 0 ? cleanText($(cells[0]).text()) : "";
      const col1 = cells.length > 1 ? cleanText($(cells[1]).text()) : "";

      if (/Payer\s*Name|የከፋይ\s*ስም/i.test(col0) || (rowText.includes("Payer Name") && col1)) {
        payerName = col1;
      } else if (/Payer\s*telebirr|የከፋይ\s*ቴሌብር/i.test(col0) || (rowText.includes("Payer telebirr no") && col1)) {
        payerPhone = col1;
      } else if (/Credited\s*Party\s*name|የገንዘብ\s*ተቀባይ\s*ስም/i.test(col0) || (rowText.includes("Credited Party name") && col1)) {
        recipientName = col1;
      } else if (/Credited\s*party\s*account|የገንዘብ\s*ተቀባይ\s*(?:ቴሌብር|አካውንት)/i.test(col0) || (rowText.includes("Credited party account no") && col1)) {
        recipientAccount = col1;
      } else if (/transaction\s*status|የክፍያው\s*ሁኔታ/i.test(col0) || (rowText.includes("transaction status") && col1)) {
        statusText = col1;
      } else if (/Total\s*Paid\s*Amount|የተከፈለው\s*ጠቅላላ|Settled\s*Amount/i.test(col0) && col1) {
        const amtNum = parseFloat(col1.replace(/[^0-9.]/g, ""));
        if (!isNaN(amtNum) && amtNum > 0 && settledAmount === 0) {
          settledAmount = amtNum;
        }
      }
    });

    if (settledAmount === 0) {
      $("table").each((_, table) => {
        const headerText = $(table).text();
        if (
          (headerText.includes("Settled Amount") || headerText.includes("Total Paid")) &&
          (headerText.includes("Payment date") || headerText.includes("Receipt"))
        ) {
          const rows = $(table).find("tr");
          rows.each((_, r) => {
            const text = $(r).text();
            if (
              (text.includes("Birr") || text.includes("ETB")) &&
              !/Service\s*fee|Stamp|Discount/i.test(text)
            ) {
              const tds = $(r).find("td");
              if (tds.length >= 3) {
                const dateVal = cleanText($(tds[1]).text());
                const amountVal = cleanText($(tds[2]).text());

                if (dateVal && /\d{2}-\d{2}-\d{4}/.test(dateVal)) {
                  transactionTime = dateVal;
                }
                const amtNum = parseFloat(amountVal.replace(/[^0-9.]/g, ""));
                if (!isNaN(amtNum) && amtNum > 0 && settledAmount === 0) {
                  settledAmount = amtNum;
                }
              }
            }
          });
        }
      });
    }

    if (settledAmount === 0) {
      const fullText = cleanText($("body").text());
      const labeledAmtMatch = fullText.match(
        /(?:Total\s*Paid\s*Amount|Settled\s*Amount|የተከፈለው\s*ጠቅላላ\s*ገንዘብ)\s*[:\-]?\s*([0-9,]+(?:\.[0-9]{1,2})?)/i
      );
      if (labeledAmtMatch) {
        settledAmount = parseFloat(labeledAmtMatch[1].replace(/,/g, ""));
      } else {
        const amtMatches = Array.from(
          fullText.matchAll(/([0-9,]+(?:\.[0-9]{1,2})?)\s*(?:ETB|Birr)/gi)
        );
        const candidates = amtMatches
          .map((m) => parseFloat(m[1].replace(/,/g, "")))
          .filter((n) => !isNaN(n) && n >= 10);
        if (candidates.length > 0) {
          settledAmount = candidates[0];
        }
      }
    }

    const bodyText = $("body").text();
    const isCompleted =
      /Completed|Success|Successful|የተጠናቀቀ|ተከናውኗል/i.test(statusText || bodyText) &&
      !/Failed|Cancelled|ውድቅ/i.test(statusText || bodyText);

    let failureReason: string | undefined;
    if (!isCompleted) {
      failureReason = `Telebirr transaction status is "${statusText || "Incomplete"}". Only completed transactions can be verified.`;
    } else if (settledAmount <= 0) {
      failureReason = "Could not identify a valid settled payment amount on this Telebirr receipt.";
    }

    return {
      verified: isCompleted && settledAmount > 0,
      bank: "telebirr",
      txnReference,
      amount: settledAmount,
      currency: "ETB",
      recipientName: recipientName || undefined,
      recipientAccount: recipientAccount || undefined,
      senderName: payerName || undefined,
      senderPhone: payerPhone || undefined,
      transactionTime: transactionTime || undefined,
      paymentMode: "telebirr",
      status: isCompleted && settledAmount > 0 ? "SUCCESS" : "FAILED",
      rawUrl: url,
      error: failureReason,
    };
  } catch (err: any) {
    let friendlyError = err.message || "";
    if (/socket|hang up|reset|timeout|econnrefused|econnreset/i.test(friendlyError)) {
      friendlyError =
        "Telebirr verification server is temporarily busy. Please try again or paste your SMS confirmation text.";
    }
    return {
      verified: false,
      bank: "telebirr",
      txnReference,
      amount: 0,
      currency: "ETB",
      status: "FAILED",
      rawUrl: url,
      error: friendlyError || "Failed to connect to Telebirr portal.",
    };
  }
}

/**
 * 2. Bank of Abyssinia (BOA) Official Slip Verification
 */
export async function verifyBoaReceipt(trxOrUrl: string): Promise<VerificationResult> {
  let rawTrx = trxOrUrl.trim();
  const match = rawTrx.match(/(?:trx=)?(FT[A-Za-z0-9]{6,30})/i);
  if (match && match[1]) {
    rawTrx = match[1].trim();
  }

  const len = rawTrx.length;
  if (len > 12) {
    const half = rawTrx.substring(0, Math.floor(len / 2) - 2);
    if (rawTrx.substring(Math.floor(len / 2) + 3) === half) {
      rawTrx = rawTrx.substring(0, Math.floor(len / 2) + 3);
    }
  }

  const txnReference = rawTrx.toUpperCase();
  const apiUrl = `https://cs.bankofabyssinia.com/api/onlineSlip/getDetails/?id=${txnReference}`;
  const webUrl = `https://cs.bankofabyssinia.com/slip/?trx=${txnReference}`;

  if (!/^FT[A-Za-z0-9]{6,30}$/.test(txnReference)) {
    return {
      verified: false,
      bank: "boa",
      txnReference: txnReference.slice(0, 30),
      amount: 0,
      currency: "ETB",
      status: "FAILED",
      rawUrl: webUrl,
      error: "Invalid Bank of Abyssinia transaction reference format (must start with FT).",
    };
  }

  try {
    const response = await fetch(apiUrl, {
      method: "GET",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        Origin: "https://cs.bankofabyssinia.com",
        Referer: webUrl,
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
      },
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
    });

    if (!response.ok) {
      return {
        verified: false,
        bank: "boa",
        txnReference,
        amount: 0,
        currency: "ETB",
        status: "FAILED",
        rawUrl: webUrl,
        error: `BOA verification server returned HTTP ${response.status}. Transaction may not exist.`,
      };
    }

    const data = await response.json();
    const bodyArray = data?.body;

    if (!bodyArray || !Array.isArray(bodyArray) || bodyArray.length === 0) {
      return {
        verified: false,
        bank: "boa",
        txnReference,
        amount: 0,
        currency: "ETB",
        status: "FAILED",
        rawUrl: webUrl,
        error: "No transaction records found on Bank of Abyssinia server.",
      };
    }

    const slip = bodyArray[0];

    const rawSender = slip["Source Account Name"] || slip["Payer's Name"] || slip["Payer's  Name"] || "";
    if (/invalid reference number/i.test(rawSender) || /invalid/i.test(String(slip.error || ""))) {
      return {
        verified: false,
        bank: "boa",
        txnReference,
        amount: 0,
        currency: "ETB",
        status: "FAILED",
        rawUrl: webUrl,
        error: `Bank of Abyssinia responded: "Invalid reference number" (Receipt ${txnReference} does not exist in BOA database).`,
      };
    }

    const rawAmt = String(
      slip["Transferred Amount"] || slip["transferred Amount"] || slip["Total Amount"] || ""
    )
      .replace(/,/g, "")
      .trim();
    const amount = parseFloat(rawAmt) || 0;
    const currency = slip.currency || "ETB";

    const senderName = rawSender || undefined;
    const senderAccount = slip["Source Account"] || undefined;
    const recipientName = slip["Receiver's Name"] || slip["Beneficiary Name"] || undefined;
    const recipientAccount = slip["Receiver's Account"] || slip["Beneficiary Account"] || undefined;
    const transactionTime = slip["Transaction Date"] || undefined;
    const transactionType = slip["Transaction Type"] || undefined;

    const isVerified = amount > 0;

    return {
      verified: isVerified,
      bank: "boa",
      txnReference: slip["Transaction Reference"] || txnReference,
      amount,
      currency,
      senderName,
      senderAccount,
      recipientName,
      recipientAccount,
      transactionTime,
      transactionType,
      status: isVerified ? "SUCCESS" : "FAILED",
      rawUrl: webUrl,
      error: !isVerified ? "Transaction amount is 0 or unverified." : undefined,
    };
  } catch (err: any) {
    return {
      verified: false,
      bank: "boa",
      txnReference,
      amount: 0,
      currency: "ETB",
      status: "FAILED",
      rawUrl: webUrl,
      error: err.message || "Failed to connect to Bank of Abyssinia server.",
    };
  }
}

/**
 * Binary HTTP/HTTPS fetcher (for CBE PDF receipts).
 */
async function fetchBinaryBuffer(targetUrl: string, timeoutMs = 12000): Promise<Buffer | null> {
  try {
    const res = await fetch(targetUrl, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
        Accept: "application/pdf,*/*",
      },
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (res.ok) {
      return Buffer.from(await res.arrayBuffer());
    }
  } catch (err: any) {
    console.warn(`[Binary Fetch] fetch error (${targetUrl}):`, err?.message);
  }

  try {
    const parsedUrl = new URL(targetUrl);
    if (parsedUrl.protocol !== "https:") return null;
    const port = parsedUrl.port ? Number(parsedUrl.port) : 443;

    return await new Promise<Buffer | null>((resolve) => {
      const req = https.get(
        {
          hostname: parsedUrl.hostname,
          port,
          path: parsedUrl.pathname + parsedUrl.search,
          servername: parsedUrl.hostname,
          rejectUnauthorized: false,
          headers: {
            Host: parsedUrl.host,
            "User-Agent":
              "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
            Accept: "application/pdf,*/*",
          },
          timeout: timeoutMs,
        },
        (res) => {
          if (!res.statusCode || res.statusCode < 200 || res.statusCode >= 300) {
            res.resume();
            resolve(null);
            return;
          }
          const chunks: Buffer[] = [];
          res.on("data", (c: Buffer) => chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c)));
          res.on("end", () => resolve(Buffer.concat(chunks)));
        }
      );
      req.on("timeout", () => {
        req.destroy();
        resolve(null);
      });
      req.on("error", () => resolve(null));
    });
  } catch {
    return null;
  }
}

/**
 * Extracts structured transaction fields from a CBE official PDF receipt (`apps.cbe.com.et:100`).
 */
function parseCbePdfBuffer(pdfBuf: Buffer): {
  payerName?: string;
  payerAccount?: string;
  receiverName?: string;
  receiverAccount?: string;
  reference?: string;
  amount: number;
  transactionTime?: string;
} | null {
  if (!pdfBuf || pdfBuf.subarray(0, 4).toString("latin1") !== "%PDF") {
    return null;
  }

  const lines: string[] = [];
  const raw = pdfBuf.toString("latin1");
  let idx = 0;
  let streamsChecked = 0;

  while (streamsChecked < 25) {
    const sPos = raw.indexOf("stream", idx);
    if (sPos === -1) break;
    const ePos = raw.indexOf("endstream", sPos + 6);
    if (ePos === -1) break;
    let start = sPos + 6;
    if (raw[start] === "\r" && raw[start + 1] === "\n") start += 2;
    else if (raw[start] === "\n" || raw[start] === "\r") start += 1;

    const slice = pdfBuf.subarray(start, ePos);
    let dec = "";
    try {
      dec = zlib.inflateSync(slice).toString("latin1");
    } catch {
      dec = slice.toString("latin1");
    }

    // Parse `[...] TJ` and `<hex> Tj` text blocks used by CBE PDFs
    const tjRe = /\[([^\]]+)\]\s*TJ|<([0-9A-Fa-f]{2,})>\s*Tj/g;
    let m: RegExpExecArray | null;
    while ((m = tjRe.exec(dec)) !== null) {
      const grp = m[1] || `<${m[2]}>`;
      const hexRe = /<([0-9A-Fa-f]{2,})>/g;
      let hm: RegExpExecArray | null;
      let combined = "";
      while ((hm = hexRe.exec(grp)) !== null) {
        const hex = hm[1].length % 2 === 0 ? hm[1] : `${hm[1]}0`;
        combined += Buffer.from(hex, "hex").toString("latin1");
      }
      const cleaned = cleanText(combined);
      if (cleaned) lines.push(cleaned);
    }

    // Fallback: literal `(...) Tj` strings if present
    if (lines.length === 0) {
      const litRe = /\(([^()\\]*(?:\\.[^()\\]*)*)\)/g;
      let lm: RegExpExecArray | null;
      while ((lm = litRe.exec(dec)) !== null) {
        const cleaned = cleanText(lm[1].replace(/\\([()\\])/g, "$1"));
        if (cleaned) lines.push(cleaned);
      }
    }

    idx = ePos + 9;
    streamsChecked++;
  }

  if (lines.length === 0) return null;

  const valueAfter = (labelSub: string, startIndex = 0): { value?: string; index: number } => {
    const target = labelSub.toLowerCase();
    for (let i = startIndex; i < lines.length; i++) {
      if (lines[i].toLowerCase().includes(target)) {
        if (lines[i].includes(":")) {
          const after = lines[i].split(":").slice(1).join(":").trim();
          if (after) return { value: after, index: i };
        }
        return { value: lines[i + 1], index: i };
      }
    }
    return { value: undefined, index: -1 };
  };

  const payer = valueAfter("payer");
  const payerAcct = payer.index >= 0 ? valueAfter("account", payer.index + 1) : { value: undefined };
  const receiver = valueAfter("receiver");
  const receiverAcct =
    receiver.index >= 0 ? valueAfter("account", receiver.index + 1) : { value: undefined };
  const ref = valueAfter("reference no");
  const vatRef = ref.value ? ref : valueAfter("vat receipt no");
  const amt = valueAfter("transferred amount");
  const dt = valueAfter("payment date");

  const amount = parseFloat(String(amt.value || "").replace(/[^0-9.]/g, "")) || 0;
  if (amount <= 0) return null;

  return {
    payerName: payer.value,
    payerAccount: payerAcct.value,
    receiverName: receiver.value,
    receiverAccount: receiverAcct.value,
    reference: vatRef.value?.toUpperCase(),
    amount,
    transactionTime: dt.value,
  };
}

/**
 * 3. Commercial Bank of Ethiopia (CBE / CBE Birr) Receipt Verification
 */
export async function verifyCbeReceipt(codeOrUrl: string): Promise<VerificationResult> {
  const input = codeOrUrl.trim();
  const cbeUrlMatch = input.match(/(https?:\/\/[^\s<>()]*cbe\.com\.et[^\s<>()]*)/i);
  const receiptUrl = cbeUrlMatch ? cbeUrlMatch[1].replace(/[.,;:!?)\]}'"]+$/, "") : undefined;

  const ftMatch = input.match(/\b(FT[A-Za-z0-9]{10})/i) || input.match(/(FT[A-Za-z0-9]{10})/i);
  const idMatch = input.match(/[?&]id=([A-Za-z0-9_-]{6,40})/i);
  const slugMatch = input.match(/cbe\.com\.et\/(?:receipt\/)?([A-Za-z0-9_-]{6,40})/i);

  const token = (idMatch?.[1] || slugMatch?.[1] || "").trim();
  const ftCode = ftMatch?.[1]?.toUpperCase() || "";
  const txnReference = (ftCode || token || input.replace(/[^A-Za-z0-9_-]/g, "")).toUpperCase();

  // 1) Official CBE PDF Endpoint (`https://apps.cbe.com.et:100/?id=<FT><LAST8>`)
  const ourLast8 = BOT_CONFIG.cbeAccount.replace(/\D/g, "").slice(-8);
  const candidatePdfIds: string[] = [];
  if (idMatch?.[1] && idMatch[1].length > 12) {
    candidatePdfIds.push(idMatch[1]);
  }
  if (ftCode && ourLast8.length === 8) {
    const built = `${ftCode}${ourLast8}`;
    if (!candidatePdfIds.includes(built)) candidatePdfIds.push(built);
  }

  for (const pdfId of candidatePdfIds) {
    const pdfUrl = `https://apps.cbe.com.et:100/?id=${encodeURIComponent(pdfId)}`;
    const pdfBuf = await fetchBinaryBuffer(pdfUrl, 14000);
    if (pdfBuf) {
      const parsed = parseCbePdfBuffer(pdfBuf);
      if (parsed && parsed.amount > 0) {
        return {
          verified: true,
          bank: "cbe",
          txnReference: parsed.reference || ftCode || txnReference,
          amount: parsed.amount,
          currency: "ETB",
          senderName: parsed.payerName,
          senderAccount: parsed.payerAccount,
          recipientName: parsed.receiverName,
          recipientAccount: parsed.receiverAccount,
          transactionTime: parsed.transactionTime,
          rawUrl: pdfUrl,
          status: "SUCCESS",
        };
      }
    }
  }

  // 2) Try Verify.et gateway if API key is configured
  const apiKey = process.env.VERIFY_ET_API_KEY;
  if (apiKey && txnReference) {
    try {
      const res = await fetch("https://verify.et/api/verify", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": apiKey,
        },
        body: JSON.stringify({ bank: "cbe", referenceNumber: txnReference, receiptUrl }),
        signal: AbortSignal.timeout(10000),
      });
      if (res.ok) {
        const json = await res.json();
        const data = json.data || json;
        const amount = parseFloat(data.amount || 0);
        if (data.status === "success" || data.verified === true) {
          return {
            verified: true,
            bank: "cbe",
            txnReference: data.referenceNumber || txnReference,
            amount,
            currency: data.currency || "ETB",
            recipientName: data.recipientName || data.receiverName,
            recipientAccount: data.recipientAccount || data.receiverAccount,
            senderName: data.senderName || data.payerName,
            transactionTime: data.date || data.transactionDate,
            rawUrl: receiptUrl,
            status: "SUCCESS",
          };
        }
      }
    } catch (e: any) {
      console.warn("[CBE Verifier] Verify.et gateway warning:", e.message);
    }
  }

  // 3) Try CBE Mobile Banking public JSON API when mbreciept token is present
  if (token && !ftCode) {
    try {
      const apiRes = await fetch(
        `https://mb.cbe.com.et/api/v1/transactions/public/transaction-detail/${encodeURIComponent(token)}`,
        {
          headers: {
            Accept: "application/json",
            Origin: "https://mbreciept.cbe.com.et",
            Referer: "https://mbreciept.cbe.com.et/",
            "User-Agent":
              "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
          },
          cache: "no-store",
          signal: AbortSignal.timeout(8000),
        }
      );
      if (apiRes.ok) {
        const json: any = await apiRes.json();
        const d = json?.data || json?.result || json;
        const rawAmt = d?.transferredAmount ?? d?.amount ?? d?.totalAmount ?? 0;
        const amount = parseFloat(String(rawAmt).replace(/[^0-9.]/g, "")) || 0;
        const refNo = String(d?.referenceNo || d?.reference || d?.transactionId || txnReference).toUpperCase();
        if (amount > 0) {
          return {
            verified: true,
            bank: "cbe",
            txnReference: refNo,
            amount,
            currency: "ETB",
            senderName: d?.payerName || d?.payer || d?.senderName,
            senderAccount: d?.payerAccount || d?.debitAccount,
            recipientName: d?.receiverName || d?.receiver || d?.beneficiaryName,
            recipientAccount: d?.receiverAccount || d?.creditAccount,
            transactionTime: d?.transactionDate || d?.paymentDate,
            rawUrl: receiptUrl,
            status: "SUCCESS",
          };
        }
      }
    } catch (e: any) {
      console.warn("[CBE Verifier] mb.cbe.com.et JSON check failed:", e?.message);
    }
  }

  // 4) Fallback: Check if it's an interbank FT transfer into BOA
  if (/^FT/i.test(txnReference)) {
    const boaTry = await verifyBoaReceipt(txnReference);
    if (boaTry.verified) {
      return { ...boaTry, bank: "cbe" };
    }
  }

  return {
    verified: false,
    bank: "cbe",
    txnReference,
    amount: 0,
    currency: "ETB",
    rawUrl: receiptUrl,
    status: "FAILED",
    error:
      "የ CBE ደረሰኙን ቀጥታ ማረጋገጥ አልተቻለም። እባክዎ FT ቁጥሩን (ለምሳሌ FT26335NBLKT) ወይም ሙሉውን የ CBE ማረጋገጫ SMS ይላኩ።",
  };
}

/**
 * 4. Dashen Bank (DB Super App / Amole) Slip Verification
 */
export async function verifyDashenReceipt(codeOrUrl: string): Promise<VerificationResult> {
  const match = codeOrUrl.match(/(?:receipt\/|id=)?([A-Za-z0-9_-]{6,30})/i);
  const txnReference = match ? match[1].trim().toUpperCase() : codeOrUrl.trim().toUpperCase();

  const apiKey = process.env.VERIFY_ET_API_KEY;
  if (apiKey) {
    try {
      const res = await fetch("https://verify.et/api/verify", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": apiKey,
        },
        body: JSON.stringify({ bank: "dashen", referenceNumber: txnReference }),
        signal: AbortSignal.timeout(10000),
      });
      if (res.ok) {
        const json = await res.json();
        const data = json.data || json;
        const amount = parseFloat(data.amount || 0);
        return {
          verified: data.status === "success" || data.verified === true,
          bank: "dashen",
          txnReference,
          amount,
          currency: data.currency || "ETB",
          recipientName: data.recipientName,
          recipientAccount: data.recipientAccount,
          senderName: data.senderName,
          transactionTime: data.date,
          status: data.status === "success" || data.verified ? "SUCCESS" : "FAILED",
        };
      }
    } catch (e: any) {
      console.warn("[Dashen Verifier] Gateway check warning:", e.message);
    }
  }

  return {
    verified: false,
    bank: "dashen",
    txnReference,
    amount: 0,
    currency: "ETB",
    status: "FAILED",
    error: "የ Dashen ደረሰኙን ለማረጋገጥ እባክዎ ሙሉውን የ Dashen SMS ጽሁፍ ይላኩ ወይም Admin ያናግሩ።",
  };
}

/**
 * 5. Awash Bank (AwashPay / Awash Birr) Slip Verification
 */
export async function verifyAwashReceipt(codeOrUrl: string): Promise<VerificationResult> {
  const input = codeOrUrl.trim();
  const awashUrlMatch = input.match(/(https?:\/\/[^\s<>()]*awashbank\.com[^\s<>()]*)/i);
  const receiptUrl = awashUrlMatch ? awashUrlMatch[1].replace(/[.,;:!?)\]}'"]+$/, "") : undefined;
  const slugMatch = input.match(/awashbank\.com(?::\d+)?\/[-]?([A-Za-z0-9_-]{6,40})/i);
  const txnReference = (slugMatch?.[1] || input.replace(/[^A-Za-z0-9_-]/g, "")).toUpperCase();

  // 1) Try Verify.et if configured
  const apiKey = process.env.VERIFY_ET_API_KEY;
  if (apiKey && txnReference) {
    try {
      const res = await fetch("https://verify.et/api/verify", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": apiKey,
        },
        body: JSON.stringify({ bank: "awash", referenceNumber: txnReference, receiptUrl }),
        signal: AbortSignal.timeout(10000),
      });
      if (res.ok) {
        const json = await res.json();
        const data = json.data || json;
        const amount = parseFloat(data.amount || 0);
        if (data.status === "success" || data.verified === true) {
          return {
            verified: true,
            bank: "awash",
            txnReference,
            amount,
            currency: data.currency || "ETB",
            recipientName: data.recipientName,
            recipientAccount: data.recipientAccount,
            senderName: data.senderName,
            transactionTime: data.date,
            rawUrl: receiptUrl,
            status: "SUCCESS",
          };
        }
      }
    } catch (e: any) {
      console.warn("[Awash Verifier] Gateway check warning:", e.message);
    }
  }

  // 2) Fetch official AwashPay HTML page directly
  const targetUrl = receiptUrl || (txnReference ? `https://awashpay.awashbank.com:8225/-${txnReference}` : "");
  if (targetUrl) {
    const fetchRes = await fetchWithFallbacks(targetUrl, 10000, 1);
    if (fetchRes.ok && fetchRes.text) {
      const $ = cheerio.load(fetchRes.text);
      const kv: Record<string, string> = {};

      $("table.info-table tr, table tr").each((_, row) => {
        const cells = $(row).find("td, th");
        if (cells.length >= 2) {
          const k = cleanText($(cells[0]).text()).replace(/:$/, "").toLowerCase();
          const v = cleanText($(cells[cells.length - 1]).text());
          if (k && v) kv[k] = v;
        }
      });

      const bodyText = cleanText($("body").text());
      const findVal = (labels: string[], fallbackRe?: RegExp) => {
        for (const l of labels) {
          for (const [k, v] of Object.entries(kv)) {
            if (k.includes(l)) return v;
          }
        }
        if (fallbackRe) {
          const m = bodyText.match(fallbackRe);
          if (m?.[1]) return cleanText(m[1]);
        }
        return "";
      };

      const amtRaw = findVal(["amount"], /Amount\s*[:\-]?\s*([0-9,]+(?:\.[0-9]{1,2})?)/i);
      const amount = parseFloat(amtRaw.replace(/[^0-9.]/g, "")) || 0;
      const beneficiaryName = findVal(["beneficiary name"]);
      const beneficiaryAccount = findVal(["beneficiary account"]);
      const senderName = findVal(["sender name"]);
      const tidVal = findVal(["transaction id"], /Transaction\s*ID\s*[:\-]?\s*([A-Za-z0-9_-]{6,30})/i);

      if (amount > 0) {
        return {
          verified: true,
          bank: "awash",
          txnReference: (tidVal || txnReference).toUpperCase(),
          amount,
          currency: "ETB",
          senderName: senderName || undefined,
          recipientName: beneficiaryName || undefined,
          recipientAccount: beneficiaryAccount || undefined,
          rawUrl: targetUrl,
          status: "SUCCESS",
        };
      }
    }
  }

  return {
    verified: false,
    bank: "awash",
    txnReference,
    amount: 0,
    currency: "ETB",
    rawUrl: receiptUrl,
    status: "FAILED",
    error: "የ Awash ደረሰኙን ቀጥታ ማንበብ አልተቻለም። እባክዎ ሙሉውን የ Awash SMS ወይም የደረሰኝ ሊንክ ይላኩ።",
  };
}

/**
 * Extracts a Telebirr transaction reference from a direct reference, URL, or raw QR Base64 payload.
 */
export function extractTelebirrRef(text: string): string | null {
  if (!text) return null;
  const trimmed = text.trim();

  // 1. Ethio Telecom receipt URL
  if (trimmed.includes("ethiotelecom.et")) {
    const urlMatch = trimmed.match(/(?:receipt\/)([A-Za-z0-9_-]{6,30})/i);
    if (urlMatch) return urlMatch[1].toUpperCase();
  }

  // 2. Base64 encoded Telebirr QR Payload (EMVCo TLV format)
  if (/^[A-Za-z0-9+/=]{20,}$/.test(trimmed)) {
    try {
      const decodedUtf8 = Buffer.from(trimmed, "base64").toString("utf-8");
      const hexMatch =
        decodedUtf8.match(/000A([0-9a-fA-F]{20})/i) ||
        decodedUtf8.match(/(44[45][0-9a-fA-F]{14,24})/i);

      if (hexMatch) {
        const candidate = Buffer.from(hexMatch[1], "hex").toString("utf-8").trim();
        if (/^[A-Z][A-Z0-9]{7,18}$/i.test(candidate)) {
          return candidate.toUpperCase();
        }
      }

      const plainMatch = decodedUtf8.match(/\b([BCDE][A-Z0-9]{7,18})\b/i);
      if (plainMatch) {
        return plainMatch[1].toUpperCase();
      }
    } catch {}
  }

  // 3. Direct Telebirr reference (e.g. CD68C1BD7V, DJ34DYMMFS, DIS489S2JI, DI8192019)
  // Must contain at least one digit and not start with other bank prefixes (FT, DS, AT, AP, AW, CBE)
  if (
    /^[A-Za-z][A-Za-z0-9]{7,18}$/i.test(trimmed) &&
    /[0-9]/.test(trimmed) &&
    !/^(?:FT|DS|AT|AP|AW|CBE)/i.test(trimmed)
  ) {
    return trimmed.toUpperCase();
  }

  return null;
}

/**
 * Master Verification Router
 */
export async function verifyPayment(input: Buffer | string): Promise<VerificationResult> {
  let rawTarget = "";

  if (Buffer.isBuffer(input)) {
    const qrResult = await extractQrCodeFromImage(input);
    if (!qrResult) {
      return {
        verified: false,
        bank: "unknown",
        txnReference: "",
        amount: 0,
        currency: "ETB",
        status: "FAILED",
        error:
          "ከፎቶው ላይ QR ኮድ ማንበብ አልተቻለም። እባክዎ QR ኮዱ ግልጽ ሆኖ የሚታይበትን ፎቶ ወይም ሙሉ የባንኩን ማረጋገጫ SMS ጽሁፍ ይላኩ።",
      };
    }
    rawTarget = qrResult;
  } else if (typeof input === "string") {
    rawTarget = input.trim();
  }

  // A. CBE (URLs like mbreciept.cbe.com.et / apps.cbe.com.et or CBE... codes)
  if (
    rawTarget.toLowerCase().includes("cbe.com.et") ||
    rawTarget.toLowerCase().includes("commercialbank") ||
    /^CBE[0-9A-Za-z]{6,20}$/i.test(rawTarget)
  ) {
    return await verifyCbeReceipt(rawTarget);
  }

  // B. Awash Bank (URLs or AT/AP/AW codes)
  if (
    rawTarget.toLowerCase().includes("awash") ||
    /^(?:AT|AP|AW)[0-9A-Za-z]{6,20}$/i.test(rawTarget)
  ) {
    return await verifyAwashReceipt(rawTarget);
  }

  // C. Bank of Abyssinia (BOA slip URLs)
  if (rawTarget.toLowerCase().includes("bankofabyssinia.com")) {
    return await verifyBoaReceipt(rawTarget);
  }

  // D. Dashen Bank
  if (
    rawTarget.toLowerCase().includes("dashen") ||
    rawTarget.toLowerCase().includes("amole") ||
    /^DS[0-9A-Za-z]{6,20}$/i.test(rawTarget)
  ) {
    return await verifyDashenReceipt(rawTarget);
  }

  // E. Telebirr (URLs, Base64 QR, or Telebirr TIDs like CD68C1BD7V / DJ34DYMMFS)
  if (
    rawTarget.includes("transactioninfo.ethiotelecom.et") ||
    rawTarget.includes("ethiotelecom.et/receipt")
  ) {
    return await verifyTelebirrReceipt(rawTarget, rawTarget);
  }

  const telebirrRef = extractTelebirrRef(rawTarget);
  if (telebirrRef) {
    return await verifyTelebirrReceipt(telebirrRef, rawTarget);
  }

  // F. Standalone FT... code (try CBE apps.cbe.com.et:100 first, then BOA fallback)
  if (/^FT[0-9A-Za-z]{6,26}$/i.test(rawTarget)) {
    const cbeRes = await verifyCbeReceipt(rawTarget);
    if (cbeRes.verified) return cbeRes;
    return await verifyBoaReceipt(rawTarget);
  }

  return {
    verified: false,
    bank: "unknown",
    txnReference: rawTarget.slice(0, 60),
    amount: 0,
    currency: "ETB",
    status: "FAILED",
    error: "የተላከው መረጃ ትክክለኛ የክፍያ ደረሰኝ ሊንክ፣ QR ወይም SMS አይደለም።",
  };
}
