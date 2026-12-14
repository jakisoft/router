export const EMPTY_KEY_LIMITS = Object.freeze({
  rpm: null,
  rph: null,
  rpd: null,
  maxConcurrent: null,
  maxRequestsDay: null,
  maxRequestsMonth: null,
  maxRequestsTotal: null,
  maxTokensDay: null,
  maxTokensMonth: null,
  maxTokensTotal: null,
  maxCostDay: null,
  maxCostMonth: null,
  maxCostTotal: null,
  expiresAt: null,
  allowedIps: Object.freeze([]),
  note: "",
});

function parsePosInt(val) {
  if (val === null || val === undefined || val === "") return null;
  const n = Number(val);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.floor(n);
}

function parsePosFloat(val) {
  if (val === null || val === undefined || val === "") return null;
  const n = Number(val);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.round(n * 10000) / 10000;
}

function normalizeAllowedIps(list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const out = [];
  for (const item of list) {
    if (typeof item !== "string") continue;
    const trimmed = item.trim().toLowerCase();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
  }
  return out.slice(0, 100);
}

function normalizeNote(val) {
  if (typeof val !== "string") return "";
  return val.trim().slice(0, 240);
}

export function normalizeKeyLimits(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ...EMPTY_KEY_LIMITS, allowedIps: [], note: "" };
  }
  let expiresAt = null;
  if (typeof raw.expiresAt === "string" && raw.expiresAt.trim()) {
    const d = new Date(raw.expiresAt);
    if (!Number.isNaN(d.getTime())) expiresAt = d.toISOString();
  }
  return {
    rpm: parsePosInt(raw.rpm),
    rph: parsePosInt(raw.rph),
    rpd: parsePosInt(raw.rpd),
    maxConcurrent: parsePosInt(raw.maxConcurrent),
    maxRequestsDay: parsePosInt(raw.maxRequestsDay),
    maxRequestsMonth: parsePosInt(raw.maxRequestsMonth),
    maxRequestsTotal: parsePosInt(raw.maxRequestsTotal),
    maxTokensDay: parsePosInt(raw.maxTokensDay),
    maxTokensMonth: parsePosInt(raw.maxTokensMonth),
    maxTokensTotal: parsePosInt(raw.maxTokensTotal),
    maxCostDay: parsePosFloat(raw.maxCostDay),
    maxCostMonth: parsePosFloat(raw.maxCostMonth),
    maxCostTotal: parsePosFloat(raw.maxCostTotal),
    expiresAt,
    allowedIps: normalizeAllowedIps(raw.allowedIps),
    note: normalizeNote(raw.note),
  };
}

export function hasAnyKeyLimit(limits) {
  if (!limits || typeof limits !== "object") return false;
  if (limits.expiresAt) return true;
  if (Array.isArray(limits.allowedIps) && limits.allowedIps.length > 0) return true;
  const numericFields = [
    "rpm", "rph", "rpd", "maxConcurrent",
    "maxRequestsDay", "maxRequestsMonth", "maxRequestsTotal",
    "maxTokensDay", "maxTokensMonth", "maxTokensTotal",
    "maxCostDay", "maxCostMonth", "maxCostTotal",
  ];
  return numericFields.some((f) => typeof limits[f] === "number" && limits[f] > 0);
}

export function keyLimitsFromColumn(col) {
  if (!col || typeof col !== "string") return { ...EMPTY_KEY_LIMITS, allowedIps: [], note: "" };
  try {
    return normalizeKeyLimits(JSON.parse(col));
  } catch {
    return { ...EMPTY_KEY_LIMITS, allowedIps: [], note: "" };
  }
}

export function keyLimitsToColumn(limits) {
  const norm = normalizeKeyLimits(limits);
  if (!hasAnyKeyLimit(norm) && !norm.note) return null;
  return JSON.stringify(norm);
}

export function validateKeyLimitsInput(input) {
  if (input === null || input === undefined) {
    return { ok: true, value: { ...EMPTY_KEY_LIMITS, allowedIps: [], note: "" } };
  }
  if (typeof input !== "object" || Array.isArray(input)) {
    return { ok: false, error: "limits must be an object" };
  }
  if (input.expiresAt !== null && input.expiresAt !== undefined && input.expiresAt !== "") {
    const d = new Date(input.expiresAt);
    if (Number.isNaN(d.getTime())) {
      return { ok: false, error: "limits.expiresAt must be a valid date" };
    }
  }
  if (input.allowedIps !== undefined && !Array.isArray(input.allowedIps)) {
    return { ok: false, error: "limits.allowedIps must be an array" };
  }
  return { ok: true, value: normalizeKeyLimits(input) };
}
