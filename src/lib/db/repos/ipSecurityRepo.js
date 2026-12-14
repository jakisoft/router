import { v4 as uuidv4 } from "uuid";
import { getAdapter } from "../driver.js";
import { makeKv } from "../helpers/kvStore.js";

const securityConfigKv = makeKv("securityConfig");
const MAX_IP_LOGS = 10000;
const MAX_LOGIN_LOGS = 5000;
const MAX_THREAT_LOGS = 5000;
let insertCounter = 0;
let loginCounter = 0;
let threatCounter = 0;

export const DEFAULT_SECURITY_CONFIG = Object.freeze({
  autoBanLoginEnabled: true,
  autoBanLoginThreshold: 8,
  autoBanLoginWindowMin: 60,
  autoBanLoginDurationMin: 1440,
  antiScanEnabled: true,
  antiScanAutoBanThreshold: 3,
  antiScanBanDurationMin: 1440,
  antiKeyBruteEnabled: true,
  antiKeyBruteThreshold: 15,
  antiKeyBruteWindowMin: 10,
  antiKeyBruteBanDurationMin: 120,
  ipRateLimitEnabled: false,
  ipRateLimitRpm: 120,
  blockProxyVpn: false,
  blockedCountries: [],
  sanitizeUpstreamErrors: true,
  securityHeadersEnabled: true,
  telegramAlertsEnabled: true,
  promptGuardMode: "log",
  promptGuardAutoBanThreshold: 5,
  promptAutoHarden: false,
  promptOutputLeakGuard: true,
  promptStripClientSystem: false,
});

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
  trafficType = "api",
  authState = "unknown",
  referer = null,
}) {
  const db = await getAdapter();
  const now = new Date().toISOString();
  db.run(
    `INSERT INTO ipRequestLogs(ip, method, path, status, blocked, apiKeyId, apiKeyName, model, userAgent, countryCode, trafficType, authState, referer, createdAt) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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
      trafficType === "web" ? "web" : "api",
      authState ? String(authState).slice(0, 48) : "unknown",
      referer ? String(referer).slice(0, 512) : null,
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

export async function getIpRequestSummary({ limit = 200, trafficType = null } = {}) {
  const db = await getAdapter();
  const safeLimit = Math.min(500, Math.max(1, Number(limit) || 200));
  const whereClause =
    trafficType === "web"
      ? `WHERE COALESCE(trafficType, 'api') = 'web'`
      : trafficType === "api"
      ? `WHERE COALESCE(trafficType, 'api') = 'api'`
      : "";

  const aggRows = db.all(
    `SELECT
       ip,
       COUNT(*) AS totalRequests,
       COUNT(DISTINCT path) AS uniquePaths,
       SUM(CASE WHEN blocked = 1 THEN 1 ELSE 0 END) AS blockedRequests,
       SUM(CASE WHEN status >= 400 AND blocked = 0 THEN 1 ELSE 0 END) AS errorRequests,
       MIN(createdAt) AS firstSeen,
       MAX(createdAt) AS lastSeen,
       MAX(id) AS lastLogId
     FROM ipRequestLogs
     ${whereClause}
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
      uniquePaths: Number(r.uniquePaths || 0),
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
      lastAuthState: last.authState || "unknown",
      lastReferer: last.referer || null,
      trafficType: last.trafficType || trafficType || "api",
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
       SUM(CASE WHEN blocked = 1 THEN 1 ELSE 0 END) AS blockedRequests,
       SUM(CASE WHEN COALESCE(trafficType, 'api') = 'api' THEN 1 ELSE 0 END) AS totalApiRequests,
       COUNT(DISTINCT CASE WHEN COALESCE(trafficType, 'api') = 'api' THEN ip END) AS uniqueApiIps,
       SUM(CASE WHEN COALESCE(trafficType, 'api') = 'web' THEN 1 ELSE 0 END) AS totalWebRequests,
       COUNT(DISTINCT CASE WHEN COALESCE(trafficType, 'api') = 'web' THEN ip END) AS uniqueWebIps,
       SUM(CASE WHEN COALESCE(trafficType, 'api') = 'web' AND blocked = 1 THEN 1 ELSE 0 END) AS webBlockedRequests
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
  const loginStats = db.get(
    `SELECT
       COUNT(*) AS totalLoginAttempts,
       SUM(CASE WHEN status IN ('failed', 'locked', 'blocked', '2fa_denied') THEN 1 ELSE 0 END) AS failedLoginAttempts
     FROM loginAttempts`
  ) || {};
  const threatStats = db.get(
    `SELECT COUNT(*) AS totalThreats FROM securityThreats`
  ) || {};

  return {
    uniqueIps: Number(logStats.uniqueIps || 0),
    totalRequests: Number(logStats.totalRequests || 0),
    blockedRequests: Number(logStats.blockedRequests || 0),
    uniqueApiIps: Number(logStats.uniqueApiIps || 0),
    totalApiRequests: Number(logStats.totalApiRequests || 0),
    uniqueWebIps: Number(logStats.uniqueWebIps || 0),
    totalWebRequests: Number(logStats.totalWebRequests || 0),
    webBlockedRequests: Number(logStats.webBlockedRequests || 0),
    activeBlockedIps: Number(blockStats.activeBlockedIps || 0),
    totalBlockedHits: Number(blockStats.totalBlockedHits || 0),
    totalLoginAttempts: Number(loginStats.totalLoginAttempts || 0),
    failedLoginAttempts: Number(loginStats.failedLoginAttempts || 0),
    totalThreats: Number(threatStats.totalThreats || 0),
  };
}

export async function getIpDetailLogs(ip, { limit = 100 } = {}) {
  const db = await getAdapter();
  const safeLimit = Math.min(300, Math.max(1, Number(limit) || 100));
  const stats = db.get(
    `SELECT
       COUNT(*) AS totalRequests,
       SUM(CASE WHEN COALESCE(trafficType, 'api') = 'api' THEN 1 ELSE 0 END) AS apiRequests,
       SUM(CASE WHEN COALESCE(trafficType, 'api') = 'web' THEN 1 ELSE 0 END) AS webRequests,
       SUM(CASE WHEN blocked = 1 THEN 1 ELSE 0 END) AS blockedRequests,
       SUM(CASE WHEN status >= 400 AND blocked = 0 THEN 1 ELSE 0 END) AS errorRequests,
       MIN(createdAt) AS firstSeen,
       MAX(createdAt) AS lastSeen
     FROM ipRequestLogs
     WHERE ip = ?`,
    [ip]
  ) || {};

  const endpoints = db.all(
    `SELECT path, COALESCE(trafficType, 'api') AS trafficType, COUNT(*) AS count
     FROM ipRequestLogs
     WHERE ip = ? AND path IS NOT NULL AND path != ''
     GROUP BY path, COALESCE(trafficType, 'api')
     ORDER BY count DESC
     LIMIT 15`,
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
    `SELECT id, ip, method, path, status, blocked, apiKeyId, apiKeyName, model, userAgent, countryCode, COALESCE(trafficType, 'api') AS trafficType, authState, referer, createdAt
     FROM ipRequestLogs
     WHERE ip = ?
     ORDER BY id DESC
     LIMIT ?`,
    [ip, safeLimit]
  ).map((r) => ({
    ...r,
    blocked: r.blocked === 1 || r.blocked === true,
    status: Number(r.status || 200),
    trafficType: r.trafficType || "api",
    authState: r.authState || "unknown",
  }));

  return {
    stats: {
      totalRequests: Number(stats.totalRequests || 0),
      apiRequests: Number(stats.apiRequests || 0),
      webRequests: Number(stats.webRequests || 0),
      blockedRequests: Number(stats.blockedRequests || 0),
      errorRequests: Number(stats.errorRequests || 0),
      firstSeen: stats.firstSeen || null,
      lastSeen: stats.lastSeen || null,
    },
    endpoints: endpoints.map((e) => ({ path: e.path, trafficType: e.trafficType || "api", count: Number(e.count || 0) })),
    apiKeys: apiKeys.map((k) => ({ id: k.apiKeyId, name: k.apiKeyName, count: Number(k.count || 0) })),
    models: models.map((m) => ({ model: m.model, count: Number(m.count || 0) })),
    logs,
  };
}

export async function clearIpRequestLogs(ip = null, trafficType = null) {
  const db = await getAdapter();
  const clauses = [];
  const params = [];
  if (ip) {
    clauses.push(`ip = ?`);
    params.push(ip);
  }
  if (trafficType === "web" || trafficType === "api") {
    clauses.push(`COALESCE(trafficType, 'api') = ?`);
    params.push(trafficType);
  }
  const where = clauses.length ? ` WHERE ${clauses.join(" AND ")}` : "";
  const res = db.run(`DELETE FROM ipRequestLogs${where}`, params);
  return res?.changes ?? 0;
}

export async function insertLoginAttempt({
  ip,
  status = "failed",
  reason = "",
  userAgent = "",
  countryCode = null,
}) {
  const db = await getAdapter();
  const now = new Date().toISOString();
  db.run(
    `INSERT INTO loginAttempts(ip, status, reason, userAgent, countryCode, createdAt) VALUES(?, ?, ?, ?, ?, ?)`,
    [
      ip || "127.0.0.1",
      status || "failed",
      reason ? String(reason).slice(0, 250) : "",
      userAgent ? String(userAgent).slice(0, 512) : "",
      countryCode || null,
      now,
    ]
  );
  loginCounter += 1;
  if (loginCounter % 100 === 0) {
    try {
      db.run(
        `DELETE FROM loginAttempts WHERE id NOT IN (SELECT id FROM loginAttempts ORDER BY id DESC LIMIT ?)`,
        [MAX_LOGIN_LOGS]
      );
    } catch {}
  }
}

export async function countRecentFailedLogins(ip, windowMinutes = 60) {
  if (!ip) return 0;
  const db = await getAdapter();
  const cutoff = new Date(Date.now() - Math.max(1, Number(windowMinutes) || 60) * 60 * 1000).toISOString();
  const row = db.get(
    `SELECT COUNT(*) AS c FROM loginAttempts WHERE ip = ? AND status IN ('failed', 'locked') AND createdAt >= ?`,
    [ip, cutoff]
  );
  return Number(row?.c || 0);
}

export async function getLoginAttempts({ limit = 200, ip = null } = {}) {
  const db = await getAdapter();
  const safeLimit = Math.min(500, Math.max(1, Number(limit) || 200));
  if (ip) {
    return db.all(
      `SELECT * FROM loginAttempts WHERE ip = ? ORDER BY id DESC LIMIT ?`,
      [ip, safeLimit]
    );
  }
  return db.all(`SELECT * FROM loginAttempts ORDER BY id DESC LIMIT ?`, [safeLimit]);
}

export async function clearLoginAttempts(ip = null) {
  const db = await getAdapter();
  if (ip) {
    const res = db.run(`DELETE FROM loginAttempts WHERE ip = ?`, [ip]);
    return res?.changes ?? 0;
  }
  const res = db.run(`DELETE FROM loginAttempts`);
  return res?.changes ?? 0;
}

export async function insertSecurityThreat({
  ip,
  category = "scanner",
  severity = "medium",
  method = "GET",
  path = "",
  detail = "",
  action = "blocked",
  apiKeyName = null,
  userAgent = "",
  countryCode = null,
}) {
  const db = await getAdapter();
  const now = new Date().toISOString();
  db.run(
    `INSERT INTO securityThreats(ip, category, severity, method, path, detail, action, apiKeyName, userAgent, countryCode, createdAt) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      ip || "127.0.0.1",
      category || "scanner",
      severity || "medium",
      method || "GET",
      path ? String(path).slice(0, 300) : "",
      detail ? String(detail).slice(0, 500) : "",
      action || "blocked",
      apiKeyName || null,
      userAgent ? String(userAgent).slice(0, 512) : "",
      countryCode || null,
      now,
    ]
  );
  threatCounter += 1;
  if (threatCounter % 100 === 0) {
    try {
      db.run(
        `DELETE FROM securityThreats WHERE id NOT IN (SELECT id FROM securityThreats ORDER BY id DESC LIMIT ?)`,
        [MAX_THREAT_LOGS]
      );
    } catch {}
  }
}

export async function countRecentThreatsByIp(ip, category, windowMinutes = 60) {
  if (!ip) return 0;
  const db = await getAdapter();
  const cutoff = new Date(Date.now() - Math.max(1, Number(windowMinutes) || 60) * 60 * 1000).toISOString();
  const row = category
    ? db.get(
        `SELECT COUNT(*) AS c FROM securityThreats WHERE ip = ? AND category = ? AND createdAt >= ?`,
        [ip, category, cutoff]
      )
    : db.get(
        `SELECT COUNT(*) AS c FROM securityThreats WHERE ip = ? AND createdAt >= ?`,
        [ip, cutoff]
      );
  return Number(row?.c || 0);
}

export async function getSecurityThreats({ limit = 200, ip = null } = {}) {
  const db = await getAdapter();
  const safeLimit = Math.min(500, Math.max(1, Number(limit) || 200));
  if (ip) {
    return db.all(
      `SELECT * FROM securityThreats WHERE ip = ? ORDER BY id DESC LIMIT ?`,
      [ip, safeLimit]
    );
  }
  return db.all(`SELECT * FROM securityThreats ORDER BY id DESC LIMIT ?`, [safeLimit]);
}

export async function clearSecurityThreats(ip = null) {
  const db = await getAdapter();
  if (ip) {
    const res = db.run(`DELETE FROM securityThreats WHERE ip = ?`, [ip]);
    return res?.changes ?? 0;
  }
  const res = db.run(`DELETE FROM securityThreats`);
  return res?.changes ?? 0;
}

export async function getSecurityConfig() {
  const saved = await securityConfigKv.get("config", null);
  return {
    ...DEFAULT_SECURITY_CONFIG,
    ...(saved && typeof saved === "object" ? saved : {}),
  };
}

export async function updateSecurityConfig(patch = {}) {
  const current = await getSecurityConfig();
  const next = { ...current };
  const boolFields = [
    "autoBanLoginEnabled",
    "antiScanEnabled",
    "antiKeyBruteEnabled",
    "ipRateLimitEnabled",
    "blockProxyVpn",
    "sanitizeUpstreamErrors",
    "securityHeadersEnabled",
    "telegramAlertsEnabled",
    "promptAutoHarden",
    "promptOutputLeakGuard",
    "promptStripClientSystem",
  ];
  for (const f of boolFields) {
    if (typeof patch[f] === "boolean") next[f] = patch[f];
  }
  const intFields = [
    ["autoBanLoginThreshold", 2, 100],
    ["autoBanLoginWindowMin", 1, 1440],
    ["autoBanLoginDurationMin", 0, 525600],
    ["antiScanAutoBanThreshold", 1, 50],
    ["antiScanBanDurationMin", 0, 525600],
    ["antiKeyBruteThreshold", 3, 200],
    ["antiKeyBruteWindowMin", 1, 1440],
    ["antiKeyBruteBanDurationMin", 0, 525600],
    ["ipRateLimitRpm", 5, 10000],
    ["promptGuardAutoBanThreshold", 1, 100],
  ];
  for (const [f, min, max] of intFields) {
    if (patch[f] !== undefined && Number.isFinite(Number(patch[f]))) {
      next[f] = Math.min(max, Math.max(min, Math.floor(Number(patch[f]))));
    }
  }
  if (["off", "log", "block"].includes(patch.promptGuardMode)) {
    next.promptGuardMode = patch.promptGuardMode;
  }
  if (Array.isArray(patch.blockedCountries)) {
    const seen = new Set();
    const clean = [];
    for (const c of patch.blockedCountries) {
      const code = String(c || "").trim().toUpperCase();
      if (/^[A-Z]{2}$/.test(code) && !seen.has(code)) {
        seen.add(code);
        clean.push(code);
      }
    }
    next.blockedCountries = clean;
  }
  await securityConfigKv.set("config", next);
  return next;
}
