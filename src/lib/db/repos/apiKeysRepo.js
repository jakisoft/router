import { v4 as uuidv4 } from "uuid";
import { getAdapter } from "../driver.js";
import { keyAccessFromColumns, keyAccessToColumns } from "@/shared/utils/keyAccess.js";
import { KEY_ACCESS_UNRESTRICTED } from "@/shared/constants/keyAccess.js";
import { keyLimitsFromColumn, keyLimitsToColumn } from "@/shared/utils/keyLimits.js";

function getTodayKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function getMonthKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

function rowToKey(row) {
  if (!row) return null;
  return {
    id: row.id,
    key: row.key,
    name: row.name,
    machineId: row.machineId,
    isActive: row.isActive === 1 || row.isActive === true,
    createdAt: row.createdAt,
    access: keyAccessFromColumns(row.accessRestricted, row.accessAllow),
    limits: keyLimitsFromColumn(row.limits),
  };
}

function normalizeUsageRow(row) {
  const today = getTodayKey();
  const month = getMonthKey();
  if (!row) {
    return {
      totalRequests: 0,
      totalTokens: 0,
      totalCost: 0,
      dayKey: today,
      dayRequests: 0,
      dayTokens: 0,
      dayCost: 0,
      monthKey: month,
      monthRequests: 0,
      monthTokens: 0,
      monthCost: 0,
      lastUsedAt: null,
    };
  }
  const sameDay = row.dayKey === today;
  const sameMonth = row.monthKey === month;
  return {
    totalRequests: Number(row.totalRequests || 0),
    totalTokens: Number(row.totalTokens || 0),
    totalCost: Number(row.totalCost || 0),
    dayKey: today,
    dayRequests: sameDay ? Number(row.dayRequests || 0) : 0,
    dayTokens: sameDay ? Number(row.dayTokens || 0) : 0,
    dayCost: sameDay ? Number(row.dayCost || 0) : 0,
    monthKey: month,
    monthRequests: sameMonth ? Number(row.monthRequests || 0) : 0,
    monthTokens: sameMonth ? Number(row.monthTokens || 0) : 0,
    monthCost: sameMonth ? Number(row.monthCost || 0) : 0,
    lastUsedAt: row.lastUsedAt || null,
  };
}

export async function getApiKeys() {
  const db = await getAdapter();
  const rows = db.all(`SELECT * FROM apiKeys ORDER BY createdAt ASC`);
  return rows.map(rowToKey);
}

export async function getApiKeyById(id) {
  const db = await getAdapter();
  const row = db.get(`SELECT * FROM apiKeys WHERE id = ?`, [id]);
  return rowToKey(row);
}

export async function getApiKeyByKey(key) {
  if (!key) return null;
  const db = await getAdapter();
  const row = db.get(`SELECT * FROM apiKeys WHERE key = ?`, [key]);
  return rowToKey(row);
}

export async function createApiKey(name, machineId, access = null, limits = null) {
  if (!machineId) throw new Error("machineId is required");
  const db = await getAdapter();
  const { generateApiKeyWithMachine } = await import("@/shared/utils/apiKey");
  const result = generateApiKeyWithMachine(machineId);
  const cols = keyAccessToColumns(access || KEY_ACCESS_UNRESTRICTED);
  const limitsCol = keyLimitsToColumn(limits);
  const resolvedAccess = keyAccessFromColumns(cols.accessRestricted, cols.accessAllow);
  const resolvedLimits = keyLimitsFromColumn(limitsCol);
  const apiKey = {
    id: uuidv4(),
    name,
    key: result.key,
    machineId,
    isActive: true,
    createdAt: new Date().toISOString(),
    access: resolvedAccess,
    limits: resolvedLimits,
  };
  db.run(
    `INSERT INTO apiKeys(id, key, name, machineId, isActive, createdAt, accessRestricted, accessAllow, limits) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [apiKey.id, apiKey.key, apiKey.name, apiKey.machineId, 1, apiKey.createdAt, cols.accessRestricted, cols.accessAllow, limitsCol]
  );
  return apiKey;
}

export async function updateApiKey(id, data) {
  const db = await getAdapter();
  let result = null;
  db.transaction(() => {
    const row = db.get(`SELECT * FROM apiKeys WHERE id = ?`, [id]);
    if (!row) return;
    const existing = rowToKey(row);
    const merged = { ...existing, ...data };
    const cols = keyAccessToColumns(merged.access);
    const limitsCol = keyLimitsToColumn(merged.limits);
    db.run(
      `UPDATE apiKeys SET key = ?, name = ?, machineId = ?, isActive = ?, accessRestricted = ?, accessAllow = ?, limits = ? WHERE id = ?`,
      [merged.key, merged.name, merged.machineId, merged.isActive ? 1 : 0, cols.accessRestricted, cols.accessAllow, limitsCol, id]
    );
    result = rowToKey(db.get(`SELECT * FROM apiKeys WHERE id = ?`, [id]));
  });
  return result;
}

export async function deleteApiKey(id) {
  const db = await getAdapter();
  const res = db.run(`DELETE FROM apiKeys WHERE id = ?`, [id]);
  try {
    db.run(`DELETE FROM apiKeyUsageCounters WHERE keyId = ?`, [id]);
  } catch {}
  return (res?.changes ?? 0) > 0;
}

export async function validateApiKey(key) {
  const db = await getAdapter();
  const row = db.get(`SELECT isActive, limits FROM apiKeys WHERE key = ?`, [key]);
  if (!row) return false;
  if (!(row.isActive === 1 || row.isActive === true)) return false;
  const limits = keyLimitsFromColumn(row.limits);
  if (limits.expiresAt && new Date(limits.expiresAt).getTime() <= Date.now()) {
    return false;
  }
  return true;
}

export async function getApiKeyUsage(keyId) {
  if (!keyId) return normalizeUsageRow(null);
  const db = await getAdapter();
  const row = db.get(`SELECT * FROM apiKeyUsageCounters WHERE keyId = ?`, [keyId]);
  return normalizeUsageRow(row);
}

export async function getAllApiKeyUsage() {
  const db = await getAdapter();
  const rows = db.all(`SELECT * FROM apiKeyUsageCounters`);
  const map = {};
  for (const r of rows) {
    map[r.keyId] = normalizeUsageRow(r);
  }
  return map;
}

export async function recordApiKeyUsage(keyId, { requests = 1, tokens = 0, cost = 0 } = {}) {
  if (!keyId) return null;
  const db = await getAdapter();
  const now = new Date();
  const nowIso = now.toISOString();
  const today = getTodayKey(now);
  const month = getMonthKey(now);
  const reqInc = Math.max(0, Number(requests) || 0);
  const tokInc = Math.max(0, Math.floor(Number(tokens) || 0));
  const costInc = Math.max(0, Number(cost) || 0);

  db.transaction(() => {
    const existing = db.get(`SELECT * FROM apiKeyUsageCounters WHERE keyId = ?`, [keyId]);
    if (!existing) {
      db.run(
        `INSERT INTO apiKeyUsageCounters(keyId, totalRequests, totalTokens, totalCost, dayKey, dayRequests, dayTokens, dayCost, monthKey, monthRequests, monthTokens, monthCost, lastUsedAt, updatedAt)
         VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [keyId, reqInc, tokInc, costInc, today, reqInc, tokInc, costInc, month, reqInc, tokInc, costInc, nowIso, nowIso]
      );
      return;
    }
    const sameDay = existing.dayKey === today;
    const sameMonth = existing.monthKey === month;
    const totalRequests = Number(existing.totalRequests || 0) + reqInc;
    const totalTokens = Number(existing.totalTokens || 0) + tokInc;
    const totalCost = Number(existing.totalCost || 0) + costInc;
    const dayRequests = (sameDay ? Number(existing.dayRequests || 0) : 0) + reqInc;
    const dayTokens = (sameDay ? Number(existing.dayTokens || 0) : 0) + tokInc;
    const dayCost = (sameDay ? Number(existing.dayCost || 0) : 0) + costInc;
    const monthRequests = (sameMonth ? Number(existing.monthRequests || 0) : 0) + reqInc;
    const monthTokens = (sameMonth ? Number(existing.monthTokens || 0) : 0) + tokInc;
    const monthCost = (sameMonth ? Number(existing.monthCost || 0) : 0) + costInc;
    db.run(
      `UPDATE apiKeyUsageCounters
       SET totalRequests = ?, totalTokens = ?, totalCost = ?,
           dayKey = ?, dayRequests = ?, dayTokens = ?, dayCost = ?,
           monthKey = ?, monthRequests = ?, monthTokens = ?, monthCost = ?,
           lastUsedAt = ?, updatedAt = ?
       WHERE keyId = ?`,
      [
        totalRequests, totalTokens, totalCost,
        today, dayRequests, dayTokens, dayCost,
        month, monthRequests, monthTokens, monthCost,
        nowIso, nowIso, keyId,
      ]
    );
  });
  return getApiKeyUsage(keyId);
}

export async function resetApiKeyUsage(keyId) {
  if (!keyId) return false;
  const db = await getAdapter();
  db.run(`DELETE FROM apiKeyUsageCounters WHERE keyId = ?`, [keyId]);
  return true;
}
