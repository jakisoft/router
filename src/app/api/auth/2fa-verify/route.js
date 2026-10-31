import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { setDashboardAuthCookie } from "@/lib/auth/dashboardSession";
import { verifyLoginChallenge } from "@/lib/telegram/bot.js";

const NO_STORE_HEADERS = { "Cache-Control": "no-store" };

export async function POST(request) {
  try {
    const { challengeId, code } = await request.json();

    if (!code) {
      return NextResponse.json({ error: "Verification code is required" }, { status: 400, headers: NO_STORE_HEADERS });
    }

    const isValid = verifyLoginChallenge(challengeId, code);

    if (isValid) {
      const cookieStore = await cookies();
      await setDashboardAuthCookie(cookieStore, request);
      return NextResponse.json({ success: true }, { headers: NO_STORE_HEADERS });
    }

    return NextResponse.json({ error: "Invalid or expired verification code" }, { status: 400, headers: NO_STORE_HEADERS });
  } catch (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
