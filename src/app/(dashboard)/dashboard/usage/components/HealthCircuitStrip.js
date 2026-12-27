"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { Activity, ShieldAlert, CheckCircle2, Clock, Wallet, RefreshCw, ArrowUpRight } from "lucide-react";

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
    const timer = setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      load();
    }, 20000);
    return () => clearInterval(timer);
  }, [load]);

  if (!data) return null;

  const { summary = {}, providers = [], budget = {} } = data;
  const degraded = providers.filter((p) => p.cooldown > 0 || p.error > 0);
  const dailyPct = budget.enabled && budget.dailyUsd > 0 ? Math.min(100, (budget.spendToday / budget.dailyUsd) * 100) : 0;
  const monthPct = budget.enabled && budget.monthlyUsd > 0 ? Math.min(100, (budget.spendMonth / budget.monthlyUsd) * 100) : 0;

  return (
    <div className="glass-card rounded-3xl p-4 sm:p-5 flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-border/50">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="size-9 rounded-2xl text-primary flex items-center justify-center shrink-0">
            <Activity className="size-4" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-text-main tracking-tight">Gateway Health &amp; Budget Guard</h3>
            <p className="text-[11px] text-text-muted">Live provider circuit status, 429 cooldowns, and spend limits</p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Link
            href="/dashboard/profile"
            className="inline-flex items-center gap-1.5 px-3 h-8 rounded-xl glass-pill text-[11px] font-medium text-text-muted hover:text-primary hover:border-primary/35 transition-colors"
          >
            <span>Budget Settings</span>
            <ArrowUpRight className="size-3.5" />
          </Link>
          <button
            type="button"
            onClick={load}
            disabled={loading}
            className="size-8 rounded-xl glass-pill text-text-muted hover:text-text-main hover:border-primary/35 flex items-center justify-center cursor-pointer transition-colors"
            title="Refresh health"
          >
            <RefreshCw className={`size-3.5 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        <div className="lg:col-span-7 rounded-2xl glass-subcard p-3.5 sm:p-4 flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-text-muted">Provider Circuits</span>
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 text-[11px] font-semibold">
                <CheckCircle2 className="size-3" />
                {summary.healthy || 0} Healthy
              </span>
              {(summary.cooldown || 0) > 0 && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400 text-[11px] font-semibold">
                  <Clock className="size-3" />
                  {summary.cooldown} Cooldown
                </span>
              )}
              {(summary.error || 0) > 0 && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-rose-500/15 text-rose-500 text-[11px] font-semibold">
                  <ShieldAlert className="size-3" />
                  {summary.error} Degraded
                </span>
              )}
            </div>
          </div>

          {degraded.length > 0 ? (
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
          ) : (
            <div className="flex items-center gap-2 text-xs text-text-muted py-1">
              <CheckCircle2 className="size-4 text-emerald-500 shrink-0" />
              <span>All connected provider accounts are operational with zero active 429 cooldowns.</span>
            </div>
          )}
        </div>

        <div className="lg:col-span-5 rounded-2xl glass-subcard p-3.5 sm:p-4 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-text-muted">
              <Wallet className="size-3.5 text-primary" />
              <span>Spend &amp; Budget</span>
            </span>
            <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${budget.enabled ? "bg-emerald-500/12 text-emerald-500" : "glass-pill text-text-muted"}`}>
              {budget.enabled ? "Guard Active" : "Monitoring"}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <p className="text-[10px] uppercase tracking-wider text-text-muted">Today</p>
              <p className="text-base font-bold font-mono text-text-main mt-0.5">
                ${(budget.spendToday || 0).toFixed(2)}
                {budget.enabled && budget.dailyUsd > 0 && (
                  <span className="text-[11px] font-normal text-text-muted"> / ${budget.dailyUsd.toFixed(0)}</span>
                )}
              </p>
              {budget.enabled && budget.dailyUsd > 0 && (
                <div className="mt-1.5 h-1.5 w-full rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${dailyPct >= 95 ? "bg-rose-500" : dailyPct >= 75 ? "bg-amber-500" : "bg-emerald-500"}`}
                    style={{ width: `${dailyPct}%` }}
                  />
                </div>
              )}
            </div>
            <div>
              <p className="text-[10px] uppercase tracking-wider text-text-muted">This Month</p>
              <p className="text-base font-bold font-mono text-text-main mt-0.5">
                ${(budget.spendMonth || 0).toFixed(2)}
                {budget.enabled && budget.monthlyUsd > 0 && (
                  <span className="text-[11px] font-normal text-text-muted"> / ${budget.monthlyUsd.toFixed(0)}</span>
                )}
              </p>
              {budget.enabled && budget.monthlyUsd > 0 && (
                <div className="mt-1.5 h-1.5 w-full rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${monthPct >= 95 ? "bg-rose-500" : monthPct >= 75 ? "bg-amber-500" : "bg-sky-500"}`}
                    style={{ width: `${monthPct}%` }}
                  />
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
