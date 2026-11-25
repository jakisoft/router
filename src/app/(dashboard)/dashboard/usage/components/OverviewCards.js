"use client";

import PropTypes from "prop-types";
import { Activity, DollarSign, ArrowUpRight, Database, ArrowDownLeft } from "lucide-react";

const fmt = (n) => new Intl.NumberFormat().format(n || 0);
const fmtCost = (n) => `$${(n || 0).toFixed(2)}`;

export default function OverviewCards({ stats }) {
  return (
    <div className="grid min-w-0 grid-cols-2 md:grid-cols-6 lg:grid-cols-12 gap-2.5 sm:gap-3.5">
      <div className="min-w-0 col-span-2 md:col-span-3 lg:col-span-3 rounded-2xl border border-primary/20 bg-gradient-to-br from-primary/[0.07] via-surface to-surface p-3.5 sm:p-4.5 flex flex-col justify-between shadow-2xs">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold text-text-muted uppercase tracking-wider">
            Total Requests
          </span>
          <div className="size-7 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
            <Activity className="size-3.5" />
          </div>
        </div>
        <div className="mt-2.5">
          <span className="text-xl sm:text-2xl font-bold tracking-tight text-text-main" title={fmt(stats.totalRequests)}>
            {fmt(stats.totalRequests)}
          </span>
          <p className="text-[10px] text-text-muted mt-0.5">Aggregated across all gateways</p>
        </div>
      </div>

      <div className="min-w-0 col-span-2 md:col-span-3 lg:col-span-3 rounded-2xl border border-amber-500/20 bg-gradient-to-br from-amber-500/[0.07] via-surface to-surface p-3.5 sm:p-4.5 flex flex-col justify-between shadow-2xs">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold text-text-muted uppercase tracking-wider">
            Est. Cost
          </span>
          <div className="size-7 rounded-xl bg-amber-500/10 text-amber-500 flex items-center justify-center shrink-0">
            <DollarSign className="size-3.5" />
          </div>
        </div>
        <div className="mt-2.5">
          <span className="text-xl sm:text-2xl font-bold tracking-tight text-amber-500" title={`~${fmtCost(stats.totalCost)}`}>
            ~{fmtCost(stats.totalCost)}
          </span>
          <p className="text-[10px] text-text-muted mt-0.5">Estimated, not actual billing</p>
        </div>
      </div>

      <div className="min-w-0 col-span-1 md:col-span-2 lg:col-span-2 rounded-2xl border border-border/70 bg-surface/90 p-3 sm:p-4 flex flex-col justify-between shadow-2xs">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10px] font-medium text-text-muted uppercase tracking-wide truncate">
            Input Tokens
          </span>
          <ArrowUpRight className="size-3 text-primary shrink-0 opacity-70" />
        </div>
        <div className="mt-2">
          <span className="text-sm sm:text-lg font-bold text-primary block truncate" title={fmt(stats.totalPromptTokens)}>
            {fmt(stats.totalPromptTokens)}
          </span>
        </div>
      </div>

      <div className="min-w-0 col-span-1 md:col-span-2 lg:col-span-2 rounded-2xl border border-border/70 bg-surface/90 p-3 sm:p-4 flex flex-col justify-between shadow-2xs">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10px] font-medium text-text-muted uppercase tracking-wide truncate">
            Cached
          </span>
          <Database className="size-3 text-sky-500 shrink-0 opacity-70" />
        </div>
        <div className="mt-2">
          <span className="text-sm sm:text-lg font-bold text-sky-500 block truncate" title={fmt(stats.totalCachedTokens)}>
            {fmt(stats.totalCachedTokens)}
          </span>
        </div>
      </div>

      <div className="min-w-0 col-span-2 md:col-span-2 lg:col-span-2 rounded-2xl border border-border/70 bg-surface/90 p-3 sm:p-4 flex flex-col justify-between shadow-2xs">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10px] font-medium text-text-muted uppercase tracking-wide truncate">
            Output Tokens
          </span>
          <ArrowDownLeft className="size-3 text-emerald-500 shrink-0 opacity-70" />
        </div>
        <div className="mt-2">
          <span className="text-sm sm:text-lg font-bold text-emerald-500 block truncate" title={fmt(stats.totalCompletionTokens)}>
            {fmt(stats.totalCompletionTokens)}
          </span>
        </div>
      </div>
    </div>
  );
}

OverviewCards.propTypes = {
  stats: PropTypes.object.isRequired,
};
