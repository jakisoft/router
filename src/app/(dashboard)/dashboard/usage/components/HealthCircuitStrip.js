"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { Activity, ShieldAlert, CheckCircle2, Clock, Wallet, RefreshCw } from "lucide-react";

function fmtCooldown(ms) {
  if (!ms || ms <= 0) return "";
  const sec = Math.ceil(ms / 1000);
  if (sec < 60) return `${sec}s`;
  const min = Math.ceil(sec / 60);
  if (min < 60) return `${min}m`;
  return `${Math.floor(min / 60)}h ${min % 60}m`;
}

export default function HealthCircuitStrip() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/health-monitor", { cache: "no-store" });
      if (res.ok) setData(await res.json());
    } catch {
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    const timer = setInterval(load, 20000);
    return () => clearInterval(timer);
  }, [load]);

  if (!data) return null;

  const { summary = {}, providers = [], budget = {} } = data;
  const degraded = providers.filter((p) => p.cooldown > 0 || p.error > 0);
  const dailyPct = budget.enabled && budget.dailyUsd > 0 ? Math.min(100, (budget.spendToday / budget.dailyUsd) * 100) : 0;
  const monthPct = budget.enabled && budget.monthlyUsd > 0 ? Math.min(100, (budget.spendMonth / budget.monthlyUsd) * 100) : 0;

  return (
    <div className="glass-card rounded-2xl p-4 sm:p-5 flex flex-col gap-3.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-text-main">
            <Activity className="size-4 text-primary" />
            <span>Gateway Health</span>
          </div>
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 text-[11px] font-semibold">
            <CheckCircle2 className="size-3" />
            {summary.healthy || 0} Healthy
          </span>
          {(summary.cooldown || 0) > 0 && (
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400 text-[11px] font-semibold">
              <Clock className="size-3" />
              {summary.cooldown} Cooldown (429)
            </span>
          )}
          {(summary.error || 0) > 0 && (
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-rose-500/15 text-rose-500 text-[11px] font-semibold">
              <ShieldAlert className="size-3" />
              {summary.error} Degraded
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/dashboard/profile"
            className="inline-flex items-center gap-1.5 px-2.5 h-8 rounded-xl glass-pill text-[11px] font-medium text-text-muted hover:text-primary transition-colors"
          >
            <Wallet className="size-3.5" />
            <span>
              Today ${(budget.spendToday || 0).toFixed(2)}
              {budget.enabled && budget.dailyUsd > 0 ? ` / $${budget.dailyUsd.toFixed(2)}` : ""}
            </span>
          </Link>
          <button
            type="button"
            onClick={load}
            disabled={loading}
            className="size-8 rounded-xl glass-pill text-text-muted hover:text-text-main flex items-center justify-center cursor-pointer"
            title="Refresh health"
          >
            <RefreshCw className={`size-3.5 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {degraded.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {degraded.map((p) => (
            <Link
              key={p.provider}
              href={`/dashboard/providers/${encodeURIComponent(p.provider)}`}
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-amber-500/10 border border-amber-500/25 text-xs hover:bg-amber-500/15 transition-colors"
            >
              <span className="font-semibold text-text-main">{p.provider}</span>
              {p.cooldown > 0 && (
                <span className="text-[11px] font-mono text-amber-600 dark:text-amber-400">
                  429×{p.cooldown} {p.soonestCooldownMs ? `(${fmtCooldown(p.soonestCooldownMs)})` : ""}
                </span>
              )}
              {p.error > 0 && (
                <span className="text-[11px] font-mono text-rose-500">err×{p.error}</span>
              )}
            </Link>
          ))}
        </div>
      )}

      {budget.enabled && (budget.dailyUsd > 0 || budget.monthlyUsd > 0) && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          {budget.dailyUsd > 0 && (
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-text-muted">Daily Budget</span>
                <span className="font-mono font-semibold text-text-main">
                  ${(budget.spendToday || 0).toFixed(2)} / ${budget.dailyUsd.toFixed(2)} ({dailyPct.toFixed(0)}%)
                </span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${dailyPct >= 95 ? "bg-rose-500" : dailyPct >= 75 ? "bg-amber-500" : "bg-emerald-500"}`}
                  style={{ width: `${dailyPct}%` }}
                />
              </div>
            </div>
          )}
          {budget.monthlyUsd > 0 && (
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-text-muted">Monthly Budget</span>
                <span className="font-mono font-semibold text-text-main">
                  ${(budget.spendMonth || 0).toFixed(2)} / ${budget.monthlyUsd.toFixed(2)} ({monthPct.toFixed(0)}%)
                </span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${monthPct >= 95 ? "bg-rose-500" : monthPct >= 75 ? "bg-amber-500" : "bg-sky-500"}`}
                  style={{ width: `${monthPct}%` }}
                />
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
