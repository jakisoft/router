"use client";

import { useState, useMemo } from "react";
import PropTypes from "prop-types";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Cell,
} from "recharts";
import Card from "@/shared/components/Card";

const COLORS = ["#6366f1", "#14b8a6", "#f59e0b", "#f43f5e", "#8b5cf6", "#06b6d4", "#10b981", "#f97316"];

const fmtFull = (n) => new Intl.NumberFormat("en-US").format(Math.round(Number(n || 0)));

const fmtTokens = (n) => {
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(1)}B`;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n || 0);
};

export default function ProviderBarChart({ byProvider }) {
  const [viewMode, setViewMode] = useState("tokens");

  const chartData = useMemo(() => {
    if (!byProvider) return [];
    return Object.entries(byProvider)
      .map(([id, data]) => ({
        name: id,
        tokens: (data.promptTokens || 0) + (data.completionTokens || 0),
        requests: data.requests || 0,
      }))
      .filter((d) => d[viewMode] > 0)
      .sort((a, b) => b[viewMode] - a[viewMode]);
  }, [byProvider, viewMode]);

  const fmt = viewMode === "tokens" ? fmtTokens : String;
  const label = viewMode === "tokens" ? "Tokens" : "Requests";
  const chartKey = chartData.map((d) => `${d.name}:${d[viewMode]}`).join("|");

  return (
    <Card className="flex min-w-0 flex-col gap-4 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-border/60">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-text-main uppercase tracking-wider">By Provider</span>
          <span className="px-2 py-0.5 rounded-full glass-pill text-[10px] font-mono text-text-muted">{chartData.length}</span>
        </div>
        <div className="grid grid-cols-2 items-center gap-1 rounded-2xl glass-pill p-1">
          <button
            type="button"
            onClick={() => setViewMode("tokens")}
            className={`px-2.5 py-1 rounded-xl text-xs font-medium transition-all cursor-pointer ${viewMode === "tokens" ? "bg-white/90 dark:bg-white/15 text-text-main font-semibold shadow-2xs" : "text-text-muted hover:text-text-main"}`}
          >
            Tokens
          </button>
          <button
            type="button"
            onClick={() => setViewMode("requests")}
            className={`px-2.5 py-1 rounded-xl text-xs font-medium transition-all cursor-pointer ${viewMode === "requests" ? "bg-white/90 dark:bg-white/15 text-text-main font-semibold shadow-2xs" : "text-text-muted hover:text-text-main"}`}
          >
            Requests
          </button>
        </div>
      </div>

      {!chartData.length ? (
        <div className="h-48 flex items-center justify-center text-text-muted text-sm rounded-2xl glass-subcard">No provider usage yet</div>
      ) : (
        <ResponsiveContainer width="100%" height={205}>
          <BarChart key={chartKey} data={chartData} margin={{ top: 6, right: 12, left: 0, bottom: 4 }}>
            <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.12} vertical={false} />
            <XAxis
              dataKey="name"
              tick={{ fontSize: 10, fill: "currentColor", fillOpacity: 0.6 }}
              tickLine={false}
              axisLine={false}
              interval={0}
              tickFormatter={(v) => v.length > 10 ? v.slice(0, 10) + "…" : v}
            />
            <YAxis
              tick={{ fontSize: 10, fill: "currentColor", fillOpacity: 0.55 }}
              tickLine={false}
              axisLine={false}
              tickFormatter={fmt}
              width={46}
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
              formatter={(value) => [fmtFull(value), label]}
            />
            <Bar dataKey={viewMode} radius={[8, 8, 2, 2]} isAnimationActive animationDuration={450}>
              {chartData.map((_, i) => (
                <Cell key={i} fill={COLORS[i % COLORS.length]} fillOpacity={0.88} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      )}
    </Card>
  );
}

ProviderBarChart.propTypes = {
  byProvider: PropTypes.object,
};
