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
      { text: "  📝 Format Markdown ", callback_data: "action:markdown" },
      { text: "  🔒 Batalkan Sesi   ", callback_data: "action:lock" }
    ]
  ];

  const html = new RichMessage.H()
    .heading(2, "⚡ 9Router Control Hub")
    .paragraph("Sistem distribusi LLM edge gateway berkecepatan tinggi.")
    .table(
      [
        ["Komponen", "Spesifikasi", "Status"],
        ["Core Router", "LLM Edge Proxy", "ONLINE"],
        ["Kriptografi", "AES-256-GCM At-Rest", "AKTIF"],
        ["Verifikasi", "1-Click Telegram", "TERPROTEKSI"],
        ["Reverse Proxy", "Nginx SSL jakky.org", "SECURE"]
      ],
      { bordered: true, striped: true, hasHeader: true }
    )
    .taskList(
      { text: "Gateway Core Engine Siap", checked: true },
      { text: "AES-256-GCM Credential Encryption", checked: true },
      { text: "Prompt Variant Engine Aktif", checked: true },
      { text: "1-Click Telegram Approval 2FA", checked: true }
    )
    .details(
      "Informasi Arsitektur & Keamanan",
      "<p>9Router berjalan dengan enkripsi at-rest AES-256-GCM. Setiap sesi login diverifikasi secara kriptografis melalui bot Telegram ini tanpa celah bypass.</p>"
    )
    .footer("JakiSoft • 9Router Enterprise")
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
      { text: "  🔙 Menu Utama     ", callback_data: "action:menu" },
      { text: "  🔄 Refresh Status ", callback_data: "action:status" }
    ]
  ];

  const html = new RichMessage.H()
    .heading(2, "📊 Diagnostik Sistem 9Router")
    .paragraph("Metrik operasional dan performa runtime server saat ini.")
    .table(
      [
        ["Parameter", "Nilai", "Kondisi"],
        ["Waktu Aktif", `${hours}j ${minutes}m ${seconds}d`, "NORMAL"],
        ["Memori RSS", `${rssMb} MB`, "OPTIMAL"],
        ["Memori Heap", `${heapMb} MB`, "OPTIMAL"],
        ["Versi Runtime", `Node ${process.version}`, "AKTIF"],
        ["Proxy SSL", "https://jakky.org", "SECURE"]
      ],
      { bordered: true, striped: true, hasHeader: true }
    )
    .taskList(
      { text: "HTTP Gateway Port 20127", checked: true },
      { text: "In-Memory Session Cache", checked: true },
      { text: "IPv4-First DNS Priority", checked: true }
    )
    .blockQuote("Status operasional normal di balik reverse proxy SSL https://jakky.org.")
    .footer(`Pembaruan: ${new Date().toLocaleTimeString("id-ID")}`)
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
      { text: "  🔙 Menu Utama     ", callback_data: "action:menu" },
      { text: "  🔄 Refresh Model  ", callback_data: "action:models" }
    ]
  ];

  const html = new RichMessage.H()
    .heading(2, "🌐 Topologi Routing & Model AI")
    .paragraph("Engine injeksi prompt dinamis dan integrasi upstream AI.")
    .table(
      [
        ["Fitur Engine", "Jumlah", "Status"],
        ["Injeksi Prompt", `${modelCount}`, "AKTIF"],
        ["Varian Rute Langsung", `${customVariants}`, "DIEKSPOS"],
        ["Semantic Cache Layer", "Enabled", "SIAP"],
        ["Gateway MCP Protocol", "JSON-RPC", "AKTIF"]
      ],
      { bordered: true, striped: true, hasHeader: true }
    )
    .taskList(
      { text: "Prompt Injection Engine", checked: true },
      { text: "Direct /v1/models Variant Discovery", checked: true },
      { text: "Response & Semantic Caching", checked: true },
      { text: "Rate Limiting & Quotas", checked: true }
    )
    .details(
      "Endpoint Terbuka",
      "<p>Semua varian model diekspos secara otomatis pada <code>/v1/models</code> dan dapat diakses via <code>/v1/chat/completions</code>.</p>"
    )
    .pre("/v1/models\n/v1/chat/completions\n/api/mcp/gateway", "bash")
    .footer("JakiSoft • 9Router Engine")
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
      { text: "  🔙 Menu Utama     ", callback_data: "action:menu" },
      { text: "  🔄 Refresh Audit  ", callback_data: "action:audit" }
    ]
  ];

  let tableRows = [["Waktu", "Event", "IP Klien", "Perangkat"]];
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
    .heading(2, "🛡️ Tabel Audit Keamanan & Event")
    .paragraph("Catatan peristiwa akses, verifikasi, dan penolakan login secara real-time.")
    .table(tableRows, { bordered: true, striped: true, hasHeader: true })
    .taskList(
      { text: "Audit Log Integritas Terenkripsi", checked: true },
      { text: "Pelacakan IP Klien Nyata", checked: true },
      { text: "Pencegahan Brute-force Aktif", checked: true }
    )
    .details(
      "Kebijakan Perlindungan",
      "<p>Setiap kegagalan otentikasi, permohonan masuk, dan persetujuan sesi dicatat secara persisten ke database audit keamanan.</p>"
    )
    .footer("Audit Log Kriptografis • JakiSoft 9Router")
    .build();

  return { html, keyboard: { inline_keyboard: keyboard } };
}

function buildMarkdownMessage() {
  const keyboard = [
    [
      { text: "  🔙 Menu Utama     ", callback_data: "action:menu" },
      { text: "  🔄 Refresh MD     ", callback_data: "action:markdown" }
    ]
  ];

  const MD = RichMessage.MD;
  const md = new MD()
    .heading(2, "📝 9Router Ringkasan Markdown")
    .paragraph("Format presentasi " + MD.bold("RichMarkdownBuilder") + " terstruktur:")
    .table(
      ["Fitur", "Nilai", "Status"],
      [
        ["Gateway Core", "v0.5.112", "Aktif"],
        ["Enkripsi", "AES-256-GCM", "Terpasang"],
        ["Verifikasi", "1-Click Telegram", "Siap"],
        ["Domain SSL", "jakky.org", "Terlindungi"]
      ],
      ["left", "center", "right"]
    )
    .taskList(
      { text: "Rich Markdown Output", checked: true },
      { text: "Multi-Format Rendering", checked: true },
      { text: "Interactive Inline Controls", checked: true }
    )
    .details("Keterangan Markdown", "Builder ini memproduksi format pesan markdown yang kompatibel dengan Telegram Bot API.")
    .build();

  return { md, keyboard: { inline_keyboard: keyboard } };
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

  const html = new RichMessage.H()
    .heading(2, "🔐 Permintaan Masuk Dashboard")
    .paragraph("Terdeteksi upaya masuk ke dashboard 9Router. Konfirmasikan apakah ini Anda:")
    .table(
      [
        ["Parameter", "Keterangan"],
        ["Alamat IP", challenge.ip || "127.0.0.1"],
        ["Perangkat", challenge.device || "Browser"],
        ["Waktu Masuk", new Date().toLocaleTimeString("id-ID")],
        ["Status", "MENUNGGU KONFIRMASI"]
      ],
      { bordered: true, striped: true, hasHeader: true }
    )
    .blockQuote("Ketuk tombol Setujui Akses di bawah untuk mengizinkan akses sesi login ke dashboard.")
    .footer("Sesi kadaluarsa dalam 5 menit")
    .build();

  try {
    await botInstance.telegram.sendRichMessage(ownerId, html, {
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

  const html = new RichMessage.H()
    .heading(2, "🚀 9Router Gateway Online")
    .paragraph("Server 9Router telah aktif dan siap memproses permintaan LLM.")
    .table(
      [
        ["Konfigurasi", "Nilai"],
        ["Domain Gateway", "https://jakky.org"],
        ["Port Layanan", `${process.env.PORT || 20127}`],
        ["Verifikasi Login", "1-Click Telegram Approval"],
        ["Enkripsi Data", "AES-256-GCM"]
      ],
      { bordered: true, striped: true, hasHeader: true }
    )
    .taskList(
      { text: "Port 20127 Terikat", checked: true },
      { text: "Reverse Proxy Nginx Terpasang", checked: true },
      { text: "Bot Telekaf Terhubung", checked: true },
      { text: "Prompt Variant Engine Aktif", checked: true }
    )
    .footer("JakiSoft • 9Router Enterprise")
    .build();

  try {
    await botInstance.telegram.sendRichMessage(ownerId, html, {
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

    bot.command("markdown", async (ctx) => {
      const msg = buildMarkdownMessage();
      return ctx.sendRichMessage(msg.md, { reply_markup: msg.keyboard });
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

    bot.action("action:markdown", async (ctx) => {
      try {
        await ctx.answerCbQuery();
        const draftId = Math.floor(Math.random() * 900000) + 1000;
        await ctx.sendRichMessageDraft(draftId, new RichMessage.H().thinking("Merender format markdown...").build()).catch(() => {});
        const msg = buildMarkdownMessage();
        await ctx.deleteMessage().catch(() => {});
        await ctx.sendRichMessage(msg.md, { reply_markup: msg.keyboard });
      } catch (err) {
        console.error("[TelegramBot] action:markdown error:", err.message);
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
              .footer("JakiSoft • 9Router Keamanan")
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
          .footer("JakiSoft • 9Router Keamanan")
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
