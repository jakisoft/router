import fs from "node:fs";
import path from "node:path";
import { resolveDataDir } from "./dataDir";

const MEMORY_FILE = process.env.AGENT_MEMORY_FILE || path.join(resolveDataDir(), "agent-memory.json");
const MAX_MEMORIES = 200;

function readStore() {
  try {
    if (!fs.existsSync(MEMORY_FILE)) return [];
    const raw = fs.readFileSync(MEMORY_FILE, "utf8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeStore(items) {
  fs.mkdirSync(path.dirname(MEMORY_FILE), { recursive: true });
  fs.writeFileSync(MEMORY_FILE, JSON.stringify(items.slice(0, MAX_MEMORIES), null, 2), "utf8");
}

export function listMemories() {
  return readStore().sort((a, b) => new Date(b.updatedAt || 0).getTime() - new Date(a.updatedAt || 0).getTime());
}

export function searchMemories(query = "") {
  const q = String(query || "").trim().toLowerCase();
  const all = listMemories();
  if (!q) return all.slice(0, 30);
  const terms = q.split(/\s+/).filter(Boolean);
  return all.filter((item) => {
    const hay = `${item.key || ""} ${item.content || ""} ${(item.tags || []).join(" ")}`.toLowerCase();
    return terms.every((t) => hay.includes(t));
  }).slice(0, 30);
}

export function saveMemory({ key, content, tags = [] }) {
  const cleanKey = String(key || "").trim().slice(0, 80);
  const cleanContent = String(content || "").trim().slice(0, 4000);
  if (!cleanContent) throw new Error("Memory content is required");
  const finalKey = cleanKey || `note-${Date.now()}`;
  const cleanTags = (Array.isArray(tags) ? tags : String(tags || "").split(","))
    .map((t) => String(t).trim().toLowerCase())
    .filter(Boolean)
    .slice(0, 8);

  const items = readStore();
  const now = new Date().toISOString();
  const idx = items.findIndex((i) => i.key?.toLowerCase() === finalKey.toLowerCase());
  const record = {
    id: idx >= 0 ? items[idx].id : `mem_${Date.now()}_${Math.random().toString(16).slice(2, 8)}`,
    key: finalKey,
    content: cleanContent,
    tags: cleanTags,
    createdAt: idx >= 0 ? items[idx].createdAt : now,
    updatedAt: now,
  };
  if (idx >= 0) items[idx] = record;
  else items.unshift(record);
  writeStore(items);
  return record;
}

export function deleteMemory(idOrKey) {
  const target = String(idOrKey || "").trim().toLowerCase();
  if (!target) throw new Error("Missing memory id or key");
  const items = readStore();
  const next = items.filter((i) => i.id.toLowerCase() !== target && (i.key || "").toLowerCase() !== target);
  if (next.length === items.length) throw new Error(`Memory not found: ${idOrKey}`);
  writeStore(next);
  return { deleted: idOrKey };
}
