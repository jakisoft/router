import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { setDashboardAuthCookie } from "@/lib/auth/dashboardSession";
import { verifyLoginChallenge } from "@/lib/telegram/bot.js";
import { getClientIp } from "@/lib/auth/loginLimiter";
import { getAdapter } from "@/lib/db/driver.js";
import { recordSecurityEvent } from "@/lib/trustEvents.js";

const NO_STORE_HEADERS = { "Cache-Control": "no-store" };

export async function POST(request) {
  try {
    const ip = getClientIp(request);
    const { challengeId, code } = await request.json();

    if (!code) {
      return NextResponse.json({ error: "2FA key is required" }, { status: 400, headers: NO_STORE_HEADERS });
    }

    const isValid = verifyLoginChallenge(challengeId, code);

    if (isValid) {
      const cookieStore = await cookies();
      await setDashboardAuthCookie(cookieStore, request);
      try {
        const db = await getAdapter();
        recordSecurityEvent(db, { event: "login-2fa-verified", ip });
      } catch {}
      return NextResponse.json({ success: true }, { headers: NO_STORE_HEADERS });
    }

    try {
      const db = await getAdapter();
      recordSecurityEvent(db, { event: "login-2fa-invalid-key", ip });
    } catch {}

    return NextResponse.json({ error: "Invalid 32-digit 2FA Key" }, { status: 401, headers: NO_STORE_HEADERS });
  } catch (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
