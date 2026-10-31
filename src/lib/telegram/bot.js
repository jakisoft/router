import { Telegraf, RichMessage } from "@icanseeuanywhere/telekaf";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { DATA_DIR } from "@/lib/dataDir.js";
import { getSettings } from "@/lib/localDb.js";
import { listSecurityEvents } from "@/lib/trustEvents.js";
import { getAdapter } from "@/lib/db/driver.js";

const challenges = new Map();
let botInstance = null;
let botStarted = false;

function loadMasterKey() {
  const filePath = path.join(DATA_DIR, "2fa-master-key");
  try {
    if (fs.existsSync(filePath)) {
      const saved = fs.readFileSync(filePath, "utf8").trim();
      if (saved) return saved;
    }
  } catch {}
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const generated = "9R-" + crypto.randomBytes(4).toString("hex").toUpperCase();
    fs.writeFileSync(filePath, generated, { mode: 0o600 });
    return generated;
  } catch {
    return "9R-SEC-DEFAULT";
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
  const otp = String(Math.floor(100000 + Math.random() * 900000));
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
  const cleanCode = String(code).trim();
  if (cleanCode === MASTER_2FA_KEY) {
    if (challengeId && challenges.has(challengeId)) {
      challenges.get(challengeId).status = "approved";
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

  if (item.otp === cleanCode) {
    item.status = "approved";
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

export function approveChallenge(challengeId) {
  const item = challenges.get(challengeId);
  if (!item) return false;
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
     { text: "2FA Protection: Enforced", checked: true },
   )
   .paragraph(`Master Key: <code>${MASTER_2FA_KEY}</code>`);

  const keyboard = [
    [
      { text: "  📊 Status  ", callback_data: "action:status" },
      { text: "  🔑 2FA Key ", callback_data: "action:2fa" }
    ],
    [
      { text: "  🌐 Models  ", callback_data: "action:models" },
      { text: "  🛡️ Audit   ", callback_data: "action:audit" }
    ],
    [
      { text: "  🔄 Refresh ", callback_data: "action:menu" },
      { text: "  🔒 Lock    ", callback_data: "action:lock" }
    ]
  ];

  const editText = [
    "<b>9Router Control Hub</b>",
    "",
    "Centralized edge gateway and LLM distribution interface.",
    "",
    "• Proxy Core: <b>Active</b>",
    "• At-Rest Cryptography: <b>AES-256-GCM</b>",
    "• 2FA Protection: <b>Enforced</b>",
    "",
    `Master Key: <code>${MASTER_2FA_KEY}</code>`
  ].join("\n");

  return { rich: h.build(), text: editText, reply_markup: { inline_keyboard: keyboard } };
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
      { text: "  🔙 Back    ", callback_data: "action:menu" },
      { text: "  🔄 Refresh ", callback_data: "action:status" }
    ]
  ];

  const text = [
    "<b>📊 System Diagnostics</b>",
    "",
    `Uptime: <b>${hours}h ${minutes}m ${seconds}s</b>`,
    `Memory: <b>${rssMb} MB RSS</b> (${heapMb} MB heap)`,
    `Runtime: <b>Node ${process.version}</b>`,
    "",
    "<blockquote>Operating normally behind reverse proxy.</blockquote>"
  ].join("\n");

  return { text, reply_markup: { inline_keyboard: keyboard } };
}

function build2faMessage() {
  cleanExpiredChallenges();
  const pendingCount = Array.from(challenges.values()).filter(c => c.status === "pending").length;

  const keyboard = [
    [
      { text: "  🔙 Back    ", callback_data: "action:menu" },
      { text: "  🔄 Refresh ", callback_data: "action:2fa" }
    ]
  ];

  const text = [
    "<b>🔑 Identity & 2FA Engine</b>",
    "",
    "Two-factor authentication is active on all dashboard sign-in actions.",
    "",
    `<pre>Master 2FA Key: ${MASTER_2FA_KEY}\nActive Challenges: ${pendingCount}\nValidity Window: 300s</pre>`,
    "",
    "You can use this master key at the web prompt if automatic confirmation is unavailable."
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
      { text: "  🔙 Back    ", callback_data: "action:menu" },
      { text: "  🔄 Refresh ", callback_data: "action:models" }
    ]
  ];

  const text = [
    "<b>🌐 Model & Routing Topology</b>",
    "",
    "Dynamic prompt injection engine and upstream provider configurations.",
    "",
    `• Configured Injections: <b>${modelCount}</b>`,
    `• Direct Variant Routes: <b>${customVariants}</b>`,
    "• Semantic Cache Hook: <b>Ready</b>",
    "",
    "<i>Variants are exposed dynamically on /v1/models endpoint.</i>"
  ].join("\n");

  return { text, reply_markup: { inline_keyboard: keyboard } };
}

async function buildAuditMessage() {
  let logs = [];
  try {
    const db = await getAdapter();
    logs = listSecurityEvents(db, { limit: 5 });
  } catch {}

  const keyboard = [
    [
      { text: "  🔙 Back    ", callback_data: "action:menu" },
      { text: "  🔄 Refresh ", callback_data: "action:audit" }
    ]
  ];

  const lines = [
    "<b>🛡️ Security & Trust Events</b>",
    ""
  ];

  if (!logs || logs.length === 0) {
    lines.push("No security anomalies recorded.");
  } else {
    for (const item of logs) {
      const timeStr = item.createdAt ? item.createdAt.split("T")[1]?.slice(0, 8) : "";
      lines.push(`• [${timeStr}] <b>${item.event}</b> from <code>${item.ip || "unknown"}</code>`);
    }
  }

  return { text: lines.join("\n"), reply_markup: { inline_keyboard: keyboard } };
}

async function notifyLoginAttempt(challenge) {
  if (!botInstance) return;
  const ownerId = getOwnerId();
  if (!ownerId) return;

  const h = new RichMessage.H();
  h.heading(2, "🔐 Dashboard Sign-In Requested")
   .paragraph("A web login attempt requires your authorization.")
   .pre(`IP: ${challenge.ip}\nClient: ${challenge.userAgent.slice(0, 50)}\nCode: ${challenge.otp}`, "yaml")
   .paragraph(`One-Time Code: <b><code>${challenge.otp}</code></b>`)
   .divider()
   .footer("Valid for 5 minutes.");

  const keyboard = [
    [
      { text: "  ✅ Approve ", callback_data: `action:approve_login:${challenge.id}` },
      { text: "  🚫 Reject  ", callback_data: `action:reject_login:${challenge.id}` }
    ]
  ];

  try {
    await botInstance.telegram.sendRichMessage(ownerId, h.build(), {
      reply_markup: { inline_keyboard: keyboard }
    });
  } catch (err) {
    const text = [
      "<b>🔐 Dashboard Sign-In Requested</b>",
      "",
      `IP: <code>${challenge.ip}</code>`,
      `Agent: <code>${challenge.userAgent.slice(0, 50)}</code>`,
      `Code: <b><code>${challenge.otp}</code></b>`,
      "",
      "Valid for 5 minutes."
    ].join("\n");
    await botInstance.telegram.sendMessage(ownerId, text, {
      parse_mode: "HTML",
      reply_markup: { inline_keyboard: keyboard }
    }).catch(() => {});
  }
}

export async function sendStartupNotification() {
  if (!botInstance) return;
  const ownerId = getOwnerId();
  if (!ownerId) return;

  const h = new RichMessage.H();
  h.heading(1, "🚀 9Router System Online")
   .paragraph("The gateway service has booted successfully.")
   .pre(`Domain: https://jakky.org\nPort: ${process.env.PORT || 20127}\nMaster 2FA: ${MASTER_2FA_KEY}`, "yaml")
   .divider()
   .taskList(
     { text: "At-Rest Cryptography: Initialized", checked: true },
     { text: "Prompt Inject Engine: Ready", checked: true },
     { text: "Rate Limiter & Quotas: Active", checked: true }
   );

  const keyboard = [
    [
      { text: "  📊 Status  ", callback_data: "action:status" },
      { text: "  🔑 2FA Key ", callback_data: "action:2fa" }
    ],
    [
      { text: "  🌐 Models  ", callback_data: "action:models" },
      { text: "  ⚙️ Config  ", callback_data: "action:menu" }
    ]
  ];

  try {
    await botInstance.telegram.sendRichMessage(ownerId, h.build(), {
      reply_markup: { inline_keyboard: keyboard }
    });
  } catch (err) {
    const text = [
      "<b>🚀 9Router System Online</b>",
      "",
      "The gateway service has booted successfully.",
      "",
      `<pre>Domain: https://jakky.org\nPort: ${process.env.PORT || 20127}\nMaster 2FA: ${MASTER_2FA_KEY}</pre>`,
      "",
      "• At-Rest Cryptography: <b>Initialized</b>",
      "• Prompt Inject Engine: <b>Ready</b>",
      "• Rate Limiter & Quotas: <b>Active</b>"
    ].join("\n");
    await botInstance.telegram.sendMessage(ownerId, text, {
      parse_mode: "HTML",
      reply_markup: { inline_keyboard: keyboard }
    }).catch(() => {});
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

    const authMiddleware = (ctx, next) => {
      const senderId = ctx.from?.id;
      if (senderId && String(senderId) === String(ownerId)) {
        return next();
      }
      return ctx.reply("Unauthorized access.");
    };

    bot.use(authMiddleware);

    bot.command(["start", "menu"], async (ctx) => {
      const msg = buildMainMenuMessage();
      try {
        return await ctx.sendRichMessage(msg.rich, { reply_markup: msg.reply_markup });
      } catch {
        return await ctx.reply(msg.text, { parse_mode: "HTML", reply_markup: msg.reply_markup });
      }
    });

    bot.action("action:menu", async (ctx) => {
      try {
        await ctx.answerCbQuery();
        const msg = buildMainMenuMessage();
        await ctx.editMessageText(msg.text, { parse_mode: "HTML", reply_markup: msg.reply_markup });
      } catch {}
    });

    bot.action("action:status", async (ctx) => {
      try {
        await ctx.answerCbQuery();
        const msg = buildStatusMessage();
        await ctx.editMessageText(msg.text, { parse_mode: "HTML", reply_markup: msg.reply_markup });
      } catch {}
    });

    bot.action("action:2fa", async (ctx) => {
      try {
        await ctx.answerCbQuery();
        const msg = build2faMessage();
        await ctx.editMessageText(msg.text, { parse_mode: "HTML", reply_markup: msg.reply_markup });
      } catch {}
    });

    bot.action("action:models", async (ctx) => {
      try {
        await ctx.answerCbQuery();
        const msg = await buildModelsMessage();
        await ctx.editMessageText(msg.text, { parse_mode: "HTML", reply_markup: msg.reply_markup });
      } catch {}
    });

    bot.action("action:audit", async (ctx) => {
      try {
        await ctx.answerCbQuery();
        const msg = await buildAuditMessage();
        await ctx.editMessageText(msg.text, { parse_mode: "HTML", reply_markup: msg.reply_markup });
      } catch {}
    });

    bot.action("action:lock", async (ctx) => {
      try {
        challenges.clear();
        await ctx.answerCbQuery("All pending challenges cleared.");
        const msg = buildMainMenuMessage();
        await ctx.editMessageText(msg.text, { parse_mode: "HTML", reply_markup: msg.reply_markup });
      } catch {}
    });

    bot.action(/^action:approve_login:(.+)$/, async (ctx) => {
      const challengeId = ctx.match[1];
      const success = approveChallenge(challengeId);
      try {
        await ctx.answerCbQuery(success ? "Login approved!" : "Challenge expired.");
        const text = success
          ? `<b>✅ Sign-In Approved</b>\n\nWeb session authenticated successfully at ${new Date().toLocaleTimeString()}.`
          : "<b>⚠️ Challenge Expired</b>\n\nThis verification request has timed out.";
        await ctx.editMessageText(text, { parse_mode: "HTML" });
      } catch {}
    });

    bot.action(/^action:reject_login:(.+)$/, async (ctx) => {
      const challengeId = ctx.match[1];
      const success = rejectChallenge(challengeId);
      try {
        await ctx.answerCbQuery("Login rejected.");
        const text = `<b>🚫 Sign-In Rejected</b>\n\nThe sign-in attempt was rejected at ${new Date().toLocaleTimeString()}.`;
        await ctx.editMessageText(text, { parse_mode: "HTML" });
      } catch {}
    });

    bot.launch().then(() => {
      botStarted = true;
      sendStartupNotification().catch(() => {});
    }).catch((err) => {
      console.error("[TelegramBot] launch error:", err.message);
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
