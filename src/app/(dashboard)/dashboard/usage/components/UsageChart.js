"use client";

import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import PropTypes from "prop-types";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import { Radio } from "lucide-react";
import Card from "@/shared/components/Card";
import { Skeleton } from "@/shared/components/Loading";

const fmtFull = (n) => new Intl.NumberFormat("en-US").format(Math.round(Number(n || 0)));

const fmtTokens = (n) => {
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(1)}B`;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n || 0);
};

const fmtCost = (n) => `$${(n || 0).toFixed(4)}`;
const fmtRequests = (n) => String(n || 0);

const VIEW_MODES = [
  { value: "tokens", label: "Tokens" },
  { value: "requests", label: "Requests" },
  { value: "cost", label: "Cost" },
];

const VIEW_CONFIG = {
  tokens: { dataKey: "tokens", color: "#6366f1", gradId: "gradTokens", formatter: fmtTokens, fullFormatter: fmtFull, label: "Tokens" },
  requests: { dataKey: "requests", color: "#14b8a6", gradId: "gradRequests", formatter: fmtRequests, fullFormatter: fmtFull, label: "Requests" },
  cost: { dataKey: "cost", color: "#f59e0b", gradId: "gradCost", formatter: fmtCost, fullFormatter: fmtCost, label: "Cost" },
};

export default function UsageChart({ period = "7d", refreshKey = 0 }) {
  const [data, setData] = useState([]);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState("tokens");
  const hasLoadedRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  const fetchData = useCallback(async (silent = false) => {
    if (!silent && !hasLoadedRef.current) setLoading(true);
    try {
      const res = await fetch(`/api/usage/chart?period=${period}&_t=${Date.now()}`, { cache: "no-store" });
      if (res.ok && mountedRef.current) {
        const json = await res.json();
        hasLoadedRef.current = true;
        setData(Array.isArray(json) ? json : []);
      }
    } catch {} finally {
      if (mountedRef.current) setLoading(false);
    }
  }, [period]);

  useEffect(() => {
    hasLoadedRef.current = false;
    fetchData(false);
  }, [fetchData]);

  useEffect(() => {
    if (refreshKey > 0) fetchData(true);
  }, [refreshKey, fetchData]);

  useEffect(() => {
    const id = setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      fetchData(true);
    }, 5000);
    return () => clearInterval(id);
  }, [fetchData]);

  const cfg = VIEW_CONFIG[viewMode];
  const hasData = data.some((d) => (d[cfg.dataKey] || 0) > 0);
  const { periodTotal, peakVal } = useMemo(() => {
    let sum = 0;
    let peak = 0;
    for (const item of data) {
      const v = item[cfg.dataKey] || 0;
      sum += v;
      if (v > peak) peak = v;
    }
    return { periodTotal: sum, peakVal: peak };
  }, [data, cfg.dataKey]);

  return (
    <Card className="flex min-w-0 flex-col gap-4 p-4 sm:p-5">
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between pb-3 border-b border-border/60">
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <span className="text-xs font-semibold text-text-main uppercase tracking-wider">
            Traffic &amp; Usage Trend
          </span>
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-emerald-500/25 bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 text-[10px] font-medium">
            <Radio className="size-2.5 animate-pulse" />
            Realtime
          </span>
          {!loading && (
            <div className="flex items-center gap-1.5 text-[11px] font-mono text-text-muted">
              <span className="px-2 py-0.5 rounded-full glass-pill tabular-nums">
                Total: <strong className="text-text-main">{cfg.fullFormatter(periodTotal)}</strong>
              </span>
              <span className="hidden sm:inline-flex px-2 py-0.5 rounded-full glass-pill tabular-nums">
                Peak: <strong className="text-text-main">{cfg.fullFormatter(peakVal)}</strong>
              </span>
            </div>
          )}
        </div>

        <div
          className="grid w-full items-center gap-1 rounded-2xl glass-pill p-1 sm:w-auto"
          style={{ gridTemplateColumns: `repeat(${VIEW_MODES.length}, minmax(0, 1fr))` }}
        >
          {VIEW_MODES.map((m) => (
            <button
              key={m.value}
              type="button"
              onClick={() => setViewMode(m.value)}
              className={`px-3 py-1 rounded-xl text-xs font-medium transition-all cursor-pointer ${
                viewMode === m.value
                  ? "bg-white/90 dark:bg-white/15 text-text-main font-semibold shadow-2xs"
                  : "text-text-muted hover:text-text-main"
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <Skeleton className="h-60 w-full rounded-2xl" />
      ) : !hasData ? (
        <div className="h-60 flex items-center justify-center text-text-muted text-sm rounded-2xl glass-subcard">No data for this period</div>
      ) : (
        <ResponsiveContainer width="100%" height={240}>
          <AreaChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
            <defs>
              <linearGradient id="gradTokens" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#6366f1" stopOpacity={0.34} />
                <stop offset="95%" stopColor="#6366f1" stopOpacity={0.02} />
              </linearGradient>
              <linearGradient id="gradRequests" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#14b8a6" stopOpacity={0.34} />
                <stop offset="95%" stopColor="#14b8a6" stopOpacity={0.02} />
              </linearGradient>
              <linearGradient id="gradCost" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#f59e0b" stopOpacity={0.34} />
                <stop offset="95%" stopColor="#f59e0b" stopOpacity={0.02} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.12} vertical={false} />
            <XAxis
              dataKey="label"
              tick={{ fontSize: 10, fill: "currentColor", fillOpacity: 0.55 }}
              tickLine={false}
              axisLine={false}
              interval="preserveStartEnd"
              minTickGap={24}
            />
            <YAxis
              tick={{ fontSize: 10, fill: "currentColor", fillOpacity: 0.55 }}
              tickLine={false}
              axisLine={false}
              tickFormatter={cfg.formatter}
              width={52}
            />
            <Tooltip
              contentStyle={{
                backgroundColor: "var(--glass-bg-strong)",
                backdropFilter: "blur(18px)",
                border: "1px solid var(--glass-hairline)",
                borderRadius: "14px",
                fontSize: "12px",
                boxShadow: "0 12px 32px rgba(0,0,0,0.22)",
              }}
              formatter={(value) => [cfg.fullFormatter(value), cfg.label]}
            />
            <Area
              key={`area-${period}-${viewMode}`}
              type="monotone"
              dataKey={cfg.dataKey}
              stroke={cfg.color}
              strokeWidth={2.25}
              fill={`url(#${cfg.gradId})`}
              dot={false}
              activeDot={{ r: 5, strokeWidth: 2 }}
              isAnimationActive
              animationDuration={450}
            />
          </AreaChart>
        </ResponsiveContainer>
      )}
    </Card>
  );
}

UsageChart.propTypes = {
  period: PropTypes.string,
  refreshKey: PropTypes.number,
};
