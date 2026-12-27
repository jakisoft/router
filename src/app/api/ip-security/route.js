import { NextResponse } from "next/server";
import {
  getBlockedIps,
  getIpRequestSummary,
  getIpSecurityStats,
  getIpGeoCacheMany,
  purgeExpiredBlockedIps,
  getLoginAttempts,
  getSecurityThreats,
  getSecurityConfig,
} from "@/lib/localDb";
import {
  classifyLocalIp,
  countryCodeToFlag,
  ensureGeoBackground,
  ipMatchesRule,
  lookupIpGeo,
  parseClientAgent,
  extractRequestIp,
  getServerSelfIps,
  refreshServerPublicIpBackground,
} from "@/lib/ipSecurity";

export const dynamic = "force-dynamic";

function resolveGeoWithFallback(rawIp, geoMap, countryCodeHint = null) {
  const baseIp = rawIp && rawIp.includes("/") ? rawIp.split("/")[0] : rawIp;
  const local = classifyLocalIp(baseIp);
  if (local) return local;
  const cached = geoMap[baseIp];
  if (cached) return cached;
  if (countryCodeHint) {
    return {
      ip: baseIp,
      country: countryCodeHint,
      countryCode: countryCodeHint,
      flag: countryCodeToFlag(countryCodeHint),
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
  }
  return {
    ip: baseIp,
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
}

export async function GET(request) {
  try {
    await purgeExpiredBlockedIps().catch(() => {});
    const { searchParams } = new URL(request.url);
    const limit = Math.min(500, Math.max(10, Number(searchParams.get("limit") || 200)));
    const refreshGeo = searchParams.get("refreshGeo") === "1";

    const [stats, apiSummaryRows, webSummaryRows, blockedRows, loginRows, threatRows, securityConfig] = await Promise.all([
      getIpSecurityStats(),
      getIpRequestSummary({ limit, trafficType: "api" }),
      getIpRequestSummary({ limit, trafficType: "web" }),
      getBlockedIps({ includeExpired: false }),
      getLoginAttempts({ limit }),
      getSecurityThreats({ limit }),
      getSecurityConfig(),
    ]);

    const allBaseIps = new Set();
    for (const r of apiSummaryRows) allBaseIps.add(r.ip);
    for (const r of webSummaryRows) allBaseIps.add(r.ip);
    for (const l of loginRows) if (l.ip) allBaseIps.add(l.ip);
    for (const t of threatRows) if (t.ip) allBaseIps.add(t.ip);
    for (const b of blockedRows) {
      const base = b.ip.includes("/") ? b.ip.split("/")[0] : b.ip;
      allBaseIps.add(base);
    }

    const ipList = Array.from(allBaseIps);
    let geoMap = await getIpGeoCacheMany(ipList);

    const missingPublicIps = ipList.filter((ip) => !classifyLocalIp(ip) && (refreshGeo || !geoMap[ip]));
    if (missingPublicIps.length > 0) {
      const batch = missingPublicIps.slice(0, 8);
      await Promise.all(batch.map((ip) => lookupIpGeo(ip, { force: refreshGeo }).catch(() => null)));
      for (const ip of missingPublicIps.slice(8)) {
        ensureGeoBackground(ip);
      }
      geoMap = await getIpGeoCacheMany(ipList);
    }

    const findRule = (ip) => blockedRows.find((rule) => ipMatchesRule(ip, rule.ip)) || null;

    const enrichSummary = (rows) =>
      rows.map((row) => {
        const matchedRule = findRule(row.ip);
        return {
          ...row,
          isBlocked: Boolean(matchedRule),
          blockedRule: matchedRule
            ? {
                id: matchedRule.id,
                ip: matchedRule.ip,
                scope: matchedRule.scope,
                reason: matchedRule.reason,
                expiresAt: matchedRule.expiresAt,
              }
            : null,
          geo: resolveGeoWithFallback(row.ip, geoMap, row.countryCode),
          clientInfo: parseClientAgent(row.lastUserAgent),
        };
      });

    const requestIps = enrichSummary(apiSummaryRows);
    const webIps = enrichSummary(webSummaryRows);

    const loginAttempts = loginRows.map((row) => {
      const matchedRule = findRule(row.ip);
      return {
        ...row,
        isBlocked: Boolean(matchedRule),
        blockedRuleId: matchedRule?.id || null,
        geo: resolveGeoWithFallback(row.ip, geoMap, row.countryCode),
        clientInfo: parseClientAgent(row.userAgent),
      };
    });

    const securityThreats = threatRows.map((row) => {
      const matchedRule = findRule(row.ip);
      return {
        ...row,
        isBlocked: Boolean(matchedRule),
        blockedRuleId: matchedRule?.id || null,
        geo: resolveGeoWithFallback(row.ip, geoMap, row.countryCode),
        clientInfo: parseClientAgent(row.userAgent),
      };
    });

    const blockedIps = blockedRows.map((rule) => ({
      ...rule,
      geo: resolveGeoWithFallback(rule.ip, geoMap, null),
    }));

    await refreshServerPublicIpBackground();
    const currentClientIp = extractRequestIp(request);
    const protectedIps = Array.from(new Set([...getServerSelfIps(), currentClientIp].filter(Boolean)));

    return NextResponse.json({
      stats,
      requestIps,
      webIps,
      loginAttempts,
      securityThreats,
      blockedIps,
      securityConfig,
      currentClientIp,
      protectedIps,
    });
  } catch (error) {
    console.log("Error fetching IP security data:", error);
    return NextResponse.json({ error: "Failed to load IP security data" }, { status: 500 });
  }
}
