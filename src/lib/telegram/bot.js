import dns from "node:dns";
dns.setDefaultResultOrder("ipv4first");

import { Telegraf, RichMessage } from "@icanseeuanywhere/telekaf";
import crypto from "node:crypto";
import { listSecurityEvents } from "@/lib/trustEvents.js";
import { getAdapter } from "@/lib/db/driver.js";

const challenges = globalThis.__jakyrouter_challenges || (globalThis.__jakyrouter_challenges = new Map());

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
    const isInternal = (s) => {
      if (!s) return true;
      const c = String(s).replace(/^::ffff:/, "").trim();
      return c === "127.0.0.1" || c === "::1" || c === "localhost" ||
             c.startsWith("10.") || c.startsWith("172.") || c.startsWith("192.168.");
    };

    const cf = request?.headers?.get?.("cf-connecting-ip");
    if (cf && cf.trim() && !isInternal(cf)) return cf.trim();

    const real = request?.headers?.get?.("x-real-ip");
    if (real && real.trim() && !isInternal(real)) return real.trim();

    const fwd = request?.headers?.get?.("x-forwarded-for");
    if (fwd && fwd.trim()) {
      const parts = fwd.split(",").map((s) => s.trim()).filter((s) => s && !isInternal(s));
      if (parts.length > 0) return parts[0];
    }

    const r9 = request?.headers?.get?.("x-9r-real-ip");
    if (r9 && r9.trim() && !isInternal(r9)) return r9.trim();

    if (real && real.trim()) return real.trim();
    if (r9 && r9.trim()) return r9.trim();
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

export async function createLoginChallenge({ ip, userAgent }) {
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

  await notifyLoginAttempt(challenge).catch((err) => {
    console.error("[TelegramBot] Error in createLoginChallenge:", err.message);
  });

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
      { text: "📊 Status", callback_data: "action:status" },
      { text: "🌐 Model", callback_data: "action:models" }
    ],
    [
      { text: "🛡️ Audit", callback_data: "action:audit" },
      { text: "🔄 Refresh", callback_data: "action:menu" }
    ],
    [
      { text: "🔒 Reset Sesi", callback_data: "action:lock" }
    ]
  ];

  const html = new RichMessage.H()
    .heading(2, "⚡ JakyRouter Control Hub")
    .paragraph("Pusat manajemen dan routing LLM gateway.")
    .table(
      [
        ["Komponen Sistem", "Status Operasional"],
        ["JakyRouter Core", "ONLINE & READY"],
        ["Injeksi Prompt", "AKTIF (EXP)"],
        ["Enkripsi Kredensial", "AES-256-GCM"],
        ["Verifikasi Sesi", "1-CLICK CONFIRM"]
      ],
      { bordered: true, striped: true, hasHeader: true }
    )
    .taskList(
      { text: "Gateway Core Siap", checked: true },
      { text: "Enkripsi Data At-Rest", checked: true },
      { text: "Topologi Model Terhubung", checked: true },
      { text: "Otorisasi Telegram Aktif", checked: true }
    )
    .divider()
    .footer("JakyRouter Private Console • JakiSoft")
    .build();

  return { html, keyboard: { inline_keyboard: keyboard } };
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
      { text: "🔙 Kembali", callback_data: "action:menu" },
      { text: "🔄 Refresh", callback_data: "action:status" }
    ]
  ];

  const html = new RichMessage.H()
    .heading(2, "📊 Status & Performa JakyRouter")
    .paragraph("Metrik operasional proses gateway saat ini:")
    .table(
      [
        ["Parameter Metrik", "Nilai Real-Time", "Kondisi"],
        ["Waktu Aktif", `${hours}j ${minutes}m ${seconds}d`, "NORMAL"],
        ["Memori RSS", `${rssMb} MB`, "OPTIMAL"],
        ["Memori Heap", `${heapMb} MB`, "OPTIMAL"],
        ["Versi Runtime", `Node ${process.version}`, "AKTIF"],
        ["Port Layanan", `${process.env.PORT || 20127}`, "TERIKAT"]
      ],
      { bordered: true, striped: true, hasHeader: true }
    )
    .taskList(
      { text: "HTTP Gateway Berjalan", checked: true },
      { text: "Cache Sesi Memori Aktif", checked: true },
      { text: "Prioritas DNS IPv4 Aktif", checked: true }
    )
    .divider()
    .footer(`Pembaruan Terakhir: ${new Date().toLocaleTimeString("id-ID")}`)
    .build();

  return { html, keyboard: { inline_keyboard: keyboard } };
}

async function buildModelsMessage() {
  let modelCount = 0;
  let customVariants = 0;
  try {
    const { getInjections } = await import("@/lib/db/repos/promptInjectRepo.js");
    const db = await getAdapter();
    const list = await getInjections(db);
    modelCount = list.length;
    customVariants = list.filter((e) => e.variantName).length;
  } catch {}

  const keyboard = [
    [
      { text: "🔙 Kembali", callback_data: "action:menu" },
      { text: "🔄 Refresh", callback_data: "action:models" }
    ]
  ];

  const html = new RichMessage.H()
    .heading(2, "🌐 Model AI & Routing")
    .paragraph("Konfigurasi injeksi prompt dan upstream AI engine:")
    .table(
      [
        ["Fitur Konfigurasi", "Kuantitas", "Status"],
        ["Injeksi Prompt", `${modelCount}`, "AKTIF"],
        ["Varian Rute Langsung", `${customVariants}`, "DIEKSPOS"],
        ["Cache Semantik", "Ready", "AKTIF"],
        ["Protokol MCP", "JSON-RPC", "AKTIF"]
      ],
      { bordered: true, striped: true, hasHeader: true }
    )
    .taskList(
      { text: "Injeksi Prompt Terpasang", checked: true },
      { text: "Discovery Endpoint /v1/models", checked: true },
      { text: "Rate Limiting & Quotas", checked: true }
    )
    .divider()
    .footer("JakyRouter AI Engine • Topologi Model")
    .build();

  return { html, keyboard: { inline_keyboard: keyboard } };
}

async function buildAuditMessage() {
  let logs = [];
  try {
    const db = await getAdapter();
    logs = listSecurityEvents(db, { limit: 6 });
  } catch {}

  const keyboard = [
    [
      { text: "🔙 Kembali", callback_data: "action:menu" },
      { text: "🔄 Refresh", callback_data: "action:audit" }
    ]
  ];

  let tableRows = [["Waktu", "Event Keamanan", "Alamat IP", "Perangkat"]];
  if (logs && logs.length > 0) {
    for (const item of logs) {
      const timeStr = item.createdAt ? item.createdAt.split("T")[1]?.slice(0, 5) : "--:--";
      const ev = (item.event || "UNKNOWN").toUpperCase().slice(0, 16);
      const ip = (item.ip || "127.0.0.1").slice(0, 15);
      const dev = parseClientInfo(item.userAgent).split(" ")[0].slice(0, 12);
      tableRows.push([timeStr, ev, ip, dev]);
    }
  } else {
    tableRows.push(["--:--", "BELUM ADA EVENT", "—", "—"]);
  }

  const html = new RichMessage.H()
    .heading(2, "🛡️ Log Audit Keamanan")
    .paragraph("Catatan peristiwa otentikasi dan otorisasi sesi:")
    .table(tableRows, { bordered: true, striped: true, hasHeader: true })
    .taskList(
      { text: "Integritas Log Terlindungi", checked: true },
      { text: "Pencegahan Brute-force Aktif", checked: true }
    )
    .divider()
    .footer("JakyRouter Audit System • Log Kriptografis")
    .build();

  return { html, keyboard: { inline_keyboard: keyboard } };
}

export async function notifyLoginAttempt(challenge) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const ownerId = getOwnerId();
  if (!token || !ownerId) {
    console.error("[TelegramBot] Cannot notify login: token or ownerId missing");
    return;
  }

  let bot = globalThis.__jakyrouter_bot;
  if (!bot) {
    bot = initTelegramBot();
  }
  if (!bot) {
    bot = new Telegraf(token);
    globalThis.__jakyrouter_bot = bot;
  }

  const keyboard = [
    [
      { text: "✅ Setujui", callback_data: `action:approve_login:${challenge.id}` },
      { text: "🚫 Tolak", callback_data: `action:reject_login:${challenge.id}` }
    ]
  ];

  const html = new RichMessage.H()
    .heading(2, "🔐 Permintaan Masuk Dashboard")
    .paragraph("Terdeteksi upaya masuk ke dashboard JakyRouter:")
    .table(
      [
        ["Parameter", "Keterangan Detail"],
        ["Alamat IP Klien", challenge.ip || "127.0.0.1"],
        ["Perangkat Klien", challenge.device || "Browser"],
        ["Waktu Permintaan", new Date().toLocaleTimeString("id-ID")],
        ["Status Sesi", "MENUNGGU PERSETUJUAN"]
      ],
      { bordered: true, striped: true, hasHeader: true }
    )
    .blockQuote("Konfirmasikan apakah Anda ingin mengizinkan akses ke sesi web ini.")
    .divider()
    .footer("Sesi otomatis kedaluwarsa dalam 5 menit")
    .build();

  try {
    await bot.telegram.sendRichMessage(ownerId, html, {
      reply_markup: { inline_keyboard: keyboard }
    });
    console.log(`[TelegramBot] Successfully dispatched verification prompt to owner ${ownerId}`);
  } catch (err) {
    console.error("[TelegramBot] notifyLoginAttempt error:", err.message);
  }
}

export async function sendStartupNotification() {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const ownerId = getOwnerId();
  if (!token || !ownerId) return;

  let bot = globalThis.__jakyrouter_bot;
  if (!bot) {
    bot = initTelegramBot();
  }
  if (!bot) {
    bot = new Telegraf(token);
    globalThis.__jakyrouter_bot = bot;
  }

  const keyboard = [
    [
      { text: "📊 Status", callback_data: "action:status" },
      { text: "🌐 Model", callback_data: "action:models" }
    ],
    [
      { text: "🛡️ Audit", callback_data: "action:audit" },
      { text: "⚙️ Menu", callback_data: "action:menu" }
    ]
  ];

  const html = new RichMessage.H()
    .heading(2, "🚀 JakyRouter Gateway Online")
    .paragraph("Server JakyRouter telah berjalan dan siap menerima request LLM.")
    .table(
      [
        ["Konfigurasi", "Nilai"],
        ["Status Gateway", "ONLINE"],
        ["Port Layanan", `${process.env.PORT || 20127}`],
        ["Otorisasi Sesi", "1-Click Telegram Approval"],
        ["Enkripsi Kredensial", "AES-256-GCM"]
      ],
      { bordered: true, striped: true, hasHeader: true }
    )
    .taskList(
      { text: "Port Layanan Terikat", checked: true },
      { text: "Bot Telekaf Terhubung", checked: true },
      { text: "Engine Varian Model Aktif", checked: true }
    )
    .divider()
    .footer("JakyRouter Private Owner Console")
    .build();

  try {
    await bot.telegram.sendRichMessage(ownerId, html, {
      reply_markup: { inline_keyboard: keyboard }
    });
    console.log("[TelegramBot] Startup notification dispatched");
  } catch (err) {
    console.error("[TelegramBot] sendStartupNotification error:", err.message);
  }
}

async function launchWithRetry(bot) {
  try {
    await bot.telegram.deleteWebhook({ drop_pending_updates: true });
    bot.launch().catch((err) => {
      console.error("[TelegramBot] Polling loop error:", err.message);
    });
    globalThis.__jakyrouter_bot_started = true;
    globalThis.__jakyrouter_bot_starting = false;
    console.log("[TelegramBot] Bot polling successfully started");
    await sendStartupNotification();
  } catch (err) {
    console.error("[TelegramBot] Failed to initiate launch:", err.message);
    globalThis.__jakyrouter_bot_starting = false;
  }
}

export function initTelegramBot() {
  if (globalThis.__jakyrouter_bot) {
    return globalThis.__jakyrouter_bot;
  }
  if (globalThis.__jakyrouter_bot_starting) {
    return globalThis.__jakyrouter_bot;
  }
  globalThis.__jakyrouter_bot_starting = true;

  const token = process.env.TELEGRAM_BOT_TOKEN;
  const ownerId = getOwnerId();

  if (!token || !ownerId) {
    return null;
  }

  try {
    const bot = new Telegraf(token);
    globalThis.__jakyrouter_bot = bot;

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
      return ctx.sendRichMessage(msg.html, { reply_markup: msg.keyboard });
    });

    bot.command("status", async (ctx) => {
      const msg = buildStatusMessage();
      return ctx.sendRichMessage(msg.html, { reply_markup: msg.keyboard });
    });

    bot.command("audit", async (ctx) => {
      const msg = await buildAuditMessage();
      return ctx.sendRichMessage(msg.html, { reply_markup: msg.keyboard });
    });

    bot.command("models", async (ctx) => {
      const msg = await buildModelsMessage();
      return ctx.sendRichMessage(msg.html, { reply_markup: msg.keyboard });
    });

    bot.action("action:menu", async (ctx) => {
      try {
        await ctx.answerCbQuery();
        const draftId = Math.floor(Math.random() * 900000) + 1000;
        await ctx.sendRichMessageDraft(draftId, new RichMessage.H().thinking("Memuat panel kontrol...").build()).catch(() => {});
        const msg = buildMainMenuMessage();
        await ctx.deleteMessage().catch(() => {});
        await ctx.sendRichMessage(msg.html, { reply_markup: msg.keyboard });
      } catch (err) {
        console.error("[TelegramBot] action:menu error:", err.message);
      }
    });

    bot.action("action:status", async (ctx) => {
      try {
        await ctx.answerCbQuery();
        const draftId = Math.floor(Math.random() * 900000) + 1000;
        await ctx.sendRichMessageDraft(draftId, new RichMessage.H().thinking("Mengambil diagnostik performa...").build()).catch(() => {});
        const msg = buildStatusMessage();
        await ctx.deleteMessage().catch(() => {});
        await ctx.sendRichMessage(msg.html, { reply_markup: msg.keyboard });
      } catch (err) {
        console.error("[TelegramBot] action:status error:", err.message);
      }
    });

    bot.action("action:models", async (ctx) => {
      try {
        await ctx.answerCbQuery();
        const draftId = Math.floor(Math.random() * 900000) + 1000;
        await ctx.sendRichMessageDraft(draftId, new RichMessage.H().thinking("Memindai topologi model AI...").build()).catch(() => {});
        const msg = await buildModelsMessage();
        await ctx.deleteMessage().catch(() => {});
        await ctx.sendRichMessage(msg.html, { reply_markup: msg.keyboard });
      } catch (err) {
        console.error("[TelegramBot] action:models error:", err.message);
      }
    });

    bot.action("action:audit", async (ctx) => {
      try {
        await ctx.answerCbQuery();
        const draftId = Math.floor(Math.random() * 900000) + 1000;
        await ctx.sendRichMessageDraft(draftId, new RichMessage.H().thinking("Menyusun tabel log keamanan...").build()).catch(() => {});
        const msg = await buildAuditMessage();
        await ctx.deleteMessage().catch(() => {});
        await ctx.sendRichMessage(msg.html, { reply_markup: msg.keyboard });
      } catch (err) {
        console.error("[TelegramBot] action:audit error:", err.message);
      }
    });

    bot.action("action:lock", async (ctx) => {
      try {
        challenges.clear();
        await ctx.answerCbQuery("Semua tantangan aktif dibatalkan!");
        const draftId = Math.floor(Math.random() * 900000) + 1000;
        await ctx.sendRichMessageDraft(draftId, new RichMessage.H().thinking("Mereset status sesi...").build()).catch(() => {});
        const msg = buildMainMenuMessage();
        await ctx.deleteMessage().catch(() => {});
        await ctx.sendRichMessage(msg.html, { reply_markup: msg.keyboard });
      } catch (err) {
        console.error("[TelegramBot] action:lock error:", err.message);
      }
    });

    bot.action(/^action:approve_login:(.+)$/, async (ctx) => {
      const challengeId = ctx.match[1];
      try {
        const item = challenges.get(challengeId);
        const success = approveChallenge(challengeId);
        await ctx.answerCbQuery(success ? "Akses berhasil disetujui!" : "Sesi kadaluarsa.");

        const resultHtml = success
          ? new RichMessage.H()
              .heading(2, "✅ Akses Berhasil Disetujui")
              .paragraph("Sesi login dashboard web telah diizinkan secara resmi.")
              .table(
                [
                  ["Parameter", "Keterangan"],
                  ["Status", "DISETUJUI"],
                  ["IP Klien", item?.ip || "127.0.0.1"],
                  ["Perangkat", item?.device || "Browser"],
                  ["Waktu", new Date().toLocaleTimeString("id-ID")]
                ],
                { bordered: true, striped: true, hasHeader: true }
              )
              .taskList(
                { text: "Token Sesi Diaktifkan", checked: true },
                { text: "Halaman Dashboard Terbuka Otomatis", checked: true }
              )
              .divider()
              .footer("JakyRouter Audit System")
              .build()
          : new RichMessage.H()
              .heading(2, "⚠️ Sesi Kadaluarsa")
              .paragraph("Permintaan verifikasi ini telah berakhir atau tidak ditemukan.")
              .build();

        await ctx.deleteMessage().catch(() => {});
        await ctx.sendRichMessage(resultHtml);
      } catch (err) {
        console.error("[TelegramBot] approve_login error:", err.message);
      }
    });

    bot.action(/^action:reject_login:(.+)$/, async (ctx) => {
      const challengeId = ctx.match[1];
      try {
        const item = challenges.get(challengeId);
        rejectChallenge(challengeId);
        await ctx.answerCbQuery("Akses ditolak & diblokir.");

        const resultHtml = new RichMessage.H()
          .heading(2, "🚫 Akses Ditolak")
          .paragraph("Percobaan login dashboard telah dibatalkan & diblokir.")
          .table(
            [
              ["Parameter", "Keterangan"],
              ["Status", "DITOLAK / DIBLOKIR"],
              ["IP Klien", item?.ip || "127.0.0.1"],
              ["Perangkat", item?.device || "Browser"],
              ["Waktu", new Date().toLocaleTimeString("id-ID")]
            ],
            { bordered: true, striped: true, hasHeader: true }
          )
          .divider()
          .footer("JakyRouter Audit System")
          .build();

        await ctx.deleteMessage().catch(() => {});
        await ctx.sendRichMessage(resultHtml);
      } catch (err) {
        console.error("[TelegramBot] reject_login error:", err.message);
      }
    });

    launchWithRetry(bot).catch((err) => {
      console.error("[TelegramBot] launchWithRetry final error:", err.message);
    });

    const stop = () => {
      try {
        bot.stop();
      } catch {}
    };
    process.once("SIGINT", stop);
    process.once("SIGTERM", stop);

    return bot;
  } catch (err) {
    console.error("[TelegramBot] init failed:", err.message);
    return null;
  }
}
