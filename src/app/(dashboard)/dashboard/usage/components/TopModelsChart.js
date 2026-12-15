"use client";

import { useState, useMemo } from "react";
import PropTypes from "prop-types";
import Card from "@/shared/components/Card";

const COLORS = [
  "bg-primary",
  "bg-indigo-500",
  "bg-teal-500",
  "bg-amber-500",
  "bg-rose-500",
  "bg-violet-500",
];

const fmtFull = (n) => new Intl.NumberFormat("en-US").format(Math.round(Number(n || 0)));
const fmtCost = (n) => `$${Number(n || 0).toFixed(2)}`;

export default function TopModelsChart({ byModel }) {
  const [viewMode, setViewMode] = useState("tokens");

  const { rows, total } = useMemo(() => {
    if (!byModel) return { rows: [], total: 0 };
    const grouped = new Map();
    for (const data of Object.values(byModel)) {
      const name = data?.rawModel || "Unknown";
      const prev = grouped.get(name) || { name, tokens: 0, requests: 0, cost: 0 };
      prev.tokens += (data.promptTokens || 0) + (data.completionTokens || 0);
      prev.requests += data.requests || 0;
      prev.cost += Number(data.cost || 0);
      grouped.set(name, prev);
    }
    const all = Array.from(grouped.values()).filter((d) => d[viewMode] > 0);
    const sum = all.reduce((acc, item) => acc + item[viewMode], 0);
    const top = all.sort((a, b) => b[viewMode] - a[viewMode]).slice(0, 6);
    return { rows: top, total: sum };
  }, [byModel, viewMode]);

  const formatValue = viewMode === "cost" ? fmtCost : fmtFull;

  return (
    <Card className="flex min-w-0 flex-col gap-4 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-border/60">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-text-main uppercase tracking-wider">Top Models</span>
          <span className="px-2 py-0.5 rounded-full glass-pill text-[10px] font-mono text-text-muted">Top {rows.length || 6}</span>
        </div>
        <div className="inline-flex items-center gap-1 rounded-2xl glass-pill p-1">
          {[
            { value: "tokens", label: "Tokens" },
            { value: "requests", label: "Requests" },
            { value: "cost", label: "Cost" },
          ].map((m) => (
            <button
              key={m.value}
              type="button"
              onClick={() => setViewMode(m.value)}
              className={`px-2.5 py-1 rounded-xl text-xs font-medium transition-all cursor-pointer ${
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

      {rows.length === 0 ? (
        <div className="h-44 flex items-center justify-center text-text-muted text-sm rounded-2xl glass-subcard">No model usage yet</div>
      ) : (
        <div className="flex flex-col gap-3">
          {rows.map((item, i) => {
            const pct = total > 0 ? Math.max(2, Math.round((item[viewMode] / total) * 100)) : 0;
            return (
              <div key={item.name} className="space-y-1.5 min-w-0">
                <div className="flex items-center justify-between gap-3 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-[10px] font-mono text-text-muted w-4 shrink-0">#{i + 1}</span>
                    <span className="font-mono font-medium text-text-main truncate" data-i18n-skip="true" title={item.name}>
                      {item.name}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 font-mono tabular-nums">
                    <span className="font-semibold text-text-main">{formatValue(item[viewMode])}</span>
                    <span className="text-[10.5px] text-text-muted w-9 text-right">{pct}%</span>
                  </div>
                </div>
                <div className="h-1.5 w-full rounded-full bg-black/8 dark:bg-white/10 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${COLORS[i % COLORS.length]}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}

TopModelsChart.propTypes = {
  byModel: PropTypes.object,
};
