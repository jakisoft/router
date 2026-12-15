"use client";

import { useMemo } from "react";
import PropTypes from "prop-types";
import {
  Gauge,
  Layers,
  Database,
  BarChart3,
  CircleDollarSign,
} from "lucide-react";
import AdaptiveNumber, { formatCompactNumber } from "@/shared/components/AdaptiveNumber";

const fmtCost = (n) => {
  const v = Number(n || 0);
  if (v >= 1000) return `$${new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v)}`;
  if (v >= 100) return `$${v.toFixed(2)}`;
  return `$${v.toFixed(4)}`;
};

const fmtCompactCost = (n) => {
  const v = Number(n || 0);
  if (v >= 10_000) return `$${formatCompactNumber(v)}`;
  if (v >= 100) return `$${v.toFixed(2)}`;
  return `$${v.toFixed(2)}`;
};

function buildSmoothSparklinePaths(values, width = 260, height = 42, padY = 5) {
  const raw = Array.isArray(values) ? values.map((v) => Math.max(0, Number(v || 0))) : [];
  const data = raw.length >= 2 ? raw : [0, 0, 0, 0, 0, 0, 0, 0];
  const maxVal = Math.max(...data, 0);
  const usableH = height - padY * 2;
  const baselineY = height - padY;

  const pts = data.map((v, i) => {
    const x = (i / (data.length - 1)) * width;
    const norm = maxVal > 0 ? v / maxVal : 0;
    const y = baselineY - norm * usableH;
    return { x, y };
  });

  let line = `M ${pts[0].x.toFixed(2)} ${pts[0].y.toFixed(2)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];

    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = Math.max(padY, Math.min(baselineY, p1.y + (p2.y - p0.y) / 6));
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = Math.max(padY, Math.min(baselineY, p2.y - (p3.y - p1.y) / 6));

    line += ` C ${cp1x.toFixed(2)} ${cp1y.toFixed(2)}, ${cp2x.toFixed(2)} ${cp2y.toFixed(2)}, ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`;
  }

  const area = `${line} L ${width} ${height} L 0 ${height} Z`;
  return { line, area };
}

function SparklineWave({ values, stroke, gradId, stopOpacity = 0.28 }) {
  const { line, area } = useMemo(() => buildSmoothSparklinePaths(values), [values]);
  return (
    <svg
      viewBox="0 0 260 42"
      preserveAspectRatio="none"
      className="w-full h-10 sm:h-11 block overflow-visible"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={stroke} stopOpacity={stopOpacity} />
          <stop offset="100%" stopColor={stroke} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={area} fill={`url(#${gradId})`} />
      <path
        d={line}
        fill="none"
        stroke={stroke}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

export default function OverviewCards({ stats, chartData = [] }) {
  const totalRequests = Number(stats.totalRequests || 0);
  const totalPrompt = Number(stats.totalPromptTokens || 0);
  const totalCached = Number(stats.totalCachedTokens || 0);
  const totalOutput = Number(stats.totalCompletionTokens || 0);
  const totalCost = Number(stats.totalCost || 0);
  const activeCount = Array.isArray(stats.activeRequests) ? stats.activeRequests.length : 0;

  const series = useMemo(() => {
    const arr = Array.isArray(chartData) ? chartData : [];
    return {
      requests: arr.map((b) => b.requests || 0),
      prompt: arr.map((b) => b.promptTokens ?? b.tokens ?? 0),
      cached: arr.map((b) => b.cachedTokens || 0),
      output: arr.map((b) => b.completionTokens || 0),
      cost: arr.map((b) => b.cost || 0),
    };
  }, [chartData]);

  return (
    <div className="flex flex-col gap-2.5">
      <div className="grid min-w-0 grid-cols-2 lg:grid-cols-6 gap-3">
        <div className="relative overflow-hidden min-w-0 col-span-2 sm:col-span-1 lg:col-span-2 rounded-2xl border border-primary/40 bg-gradient-to-br from-primary/90 via-primary/75 to-indigo-600/85 p-4 sm:p-5 flex flex-col justify-between gap-2 text-white shadow-[0_12px_32px_-12px_rgba(229,106,74,0.5)]">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-medium text-white/85 tracking-wide">
                  Total Requests
                </span>
                {activeCount > 0 && (
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-white/20 text-white text-[10px] font-semibold">
                    <span className="size-1.5 rounded-full bg-emerald-300 animate-ping" />
                    {activeCount} live
                  </span>
                )}
              </div>
              <AdaptiveNumber
                value={totalRequests}
                className="mt-1 text-2xl sm:text-3xl font-bold tracking-tight font-mono tabular-nums"
              />
            </div>
            <Gauge className="size-8 sm:size-9 text-white/25 shrink-0 stroke-[1.5]" />
          </div>
          <div className="-mx-1 -mb-1.5 pt-1">
            <SparklineWave values={series.requests} stroke="#ffffff" gradId="sparkReq" stopOpacity={0.32} />
          </div>
        </div>

        <div className="relative overflow-hidden min-w-0 col-span-1 lg:col-span-2 rounded-2xl glass-card p-4 sm:p-5 flex flex-col justify-between gap-2">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              <span className="text-[11px] font-medium text-text-muted tracking-wide block truncate">
                Total Input Tokens
              </span>
              <AdaptiveNumber
                value={totalPrompt}
                className="mt-1 text-lg sm:text-2xl xl:text-[26px] font-bold tracking-tight text-text-main font-mono tabular-nums"
              />
            </div>
            <Layers className="size-7 sm:size-8 text-text-muted/25 shrink-0 stroke-[1.5]" />
          </div>
          <div className="-mx-1 -mb-1.5 pt-1">
            <SparklineWave values={series.prompt} stroke="#818cf8" gradId="sparkInput" stopOpacity={0.28} />
          </div>
        </div>

        <div className="relative overflow-hidden min-w-0 col-span-1 lg:col-span-2 rounded-2xl glass-card p-4 sm:p-5 flex flex-col justify-between gap-2">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              <span className="text-[11px] font-medium text-text-muted tracking-wide block truncate">
                Cached Tokens
              </span>
              <AdaptiveNumber
                value={totalCached}
                className="mt-1 text-lg sm:text-2xl xl:text-[26px] font-bold tracking-tight text-text-main font-mono tabular-nums"
              />
            </div>
            <Database className="size-7 sm:size-8 text-text-muted/25 shrink-0 stroke-[1.5]" />
          </div>
          <div className="-mx-1 -mb-1.5 pt-1">
            <SparklineWave values={series.cached} stroke="#38bdf8" gradId="sparkCached" stopOpacity={0.28} />
          </div>
        </div>

        <div className="relative overflow-hidden min-w-0 col-span-1 lg:col-span-3 rounded-2xl glass-card p-4 sm:p-5 flex flex-col justify-between gap-2">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              <span className="text-[11px] font-medium text-text-muted tracking-wide block truncate">
                Output Tokens
              </span>
              <AdaptiveNumber
                value={totalOutput}
                className="mt-1 text-lg sm:text-2xl xl:text-[26px] font-bold tracking-tight text-text-main font-mono tabular-nums"
              />
            </div>
            <BarChart3 className="size-7 sm:size-8 text-text-muted/25 shrink-0 stroke-[1.5]" />
          </div>
          <div className="-mx-1 -mb-1.5 pt-1">
            <SparklineWave values={series.output} stroke="#10b981" gradId="sparkOutput" stopOpacity={0.28} />
          </div>
        </div>

        <div className="relative overflow-hidden min-w-0 col-span-1 lg:col-span-3 rounded-2xl glass-card p-4 sm:p-5 flex flex-col justify-between gap-2">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              <span className="text-[11px] font-medium text-text-muted tracking-wide block truncate">
                Est. Cost
              </span>
              <AdaptiveNumber
                fullText={`~${fmtCost(totalCost)}`}
                compactText={`~${fmtCompactCost(totalCost)}`}
                title={`~$${totalCost.toFixed(6)}`}
                className="mt-1 text-lg sm:text-2xl xl:text-[26px] font-bold tracking-tight text-text-main font-mono tabular-nums"
              />
              <span className="text-[10px] text-text-muted/75 block mt-0.5 truncate">
                Estimated, not actual billing
              </span>
            </div>
            <CircleDollarSign className="size-7 sm:size-8 text-text-muted/25 shrink-0 stroke-[1.5]" />
          </div>
          <div className="-mx-1 -mb-1.5 pt-0.5">
            <SparklineWave values={series.cost} stroke="#f59e0b" gradId="sparkCost" stopOpacity={0.28} />
          </div>
        </div>
      </div>

      <p className="text-[11px] text-text-muted/75 px-0.5">
        Some providers do not report token usage — their requests are counted, but token and cost totals may undercount.
      </p>
    </div>
  );
}

OverviewCards.propTypes = {
  stats: PropTypes.object.isRequired,
  chartData: PropTypes.array,
};
