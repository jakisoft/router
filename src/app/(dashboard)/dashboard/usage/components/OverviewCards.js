"use client";

import PropTypes from "prop-types";
import {
  Activity,
  DollarSign,
  ArrowUpRight,
  Database,
  ArrowDownLeft,
  Sparkles,
  Server,
  Cpu,
  Layers,
} from "lucide-react";

const fmt = (n) => new Intl.NumberFormat().format(n || 0);
const fmtCompact = (n) => {
  const v = Number(n || 0);
  if (v >= 1_000_000_000) return `${(v / 1_000_000_000).toFixed(2)}B`;
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(2)}M`;
  if (v >= 1_000) return `${(v / 1_000).toFixed(1)}K`;
  return String(v);
};
const fmtCost = (n) => `$${(n || 0).toFixed(2)}`;

export default function OverviewCards({ stats }) {
  const totalRequests = Number(stats.totalRequests || 0);
  const totalPrompt = Number(stats.totalPromptTokens || 0);
  const totalCached = Number(stats.totalCachedTokens || 0);
  const totalOutput = Number(stats.totalCompletionTokens || 0);
  const totalTokens = totalPrompt + totalOutput;
  const totalCost = Number(stats.totalCost || 0);
  const activeCount = Array.isArray(stats.activeRequests) ? stats.activeRequests.length : 0;

  const cacheHitRate = totalPrompt > 0 ? Math.min(100, Math.round((totalCached / totalPrompt) * 100)) : 0;
  const inputShare = totalTokens > 0 ? Math.round((totalPrompt / totalTokens) * 100) : 0;
  const outputShare = totalTokens > 0 ? Math.max(0, 100 - inputShare) : 0;
  const avgTokensPerReq = totalRequests > 0 ? Math.round(totalTokens / totalRequests) : 0;
  const avgCostPerReq = totalRequests > 0 ? totalCost / totalRequests : 0;

  const recent = Array.isArray(stats.recentRequests) ? stats.recentRequests : [];
  const okRecent = recent.filter((r) => !r.status || r.status === "ok" || r.status === "success").length;
  const successRate = recent.length > 0 ? Math.round((okRecent / recent.length) * 100) : 100;

  const topProvider = (() => {
    const entries = Object.entries(stats.byProvider || {});
    if (!entries.length) return null;
    entries.sort((a, b) => (b[1]?.requests || 0) - (a[1]?.requests || 0));
    return { name: entries[0][0], requests: entries[0][1]?.requests || 0 };
  })();

  const topModel = (() => {
    const entries = Object.values(stats.byModel || {});
    if (!entries.length) return null;
    entries.sort((a, b) => ((b.promptTokens || 0) + (b.completionTokens || 0)) - ((a.promptTokens || 0) + (a.completionTokens || 0)));
    return { name: entries[0]?.rawModel || "—", requests: entries[0]?.requests || 0 };
  })();

  const providerCount = Object.keys(stats.byProvider || {}).length;
  const modelCount = Object.keys(stats.byModel || {}).length;

  return (
    <div className="flex flex-col gap-3">
      <div className="grid min-w-0 grid-cols-2 md:grid-cols-6 lg:grid-cols-12 gap-3">
        <div className="min-w-0 col-span-2 md:col-span-3 lg:col-span-3 rounded-2xl glass-card border-primary/25 bg-gradient-to-br from-primary/[0.11] via-transparent to-transparent p-4 sm:p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-text-muted uppercase tracking-wider">
              Total Requests
            </span>
            <div className="size-8 rounded-xl bg-primary/14 text-primary ring-1 ring-primary/20 flex items-center justify-center shrink-0">
              <Activity className="size-4" />
            </div>
          </div>
          <div>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl sm:text-3xl font-bold tracking-tight text-text-main" title={fmt(totalRequests)}>
                {fmt(totalRequests)}
              </span>
              {activeCount > 0 && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/14 text-emerald-600 dark:text-emerald-400 text-[10px] font-semibold">
                  <span className="size-1.5 rounded-full bg-emerald-500 animate-ping" />
                  {activeCount} live
                </span>
              )}
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[10px]">
              <span className="px-2 py-0.5 rounded-full bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 font-semibold">
                {successRate}% OK
              </span>
              <span className="px-2 py-0.5 rounded-full glass-pill text-text-muted font-mono">
                {fmtCompact(avgTokensPerReq)} tok/req
              </span>
            </div>
          </div>
        </div>

        <div className="min-w-0 col-span-2 md:col-span-3 lg:col-span-3 rounded-2xl glass-card border-amber-500/25 bg-gradient-to-br from-amber-500/[0.10] via-transparent to-transparent p-4 sm:p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-text-muted uppercase tracking-wider">
              Estimated Cost
            </span>
            <div className="size-8 rounded-xl bg-amber-500/14 text-amber-500 ring-1 ring-amber-500/20 flex items-center justify-center shrink-0">
              <DollarSign className="size-4" />
            </div>
          </div>
          <div>
            <span className="text-2xl sm:text-3xl font-bold tracking-tight text-amber-500" title={`~${fmtCost(totalCost)}`}>
              ~{fmtCost(totalCost)}
            </span>
            <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[10px]">
              <span className="px-2 py-0.5 rounded-full glass-pill text-text-muted font-mono">
                ~${avgCostPerReq.toFixed(4)}/req
              </span>
              <span className="px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-600 dark:text-amber-400 font-medium">
                Est. value
              </span>
            </div>
          </div>
        </div>

        <div className="min-w-0 col-span-1 md:col-span-2 lg:col-span-2 rounded-2xl glass-card p-4 flex flex-col justify-between gap-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-semibold text-text-muted uppercase tracking-wider truncate">
              Input Tokens
            </span>
            <div className="size-6 rounded-lg bg-primary/12 text-primary flex items-center justify-center shrink-0">
              <ArrowUpRight className="size-3.5" />
            </div>
          </div>
          <div>
            <span className="text-lg sm:text-xl font-bold text-primary block truncate font-mono" title={fmt(totalPrompt)}>
              {fmtCompact(totalPrompt)}
            </span>
            <div className="mt-2 flex items-center gap-1.5">
              <div className="h-1.5 flex-1 rounded-full bg-black/8 dark:bg-white/10 overflow-hidden">
                <div className="h-full rounded-full bg-primary transition-all duration-300" style={{ width: `${inputShare}%` }} />
              </div>
              <span className="text-[10px] font-mono text-text-muted">{inputShare}%</span>
            </div>
          </div>
        </div>

        <div className="min-w-0 col-span-1 md:col-span-2 lg:col-span-2 rounded-2xl glass-card p-4 flex flex-col justify-between gap-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-semibold text-text-muted uppercase tracking-wider truncate">
              Cached
            </span>
            <div className="size-6 rounded-lg bg-sky-500/12 text-sky-500 flex items-center justify-center shrink-0">
              <Database className="size-3.5" />
            </div>
          </div>
          <div>
            <span className="text-lg sm:text-xl font-bold text-sky-500 block truncate font-mono" title={fmt(totalCached)}>
              {fmtCompact(totalCached)}
            </span>
            <div className="mt-2 flex items-center gap-1.5">
              <div className="h-1.5 flex-1 rounded-full bg-black/8 dark:bg-white/10 overflow-hidden">
                <div className="h-full rounded-full bg-sky-500 transition-all duration-300" style={{ width: `${cacheHitRate}%` }} />
              </div>
              <span className="text-[10px] font-mono text-sky-500 font-semibold">{cacheHitRate}% hit</span>
            </div>
          </div>
        </div>

        <div className="min-w-0 col-span-2 md:col-span-2 lg:col-span-2 rounded-2xl glass-card p-4 flex flex-col justify-between gap-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-semibold text-text-muted uppercase tracking-wider truncate">
              Output Tokens
            </span>
            <div className="size-6 rounded-lg bg-emerald-500/12 text-emerald-500 flex items-center justify-center shrink-0">
              <ArrowDownLeft className="size-3.5" />
            </div>
          </div>
          <div>
            <span className="text-lg sm:text-xl font-bold text-emerald-500 block truncate font-mono" title={fmt(totalOutput)}>
              {fmtCompact(totalOutput)}
            </span>
            <div className="mt-2 flex items-center gap-1.5">
              <div className="h-1.5 flex-1 rounded-full bg-black/8 dark:bg-white/10 overflow-hidden">
                <div className="h-full rounded-full bg-emerald-500 transition-all duration-300" style={{ width: `${outputShare}%` }} />
              </div>
              <span className="text-[10px] font-mono text-text-muted">{outputShare}%</span>
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        <div className="rounded-2xl glass-subcard px-3.5 py-2.5 flex items-center gap-2.5 min-w-0">
          <div className="size-7 rounded-xl bg-indigo-500/12 text-indigo-500 flex items-center justify-center shrink-0">
            <Sparkles className="size-3.5" />
          </div>
          <div className="min-w-0">
            <p className="text-[10px] uppercase tracking-wider text-text-muted">Total Volume</p>
            <p className="text-xs font-semibold font-mono text-text-main truncate" title={fmt(totalTokens)}>
              {fmtCompact(totalTokens)} tokens
            </p>
          </div>
        </div>

        <div className="rounded-2xl glass-subcard px-3.5 py-2.5 flex items-center gap-2.5 min-w-0">
          <div className="size-7 rounded-xl bg-emerald-500/12 text-emerald-500 flex items-center justify-center shrink-0">
            <Server className="size-3.5" />
          </div>
          <div className="min-w-0">
            <p className="text-[10px] uppercase tracking-wider text-text-muted">Top Provider</p>
            <p className="text-xs font-semibold text-text-main truncate">
              {topProvider ? `${topProvider.name} (${fmtCompact(topProvider.requests)})` : "—"}
            </p>
          </div>
        </div>

        <div className="rounded-2xl glass-subcard px-3.5 py-2.5 flex items-center gap-2.5 min-w-0">
          <div className="size-7 rounded-xl bg-primary/12 text-primary flex items-center justify-center shrink-0">
            <Cpu className="size-3.5" />
          </div>
          <div className="min-w-0">
            <p className="text-[10px] uppercase tracking-wider text-text-muted">Top Model</p>
            <p className="text-xs font-semibold font-mono text-text-main truncate" title={topModel?.name}>
              {topModel ? topModel.name : "—"}
            </p>
          </div>
        </div>

        <div className="rounded-2xl glass-subcard px-3.5 py-2.5 flex items-center gap-2.5 min-w-0">
          <div className="size-7 rounded-xl bg-sky-500/12 text-sky-500 flex items-center justify-center shrink-0">
            <Layers className="size-3.5" />
          </div>
          <div className="min-w-0">
            <p className="text-[10px] uppercase tracking-wider text-text-muted">Active Diversity</p>
            <p className="text-xs font-semibold text-text-main truncate">
              {providerCount} providers · {modelCount} models
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

OverviewCards.propTypes = {
  stats: PropTypes.object.isRequired,
};
