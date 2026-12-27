import { NextResponse } from "next/server";
import { upsertBlockedIp, deleteBlockedIp } from "@/lib/localDb";
import {
  normalizeIpOrCidr,
  invalidateBlockedIpCache,
  lookupIpGeo,
  extractRequestIp,
  isProtectedSelfIp,
  refreshServerPublicIpBackground,
} from "@/lib/ipSecurity";

export const dynamic = "force-dynamic";

const ALLOWED_SCOPES = new Set(["api", "dashboard", "all"]);

export async function POST(request) {
  try {
    const body = await request.json();
    const normalized = normalizeIpOrCidr(body?.ip);
    if (!normalized) {
      return NextResponse.json({ error: "Invalid IP address or CIDR range" }, { status: 400 });
    }

    await refreshServerPublicIpBackground();
    const currentClientIp = extractRequestIp(request);
    if (isProtectedSelfIp(normalized, currentClientIp)) {
      return NextResponse.json(
        { error: "Cannot block server's own IP, loopback, or your current IP address" },
        { status: 400 }
      );
    }

    const scope = ALLOWED_SCOPES.has(body?.scope) ? body.scope : "api";
    const reason = typeof body?.reason === "string" ? body.reason.trim().slice(0, 250) : "";

    let expiresAt = null;
    if (body?.durationMinutes && Number(body.durationMinutes) > 0) {
      const mins = Math.min(525600, Math.max(1, Number(body.durationMinutes)));
      expiresAt = new Date(Date.now() + mins * 60 * 1000).toISOString();
    } else if (body?.expiresAt) {
      const parsed = new Date(body.expiresAt);
      if (Number.isNaN(parsed.getTime()) || parsed.getTime() <= Date.now()) {
        return NextResponse.json({ error: "Expiration time must be in the future" }, { status: 400 });
      }
      expiresAt = parsed.toISOString();
    }

    const rule = await upsertBlockedIp({
      ip: normalized,
      scope,
      reason,
      expiresAt,
    });

    invalidateBlockedIpCache();
    const geo = await lookupIpGeo(normalized).catch(() => null);

    return NextResponse.json({ rule: { ...rule, geo } }, { status: 201 });
  } catch (error) {
    console.log("Error blocking IP:", error);
    return NextResponse.json({ error: "Failed to block IP" }, { status: 500 });
  }
}

export async function DELETE(request) {
  try {
    const { searchParams } = new URL(request.url);
    let id = searchParams.get("id");
    let ip = searchParams.get("ip");

    if (!id && !ip) {
      try {
        const body = await request.json();
        id = body?.id || null;
        ip = body?.ip || null;
      } catch {}
    }

    if (!id && !ip) {
      return NextResponse.json({ error: "id or ip is required" }, { status: 400 });
    }

    const normIp = ip ? normalizeIpOrCidr(ip) || ip.trim() : null;
    const deleted = await deleteBlockedIp({ id, ip: normIp });
    invalidateBlockedIpCache();

    if (!deleted) {
      return NextResponse.json({ error: "Blocked IP not found" }, { status: 404 });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.log("Error unblocking IP:", error);
    return NextResponse.json({ error: "Failed to unblock IP" }, { status: 500 });
  }
}
