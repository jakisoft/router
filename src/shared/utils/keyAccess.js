import {
  KEY_ACCESS_MAX_ENTRIES,
  KEY_ACCESS_MAX_ENTRY_LENGTH,
  KEY_ACCESS_MODES,
  KEY_ACCESS_UNRESTRICTED,
} from "@/shared/constants/keyAccess.js";

export function normalizeAllowList(list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const out = [];
  for (const item of list) {
    if (typeof item !== "string") continue;
    const entry = item.trim();
    if (!entry) continue;
    const k = entry.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(entry);
  }
  return out;
}

export function normalizePrefixList(list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const out = [];
  for (const item of list) {
    if (typeof item !== "string") continue;
    const cleaned = item.trim().replace(/\/+$/, "");
    if (!cleaned) continue;
    const k = cleaned.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(cleaned);
  }
  return out;
}

export function buildNormalizedKeyAccess({
  prefixMode = "all",
  prefixes = [],
  modelMode = "all",
  models = [],
} = {}) {
  const normPrefixMode = prefixMode === "custom" ? "custom" : "all";
  const normModelMode = modelMode === "custom" ? "custom" : "all";
  const normPrefixes = normPrefixMode === "custom" ? normalizePrefixList(prefixes) : [];
  const normModels = normModelMode === "custom" ? normalizeAllowList(models) : [];
  const restricted = normPrefixMode === "custom" || normModelMode === "custom";
  const allow = normModelMode === "custom"
    ? normModels
    : normPrefixMode === "custom"
      ? normPrefixes.map((p) => `${p}/*`)
      : [];

  return {
    restricted,
    allow,
    prefixMode: normPrefixMode,
    prefixes: normPrefixes,
    modelMode: normModelMode,
    models: normModels,
  };
}

export function keyAccessFromColumns(restrictedCol, allowCol) {
  const restricted = restrictedCol === 1 || restrictedCol === true;
  if (!restricted) {
    return buildNormalizedKeyAccess({
      prefixMode: "all",
      prefixes: [],
      modelMode: "all",
      models: [],
    });
  }

  let parsed = null;
  if (typeof allowCol === "string" && allowCol) {
    try {
      parsed = JSON.parse(allowCol);
    } catch {
      parsed = null;
    }
  }

  if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
    return buildNormalizedKeyAccess({
      prefixMode: parsed.prefixMode,
      prefixes: parsed.prefixes,
      modelMode: parsed.modelMode,
      models: parsed.models,
    });
  }

  const legacyList = normalizeAllowList(Array.isArray(parsed) ? parsed : []);
  return buildNormalizedKeyAccess({
    prefixMode: "all",
    prefixes: [],
    modelMode: "custom",
    models: legacyList,
  });
}

export function keyAccessToColumns(access) {
  if (!access) {
    return {
      accessRestricted: 0,
      accessAllow: JSON.stringify([]),
    };
  }

  const hasStructured =
    access.prefixMode !== undefined ||
    access.modelMode !== undefined ||
    access.prefixes !== undefined ||
    access.models !== undefined;

  if (hasStructured) {
    const normalized = buildNormalizedKeyAccess(access);
    if (!normalized.restricted) {
      return {
        accessRestricted: 0,
        accessAllow: JSON.stringify([]),
      };
    }
    return {
      accessRestricted: 1,
      accessAllow: JSON.stringify({
        prefixMode: normalized.prefixMode,
        prefixes: normalized.prefixes,
        modelMode: normalized.modelMode,
        models: normalized.models,
      }),
    };
  }

  const value = access || KEY_ACCESS_UNRESTRICTED;
  if (!value.restricted) {
    return {
      accessRestricted: 0,
      accessAllow: JSON.stringify([]),
    };
  }
  const normalized = buildNormalizedKeyAccess({
    prefixMode: "all",
    prefixes: [],
    modelMode: "custom",
    models: value.allow || [],
  });
  return {
    accessRestricted: 1,
    accessAllow: JSON.stringify({
      prefixMode: normalized.prefixMode,
      prefixes: normalized.prefixes,
      modelMode: normalized.modelMode,
      models: normalized.models,
    }),
  };
}

function validateStringList(list, fieldName) {
  if (!Array.isArray(list) || list.some((e) => typeof e !== "string")) {
    return { ok: false, error: `${fieldName} must be an array of strings` };
  }
  if (list.length > KEY_ACCESS_MAX_ENTRIES) {
    return { ok: false, error: `${fieldName} has more than ${KEY_ACCESS_MAX_ENTRIES} entries` };
  }
  if (list.some((e) => e.trim().length > KEY_ACCESS_MAX_ENTRY_LENGTH)) {
    return { ok: false, error: `${fieldName} entries must be at most ${KEY_ACCESS_MAX_ENTRY_LENGTH} characters` };
  }
  return { ok: true };
}

export function validateKeyAccessInput(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { ok: false, error: "access must be an object" };
  }

  const allowedKeys = new Set(["restricted", "allow", "prefixMode", "prefixes", "modelMode", "models"]);
  const extra = Object.keys(input).filter((k) => !allowedKeys.has(k));
  if (extra.length) {
    return { ok: false, error: `access: unexpected field(s) ${extra.join(", ")}` };
  }

  const hasStructured =
    input.prefixMode !== undefined ||
    input.modelMode !== undefined ||
    input.prefixes !== undefined ||
    input.models !== undefined;

  if (hasStructured) {
    const prefixMode = input.prefixMode ?? "all";
    const modelMode = input.modelMode ?? "all";
    if (!KEY_ACCESS_MODES.includes(prefixMode)) {
      return { ok: false, error: "access.prefixMode must be 'all' or 'custom'" };
    }
    if (!KEY_ACCESS_MODES.includes(modelMode)) {
      return { ok: false, error: "access.modelMode must be 'all' or 'custom'" };
    }
    const prefixes = input.prefixes === undefined ? [] : input.prefixes;
    const models = input.models === undefined ? [] : input.models;
    const pCheck = validateStringList(prefixes, "access.prefixes");
    if (!pCheck.ok) return pCheck;
    const mCheck = validateStringList(models, "access.models");
    if (!mCheck.ok) return mCheck;

    return {
      ok: true,
      value: buildNormalizedKeyAccess({
        prefixMode,
        prefixes,
        modelMode,
        models,
      }),
    };
  }

  if (typeof input.restricted !== "boolean") {
    return { ok: false, error: "access.restricted must be a boolean" };
  }
  const allow = input.allow === undefined ? [] : input.allow;
  const aCheck = validateStringList(allow, "access.allow");
  if (!aCheck.ok) return aCheck;

  if (!input.restricted) {
    return {
      ok: true,
      value: buildNormalizedKeyAccess({
        prefixMode: "all",
        prefixes: [],
        modelMode: "all",
        models: [],
      }),
    };
  }

  return {
    ok: true,
    value: buildNormalizedKeyAccess({
      prefixMode: "all",
      prefixes: [],
      modelMode: "custom",
      models: allow,
    }),
  };
}
