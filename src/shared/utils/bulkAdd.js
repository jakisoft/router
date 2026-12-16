function splitCsvRow(line) {
  const cols = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      cols.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  cols.push(cur.trim());
  return cols;
}

function parseLine(line, opts = {}) {
  const { isCloudflareAi = false } = opts;
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith("#") || trimmed.startsWith("//")) return null;

  if (!isCloudflareAi && /^LLM\|/i.test(trimmed)) {
    return { baseName: "LLM", apiKey: trimmed };
  }

  if (trimmed.includes("|")) {
    const parts = trimmed.split("|");
    if (isCloudflareAi && parts.length >= 3) {
      const baseName = parts[0].trim();
      const apiKey = parts.slice(1, -1).join("|").trim();
      const accountId = parts[parts.length - 1].trim();
      return {
        baseName: baseName || "Key",
        apiKey,
        providerSpecificData: accountId ? { accountId } : undefined,
      };
    }
    if (parts.length >= 2) {
      const baseName = parts[0].trim();
      const apiKey = parts.slice(1).join("|").trim();
      return { baseName: baseName || "Key", apiKey };
    }
  }

  if (trimmed.includes(",")) {
    const cols = splitCsvRow(trimmed);
    if (isCloudflareAi && cols.length >= 3) {
      const baseName = cols[0];
      const apiKey = cols[1];
      const accountId = cols[2];
      return {
        baseName: baseName || "Key",
        apiKey,
        providerSpecificData: accountId ? { accountId } : undefined,
      };
    }
    if (cols.length >= 2) {
      return { baseName: cols[0] || "Key", apiKey: cols[1] };
    }
  }

  return { baseName: "Key", apiKey: trimmed };
}

function tryParseJsonBulk(rawText, opts = {}) {
  const { isCloudflareAi = false } = opts;
  const trimmed = String(rawText || "").replace(/^\uFEFF/, "").trim();
  if (!trimmed.startsWith("[") && !trimmed.startsWith("{")) return null;
  try {
    const parsed = JSON.parse(trimmed);
    const list = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed?.keys)
        ? parsed.keys
        : Array.isArray(parsed?.apiKeys)
          ? parsed.apiKeys
          : null;
    if (!list) return null;
    const items = [];
    for (const entry of list) {
      if (typeof entry === "string" && entry.trim()) {
        const lineParsed = parseLine(entry, opts);
        if (lineParsed?.apiKey) items.push(lineParsed);
      } else if (entry && typeof entry === "object") {
        const apiKey = String(entry.apiKey || entry.key || entry.token || "").trim();
        if (!apiKey) continue;
        const baseName = String(entry.name || entry.label || "Key").trim() || "Key";
        const accountId = String(entry.accountId || entry.providerSpecificData?.accountId || "").trim();
        const out = { baseName, apiKey };
        if (isCloudflareAi && accountId) {
          out.providerSpecificData = { accountId };
        }
        items.push(out);
      }
    }
    return items;
  } catch {
    return null;
  }
}

function allocateEntries(parsedItems, existingNames) {
  const safeExisting = Array.isArray(existingNames) ? existingNames : [];
  const used = new Set(safeExisting.map((n) => (typeof n === "string" ? n.toLowerCase() : "")));
  const seenKeys = new Set();
  const entries = [];
  let duplicateCount = 0;

  for (const parsed of parsedItems) {
    if (!parsed || !parsed.apiKey) continue;
    const dedupeKey = `${parsed.apiKey}|||${parsed.providerSpecificData?.accountId || ""}`;
    if (seenKeys.has(dedupeKey)) {
      duplicateCount += 1;
      continue;
    }
    seenKeys.add(dedupeKey);

    const base = parsed.baseName || "Key";
    let idx = 1;
    let name;
    for (;;) {
      name = `${base} ${idx}`;
      if (!used.has(name.toLowerCase())) break;
      idx += 1;
    }
    used.add(name.toLowerCase());

    const entry = { name, apiKey: parsed.apiKey, skipped: false };
    if (parsed.providerSpecificData) entry.providerSpecificData = parsed.providerSpecificData;
    entries.push(entry);
  }

  return { entries, duplicateCount };
}

export function planBulkImport(rawText, existingNames, opts = {}) {
  const cleanText = String(rawText || "").replace(/^\uFEFF/, "");
  const jsonItems = tryParseJsonBulk(cleanText, opts);
  if (jsonItems) {
    return allocateEntries(jsonItems, existingNames);
  }

  const lines = cleanText.split(/\r?\n/);
  const parsedItems = [];
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i].trim();
    if (!line || line.startsWith("#") || line.startsWith("//")) continue;
    if (i === 0 && /^(name|label)\s*[,|]\s*(api_?key|key|token)/i.test(line)) {
      continue;
    }
    const parsed = parseLine(line, opts);
    if (parsed?.apiKey) parsedItems.push(parsed);
  }

  return allocateEntries(parsedItems, existingNames);
}

export function planBulkAdd(lines, existingNames, opts = {}) {
  const rawText = Array.isArray(lines) ? lines.join("\n") : String(lines || "");
  return planBulkImport(rawText, existingNames, opts).entries;
}
