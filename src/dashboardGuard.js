import { NextResponse } from "next/server";
import { getSettings, validateApiKey } from "@/lib/localDb";
import { getConsistentMachineId } from "@/shared/utils/machineId";
import { verifyDashboardAuthToken } from "@/lib/auth/dashboardSession";
import { hasTrustedPeerHeaders } from "@/lib/auth/trustedPeer";
import { extractRequestIp, checkIpBlocked, recordApiIpRequest, recordWebIpRequest } from "@/lib/ipSecurity";
import {
  getSecurityConfigCached,
  inspectSecurityThreat,
  recordInvalidApiKeyBurst,
  applySecurityHeaders,
} from "@/lib/securityEngine";

const CLI_TOKEN_HEADER = "x-9r-cli-token";
const CLI_TOKEN_SALT = "9r-cli-auth";

let cachedCliToken = null;
async function getCliToken() {
  if (!cachedCliToken) cachedCliToken = await getConsistentMachineId(CLI_TOKEN_SALT);
  return cachedCliToken;
}

async function hasValidCliToken(request) {
  const token = request.headers.get(CLI_TOKEN_HEADER);
  if (!token) return false;
  return token === await getCliToken();
}

const PUBLIC_API_PATHS = [
  "/api/health",
  "/api/init",
  "/api/locale",
  "/api/auth/login",
  "/api/auth/2fa-status",
  "/api/auth/logout",
  "/api/auth/status",
  "/api/auth/oidc",
  "/api/auth/saml",
  "/api/version",
  "/api/settings/require-login",
];

const PUBLIC_PREFIXES = ["/v1", "/v1beta", "/api/v1", "/api/v1beta", "/codex", "/responses", "/systemone"];

const ALWAYS_PROTECTED = [
  "/api/shutdown",
  "/api/settings/database",
  "/api/version/shutdown",
  "/api/version/update",
  "/api/version/update/status",
  "/api/oauth/cursor/auto-import",
  "/api/oauth/kiro/auto-import",
  "/api/oauth/zed/auto-import",
  "/api/oauth/minimax-code/lease",
  "/api/oauth/minimax-code-global/lease",
];

const PROTECTED_API_PATHS = [
  "/api/settings",
  "/api/keys",
  "/api/providers",
  "/api/provider-nodes",
  "/api/proxy-pools",
  "/api/combos",
  "/api/models",
  "/api/usage",
  "/api/oauth",
  "/api/cloud",
  "/api/media-providers",
  "/api/pricing",
  "/api/tags",
  "/api/cli-tools",
  "/api/mcp",
  "/api/translator",
  "/api/tunnel",
  "/api/ip-security",
  "/api/dashboard",
  "/api/admin",
];

const LOCAL_ONLY_PATHS = [
  "/api/cli-tools/cowork-settings",
  "/api/cli-tools/antigravity-mitm",
  "/api/mcp/",
  "/api/tunnel/tailscale-install",
  "/api/tunnel/tailscale-enable",
  "/api/tunnel/tailscale-disable",
  "/api/tunnel/tailscale-check",
  "/api/tunnel/enable",
  "/api/tunnel/disable",
  "/api/oauth/cursor/auto-import",
  "/api/oauth/kiro/auto-import",
  "/api/oauth/zed/auto-import",
  "/api/oauth/minimax-code/lease",
  "/api/oauth/minimax-code-global/lease",
  "/api/auth/reset-password",
  "/api/headroom/start",
  "/api/headroom/stop",
  "/api/headroom/proxy",
];

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);

function isLoopbackHostname(h) {
  if (!h) return false;
  let name = String(h).trim().toLowerCase();
  if (name.startsWith("[")) {
    const end = name.indexOf("]");
    if (end === -1) return false;
    name = name.slice(1, end);
  } else if (name.indexOf(":") !== -1 && name.indexOf(":") === name.lastIndexOf(":")) {
    name = name.slice(0, name.indexOf(":"));
  }
  if (name.startsWith("::ffff:")) name = name.slice(7);
  return LOOPBACK_HOSTS.has(name);
}

function isLoopbackPeer(request) {
  if (hasTrustedPeerHeaders(request)) {
    return isLoopbackHostname(request.headers.get("x-9r-real-ip"));
  }
  if (process.env.NODE_ENV === "development") {
    return isLoopbackHostname(request.headers.get("host"));
  }
  return false;
}

export function isLocalRequest(request) {
  if (request.headers.get("x-9r-via-proxy")) return false;
  if (!isLoopbackPeer(request)) return false;
  const origin = request.headers.get("origin");
  if (origin) {
    try {
      if (!isLoopbackHostname(new URL(origin).hostname)) return false;
    } catch { return false; }
  }
  return true;
}

function isPublicLlmApi(pathname) {
  return PUBLIC_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

function extractApiKey(request) {
  const authHeader = request.headers.get("Authorization");
  if (authHeader?.startsWith("Bearer ")) return authHeader.slice(7);
  const apiKeyHeader = request.headers.get("x-api-key");
  if (apiKeyHeader) return apiKeyHeader;
  const googleApiKeyHeader = request.headers.get("x-goog-api-key");
  if (googleApiKeyHeader) return googleApiKeyHeader;
  return request.nextUrl.searchParams?.get("key") || null;
}

async function hasValidApiKey(request) {
  const apiKey = extractApiKey(request);
  if (!apiKey) return false;
  return await validateApiKey(apiKey);
}

async function canAccessPublicLlmApi(request) {
  if (isLocalRequest(request)) return true;
  if (await hasValidCliToken(request)) return true;
  return await hasValidApiKey(request);
}

async function canAccessLocalOnlyRoute(request) {
  if (await hasValidCliToken(request)) return true;
  if (isLocalRequest(request) && await isAuthenticated(request)) return true;
  return false;
}

async function hasValidToken(request) {
  const token = request.cookies.get("auth_token")?.value;
  return await verifyDashboardAuthToken(token);
}

async function loadSettings() {
  try {
    return await getSettings();
  } catch {
    return null;
  }
}

async function isAuthenticated(request) {
  if (await hasValidToken(request)) return true;
  const settings = await loadSettings();
  if (settings && settings.requireLogin === false) return true;
  return false;
}

function isPublicApi(pathname) {
  if (isPublicLlmApi(pathname)) return true;
  return PUBLIC_API_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

export { isAuthenticated };

export const __test__ = {
  isLocalRequest,
  isPublicLlmApi,
  extractApiKey,
  canAccessPublicLlmApi,
  canAccessLocalOnlyRoute,
};

const STATIC_ASSET_RE = /\.(?:png|jpe?g|gif|webp|svg|ico|css|js|mjs|woff2?|ttf|eot|map|txt|xml)$/i;

function shouldTrackWebRequest(pathname) {
  if (!pathname) return false;
  if (pathname.startsWith("/_next/") || pathname.startsWith("/providers/") || pathname.startsWith("/images/")) return false;
  if (pathname === "/api/health" || pathname.startsWith("/api/ip-security") || pathname === "/api/providers/favicon") return false;
  if (pathname === "/manifest.webmanifest" || pathname === "/favicon.ico" || pathname === "/favicon.svg") return false;
  if (STATIC_ASSET_RE.test(pathname)) return false;
  return true;
}

export async function proxy(request) {
  const { pathname } = request.nextUrl;
  const isApiTraffic = isPublicLlmApi(pathname);
  const trackWeb = !isApiTraffic && shouldTrackWebRequest(pathname);
  const clientIp = extractRequestIp(request);
  const secCfg = await getSecurityConfigCached().catch(() => null);
  const wrap = (res) => applySecurityHeaders(res, secCfg?.securityHeadersEnabled !== false);

  if (pathname !== "/api/health") {
    const blockedRule = await checkIpBlocked(clientIp, isApiTraffic ? "api" : "dashboard");
    if (blockedRule) {
      if (isApiTraffic) {
        recordApiIpRequest({
          request,
          ip: clientIp,
          status: 403,
          blocked: true,
          blockedRuleId: blockedRule.id,
          apiKey: extractApiKey(request),
        });
      } else if (trackWeb) {
        recordWebIpRequest({
          request,
          ip: clientIp,
          status: 403,
          blocked: true,
          blockedRuleId: blockedRule.id,
          authState: "blocked",
        });
      }
      return wrap(
        NextResponse.json(
          {
            error: {
              message: "Access denied: Your IP address has been blocked",
              type: "ip_blocked",
            },
          },
          { status: 403 }
        )
      );
    }

    const threat = await inspectSecurityThreat(request, clientIp, pathname, isApiTraffic);
    if (threat) {
      if (isApiTraffic) {
        recordApiIpRequest({
          request,
          ip: clientIp,
          status: threat.status,
          blocked: true,
          apiKey: extractApiKey(request),
        });
      } else if (trackWeb) {
        recordWebIpRequest({
          request,
          ip: clientIp,
          status: threat.status,
          blocked: true,
          authState: "blocked",
        });
      }
      const headers = threat.retryAfter ? { "Retry-After": String(threat.retryAfter) } : {};
      return wrap(
        NextResponse.json(
          { error: { message: threat.message, type: threat.type } },
          { status: threat.status, headers }
        )
      );
    }
  }

  if (LOCAL_ONLY_PATHS.some((p) => pathname.startsWith(p))) {
    if (!(await canAccessLocalOnlyRoute(request))) {
      if (trackWeb) recordWebIpRequest({ request, ip: clientIp, status: 403, authState: "unauthorized" });
      return wrap(NextResponse.json({ error: "Local only: CLI token required" }, { status: 403 }));
    }
  }

  if (ALWAYS_PROTECTED.some((p) => pathname.startsWith(p))) {
    if (await hasValidCliToken(request) || await hasValidToken(request)) {
      if (trackWeb) recordWebIpRequest({ request, ip: clientIp, status: 200, authState: "authenticated" });
      return wrap(NextResponse.next());
    }
    if (trackWeb) recordWebIpRequest({ request, ip: clientIp, status: 401, authState: "unauthorized" });
    return wrap(NextResponse.json({ error: "Unauthorized" }, { status: 401 }));
  }

  if (isApiTraffic) {
    const allowed = await canAccessPublicLlmApi(request);
    const providedKey = extractApiKey(request);
    recordApiIpRequest({
      request,
      ip: clientIp,
      status: allowed ? 200 : 401,
      blocked: false,
      apiKey: providedKey,
    });
    if (allowed) return wrap(NextResponse.next());
    recordInvalidApiKeyBurst(clientIp, request);
    return wrap(NextResponse.json({ error: "API key required for remote API access" }, { status: 401 }));
  }

  if (pathname.startsWith("/api/")) {
    if (isPublicApi(pathname)) {
      if (trackWeb) recordWebIpRequest({ request, ip: clientIp, status: 200, authState: "guest" });
      return wrap(NextResponse.next());
    }
    if (await hasValidCliToken(request) || await isAuthenticated(request)) {
      if (trackWeb) recordWebIpRequest({ request, ip: clientIp, status: 200, authState: "authenticated" });
      return wrap(NextResponse.next());
    }
    if (trackWeb) recordWebIpRequest({ request, ip: clientIp, status: 401, authState: "unauthorized" });
    return wrap(NextResponse.json({ error: "Unauthorized" }, { status: 401 }));
  }

  if (pathname.startsWith("/dashboard")) {
    let requireLogin = true;
    let tunnelDashboardAccess = true;

    try {
      const settings = await loadSettings();
      if (settings) {
        requireLogin = settings.requireLogin !== false;
        tunnelDashboardAccess = settings.tunnelDashboardAccess === true;

        if (!tunnelDashboardAccess) {
          const host = (request.headers.get("host") || "").split(":")[0].toLowerCase();
          const tunnelHost = settings.tunnelUrl ? new URL(settings.tunnelUrl).hostname.toLowerCase() : "";
          const tailscaleHost = settings.tailscaleUrl ? new URL(settings.tailscaleUrl).hostname.toLowerCase() : "";
          if ((tunnelHost && host === tunnelHost) || (tailscaleHost && host === tailscaleHost)) {
            if (trackWeb) recordWebIpRequest({ request, ip: clientIp, status: 307, authState: "guest" });
            return wrap(NextResponse.redirect(new URL("/login", request.url)));
          }
        }
      }
    } catch {}

    if (!requireLogin) {
      if (trackWeb) recordWebIpRequest({ request, ip: clientIp, status: 200, authState: "authenticated" });
      return wrap(NextResponse.next());
    }

    const token = request.cookies.get("auth_token")?.value;
    if (token) {
      if (await verifyDashboardAuthToken(token)) {
        if (trackWeb) recordWebIpRequest({ request, ip: clientIp, status: 200, authState: "authenticated" });
        return wrap(NextResponse.next());
      } else {
        if (trackWeb) recordWebIpRequest({ request, ip: clientIp, status: 307, authState: "unauthorized" });
        return wrap(NextResponse.redirect(new URL("/login", request.url)));
      }
    }

    if (trackWeb) recordWebIpRequest({ request, ip: clientIp, status: 307, authState: "guest" });
    return wrap(NextResponse.redirect(new URL("/login", request.url)));
  }

  if (pathname === "/") {
    const authed = await hasValidToken(request);
    if (trackWeb) recordWebIpRequest({ request, ip: clientIp, status: 307, authState: authed ? "authenticated" : "guest" });
    return wrap(NextResponse.redirect(new URL("/dashboard", request.url)));
  }

  if (trackWeb) {
    const authed = await hasValidToken(request);
    recordWebIpRequest({ request, ip: clientIp, status: 200, authState: authed ? "authenticated" : "guest" });
  }
  return wrap(NextResponse.next());
}
