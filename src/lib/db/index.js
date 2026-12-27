import { getAdapter } from "./driver.js";
import { stringifyJson, parseJson } from "./helpers/jsonCol.js";
import { keyAccessFromColumns, keyAccessToColumns, validateKeyAccessInput } from "@/shared/utils/keyAccess.js";
import { KEY_ACCESS_UNRESTRICTED } from "@/shared/constants/keyAccess.js";
import { keyLimitsFromColumn, keyLimitsToColumn } from "@/shared/utils/keyLimits.js";
import { encryptSensitiveFields, decryptSensitiveFields } from "@/lib/atRestCrypto.js";
import { invalidateModelsListCache } from "../../sse/services/modelsListCache.js";

export {
  getSettings, updateSettings, isCloudEnabled, getCloudUrl, exportSettings,
} from "./repos/settingsRepo.js";

export {
  getProviderConnections, getProviderConnectionById,
  createProviderConnection, updateProviderConnection,
  deleteProviderConnection, deleteProviderConnectionsByProvider,
  reorderProviderConnections, cleanupProviderConnections,
} from "./repos/connectionsRepo.js";

export {
  getProviderNodes, getProviderNodeById,
  createProviderNode, updateProviderNode, deleteProviderNode,
} from "./repos/nodesRepo.js";

export {
  getProxyPools, getProxyPoolById,
  createProxyPool, updateProxyPool, deleteProxyPool,
} from "./repos/proxyPoolsRepo.js";

export {
  getApiKeys, getApiKeyById, getApiKeyByKey, createApiKey, updateApiKey, deleteApiKey, validateApiKey,
  getApiKeyUsage, getAllApiKeyUsage, recordApiKeyUsage, resetApiKeyUsage,
} from "./repos/apiKeysRepo.js";

export {
  getCombos, getComboById, getComboByName,
  createCombo, updateCombo, deleteCombo,
} from "./repos/combosRepo.js";

export {
  getModelAliases, setModelAlias, deleteModelAlias,
  getCustomModels, addCustomModel, updateCustomModel, deleteCustomModel,
  getMitmAlias, setMitmAliasAll,
} from "./repos/aliasRepo.js";

export {
  getPricing, getPricingForModel, updatePricing, resetPricing, resetAllPricing,
} from "./repos/pricingRepo.js";

export {
  getDisabledModels, getDisabledByProvider, disableModels, enableModels,
} from "./repos/disabledModelsRepo.js";

export {
  statsEmitter, trackPendingRequest, getActiveRequests,
  saveRequestUsage, getUsageHistory, getUsageStats, getChartData,
  appendRequestLog, getRecentLogs,
} from "./repos/usageRepo.js";

export {
  saveRequestDetail, getRequestDetails, getRequestDetailById, getDistinctProviders,
} from "./repos/requestDetailsRepo.js";

export {
  getBlockedIps, getBlockedIpByValue, upsertBlockedIp, deleteBlockedIp,
  incrementBlockedIpHit, purgeExpiredBlockedIps, insertIpRequestLog,
  updateRecentIpLogModel, getIpGeoCache, getIpGeoCacheMany, upsertIpGeoCache,
  getIpRequestSummary, getIpSecurityStats, getIpDetailLogs, clearIpRequestLogs,
  insertLoginAttempt, countRecentFailedLogins, getLoginAttempts, clearLoginAttempts,
  insertSecurityThreat, countRecentThreatsByIp, getSecurityThreats, clearSecurityThreats,
  getSecurityConfig, updateSecurityConfig, DEFAULT_SECURITY_CONFIG,
} from "./repos/ipSecurityRepo.js";

export async function exportDb() {
  const db = await getAdapter();
  const { exportSettings } = await import("./repos/settingsRepo.js");

  const out = {
    backupVersion: 2,
    exportedAt: new Date().toISOString(),
    settings: await exportSettings(),
    providerConnections: db.all(`SELECT * FROM providerConnections`).map((r) => ({
      ...decryptSensitiveFields(parseJson(r.data, {})),
      id: r.id,
      provider: r.provider,
      authType: r.authType,
      name: r.name,
      email: r.email,
      priority: r.priority,
      isActive: r.isActive === 1,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
    })),
    providerNodes: db.all(`SELECT * FROM providerNodes`).map((r) => ({ ...parseJson(r.data, {}), id: r.id, type: r.type, name: r.name, createdAt: r.createdAt, updatedAt: r.updatedAt })),
    proxyPools: db.all(`SELECT * FROM proxyPools`).map((r) => ({ ...parseJson(r.data, {}), id: r.id, isActive: r.isActive === 1, testStatus: r.testStatus, createdAt: r.createdAt, updatedAt: r.updatedAt })),
    apiKeys: db.all(`SELECT * FROM apiKeys`).map((r) => ({ id: r.id, key: r.key, name: r.name, machineId: r.machineId, isActive: r.isActive === 1, createdAt: r.createdAt, access: keyAccessFromColumns(r.accessRestricted, r.accessAllow), limits: keyLimitsFromColumn(r.limits) })),
    blockedIps: db.all(`SELECT * FROM blockedIps`).map((r) => ({ id: r.id, ip: r.ip, scope: r.scope || "api", reason: r.reason || "", expiresAt: r.expiresAt || null, blockedHits: r.blockedHits || 0, lastBlockedAt: r.lastBlockedAt || null, createdAt: r.createdAt, updatedAt: r.updatedAt })),
    combos: db.all(`SELECT * FROM combos`).map((r) => ({ id: r.id, name: r.name, kind: r.kind, models: parseJson(r.models, []), createdAt: r.createdAt, updatedAt: r.updatedAt })),
    modelAliases: {},
    customModels: [],
    mitmAlias: {},
    pricing: {},
    promptInjections: {},
    promptPresets: {},
    disabledModels: {},
    usageHistory: db
      .all(`SELECT id, timestamp, provider, model, connectionId, apiKey, endpoint, promptTokens, completionTokens, cost, status, tokens, meta FROM usageHistory ORDER BY id ASC`)
      .map((r) => ({
        ...r,
        tokens: parseJson(r.tokens, null),
        meta: parseJson(r.meta, null),
      })),
    usageDaily: db
      .all(`SELECT dateKey, data FROM usageDaily ORDER BY dateKey ASC`)
      .map((r) => ({ dateKey: r.dateKey, data: parseJson(r.data, {}) })),
  };

  for (const r of db.all(`SELECT key, value FROM kv WHERE scope = 'modelAliases'`)) out.modelAliases[r.key] = parseJson(r.value);
  for (const r of db.all(`SELECT key, value FROM kv WHERE scope = 'customModels'`)) out.customModels.push(parseJson(r.value));
  for (const r of db.all(`SELECT key, value FROM kv WHERE scope = 'mitmAlias'`)) out.mitmAlias[r.key] = parseJson(r.value);
  for (const r of db.all(`SELECT key, value FROM kv WHERE scope = 'pricing'`)) out.pricing[r.key] = parseJson(r.value);
  for (const r of db.all(`SELECT key, value FROM kv WHERE scope = 'promptInjections'`)) out.promptInjections[r.key] = parseJson(r.value);
  for (const r of db.all(`SELECT key, value FROM kv WHERE scope = 'promptPresets'`)) out.promptPresets[r.key] = parseJson(r.value);
  for (const r of db.all(`SELECT key, value FROM kv WHERE scope = 'disabledModels'`)) out.disabledModels[r.key] = parseJson(r.value);

  return out;
}

export async function importDb(payload) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new Error("Invalid database payload");
  }
  const db = await getAdapter();

  db.transaction(() => {
    const kvScopes = ["modelAliases", "customModels", "mitmAlias", "pricing"];
    if (payload.promptInjections !== undefined) kvScopes.push("promptInjections");
    if (payload.promptPresets !== undefined) kvScopes.push("promptPresets");
    if (payload.disabledModels !== undefined) kvScopes.push("disabledModels");

    db.run(`DELETE FROM settings`);
    db.run(`DELETE FROM providerConnections`);
    db.run(`DELETE FROM providerNodes`);
    db.run(`DELETE FROM proxyPools`);
    db.run(`DELETE FROM apiKeys`);
    db.run(`DELETE FROM combos`);
    db.run(`DELETE FROM kv WHERE scope IN (${kvScopes.map(() => "?").join(", ")})`, kvScopes);

    if (payload.settings) {
      db.run(`INSERT INTO settings(id, data) VALUES(1, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data`, [stringifyJson(payload.settings)]);
    }

    for (const c of payload.providerConnections || []) {
      const { id, provider, authType, name, email, priority, isActive, createdAt, updatedAt, ...rest } = c;
      const normalizedRest = encryptSensitiveFields(decryptSensitiveFields(rest));
      db.run(
        `INSERT OR REPLACE INTO providerConnections(id, provider, authType, name, email, priority, isActive, data, createdAt, updatedAt) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [id, provider, authType || "oauth", name || null, email || null, priority ?? null, isActive === false ? 0 : 1, stringifyJson(normalizedRest), createdAt || new Date().toISOString(), updatedAt || new Date().toISOString()]
      );
    }
    for (const n of payload.providerNodes || []) {
      const { id, type, name, createdAt, updatedAt, ...rest } = n;
      db.run(
        `INSERT OR REPLACE INTO providerNodes(id, type, name, data, createdAt, updatedAt) VALUES(?, ?, ?, ?, ?, ?)`,
        [id, type || null, name || null, stringifyJson(rest), createdAt || new Date().toISOString(), updatedAt || new Date().toISOString()]
      );
    }
    for (const p of payload.proxyPools || []) {
      const { id, isActive, testStatus, createdAt, updatedAt, ...rest } = p;
      db.run(
        `INSERT OR REPLACE INTO proxyPools(id, isActive, testStatus, data, createdAt, updatedAt) VALUES(?, ?, ?, ?, ?, ?)`,
        [id, isActive === false ? 0 : 1, testStatus || "unknown", stringifyJson(rest), createdAt || new Date().toISOString(), updatedAt || new Date().toISOString()]
      );
    }
    for (const k of payload.apiKeys || []) {
      let access = KEY_ACCESS_UNRESTRICTED;
      if (k.access !== undefined) {
        const checked = validateKeyAccessInput(k.access);
        if (!checked.ok) throw new Error(`apiKeys ${k.id}: ${checked.error}`);
        access = checked.value;
      }
      const cols = keyAccessToColumns(access);
      const limitsCol = keyLimitsToColumn(k.limits);
      db.run(
        `INSERT OR REPLACE INTO apiKeys(id, key, name, machineId, isActive, createdAt, accessRestricted, accessAllow, limits) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [k.id, k.key, k.name || null, k.machineId || null, k.isActive === false ? 0 : 1, k.createdAt || new Date().toISOString(), cols.accessRestricted, cols.accessAllow, limitsCol]
      );
    }
    for (const c of payload.combos || []) {
      db.run(
        `INSERT OR REPLACE INTO combos(id, name, kind, models, createdAt, updatedAt) VALUES(?, ?, ?, ?, ?, ?)`,
        [c.id, c.name, c.kind || null, stringifyJson(c.models || []), c.createdAt || new Date().toISOString(), c.updatedAt || new Date().toISOString()]
      );
    }
    for (const [a, m] of Object.entries(payload.modelAliases || {})) {
      db.run(`INSERT OR REPLACE INTO kv(scope, key, value) VALUES('modelAliases', ?, ?)`, [a, stringifyJson(m)]);
    }
    for (const m of payload.customModels || []) {
      const k = `${m.providerAlias}|${m.id}|${m.type || "llm"}`;
      db.run(`INSERT OR REPLACE INTO kv(scope, key, value) VALUES('customModels', ?, ?)`, [k, stringifyJson(m)]);
    }
    for (const [tool, mappings] of Object.entries(payload.mitmAlias || {})) {
      db.run(`INSERT OR REPLACE INTO kv(scope, key, value) VALUES('mitmAlias', ?, ?)`, [tool, stringifyJson(mappings || {})]);
    }
    for (const [provider, models] of Object.entries(payload.pricing || {})) {
      db.run(`INSERT OR REPLACE INTO kv(scope, key, value) VALUES('pricing', ?, ?)`, [provider, stringifyJson(models || {})]);
    }
    for (const [k, v] of Object.entries(payload.promptInjections || {})) {
      db.run(`INSERT OR REPLACE INTO kv(scope, key, value) VALUES('promptInjections', ?, ?)`, [k, stringifyJson(v)]);
    }
    for (const [k, v] of Object.entries(payload.promptPresets || {})) {
      db.run(`INSERT OR REPLACE INTO kv(scope, key, value) VALUES('promptPresets', ?, ?)`, [k, stringifyJson(v)]);
    }
    for (const [k, v] of Object.entries(payload.disabledModels || {})) {
      db.run(`INSERT OR REPLACE INTO kv(scope, key, value) VALUES('disabledModels', ?, ?)`, [k, stringifyJson(v)]);
    }

    if (Array.isArray(payload.blockedIps)) {
      db.run(`DELETE FROM blockedIps`);
      for (const b of payload.blockedIps) {
        if (!b?.ip) continue;
        db.run(
          `INSERT OR REPLACE INTO blockedIps(id, ip, scope, reason, expiresAt, blockedHits, lastBlockedAt, createdAt, updatedAt) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            b.id || b.ip,
            b.ip,
            b.scope || "api",
            b.reason || "",
            b.expiresAt || null,
            b.blockedHits ?? 0,
            b.lastBlockedAt || null,
            b.createdAt || new Date().toISOString(),
            b.updatedAt || new Date().toISOString(),
          ]
        );
      }
    }

    if (Array.isArray(payload.usageHistory)) {
      db.run(`DELETE FROM usageHistory`);
      for (const u of payload.usageHistory) {
        db.run(
          `INSERT OR REPLACE INTO usageHistory(id, timestamp, provider, model, connectionId, apiKey, endpoint, promptTokens, completionTokens, cost, status, tokens, meta) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            u.id ?? null,
            u.timestamp || new Date().toISOString(),
            u.provider || null,
            u.model || null,
            u.connectionId || null,
            u.apiKey || null,
            u.endpoint || null,
            u.promptTokens ?? 0,
            u.completionTokens ?? 0,
            u.cost ?? 0,
            u.status || null,
            u.tokens ? stringifyJson(u.tokens) : null,
            u.meta ? stringifyJson(u.meta) : null,
          ]
        );
      }
    }

    if (Array.isArray(payload.usageDaily)) {
      db.run(`DELETE FROM usageDaily`);
      for (const d of payload.usageDaily) {
        if (!d?.dateKey) continue;
        db.run(
          `INSERT OR REPLACE INTO usageDaily(dateKey, data) VALUES(?, ?)`,
          [d.dateKey, stringifyJson(d.data || {})]
        );
      }
    }
  });

  try {
    invalidateModelsListCache();
  } catch {}

  return await exportDb();
}

export async function initDb() {
  await getAdapter();
}
