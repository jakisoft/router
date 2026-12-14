import { NextResponse } from "next/server";
import { getSettings } from "@/lib/localDb";
import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import { setDashboardAuthCookie } from "@/lib/auth/dashboardSession";
import { isOidcConfigured } from "@/lib/auth/oidc";
import { isSamlConfigured } from "@/lib/auth/saml.js";
import { checkLock, recordFail, recordSuccess, getClientIp } from "@/lib/auth/loginLimiter";
import { isLocalRequest } from "@/dashboardGuard";
import { isTelegram2faEnabled, createLoginChallenge, extractRealIp, initTelegramBot } from "@/lib/telegram/bot.js";
import { getAdapter } from "@/lib/db/driver.js";
import { recordSecurityEvent } from "@/lib/trustEvents.js";
import { extractRequestIp, checkIpBlocked } from "@/lib/ipSecurity";
import { recordLoginAttemptAndCheckBan } from "@/lib/securityEngine";
import { recordAdminAudit } from "@/lib/adminAudit";

const RESET_HINT = "Forgot password? Reset via INITIAL_PASSWORD environment variable.";
const NO_STORE_HEADERS = { "Cache-Control": "no-store" };

function isTunnelRequest(request, settings) {
  const host = (request.headers.get("host") || "").split(":")[0].toLowerCase();
  const tunnelHost = settings.tunnelUrl ? new URL(settings.tunnelUrl).hostname.toLowerCase() : "";
  const tailscaleHost = settings.tailscaleUrl ? new URL(settings.tailscaleUrl).hostname.toLowerCase() : "";
  return (tunnelHost && host === tunnelHost) || (tailscaleHost && host === tailscaleHost);
}

export async function POST(request) {
  try {
    const ip = getClientIp(request);
    const realIp = extractRequestIp(request);

    const blockedRule = await checkIpBlocked(realIp, "dashboard");
    if (blockedRule) {
      await recordLoginAttemptAndCheckBan({
        request,
        ip: realIp,
        status: "blocked",
        reason: blockedRule.reason || "IP blocked",
      });
      return NextResponse.json(
        { error: "Access denied: Your IP address has been blocked" },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }

    const lock = checkLock(ip);
    if (lock.locked) {
      await recordLoginAttemptAndCheckBan({
        request,
        ip: realIp,
        status: "locked",
        reason: `Rate limited (${lock.retryAfter}s)`,
      });
      return NextResponse.json(
        { error: `Too many failed attempts. Try again in ${lock.retryAfter}s. ${RESET_HINT}`, retryAfter: lock.retryAfter, resetHint: RESET_HINT },
        { status: 429, headers: { "Retry-After": String(lock.retryAfter) } }
      );
    }

    const { password } = await request.json();
    const settings = await getSettings();

    if (isTunnelRequest(request, settings) && settings.tunnelDashboardAccess !== true) {
      await recordLoginAttemptAndCheckBan({
        request,
        ip: realIp,
        status: "blocked",
        reason: "Dashboard access via tunnel disabled",
      });
      return NextResponse.json({ error: "Dashboard access via tunnel is disabled" }, { status: 403 });
    }

    const storedHash = settings.password;

    if (settings.authMode === "sso" || settings.authMode === "saml" || settings.authMode === "oidc") {
      const ssoType = settings.ssoType || (settings.authMode === "saml" ? "saml" : "oidc");
      if (ssoType === "saml" && isSamlConfigured(settings)) {
        return NextResponse.json({ error: "Password login is disabled. Use SAML SSO sign in." }, { status: 403 });
      }
      if (ssoType === "oidc" && isOidcConfigured(settings)) {
        return NextResponse.json({ error: "Password login is disabled. Use OIDC sign in." }, { status: 403 });
      }
    }

    let isValid = false;
    if (storedHash) {
      isValid = await bcrypt.compare(password, storedHash);
    } else {
      const initialPassword = process.env.INITIAL_PASSWORD || "123456";
      isValid = password === initialPassword;
    }

    if (isValid) {
      recordSuccess(ip);
      recordAdminAudit({
        category: "auth",
        action: "dashboard_login",
        detail: "Admin authenticated successfully",
        ip: realIp,
        status: "ok",
      });

      const mustChangePassword =
        !storedHash && !process.env.INITIAL_PASSWORD && !isLocalRequest(request);

      if (mustChangePassword) {
        await recordLoginAttemptAndCheckBan({
          request,
          ip: realIp,
          status: "blocked",
          reason: "Default password must be changed",
        });
        return NextResponse.json(
          { success: false, error: "Default password must be changed before remote access.", mustChangePassword },
          { status: 403, headers: NO_STORE_HEADERS }
        );
      }

      if (isTelegram2faEnabled()) {
        initTelegramBot();
        const tgIp = extractRealIp(request);
        const userAgent = request.headers.get("user-agent") || "";
        const challenge = await createLoginChallenge({ ip: tgIp, userAgent });
        await recordLoginAttemptAndCheckBan({
          request,
          ip: realIp,
          status: "2fa_pending",
          reason: "Awaiting Telegram 2FA approval",
        });
        return NextResponse.json({
          requires2fa: true,
          challengeId: challenge.challengeId,
          expiresAt: challenge.expiresAt
        }, { headers: NO_STORE_HEADERS });
      }

      const cookieStore = await cookies();
      await setDashboardAuthCookie(cookieStore, request);

      await recordLoginAttemptAndCheckBan({
        request,
        ip: realIp,
        status: "success",
        reason: "Authenticated",
      });

      return NextResponse.json({ success: true, mustChangePassword: false }, { headers: NO_STORE_HEADERS });
    }

    const userAgent = request.headers.get("user-agent") || "";
    try {
      const db = await getAdapter();
      recordSecurityEvent(db, { event: "login-failed", ip: realIp, userAgent });
    } catch {}

    const { remainingBeforeLock } = recordFail(ip);
    const banResult = await recordLoginAttemptAndCheckBan({
      request,
      ip: realIp,
      status: "failed",
      reason: "Invalid password",
    });

    if (banResult?.autoBanned) {
      return NextResponse.json(
        { error: "Too many failed attempts. Your IP has been temporarily blocked." },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }

    const postLock = checkLock(ip);
    if (postLock.locked) {
      return NextResponse.json(
        { error: `Too many failed attempts. Try again in ${postLock.retryAfter}s. ${RESET_HINT}`, retryAfter: postLock.retryAfter, resetHint: RESET_HINT },
        { status: 429, headers: { "Retry-After": String(postLock.retryAfter) } }
      );
    }
    return NextResponse.json(
      { error: `Invalid password. ${remainingBeforeLock} attempt(s) left before lockout.`, remainingBeforeLock },
      { status: 401 }
    );
  } catch (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
