import { getApiKeyByKey } from "@/lib/db/repos/apiKeysRepo.js";
import { getCombos } from "@/lib/db/repos/combosRepo.js";
import { getProviderNodes } from "@/lib/db/repos/nodesRepo.js";
import { getModelInfo, getComboModels } from "./model.js";
import { resolveProviderId, getProviderAlias } from "@/shared/constants/providers.js";
import {
  KEY_ACCESS_COMBO_OWNER,
  KEY_ACCESS_PROVIDER_AS_MODEL_KINDS,
  keyAccessDeniedMessage,
} from "@/shared/constants/keyAccess.js";
import { errorResponse } from "open-sse/utils/error.js";
import { HTTP_STATUS } from "open-sse/config/runtimeConfig.js";
import * as log from "../utils/logger.js";

const lower = (s) => String(s || "").toLowerCase();
const canonicalModel = (provider, model) => lower(`${provider}/${model}`);

export function extractClientApiKey(request) {
  const headers = request?.headers;
  if (!headers?.get) return null;
  const auth = headers.get("Authorization");
  if (auth?.startsWith("Bearer ")) return auth.slice(7);
  const xApiKey = headers.get("x-api-key");
  if (xApiKey) return xApiKey;
  const googKey = headers.get("x-goog-api-key");
  if (googKey) return googKey;
  try {
    return new URL(request.url).searchParams.get("key") || null;
  } catch {
    return null;
  }
}

export async function getKeyAccessContext(request) {
  const apiKey = extractClientApiKey(request);
  if (!apiKey) return null;
  const record = await getApiKeyByKey(apiKey);
  if (!record?.access?.restricted) return null;
  return {
    keyId: record.id,
    keyName: record.name || record.id,
    prefixMode: record.access.prefixMode || "all",
    prefixes: record.access.prefixes || [],
    modelMode: record.access.modelMode || "all",
    models: record.access.models || [],
    allow: record.access.allow || [],
    _sets: null,
  };
}

async function getAllowSets(ctx) {
  if (ctx._sets) return ctx._sets;
  const [combosList, nodesList] = await Promise.all([
    getCombos().catch(() => []),
    getProviderNodes().catch(() => []),
  ]);
  const comboNames = new Set((combosList || []).map((c) => lower(c.name)));
  const nodePrefixById = new Map();
  const nodeIdsByPrefix = new Map();
  for (const node of nodesList || []) {
    if (!node?.id || !node?.prefix) continue;
    const p = lower(node.prefix);
    const id = lower(node.id);
    nodePrefixById.set(id, p);
    if (!nodeIdsByPrefix.has(p)) nodeIdsByPrefix.set(p, new Set());
    nodeIdsByPrefix.get(p).add(id);
  }

  const allowedPrefixes = new Set();
  for (const rawPrefix of ctx.prefixes || []) {
    const p = lower(rawPrefix).replace(/\/+$/, "");
    if (!p) continue;
    allowedPrefixes.add(p);
    const resolved = lower(resolveProviderId(p));
    if (resolved) {
      allowedPrefixes.add(resolved);
      const alias = lower(getProviderAlias(resolved));
      if (alias) allowedPrefixes.add(alias);
    }
    const matchingNodes = nodeIdsByPrefix.get(p);
    if (matchingNodes) {
      for (const nid of matchingNodes) allowedPrefixes.add(nid);
    }
    const nodePrefix = nodePrefixById.get(p);
    if (nodePrefix) allowedPrefixes.add(nodePrefix);
  }

  const combos = new Set();
  const models = new Set();
  const rawModels = new Set();
  const providers = new Set();
  const modelEntries = ctx.modelMode === "custom" ? (ctx.models || []) : [];

  for (const entry of modelEntries) {
    const key = lower(entry);
    if (!key) continue;
    rawModels.add(key);
    if (comboNames.has(key)) {
      combos.add(key);
      continue;
    }
    if (key.includes("/")) {
      const slash = key.indexOf("/");
      const ep = key.slice(0, slash);
      const em = key.slice(slash + 1);
      const resolvedP = lower(resolveProviderId(ep));
      if (resolvedP && em) models.add(canonicalModel(resolvedP, em));
      const aliasP = lower(getProviderAlias(resolvedP));
      if (aliasP && em) rawModels.add(`${aliasP}/${em}`);
      const matchingNodes = nodeIdsByPrefix.get(ep);
      if (matchingNodes) {
        for (const nid of matchingNodes) models.add(canonicalModel(nid, em));
      }
      const nodePrefix = nodePrefixById.get(ep);
      if (nodePrefix && em) rawModels.add(`${nodePrefix}/${em}`);
    } else {
      providers.add(lower(resolveProviderId(entry)));
    }
    const info = await getModelInfo(entry);
    if (info?.provider && info.model) {
      models.add(canonicalModel(info.provider, info.model));
      const np = nodePrefixById.get(lower(info.provider));
      if (np) rawModels.add(`${np}/${lower(info.model)}`);
      const al = lower(getProviderAlias(info.provider));
      if (al) rawModels.add(`${al}/${lower(info.model)}`);
    }
  }

  ctx._sets = {
    comboNames,
    nodePrefixById,
    allowedPrefixes,
    combos,
    models,
    rawModels,
    providers,
  };
  return ctx._sets;
}

function isPrefixAllowed(ctx, sets, { requested = "", provider = null, isCombo = false } = {}) {
  if (ctx.prefixMode !== "custom") return true;
  if (sets.allowedPrefixes.size === 0) return false;
  if (isCombo) return sets.allowedPrefixes.has(KEY_ACCESS_COMBO_OWNER);

  const req = lower(requested);
  if (req.includes("/")) {
    const rawPrefix = req.slice(0, req.indexOf("/"));
    if (sets.allowedPrefixes.has(rawPrefix)) return true;
    const resolvedFromRaw = lower(resolveProviderId(rawPrefix));
    if (resolvedFromRaw && sets.allowedPrefixes.has(resolvedFromRaw)) return true;
  }
  if (provider) {
    const pLower = lower(provider);
    if (sets.allowedPrefixes.has(pLower)) return true;
    const alias = lower(getProviderAlias(provider));
    if (alias && sets.allowedPrefixes.has(alias)) return true;
    const nodePrefix = sets.nodePrefixById.get(pLower);
    if (nodePrefix && sets.allowedPrefixes.has(nodePrefix)) return true;
  }
  return false;
}

function isModelAllowed(ctx, sets, { requested = "", provider = null, model = null, isCombo = false } = {}) {
  if (ctx.modelMode !== "custom") return true;
  if (sets.combos.size === 0 && sets.models.size === 0 && sets.rawModels.size === 0 && sets.providers.size === 0) {
    return false;
  }
  const req = lower(requested);
  if (isCombo) return sets.combos.has(req);
  if (req && sets.rawModels.has(req)) return true;
  if (provider && model) {
    if (sets.models.has(canonicalModel(provider, model))) return true;
    const np = sets.nodePrefixById.get(lower(provider));
    if (np && sets.rawModels.has(`${np}/${lower(model)}`)) return true;
    const alias = lower(getProviderAlias(provider));
    if (alias && sets.rawModels.has(`${alias}/${lower(model)}`)) return true;
  }
  return false;
}

async function isModelStringAllowed(ctx, requested) {
  const sets = await getAllowSets(ctx);
  const info = await getModelInfo(requested);
  const isCombo = !info?.provider && sets.comboNames.has(lower(requested));
  if (!info?.provider && !isCombo) return false;
  if (!isPrefixAllowed(ctx, sets, { requested, provider: info?.provider, isCombo })) return false;
  return isModelAllowed(ctx, sets, { requested, provider: info?.provider, model: info?.model, isCombo });
}

export function keyAccessDeniedResponse(ctx, requested) {
  log.warn("AUTH", `key-access: key "${ctx.keyName}" denied "${requested}"`);
  return errorResponse(HTTP_STATUS.FORBIDDEN, keyAccessDeniedMessage(requested));
}

export async function enforceKeyAccess(ctx, requested) {
  if (!ctx) return null;
  if (typeof requested !== "string" || !requested) return keyAccessDeniedResponse(ctx, String(requested ?? ""));
  const sets = await getAllowSets(ctx);
  const comboModels = await getComboModels(requested);
  const allowed = comboModels
    ? isPrefixAllowed(ctx, sets, { requested, isCombo: true }) && isModelAllowed(ctx, sets, { requested, isCombo: true })
    : await isModelStringAllowed(ctx, requested);
  return allowed ? null : keyAccessDeniedResponse(ctx, requested);
}

export async function enforceKeyAccessResolved(ctx, requested, provider, model) {
  if (!ctx) return null;
  const label = requested || (provider ? `${provider}/${model ?? ""}` : "");
  if (!provider || !model) return keyAccessDeniedResponse(ctx, label);
  const sets = await getAllowSets(ctx);
  if (!isPrefixAllowed(ctx, sets, { requested: label, provider, isCombo: false })) {
    return keyAccessDeniedResponse(ctx, label);
  }
  const allowed = isModelAllowed(ctx, sets, { requested: label, provider, model, isCombo: false });
  return allowed ? null : keyAccessDeniedResponse(ctx, label);
}

export async function enforceKeyAccessProvider(ctx, requested, comboModels) {
  if (!ctx) return null;
  if (typeof requested !== "string" || !requested) return keyAccessDeniedResponse(ctx, String(requested ?? ""));
  const sets = await getAllowSets(ctx);
  if (comboModels) {
    const allowed =
      isPrefixAllowed(ctx, sets, { requested, isCombo: true }) &&
      isModelAllowed(ctx, sets, { requested, isCombo: true });
    return allowed ? null : keyAccessDeniedResponse(ctx, requested);
  }
  const resolved = lower(resolveProviderId(requested));
  if (!isPrefixAllowed(ctx, sets, { requested, provider: resolved, isCombo: false })) {
    return keyAccessDeniedResponse(ctx, requested);
  }
  if (ctx.modelMode !== "custom") return null;
  const allowed =
    sets.providers.has(resolved) ||
    sets.rawModels.has(lower(requested)) ||
    sets.rawModels.has(`${lower(requested)}/search`) ||
    sets.rawModels.has(`${lower(requested)}/fetch`);
  return allowed ? null : keyAccessDeniedResponse(ctx, requested);
}

export async function filterAdapterModels(ctx, augmented, original) {
  if (!ctx || !Array.isArray(augmented)) return augmented;
  const keep = new Set(original || []);
  const out = [];
  for (const m of augmented) {
    if (keep.has(m) || await isModelStringAllowed(ctx, m)) out.push(m);
    else log.info("AUTH", `key-access: key "${ctx.keyName}" skips adapter model "${m}" (not allowed)`);
  }
  return out;
}

export async function filterModelsListForKey(ctx, list) {
  if (!ctx || !Array.isArray(list)) return list;
  const sets = await getAllowSets(ctx);
  const out = [];
  for (const entry of list) {
    if (!entry?.id) continue;
    if (entry.owned_by === KEY_ACCESS_COMBO_OWNER) {
      if (
        isPrefixAllowed(ctx, sets, { requested: entry.id, isCombo: true }) &&
        isModelAllowed(ctx, sets, { requested: entry.id, isCombo: true })
      ) {
        out.push(entry);
      }
      continue;
    }
    const info = await getModelInfo(entry.id);
    if (!info?.provider) continue;
    if (!isPrefixAllowed(ctx, sets, { requested: entry.id, provider: info.provider, isCombo: false })) {
      continue;
    }
    if (KEY_ACCESS_PROVIDER_AS_MODEL_KINDS.includes(entry.kind)) {
      if (
        ctx.modelMode !== "custom" ||
        sets.providers.has(lower(info.provider)) ||
        sets.rawModels.has(lower(entry.id)) ||
        sets.models.has(canonicalModel(info.provider, info.model))
      ) {
        out.push(entry);
      }
      continue;
    }
    if (isModelAllowed(ctx, sets, { requested: entry.id, provider: info.provider, model: info.model, isCombo: false })) {
      out.push(entry);
    }
  }
  return out;
}
