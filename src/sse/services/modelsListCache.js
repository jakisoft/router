const TTL_MS = 60000;
const MAX_ENTRIES = 1000;
const entries = new Map();

export function getModelsListCache(key) {
  const entry = entries.get(key);
  if (!entry) return null;
  if (Date.now() - entry.at > TTL_MS) {
    entries.delete(key);
    return null;
  }
  return entry.data;
}

export function setModelsListCache(key, data) {
  if (entries.size >= MAX_ENTRIES) {
    const oldest = entries.keys().next().value;
    if (oldest !== undefined) entries.delete(oldest);
  }
  entries.set(key, { at: Date.now(), data });
}

export function invalidateModelsListCache() {
  entries.clear();
}
