import { NextResponse } from "next/server";
import { getBlockedIps, getIpDetailLogs } from "@/lib/localDb";
import {
  normalizeIp,
  lookupIpGeo,
  ipMatchesRule,
  parseClientAgent,
} from "@/lib/ipSecurity";

export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const rawIp = searchParams.get("ip");
    const ip = normalizeIp(rawIp);
    if (!ip) {
      return NextResponse.json({ error: "Valid ip parameter is required" }, { status: 400 });
    }

    const limit = Math.min(300, Math.max(10, Number(searchParams.get("limit") || 100)));
    const [geo, detail, blockedRules] = await Promise.all([
      lookupIpGeo(ip, { force: searchParams.get("refresh") === "1" }),
      getIpDetailLogs(ip, { limit }),
      getBlockedIps({ includeExpired: false }),
    ]);

    const matchedRule = blockedRules.find((r) => ipMatchesRule(ip, r.ip)) || null;
    const enrichedLogs = (detail.logs || []).map((entry) => ({
      ...entry,
      clientInfo: parseClientAgent(entry.userAgent),
    }));

    return NextResponse.json({
      ip,
      geo,
      isBlocked: Boolean(matchedRule),
      blockedRule: matchedRule,
      stats: detail.stats,
      endpoints: detail.endpoints,
      apiKeys: detail.apiKeys,
      models: detail.models,
      logs: enrichedLogs,
    });
  } catch (error) {
    console.log("Error fetching IP detail:", error);
    return NextResponse.json({ error: "Failed to load IP details" }, { status: 500 });
  }
}
