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

const fmtTokens = (n) => {
  if (n >= 1000000) return `${(n / 1000000).toFixed(1)}M`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}K`;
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
  tokens: { dataKey: "tokens", color: "#6366f1", gradId: "gradTokens", formatter: fmtTokens, label: "Tokens" },
  requests: { dataKey: "requests", color: "#14b8a6", gradId: "gradRequests", formatter: fmtRequests, label: "Requests" },
  cost: { dataKey: "cost", color: "#f59e0b", gradId: "gradCost", formatter: fmtCost, label: "Cost" },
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
    } catch (_) {
    } finally {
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
    const id = setInterval(() => fetchData(true), 5000);
    return () => clearInterval(id);
  }, [fetchData]);

  const cfg = VIEW_CONFIG[viewMode];
  const hasData = data.some((d) => (d[cfg.dataKey] || 0) > 0);
  const periodTotal = useMemo(
    () => data.reduce((sum, item) => sum + (item[cfg.dataKey] || 0), 0),
    [data, cfg.dataKey]
  );

  return (
    <Card className="flex min-w-0 flex-col gap-4 p-4 sm:p-5">
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between pb-3 border-b border-border/60">
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <span className="text-xs font-semibold text-text-main uppercase tracking-wider">
            Traffic &amp; Usage Trend
          </span>
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-emerald-500/25 bg-emerald-500/10 text-emerald-500 text-[10px] font-medium">
            <Radio className="size-2.5 animate-pulse" />
            Realtime
          </span>
          {!loading && (
            <span className="text-xs font-mono text-text-muted">
              Total: <strong className="text-text-main">{cfg.formatter(periodTotal)}</strong>
            </span>
          )}
        </div>

        <div
          className="grid w-full items-center gap-1 rounded-xl border border-border/70 bg-surface-2 p-1 sm:w-auto"
          style={{ gridTemplateColumns: `repeat(${VIEW_MODES.length}, minmax(0, 1fr))` }}
        >
          {VIEW_MODES.map((m) => (
            <button
              key={m.value}
              onClick={() => setViewMode(m.value)}
              className={`px-3 py-1 rounded-lg text-xs font-medium transition-all cursor-pointer ${
                viewMode === m.value
                  ? "bg-surface text-text-main font-semibold shadow-xs"
                  : "text-text-muted hover:text-text-main"
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="h-56 flex items-center justify-center text-text-muted text-sm">Loading...</div>
      ) : !hasData ? (
        <div className="h-56 flex items-center justify-center text-text-muted text-sm">No data for this period</div>
      ) : (
        <ResponsiveContainer width="100%" height={240}>
          <AreaChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
            <defs>
              <linearGradient id="gradTokens" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#6366f1" stopOpacity={0.32} />
                <stop offset="95%" stopColor="#6366f1" stopOpacity={0.02} />
              </linearGradient>
              <linearGradient id="gradRequests" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#14b8a6" stopOpacity={0.32} />
                <stop offset="95%" stopColor="#14b8a6" stopOpacity={0.02} />
              </linearGradient>
              <linearGradient id="gradCost" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#f59e0b" stopOpacity={0.32} />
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
                backgroundColor: "var(--color-surface)",
                border: "1px solid var(--color-border)",
                borderRadius: "12px",
                fontSize: "12px",
                boxShadow: "0 8px 24px rgba(0,0,0,0.15)",
              }}
              formatter={(value) => [cfg.formatter(value), cfg.label]}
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
