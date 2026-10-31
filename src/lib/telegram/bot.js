import dns from "node:dns";
dns.setDefaultResultOrder("ipv4first");

import { Telegraf, RichMessage } from "@icanseeuanywhere/telekaf";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { DATA_DIR } from "@/lib/dataDir.js";
import { getSettings } from "@/lib/localDb.js";
import { listSecurityEvents, listTrustEvents } from "@/lib/trustEvents.js";
import { getAdapter } from "@/lib/db/driver.js";

const challenges = new Map();
let botInstance = null;
let botStarted = false;

function generate32DigitKey() {
  return crypto.randomBytes(16).toString("hex").toUpperCase();
}

function loadMasterKey() {
  const filePath = path.join(DATA_DIR, "2fa-master-key");
  try {
    if (fs.existsSync(filePath)) {
      const saved = fs.readFileSync(filePath, "utf8").trim();
      if (saved && saved.length === 32) return saved;
    }
  } catch {}
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const generated = generate32DigitKey();
    fs.writeFileSync(filePath, generated, { mode: 0o600 });
    return generated;
  } catch {
    return generate32DigitKey();
  }
}

const MASTER_2FA_KEY = loadMasterKey();

export function getMaster2faKey() {
  return MASTER_2FA_KEY;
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
  const otp = generate32DigitKey();
  const expiresAt = Date.now() + 5 * 60 * 1000;

  const challenge = {
    id: challengeId,
    otp,
    ip: ip || "unknown",
    userAgent: userAgent || "unknown",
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

export function verifyLoginChallenge(challengeId, code) {
  cleanExpiredChallenges();
  if (!code) return false;
  const cleanCode = String(code).trim().toUpperCase();

  if (cleanCode === MASTER_2FA_KEY) {
    if (challengeId && challenges.has(challengeId)) {
      const c = challenges.get(challengeId);
      c.status = "consumed";
      challenges.delete(challengeId);
    }
    return true;
  }

  if (!challengeId) return false;
  const item = challenges.get(challengeId);
  if (!item) return false;

  if (item.expiresAt < Date.now()) {
    challenges.delete(challengeId);
    return false;
  }

  if (item.otp === cleanCode && item.status !== "consumed") {
    item.status = "consumed";
    challenges.delete(challengeId);
    return true;
  }

  return false;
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
  return { status: item.status, ip: item.ip, expiresAt: item.expiresAt };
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
  const h = new RichMessage.H();
  h.heading(1, "9Router Control Hub")
   .paragraph("Centralized edge gateway and LLM distribution interface.")
   .divider()
   .taskList(
     { text: "Proxy Core: Active", checked: true },
     { text: "At-Rest Cryptography: AES-256-GCM", checked: true },
     { text: "2FA Protection: Enforced (32-Digit)", checked: true },
   )
   .paragraph(`Master Key: <code>${MASTER_2FA_KEY}</code>`);

  const keyboard = [
    [
      { text: "  📊 Status Sistem  ", callback_data: "action:status" },
      { text: "  🔑 Kunci 2FA      ", callback_data: "action:2fa" }
    ],
    [
      { text: "  🌐 Model AI        ", callback_data: "action:models" },
      { text: "  🛡️ Audit Keamanan  ", callback_data: "action:audit" }
    ],
    [
      { text: "  🔄 Refresh Panel   ", callback_data: "action:menu" },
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
    "• Proteksi 2FA: <b>32-Digit Enforced</b>",
    "",
    "<b>Master Key 2FA:</b>",
    `<code>${MASTER_2FA_KEY}</code>`,
    "<i>(Ketuk kunci di atas untuk langsung copy)</i>"
  ].join("\n");

  return { rich: h.build(), text, reply_markup: { inline_keyboard: keyboard } };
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

function build2faMessage() {
  cleanExpiredChallenges();
  const pendingCount = Array.from(challenges.values()).filter(c => c.status === "pending").length;

  const keyboard = [
    [
      { text: "  🔙 Menu Utama     ", callback_data: "action:menu" },
      { text: "  🔄 Refresh Kunci  ", callback_data: "action:2fa" }
    ]
  ];

  const text = [
    "<b>🔑 Manajemen Identitas & Kunci 2FA</b>",
    "",
    "Setiap login web wajib lolos verifikasi kunci 32-digit atau persetujuan inline.",
    "",
    "<b>Master Key 2FA (32-Digit):</b>",
    `<code>${MASTER_2FA_KEY}</code>`,
    "<i>(Ketuk kunci di atas untuk langsung menyalin)</i>",
    "",
    `• Tantangan Aktif: <b>${pendingCount} sesi pending</b>`,
    `• Masa Berlaku: <b>300 detik (5 menit)</b>`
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

  const lines = [
    "<b>🛡️ Log Audit Keamanan & Event</b>",
    ""
  ];

  if (!logs || logs.length === 0) {
    lines.push("Belum ada anomali atau ancaman keamanan tercatat.");
  } else {
    for (const item of logs) {
      const timeStr = item.createdAt ? item.createdAt.split("T")[1]?.slice(0, 8) : "";
      const statusIcon = item.breach ? "🔴" : "🟢";
      lines.push(`${statusIcon} [${timeStr}] <b>${item.event}</b>`);
      lines.push(`   └ IP: <code>${item.ip || "unknown"}</code>`);
    }
  }

  return { text: lines.join("\n"), reply_markup: { inline_keyboard: keyboard } };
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
    "Terdeteksi percobaan login yang membutuhkan verifikasi Anda:",
    `• IP Pengakses: <code>${challenge.ip}</code>`,
    `• Perangkat: <code>${challenge.userAgent.slice(0, 50)}</code>`,
    `• Waktu: <code>${new Date().toLocaleTimeString("id-ID")}</code>`,
    "",
    "<b>Kunci 2FA Anda (32-Digit):</b>",
    `<code>${challenge.otp}</code>`,
    "<i>(Ketuk kunci di atas untuk langsung menyalin ke clipboard)</i>",
    "",
    "Anda dapat menyetujui langsung dengan tombol di bawah, atau masukkan kunci di layar browser."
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
      { text: "  🔑 Kunci 2FA      ", callback_data: "action:2fa" }
    ],
    [
      { text: "  🌐 Model AI        ", callback_data: "action:models" },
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
    "",
    "<b>Master 2FA Key (32-Digit):</b>",
    `<code>${MASTER_2FA_KEY}</code>`,
    "<i>(Ketuk kunci di atas untuk langsung copy)</i>",
    "",
    "• Enkripsi At-Rest: <b>Aktif</b>",
    "• Injeksi Prompt: <b>Siap</b>",
    "• Proteksi 2FA: <b>Enforced</b>"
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

    bot.action("action:2fa", async (ctx) => {
      try {
        await ctx.answerCbQuery();
        await ctx.editMessageText("<i>⏳ Sedang memeriksa data 2FA...</i>", { parse_mode: "HTML" });
        const msg = build2faMessage();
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
        await ctx.editMessageText("<i>⏳ Sedang mengambil log audit...</i>", { parse_mode: "HTML" });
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
          ? `<b>✅ Login Berhasil Disetujui!</b>\n\nSesi web telah diizinkan pada ${new Date().toLocaleTimeString("id-ID")}. Halaman dashboard akan langsung terbuka.`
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
