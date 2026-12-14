import { NextResponse } from "next/server";
import { assertDashboardAdmin } from "@/lib/dashboardAuthCheck";
import { getProviderConnections, getSettings } from "@/lib/localDb";
import { getAdapter } from "@/lib/db/driver";

export async function GET(request) {
  const auth = await assertDashboardAdmin(request);
  if (!auth.ok) return auth.response;

  try {
    const [connections, settings] = await Promise.all([
      getProviderConnections().catch(() => []),
      getSettings().catch(() => ({})),
    ]);

    const now = Date.now();
    const providerMap = new Map();
    let healthyCount = 0;
    let cooldownCount = 0;
    let errorCount = 0;
    let disabledCount = 0;

    for (const conn of connections) {
      const pid = conn.provider || "unknown";
      if (!providerMap.has(pid)) {
        providerMap.set(pid, {
          provider: pid,
          total: 0,
          healthy: 0,
          cooldown: 0,
          error: 0,
          disabled: 0,
          soonestCooldownMs: null,
        });
      }
      const bucket = providerMap.get(pid);
      bucket.total += 1;

      if (conn.isActive === false) {
        bucket.disabled += 1;
        disabledCount += 1;
        continue;
      }

      const rateLimitedUntil = conn.rateLimitedUntil ? new Date(conn.rateLimitedUntil).getTime() : 0;
      if (rateLimitedUntil > now) {
        const rem = rateLimitedUntil - now;
        bucket.cooldown += 1;
        cooldownCount += 1;
        if (bucket.soonestCooldownMs === null || rem < bucket.soonestCooldownMs) {
          bucket.soonestCooldownMs = rem;
        }
        continue;
      }

      if (conn.testStatus === "error" || conn.testStatus === "expired" || conn.testStatus === "unavailable") {
        bucket.error += 1;
        errorCount += 1;
      } else {
        bucket.healthy += 1;
        healthyCount += 1;
      }
    }

    let spendToday = 0;
    let spendMonth = 0;
    try {
      const db = await getAdapter();
      const todayIso = new Date(new Date().setHours(0, 0, 0, 0)).toISOString();
      const monthIso = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString();
      const rToday = db.prepare("SELECT COALESCE(SUM(cost), 0) AS total FROM usageHistory WHERE timestamp >= ?").get(todayIso);
      const rMonth = db.prepare("SELECT COALESCE(SUM(cost), 0) AS total FROM usageHistory WHERE timestamp >= ?").get(monthIso);
      spendToday = Number(rToday?.total || 0);
      spendMonth = Number(rMonth?.total || 0);
    } catch {}

    const globalBudget = settings?.globalBudget || { enabled: false, dailyUsd: 0, monthlyUsd: 0, alertPercent: 80, hardCap: false };

    return NextResponse.json({
      summary: {
        total: connections.length,
        healthy: healthyCount,
        cooldown: cooldownCount,
        error: errorCount,
        disabled: disabledCount,
      },
      providers: Array.from(providerMap.values()).sort((a, b) => (b.cooldown + b.error) - (a.cooldown + a.error) || b.total - a.total),
      budget: {
        ...globalBudget,
        spendToday,
        spendMonth,
      },
    });
  } catch (error) {
    return NextResponse.json({ error: error?.message || "Failed to load health monitor" }, { status: 500 });
  }
}
