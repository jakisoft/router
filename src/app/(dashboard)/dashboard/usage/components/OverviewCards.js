"use client";

import PropTypes from "prop-types";
import {
  Activity,
  DollarSign,
  Database,
  Layers,
} from "lucide-react";

const fmtFull = (n) => new Intl.NumberFormat("en-US").format(Math.round(Number(n || 0)));

const fmtCompactMobile = (n) => {
  const v = Number(n || 0);
  if (v >= 1_000_000_000) return `${(v / 1_000_000_000).toFixed(2)}B`;
  if (v >= 10_000_000) return `${(v / 1_000_000).toFixed(2)}M`;
  return fmtFull(v);
};

const fmtCost = (n) => {
  const v = Number(n || 0);
  if (v >= 1000) return `$${new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v)}`;
  return `$${v.toFixed(2)}`;
};

function AdaptiveNumber({ value, className = "" }) {
  const full = fmtFull(value);
  const compact = fmtCompactMobile(value);
  const needsMobileCompact = full !== compact;
  if (!needsMobileCompact) {
    return (
      <span className={`tabular-nums ${className}`} title={full}>
        {full}
      </span>
    );
  }
  return (
    <span className={`tabular-nums ${className}`} title={full}>
      <span className="hidden sm:inline">{full}</span>
      <span className="sm:hidden">{compact}</span>
    </span>
  );
}

export default function OverviewCards({ stats }) {
  const totalRequests = Number(stats.totalRequests || 0);
  const totalPrompt = Number(stats.totalPromptTokens || 0);
  const totalCached = Number(stats.totalCachedTokens || 0);
  const totalOutput = Number(stats.totalCompletionTokens || 0);
  const totalTokens = totalPrompt + totalOutput;
  const totalCost = Number(stats.totalCost || 0);
  const activeCount = Array.isArray(stats.activeRequests) ? stats.activeRequests.length : 0;

  const nonCachedInput = Math.max(0, totalPrompt - totalCached);
  const cacheHitRate = totalPrompt > 0 ? Math.min(100, Math.round((totalCached / totalPrompt) * 100)) : 0;
  const inputBarPct = totalTokens > 0 ? (nonCachedInput / totalTokens) * 100 : 0;
  const cachedBarPct = totalTokens > 0 ? (totalCached / totalTokens) * 100 : 0;
  const outputBarPct = totalTokens > 0 ? (totalOutput / totalTokens) * 100 : 0;

  const avgTokensPerReq = totalRequests > 0 ? Math.round(totalTokens / totalRequests) : 0;
  const avgCostPerReq = totalRequests > 0 ? totalCost / totalRequests : 0;

  const recent = Array.isArray(stats.recentRequests) ? stats.recentRequests : [];
  const okRecent = recent.filter((r) => !r.status || r.status === "ok" || r.status === "success").length;
  const successRate = recent.length > 0 ? Math.round((okRecent / recent.length) * 100) : 100;

  const providerCount = Object.keys(stats.byProvider || {}).length;
  const modelCount = Object.keys(stats.byModel || {}).length;

  return (
    <div className="grid min-w-0 grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
      <div className="min-w-0 rounded-2xl glass-card border-primary/25 bg-gradient-to-br from-primary/[0.09] via-transparent to-transparent p-4 sm:p-5 flex flex-col justify-between gap-3.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold text-text-muted uppercase tracking-wider">
            Total Tokens
          </span>
          <div className="size-8 rounded-xl bg-primary/14 text-primary ring-1 ring-primary/20 flex items-center justify-center shrink-0">
            <Layers className="size-4" />
          </div>
        </div>
        <div className="min-w-0">
          <AdaptiveNumber
            value={totalTokens}
            className="text-xl sm:text-2xl font-bold tracking-tight text-text-main block truncate font-mono"
          />
          <div className="mt-2.5 h-1.5 w-full rounded-full bg-black/8 dark:bg-white/10 overflow-hidden flex">
            <div className="h-full bg-indigo-500 transition-all duration-300" style={{ width: `${inputBarPct}%` }} />
            <div className="h-full bg-sky-400 transition-all duration-300" style={{ width: `${cachedBarPct}%` }} />
            <div className="h-full bg-emerald-500 transition-all duration-300" style={{ width: `${outputBarPct}%` }} />
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10.5px] font-mono text-text-muted">
            <span className="inline-flex items-center gap-1" title={`Input: ${fmtFull(totalPrompt)}`}>
              <span className="size-1.5 rounded-full bg-indigo-500" />
              In <strong className="text-text-main tabular-nums">{fmtFull(totalPrompt)}</strong>
            </span>
            <span className="inline-flex items-center gap-1" title={`Output: ${fmtFull(totalOutput)}`}>
              <span className="size-1.5 rounded-full bg-emerald-500" />
              Out <strong className="text-text-main tabular-nums">{fmtFull(totalOutput)}</strong>
            </span>
          </div>
        </div>
      </div>

      <div className="min-w-0 rounded-2xl glass-card p-4 sm:p-5 flex flex-col justify-between gap-3.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold text-text-muted uppercase tracking-wider">
            Total Requests
          </span>
          <div className="size-8 rounded-xl bg-emerald-500/14 text-emerald-500 ring-1 ring-emerald-500/20 flex items-center justify-center shrink-0">
            <Activity className="size-4" />
          </div>
        </div>
        <div className="min-w-0">
          <div className="flex items-baseline gap-2 flex-wrap">
            <AdaptiveNumber
              value={totalRequests}
              className="text-xl sm:text-2xl font-bold tracking-tight text-text-main font-mono"
            />
            {activeCount > 0 && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/14 text-emerald-600 dark:text-emerald-400 text-[10px] font-semibold">
                <span className="size-1.5 rounded-full bg-emerald-500 animate-ping" />
                {activeCount} live
              </span>
            )}
          </div>
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[10.5px]">
            <span className="px-2 py-0.5 rounded-full bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 font-semibold tabular-nums">
              {successRate}% OK
            </span>
            <span className="px-2 py-0.5 rounded-full glass-pill text-text-muted font-mono tabular-nums">
              {fmtFull(avgTokensPerReq)} tok/req
            </span>
          </div>
        </div>
      </div>

      <div className="min-w-0 rounded-2xl glass-card border-amber-500/20 bg-gradient-to-br from-amber-500/[0.08] via-transparent to-transparent p-4 sm:p-5 flex flex-col justify-between gap-3.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold text-text-muted uppercase tracking-wider">
            Estimated Cost
          </span>
          <div className="size-8 rounded-xl bg-amber-500/14 text-amber-500 ring-1 ring-amber-500/20 flex items-center justify-center shrink-0">
            <DollarSign className="size-4" />
          </div>
        </div>
        <div className="min-w-0">
          <span
            className="text-xl sm:text-2xl font-bold tracking-tight text-amber-500 font-mono tabular-nums block truncate"
            title={`$${totalCost.toFixed(6)}`}
          >
            {fmtCost(totalCost)}
          </span>
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[10.5px]">
            <span className="px-2 py-0.5 rounded-full glass-pill text-text-muted font-mono tabular-nums">
              ${avgCostPerReq.toFixed(4)}/req
            </span>
            <span className="px-2 py-0.5 rounded-full glass-pill text-text-muted tabular-nums">
              {providerCount} prov · {modelCount} mod
            </span>
          </div>
        </div>
      </div>

      <div className="min-w-0 rounded-2xl glass-card p-4 sm:p-5 flex flex-col justify-between gap-3.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold text-text-muted uppercase tracking-wider">
            Cached Tokens
          </span>
          <div className="size-8 rounded-xl bg-sky-500/14 text-sky-500 ring-1 ring-sky-500/20 flex items-center justify-center shrink-0">
            <Database className="size-4" />
          </div>
        </div>
        <div className="min-w-0">
          <AdaptiveNumber
            value={totalCached}
            className="text-xl sm:text-2xl font-bold tracking-tight text-sky-500 block truncate font-mono"
          />
          <div className="mt-2.5 flex items-center gap-2">
            <div className="h-1.5 flex-1 rounded-full bg-black/8 dark:bg-white/10 overflow-hidden">
              <div className="h-full rounded-full bg-sky-500 transition-all duration-300" style={{ width: `${cacheHitRate}%` }} />
            </div>
            <span className="text-[10.5px] font-mono text-sky-500 font-semibold tabular-nums shrink-0">
              {cacheHitRate}% hit
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

OverviewCards.propTypes = {
  stats: PropTypes.object.isRequired,
};
