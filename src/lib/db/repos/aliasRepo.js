import { getAdapter } from "../driver.js";
import { parseJson, stringifyJson } from "../helpers/jsonCol.js";
import { makeKv } from "../helpers/kvStore.js";

const aliasKv = makeKv("modelAliases");
const customKv = makeKv("customModels");
const mitmKv = makeKv("mitmAlias");

export async function getModelAliases() {
  return await aliasKv.getAll();
}

export async function setModelAlias(alias, model) {
  await aliasKv.set(alias, model);
}

export async function deleteModelAlias(alias) {
  await aliasKv.remove(alias);
}

function customKey(providerAlias, id, type) {
  return `${providerAlias}|${id}|${type}`;
}

export async function getCustomModels() {
  const all = await customKv.getAll();
  return Object.values(all);
}

export async function addCustomModel({ providerAlias, id, type = "llm", name, caps, transport, mediaKinds, chatEnabled }) {
  const k = customKey(providerAlias, id, type);
  const db = await getAdapter();
  let added = false;
  db.transaction(() => {
    const row = db.get(`SELECT value FROM kv WHERE scope = 'customModels' AND key = ?`, [k]);
    if (row) {
      const prev = parseJson(row.value) || {};
      const next = {
        ...prev,
        ...(name ? { name } : {}),
        ...(caps ? { caps } : {}),
        ...(transport ? { transport } : {}),
        ...(Array.isArray(mediaKinds) && mediaKinds.length > 0 ? { mediaKinds } : {}),
        ...(typeof chatEnabled === "boolean" ? { chatEnabled } : {}),
      };
      db.run(`UPDATE kv SET value = ? WHERE scope = 'customModels' AND key = ?`, [stringifyJson(next), k]);
      return;
    }
    const payload = {
      providerAlias,
      id,
      type,
      name: name || id,
      ...(caps ? { caps } : {}),
      ...(transport ? { transport } : {}),
      ...(Array.isArray(mediaKinds) && mediaKinds.length > 0 ? { mediaKinds } : {}),
      ...(typeof chatEnabled === "boolean" ? { chatEnabled } : {}),
    };
    db.run(`INSERT INTO kv(scope, key, value) VALUES('customModels', ?, ?)`, [k, stringifyJson(payload)]);
    added = true;
  });
  return added;
}

export async function updateCustomModel({ providerAlias, originalId, id, type = "llm", name, caps, transport, mediaKinds, chatEnabled }) {
  const oldKey = customKey(providerAlias, originalId || id, type);
  const newId = String(id || originalId || "").trim();
  const newKey = customKey(providerAlias, newId, type);
  const db = await getAdapter();
  let updatedModel = null;
  db.transaction(() => {
    const oldRow = db.get(`SELECT value FROM kv WHERE scope = 'customModels' AND key = ?`, [oldKey]);
    const prev = oldRow ? (parseJson(oldRow.value) || {}) : {};
    const next = {
      ...prev,
      providerAlias,
      id: newId,
      type,
      name: name !== undefined ? (String(name).trim() || newId) : (prev.name || newId),
    };
    if (caps !== undefined) {
      if (caps && Object.keys(caps).length > 0) next.caps = caps;
      else delete next.caps;
    }
    if (transport !== undefined) {
      if (transport) next.transport = transport;
      else delete next.transport;
    }
    if (mediaKinds !== undefined) {
      if (Array.isArray(mediaKinds) && mediaKinds.length > 0) next.mediaKinds = mediaKinds;
      else delete next.mediaKinds;
    }
    if (chatEnabled !== undefined) {
      if (chatEnabled === false) next.chatEnabled = false;
      else delete next.chatEnabled;
    }
    if (oldKey !== newKey && oldRow) {
      db.run(`DELETE FROM kv WHERE scope = 'customModels' AND key = ?`, [oldKey]);
    }
    const targetRow = db.get(`SELECT value FROM kv WHERE scope = 'customModels' AND key = ?`, [newKey]);
    if (targetRow) {
      db.run(`UPDATE kv SET value = ? WHERE scope = 'customModels' AND key = ?`, [stringifyJson(next), newKey]);
    } else {
      db.run(`INSERT INTO kv(scope, key, value) VALUES('customModels', ?, ?)`, [newKey, stringifyJson(next)]);
    }
    updatedModel = next;
  });
  return updatedModel;
}

export async function deleteCustomModel({ providerAlias, id, type = "llm" }) {
  await customKv.remove(customKey(providerAlias, id, type));
}

export async function getMitmAlias(toolName) {
  if (toolName) {
    const v = await mitmKv.get(toolName);
    return v || {};
  }
  return await mitmKv.getAll();
}

export async function setMitmAliasAll(toolName, mappings) {
  await mitmKv.set(toolName, mappings || {});
}
