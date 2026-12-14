import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { resolveDataDir } from "./dataDir";

const SESSIONS_DIR = process.env.CHAT_SESSIONS_DIR || path.join(resolveDataDir(), "chat-sessions");
const UUID_V4_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function ensureDir() {
  fs.mkdirSync(SESSIONS_DIR, { recursive: true });
}

export function isValidUuidV4(id) {
  return typeof id === "string" && UUID_V4_REGEX.test(id.trim());
}

export function createUuidV4() {
  return crypto.randomUUID();
}

function getSessionPath(id) {
  if (!isValidUuidV4(id)) throw new Error("Invalid session UUID");
  ensureDir();
  return path.join(SESSIONS_DIR, `${id.toLowerCase()}.json`);
}

export function getChatSession(id) {
  if (!isValidUuidV4(id)) return null;
  const filePath = getSessionPath(id);
  if (!fs.existsSync(filePath)) return null;
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch {
    return null;
  }
}

export function saveChatSession(session) {
  const id = isValidUuidV4(session?.id) ? session.id.toLowerCase() : createUuidV4();
  const filePath = getSessionPath(id);
  const now = new Date().toISOString();
  const normalized = {
    id,
    title: String(session?.title || "New chat").slice(0, 120),
    mode: session?.mode === "agent" ? "agent" : "chat",
    providerId: session?.providerId || "",
    providerName: session?.providerName || "",
    modelId: session?.modelId || "",
    modelName: session?.modelName || "",
    compareModelId: session?.compareModelId || "",
    planMode: Boolean(session?.planMode),
    thinkingEffort: ["auto", "low", "medium", "high", "off"].includes(session?.thinkingEffort) ? session.thinkingEffort : "auto",
    plan: Array.isArray(session?.plan) ? session.plan : [],
    createdAt: session?.createdAt || now,
    updatedAt: session?.updatedAt || now,
    messages: Array.isArray(session?.messages) ? session.messages : [],
  };
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(normalized), "utf8");
  fs.renameSync(tmpPath, filePath);
  return normalized;
}

export function listChatSessions() {
  ensureDir();
  const entries = fs.readdirSync(SESSIONS_DIR, { withFileTypes: true });
  const sessions = [];
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith(".json")) continue;
    const id = entry.name.slice(0, -5);
    if (!isValidUuidV4(id)) continue;
    try {
      const data = JSON.parse(fs.readFileSync(path.join(SESSIONS_DIR, entry.name), "utf8"));
      const msgs = Array.isArray(data.messages) ? data.messages : [];
      const latestUser = [...msgs].reverse().find((m) => m.role === "user") || msgs[0];
      const preview = typeof latestUser?.content === "string" ? latestUser.content.slice(0, 100) : "";
      sessions.push({
        id: data.id || id,
        title: data.title || "New chat",
        mode: data.mode || "chat",
        providerId: data.providerId || "",
        providerName: data.providerName || "",
        modelId: data.modelId || "",
        modelName: data.modelName || "",
        messageCount: msgs.length,
        preview,
        createdAt: data.createdAt,
        updatedAt: data.updatedAt || data.createdAt,
      });
    } catch {}
  }
  sessions.sort((a, b) => new Date(b.updatedAt || 0).getTime() - new Date(a.updatedAt || 0).getTime());
  return sessions;
}

export function deleteChatSession(id) {
  if (!isValidUuidV4(id)) throw new Error("Invalid session UUID");
  const filePath = getSessionPath(id);
  if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  return { deleted: id.toLowerCase() };
}
