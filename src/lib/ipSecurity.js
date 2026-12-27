import net from "node:net";
import os from "node:os";
import {
  getBlockedIps,
  incrementBlockedIpHit,
  insertIpRequestLog,
  getIpGeoCache,
  upsertIpGeoCache,
  getApiKeyByKey,
} from "@/lib/localDb";

const GEO_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const BLOCK_CACHE_TTL_MS = 15 * 1000;
const SELF_PUBLIC_IP_TTL_MS = 30 * 60 * 1000;

const blockedCache = globalThis.__9r_blocked_ip_cache || (globalThis.__9r_blocked_ip_cache = {
  rules: null,
  loadedAt: 0,
});

const selfPublicIpState = globalThis.__9r_self_public_ip || (globalThis.__9r_self_public_ip = {
  ip: null,
  loadedAt: 0,
  inFlight: null,
});

const geoInFlight = globalThis.__9r_geo_inflight || (globalThis.__9r_geo_inflight = new Map());

export function getServerLocalIps() {
  const ips = new Set(["127.0.0.1", "::1"]);
  try {
    const ifaces = os.networkInterfaces();
    for (const entries of Object.values(ifaces || {})) {
      for (const entry of entries || []) {
        const norm = normalizeIp(entry?.address);
        if (norm && net.isIP(norm)) ips.add(norm);
      }
    }
  } catch {}
  const envPublic = normalizeIp(process.env.SERVER_PUBLIC_IP || "");
  if (envPublic && net.isIP(envPublic)) ips.add(envPublic);
  if (selfPublicIpState.ip && net.isIP(selfPublicIpState.ip)) {
    ips.add(selfPublicIpState.ip);
  }
  return ips;
}

export function refreshServerPublicIpBackground() {
  const now = Date.now();
  if (selfPublicIpState.inFlight || (selfPublicIpState.ip && now - selfPublicIpState.loadedAt < SELF_PUBLIC_IP_TTL_MS)) {
    return selfPublicIpState.inFlight;
  }
  selfPublicIpState.inFlight = (async () => {
    const endpoints = ["https://api.ipify.org", "https://ifconfig.me/ip"];
    for (const url of endpoints) {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 2500);
        const res = await fetch(url, { signal: controller.signal, cache: "no-store" });
        clearTimeout(timer);
        if (!res.ok) continue;
        const text = await res.text();
        const norm = normalizeIp(text);
        if (norm && net.isIP(norm) && !classifyLocalIp(norm)) {
          selfPublicIpState.ip = norm;
          selfPublicIpState.loadedAt = Date.now();
          return norm;
        }
      } catch {}
    }
    selfPublicIpState.loadedAt = Date.now();
    return selfPublicIpState.ip;
  })().finally(() => {
    selfPublicIpState.inFlight = null;
  });
  return selfPublicIpState.inFlight;
}

export function getServerSelfIps() {
  refreshServerPublicIpBackground();
  return getServerLocalIps();
}

export async function ensureServerSelfIps() {
  if (!selfPublicIpState.ip) {
    try {
      await refreshServerPublicIpBackground();
    } catch {}
  } else {
    refreshServerPublicIpBackground();
  }
  return getServerLocalIps();
}

function matchesAnySelfIp(normalized, selfIps, currentAdminIp = null) {
  for (const selfIp of selfIps) {
    if (ipMatchesRule(selfIp, normalized) || ipMatchesRule(normalized.split("/")[0], selfIp)) {
      return true;
    }
  }
  const baseIp = normalized.includes("/") ? normalized.split("/")[0] : normalized;
  if (baseIp === "127.0.0.1" || baseIp === "::1" || baseIp.startsWith("127.")) {
    return true;
  }
  if (currentAdminIp) {
    const normAdmin = normalizeIp(currentAdminIp);
    if (normAdmin && net.isIP(normAdmin) && ipMatchesRule(normAdmin, normalized)) {
      return true;
    }
  }
  return false;
}

export function isProtectedSelfIp(ipOrCidr, currentAdminIp = null) {
  const normalized = normalizeIpOrCidr(ipOrCidr);
  if (!normalized) return false;
  return matchesAnySelfIp(normalized, getServerSelfIps(), currentAdminIp);
}

export async function isProtectedSelfIpAsync(ipOrCidr, currentAdminIp = null) {
  const normalized = normalizeIpOrCidr(ipOrCidr);
  if (!normalized) return false;
  const selfIps = await ensureServerSelfIps();
  return matchesAnySelfIp(normalized, selfIps, currentAdminIp);
}

refreshServerPublicIpBackground();

export function normalizeIp(raw) {
  if (!raw) return "";
  let s = String(raw).trim();
  if (!s) return "";
  if (s.includes(",")) s = s.split(",")[0].trim();
  if (s.startsWith("[")) {
    const end = s.indexOf("]");
    if (end !== -1) s = s.slice(1, end);
  } else if (s.includes(".") && s.includes(":") && s.indexOf(":") === s.lastIndexOf(":")) {
    s = s.slice(0, s.indexOf(":"));
  }
  if (s.toLowerCase().startsWith("::ffff:")) {
    s = s.slice(7);
  }
  if (s.includes("%")) {
    s = s.slice(0, s.indexOf("%"));
  }
  return s.trim().toLowerCase();
}

export function extractRequestIp(request) {
  try {
    const headers = request?.headers;
    if (!headers?.get) return "127.0.0.1";

    const expectedPeerToken = process.env.NINEROUTER_PEER_TOKEN;
    const reqPeerToken = headers.get("x-9r-peer-token");
    if (expectedPeerToken && reqPeerToken && reqPeerToken === expectedPeerToken) {
      const trustedReal = normalizeIp(headers.get("x-9r-real-ip"));
      if (trustedReal && net.isIP(trustedReal)) return trustedReal;
    }

    const trustCf = process.env.TRUST_CF_HEADERS === "1" || process.env.TRUST_CF_HEADERS === "true";
    if (trustCf) {
      const cfIp = normalizeIp(headers.get("cf-connecting-ip"));
      if (cfIp && net.isIP(cfIp)) return cfIp;
    }

    const xReal = normalizeIp(headers.get("x-real-ip"));
    if (xReal && net.isIP(xReal)) return xReal;

    const xff = headers.get("x-forwarded-for");
    if (xff) {
      const parts = String(xff).split(",").map((p) => normalizeIp(p)).filter((ip) => ip && net.isIP(ip));
      for (let i = parts.length - 1; i >= 0; i -= 1) {
        if (!classifyLocalIp(parts[i])) return parts[i];
      }
      if (parts.length > 0) return parts[parts.length - 1];
    }
  } catch {}
  return "127.0.0.1";
}

function ipv4ToInt(ip) {
  const parts = ip.split(".").map((n) => Number(n));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return null;
  return (((parts[0] << 24) >>> 0) | (parts[1] << 16) | (parts[2] << 8) | parts[3]) >>> 0;
}

function ipv6ToBigInt(ip) {
  let addr = ip.toLowerCase();
  if (addr.includes(".")) {
    const lastColon = addr.lastIndexOf(":");
    const v4 = ipv4ToInt(addr.slice(lastColon + 1));
    if (v4 === null) return null;
    const hi = ((v4 >>> 16) & 0xffff).toString(16);
    const lo = (v4 & 0xffff).toString(16);
    addr = `${addr.slice(0, lastColon)}:${hi}:${lo}`;
  }
  const halves = addr.split("::");
  if (halves.length > 2) return null;
  const left = halves[0] ? halves[0].split(":").filter(Boolean) : [];
  const right = halves.length === 2 && halves[1] ? halves[1].split(":").filter(Boolean) : [];
  const missing = 8 - (left.length + right.length);
  if (halves.length === 1 && missing !== 0) return null;
  if (halves.length === 2 && missing < 0) return null;
  const groups = [...left, ...Array(Math.max(0, missing)).fill("0"), ...right];
  if (groups.length !== 8) return null;
  let val = 0n;
  for (const g of groups) {
    if (!/^[0-9a-f]{1,4}$/.test(g)) return null;
    val = (val << 16n) | BigInt(parseInt(g, 16));
  }
  return val;
}

export function normalizeIpOrCidr(raw) {
  if (!raw || typeof raw !== "string") return "";
  const trimmed = raw.trim();
  if (!trimmed) return "";
  if (trimmed.includes("/")) {
    const [base, prefixStr, extra] = trimmed.split("/");
    if (extra !== undefined) return "";
    const normBase = normalizeIp(base);
    const ipType = net.isIP(normBase);
    if (!ipType) return "";
    const prefix = Number(prefixStr);
    const maxBits = ipType === 4 ? 32 : 128;
    if (!Number.isInteger(prefix) || prefix < 0 || prefix > maxBits) return "";
    return `${normBase}/${prefix}`;
  }
  const norm = normalizeIp(trimmed);
  return net.isIP(norm) ? norm : "";
}

export function isValidIpOrCidr(raw) {
  return Boolean(normalizeIpOrCidr(raw));
}

export function ipMatchesRule(clientIp, ruleIp) {
  const normClient = normalizeIp(clientIp);
  if (!normClient || !ruleIp) return false;
  if (!ruleIp.includes("/")) {
    return normClient === normalizeIp(ruleIp);
  }
  const [base, prefixStr] = ruleIp.split("/");
  const normBase = normalizeIp(base);
  const clientType = net.isIP(normClient);
  const baseType = net.isIP(normBase);
  if (!clientType || clientType !== baseType) return false;
  const bits = Number(prefixStr);
  if (clientType === 4) {
    const cInt = ipv4ToInt(normClient);
    const bInt = ipv4ToInt(normBase);
    if (cInt === null || bInt === null) return false;
    if (bits === 0) return true;
    const mask = (~((1 << (32 - bits)) - 1)) >>> 0;
    return (cInt & mask) === (bInt & mask);
  }
  const cBig = ipv6ToBigInt(normClient);
  const bBig = ipv6ToBigInt(normBase);
  if (cBig === null || bBig === null) return false;
  if (bits === 0) return true;
  const shift = BigInt(128 - bits);
  return (cBig >> shift) === (bBig >> shift);
}

export function countryCodeToFlag(code) {
  const c = String(code || "").trim().toUpperCase();
  if (c === "LO") return "🏠";
  if (c === "LN" || c === "PN") return "🔒";
  if (!/^[A-Z]{2}$/.test(c)) return "🌐";
  const A = 0x1f1e6;
  return String.fromCodePoint(A + c.charCodeAt(0) - 65, A + c.charCodeAt(1) - 65);
}

export function classifyLocalIp(rawIp) {
  const ip = normalizeIp(rawIp);
  if (!ip) return null;
  if (ip === "127.0.0.1" || ip === "::1" || ip === "localhost" || ip.startsWith("127.")) {
    return {
      ip,
      country: "Localhost",
      countryCode: "LO",
      flag: "🏠",
      region: "Local",
      city: "Loopback",
      isp: "Local Machine",
      org: "Loopback Interface",
      asn: "LOCAL",
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
      lat: null,
      lon: null,
      isLocal: true,
      isProxy: false,
      isHosting: false,
    };
  }
  if (net.isIP(ip) === 4) {
    const v = ipv4ToInt(ip);
    if (v !== null) {
      const a = (v >>> 24) & 255;
      const b = (v >>> 16) & 255;
      if (a === 100 && b >= 64 && b <= 127) {
        return {
          ip,
          country: "Private Mesh",
          countryCode: "PN",
          flag: "🔒",
          region: "CGNAT",
          city: "Tailscale / Mesh",
          isp: "Private Overlay Network",
          org: "RFC 6598",
          asn: "PRIVATE",
          timezone: "",
          lat: null,
          lon: null,
          isLocal: true,
          isProxy: false,
          isHosting: false,
        };
      }
      if (a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254)) {
        return {
          ip,
          country: "Local Network",
          countryCode: "LN",
          flag: "🔒",
          region: "Internal",
          city: "LAN / Private",
          isp: "Private Network",
          org: "RFC 1918",
          asn: "LAN",
          timezone: "",
          lat: null,
          lon: null,
          isLocal: true,
          isProxy: false,
          isHosting: false,
        };
      }
    }
  } else if (net.isIP(ip) === 6) {
    if (ip.startsWith("fc") || ip.startsWith("fd") || ip.startsWith("fe80:")) {
      return {
        ip,
        country: "Local Network",
        countryCode: "LN",
        flag: "🔒",
        region: "Internal",
        city: "IPv6 Private",
        isp: "Private Network",
        org: "Local IPv6",
        asn: "LAN",
        timezone: "",
        lat: null,
        lon: null,
        isLocal: true,
        isProxy: false,
        isHosting: false,
      };
    }
  }
  return null;
}

async function fetchExternalGeo(ip) {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    const res = await fetch(
      `http://ip-api.com/json/${encodeURIComponent(ip)}?fields=status,country,countryCode,regionName,city,isp,org,as,timezone,lat,lon,proxy,hosting`,
      { signal: controller.signal, cache: "no-store" }
    );
    clearTimeout(timer);
    if (res.ok) {
      const data = await res.json();
      if (data?.status === "success") {
        const code = String(data.countryCode || "").toUpperCase();
        return {
          ip,
          country: data.country || "Unknown",
          countryCode: code,
          flag: countryCodeToFlag(code),
          region: data.regionName || "",
          city: data.city || "",
          isp: data.isp || "",
          org: data.org || "",
          asn: data.as || "",
          timezone: data.timezone || "",
          lat: typeof data.lat === "number" ? data.lat : null,
          lon: typeof data.lon === "number" ? data.lon : null,
          isLocal: false,
          isProxy: Boolean(data.proxy),
          isHosting: Boolean(data.hosting),
        };
      }
    }
  } catch {}

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    const res = await fetch(`https://ipwho.is/${encodeURIComponent(ip)}`, {
      signal: controller.signal,
      cache: "no-store",
    });
    clearTimeout(timer);
    if (res.ok) {
      const data = await res.json();
      if (data?.success !== false && data?.country) {
        const code = String(data.country_code || "").toUpperCase();
        return {
          ip,
          country: data.country || "Unknown",
          countryCode: code,
          flag: countryCodeToFlag(code),
          region: data.region || "",
          city: data.city || "",
          isp: data.connection?.isp || "",
          org: data.connection?.org || "",
          asn: data.connection?.asn ? `AS${data.connection.asn}` : "",
          timezone: data.timezone?.id || "",
          lat: typeof data.latitude === "number" ? data.latitude : null,
          lon: typeof data.longitude === "number" ? data.longitude : null,
          isLocal: false,
          isProxy: false,
          isHosting: false,
        };
      }
    }
  } catch {}

  return null;
}

export async function lookupIpGeo(rawIp, { cfCountry = null, force = false } = {}) {
  const baseIp = rawIp && rawIp.includes("/") ? rawIp.split("/")[0] : rawIp;
  const ip = normalizeIp(baseIp);
  if (!ip) return null;

  const local = classifyLocalIp(ip);
  if (local) return local;

  if (!force) {
    const cached = await getIpGeoCache(ip).catch(() => null);
    if (cached?.updatedAt) {
      const age = Date.now() - new Date(cached.updatedAt).getTime();
      if (age < GEO_TTL_MS && cached.country && cached.country !== "Unknown") {
        return cached;
      }
    }
  }

  if (geoInFlight.has(ip)) {
    return geoInFlight.get(ip);
  }

  const task = (async () => {
    try {
      const fetched = await fetchExternalGeo(ip);
      if (fetched) {
        await upsertIpGeoCache(fetched).catch(() => {});
        return fetched;
      }
      if (cfCountry && /^[A-Za-z]{2}$/.test(cfCountry)) {
        const code = cfCountry.toUpperCase();
        const fallback = {
          ip,
          country: code,
          countryCode: code,
          flag: countryCodeToFlag(code),
          region: "",
          city: "",
          isp: "",
          org: "",
          asn: "",
          timezone: "",
          lat: null,
          lon: null,
          isLocal: false,
          isProxy: false,
          isHosting: false,
        };
        await upsertIpGeoCache(fallback).catch(() => {});
        return fallback;
      }
      return {
        ip,
        country: "Unknown",
        countryCode: "",
        flag: "🌐",
        region: "",
        city: "",
        isp: "",
        org: "",
        asn: "",
        timezone: "",
        lat: null,
        lon: null,
        isLocal: false,
        isProxy: false,
        isHosting: false,
      };
    } finally {
      geoInFlight.delete(ip);
    }
  })();

  geoInFlight.set(ip, task);
  return task;
}

export function ensureGeoBackground(ip, cfCountry = null) {
  const norm = normalizeIp(ip);
  if (!norm || classifyLocalIp(norm)) return;
  lookupIpGeo(norm, { cfCountry }).catch(() => {});
}

export function invalidateBlockedIpCache() {
  blockedCache.rules = null;
  blockedCache.loadedAt = 0;
}

async function getActiveBlockedRulesCached() {
  const now = Date.now();
  if (blockedCache.rules && now - blockedCache.loadedAt < BLOCK_CACHE_TTL_MS) {
    return blockedCache.rules;
  }
  const rules = await getBlockedIps({ includeExpired: false }).catch(() => []);
  blockedCache.rules = rules;
  blockedCache.loadedAt = now;
  return rules;
}

export async function checkIpBlocked(clientIp, targetScope = "api") {
  const norm = normalizeIp(clientIp);
  if (!norm) return null;
  if (isProtectedSelfIp(norm)) return null;
  const rules = await getActiveBlockedRulesCached();
  if (!rules || rules.length === 0) return null;
  const nowMs = Date.now();
  for (const rule of rules) {
    if (rule.expiresAt && new Date(rule.expiresAt).getTime() <= nowMs) continue;
    const ruleScope = rule.scope || "api";
    if (targetScope === "dashboard" && ruleScope !== "all" && ruleScope !== "dashboard") continue;
    if (targetScope === "api" && ruleScope !== "all" && ruleScope !== "api") continue;
    if (ipMatchesRule(norm, rule.ip)) {
      return rule;
    }
  }
  return null;
}

export function parseClientAgent(ua) {
  if (!ua || typeof ua !== "string") return { client: "Unknown", os: "Unknown", isBot: false };
  let os = "Unknown";
  if (/windows nt 10/i.test(ua)) os = "Windows 10/11";
  else if (/windows/i.test(ua)) os = "Windows";
  else if (/android/i.test(ua)) os = "Android";
  else if (/iphone|ipad|ipod/i.test(ua)) os = "iOS";
  else if (/macintosh|mac os x|darwin/i.test(ua)) os = "macOS";
  else if (/linux/i.test(ua)) os = "Linux";

  const isBot = /bot|crawler|spider|slurp|headlesschrome|playwright|puppeteer|scrapy|sqlmap|nikto|nmap|nuclei|zgrab|censys|shodan|masscan/i.test(ua);

  let client = "HTTP Client";
  if (/googlebot/i.test(ua)) client = "Googlebot";
  else if (/bingbot/i.test(ua)) client = "Bingbot";
  else if (/bytespider|ahrefsbot|semrushbot|gptbot|claudebot/i.test(ua)) client = "Web Crawler";
  else if (/headlesschrome|playwright|puppeteer/i.test(ua)) client = "Headless Browser";
  else if (/claude-cli|claude-code/i.test(ua)) client = "Claude Code";
  else if (/cursor/i.test(ua)) client = "Cursor";
  else if (/cline/i.test(ua)) client = "Cline";
  else if (/opencode/i.test(ua)) client = "OpenCode";
  else if (/codex/i.test(ua)) client = "Codex CLI";
  else if (/openai\/python|openai-python/i.test(ua)) client = "OpenAI Python SDK";
  else if (/openai\/js|openai-node/i.test(ua)) client = "OpenAI Node SDK";
  else if (/anthropic/i.test(ua)) client = "Anthropic SDK";
  else if (/python-httpx|python-requests|aiohttp|urllib/i.test(ua)) client = "Python";
  else if (/go-http-client/i.test(ua)) client = "Go HTTP";
  else if (/curl/i.test(ua)) client = "cURL";
  else if (/postman/i.test(ua)) client = "Postman";
  else if (/undici|node-fetch|axios|node/i.test(ua)) client = "Node.js";
  else if (/edg\//i.test(ua)) client = "Edge";
  else if (/opr\/|opera/i.test(ua)) client = "Opera";
  else if (/chrome\/|crios\//i.test(ua)) client = "Chrome";
  else if (/firefox\/|fxios\//i.test(ua)) client = "Firefox";
  else if (/safari/i.test(ua) && !/chrome/i.test(ua)) client = "Safari";

  return { client, os, isBot };
}

export function recordApiIpRequest({
  request,
  ip,
  status = 200,
  blocked = false,
  blockedRuleId = null,
  apiKey = null,
  model = null,
}) {
  const normIp = normalizeIp(ip || extractRequestIp(request));
  if (!normIp) return;
  const method = request?.method || "POST";
  let pathname = "";
  try {
    pathname = request?.nextUrl?.pathname || new URL(request.url).pathname;
  } catch {
    pathname = "";
  }
  const userAgent = request?.headers?.get?.("user-agent") || "";
  const cfCountry = request?.headers?.get?.("cf-ipcountry") || null;

  Promise.resolve().then(async () => {
    let apiKeyId = null;
    let apiKeyName = null;
    if (apiKey) {
      const record = await getApiKeyByKey(apiKey).catch(() => null);
      if (record) {
        apiKeyId = record.id;
        apiKeyName = record.name || record.id;
      } else {
        apiKeyName = "Invalid Key";
      }
    }
    if (blocked && blockedRuleId) {
      await incrementBlockedIpHit(blockedRuleId).catch(() => {});
    }
    await insertIpRequestLog({
      ip: normIp,
      method,
      path: pathname,
      status,
      blocked,
      apiKeyId,
      apiKeyName,
      model,
      userAgent,
      trafficType: "api",
      authState: blocked ? "blocked" : status === 401 ? "unauthorized" : apiKeyId ? "api_key" : "local",
      countryCode: cfCountry && /^[A-Za-z]{2}$/.test(cfCountry) ? cfCountry.toUpperCase() : null,
    }).catch(() => {});
    ensureGeoBackground(normIp, cfCountry);
  }).catch(() => {});
}

export function recordWebIpRequest({
  request,
  ip,
  status = 200,
  blocked = false,
  blockedRuleId = null,
  authState = "guest",
}) {
  const normIp = normalizeIp(ip || extractRequestIp(request));
  if (!normIp) return;
  const method = request?.method || "GET";
  let pathname = "";
  try {
    pathname = request?.nextUrl?.pathname || new URL(request.url).pathname;
  } catch {
    pathname = "";
  }
  const userAgent = request?.headers?.get?.("user-agent") || "";
  const referer = request?.headers?.get?.("referer") || null;
  const cfCountry = request?.headers?.get?.("cf-ipcountry") || null;

  Promise.resolve().then(async () => {
    if (blocked && blockedRuleId) {
      await incrementBlockedIpHit(blockedRuleId).catch(() => {});
    }
    await insertIpRequestLog({
      ip: normIp,
      method,
      path: pathname,
      status,
      blocked,
      apiKeyId: null,
      apiKeyName: null,
      model: null,
      userAgent,
      trafficType: "web",
      authState: blocked ? "blocked" : authState || "guest",
      referer,
      countryCode: cfCountry && /^[A-Za-z]{2}$/.test(cfCountry) ? cfCountry.toUpperCase() : null,
    }).catch(() => {});
    ensureGeoBackground(normIp, cfCountry);
  }).catch(() => {});
}
