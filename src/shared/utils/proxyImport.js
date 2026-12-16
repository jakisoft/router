const ALLOWED_PROTOCOLS = new Set(["http:", "https:", "socks4:", "socks4a:", "socks5:", "socks5h:"]);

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

function normalizeUrlEntry(rawUrl, customName = "", noProxy = "") {
  const trimmed = String(rawUrl || "").trim();
  if (!trimmed) return null;

  let candidate = trimmed;
  let hostLabel = "";

  if (trimmed.includes("://")) {
    const parsed = new URL(trimmed);
    if (!ALLOWED_PROTOCOLS.has(parsed.protocol)) {
      throw new Error(`Unsupported protocol "${parsed.protocol}"`);
    }
    if (!parsed.hostname) {
      throw new Error("Missing proxy host");
    }
    hostLabel = parsed.port ? `${parsed.hostname}:${parsed.port}` : parsed.hostname;
    return {
      proxyUrl: parsed.toString(),
      name: customName || `Imported ${hostLabel}`,
      noProxy: String(noProxy || "").trim(),
    };
  }

  if (trimmed.includes("@")) {
    candidate = `http://${trimmed}`;
    const parsed = new URL(candidate);
    if (!parsed.hostname) {
      throw new Error("Invalid user:pass@host:port format");
    }
    hostLabel = parsed.port ? `${parsed.hostname}:${parsed.port}` : parsed.hostname;
    return {
      proxyUrl: parsed.toString(),
      name: customName || `Imported ${hostLabel}`,
      noProxy: String(noProxy || "").trim(),
    };
  }

  const parts = trimmed.split(":");
  if (parts.length === 4) {
    const [host, port, username, password] = parts;
    if (!host || !port || !/^\d+$/.test(port) || !username || !password) {
      throw new Error("Invalid host:port:user:pass format");
    }
    const parsed = new URL(`http://${encodeURIComponent(username)}:${encodeURIComponent(password)}@${host}:${port}`);
    return {
      proxyUrl: parsed.toString(),
      name: customName || `Imported ${host}:${port}`,
      noProxy: String(noProxy || "").trim(),
    };
  }

  if (parts.length === 2) {
    const [host, port] = parts;
    if (!host || !port || !/^\d+$/.test(port)) {
      throw new Error("Invalid host:port format");
    }
    const parsed = new URL(`http://${host}:${port}`);
    return {
      proxyUrl: parsed.toString(),
      name: customName || `Imported ${host}:${port}`,
      noProxy: String(noProxy || "").trim(),
    };
  }

  throw new Error("Unsupported proxy format");
}

function tryParseJsonProxies(text) {
  const trimmed = String(text || "").trim();
  if (!trimmed.startsWith("[") && !trimmed.startsWith("{")) return null;
  try {
    const parsed = JSON.parse(trimmed);
    const list = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed?.proxyPools)
        ? parsed.proxyPools
        : Array.isArray(parsed?.proxies)
          ? parsed.proxies
          : null;
    if (!list) return null;
    const rawItems = [];
    list.forEach((item, idx) => {
      if (typeof item === "string") {
        rawItems.push({ lineNumber: idx + 1, rawUrl: item, name: "", noProxy: "" });
      } else if (item && typeof item === "object") {
        rawItems.push({
          lineNumber: idx + 1,
          rawUrl: item.proxyUrl || item.url || item.proxy || "",
          name: typeof item.name === "string" ? item.name.trim() : "",
          noProxy: typeof item.noProxy === "string" ? item.noProxy.trim() : "",
        });
      }
    });
    return rawItems;
  } catch {
    return null;
  }
}

function makeDedupeKey(proxyUrl, noProxy = "") {
  const normalizedUrl = String(proxyUrl || "").trim().replace(/\/+$/, "");
  return `${normalizedUrl}|||${String(noProxy || "").trim()}`;
}

export function parseProxyBatchInput(rawText, existingPools = []) {
  const text = String(rawText || "").replace(/^\uFEFF/, "");
  const existingKeys = new Set(
    (Array.isArray(existingPools) ? existingPools : []).map((p) =>
      makeDedupeKey(p?.proxyUrl, p?.noProxy)
    )
  );
  const seenKeys = new Set();
  const entries = [];
  const duplicates = [];
  const invalidLines = [];

  const jsonItems = tryParseJsonProxies(text);
  if (jsonItems) {
    for (const item of jsonItems) {
      if (!String(item.rawUrl || "").trim()) continue;
      try {
        const entry = normalizeUrlEntry(item.rawUrl, item.name, item.noProxy);
        if (!entry) continue;
        const key = makeDedupeKey(entry.proxyUrl, entry.noProxy);
        if (existingKeys.has(key) || seenKeys.has(key)) {
          duplicates.push({ lineNumber: item.lineNumber, proxyUrl: entry.proxyUrl });
          continue;
        }
        seenKeys.add(key);
        entries.push({ ...entry, lineNumber: item.lineNumber });
      } catch (error) {
        invalidLines.push({ lineNumber: item.lineNumber, raw: String(item.rawUrl), error: error.message });
      }
    }
    return { entries, duplicates, invalidLines };
  }

  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i += 1) {
    const raw = lines[i].trim();
    if (!raw || raw.startsWith("#") || raw.startsWith("//")) continue;

    if (i === 0 && /^(name|label|proxy|proxy_?url|url|host)\s*,/i.test(raw)) {
      continue;
    }

    let customName = "";
    let proxyField = raw;
    let noProxy = "";

    if (raw.includes("|")) {
      const pipeParts = raw.split("|").map((p) => p.trim());
      if (pipeParts.length >= 2 && (pipeParts[1].includes("://") || pipeParts[1].includes(":"))) {
        customName = pipeParts[0];
        proxyField = pipeParts[1];
        noProxy = pipeParts[2] || "";
      }
    } else if (raw.includes(",") && !raw.includes("://")) {
      const cols = splitCsvRow(raw);
      if (cols.length >= 2) {
        if (cols[0].includes(":")) {
          proxyField = cols[0];
          customName = cols[1];
          noProxy = cols[2] || "";
        } else {
          customName = cols[0];
          proxyField = cols[1];
          noProxy = cols[2] || "";
        }
      }
    } else if (raw.includes(",") && raw.includes("://")) {
      const cols = splitCsvRow(raw);
      if (cols.length >= 2) {
        if (cols[0].includes("://")) {
          proxyField = cols[0];
          customName = cols[1];
          noProxy = cols[2] || "";
        } else {
          customName = cols[0];
          proxyField = cols[1];
          noProxy = cols[2] || "";
        }
      }
    }

    try {
      const entry = normalizeUrlEntry(proxyField, customName, noProxy);
      if (!entry) continue;
      const key = makeDedupeKey(entry.proxyUrl, entry.noProxy);
      if (existingKeys.has(key) || seenKeys.has(key)) {
        duplicates.push({ lineNumber: i + 1, proxyUrl: entry.proxyUrl });
        continue;
      }
      seenKeys.add(key);
      entries.push({ ...entry, lineNumber: i + 1 });
    } catch (error) {
      invalidLines.push({ lineNumber: i + 1, raw, error: error.message });
    }
  }

  return { entries, duplicates, invalidLines };
}
