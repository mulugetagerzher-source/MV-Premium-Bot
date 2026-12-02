// Configuration for Wonde VIP Telegram Bot

export const MULE_VIP_CHANNELS = [
  -1002423417645, -1002650607542, -1002169149955, -1002508115837, -1002319837983,
  -1002324941613, -1002669396091, -1002626907609, -1002567328978, -1002522215472,
  -1002657073575, -1002588311600, -1002553134144, -1002655302942, -1002636774331,
  -1002644195273, -1002514749751, -1002691430764, -1002585618489, -1002643706634,
  -1002576841957, -1002591349745, -1002221689968, -1002390297239, -1002583933986,
  -1002623274378, -1002306016272, -1002347487574, -1002648436217, -1002666745363,
  -1002529511334, -1002582599200, -1002555200141, -1002695070172, -1002690330502,
  -1002631616644, -1002628123285, -1002407817482, -1002237864390, -1002410671939,
  -1002674164078, -1002520724966, -1002655326118, -1002577504607, -1002598466669,
  -1002593428706, -1003943840955, -1003962678780, -1004362339541,
];

export const WONDE_VIP_CHANNELS = [
  -1001987304596, -1001879981713, -1001908488600, -1001894307398, -1001886847332,
  -1001644520879, -1001228986551, -1001798057767, -1001785612472, -1001972355742,
  -1001872327091, -1001942531103, -1001672526790, -1001982664935, -1001682250265,
  -1001841610985, -1001933037611, -1001916522608, -1001923315234, -1001672417759,
  -1001904087061, -1001974239289, -1001978229621, -1001829943930, -1001604567537,
  -1001796161543, -1001977135210, -1001829347343, -1001921674082, -1001846971061,
  -1001960309825, -1001907677718, -1001937713508, -1001962490484, -1001889028743,
  -1001820656106, -1001705942123, -1001802800701, -1001715577856, -1001711316031,
  -1002114117328, -1001934660701, -1002030934045, -1001994830663, -1002097422043,
  -1001970922921, -1002071141228, -1002441690243, -1002234781880,
];

const useWondeChannels = process.env.USE_WONDE_CHANNELS === "true";

export const BOT_CONFIG = {
  botToken: process.env.BOT_TOKEN || process.env.TELEGRAM_BOT_TOKEN || "7985684671:AAEcSfiefPBCZKPt_nobuuv3_brX4rgAWcA",
  botUsername: (process.env.BOT_USERNAME || "VIP_Police_bot").replace(/^@/, ""),
  
  // Admin IDs
  adminIds: (process.env.ADMIN_ID || "8614122635,6836013336")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean),
  
  // Banking & Payment Details
  accountName: process.env.ACCOUNT_NAME || "Wonde Gibo Ado, Mulugeta Gebregzabher Gebrekrstos",
  telebirrNumber: process.env.TELEBIRR_NUMBER || "0931069974",
  cbeAccount: process.env.CBE_ACCOUNT || "1000306683954",
  abyssiniaAccount: process.env.ABYSSINIA_ACCOUNT || "75659105",
  awashAccount: process.env.AWASH_ACCOUNT || "01320557843000",
  paymentTolerance: Number(process.env.PAYMENT_TOLERANCE || "10"),
  
  // Support & VIP link
  supportContact: process.env.SUPPORT_CONTACT || "@wolde_28",
  vipLink: (process.env.VIP_LINK || "https://t.me/addlist/5jSQcywQEv44MjQ0").trim(),
  
  // Packages
  packages: {
    "1month": { key: "1month", label: "1 ወር 300 ብር", price: 300, days: 30 },
    "2month": { key: "2month", label: "2 ወር 600 ብር", price: 600, days: 60 },
    "3month": { key: "3month", label: "3 ወር 800 ብር", price: 800, days: 90 },
    "6month": { key: "6month", label: "6 ወር 1600 ብር", price: 1600, days: 180 },
    "1year":  { key: "1year",  label: "1 አመት 3000 ብር", price: 3000, days: 365 },
  } as Record<string, { key: string; label: string; price: number; days: number }>,

  // Active VIP Channels (currently Mule VIP where the bot has Admin permission; set USE_WONDE_CHANNELS=true when ready)
  channels: useWondeChannels ? WONDE_VIP_CHANNELS : MULE_VIP_CHANNELS,
};

export function isAdminUser(userId: number | string): boolean {
  return BOT_CONFIG.adminIds.includes(String(userId));
}
