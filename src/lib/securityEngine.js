import {
  getSecurityConfig,
  upsertBlockedIp,
  insertLoginAttempt,
  countRecentFailedLogins,
  insertSecurityThreat,
  countRecentThreatsByIp,
  getIpGeoCache,
} from "@/lib/localDb";
import {
  normalizeIp,
  classifyLocalIp,
  isProtectedSelfIp,
  isProtectedSelfIpAsync,
  invalidateBlockedIpCache,
  ensureGeoBackground,
  lookupIpGeo,
} from "@/lib/ipSecurity";

const CONFIG_TTL_MS = 15 * 1000;
const ALERT_COOLDOWN_MS = 2 * 60 * 1000;

const cfgCache = globalThis.__9r_sec_cfg_cache || (globalThis.__9r_sec_cfg_cache = {
  value: null,
  loadedAt: 0,
});

const ipRateMap = globalThis.__9r_ip_rpm_map || (globalThis.__9r_ip_rpm_map = new Map());
const invalidKeyMap = globalThis.__9r_invalid_key_map || (globalThis.__9r_invalid_key_map = new Map());
const tgCooldownMap = globalThis.__9r_tg_alert_cooldown || (globalThis.__9r_tg_alert_cooldown = new Map());

const SCANNER_PATH_PATTERNS = [
  /^\/\.env(\.|$)/i,
  /^\/\.git(\/|$)/i,
  /^\/\.aws(\/|$)/i,
  /^\/\.ssh(\/|$)/i,
  /^\/\.htaccess/i,
  /^\/wp-admin(\/|$)/i,
  /^\/wp-login\.php/i,
  /^\/wp-content(\/|$)/i,
  /^\/wp-includes(\/|$)/i,
  /^\/xmlrpc\.php/i,
  /^\/phpmyadmin(\/|$)/i,
  /^\/pma(\/|$)/i,
  /^\/adminer(\.php|$)/i,
  /^\/actuator(\/|$)/i,
  /^\/cgi-bin(\/|$)/i,
  /^\/boaform(\/|$)/i,
  /^\/vendor\/phpunit/i,
  /^\/server-status/i,
  /^\/etc\/passwd/i,
  /^\/(config|backup|dump|db|database)\.(sql|zip|tar|gz|bak|json|yml|yaml|php)$/i,
  /\.(php|asp|aspx|jsp|cgi|env|sql|bak)$/i,
];

const INJECTION_QUERY_PATTERNS = [
  /\.\.[/\\]/i,
  /%2e%2e(%2f|%5c|\/|\\)/i,
  /\0|%00/i,
  /(union\s+select|select\s+.*\s+from\s+|drop\s+table|insert\s+into|sleep\(\d+\)|benchmark\()/i,
  /(<script\b|javascript:|onerror\s*=|onload\s*=)/i,
];

export function invalidateSecurityConfigCache() {
  cfgCache.value = null;
  cfgCache.loadedAt = 0;
}

export async function getSecurityConfigCached() {
  const now = Date.now();
  if (cfgCache.value && now - cfgCache.loadedAt < CONFIG_TTL_MS) {
    return cfgCache.value;
  }
  const cfg = await getSecurityConfig();
  cfgCache.value = cfg;
  cfgCache.loadedAt = now;
  return cfg;
}

export function applySecurityHeaders(response, enabled = true) {
  if (!enabled || !response?.headers) return response;
  try {
    response.headers.set("X-Content-Type-Options", "nosniff");
    response.headers.set("X-Frame-Options", "SAMEORIGIN");
    response.headers.set("Referrer-Policy", "no-referrer");
    response.headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
    response.headers.delete("X-Powered-By");
  } catch {}
  return response;
}

export function sanitizeErrorMessage(raw) {
  if (!raw || typeof raw !== "string") return raw;
  let cleaned = raw;
  cleaned = cleaned.replace(/https?:\/\/[^\s"'<>)\]]+/gi, "[redacted-url]");
  cleaned = cleaned.replace(/\b(sk-[A-Za-z0-9_-]{8,}|AIza[A-Za-z0-9_-]{12,}|gh[pousr]_[A-Za-z0-9]{16,})\b/g, "[redacted-key]");
  cleaned = cleaned.replace(/\bBearer\s+[A-Za-z0-9._-]{8,}/gi, "Bearer [redacted]");
  cleaned = cleaned.replace(/\b(openai-compatible|anthropic-compatible|custom-embedding)-[A-Za-z0-9_-]+/gi, "upstream-provider");
  if (/passes from \$|dashboard#billing|top up your balance/i.test(cleaned)) {
    return "Upstream provider is temporarily busy. Please retry shortly.";
  }
  return cleaned;
}

export async function sanitizeErrorResponseIfNeeded(response) {
  if (!response || response.status < 400) return response;
  const cfg = await getSecurityConfigCached().catch(() => null);
  if (!cfg?.sanitizeUpstreamErrors) return response;
  try {
    const contentType = response.headers.get("content-type") || "";
    if (!contentType.includes("json") && !contentType.includes("text")) return response;
    const text = await response.text();
    const sanitized = sanitizeErrorMessage(text);
    const headers = new Headers(response.headers);
    headers.delete("content-length");
    return new Response(sanitized, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  } catch {
    return response;
  }
}

export function sendTelegramSecurityAlert({ title, ip, category, detail, action }) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const owner = process.env.TELEGRAM_OWNER_ID;
  if (!token || !owner) return;

  const cooldownKey = `${ip || "unknown"}:${category || "alert"}`;
  const now = Date.now();
  const prev = tgCooldownMap.get(cooldownKey) || 0;
  if (now - prev < ALERT_COOLDOWN_MS) return;
  tgCooldownMap.set(cooldownKey, now);

  Promise.resolve().then(async () => {
    const cfg = await getSecurityConfigCached().catch(() => null);
    if (!cfg?.telegramAlertsEnabled) return;
    const geo = ip ? await lookupIpGeo(ip).catch(() => null) : null;
    const loc = geo
      ? `${geo.flag || "🌐"} ${[geo.city, geo.country].filter(Boolean).join(", ")}${geo.isp ? ` (${geo.isp})` : ""}`
      : "Unknown";
    const lines = [
      `🚨 <b>${title || "Security Alert"}</b>`,
      `• IP: <code>${ip || "-"}</code>`,
      `• Location: ${loc}`,
      `• Category: <code>${category || "-"}</code>`,
      `• Action: <code>${action || "logged"}</code>`,
      detail ? `• Detail: ${String(detail).slice(0, 200)}` : null,
      `• Time: ${new Date().toISOString()}`,
    ].filter(Boolean);

    await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: owner,
        text: lines.join("\n"),
        parse_mode: "HTML",
        disable_web_page_preview: true,
      }),
    }).catch(() => {});
  }).catch(() => {});
}

async function autoBanIp({ ip, scope = "api", durationMinutes = 1440, reason = "" }) {
  const norm = normalizeIp(ip);
  if (!norm || classifyLocalIp(norm) || (await isProtectedSelfIpAsync(norm))) return null;
  const expiresAt =
    durationMinutes > 0
      ? new Date(Date.now() + durationMinutes * 60 * 1000).toISOString()
      : null;
  const rule = await upsertBlockedIp({
    ip: norm,
    scope,
    reason,
    expiresAt,
  }).catch(() => null);
  invalidateBlockedIpCache();
  return rule;
}

function checkIpSlidingRpm(ip, limitRpm) {
  const now = Date.now();
  const cutoff = now - 60000;
  let arr = ipRateMap.get(ip);
  if (!arr) {
    arr = [];
    ipRateMap.set(ip, arr);
  }
  while (arr.length > 0 && arr[0] <= cutoff) arr.shift();
  if (arr.length >= limitRpm) return false;
  arr.push(now);
  if (ipRateMap.size > 5000) {
    const firstKey = ipRateMap.keys().next().value;
    if (firstKey) ipRateMap.delete(firstKey);
  }
  return true;
}

export async function inspectSecurityThreat(request, ip, pathname, isApiTraffic) {
  const normIp = normalizeIp(ip);
  if (!normIp) return null;
  const cfg = await getSecurityConfigCached().catch(() => null);
  if (!cfg) return null;

  const isLocal = Boolean(classifyLocalIp(normIp)) || (await isProtectedSelfIpAsync(normIp));
  const method = request?.method || "GET";
  const userAgent = request?.headers?.get?.("user-agent") || "";
  const cfCountryRaw = request?.headers?.get?.("cf-ipcountry") || "";
  const cfCountry = /^[A-Za-z]{2}$/.test(cfCountryRaw) ? cfCountryRaw.toUpperCase() : null;
  const search = request?.nextUrl?.search || "";
  let fullTarget = `${pathname}${search}`;
  try {
    fullTarget = decodeURIComponent(fullTarget.replace(/\+/g, " "));
  } catch {
    fullTarget = fullTarget.replace(/\+/g, " ");
  }

  if (cfg.antiScanEnabled && !isApiTraffic) {
    const isScannerPath = SCANNER_PATH_PATTERNS.some((re) => re.test(pathname));
    const isInjectionQuery = INJECTION_QUERY_PATTERNS.some((re) => re.test(fullTarget));

    if (isScannerPath || isInjectionQuery) {
      const category = isScannerPath ? "scanner" : "sqli_xss";
      const severity = isInjectionQuery ? "high" : "medium";
      let action = "blocked";

      await insertSecurityThreat({
        ip: normIp,
        category,
        severity,
        method,
        path: pathname,
        detail: isScannerPath ? `Scanner probe: ${pathname}` : `Malicious pattern: ${fullTarget.slice(0, 160)}`,
        action,
        userAgent,
        countryCode: cfCountry,
      }).catch(() => {});
      ensureGeoBackground(normIp, cfCountry);

      if (!isLocal && cfg.antiScanAutoBanThreshold > 0) {
        const recentCount = await countRecentThreatsByIp(normIp, category, 60).catch(() => 0);
        if (recentCount >= cfg.antiScanAutoBanThreshold) {
          const banRule = await autoBanIp({
            ip: normIp,
            scope: "all",
            durationMinutes: cfg.antiScanBanDurationMin,
            reason: `Auto-banned: repeated ${category} probes (${recentCount} hits)`,
          });
          if (banRule) {
            action = "auto_banned";
            sendTelegramSecurityAlert({
              title: "Auto-Banned Intrusion / Scanner IP",
              ip: normIp,
              category,
              detail: `${pathname} (${recentCount} probes)`,
              action,
            });
          }
        }
      }

      return {
        status: 403,
        type: "security_blocked",
        message: "Access denied by security firewall",
      };
    }
  }

  if (isApiTraffic && !isLocal) {
    if (Array.isArray(cfg.blockedCountries) && cfg.blockedCountries.length > 0) {
      let cc = cfCountry;
      if (!cc) {
        const cachedGeo = await getIpGeoCache(normIp).catch(() => null);
        if (cachedGeo?.countryCode) cc = cachedGeo.countryCode.toUpperCase();
      }
      if (cc && cfg.blockedCountries.includes(cc)) {
        insertSecurityThreat({
          ip: normIp,
          category: "country_blocked",
          severity: "medium",
          method,
          path: pathname,
          detail: `Blocked country: ${cc}`,
          action: "blocked",
          userAgent,
          countryCode: cc,
        }).catch(() => {});
        return {
          status: 403,
          type: "country_blocked",
          message: "Access denied from your region",
        };
      }
    }

    if (cfg.blockProxyVpn) {
      const cachedGeo = await getIpGeoCache(normIp).catch(() => null);
      if (cachedGeo?.isProxy) {
        insertSecurityThreat({
          ip: normIp,
          category: "proxy_blocked",
          severity: "medium",
          method,
          path: pathname,
          detail: `Proxy/VPN detected (${cachedGeo.isp || cachedGeo.org || "unknown"})`,
          action: "blocked",
          userAgent,
          countryCode: cachedGeo.countryCode || cfCountry,
        }).catch(() => {});
        return {
          status: 403,
          type: "proxy_blocked",
          message: "Access denied: Proxy or VPN connections are not allowed",
        };
      }
    }

    if (cfg.ipRateLimitEnabled && cfg.ipRateLimitRpm > 0) {
      const ok = checkIpSlidingRpm(normIp, cfg.ipRateLimitRpm);
      if (!ok) {
        insertSecurityThreat({
          ip: normIp,
          category: "rate_limit",
          severity: "medium",
          method,
          path: pathname,
          detail: `Exceeded IP rate limit (${cfg.ipRateLimitRpm} req/min)`,
          action: "blocked",
          userAgent,
          countryCode: cfCountry,
        }).catch(() => {});
        return {
          status: 429,
          type: "ip_rate_limited",
          message: "Too many requests from this IP address",
          retryAfter: 60,
        };
      }
    }
  }

  return null;
}

export function recordInvalidApiKeyBurst(ip, request) {
  const normIp = normalizeIp(ip);
  if (!normIp || classifyLocalIp(normIp) || isProtectedSelfIp(normIp)) return;
  const method = request?.method || "POST";
  const pathname = request?.nextUrl?.pathname || "";
  const userAgent = request?.headers?.get?.("user-agent") || "";
  const cfCountryRaw = request?.headers?.get?.("cf-ipcountry") || "";
  const cfCountry = /^[A-Za-z]{2}$/.test(cfCountryRaw) ? cfCountryRaw.toUpperCase() : null;

  Promise.resolve().then(async () => {
    if (await isProtectedSelfIpAsync(normIp)) return;
    const cfg = await getSecurityConfigCached().catch(() => null);
    if (!cfg?.antiKeyBruteEnabled) return;
    const windowMs = Math.max(1, cfg.antiKeyBruteWindowMin || 10) * 60 * 1000;
    const now = Date.now();
    let arr = invalidKeyMap.get(normIp);
    if (!arr) {
      arr = [];
      invalidKeyMap.set(normIp, arr);
    }
    while (arr.length > 0 && arr[0] <= now - windowMs) arr.shift();
    arr.push(now);

    if (arr.length >= cfg.antiKeyBruteThreshold) {
      invalidKeyMap.delete(normIp);
      const banRule = await autoBanIp({
        ip: normIp,
        scope: "api",
        durationMinutes: cfg.antiKeyBruteBanDurationMin,
        reason: `Auto-banned: repeated invalid API key attempts (${arr.length} in ${cfg.antiKeyBruteWindowMin}m)`,
      });
      if (!banRule) return;
      await insertSecurityThreat({
        ip: normIp,
        category: "invalid_key_flood",
        severity: "high",
        method,
        path: pathname,
        detail: `${arr.length} invalid API key attempts within ${cfg.antiKeyBruteWindowMin}m`,
        action: "auto_banned",
        userAgent,
        countryCode: cfCountry,
      }).catch(() => {});
      sendTelegramSecurityAlert({
        title: "Auto-Banned API Key Brute-Force IP",
        ip: normIp,
        category: "invalid_key_flood",
        detail: `${arr.length} invalid key attempts on ${pathname}`,
        action: "auto_banned",
      });
    }
  }).catch(() => {});
}

export async function recordLoginAttemptAndCheckBan({ request, ip, status, reason = "" }) {
  const normIp = normalizeIp(ip);
  if (!normIp) return { autoBanned: false };
  const userAgent = request?.headers?.get?.("user-agent") || "";
  const cfCountryRaw = request?.headers?.get?.("cf-ipcountry") || "";
  const cfCountry = /^[A-Za-z]{2}$/.test(cfCountryRaw) ? cfCountryRaw.toUpperCase() : null;

  await insertLoginAttempt({
    ip: normIp,
    status,
    reason,
    userAgent,
    countryCode: cfCountry,
  }).catch(() => {});
  ensureGeoBackground(normIp, cfCountry);

  if (status === "failed" || status === "locked") {
    const cfg = await getSecurityConfigCached().catch(() => null);
    const isSelf = Boolean(classifyLocalIp(normIp)) || (await isProtectedSelfIpAsync(normIp));
    if (cfg?.autoBanLoginEnabled && !isSelf) {
      const recentFails = await countRecentFailedLogins(normIp, cfg.autoBanLoginWindowMin).catch(() => 0);
      if (recentFails >= cfg.autoBanLoginThreshold) {
        const banRule = await autoBanIp({
          ip: normIp,
          scope: "all",
          durationMinutes: cfg.autoBanLoginDurationMin,
          reason: `Auto-banned: ${recentFails} failed login attempts in ${cfg.autoBanLoginWindowMin}m`,
        });
        if (!banRule) return { autoBanned: false };
        await insertSecurityThreat({
          ip: normIp,
          category: "login_bruteforce",
          severity: "critical",
          method: "POST",
          path: "/api/auth/login",
          detail: `${recentFails} failed login attempts within ${cfg.autoBanLoginWindowMin}m`,
          action: "auto_banned",
          userAgent,
          countryCode: cfCountry,
        }).catch(() => {});
        sendTelegramSecurityAlert({
          title: "Auto-Banned Login Brute-Force IP",
          ip: normIp,
          category: "login_bruteforce",
          detail: `${recentFails} failed login attempts`,
          action: "auto_banned",
        });
        return { autoBanned: true };
      }
    }
  }
  return { autoBanned: false };
}

export async function recordPromptThreat({
  request,
  ip,
  category,
  detail,
  action,
  apiKeyName = null,
}) {
  const normIp = normalizeIp(ip);
  if (!normIp) return;
  const method = request?.method || "POST";
  let pathname = "/v1/chat/completions";
  try {
    pathname = request?.nextUrl?.pathname || new URL(request.url).pathname;
  } catch {}
  const userAgent = request?.headers?.get?.("user-agent") || "";
  const cfCountryRaw = request?.headers?.get?.("cf-ipcountry") || "";
  const cfCountry = /^[A-Za-z]{2}$/.test(cfCountryRaw) ? cfCountryRaw.toUpperCase() : null;

  await insertSecurityThreat({
    ip: normIp,
    category,
    severity: category === "prompt_leak" ? "critical" : "high",
    method,
    path: pathname,
    detail,
    action,
    apiKeyName,
    userAgent,
    countryCode: cfCountry,
  }).catch(() => {});
  ensureGeoBackground(normIp, cfCountry);

  const cfg = await getSecurityConfigCached().catch(() => null);
  const isSelf = Boolean(classifyLocalIp(normIp)) || (await isProtectedSelfIpAsync(normIp));
  if (action === "blocked" && !isSelf && cfg?.promptGuardAutoBanThreshold > 0) {
    const count = await countRecentThreatsByIp(normIp, "prompt_injection", 60).catch(() => 0);
    if (count >= cfg.promptGuardAutoBanThreshold) {
      const banRule = await autoBanIp({
        ip: normIp,
        scope: "api",
        durationMinutes: cfg.antiScanBanDurationMin || 1440,
        reason: `Auto-banned: repeated prompt injection/extraction attempts (${count} hits)`,
      });
      if (banRule) {
        sendTelegramSecurityAlert({
          title: "Auto-Banned Prompt Attack IP",
          ip: normIp,
          category,
          detail: `${detail} (${count} hits)`,
          action: "auto_banned",
        });
        return;
      }
    }
  }

  if (category === "prompt_leak" || action === "blocked") {
    sendTelegramSecurityAlert({
      title: category === "prompt_leak" ? "Prompt / Secret Leak Blocked" : "Prompt Injection Attack Detected",
      ip: normIp,
      category,
      detail,
      action,
    });
  }
}
