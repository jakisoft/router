import fs from "node:fs";
import path from "node:path";
import { resolveDataDir } from "./dataDir";

const AUDIT_FILE = process.env.ADMIN_AUDIT_FILE || path.join(resolveDataDir(), "admin-audit.json");
const MAX_AUDIT_ENTRIES = 500;

function readEntries() {
  try {
    if (!fs.existsSync(AUDIT_FILE)) return [];
    const parsed = JSON.parse(fs.readFileSync(AUDIT_FILE, "utf8"));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeEntries(entries) {
  fs.mkdirSync(path.dirname(AUDIT_FILE), { recursive: true });
  fs.writeFileSync(AUDIT_FILE, JSON.stringify(entries.slice(0, MAX_AUDIT_ENTRIES), null, 2), "utf8");
}

export function recordAdminAudit({ category = "system", action = "", detail = "", ip = "", status = "ok", meta = null }) {
  try {
    const entries = readEntries();
    entries.unshift({
      id: `aud_${Date.now()}_${Math.random().toString(16).slice(2, 8)}`,
      timestamp: new Date().toISOString(),
      category: String(category || "system"),
      action: String(action || ""),
      detail: String(detail || "").slice(0, 400),
      ip: String(ip || ""),
      status: String(status || "ok"),
      meta: meta && typeof meta === "object" ? meta : null,
    });
    writeEntries(entries);
  } catch {}
}

export function listAdminAudits({ category = "", search = "", limit = 100 } = {}) {
  let entries = readEntries();
  if (category && category !== "all") {
    entries = entries.filter((e) => e.category === category);
  }
  const q = String(search || "").trim().toLowerCase();
  if (q) {
    entries = entries.filter((e) =>
      `${e.category} ${e.action} ${e.detail} ${e.ip} ${e.status}`.toLowerCase().includes(q)
    );
  }
  return entries.slice(0, Math.min(300, Math.max(1, Number(limit) || 100)));
}

export function clearAdminAudits() {
  writeEntries([]);
  return { cleared: true };
}
