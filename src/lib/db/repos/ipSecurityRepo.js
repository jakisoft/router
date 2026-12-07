import { v4 as uuidv4 } from "uuid";
import { getAdapter } from "../driver.js";

const MAX_IP_LOGS = 10000;
let insertCounter = 0;

function rowToBlockedIp(row) {
  if (!row) return null;
  return {
    id: row.id,
    ip: row.ip,
    scope: row.scope || "api",
    reason: row.reason || "",
    expiresAt: row.expiresAt || null,
    blockedHits: Number(row.blockedHits || 0),
    lastBlockedAt: row.lastBlockedAt || null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function rowToGeo(row) {
  if (!row) return null;
  return {
    ip: row.ip,
    country: row.country || "Unknown",
    countryCode: row.countryCode || "",
    flag: row.flag || "🌐",
    region: row.region || "",
    city: row.city || "",
    isp: row.isp || "",
    org: row.org || "",
    asn: row.asn || "",
    timezone: row.timezone || "",
    lat: row.lat ?? null,
    lon: row.lon ?? null,
    isLocal: row.isLocal === 1 || row.isLocal === true,
    isProxy: row.isProxy === 1 || row.isProxy === true,
    isHosting: row.isHosting === 1 || row.isHosting === true,
    updatedAt: row.updatedAt,
  };
}

export async function getBlockedIps({ includeExpired = false } = {}) {
  const db = await getAdapter();
  if (!includeExpired) {
    const now = new Date().toISOString();
    const rows = db.all(
      `SELECT * FROM blockedIps WHERE expiresAt IS NULL OR expiresAt > ? ORDER BY createdAt DESC`,
      [now]
    );
    return rows.map(rowToBlockedIp);
  }
  const rows = db.all(`SELECT * FROM blockedIps ORDER BY createdAt DESC`);
  return rows.map(rowToBlockedIp);
}

export async function getBlockedIpByValue(ip) {
  const db = await getAdapter();
  const row = db.get(`SELECT * FROM blockedIps WHERE ip = ?`, [ip]);
  return rowToBlockedIp(row);
}

export async function upsertBlockedIp({ ip, scope = "api", reason = "", expiresAt = null }) {
  const db = await getAdapter();
  const now = new Date().toISOString();
  const existing = db.get(`SELECT * FROM blockedIps WHERE ip = ?`, [ip]);
  if (existing) {
    db.run(
      `UPDATE blockedIps SET scope = ?, reason = ?, expiresAt = ?, updatedAt = ? WHERE ip = ?`,
      [scope || "api", reason || "", expiresAt || null, now, ip]
    );
    return rowToBlockedIp(db.get(`SELECT * FROM blockedIps WHERE ip = ?`, [ip]));
  }
  const id = uuidv4();
  db.run(
    `INSERT INTO blockedIps(id, ip, scope, reason, expiresAt, blockedHits, lastBlockedAt, createdAt, updatedAt) VALUES(?, ?, ?, ?, ?, 0, NULL, ?, ?)`,
    [id, ip, scope || "api", reason || "", expiresAt || null, now, now]
  );
  return rowToBlockedIp(db.get(`SELECT * FROM blockedIps WHERE id = ?`, [id]));
}

export async function deleteBlockedIp({ id = null, ip = null } = {}) {
  const db = await getAdapter();
  let res;
  if (id) {
    res = db.run(`DELETE FROM blockedIps WHERE id = ?`, [id]);
  } else if (ip) {
    res = db.run(`DELETE FROM blockedIps WHERE ip = ?`, [ip]);
  } else {
    return false;
  }
  return (res?.changes ?? 0) > 0;
}

export async function incrementBlockedIpHit(id) {
  if (!id) return;
  const db = await getAdapter();
  const now = new Date().toISOString();
  db.run(
    `UPDATE blockedIps SET blockedHits = COALESCE(blockedHits, 0) + 1, lastBlockedAt = ? WHERE id = ?`,
    [now, id]
  );
}

export async function purgeExpiredBlockedIps() {
  const db = await getAdapter();
  const now = new Date().toISOString();
  const res = db.run(`DELETE FROM blockedIps WHERE expiresAt IS NOT NULL AND expiresAt <= ?`, [now]);
  return res?.changes ?? 0;
}

export async function insertIpRequestLog({
  ip,
  method = "POST",
  path = "",
  status = 200,
  blocked = false,
  apiKeyId = null,
  apiKeyName = null,
  model = null,
  userAgent = "",
  countryCode = null,
}) {
  const db = await getAdapter();
  const now = new Date().toISOString();
  db.run(
    `INSERT INTO ipRequestLogs(ip, method, path, status, blocked, apiKeyId, apiKeyName, model, userAgent, countryCode, createdAt) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      ip,
      method || "GET",
      path || "",
      Number(status) || 200,
      blocked ? 1 : 0,
      apiKeyId || null,
      apiKeyName || null,
      model || null,
      userAgent ? String(userAgent).slice(0, 512) : "",
      countryCode || null,
      now,
    ]
  );
  insertCounter += 1;
  if (insertCounter % 200 === 0) {
    try {
      db.run(
        `DELETE FROM ipRequestLogs WHERE id NOT IN (SELECT id FROM ipRequestLogs ORDER BY id DESC LIMIT ?)`,
        [MAX_IP_LOGS]
      );
    } catch {}
  }
}

export async function updateRecentIpLogModel(ip, path, model) {
  if (!ip || !model) return;
  try {
    const db = await getAdapter();
    const cutoff = new Date(Date.now() - 15000).toISOString();
    const row = db.get(
      `SELECT id FROM ipRequestLogs WHERE ip = ? AND model IS NULL AND createdAt >= ? ORDER BY id DESC LIMIT 1`,
      [ip, cutoff]
    );
    if (row?.id) {
      db.run(`UPDATE ipRequestLogs SET model = ? WHERE id = ?`, [String(model).slice(0, 256), row.id]);
    }
  } catch {}
}

export async function getIpGeoCache(ip) {
  const db = await getAdapter();
  const row = db.get(`SELECT * FROM ipGeoCache WHERE ip = ?`, [ip]);
  return rowToGeo(row);
}

export async function getIpGeoCacheMany(ips) {
  if (!Array.isArray(ips) || ips.length === 0) return {};
  const db = await getAdapter();
  const placeholders = ips.map(() => "?").join(", ");
  const rows = db.all(`SELECT * FROM ipGeoCache WHERE ip IN (${placeholders})`, ips);
  const out = {};
  for (const r of rows) {
    out[r.ip] = rowToGeo(r);
  }
  return out;
}

export async function upsertIpGeoCache(geo) {
  if (!geo?.ip) return null;
  const db = await getAdapter();
  const now = new Date().toISOString();
  db.run(
    `INSERT INTO ipGeoCache(ip, country, countryCode, flag, region, city, isp, org, asn, timezone, lat, lon, isLocal, isProxy, isHosting, updatedAt)
     VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(ip) DO UPDATE SET
       country=excluded.country,
       countryCode=excluded.countryCode,
       flag=excluded.flag,
       region=excluded.region,
       city=excluded.city,
       isp=excluded.isp,
       org=excluded.org,
       asn=excluded.asn,
       timezone=excluded.timezone,
       lat=excluded.lat,
       lon=excluded.lon,
       isLocal=excluded.isLocal,
       isProxy=excluded.isProxy,
       isHosting=excluded.isHosting,
       updatedAt=excluded.updatedAt`,
    [
      geo.ip,
      geo.country || "Unknown",
      geo.countryCode || "",
      geo.flag || "🌐",
      geo.region || "",
      geo.city || "",
      geo.isp || "",
      geo.org || "",
      geo.asn || "",
      geo.timezone || "",
      geo.lat ?? null,
      geo.lon ?? null,
      geo.isLocal ? 1 : 0,
      geo.isProxy ? 1 : 0,
      geo.isHosting ? 1 : 0,
      now,
    ]
  );
  return getIpGeoCache(geo.ip);
}

export async function getIpRequestSummary({ limit = 200 } = {}) {
  const db = await getAdapter();
  const safeLimit = Math.min(500, Math.max(1, Number(limit) || 200));
  const aggRows = db.all(
    `SELECT
       ip,
       COUNT(*) AS totalRequests,
       SUM(CASE WHEN blocked = 1 THEN 1 ELSE 0 END) AS blockedRequests,
       SUM(CASE WHEN status >= 400 AND blocked = 0 THEN 1 ELSE 0 END) AS errorRequests,
       MIN(createdAt) AS firstSeen,
       MAX(createdAt) AS lastSeen,
       MAX(id) AS lastLogId
     FROM ipRequestLogs
     GROUP BY ip
     ORDER BY lastSeen DESC
     LIMIT ?`,
    [safeLimit]
  );

  if (aggRows.length === 0) return [];

  const lastIds = aggRows.map((r) => r.lastLogId).filter(Boolean);
  const lastLogMap = new Map();
  if (lastIds.length > 0) {
    const placeholders = lastIds.map(() => "?").join(", ");
    const lastRows = db.all(`SELECT * FROM ipRequestLogs WHERE id IN (${placeholders})`, lastIds);
    for (const r of lastRows) lastLogMap.set(r.id, r);
  }

  return aggRows.map((r) => {
    const last = lastLogMap.get(r.lastLogId) || {};
    return {
      ip: r.ip,
      totalRequests: Number(r.totalRequests || 0),
      blockedRequests: Number(r.blockedRequests || 0),
      errorRequests: Number(r.errorRequests || 0),
      firstSeen: r.firstSeen,
      lastSeen: r.lastSeen,
      lastMethod: last.method || "",
      lastPath: last.path || "",
      lastStatus: Number(last.status || 200),
      lastBlocked: last.blocked === 1 || last.blocked === true,
      lastApiKeyId: last.apiKeyId || null,
      lastApiKeyName: last.apiKeyName || null,
      lastModel: last.model || null,
      lastUserAgent: last.userAgent || "",
      countryCode: last.countryCode || null,
    };
  });
}

export async function getIpSecurityStats() {
  const db = await getAdapter();
  const now = new Date().toISOString();
  const logStats = db.get(
    `SELECT
       COUNT(*) AS totalRequests,
       COUNT(DISTINCT ip) AS uniqueIps,
       SUM(CASE WHEN blocked = 1 THEN 1 ELSE 0 END) AS blockedRequests
     FROM ipRequestLogs`
  ) || {};
  const blockStats = db.get(
    `SELECT
       COUNT(*) AS activeBlockedIps,
       COALESCE(SUM(blockedHits), 0) AS totalBlockedHits
     FROM blockedIps
     WHERE expiresAt IS NULL OR expiresAt > ?`,
    [now]
  ) || {};

  return {
    uniqueIps: Number(logStats.uniqueIps || 0),
    totalRequests: Number(logStats.totalRequests || 0),
    blockedRequests: Number(logStats.blockedRequests || 0),
    activeBlockedIps: Number(blockStats.activeBlockedIps || 0),
    totalBlockedHits: Number(blockStats.totalBlockedHits || 0),
  };
}

export async function getIpDetailLogs(ip, { limit = 100 } = {}) {
  const db = await getAdapter();
  const safeLimit = Math.min(300, Math.max(1, Number(limit) || 100));
  const stats = db.get(
    `SELECT
       COUNT(*) AS totalRequests,
       SUM(CASE WHEN blocked = 1 THEN 1 ELSE 0 END) AS blockedRequests,
       SUM(CASE WHEN status >= 400 AND blocked = 0 THEN 1 ELSE 0 END) AS errorRequests,
       MIN(createdAt) AS firstSeen,
       MAX(createdAt) AS lastSeen
     FROM ipRequestLogs
     WHERE ip = ?`,
    [ip]
  ) || {};

  const endpoints = db.all(
    `SELECT path, COUNT(*) AS count
     FROM ipRequestLogs
     WHERE ip = ? AND path IS NOT NULL AND path != ''
     GROUP BY path
     ORDER BY count DESC
     LIMIT 10`,
    [ip]
  );

  const apiKeys = db.all(
    `SELECT apiKeyName, apiKeyId, COUNT(*) AS count
     FROM ipRequestLogs
     WHERE ip = ? AND apiKeyName IS NOT NULL AND apiKeyName != ''
     GROUP BY apiKeyId, apiKeyName
     ORDER BY count DESC
     LIMIT 10`,
    [ip]
  );

  const models = db.all(
    `SELECT model, COUNT(*) AS count
     FROM ipRequestLogs
     WHERE ip = ? AND model IS NOT NULL AND model != ''
     GROUP BY model
     ORDER BY count DESC
     LIMIT 10`,
    [ip]
  );

  const logs = db.all(
    `SELECT id, ip, method, path, status, blocked, apiKeyId, apiKeyName, model, userAgent, countryCode, createdAt
     FROM ipRequestLogs
     WHERE ip = ?
     ORDER BY id DESC
     LIMIT ?`,
    [ip, safeLimit]
  ).map((r) => ({
    ...r,
    blocked: r.blocked === 1 || r.blocked === true,
    status: Number(r.status || 200),
  }));

  return {
    stats: {
      totalRequests: Number(stats.totalRequests || 0),
      blockedRequests: Number(stats.blockedRequests || 0),
      errorRequests: Number(stats.errorRequests || 0),
      firstSeen: stats.firstSeen || null,
      lastSeen: stats.lastSeen || null,
    },
    endpoints: endpoints.map((e) => ({ path: e.path, count: Number(e.count || 0) })),
    apiKeys: apiKeys.map((k) => ({ id: k.apiKeyId, name: k.apiKeyName, count: Number(k.count || 0) })),
    models: models.map((m) => ({ model: m.model, count: Number(m.count || 0) })),
    logs,
  };
}

export async function clearIpRequestLogs(ip = null) {
  const db = await getAdapter();
  if (ip) {
    const res = db.run(`DELETE FROM ipRequestLogs WHERE ip = ?`, [ip]);
    return res?.changes ?? 0;
  }
  const res = db.run(`DELETE FROM ipRequestLogs`);
  return res?.changes ?? 0;
}
