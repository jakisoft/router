export const SCHEMA_VERSION = 4;

export const PRAGMA_SQL = `
PRAGMA journal_mode = WAL;
PRAGMA synchronous = NORMAL;
PRAGMA temp_store = MEMORY;
PRAGMA mmap_size = 30000000;
PRAGMA cache_size = -64000;
PRAGMA foreign_keys = ON;
PRAGMA busy_timeout = 5000;
`;

export const TABLES = {
  _meta: {
    columns: {
      key: "TEXT PRIMARY KEY",
      value: "TEXT NOT NULL",
    },
  },
  settings: {
    columns: {
      id: "INTEGER PRIMARY KEY CHECK (id = 1)",
      data: "TEXT NOT NULL",
    },
  },
  providerConnections: {
    columns: {
      id: "TEXT PRIMARY KEY",
      provider: "TEXT NOT NULL",
      authType: "TEXT NOT NULL",
      name: "TEXT",
      email: "TEXT",
      priority: "INTEGER",
      isActive: "INTEGER DEFAULT 1",
      data: "TEXT NOT NULL",
      createdAt: "TEXT NOT NULL",
      updatedAt: "TEXT NOT NULL",
    },
    indexes: [
      "CREATE INDEX IF NOT EXISTS idx_pc_provider ON providerConnections(provider)",
      "CREATE INDEX IF NOT EXISTS idx_pc_provider_active ON providerConnections(provider, isActive)",
      "CREATE INDEX IF NOT EXISTS idx_pc_priority ON providerConnections(provider, priority)",
    ],
  },
  providerNodes: {
    columns: {
      id: "TEXT PRIMARY KEY",
      type: "TEXT",
      name: "TEXT",
      data: "TEXT NOT NULL",
      createdAt: "TEXT NOT NULL",
      updatedAt: "TEXT NOT NULL",
    },
    indexes: ["CREATE INDEX IF NOT EXISTS idx_pn_type ON providerNodes(type)"],
  },
  proxyPools: {
    columns: {
      id: "TEXT PRIMARY KEY",
      isActive: "INTEGER DEFAULT 1",
      testStatus: "TEXT",
      data: "TEXT NOT NULL",
      createdAt: "TEXT NOT NULL",
      updatedAt: "TEXT NOT NULL",
    },
    indexes: [
      "CREATE INDEX IF NOT EXISTS idx_pp_active ON proxyPools(isActive)",
      "CREATE INDEX IF NOT EXISTS idx_pp_status ON proxyPools(testStatus)",
    ],
  },
  apiKeys: {
    columns: {
      id: "TEXT PRIMARY KEY",
      key: "TEXT UNIQUE NOT NULL",
      name: "TEXT",
      machineId: "TEXT",
      isActive: "INTEGER DEFAULT 1",
      createdAt: "TEXT NOT NULL",
      accessRestricted: "INTEGER DEFAULT 0",
      accessAllow: "TEXT",
      limits: "TEXT",
    },
    indexes: ["CREATE INDEX IF NOT EXISTS idx_ak_key ON apiKeys(key)"],
  },
  combos: {
    columns: {
      id: "TEXT PRIMARY KEY",
      name: "TEXT UNIQUE NOT NULL",
      kind: "TEXT",
      models: "TEXT NOT NULL",
      createdAt: "TEXT NOT NULL",
      updatedAt: "TEXT NOT NULL",
    },
    indexes: ["CREATE INDEX IF NOT EXISTS idx_combo_name ON combos(name)"],
  },
  kv: {
    columns: {
      scope: "TEXT NOT NULL",
      key: "TEXT NOT NULL",
      value: "TEXT NOT NULL",
    },
    primaryKey: "PRIMARY KEY (scope, key)",
    indexes: ["CREATE INDEX IF NOT EXISTS idx_kv_scope ON kv(scope)"],
  },
  usageHistory: {
    columns: {
      id: "INTEGER PRIMARY KEY AUTOINCREMENT",
      timestamp: "TEXT NOT NULL",
      provider: "TEXT",
      model: "TEXT",
      connectionId: "TEXT",
      apiKey: "TEXT",
      endpoint: "TEXT",
      promptTokens: "INTEGER DEFAULT 0",
      completionTokens: "INTEGER DEFAULT 0",
      cost: "REAL DEFAULT 0",
      status: "TEXT",
      tokens: "TEXT",
      meta: "TEXT",
    },
    indexes: [
      "CREATE INDEX IF NOT EXISTS idx_uh_ts ON usageHistory(timestamp DESC)",
      "CREATE INDEX IF NOT EXISTS idx_uh_provider ON usageHistory(provider)",
      "CREATE INDEX IF NOT EXISTS idx_uh_model ON usageHistory(model)",
      "CREATE INDEX IF NOT EXISTS idx_uh_conn ON usageHistory(connectionId)",
    ],
  },
  usageDaily: {
    columns: {
      dateKey: "TEXT PRIMARY KEY",
      data: "TEXT NOT NULL",
    },
  },
  requestDetails: {
    columns: {
      id: "TEXT PRIMARY KEY",
      timestamp: "TEXT NOT NULL",
      provider: "TEXT",
      model: "TEXT",
      connectionId: "TEXT",
      status: "TEXT",
      data: "TEXT NOT NULL",
    },
    indexes: [
      "CREATE INDEX IF NOT EXISTS idx_rd_ts ON requestDetails(timestamp DESC)",
      "CREATE INDEX IF NOT EXISTS idx_rd_provider ON requestDetails(provider)",
      "CREATE INDEX IF NOT EXISTS idx_rd_model ON requestDetails(model)",
      "CREATE INDEX IF NOT EXISTS idx_rd_conn ON requestDetails(connectionId)",
    ],
  },
  blockedIps: {
    columns: {
      id: "TEXT PRIMARY KEY",
      ip: "TEXT UNIQUE NOT NULL",
      scope: "TEXT DEFAULT 'api'",
      reason: "TEXT",
      expiresAt: "TEXT",
      blockedHits: "INTEGER DEFAULT 0",
      lastBlockedAt: "TEXT",
      createdAt: "TEXT NOT NULL",
      updatedAt: "TEXT NOT NULL",
    },
    indexes: [
      "CREATE INDEX IF NOT EXISTS idx_bi_ip ON blockedIps(ip)",
      "CREATE INDEX IF NOT EXISTS idx_bi_expires ON blockedIps(expiresAt)",
    ],
  },
  ipRequestLogs: {
    columns: {
      id: "INTEGER PRIMARY KEY AUTOINCREMENT",
      ip: "TEXT NOT NULL",
      method: "TEXT",
      path: "TEXT",
      status: "INTEGER DEFAULT 200",
      blocked: "INTEGER DEFAULT 0",
      apiKeyId: "TEXT",
      apiKeyName: "TEXT",
      model: "TEXT",
      userAgent: "TEXT",
      countryCode: "TEXT",
      trafficType: "TEXT DEFAULT 'api'",
      authState: "TEXT DEFAULT 'unknown'",
      referer: "TEXT",
      createdAt: "TEXT NOT NULL",
    },
    indexes: [
      "CREATE INDEX IF NOT EXISTS idx_irl_ip ON ipRequestLogs(ip)",
      "CREATE INDEX IF NOT EXISTS idx_irl_created ON ipRequestLogs(createdAt DESC)",
      "CREATE INDEX IF NOT EXISTS idx_irl_blocked ON ipRequestLogs(blocked)",
      "CREATE INDEX IF NOT EXISTS idx_irl_ip_created ON ipRequestLogs(ip, createdAt DESC)",
      "CREATE INDEX IF NOT EXISTS idx_irl_traffic_created ON ipRequestLogs(trafficType, createdAt DESC)",
    ],
  },
  ipGeoCache: {
    columns: {
      ip: "TEXT PRIMARY KEY",
      country: "TEXT",
      countryCode: "TEXT",
      flag: "TEXT",
      region: "TEXT",
      city: "TEXT",
      isp: "TEXT",
      org: "TEXT",
      asn: "TEXT",
      timezone: "TEXT",
      lat: "REAL",
      lon: "REAL",
      isLocal: "INTEGER DEFAULT 0",
      isProxy: "INTEGER DEFAULT 0",
      isHosting: "INTEGER DEFAULT 0",
      updatedAt: "TEXT NOT NULL",
    },
  },
  loginAttempts: {
    columns: {
      id: "INTEGER PRIMARY KEY AUTOINCREMENT",
      ip: "TEXT NOT NULL",
      status: "TEXT NOT NULL",
      reason: "TEXT",
      userAgent: "TEXT",
      countryCode: "TEXT",
      createdAt: "TEXT NOT NULL",
    },
    indexes: [
      "CREATE INDEX IF NOT EXISTS idx_la_ip ON loginAttempts(ip)",
      "CREATE INDEX IF NOT EXISTS idx_la_created ON loginAttempts(createdAt DESC)",
      "CREATE INDEX IF NOT EXISTS idx_la_status ON loginAttempts(status)",
    ],
  },
  securityThreats: {
    columns: {
      id: "INTEGER PRIMARY KEY AUTOINCREMENT",
      ip: "TEXT NOT NULL",
      category: "TEXT NOT NULL",
      severity: "TEXT DEFAULT 'medium'",
      method: "TEXT",
      path: "TEXT",
      detail: "TEXT",
      action: "TEXT DEFAULT 'logged'",
      apiKeyName: "TEXT",
      userAgent: "TEXT",
      countryCode: "TEXT",
      createdAt: "TEXT NOT NULL",
    },
    indexes: [
      "CREATE INDEX IF NOT EXISTS idx_st_ip ON securityThreats(ip)",
      "CREATE INDEX IF NOT EXISTS idx_st_created ON securityThreats(createdAt DESC)",
      "CREATE INDEX IF NOT EXISTS idx_st_cat ON securityThreats(category)",
    ],
  },
  apiKeyUsageCounters: {
    columns: {
      keyId: "TEXT PRIMARY KEY",
      totalRequests: "INTEGER DEFAULT 0",
      totalTokens: "INTEGER DEFAULT 0",
      totalCost: "REAL DEFAULT 0",
      dayKey: "TEXT",
      dayRequests: "INTEGER DEFAULT 0",
      dayTokens: "INTEGER DEFAULT 0",
      dayCost: "REAL DEFAULT 0",
      monthKey: "TEXT",
      monthRequests: "INTEGER DEFAULT 0",
      monthTokens: "INTEGER DEFAULT 0",
      monthCost: "REAL DEFAULT 0",
      lastUsedAt: "TEXT",
      updatedAt: "TEXT NOT NULL",
    },
  },
};

export function buildCreateTableSql(name, def) {
  const cols = Object.entries(def.columns).map(([k, v]) => `${k} ${v}`);
  if (def.primaryKey) cols.push(def.primaryKey);
  return `CREATE TABLE IF NOT EXISTS ${name} (${cols.join(", ")})`;
}
