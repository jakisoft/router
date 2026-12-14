import { NextResponse } from "next/server";
import { verifyDashboardAuthToken } from "@/lib/auth/dashboardSession";
import { getSettings } from "@/lib/localDb";
import { isLocalRequest } from "@/dashboardGuard";

const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

function getCookieFromHeader(cookieHeader, name) {
  if (!cookieHeader) return "";
  const parts = cookieHeader.split(";");
  for (const part of parts) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    if (k === name) return decodeURIComponent(part.slice(idx + 1).trim());
  }
  return "";
}

function isSameOrigin(request) {
  if (!MUTATING_METHODS.has(request.method)) return true;
  const origin = request.headers.get("origin");
  if (!origin) return true;
  const forwardedHost = request.headers.get("x-forwarded-host") || request.headers.get("host") || "";
  if (!forwardedHost) return false;
  try {
    const originHost = new URL(origin).host.toLowerCase();
    const expectedHosts = forwardedHost.split(",").map((h) => h.trim().toLowerCase());
    return expectedHosts.includes(originHost);
  } catch {
    return false;
  }
}

export async function assertDashboardAdmin(request) {
  if (!isSameOrigin(request)) {
    return {
      ok: false,
      response: NextResponse.json({ error: "Cross-origin request blocked" }, { status: 403 }),
    };
  }

  const token = request.cookies?.get?.("auth_token")?.value || getCookieFromHeader(request.headers.get("cookie"), "auth_token");
  if (token && await verifyDashboardAuthToken(token)) {
    return { ok: true };
  }

  const settings = await getSettings().catch(() => ({}));
  if (settings?.requireLogin === false && isLocalRequest(request)) {
    return { ok: true };
  }

  return {
    ok: false,
    response: NextResponse.json({ error: "Unauthorized dashboard session" }, { status: 401 }),
  };
}
