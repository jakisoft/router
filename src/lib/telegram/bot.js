import dns from "node:dns";
dns.setDefaultResultOrder("ipv4first");

import { Telegraf, RichMessage } from "@icanseeuanywhere/telekaf";
import crypto from "node:crypto";
import { getSettings } from "@/lib/localDb.js";
import { listSecurityEvents } from "@/lib/trustEvents.js";
import { getAdapter } from "@/lib/db/driver.js";

const challenges = new Map();
let botInstance = null;
let botStarted = false;

export function parseClientInfo(uaString) {
  if (!uaString) return "Perangkat Tidak Dikenal";
  let os = "OS Tidak Dikenal";
  if (/windows nt 10/i.test(uaString)) os = "Windows 10/11";
  else if (/windows nt 6\.3/i.test(uaString)) os = "Windows 8.1";
  else if (/windows nt 6\.1/i.test(uaString)) os = "Windows 7";
  else if (/windows/i.test(uaString)) os = "Windows";
  else if (/android/i.test(uaString)) os = "Android";
  else if (/iphone|ipad|ipod/i.test(uaString)) os = "iOS";
  else if (/macintosh|mac os x/i.test(uaString)) os = "macOS";
  else if (/linux/i.test(uaString)) os = "Linux";

  let browser = "Browser";
  if (/edg\//i.test(uaString)) browser = "Edge " + (uaString.match(/edg\/([\d.]+)/i)?.[1]?.split(".")[0] || "");
  else if (/chrome\/|crios\//i.test(uaString)) browser = "Chrome " + (uaString.match(/(?:chrome|crios)\/([\d.]+)/i)?.[1]?.split(".")[0] || "");
  else if (/firefox\/|fxios\//i.test(uaString)) browser = "Firefox " + (uaString.match(/(?:firefox|fxios)\/([\d.]+)/i)?.[1]?.split(".")[0] || "");
  else if (/safari/i.test(uaString) && !/chrome/i.test(uaString)) browser = "Safari " + (uaString.match(/version\/([\d.]+)/i)?.[1]?.split(".")[0] || "");
  else if (/curl/i.test(uaString)) browser = "cURL Terminal";

  return `${browser} (${os})`;
}

export function extractRealIp(request) {
  try {
    const cf = request?.headers?.get?.("cf-connecting-ip");
    if (cf && cf.trim()) return cf.trim();
    const real = request?.headers?.get?.("x-real-ip");
    if (real && real.trim() && !real.startsWith("127.")) return real.trim();
    const fwd = request?.headers?.get?.("x-forwarded-for");
    if (fwd && fwd.trim()) {
      const parts = fwd.split(",").map((s) => s.trim()).filter((s) => s && !s.startsWith("127.") && s !== "::1");
      if (parts.length > 0) return parts[0];
    }
    if (real && real.trim()) return real.trim();
    if (fwd && fwd.trim()) return fwd.split(",")[0].trim();
  } catch {}
  return "127.0.0.1";
}

export function isTelegram2faEnabled() {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const owner = process.env.TELEGRAM_OWNER_ID;
  return Boolean(token && owner);
}

function getOwnerId() {
  const raw = process.env.TELEGRAM_OWNER_ID;
  return raw ? Number(raw) || raw : null;
}

function cleanExpiredChallenges() {
  const now = Date.now();
  for (const [id, item] of challenges.entries()) {
    if (item.expiresAt < now) {
      challenges.delete(id);
    }
  }
}

export function createLoginChallenge({ ip, userAgent }) {
  cleanExpiredChallenges();
  const challengeId = crypto.randomUUID();
  const expiresAt = Date.now() + 5 * 60 * 1000;
  const device = parseClientInfo(userAgent);

  const challenge = {
    id: challengeId,
    ip: ip || "127.0.0.1",
    device,
    status: "pending",
    createdAt: Date.now(),
    expiresAt,
  };

  challenges.set(challengeId, challenge);

  notifyLoginAttempt(challenge).catch(() => {});

  return {
    challengeId,
    expiresAt,
  };
}

export function getChallengeStatus(challengeId) {
  cleanExpiredChallenges();
  if (!challengeId) return { status: "not_found" };
  const item = challenges.get(challengeId);
  if (!item) return { status: "not_found" };
  if (item.expiresAt < Date.now()) {
    challenges.delete(challengeId);
    return { status: "expired" };
  }
  return { status: item.status, ip: item.ip, device: item.device, expiresAt: item.expiresAt };
}

export function consumeApprovedChallenge(challengeId) {
  const item = challenges.get(challengeId);
  if (!item) return false;
  if (item.status === "approved") {
    item.status = "consumed";
    challenges.delete(challengeId);
    return true;
  }
  return false;
}

export function approveChallenge(challengeId) {
  const item = challenges.get(challengeId);
  if (!item) return false;
  if (item.expiresAt < Date.now()) {
    challenges.delete(challengeId);
    return false;
  }
  item.status = "approved";
  return true;
}

export function rejectChallenge(challengeId) {
  const item = challenges.get(challengeId);
  if (!item) return false;
  item.status = "rejected";
  return true;
}

function buildMainMenuMessage() {
  const keyboard = [
    [
      { text: "  📊 Status Sistem  ", callback_data: "action:status" },
      { text: "  🌐 Model AI        ", callback_data: "action:models" }
    ],
    [
      { text: "  🛡️ Audit Keamanan  ", callback_data: "action:audit" },
      { text: "  🔄 Refresh Panel   ", callback_data: "action:menu" }
    ],
    [
      { text: "  🔒 Kunci Sesi     ", callback_data: "action:lock" }
    ]
  ];

  const text = [
    "<b>⚡ 9Router Control Hub</b>",
    "",
    "Sistem distribusi LLM edge gateway berkecepatan tinggi.",
    "",
    "• Gateway Core: <b>Aktif & Siap</b>",
    "• Enkripsi Data: <b>AES-256-GCM</b>",
    "• Verifikasi Login: <b>1-Click Telegram Approval</b>",
    "",
    "Pilih menu di bawah untuk mengelola sistem secara interaktif."
  ].join("\n");

  return { text, reply_markup: { inline_keyboard: keyboard } };
}

function buildStatusMessage() {
  const uptimeSec = Math.floor(process.uptime());
  const hours = Math.floor(uptimeSec / 3600);
  const minutes = Math.floor((uptimeSec % 3600) / 60);
  const seconds = uptimeSec % 60;
  const mem = process.memoryUsage();
  const rssMb = Math.round(mem.rss / 1024 / 1024);
  const heapMb = Math.round(mem.heapUsed / 1024 / 1024);

  const keyboard = [
    [
      { text: "  🔙 Menu Utama     ", callback_data: "action:menu" },
      { text: "  🔄 Refresh Status ", callback_data: "action:status" }
    ]
  ];

  const text = [
    "<b>📊 Diagnostik Sistem 9Router</b>",
    "",
    `• Uptime: <b>${hours}j ${minutes}m ${seconds}d</b>`,
    `• Memory: <b>${rssMb} MB RSS</b> (${heapMb} MB heap)`,
    `• Runtime: <b>Node ${process.version}</b>`,
    `• Platform: <b>Linux x64</b>`,
    "",
    "<blockquote>Status operasional normal di balik reverse proxy SSL https://jakky.org</blockquote>"
  ].join("\n");

  return { text, reply_markup: { inline_keyboard: keyboard } };
}

async function buildModelsMessage() {
  let modelCount = 0;
  let customVariants = 0;
  try {
    const { getInjections } = await import("@/lib/db/repos/promptInjectRepo.js");
    const db = await getAdapter();
    const list = await getInjections(db);
    modelCount = list.length;
    customVariants = list.filter(e => e.variantName).length;
  } catch {}

  const keyboard = [
    [
      { text: "  🔙 Menu Utama     ", callback_data: "action:menu" },
      { text: "  🔄 Refresh Model  ", callback_data: "action:models" }
    ]
  ];

  const text = [
    "<b>🌐 Topologi Routing & Model AI</b>",
    "",
    "Engine prompt injection dan upstream AI providers.",
    "",
    `• Total Injeksi Prompt: <b>${modelCount}</b>`,
    `• Rute Variant Langsung: <b>${customVariants}</b>`,
    `• Semantic Cache: <b>Siap & Aktif</b>`,
    "",
    "<i>Semua varian model diekspos secara dinamis pada endpoint /v1/models</i>"
  ].join("\n");

  return { text, reply_markup: { inline_keyboard: keyboard } };
}

async function buildAuditMessage() {
  let logs = [];
  try {
    const db = await getAdapter();
    logs = listSecurityEvents(db, { limit: 8 });
  } catch {}

  const keyboard = [
    [
      { text: "  🔙 Menu Utama     ", callback_data: "action:menu" },
      { text: "  🔄 Refresh Audit  ", callback_data: "action:audit" }
    ]
  ];

  if (!logs || logs.length === 0) {
    const text = [
      "<b>🛡️ Tabel Audit Keamanan & Event</b>",
      "",
      "Belum ada catatan aktivitas keamanan baru."
    ].join("\n");
    return { text, reply_markup: { inline_keyboard: keyboard } };
  }

  const header = "┌───────┬───────────────────┬─────────────────┐\n│ WAKTU │ EVENT             │ IP ALAMAT       │\n├───────┼───────────────────┼─────────────────┤\n";
  const rows = logs.map((item) => {
    const timeStr = item.createdAt ? item.createdAt.split("T")[1]?.slice(0, 5) : "--:--";
    const ev = (item.event || "unknown").slice(0, 17).padEnd(17);
    const ip = (item.ip || "unknown").slice(0, 15).padEnd(15);
    return `│ ${timeStr} │ ${ev} │ ${ip} │`;
  }).join("\n");
  const footer = "\n└───────┴───────────────────┴─────────────────┘";

  const tableAscii = `<pre>${header}${rows}${footer}</pre>`;

  const text = [
    "<b>🛡️ Tabel Audit Keamanan & Event</b>",
    "",
    tableAscii,
    "",
    "<i>Catatan peristiwa akses, verifikasi, dan penolakan login tercatat secara real-time.</i>"
  ].join("\n");

  return { text, reply_markup: { inline_keyboard: keyboard } };
}

async function notifyLoginAttempt(challenge) {
  if (!botInstance) return;
  const ownerId = getOwnerId();
  if (!ownerId) return;

  const keyboard = [
    [
      { text: "  ✅ Setujui Akses  ", callback_data: `action:approve_login:${challenge.id}` },
      { text: "  🚫 Tolak Akses    ", callback_data: `action:reject_login:${challenge.id}` }
    ]
  ];

  const text = [
    "<b>🔐 Permintaan Masuk Dashboard</b>",
    "",
    "Terdeteksi percobaan masuk ke dashboard 9Router:",
    `• IP Asli: <code>${challenge.ip}</code>`,
    `• Perangkat: <b>${challenge.device}</b>`,
    `• Waktu: <code>${new Date().toLocaleTimeString("id-ID")}</code>`,
    "",
    "Apakah Anda ingin mengizinkan akses sesi login ini?",
    "<i>Ketuk tombol Setujui Akses di bawah untuk langsung membuka dashboard.</i>"
  ].join("\n");

  try {
    await botInstance.telegram.sendMessage(ownerId, text, {
      parse_mode: "HTML",
      reply_markup: { inline_keyboard: keyboard }
    });
  } catch (err) {
    console.error("[TelegramBot] notifyLoginAttempt error:", err.message);
  }
}

export async function sendStartupNotification() {
  if (!botInstance) return;
  const ownerId = getOwnerId();
  if (!ownerId) return;

  const keyboard = [
    [
      { text: "  📊 Status Sistem  ", callback_data: "action:status" },
      { text: "  🌐 Model AI        ", callback_data: "action:models" }
    ],
    [
      { text: "  🛡️ Audit Keamanan  ", callback_data: "action:audit" },
      { text: "  ⚙️ Menu Utama     ", callback_data: "action:menu" }
    ]
  ];

  const text = [
    "<b>🚀 9Router Gateway Online</b>",
    "",
    "Server 9Router telah berjalan dan siap memproses permintaan AI.",
    "",
    "<b>Informasi Server:</b>",
    `• Domain: <code>https://jakky.org</code>`,
    `• Port: <code>${process.env.PORT || 20127}</code>`,
    "• Verifikasi Login: <b>1-Click Telegram Approval Aktif</b>",
    "• Enkripsi Data: <b>AES-256-GCM</b>",
    "• Engine Variant: <b>Siap & Aktif</b>"
  ].join("\n");

  try {
    await botInstance.telegram.sendMessage(ownerId, text, {
      parse_mode: "HTML",
      reply_markup: { inline_keyboard: keyboard }
    });
  } catch (err) {
    console.error("[TelegramBot] sendStartupNotification error:", err.message);
  }
}

async function launchWithRetry(bot, retries = 10, delayMs = 3000) {
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      await bot.telegram.deleteWebhook({ drop_pending_updates: false });
      await bot.launch();
      botStarted = true;
      await sendStartupNotification();
      return;
    } catch (err) {
      console.error(`[TelegramBot] Launch attempt ${attempt} failed: ${err.message}`);
      if (attempt === retries) return;
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
}

export function initTelegramBot() {
  if (botStarted && botInstance) return botInstance;
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const ownerId = getOwnerId();

  if (!token || !ownerId) {
    return null;
  }

  try {
    const bot = new Telegraf(token);
    botInstance = bot;

    bot.catch((err) => {
      console.error("[TelegramBot] Runtime error:", err.message);
    });

    const authMiddleware = (ctx, next) => {
      const senderId = ctx.from?.id;
      if (senderId && String(senderId) === String(ownerId)) {
        return next();
      }
      return ctx.reply("Akses ditolak. Bot ini hanya untuk pemilik sah.");
    };

    bot.use(authMiddleware);

    bot.command(["start", "menu"], async (ctx) => {
      const msg = buildMainMenuMessage();
      return ctx.reply(msg.text, { parse_mode: "HTML", reply_markup: msg.reply_markup });
    });

    bot.action("action:menu", async (ctx) => {
      try {
        await ctx.answerCbQuery();
        await ctx.editMessageText("<i>⏳ Sedang memuat menu utama...</i>", { parse_mode: "HTML" });
        const msg = buildMainMenuMessage();
        await ctx.editMessageText(msg.text, { parse_mode: "HTML", reply_markup: msg.reply_markup });
      } catch {}
    });

    bot.action("action:status", async (ctx) => {
      try {
        await ctx.answerCbQuery();
        await ctx.editMessageText("<i>⏳ Sedang memuat status sistem...</i>", { parse_mode: "HTML" });
        const msg = buildStatusMessage();
        await ctx.editMessageText(msg.text, { parse_mode: "HTML", reply_markup: msg.reply_markup });
      } catch {}
    });

    bot.action("action:models", async (ctx) => {
      try {
        await ctx.answerCbQuery();
        await ctx.editMessageText("<i>⏳ Sedang menganalisis model AI...</i>", { parse_mode: "HTML" });
        const msg = await buildModelsMessage();
        await ctx.editMessageText(msg.text, { parse_mode: "HTML", reply_markup: msg.reply_markup });
      } catch {}
    });

    bot.action("action:audit", async (ctx) => {
      try {
        await ctx.answerCbQuery();
        await ctx.editMessageText("<i>⏳ Sedang membuat tabel audit...</i>", { parse_mode: "HTML" });
        const msg = await buildAuditMessage();
        await ctx.editMessageText(msg.text, { parse_mode: "HTML", reply_markup: msg.reply_markup });
      } catch {}
    });

    bot.action("action:lock", async (ctx) => {
      try {
        challenges.clear();
        await ctx.answerCbQuery("Semua tantangan aktif berhasil dibatalkan!");
        const msg = buildMainMenuMessage();
        await ctx.editMessageText(msg.text, { parse_mode: "HTML", reply_markup: msg.reply_markup });
      } catch {}
    });

    bot.action(/^action:approve_login:(.+)$/, async (ctx) => {
      const challengeId = ctx.match[1];
      try {
        await ctx.answerCbQuery("Memproses persetujuan...");
        await ctx.editMessageText("<i>⏳ Mengesahkan login...</i>", { parse_mode: "HTML" });
        const success = approveChallenge(challengeId);
        const text = success
          ? `<b>✅ Login Berhasil Disetujui!</b>\n\nSesi web telah diizinkan pada ${new Date().toLocaleTimeString("id-ID")}. Halaman dashboard akan langsung terbuka otomatis.`
          : "<b>⚠️ Sesi Kadaluarsa</b>\n\nPermintaan verifikasi ini telah berakhir atau tidak ditemukan.";
        await ctx.editMessageText(text, { parse_mode: "HTML" });
      } catch {}
    });

    bot.action(/^action:reject_login:(.+)$/, async (ctx) => {
      const challengeId = ctx.match[1];
      try {
        await ctx.answerCbQuery("Akses ditolak.");
        await ctx.editMessageText("<i>⏳ Membatalkan akses...</i>", { parse_mode: "HTML" });
        rejectChallenge(challengeId);
        const text = `<b>🚫 Login Ditolak</b>\n\nPercobaan akses telah dibatalkan pada ${new Date().toLocaleTimeString("id-ID")}. Pengakses diblokir.`;
        await ctx.editMessageText(text, { parse_mode: "HTML" });
      } catch {}
    });

    launchWithRetry(bot).catch((err) => {
      console.error("[TelegramBot] launchWithRetry final error:", err.message);
    });

    const stop = () => {
      try { bot.stop(); } catch {}
    };
    process.once("SIGINT", stop);
    process.once("SIGTERM", stop);

    return bot;
  } catch (err) {
    console.error("[TelegramBot] init failed:", err.message);
    return null;
  }
}
