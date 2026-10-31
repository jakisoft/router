import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { setDashboardAuthCookie } from "@/lib/auth/dashboardSession";
import { getChallengeStatus } from "@/lib/telegram/bot.js";

const NO_STORE_HEADERS = { "Cache-Control": "no-store" };

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const challengeId = searchParams.get("challengeId");

    if (!challengeId) {
      return NextResponse.json({ error: "Missing challengeId" }, { status: 400, headers: NO_STORE_HEADERS });
    }

    const state = getChallengeStatus(challengeId);

    if (state.status === "approved") {
      const cookieStore = await cookies();
      await setDashboardAuthCookie(cookieStore, request);
      return NextResponse.json({ success: true, authenticated: true }, { headers: NO_STORE_HEADERS });
    }

    if (state.status === "rejected") {
      return NextResponse.json({ success: false, rejected: true }, { headers: NO_STORE_HEADERS });
    }

    if (state.status === "expired" || state.status === "not_found") {
      return NextResponse.json({ success: false, expired: true }, { headers: NO_STORE_HEADERS });
    }

    return NextResponse.json({ success: false, pending: true }, { headers: NO_STORE_HEADERS });
  } catch (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
