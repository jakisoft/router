"use client";

import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { Radio, RefreshCw, Loader2, Clock, ArrowUp, ArrowDown } from "lucide-react";
import { FREE_PROVIDERS, AI_PROVIDERS } from "@/shared/constants/providers";
import Badge from "./Badge";
import Card from "./Card";
import { UsagePageSkeleton } from "./Loading";
import OverviewCards from "@/app/(dashboard)/dashboard/usage/components/OverviewCards";
import UsageTable, { fmt, fmtTime } from "@/app/(dashboard)/dashboard/usage/components/UsageTable";
import dynamic from "next/dynamic";

function isLLMProvider(id) {
  const p = AI_PROVIDERS[id];
  if (!p?.serviceKinds) return true;
  return p.serviceKinds.includes("llm");
}

const ProviderTopology = dynamic(() => import("@/app/(dashboard)/dashboard/usage/components/ProviderTopology"), { ssr: false });
const UsageChart = dynamic(() => import("@/app/(dashboard)/dashboard/usage/components/UsageChart"), { ssr: false });
const ProviderBarChart = dynamic(() => import("@/app/(dashboard)/dashboard/usage/components/ProviderBarChart"), { ssr: false });
const TopModelsChart = dynamic(() => import("@/app/(dashboard)/dashboard/usage/components/TopModelsChart"), { ssr: false });

function timeAgo(timestamp) {
  const diff = Math.floor((Date.now() - new Date(timestamp)) / 1000);
  if (diff < 60) return `${diff}s ago`;
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return `${Math.floor(diff / 86400)}d ago`;
}

function TimeAgo({ timestamp }) {
  const [, setTick] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => setTick((t) => t + 1), 1000);
    return () => clearInterval(timer);
  }, []);

  return <>{timeAgo(timestamp)}</>;
}

function fmtLatency(ms) {
  const n = Number(ms || 0);
  if (!Number.isFinite(n) || n <= 0) return "—";
  if (n < 1000) return `${Math.round(n)}ms`;
  return `${(n / 1000).toFixed(1)}s`;
}

function RecentRequests({ requests = [] }) {
  return (
    <div className="flex min-w-0 flex-col overflow-hidden h-[320px] sm:h-[480px] rounded-2xl glass-card">
      <div className="px-4 py-3 border-b border-border/60 shrink-0 flex items-center justify-between">
        <span className="text-xs font-semibold text-text-main uppercase tracking-wider">Recent Requests</span>
        <span className="px-2 py-0.5 rounded-full glass-pill text-[10px] text-text-muted font-mono tabular-nums">{requests.length} logged</span>
      </div>

      {!requests.length ? (
        <div className="flex-1 flex flex-col items-center justify-center text-text-muted text-xs p-4 text-center">
          <Clock className="size-6 mb-1.5 opacity-40" />
          <span>No incoming requests recorded yet.</span>
        </div>
      ) : (
        <div className="flex-1 overflow-auto custom-scrollbar">
          <table className="w-full min-w-[320px] border-collapse text-xs">
            <thead className="sticky top-0 bg-white/75 dark:bg-[#1a1c23]/85 backdrop-blur-md z-10 border-b border-border/60">
              <tr>
                <th className="py-2 pl-3 pr-2 text-left font-semibold text-text-muted">Model</th>
                <th className="py-2 px-2 text-right font-semibold text-text-muted whitespace-nowrap">In / Out</th>
                <th className="py-2 px-2 text-right font-semibold text-text-muted whitespace-nowrap">Latency</th>
                <th className="py-2 pr-3 pl-2 text-right font-semibold text-text-muted whitespace-nowrap">When</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/40">
              {requests.map((r, i) => {
                const ok = !r.status || r.status === "ok" || r.status === "success";
                return (
                  <tr key={i} className="hover:bg-black/[0.03] dark:hover:bg-white/[0.04] transition-colors">
                    <td className="py-2 pl-3 pr-2 max-w-[160px]">
                      <div className="flex items-start gap-2 min-w-0">
                        <span className={`mt-1.5 block size-1.5 rounded-full shrink-0 ${ok ? "bg-emerald-500" : "bg-rose-500"}`} />
                        <div className="min-w-0">
                          <div className="font-mono truncate text-text-main text-[11px] font-medium" title={r.model} data-i18n-skip="true">
                            {r.model}
                          </div>
                          {r.provider && (
                            <div className="text-[10px] text-text-muted/75 truncate" data-i18n-skip="true">
                              {r.provider}
                            </div>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="py-2 px-2 text-right whitespace-nowrap text-[11px] font-mono tabular-nums">
                      <span className="text-indigo-500 dark:text-indigo-400 font-medium">{fmt(r.promptTokens)}↑</span>
                      <span className="mx-1" />
                      <span className="text-emerald-500 font-medium">{fmt(r.completionTokens)}↓</span>
                    </td>
                    <td className="py-2 px-2 text-right whitespace-nowrap text-[11px] font-mono text-text-muted tabular-nums">
                      {fmtLatency(r.latencyMs)}
                    </td>
                    <td className="py-2 pr-3 pl-2 text-right text-text-muted whitespace-nowrap text-[10px] tabular-nums">
                      <TimeAgo timestamp={r.timestamp} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function sortData(dataMap, pendingMap = {}, sortBy, sortOrder) {
  return Object.entries(dataMap || {})
    .map(([key, data]) => {
      const totalTokens = (data.promptTokens || 0) + (data.completionTokens || 0);
      const totalCost = data.cost || 0;
      const cachedTokens = data.cachedTokens || 0;
      const nonCachedInput = Math.max(0, (data.promptTokens || 0) - cachedTokens);
      const inputCost = totalTokens > 0 ? nonCachedInput * (totalCost / totalTokens) : 0;
      const cachedCost = totalTokens > 0 ? cachedTokens * (totalCost / totalTokens) : 0;
      const outputCost = totalTokens > 0 ? (data.completionTokens || 0) * (totalCost / totalTokens) : 0;
      return { ...data, key, totalTokens, totalCost, inputCost, cachedCost, outputCost, pending: pendingMap[key] || 0 };
    })
    .sort((a, b) => {
      let valA = a[sortBy];
      let valB = b[sortBy];
      if (typeof valA === "string") valA = valA.toLowerCase();
      if (typeof valB === "string") valB = valB.toLowerCase();
      if (valA < valB) return sortOrder === "asc" ? -1 : 1;
      if (valA > valB) return sortOrder === "asc" ? 1 : -1;
      return 0;
    });
}

function getGroupKey(item, keyField) {
  switch (keyField) {
    case "rawModel": return item.rawModel || "Unknown Model";
    case "accountName": return item.accountName || `Account ${item.connectionId?.slice(0, 8)}...` || "Unknown Account";
    case "keyName": return item.apiKeyMasked ? `${item.keyName} (${item.apiKeyMasked})` : item.keyName || "Unknown Key";
    case "endpoint": return item.endpoint || "Unknown Endpoint";
    default: return item[keyField] || "Unknown";
  }
}

function groupDataByKey(data, keyField) {
  if (!Array.isArray(data)) return [];
  const groups = {};
  data.forEach((item) => {
    const gk = getGroupKey(item, keyField);
    if (!groups[gk]) {
      groups[gk] = {
        groupKey: gk,
        summary: { requests: 0, promptTokens: 0, completionTokens: 0, cachedTokens: 0, totalTokens: 0, cost: 0, inputCost: 0, cachedCost: 0, outputCost: 0, lastUsed: null, pending: 0 },
        items: [],
      };
    }
    const s = groups[gk].summary;
    s.requests += item.requests || 0;
    s.promptTokens += item.promptTokens || 0;
    s.completionTokens += item.completionTokens || 0;
    s.cachedTokens += item.cachedTokens || 0;
    s.totalTokens += item.totalTokens || 0;
    s.cost += item.cost || 0;
    s.inputCost += item.inputCost || 0;
    s.cachedCost += item.cachedCost || 0;
    s.outputCost += item.outputCost || 0;
    s.pending += item.pending || 0;
    if (item.lastUsed && (!s.lastUsed || new Date(item.lastUsed) > new Date(s.lastUsed))) {
      s.lastUsed = item.lastUsed;
    }
    groups[gk].items.push(item);
  });
  return Object.values(groups);
}

const MODEL_COLUMNS = [
  { field: "rawModel", label: "Model" },
  { field: "provider", label: "Provider" },
  { field: "requests", label: "Requests", align: "right" },
  { field: "lastUsed", label: "Last Used", align: "right" },
];

const ACCOUNT_COLUMNS = [
  { field: "rawModel", label: "Model" },
  { field: "provider", label: "Provider" },
  { field: "accountName", label: "Account" },
  { field: "requests", label: "Requests", align: "right" },
  { field: "lastUsed", label: "Last Used", align: "right" },
];

const API_KEY_COLUMNS = [
  { field: "keyName", label: "API Key Name" },
  { field: "rawModel", label: "Model" },
  { field: "provider", label: "Provider" },
  { field: "requests", label: "Requests", align: "right" },
  { field: "lastUsed", label: "Last Used", align: "right" },
];

const ENDPOINT_COLUMNS = [
  { field: "endpoint", label: "Endpoint" },
  { field: "rawModel", label: "Model" },
  { field: "provider", label: "Provider" },
  { field: "requests", label: "Requests", align: "right" },
  { field: "lastUsed", label: "Last Used", align: "right" },
];

const TABLE_OPTIONS = [
  { value: "model", label: "Usage by Model" },
  { value: "account", label: "Usage by Account" },
  { value: "apiKey", label: "Usage by API Key" },
  { value: "endpoint", label: "Usage by Endpoint" },
];

const PERIODS = [
  { value: "live", label: "Live" },
  { value: "today", label: "Today" },
  { value: "24h", label: "24h" },
  { value: "7d", label: "7D" },
  { value: "30d", label: "30D" },
  { value: "60d", label: "60D" },
  { value: "all", label: "All" },
];

export default function UsageStats({ period: periodProp, setPeriod: setPeriodProp, hidePeriodSelector = false } = {}) {
  const router = useRouter();
  const searchParams = useSearchParams();

  const sortBy = searchParams.get("sortBy") || "rawModel";
  const sortOrder = searchParams.get("sortOrder") || "asc";

  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [fetching, setFetching] = useState(false);
  const [tableView, setTableView] = useState("model");
  const [viewMode, setViewMode] = useState("costs");
  const [providers, setProviders] = useState([]);
  const [periodLocal, setPeriodLocal] = useState("today");
  const [liveTick, setLiveTick] = useState(0);
  const [chartSeries, setChartSeries] = useState([]);
  const isInitialLoad = useRef(true);
  const hasLoadedStats = useRef(false);
  const period = periodProp ?? periodLocal;
  const setPeriod = setPeriodProp ?? setPeriodLocal;

  useEffect(() => {
    Promise.all([
      fetch("/api/providers").then((r) => r.ok ? r.json() : null),
      fetch("/api/provider-nodes").then((r) => r.ok ? r.json() : null),
    ])
      .then(([d, nodesData]) => {
        const nodeNameMap = {};
        for (const node of (nodesData?.nodes || [])) {
          nodeNameMap[node.id] = node.name;
        }
        const seen = new Set();
        const unique = (d?.connections || []).filter((c) => {
          if (c.isActive === false) return false;
          if (!isLLMProvider(c.provider)) return false;
          if (AI_PROVIDERS[c.provider]?.hidden) return false;
          if (seen.has(c.provider)) return false;
          seen.add(c.provider);
          return true;
        }).map((c) => ({
          ...c,
          nodeName: nodeNameMap[c.provider] || null,
        }));
        const noAuthProviders = Object.values(FREE_PROVIDERS)
          .filter((p) => p.noAuth && !p.hidden && !seen.has(p.id) && isLLMProvider(p.id))
          .map((p) => ({ provider: p.id, name: p.name }));
        setProviders([...unique, ...noAuthProviders]);
      })
      .catch(() => {});
  }, []);

  const fetchStats = useCallback((silent = false) => {
    if (!silent) {
      if (isInitialLoad.current) {
        setLoading(true);
      } else {
        setFetching(true);
      }
    }

    Promise.all([
      fetch(`/api/usage/stats?period=${period}`, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)),
      fetch(`/api/usage/chart?period=${period}&_t=${Date.now()}`, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)),
    ])
      .then(([data, chartJson]) => {
        if (data) {
          hasLoadedStats.current = true;
          isInitialLoad.current = false;
          setStats((prev) => ({ ...prev, ...data }));
          setLiveTick((t) => t + 1);
        }
        if (Array.isArray(chartJson)) {
          setChartSeries(chartJson);
        }
      })
      .catch(() => {})
      .finally(() => {
        setLoading(false);
        setFetching(false);
      });
  }, [period]);

  useEffect(() => {
    fetchStats(false);

    const intervalId = setInterval(() => {
      fetchStats(true);
    }, 8000);

    return () => clearInterval(intervalId);
  }, [fetchStats]);

  useEffect(() => {
    const es = new EventSource("/api/usage/stream");

    es.onmessage = (e) => {
      try {
        const data = JSON.parse(e.data);
        setStats((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            activeRequests: data.activeRequests,
            recentRequests: data.recentRequests,
            errorProvider: data.errorProvider,
            pending: data.pending,
          };
        });
        setLiveTick((t) => t + 1);
        if (hasLoadedStats.current) setLoading(false);
      } catch (err) {
        console.error("SSE parse error:", err);
      }
    };

    es.onerror = () => setLoading(false);

    return () => es.close();
  }, []);

  const toggleSort = useCallback((tableType, field) => {
    const params = new URLSearchParams(searchParams.toString());
    if (params.get("sortBy") === field) {
      params.set("sortOrder", params.get("sortOrder") === "asc" ? "desc" : "asc");
    } else {
      params.set("sortBy", field);
      params.set("sortOrder", "asc");
    }
    router.replace(`?${params.toString()}`, { scroll: false });
  }, [searchParams, router]);

  const activeTableConfig = useMemo(() => {
    if (!stats) return null;
    switch (tableView) {
      case "model": {
        const pendingMap = stats.pending?.byModel || {};
        return {
          columns: MODEL_COLUMNS,
          groupedData: groupDataByKey(sortData(stats.byModel, pendingMap, sortBy, sortOrder), "rawModel"),
          storageKey: "usage-stats:expanded-models",
          emptyMessage: "No usage recorded yet.",
          renderSummaryCells: (group) => (
            <>
              <td className="px-4 py-2.5 text-text-muted">—</td>
              <td className="px-4 py-2.5 text-right font-medium">{fmt(group.summary.requests)}</td>
              <td className="px-4 py-2.5 text-right text-text-muted whitespace-nowrap">{fmtTime(group.summary.lastUsed)}</td>
            </>
          ),
          renderDetailCells: (item) => (
            <>
              <td className={`px-4 py-2.5 max-w-[240px] truncate font-medium transition-colors ${item.pending > 0 ? "text-primary font-semibold" : ""}`} title={item.rawModel}>{item.rawModel}</td>
              <td className="px-4 py-2.5"><Badge variant={item.pending > 0 ? "primary" : "neutral"} size="sm">{item.provider}</Badge></td>
              <td className="px-4 py-2.5 text-right">{fmt(item.requests)}</td>
              <td className="px-4 py-2.5 text-right text-text-muted whitespace-nowrap">{fmtTime(item.lastUsed)}</td>
            </>
          ),
        };
      }
      case "account": {
        const pendingMap = {};
        if (stats?.pending?.byAccount) {
          Object.entries(stats.byAccount || {}).forEach(([accountKey, data]) => {
            const connPending = stats.pending.byAccount[data.connectionId];
            if (connPending) {
              const modelKey = data.provider ? `${data.rawModel} (${data.provider})` : data.rawModel;
              pendingMap[accountKey] = connPending[modelKey] || 0;
            }
          });
        }
        return {
          columns: ACCOUNT_COLUMNS,
          groupedData: groupDataByKey(sortData(stats.byAccount, pendingMap, sortBy, sortOrder), "accountName"),
          storageKey: "usage-stats:expanded-accounts",
          emptyMessage: "No account-specific usage recorded yet.",
          renderSummaryCells: (group) => (
            <>
              <td className="px-4 py-2.5 text-text-muted">—</td>
              <td className="px-4 py-2.5 text-text-muted">—</td>
              <td className="px-4 py-2.5 text-right font-medium">{fmt(group.summary.requests)}</td>
              <td className="px-4 py-2.5 text-right text-text-muted whitespace-nowrap">{fmtTime(group.summary.lastUsed)}</td>
            </>
          ),
          renderDetailCells: (item) => (
            <>
              <td className={`px-4 py-2.5 max-w-[220px] truncate font-medium transition-colors ${item.pending > 0 ? "text-primary" : ""}`} title={item.accountName || item.connectionId}>{item.accountName || `Account ${item.connectionId?.slice(0, 8)}...`}</td>
              <td className={`px-4 py-2.5 max-w-[220px] truncate font-medium transition-colors ${item.pending > 0 ? "text-primary" : ""}`} title={item.rawModel}>{item.rawModel}</td>
              <td className="px-4 py-2.5"><Badge variant={item.pending > 0 ? "primary" : "neutral"} size="sm">{item.provider}</Badge></td>
              <td className="px-4 py-2.5 text-right">{fmt(item.requests)}</td>
              <td className="px-4 py-2.5 text-right text-text-muted whitespace-nowrap">{fmtTime(item.lastUsed)}</td>
            </>
          ),
        };
      }
      case "apiKey": {
        return {
          columns: API_KEY_COLUMNS,
          groupedData: groupDataByKey(sortData(stats.byApiKey, {}, sortBy, sortOrder), "keyName"),
          storageKey: "usage-stats:expanded-apikeys",
          emptyMessage: "No API key usage recorded yet.",
          renderSummaryCells: (group) => (
            <>
              <td className="px-4 py-2.5 text-text-muted">—</td>
              <td className="px-4 py-2.5 text-text-muted">—</td>
              <td className="px-4 py-2.5 text-right font-medium">{fmt(group.summary.requests)}</td>
              <td className="px-4 py-2.5 text-right text-text-muted whitespace-nowrap">{fmtTime(group.summary.lastUsed)}</td>
            </>
          ),
          renderDetailCells: (item) => (
            <>
              <td className="px-4 py-2.5 max-w-[220px] truncate font-medium font-mono text-xs" title={item.apiKeyMasked || item.keyName}>{item.apiKeyMasked || item.keyName}</td>
              <td className="px-4 py-2.5 max-w-[220px] truncate" title={item.rawModel}>{item.rawModel}</td>
              <td className="px-4 py-2.5"><Badge variant="neutral" size="sm">{item.provider}</Badge></td>
              <td className="px-4 py-2.5 text-right">{fmt(item.requests)}</td>
              <td className="px-4 py-2.5 text-right text-text-muted whitespace-nowrap">{fmtTime(item.lastUsed)}</td>
            </>
          ),
        };
      }
      case "endpoint":
      default: {
        return {
          columns: ENDPOINT_COLUMNS,
          groupedData: groupDataByKey(sortData(stats.byEndpoint, {}, sortBy, sortOrder), "endpoint"),
          storageKey: "usage-stats:expanded-endpoints",
          emptyMessage: "No endpoint usage recorded yet.",
          renderSummaryCells: (group) => (
            <>
              <td className="px-4 py-2.5 text-text-muted">—</td>
              <td className="px-4 py-2.5 text-text-muted">—</td>
              <td className="px-4 py-2.5 text-right font-medium">{fmt(group.summary.requests)}</td>
              <td className="px-4 py-2.5 text-right text-text-muted whitespace-nowrap">{fmtTime(group.summary.lastUsed)}</td>
            </>
          ),
          renderDetailCells: (item) => (
            <>
              <td className="px-4 py-2.5 max-w-[240px] truncate font-medium font-mono text-xs" title={item.endpoint}>{item.endpoint}</td>
              <td className="px-4 py-2.5 max-w-[220px] truncate" title={item.rawModel}>{item.rawModel}</td>
              <td className="px-4 py-2.5"><Badge variant="neutral" size="sm">{item.provider}</Badge></td>
              <td className="px-4 py-2.5 text-right">{fmt(item.requests)}</td>
              <td className="px-4 py-2.5 text-right text-text-muted whitespace-nowrap">{fmtTime(item.lastUsed)}</td>
            </>
          ),
        };
      }
    }
  }, [stats, tableView, sortBy, sortOrder]);

  if (!stats && !loading) return <div className="text-text-muted text-xs">Failed to load usage statistics.</div>;

  if (loading) {
    return <UsagePageSkeleton />;
  }

  return (
    <div className="flex min-w-0 flex-col gap-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 border-b border-border/50 pb-3">
        <div className="flex items-center gap-2">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-emerald-500/25 bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 text-xs">
            <Radio className="size-2.5 animate-pulse" />
            <span className="text-[11px] font-medium">Live auto-poll</span>
          </div>

          <button
            type="button"
            onClick={() => fetchStats(false)}
            disabled={fetching}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full glass-pill hover:border-primary/35 text-text-muted hover:text-text-main text-xs transition-all cursor-pointer"
            title="Refresh statistics now"
          >
            <RefreshCw className={`size-3 ${fetching ? "animate-spin text-primary" : ""}`} />
            <span className="text-[11px] font-medium">Refresh</span>
          </button>
        </div>

        {!hidePeriodSelector && (
          <div className="flex items-center gap-1 glass-pill p-1 rounded-2xl overflow-x-auto">
            {PERIODS.map((p) => (
              <button
                key={p.value}
                type="button"
                onClick={() => setPeriod(p.value)}
                disabled={fetching}
                className={`rounded-xl px-2.5 py-1 text-xs font-medium transition-all cursor-pointer whitespace-nowrap ${
                  period === p.value
                    ? "bg-white/90 dark:bg-white/15 text-text-main font-semibold shadow-2xs"
                    : "text-text-muted hover:text-text-main"
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        )}
      </div>

      <OverviewCards stats={stats} chartData={chartSeries} />

      <div className="grid min-w-0 grid-cols-1 items-stretch gap-3 lg:grid-cols-[minmax(0,2fr)_minmax(280px,1fr)]">
        <ProviderTopology
          providers={providers}
          activeRequests={stats.activeRequests || []}
          lastProvider={stats.recentRequests?.[0]?.provider || ""}
          errorProvider={stats.errorProvider || ""}
        />
        <RecentRequests requests={stats.recentRequests || []} />
      </div>

      <UsageChart period={period} refreshKey={liveTick} />

      {(stats.byProvider || stats.byModel) && (
        <div className="grid min-w-0 grid-cols-1 gap-3 lg:grid-cols-2">
          <ProviderBarChart byProvider={stats.byProvider} />
          <TopModelsChart byModel={stats.byModel} />
        </div>
      )}

      <div className="flex flex-col gap-3">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <select
            value={tableView}
            onChange={(e) => setTableView(e.target.value)}
            className="w-full sm:w-auto rounded-xl glass-input px-3 py-1.5 text-xs font-medium text-text-main focus:outline-none cursor-pointer"
          >
            {TABLE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
          <div className="grid grid-cols-2 items-center gap-1 rounded-2xl glass-pill p-1 sm:flex">
            <button
              type="button"
              onClick={() => setViewMode("costs")}
              className={`px-3 py-1 rounded-xl text-xs font-medium transition-all cursor-pointer ${
                viewMode === "costs"
                  ? "bg-white/90 dark:bg-white/15 text-text-main font-semibold shadow-2xs"
                  : "text-text-muted hover:text-text-main"
              }`}
            >
              Costs
            </button>
            <button
              type="button"
              onClick={() => setViewMode("tokens")}
              className={`px-3 py-1 rounded-xl text-xs font-medium transition-all cursor-pointer ${
                viewMode === "tokens"
                  ? "bg-white/90 dark:bg-white/15 text-text-main font-semibold shadow-2xs"
                  : "text-text-muted hover:text-text-main"
              }`}
            >
              Tokens
            </button>
          </div>
        </div>
        {activeTableConfig && (
          <UsageTable
            title=""
            columns={activeTableConfig.columns}
            groupedData={activeTableConfig.groupedData}
            tableType={tableView}
            sortBy={sortBy}
            sortOrder={sortOrder}
            onToggleSort={toggleSort}
            viewMode={viewMode}
            storageKey={activeTableConfig.storageKey}
            renderSummaryCells={activeTableConfig.renderSummaryCells}
            renderDetailCells={activeTableConfig.renderDetailCells}
            emptyMessage={activeTableConfig.emptyMessage}
          />
        )}
      </div>
    </div>
  );
}
