import { makeKv } from "../helpers/kvStore.js";
import { invalidateModelsListCache } from "../../../sse/services/modelsListCache.js";
import { getProviderNodes } from "./nodesRepo.js";
import { PROVIDER_ID_TO_ALIAS } from "@/shared/constants/models";

const ALIAS_TO_PROVIDER_ID = Object.fromEntries(
  Object.entries(PROVIDER_ID_TO_ALIAS || {}).map(([id, alias]) => [
    String(alias).toLowerCase(),
    String(id).toLowerCase(),
  ])
);

const kv = makeKv("promptInjections");
const templatesKv = makeKv("promptPresets");
const GLOBAL_KEY = "global";
const BYKEY_KEY = "byKey";
const MODELS_KEY = "prompts";
const BYKEYMODEL_KEY = "byKeyModel";
const BYPREFIX_KEY = "byPrefix";
const VARIANTS_KEY = "variants";
const RULES_KEY = "rules";
const TEMPLATES_KEY = "list";
const MAX_TURNS = 50;

function cleanTurns(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const t of raw) {
    if (!t || typeof t !== "object") continue;
    const role = t.role === "assistant" ? "assistant" : t.role === "user" ? "user" : null;
    const content = typeof t.content === "string" ? t.content : "";
    if (role && content.trim()) out.push({ role, content });
    if (out.length >= MAX_TURNS) break;
  }
  return out;
}

function cleanEntry(raw) {
  if (!raw || typeof raw !== "object") return null;
  const posRaw = raw.position || raw.mode;
  const position = posRaw === "replace" ? "replace" : posRaw === "append" ? "append" : "prepend";
  const base = {
    position,
    enabled: raw.enabled !== false,
    updatedAt: raw.updatedAt || null,
    templateName: typeof raw.templateName === "string" && raw.templateName.trim() ? raw.templateName.trim().slice(0, 100) : null,
  };
  if (raw.mode === "chat") {
    const turns = cleanTurns(raw.turns);
    if (!turns.length) return null;
    return { ...base, mode: "chat", turns };
  }
  const content = typeof raw.content === "string" ? raw.content : typeof raw.text === "string" ? raw.text : typeof raw.prompt === "string" ? raw.prompt : "";
  if (!content.trim()) return null;
  return { ...base, mode: "single", content };
}

function cleanStringList(raw, { lower = false, stripTrailingSlash = false } = {}) {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  const out = [];
  for (const item of raw) {
    let v = String(item ?? "").trim();
    if (stripTrailingSlash) v = v.replace(/\/+$/, "");
    if (!v) continue;
    const key = v.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(lower ? key : v);
  }
  return out;
}

function cleanRule(raw, fallbackIndex = 0) {
  if (!raw || typeof raw !== "object") return null;
  const entry = cleanEntry(raw);
  if (!entry) return null;
  const id = typeof raw.id === "string" && raw.id.trim()
    ? raw.id.trim().slice(0, 80)
    : `rule-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  const name = typeof raw.name === "string" && raw.name.trim()
    ? raw.name.trim().slice(0, 120)
    : `Rule ${fallbackIndex + 1}`;
  const description = typeof raw.description === "string" ? raw.description.trim().slice(0, 240) : "";
  const priorityNum = Number(raw.priority);
  const priority = Number.isFinite(priorityNum) ? Math.max(0, Math.min(9999, Math.round(priorityNum))) : (fallbackIndex + 1) * 10;
  const scope = raw.scope === "custom" ? "custom" : "global";
  const prefixes = cleanStringList(raw.prefixes, { lower: true, stripTrailingSlash: true });
  const models = cleanStringList(raw.models);
  const keys = cleanStringList(raw.keys);
  const excludeModels = cleanStringList(raw.excludeModels);
  const excludeKeys = cleanStringList(raw.excludeKeys);
  const prefixMode = scope === "custom" && (raw.prefixMode === "custom" || (raw.prefixMode === undefined && prefixes.length > 0)) ? "custom" : "all";
  const modelMode = scope === "custom" && (raw.modelMode === "custom" || (raw.modelMode === undefined && models.length > 0)) ? "custom" : "all";
  const keyMode = scope === "custom" && (raw.keyMode === "custom" || (raw.keyMode === undefined && keys.length > 0)) ? "custom" : "all";

  return {
    ...entry,
    id,
    name,
    description,
    priority,
    scope,
    prefixMode,
    prefixes: prefixMode === "custom" ? prefixes : [],
    modelMode,
    models: modelMode === "custom" ? models : [],
    keyMode,
    keys: keyMode === "custom" ? keys : [],
    excludeModels,
    excludeKeys,
  };
}

function cleanMap(map) {
  if (!map || typeof map !== "object" || Array.isArray(map)) return {};
  const out = {};
  for (const [k, v] of Object.entries(map)) {
    const clean = cleanEntry(v);
    if (clean) out[k] = clean;
  }
  return out;
}

function cleanKeyModelMap(map) {
  if (!map || typeof map !== "object" || Array.isArray(map)) return {};
  const out = {};
  for (const [k, v] of Object.entries(map)) {
    const inner = cleanMap(v);
    if (Object.keys(inner).length) out[k] = inner;
  }
  return out;
}

function cleanSamplingParams(raw) {
  if (!raw || typeof raw !== "object") return {};
  const out = {};
  if (typeof raw.temperature === "number" && Number.isFinite(raw.temperature) && raw.temperature >= 0 && raw.temperature <= 2) {
    out.temperature = Math.round(raw.temperature * 100) / 100;
  }
  if (typeof raw.top_p === "number" && Number.isFinite(raw.top_p) && raw.top_p > 0 && raw.top_p <= 1) {
    out.top_p = Math.round(raw.top_p * 100) / 100;
  }
  if (typeof raw.max_tokens === "number" && Number.isInteger(raw.max_tokens) && raw.max_tokens > 0 && raw.max_tokens <= 128000) {
    out.max_tokens = raw.max_tokens;
  }
  return out;
}

function cleanVariant(raw) {
  if (!raw || typeof raw !== "object") return null;
  const entry = cleanEntry(raw);
  if (!entry) return null;
  const name = typeof raw.name === "string" ? raw.name.trim() : "";
  const model = typeof raw.model === "string" ? raw.model.trim() : "";
  if (!name || !model) return null;
  const sampling = cleanSamplingParams(raw);
  return { ...entry, name, model, comboId: raw.comboId || null, ...sampling };
}

function cleanVariantMap(map) {
  if (!map || typeof map !== "object" || Array.isArray(map)) return {};
  const out = {};
  for (const [k, v] of Object.entries(map)) {
    const clean = cleanVariant(v);
    if (clean) out[k] = clean;
  }
  return out;
}

function wildcardToRegex(pattern) {
  const escaped = String(pattern || "")
    .trim()
    .replace(/[.+?^${}()|[\]\\]/g, "\\$&")
    .replace(/\*/g, ".*");
  return new RegExp(`^${escaped}$`, "i");
}

function matchesPattern(pattern, candidates) {
  const clean = String(pattern || "").trim();
  if (!clean) return false;
  const lower = clean.toLowerCase();
  if (!lower.includes("*")) {
    for (const c of candidates) {
      if (String(c || "").trim().toLowerCase() === lower) return true;
    }
    return false;
  }
  const re = wildcardToRegex(clean);
  for (const c of candidates) {
    if (re.test(String(c || "").trim())) return true;
  }
  return false;
}

function buildPrefixAndModelCandidates(ctx = {}, aliasMaps = {}) {
  const { nodeIdToPrefix = {}, prefixToNodeId = {} } = aliasMaps || {};
  const prefixSet = new Set();
  const modelSet = new Set();

  const addPrefix = (raw) => {
    const p = String(raw || "").trim().replace(/\/+$/, "").toLowerCase();
    if (!p) return;
    prefixSet.add(p);
    if (nodeIdToPrefix[p]) prefixSet.add(nodeIdToPrefix[p]);
    if (prefixToNodeId[p]) prefixSet.add(prefixToNodeId[p]);
    if (PROVIDER_ID_TO_ALIAS[p]) prefixSet.add(String(PROVIDER_ID_TO_ALIAS[p]).toLowerCase());
    if (ALIAS_TO_PROVIDER_ID[p]) prefixSet.add(String(ALIAS_TO_PROVIDER_ID[p]).toLowerCase());
  };

  const addModel = (raw) => {
    const m = String(raw || "").trim();
    if (!m) return;
    modelSet.add(m);
    modelSet.add(m.toLowerCase());
    const slash = m.indexOf("/");
    if (slash > 0) {
      const p = m.slice(0, slash).trim();
      const rest = m.slice(slash + 1).trim();
      addPrefix(p);
      if (rest) {
        modelSet.add(rest);
        modelSet.add(rest.toLowerCase());
      }
    }
  };

  if (ctx.prefix) addPrefix(ctx.prefix);
  if (ctx.provider) addPrefix(ctx.provider);
  if (ctx.requestedModel) addModel(ctx.requestedModel);
  if (ctx.resolvedModel) addModel(ctx.resolvedModel);
  if (ctx.bareModel) addModel(ctx.bareModel);
  if (ctx.comboName) {
    addModel(ctx.comboName);
    prefixSet.add("combo");
  }
  if (ctx.variantName) {
    addModel(ctx.variantName);
    prefixSet.add("variant");
  }

  const bareModels = new Set();
  for (const m of [ctx.bareModel, ctx.requestedModel, ctx.resolvedModel]) {
    if (typeof m !== "string" || !m.trim()) continue;
    const s = m.trim();
    const idx = s.indexOf("/");
    bareModels.add(idx > 0 ? s.slice(idx + 1) : s);
  }
  for (const p of prefixSet) {
    for (const bare of bareModels) {
      if (!bare) continue;
      modelSet.add(`${p}/${bare}`);
      modelSet.add(`${p}/${bare}`.toLowerCase());
    }
  }

  return {
    prefixes: Array.from(prefixSet),
    models: Array.from(modelSet),
  };
}

export async function getInjectRules() {
  const raw = await kv.get(RULES_KEY, []);
  if (!Array.isArray(raw)) return [];
  return raw
    .map((r, i) => cleanRule(r, i))
    .filter(Boolean)
    .sort((a, b) => a.priority - b.priority);
}

export async function upsertInjectRule(input = {}) {
  invalidateInjectSnapshot();
  const list = await getInjectRules();
  const existingIdx = input.id ? list.findIndex((r) => r.id === input.id) : -1;
  const fallbackIdx = existingIdx >= 0 ? existingIdx : list.length;
  const nextRule = cleanRule(
    {
      ...input,
      id: existingIdx >= 0 ? list[existingIdx].id : input.id,
      updatedAt: new Date().toISOString(),
    },
    fallbackIdx
  );
  if (!nextRule) return null;
  if (existingIdx >= 0) list[existingIdx] = nextRule;
  else list.push(nextRule);
  list.sort((a, b) => a.priority - b.priority);
  await kv.set(RULES_KEY, list);
  return nextRule;
}

export async function toggleInjectRule(id, enabled) {
  invalidateInjectSnapshot();
  const list = await getInjectRules();
  const idx = list.findIndex((r) => r.id === id);
  if (idx < 0) return null;
  list[idx] = { ...list[idx], enabled: Boolean(enabled), updatedAt: new Date().toISOString() };
  await kv.set(RULES_KEY, list);
  return list[idx];
}

export async function reorderInjectRules(ids = []) {
  invalidateInjectSnapshot();
  const list = await getInjectRules();
  const byId = new Map(list.map((r) => [r.id, r]));
  const ordered = [];
  for (const id of Array.isArray(ids) ? ids : []) {
    if (byId.has(id)) {
      ordered.push(byId.get(id));
      byId.delete(id);
    }
  }
  for (const rest of byId.values()) ordered.push(rest);
  const next = ordered.map((r, i) => ({ ...r, priority: (i + 1) * 10, updatedAt: new Date().toISOString() }));
  await kv.set(RULES_KEY, next);
  return next;
}

export async function deleteInjectRule(id) {
  invalidateInjectSnapshot();
  const list = await getInjectRules();
  const next = list.filter((r) => r.id !== id);
  if (next.length === list.length) return false;
  await kv.set(RULES_KEY, next);
  return true;
}

export async function getInjectGlobal() {
  return cleanEntry(await kv.get(GLOBAL_KEY, null));
}

export async function setInjectGlobal(entry) {
  invalidateInjectSnapshot();
  const clean = cleanEntry(entry);
  if (!clean) {
    await kv.delete(GLOBAL_KEY);
    return null;
  }
  const saved = { ...clean, updatedAt: new Date().toISOString() };
  await kv.set(GLOBAL_KEY, saved);
  return saved;
}

export async function deleteInjectGlobal() {
  invalidateInjectSnapshot();
  await kv.delete(GLOBAL_KEY);
  return true;
}

export async function getInjectUserPrompts() {
  return cleanMap(await kv.get(BYKEY_KEY, {}));
}

export async function setInjectUserPrompt(keyId, entry) {
  invalidateInjectSnapshot();
  if (!keyId) return null;
  const current = await getInjectUserPrompts();
  const clean = cleanEntry(entry);
  if (!clean) {
    delete current[keyId];
    await kv.set(BYKEY_KEY, current);
    return null;
  }
  current[keyId] = { ...clean, updatedAt: new Date().toISOString() };
  await kv.set(BYKEY_KEY, current);
  return current[keyId];
}

export async function deleteInjectUserPrompt(keyId) {
  invalidateInjectSnapshot();
  const current = await getInjectUserPrompts();
  if (!current[keyId]) return false;
  delete current[keyId];
  await kv.set(BYKEY_KEY, current);
  return true;
}

export async function getInjectModelPrompts() {
  return cleanMap(await kv.get(MODELS_KEY, {}));
}

export async function setInjectModelPrompt(model, entry) {
  invalidateInjectSnapshot();
  if (!model) return null;
  const current = await getInjectModelPrompts();
  const clean = cleanEntry(entry);
  if (!clean) {
    delete current[model];
    await kv.set(MODELS_KEY, current);
    return null;
  }
  current[model] = { ...clean, updatedAt: new Date().toISOString() };
  await kv.set(MODELS_KEY, current);
  return current[model];
}

export async function deleteInjectModelPrompt(model) {
  invalidateInjectSnapshot();
  const current = await getInjectModelPrompts();
  if (!current[model]) return false;
  delete current[model];
  await kv.set(MODELS_KEY, current);
  return true;
}

export async function getInjectKeyModelPrompts() {
  return cleanKeyModelMap(await kv.get(BYKEYMODEL_KEY, {}));
}

export async function setInjectKeyModelPrompt(keyId, model, entry) {
  invalidateInjectSnapshot();
  if (!keyId || !model) return null;
  const current = await getInjectKeyModelPrompts();
  const clean = cleanEntry(entry);
  if (!clean) {
    if (current[keyId]) {
      delete current[keyId][model];
      if (!Object.keys(current[keyId]).length) delete current[keyId];
      await kv.set(BYKEYMODEL_KEY, current);
    }
    return null;
  }
  current[keyId] = current[keyId] || {};
  current[keyId][model] = { ...clean, updatedAt: new Date().toISOString() };
  await kv.set(BYKEYMODEL_KEY, current);
  return current[keyId][model];
}

export async function deleteInjectKeyModelPrompt(keyId, model) {
  invalidateInjectSnapshot();
  const current = await getInjectKeyModelPrompts();
  if (!current[keyId] || !current[keyId][model]) return false;
  delete current[keyId][model];
  if (!Object.keys(current[keyId]).length) delete current[keyId];
  await kv.set(BYKEYMODEL_KEY, current);
  return true;
}

export async function getInjectPrefixPrompts() {
  return cleanMap(await kv.get(BYPREFIX_KEY, {}));
}

export async function setInjectPrefixPrompt(prefix, entry) {
  invalidateInjectSnapshot();
  const cleanPrefix = String(prefix || "").trim().replace(/\/+$/, "").toLowerCase();
  if (!cleanPrefix) return null;
  const current = await getInjectPrefixPrompts();
  const clean = cleanEntry(entry);
  if (!clean) {
    delete current[cleanPrefix];
    await kv.set(BYPREFIX_KEY, current);
    return null;
  }
  current[cleanPrefix] = { ...clean, updatedAt: new Date().toISOString() };
  await kv.set(BYPREFIX_KEY, current);
  return current[cleanPrefix];
}

export async function deleteInjectPrefixPrompt(prefix) {
  invalidateInjectSnapshot();
  const cleanPrefix = String(prefix || "").trim().replace(/\/+$/, "").toLowerCase();
  const current = await getInjectPrefixPrompts();
  if (!current[cleanPrefix]) return false;
  delete current[cleanPrefix];
  await kv.set(BYPREFIX_KEY, current);
  return true;
}

export async function getInjectVariants() {
  return cleanVariantMap(await kv.get(VARIANTS_KEY, {}));
}

export async function setInjectVariant(variantInput = {}) {
  invalidateInjectSnapshot();
  invalidateModelsListCache();
  const name = typeof variantInput.name === "string" ? variantInput.name.trim() : "";
  const model = typeof variantInput.model === "string" ? variantInput.model.trim() : "";
  if (!name || !model) return null;
  const current = await getInjectVariants();
  const clean = cleanVariant(variantInput);
  if (!clean) {
    delete current[name];
    await kv.set(VARIANTS_KEY, current);
    return null;
  }
  current[name] = { ...clean, name, model, updatedAt: new Date().toISOString() };
  await kv.set(VARIANTS_KEY, current);
  return current[name];
}

export async function deleteInjectVariant(name) {
  invalidateInjectSnapshot();
  invalidateModelsListCache();
  const current = await getInjectVariants();
  if (!current[name]) return false;
  delete current[name];
  await kv.set(VARIANTS_KEY, current);
  return true;
}

export async function migrateModelPromptsToVariants() {
  return { migrated: 0 };
}

function cleanTemplate(raw) {
  if (!raw || typeof raw !== "object") return null;
  const name = typeof raw.name === "string" ? raw.name.trim() : "";
  if (!name) return null;
  const entry = cleanEntry(raw);
  if (!entry) return null;
  return {
    ...entry,
    id: typeof raw.id === "string" && raw.id ? raw.id : `tpl-${Date.now().toString(36)}`,
    name,
    description: typeof raw.description === "string" ? raw.description.trim() : "",
  };
}

export async function getPromptTemplates() {
  const raw = await templatesKv.get(TEMPLATES_KEY, []);
  if (!Array.isArray(raw)) return [];
  return raw.map(cleanTemplate).filter(Boolean);
}

export async function upsertPromptTemplate(input = {}) {
  const list = await getPromptTemplates();
  const id = typeof input.id === "string" && input.id.trim() ? input.id.trim() : `tpl-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  const template = cleanTemplate({ ...input, id, updatedAt: new Date().toISOString() });
  if (!template) return null;
  const idx = list.findIndex((t) => t.id === id);
  if (idx >= 0) list[idx] = template;
  else list.push(template);
  await templatesKv.set(TEMPLATES_KEY, list);
  return template;
}

export async function deletePromptTemplate(id) {
  const list = await getPromptTemplates();
  const next = list.filter((t) => t.id !== id);
  if (next.length === list.length) return false;
  await templatesKv.set(TEMPLATES_KEY, next);
  return true;
}

function matchesRule(rule, ctx, candidates) {
  if (!rule || !rule.enabled) return false;
  const apiKeyId = ctx.apiKeyId ? String(ctx.apiKeyId) : "";

  if (Array.isArray(rule.excludeKeys) && rule.excludeKeys.length > 0 && apiKeyId) {
    if (rule.excludeKeys.some((k) => String(k) === apiKeyId)) return false;
  }
  if (Array.isArray(rule.excludeModels) && rule.excludeModels.length > 0) {
    if (rule.excludeModels.some((pat) => matchesPattern(pat, candidates.models))) return false;
  }

  if (rule.scope === "global") return true;

  const hasPrefixFilter = rule.prefixMode === "custom" && Array.isArray(rule.prefixes) && rule.prefixes.length > 0;
  const hasModelFilter = rule.modelMode === "custom" && Array.isArray(rule.models) && rule.models.length > 0;
  const hasKeyFilter = rule.keyMode === "custom" && Array.isArray(rule.keys) && rule.keys.length > 0;

  if (!hasPrefixFilter && !hasModelFilter && !hasKeyFilter) return false;

  if (hasPrefixFilter) {
    const matchedPrefix = rule.prefixes.some((p) => matchesPattern(p, candidates.prefixes));
    if (!matchedPrefix) return false;
  }
  if (hasModelFilter) {
    const matchedModel = rule.models.some((m) => matchesPattern(m, candidates.models));
    if (!matchedModel) return false;
  }
  if (hasKeyFilter) {
    if (!apiKeyId) return false;
    const matchedKey = rule.keys.some((k) => String(k) === apiKeyId);
    if (!matchedKey) return false;
  }

  return true;
}

export function selectPromptInjections({ global, rules, byKey, byPrefix, byModel, byKeyModel, byVariant, aliasMaps } = {}, ctx = {}) {
  const out = [];
  const push = (name, e, meta = {}) => {
    if (!e || !e.enabled) return;
    if (e.mode === "chat") {
      out.push({ name, mode: "chat", turns: e.turns, position: e.position, ...meta });
    } else {
      out.push({ name, mode: "single", text: e.content, position: e.position, ...meta });
    }
  };

  const candidates = buildPrefixAndModelCandidates(ctx, aliasMaps);

  push("global", cleanEntry(global), { source: "global" });

  const orderedRules = (Array.isArray(rules) ? rules : [])
    .map((r, i) => cleanRule(r, i))
    .filter(Boolean)
    .sort((a, b) => a.priority - b.priority);

  for (const rule of orderedRules) {
    if (matchesRule(rule, ctx, candidates)) {
      push(rule.name || rule.id, rule, {
        source: rule.scope === "global" ? "rule:global" : "rule:custom",
        ruleId: rule.id,
        priority: rule.priority,
      });
    }
  }

  const prefixMap = cleanMap(byPrefix);
  const matchedLegacyPrefixes = new Set();
  for (const p of candidates.prefixes) {
    if (prefixMap[p]?.enabled && !matchedLegacyPrefixes.has(p)) {
      matchedLegacyPrefixes.add(p);
      push(`prefix:${p}`, prefixMap[p], { source: "prefix" });
    }
  }

  if (ctx.apiKeyId) {
    push("key", cleanMap(byKey)[ctx.apiKeyId], { source: "key" });
  }

  const variantMap = cleanVariantMap(byVariant);
  const variantLookupNames = [ctx.variantName, ctx.requestedModel].filter((x) => typeof x === "string" && x.trim());
  let variantHit = null;
  for (const vName of variantLookupNames) {
    const entry = variantMap[vName];
    if (entry && entry.enabled) {
      variantHit = { name: vName, entry };
      break;
    }
  }
  if (variantHit) {
    push(`variant:${variantHit.name}`, variantHit.entry, { source: "variant" });
  }

  const modelMap = cleanMap(byModel);
  const matchedModelKeys = new Set();
  for (const [pattern, entry] of Object.entries(modelMap)) {
    if (!entry || !entry.enabled || matchedModelKeys.has(pattern)) continue;
    if (matchesPattern(pattern, candidates.models)) {
      matchedModelKeys.add(pattern);
      push(`model:${pattern}`, entry, { source: "model" });
    }
  }

  if (ctx.apiKeyId) {
    const scoped = cleanKeyModelMap(byKeyModel)[ctx.apiKeyId];
    if (scoped) {
      for (const [pattern, entry] of Object.entries(scoped)) {
        if (!entry || !entry.enabled) continue;
        if (matchesPattern(pattern, candidates.models)) {
          push(`key-model:${pattern}`, entry, { source: "key-model" });
        }
      }
    }
  }

  return out;
}

const SNAPSHOT_TTL_MS = 3000;
let snapshot = null;
let snapshotInflight = null;

function invalidateInjectSnapshot() {
  snapshot = null;
}

async function buildAliasMaps() {
  const nodeIdToPrefix = {};
  const prefixToNodeId = {};
  try {
    const nodes = await getProviderNodes();
    for (const n of Array.isArray(nodes) ? nodes : []) {
      if (!n?.id) continue;
      const prefix = String(n.prefix || n.data?.prefix || "").trim().replace(/\/+$/, "").toLowerCase();
      const idLower = String(n.id).trim().toLowerCase();
      if (prefix) {
        nodeIdToPrefix[idLower] = prefix;
        prefixToNodeId[prefix] = idLower;
      }
    }
  } catch {}
  return { nodeIdToPrefix, prefixToNodeId };
}

async function getInjectSnapshot() {
  if (snapshot && Date.now() - snapshot.at < SNAPSHOT_TTL_MS) return snapshot;
  if (!snapshotInflight) {
    snapshotInflight = (async () => {
      const [global, rules, byKey, byPrefix, byModel, byKeyModel, byVariant, aliasMaps] = await Promise.all([
        getInjectGlobal(),
        getInjectRules(),
        getInjectUserPrompts(),
        getInjectPrefixPrompts(),
        getInjectModelPrompts(),
        getInjectKeyModelPrompts(),
        getInjectVariants(),
        buildAliasMaps(),
      ]);
      snapshot = { at: Date.now(), global, rules, byKey, byPrefix, byModel, byKeyModel, byVariant, aliasMaps };
      return snapshot;
    })().finally(() => { snapshotInflight = null; });
  }
  return snapshotInflight;
}

export async function resolvePromptInjections(ctx = {}) {
  try {
    const snap = await getInjectSnapshot();
    return selectPromptInjections(snap, ctx);
  } catch {
    return [];
  }
}
