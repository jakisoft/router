import { makeKv } from "../helpers/kvStore.js";
import { getCombos } from "./combosRepo.js";
import { getModelAliases } from "./aliasRepo.js";
import { invalidateModelsListCache } from "../../../sse/services/modelsListCache.js";
import { getProviderNodes } from "./nodesRepo.js";
import { normalizePromptMap, normalizeKeyModelMap, buildProviderResolver } from "../normalizeInjections.js";

const kv = makeKv("promptInjections");
const templatesKv = makeKv("promptPresets");
const GLOBAL_KEY = "global";
const BYKEY_KEY = "byKey";
const MODELS_KEY = "prompts";
const BYKEYMODEL_KEY = "byKeyModel";
const BYPREFIX_KEY = "byPrefix";
const VARIANTS_KEY = "variants";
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
  const models = await getInjectModelPrompts();
  const keys = Object.keys(models);
  if (!keys.length) return { migrated: 0 };
  let count = 0;
  for (const model of keys) {
    const entry = models[model];
    if (entry) {
      const name = entry.name || model.replace(/\//g, "-");
      await setInjectVariant({ ...entry, name, model });
      await deleteInjectModelPrompt(model);
      count++;
    }
  }
  return { migrated: count };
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

export function selectPromptInjections({ global, byKey, byPrefix, byModel, byKeyModel, byVariant } = {}, ctx = {}) {
  const out = [];
  const push = (name, e) => {
    if (!e || !e.enabled) return;
    if (e.mode === "chat") out.push({ name, mode: "chat", turns: e.turns, position: e.position });
    else out.push({ name, mode: "single", text: e.content, position: e.position });
  };
  push("global", cleanEntry(global));
  const prefixCandidates = new Set();
  if (typeof ctx.prefix === "string" && ctx.prefix.trim()) {
    prefixCandidates.add(ctx.prefix.trim().toLowerCase());
  }
  for (const candidate of [ctx.requestedModel, ctx.resolvedModel]) {
    if (typeof candidate === "string" && candidate.includes("/")) {
      prefixCandidates.add(candidate.slice(0, candidate.indexOf("/")).trim().toLowerCase());
    }
  }
  const prefixMap = cleanMap(byPrefix);
  for (const p of prefixCandidates) {
    if (prefixMap[p]?.enabled) {
      push(`prefix:${p}`, prefixMap[p]);
      break;
    }
  }
  if (ctx.apiKeyId) push("user", cleanMap(byKey)[ctx.apiKeyId]);
  let variantHit = null;
  if (typeof ctx.requestedModel === "string" && ctx.requestedModel && !ctx.requestedModel.includes("/")) {
    const entry = cleanVariantMap(byVariant)[ctx.requestedModel];
    if (entry && entry.enabled) variantHit = { name: ctx.requestedModel, entry };
  }
  if (variantHit) push(variantHit.name, variantHit.entry);
  if (!variantHit) {
    const names = [...new Set([ctx.requestedModel, ctx.resolvedModel, ctx.bareModel].filter((x) => typeof x === "string" && x))];
    const firstHit = (map) => {
      for (const name of names) {
        const entry = map[name];
        if (entry && entry.enabled) return { name, entry };
      }
      return null;
    };
    const modelHit = firstHit(cleanMap(byModel));
    if (modelHit) push(modelHit.name, modelHit.entry);
    if (ctx.apiKeyId) {
      const scoped = cleanKeyModelMap(byKeyModel)[ctx.apiKeyId];
      if (scoped) {
        const hit = firstHit(scoped);
        if (hit) push(hit.name, hit.entry);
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

async function getInjectSnapshot() {
  if (snapshot && Date.now() - snapshot.at < SNAPSHOT_TTL_MS) return snapshot;
  if (!snapshotInflight) {
    snapshotInflight = (async () => {
      await migrateModelPromptsToVariants().catch(() => {});
      const [global, byKey, byPrefix, byModel, byKeyModel, byVariant] = await Promise.all([
        getInjectGlobal(),
        getInjectUserPrompts(),
        getInjectPrefixPrompts(),
        getInjectModelPrompts(),
        getInjectKeyModelPrompts(),
        getInjectVariants(),
      ]);
      snapshot = { at: Date.now(), global, byKey, byPrefix, byModel, byKeyModel, byVariant };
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
