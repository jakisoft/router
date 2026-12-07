"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import {
  ShieldBan,
  ShieldCheck,
  ShieldAlert,
  Globe,
  Activity,
  Ban,
  Search,
  RefreshCw,
  Trash2,
  Eye,
  Plus,
  Copy,
  Check,
  Clock,
  Server,
  KeyRound,
  Cpu,
  MapPin,
  Wifi,
  AlertTriangle,
  Unlock,
} from "lucide-react";
import { Card, Button, Input, Modal, ConfirmModal, CardSkeleton } from "@/shared/components";
import { useCopyToClipboard } from "@/shared/hooks/useCopyToClipboard";

const DURATION_OPTIONS = [
  { value: "permanent", label: "Permanent", minutes: 0 },
  { value: "60", label: "1 Hour", minutes: 60 },
  { value: "360", label: "6 Hours", minutes: 360 },
  { value: "1440", label: "24 Hours", minutes: 1440 },
  { value: "10080", label: "7 Days", minutes: 10080 },
  { value: "43200", label: "30 Days", minutes: 43200 },
];

function formatRelativeTime(iso) {
  if (!iso) return "-";
  const diff = Date.now() - new Date(iso).getTime();
  if (diff < 0) {
    const abs = Math.abs(diff);
    const mins = Math.ceil(abs / 60000);
    if (mins < 60) return `in ${mins}m`;
    const hrs = Math.ceil(mins / 60);
    if (hrs < 24) return `in ${hrs}h`;
    return `in ${Math.ceil(hrs / 24)}d`;
  }
  const sec = Math.floor(diff / 1000);
  if (sec < 10) return "just now";
  if (sec < 60) return `${sec}s ago`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  return `${Math.floor(hr / 24)}d ago`;
}

function formatDateTime(iso) {
  if (!iso) return "-";
  try {
    return new Date(iso).toLocaleString();
  } catch {
    return iso;
  }
}

function statusBadgeClass(status, blocked) {
  if (blocked) return "bg-red-500/15 text-red-500 border-red-500/30";
  if (status >= 200 && status < 300) return "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30";
  if (status >= 400 && status < 500) return "bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30";
  return "bg-red-500/15 text-red-500 border-red-500/30";
}

export default function IpSecurityPageClient() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [autoRefresh, setAutoRefresh] = useState(false);
  const [activeTab, setActiveTab] = useState("requests");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  const [stats, setStats] = useState({
    uniqueIps: 0,
    totalRequests: 0,
    blockedRequests: 0,
    activeBlockedIps: 0,
    totalBlockedHits: 0,
  });
  const [requestIps, setRequestIps] = useState([]);
  const [blockedIps, setBlockedIps] = useState([]);
  const [currentClientIp, setCurrentClientIp] = useState("");

  const [showBlockModal, setShowBlockModal] = useState(false);
  const [blockIpInput, setBlockIpInput] = useState("");
  const [blockScope, setBlockScope] = useState("api");
  const [blockDuration, setBlockDuration] = useState("permanent");
  const [blockReason, setBlockReason] = useState("");
  const [blockError, setBlockError] = useState("");
  const [blockSubmitting, setBlockSubmitting] = useState(false);

  const [detailIp, setDetailIp] = useState(null);
  const [detailData, setDetailData] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const [confirmState, setConfirmState] = useState(null);
  const { copied, copy } = useCopyToClipboard(1500);

  const fetchOverview = useCallback(async ({ silent = false, refreshGeo = false } = {}) => {
    if (!silent) setRefreshing(true);
    try {
      const qs = refreshGeo ? "?refreshGeo=1" : "";
      const res = await fetch(`/api/ip-security${qs}`, { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setStats(data.stats || {});
        setRequestIps(data.requestIps || []);
        setBlockedIps(data.blockedIps || []);
        setCurrentClientIp(data.currentClientIp || "");
      }
    } catch (error) {
      console.log("Error fetching IP security overview:", error);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchOverview();
  }, [fetchOverview]);

  useEffect(() => {
    if (!autoRefresh) return undefined;
    const timer = setInterval(() => {
      if (!document.hidden) fetchOverview({ silent: true });
    }, 10000);
    return () => clearInterval(timer);
  }, [autoRefresh, fetchOverview]);

  const openDetailModal = async (ip, forceRefresh = false) => {
    setDetailIp(ip);
    setDetailLoading(true);
    try {
      const qs = forceRefresh ? "&refresh=1" : "";
      const res = await fetch(`/api/ip-security/detail?ip=${encodeURIComponent(ip)}${qs}`, {
        cache: "no-store",
      });
      if (res.ok) {
        setDetailData(await res.json());
      }
    } catch (error) {
      console.log("Error loading IP details:", error);
    } finally {
      setDetailLoading(false);
    }
  };

  const openBlockModal = (prefillIp = "") => {
    setBlockIpInput(prefillIp);
    setBlockScope("api");
    setBlockDuration("permanent");
    setBlockReason("");
    setBlockError("");
    setShowBlockModal(true);
  };

  const handleBlockSubmit = async () => {
    if (!blockIpInput.trim()) {
      setBlockError("IP address or CIDR is required");
      return;
    }
    setBlockSubmitting(true);
    setBlockError("");
    try {
      const dur = DURATION_OPTIONS.find((d) => d.value === blockDuration);
      const res = await fetch("/api/ip-security/block", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ip: blockIpInput.trim(),
          scope: blockScope,
          durationMinutes: dur?.minutes || 0,
          reason: blockReason.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setBlockError(data.error || "Failed to block IP");
        return;
      }
      setShowBlockModal(false);
      await fetchOverview({ silent: true });
      if (detailIp) openDetailModal(detailIp);
    } catch (error) {
      setBlockError(error.message || "Failed to block IP");
    } finally {
      setBlockSubmitting(false);
    }
  };

  const handleUnblock = async ({ id = null, ip = null }) => {
    try {
      const params = new URLSearchParams();
      if (id) params.set("id", id);
      if (ip) params.set("ip", ip);
      const res = await fetch(`/api/ip-security/block?${params.toString()}`, {
        method: "DELETE",
      });
      if (res.ok) {
        await fetchOverview({ silent: true });
        if (detailIp) openDetailModal(detailIp);
      }
    } catch (error) {
      console.log("Error unblocking IP:", error);
    }
  };

  const handleClearLogs = (targetIp = null) => {
    setConfirmState({
      title: targetIp ? "Clear IP Logs" : "Clear All IP Logs",
      message: targetIp
        ? `Remove all recorded API request logs for ${targetIp}? Blocked rules will stay intact.`
        : "Remove all recorded API request IP logs? Blocked IP rules will remain active.",
      onConfirm: async () => {
        setConfirmState(null);
        try {
          const qs = targetIp ? `?ip=${encodeURIComponent(targetIp)}` : "";
          const res = await fetch(`/api/ip-security/logs${qs}`, { method: "DELETE" });
          if (res.ok) {
            await fetchOverview({ silent: true });
            if (detailIp && (!targetIp || detailIp === targetIp)) {
              openDetailModal(detailIp);
            }
          }
        } catch (error) {
          console.log("Error clearing IP logs:", error);
        }
      },
    });
  };

  const filteredRequestIps = useMemo(() => {
    const q = search.trim().toLowerCase();
    return requestIps.filter((item) => {
      if (statusFilter === "blocked" && !item.isBlocked) return false;
      if (statusFilter === "allowed" && item.isBlocked) return false;
      if (!q) return true;
      const hay = [
        item.ip,
        item.geo?.country,
        item.geo?.countryCode,
        item.geo?.city,
        item.geo?.region,
        item.geo?.isp,
        item.geo?.asn,
        item.lastPath,
        item.lastApiKeyName,
        item.lastModel,
        item.clientInfo?.client,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [requestIps, search, statusFilter]);

  const filteredBlockedIps = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return blockedIps;
    return blockedIps.filter((item) => {
      const hay = [
        item.ip,
        item.reason,
        item.scope,
        item.geo?.country,
        item.geo?.countryCode,
        item.geo?.city,
        item.geo?.isp,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [blockedIps, search]);

  const isRiskyBlock = useMemo(() => {
    const v = blockIpInput.trim().toLowerCase();
    if (!v) return false;
    const base = v.split("/")[0];
    return (
      base === "127.0.0.1" ||
      base === "::1" ||
      (blockScope === "all" && currentClientIp && base === currentClientIp.toLowerCase())
    );
  }, [blockIpInput, blockScope, currentClientIp]);

  if (loading) {
    return (
      <div className="flex flex-col gap-5">
        <CardSkeleton />
        <CardSkeleton />
      </div>
    );
  }

  return (
    <div className="flex min-w-0 flex-col gap-5">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card padding="sm">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-[11px] font-medium text-text-muted uppercase tracking-wide">Unique IPs</p>
              <p className="text-2xl font-bold text-text-main mt-1" data-i18n-skip="true">{stats.uniqueIps || 0}</p>
            </div>
            <div className="size-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <Globe className="size-5" />
            </div>
          </div>
        </Card>

        <Card padding="sm">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-[11px] font-medium text-text-muted uppercase tracking-wide">API Requests</p>
              <p className="text-2xl font-bold text-text-main mt-1" data-i18n-skip="true">{stats.totalRequests || 0}</p>
            </div>
            <div className="size-10 rounded-xl bg-emerald-500/10 text-emerald-500 flex items-center justify-center shrink-0">
              <Activity className="size-5" />
            </div>
          </div>
        </Card>

        <Card padding="sm">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-[11px] font-medium text-text-muted uppercase tracking-wide">Blocked IPs</p>
              <p className="text-2xl font-bold text-red-500 mt-1" data-i18n-skip="true">{stats.activeBlockedIps || 0}</p>
            </div>
            <div className="size-10 rounded-xl bg-red-500/10 text-red-500 flex items-center justify-center shrink-0">
              <ShieldBan className="size-5" />
            </div>
          </div>
        </Card>

        <Card padding="sm">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-[11px] font-medium text-text-muted uppercase tracking-wide">Blocked Attempts</p>
              <p className="text-2xl font-bold text-amber-500 mt-1" data-i18n-skip="true">
                {Math.max(stats.totalBlockedHits || 0, stats.blockedRequests || 0)}
              </p>
            </div>
            <div className="size-10 rounded-xl bg-amber-500/10 text-amber-500 flex items-center justify-center shrink-0">
              <Ban className="size-5" />
            </div>
          </div>
        </Card>
      </div>

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4 pb-3 border-b border-border/60">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="size-8 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <ShieldBan className="size-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-text-main uppercase tracking-wide">IP Security</h2>
              <p className="text-xs text-text-muted">Monitor API client IPs with geolocation details and block unwanted traffic</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setAutoRefresh((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-2.5 h-8 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                autoRefresh
                  ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                  : "border-border/70 bg-surface text-text-muted hover:text-text-main hover:bg-surface-2"
              }`}
            >
              <span className={`size-1.5 rounded-full ${autoRefresh ? "bg-emerald-500 animate-pulse" : "bg-text-muted/50"}`} />
              <span>Live</span>
            </button>

            <button
              type="button"
              onClick={() => fetchOverview({ refreshGeo: false })}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 px-2.5 h-8 rounded-lg border border-border/70 bg-surface hover:bg-surface-2 text-xs font-medium text-text-main transition-colors cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`size-3.5 ${refreshing ? "animate-spin" : ""}`} />
              <span>Refresh</span>
            </button>

            {requestIps.length > 0 && (
              <button
                type="button"
                onClick={() => handleClearLogs(null)}
                className="inline-flex items-center gap-1.5 px-2.5 h-8 rounded-lg border border-border/70 bg-surface hover:bg-red-500/10 hover:text-red-500 hover:border-red-500/30 text-xs font-medium text-text-muted transition-colors cursor-pointer"
              >
                <Trash2 className="size-3.5" />
                <span>Clear Logs</span>
              </button>
            )}

            <Button size="sm" onClick={() => openBlockModal("")}>
              <Plus className="size-3.5 mr-1" />
              <span>Block IP</span>
            </Button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div className="inline-flex items-center rounded-xl border border-border/70 bg-bg/70 p-1">
            <button
              type="button"
              onClick={() => setActiveTab("requests")}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                activeTab === "requests"
                  ? "bg-primary text-white shadow-2xs"
                  : "text-text-muted hover:text-text-main"
              }`}
            >
              <span>API Request IPs</span>
              <span className={`px-1.5 py-0.2 rounded-full text-[10px] ${activeTab === "requests" ? "bg-white/20 text-white" : "bg-surface-2 text-text-muted"}`} data-i18n-skip="true">
                {requestIps.length}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("blocked")}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                activeTab === "blocked"
                  ? "bg-red-500 text-white shadow-2xs"
                  : "text-text-muted hover:text-text-main"
              }`}
            >
              <span>Blocked IPs</span>
              <span className={`px-1.5 py-0.2 rounded-full text-[10px] ${activeTab === "blocked" ? "bg-white/20 text-white" : "bg-surface-2 text-text-muted"}`} data-i18n-skip="true">
                {blockedIps.length}
              </span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 flex-1 sm:flex-initial justify-end">
            {activeTab === "requests" && (
              <div className="inline-flex items-center rounded-xl border border-border/70 bg-bg/60 p-0.5">
                {["all", "allowed", "blocked"].map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setStatusFilter(f)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-medium capitalize transition-colors cursor-pointer ${
                      statusFilter === f
                        ? "bg-surface-2 text-text-main shadow-2xs"
                        : "text-text-muted hover:text-text-main"
                    }`}
                  >
                    {f === "all" ? "All" : f === "allowed" ? "Allowed" : "Blocked"}
                  </button>
                ))}
              </div>
            )}

            <div className="relative w-full sm:w-64">
              <Search className="size-3.5 text-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search IP, country, ISP, path..."
                className="w-full h-8 pl-8 pr-3 rounded-xl border border-border/70 bg-surface text-xs text-text-main placeholder:text-text-muted/70 outline-none focus:border-primary"
              />
            </div>
          </div>
        </div>

        {activeTab === "requests" ? (
          filteredRequestIps.length === 0 ? (
            <div className="text-center py-12 rounded-xl border border-dashed border-border/70 bg-bg/40">
              <div className="inline-flex items-center justify-center size-12 rounded-2xl bg-primary/10 text-primary mb-3">
                <Globe className="size-6" />
              </div>
              <p className="text-sm font-medium text-text-main mb-1">No API client IPs recorded yet</p>
              <p className="text-xs text-text-muted">Incoming requests to /v1 and other API endpoints will appear here automatically</p>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-border/60">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-border/60 bg-bg/70 text-[11px] font-semibold text-text-muted uppercase tracking-wider">
                    <th className="py-2.5 px-3">IP Address</th>
                    <th className="py-2.5 px-3">Location & Flag</th>
                    <th className="py-2.5 px-3">ISP / Network</th>
                    <th className="py-2.5 px-3">Requests</th>
                    <th className="py-2.5 px-3">Last Activity</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50 text-xs">
                  {filteredRequestIps.map((item) => (
                    <tr
                      key={item.ip}
                      className="hover:bg-surface-2/40 transition-colors"
                    >
                      <td className="py-3 px-3 align-top">
                        <div className="flex items-center gap-1.5">
                          <code className="font-mono font-semibold text-text-main" data-i18n-skip="true">{item.ip}</code>
                          <button
                            type="button"
                            onClick={() => copy(item.ip, `ip_${item.ip}`)}
                            className="p-1 rounded text-text-muted hover:text-text-main hover:bg-surface-2 cursor-pointer"
                            title="Copy IP"
                          >
                            {copied === `ip_${item.ip}` ? (
                              <Check className="size-3 text-emerald-500" />
                            ) : (
                              <Copy className="size-3" />
                            )}
                          </button>
                        </div>
                        <div className="flex flex-wrap items-center gap-1 mt-1">
                          {item.geo?.isLocal && (
                            <span className="px-1.5 py-0.2 rounded bg-blue-500/10 text-blue-500 text-[10px] font-medium">Local</span>
                          )}
                          {item.geo?.isProxy && (
                            <span className="px-1.5 py-0.2 rounded bg-amber-500/10 text-amber-500 text-[10px] font-medium">Proxy/VPN</span>
                          )}
                          {item.geo?.isHosting && (
                            <span className="px-1.5 py-0.2 rounded bg-purple-500/10 text-purple-500 text-[10px] font-medium">Hosting</span>
                          )}
                          {currentClientIp === item.ip && (
                            <span className="px-1.5 py-0.2 rounded bg-emerald-500/10 text-emerald-500 text-[10px] font-medium">You</span>
                          )}
                        </div>
                      </td>

                      <td className="py-3 px-3 align-top">
                        <div className="flex items-center gap-2">
                          <span className="text-lg leading-none" data-i18n-skip="true">{item.geo?.flag || "🌐"}</span>
                          <div className="min-w-0">
                            <p className="font-medium text-text-main truncate max-w-[160px]" data-i18n-skip="true">
                              {item.geo?.country || "Unknown"}
                              {item.geo?.countryCode ? ` (${item.geo.countryCode})` : ""}
                            </p>
                            {(item.geo?.city || item.geo?.region) && (
                              <p className="text-[11px] text-text-muted truncate max-w-[160px]" data-i18n-skip="true">
                                {[item.geo.city, item.geo.region].filter(Boolean).join(", ")}
                              </p>
                            )}
                          </div>
                        </div>
                      </td>

                      <td className="py-3 px-3 align-top">
                        <p className="text-text-main truncate max-w-[170px]" data-i18n-skip="true">
                          {item.geo?.isp || item.geo?.org || "-"}
                        </p>
                        {item.geo?.asn && (
                          <p className="text-[10px] font-mono text-text-muted truncate max-w-[170px]" data-i18n-skip="true">
                            {item.geo.asn}
                          </p>
                        )}
                      </td>

                      <td className="py-3 px-3 align-top">
                        <div className="flex flex-col gap-1">
                          <span className="font-semibold text-text-main" data-i18n-skip="true">{item.totalRequests}</span>
                          {item.blockedRequests > 0 && (
                            <span className="inline-flex items-center gap-1 text-[10px] text-red-500 font-medium" data-i18n-skip="true">
                              {item.blockedRequests} blocked
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="py-3 px-3 align-top">
                        <div className="flex flex-col gap-0.5 max-w-[230px]">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className={`px-1.5 py-0.2 rounded border text-[10px] font-mono ${statusBadgeClass(item.lastStatus, item.lastBlocked)}`} data-i18n-skip="true">
                              {item.lastMethod} {item.lastStatus}
                            </span>
                            <code className="text-[11px] font-mono text-text-main truncate" data-i18n-skip="true">
                              {item.lastPath || "-"}
                            </code>
                          </div>
                          {item.lastModel && (
                            <span className="text-[10px] font-mono text-primary truncate" data-i18n-skip="true">
                              {item.lastModel}
                            </span>
                          )}
                          <div className="flex items-center gap-1.5 text-[10px] text-text-muted truncate" data-i18n-skip="true">
                            <span>{formatRelativeTime(item.lastSeen)}</span>
                            {item.lastApiKeyName && (
                              <>
                                <span>•</span>
                                <span className="truncate">{item.lastApiKeyName}</span>
                              </>
                            )}
                            {item.clientInfo?.client && (
                              <>
                                <span>•</span>
                                <span className="truncate">{item.clientInfo.client}</span>
                              </>
                            )}
                          </div>
                        </div>
                      </td>

                      <td className="py-3 px-3 align-top">
                        {item.isBlocked ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-500/15 text-red-500 border border-red-500/30 text-[10px] font-semibold">
                            <ShieldBan className="size-3" />
                            <span>Blocked</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 text-[10px] font-semibold">
                            <ShieldCheck className="size-3" />
                            <span>Allowed</span>
                          </span>
                        )}
                      </td>

                      <td className="py-3 px-3 align-top text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openDetailModal(item.ip)}
                            className="inline-flex items-center gap-1 px-2.5 h-7 rounded-lg border border-border/70 bg-surface hover:bg-surface-2 text-text-main text-[11px] font-medium transition-colors cursor-pointer"
                          >
                            <Eye className="size-3" />
                            <span>Details</span>
                          </button>
                          {item.isBlocked ? (
                            <button
                              type="button"
                              onClick={() => handleUnblock({ id: item.blockedRule?.id, ip: item.blockedRule?.ip || item.ip })}
                              className="inline-flex items-center gap-1 px-2.5 h-7 rounded-lg border border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-[11px] font-medium transition-colors cursor-pointer"
                            >
                              <Unlock className="size-3" />
                              <span>Unblock</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => openBlockModal(item.ip)}
                              className="inline-flex items-center gap-1 px-2.5 h-7 rounded-lg border border-red-500/30 bg-red-500/10 hover:bg-red-500/20 text-red-500 text-[11px] font-medium transition-colors cursor-pointer"
                            >
                              <Ban className="size-3" />
                              <span>Block</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : filteredBlockedIps.length === 0 ? (
          <div className="text-center py-12 rounded-xl border border-dashed border-border/70 bg-bg/40">
            <div className="inline-flex items-center justify-center size-12 rounded-2xl bg-red-500/10 text-red-500 mb-3">
              <ShieldCheck className="size-6" />
            </div>
            <p className="text-sm font-medium text-text-main mb-1">No blocked IPs</p>
            <p className="text-xs text-text-muted mb-4">Add an IP address or CIDR range to block unwanted API requests</p>
            <Button size="sm" onClick={() => openBlockModal("")}>
              <Plus className="size-3.5 mr-1" />
              <span>Block IP</span>
            </Button>
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-border/60">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-border/60 bg-bg/70 text-[11px] font-semibold text-text-muted uppercase tracking-wider">
                  <th className="py-2.5 px-3">IP / CIDR</th>
                  <th className="py-2.5 px-3">Location & Flag</th>
                  <th className="py-2.5 px-3">Scope</th>
                  <th className="py-2.5 px-3">Reason</th>
                  <th className="py-2.5 px-3">Blocked Hits</th>
                  <th className="py-2.5 px-3">Expires</th>
                  <th className="py-2.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50 text-xs">
                {filteredBlockedIps.map((rule) => (
                  <tr key={rule.id} className="hover:bg-surface-2/40 transition-colors">
                    <td className="py-3 px-3 align-top">
                      <code className="font-mono font-semibold text-red-500" data-i18n-skip="true">{rule.ip}</code>
                      <p className="text-[10px] text-text-muted mt-0.5" data-i18n-skip="true">
                        {formatDateTime(rule.createdAt)}
                      </p>
                    </td>

                    <td className="py-3 px-3 align-top">
                      <div className="flex items-center gap-2">
                        <span className="text-lg leading-none" data-i18n-skip="true">{rule.geo?.flag || "🌐"}</span>
                        <div className="min-w-0">
                          <p className="font-medium text-text-main truncate max-w-[150px]" data-i18n-skip="true">
                            {rule.geo?.country || "Unknown"}
                          </p>
                          {rule.geo?.isp && (
                            <p className="text-[10px] text-text-muted truncate max-w-[150px]" data-i18n-skip="true">
                              {rule.geo.isp}
                            </p>
                          )}
                        </div>
                      </div>
                    </td>

                    <td className="py-3 px-3 align-top">
                      <span
                        className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                          rule.scope === "all"
                            ? "bg-red-500/15 text-red-500 border-red-500/30"
                            : "bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30"
                        }`}
                      >
                        {rule.scope === "all" ? "API & Dashboard" : "API Only"}
                      </span>
                    </td>

                    <td className="py-3 px-3 align-top">
                      <p className="text-text-main max-w-[200px] break-words" data-i18n-skip="true">
                        {rule.reason || "-"}
                      </p>
                    </td>

                    <td className="py-3 px-3 align-top">
                      <span className="font-semibold text-text-main" data-i18n-skip="true">{rule.blockedHits || 0}</span>
                      {rule.lastBlockedAt && (
                        <p className="text-[10px] text-text-muted" data-i18n-skip="true">
                          {formatRelativeTime(rule.lastBlockedAt)}
                        </p>
                      )}
                    </td>

                    <td className="py-3 px-3 align-top">
                      {rule.expiresAt ? (
                        <div className="flex flex-col">
                          <span className="text-amber-600 dark:text-amber-400 font-medium" data-i18n-skip="true">
                            {formatRelativeTime(rule.expiresAt)}
                          </span>
                          <span className="text-[10px] text-text-muted" data-i18n-skip="true">
                            {formatDateTime(rule.expiresAt)}
                          </span>
                        </div>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full bg-surface-2 text-[10px] font-medium text-text-muted">
                          Permanent
                        </span>
                      )}
                    </td>

                    <td className="py-3 px-3 align-top text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {!rule.ip.includes("/") && (
                          <button
                            type="button"
                            onClick={() => openDetailModal(rule.ip)}
                            className="inline-flex items-center gap-1 px-2.5 h-7 rounded-lg border border-border/70 bg-surface hover:bg-surface-2 text-text-main text-[11px] font-medium transition-colors cursor-pointer"
                          >
                            <Eye className="size-3" />
                            <span>Details</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleUnblock({ id: rule.id })}
                          className="inline-flex items-center gap-1 px-2.5 h-7 rounded-lg border border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-[11px] font-medium transition-colors cursor-pointer"
                        >
                          <Unlock className="size-3" />
                          <span>Unblock</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal
        isOpen={showBlockModal}
        title="Block IP Address"
        size="md"
        onClose={() => !blockSubmitting && setShowBlockModal(false)}
      >
        <div className="flex flex-col gap-4">
          <Input
            label="IP Address or CIDR"
            value={blockIpInput}
            onChange={(e) => {
              setBlockIpInput(e.target.value);
              setBlockError("");
            }}
            placeholder="e.g. 203.0.113.45 or 192.168.1.0/24"
          />

          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-medium text-text-main">Block Scope</label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setBlockScope("api")}
                className={`p-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                  blockScope === "api"
                    ? "border-primary bg-primary/10 text-text-main"
                    : "border-border/70 bg-bg/60 text-text-muted hover:text-text-main"
                }`}
              >
                <p className="text-xs font-semibold">API Only</p>
                <p className="text-[10px] text-text-muted mt-0.5">Blocks /v1 and LLM API endpoints</p>
              </button>
              <button
                type="button"
                onClick={() => setBlockScope("all")}
                className={`p-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                  blockScope === "all"
                    ? "border-red-500 bg-red-500/10 text-text-main"
                    : "border-border/70 bg-bg/60 text-text-muted hover:text-text-main"
                }`}
              >
                <p className="text-xs font-semibold">API & Dashboard</p>
                <p className="text-[10px] text-text-muted mt-0.5">Blocks all routes including admin UI</p>
              </button>
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-medium text-text-main">Duration</label>
            <div className="grid grid-cols-3 gap-1.5">
              {DURATION_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setBlockDuration(opt.value)}
                  className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                    blockDuration === opt.value
                      ? "border-primary bg-primary text-white"
                      : "border-border/70 bg-bg/60 text-text-muted hover:text-text-main"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <Input
            label="Reason (Optional)"
            value={blockReason}
            onChange={(e) => setBlockReason(e.target.value)}
            placeholder="Abuse, scraping, unauthorized requests..."
          />

          {isRiskyBlock && (
            <div className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-600 dark:text-amber-400">
              <AlertTriangle className="size-4 shrink-0 mt-0.5" />
              <span>Warning: This targets localhost or your current IP. Blocking with API & Dashboard scope may lock you out.</span>
            </div>
          )}

          {blockError && (
            <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-500">
              {blockError}
            </div>
          )}

          <div className="flex flex-col-reverse sm:flex-row gap-2">
            <Button
              variant="ghost"
              fullWidth
              disabled={blockSubmitting}
              onClick={() => setShowBlockModal(false)}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              fullWidth
              disabled={blockSubmitting || !blockIpInput.trim()}
              onClick={handleBlockSubmit}
            >
              {blockSubmitting ? "Blocking..." : "Confirm Block"}
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        isOpen={Boolean(detailIp)}
        title={detailIp ? `IP Details — ${detailIp}` : "IP Details"}
        size="full"
        onClose={() => {
          setDetailIp(null);
          setDetailData(null);
        }}
      >
        {detailLoading && !detailData ? (
          <div className="py-10 text-center text-xs text-text-muted">Loading IP details...</div>
        ) : detailData ? (
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/70 bg-bg/60 p-4">
              <div className="flex items-center gap-3 min-w-0">
                <span className="text-3xl leading-none" data-i18n-skip="true">{detailData.geo?.flag || "🌐"}</span>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <code className="text-base font-mono font-bold text-text-main" data-i18n-skip="true">{detailData.ip}</code>
                    {detailData.isBlocked ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-500/15 text-red-500 border border-red-500/30 text-[10px] font-semibold">
                        <ShieldBan className="size-3" />
                        <span>Blocked</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 text-[10px] font-semibold">
                        <ShieldCheck className="size-3" />
                        <span>Allowed</span>
                      </span>
                    )}
                    {detailData.geo?.isProxy && (
                      <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-500 text-[10px] font-semibold">Proxy/VPN</span>
                    )}
                    {detailData.geo?.isHosting && (
                      <span className="px-2 py-0.5 rounded-full bg-purple-500/15 text-purple-500 text-[10px] font-semibold">Hosting/Datacenter</span>
                    )}
                  </div>
                  <p className="text-xs text-text-muted mt-0.5" data-i18n-skip="true">
                    {[detailData.geo?.city, detailData.geo?.region, detailData.geo?.country].filter(Boolean).join(", ") || "Unknown location"}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => openDetailModal(detailData.ip, true)}
                  disabled={detailLoading}
                  className="inline-flex items-center gap-1.5 px-2.5 h-8 rounded-lg border border-border/70 bg-surface hover:bg-surface-2 text-xs font-medium text-text-main cursor-pointer"
                >
                  <RefreshCw className={`size-3.5 ${detailLoading ? "animate-spin" : ""}`} />
                  <span>Refresh GeoIP</span>
                </button>
                {detailData.isBlocked ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => handleUnblock({ id: detailData.blockedRule?.id, ip: detailData.ip })}
                  >
                    <Unlock className="size-3.5 mr-1" />
                    <span>Unblock IP</span>
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    variant="danger"
                    onClick={() => openBlockModal(detailData.ip)}
                  >
                    <Ban className="size-3.5 mr-1" />
                    <span>Block IP</span>
                  </Button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="rounded-xl border border-border/60 bg-bg/50 p-3">
                <div className="flex items-center gap-1.5 text-[11px] text-text-muted mb-1">
                  <MapPin className="size-3.5" />
                  <span>Location</span>
                </div>
                <p className="text-xs font-semibold text-text-main" data-i18n-skip="true">
                  {detailData.geo?.country || "Unknown"} {detailData.geo?.countryCode ? `(${detailData.geo.countryCode})` : ""}
                </p>
                <p className="text-[11px] text-text-muted mt-0.5" data-i18n-skip="true">
                  {[detailData.geo?.city, detailData.geo?.region].filter(Boolean).join(", ") || "-"}
                </p>
                {detailData.geo?.lat != null && detailData.geo?.lon != null && (
                  <p className="text-[10px] font-mono text-text-muted mt-1" data-i18n-skip="true">
                    {detailData.geo.lat}, {detailData.geo.lon}
                  </p>
                )}
              </div>

              <div className="rounded-xl border border-border/60 bg-bg/50 p-3">
                <div className="flex items-center gap-1.5 text-[11px] text-text-muted mb-1">
                  <Wifi className="size-3.5" />
                  <span>ISP & ASN</span>
                </div>
                <p className="text-xs font-semibold text-text-main break-words" data-i18n-skip="true">
                  {detailData.geo?.isp || "-"}
                </p>
                <p className="text-[11px] text-text-muted break-words mt-0.5" data-i18n-skip="true">
                  {detailData.geo?.org || "-"}
                </p>
                {detailData.geo?.asn && (
                  <p className="text-[10px] font-mono text-text-muted mt-1" data-i18n-skip="true">
                    {detailData.geo.asn}
                  </p>
                )}
              </div>

              <div className="rounded-xl border border-border/60 bg-bg/50 p-3">
                <div className="flex items-center gap-1.5 text-[11px] text-text-muted mb-1">
                  <Activity className="size-3.5" />
                  <span>Traffic Summary</span>
                </div>
                <div className="flex items-baseline gap-2">
                  <span className="text-lg font-bold text-text-main" data-i18n-skip="true">{detailData.stats?.totalRequests || 0}</span>
                  <span className="text-[11px] text-text-muted">total</span>
                </div>
                <div className="flex items-center gap-2 text-[11px] mt-1">
                  <span className="text-red-500" data-i18n-skip="true">{detailData.stats?.blockedRequests || 0} blocked</span>
                  <span className="text-text-muted">•</span>
                  <span className="text-amber-500" data-i18n-skip="true">{detailData.stats?.errorRequests || 0} errors</span>
                </div>
              </div>

              <div className="rounded-xl border border-border/60 bg-bg/50 p-3">
                <div className="flex items-center gap-1.5 text-[11px] text-text-muted mb-1">
                  <Clock className="size-3.5" />
                  <span>Timestamps & Timezone</span>
                </div>
                <p className="text-[11px] text-text-main" data-i18n-skip="true">
                  TZ: {detailData.geo?.timezone || "-"}
                </p>
                <p className="text-[10px] text-text-muted mt-1" data-i18n-skip="true">
                  First: {formatDateTime(detailData.stats?.firstSeen)}
                </p>
                <p className="text-[10px] text-text-muted mt-0.5" data-i18n-skip="true">
                  Last: {formatDateTime(detailData.stats?.lastSeen)}
                </p>
              </div>
            </div>

            {detailData.isBlocked && detailData.blockedRule && (
              <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-500 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ShieldAlert className="size-4 shrink-0" />
                  <span>
                    Matched rule: <code className="font-mono font-semibold" data-i18n-skip="true">{detailData.blockedRule.ip}</code>
                    {detailData.blockedRule.reason ? ` — ${detailData.blockedRule.reason}` : ""}
                  </span>
                </div>
                <span className="text-[11px]" data-i18n-skip="true">
                  Hits blocked: {detailData.blockedRule.blockedHits || 0}
                </span>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="rounded-xl border border-border/60 bg-bg/40 p-3">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-text-muted uppercase mb-2">
                  <Server className="size-3.5" />
                  <span>Top Endpoints</span>
                </div>
                <div className="flex flex-col gap-1">
                  {(detailData.endpoints || []).length === 0 ? (
                    <span className="text-xs text-text-muted">-</span>
                  ) : (
                    detailData.endpoints.map((ep) => (
                      <div key={ep.path} className="flex items-center justify-between gap-2 text-xs">
                        <code className="font-mono text-[11px] text-text-main truncate" data-i18n-skip="true">{ep.path}</code>
                        <span className="text-[11px] text-text-muted shrink-0" data-i18n-skip="true">{ep.count}</span>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="rounded-xl border border-border/60 bg-bg/40 p-3">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-text-muted uppercase mb-2">
                  <KeyRound className="size-3.5" />
                  <span>API Keys Used</span>
                </div>
                <div className="flex flex-col gap-1">
                  {(detailData.apiKeys || []).length === 0 ? (
                    <span className="text-xs text-text-muted">-</span>
                  ) : (
                    detailData.apiKeys.map((k, idx) => (
                      <div key={`${k.id || k.name}_${idx}`} className="flex items-center justify-between gap-2 text-xs">
                        <span className="text-text-main truncate" data-i18n-skip="true">{k.name}</span>
                        <span className="text-[11px] text-text-muted shrink-0" data-i18n-skip="true">{k.count}</span>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="rounded-xl border border-border/60 bg-bg/40 p-3">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-text-muted uppercase mb-2">
                  <Cpu className="size-3.5" />
                  <span>Models Used</span>
                </div>
                <div className="flex flex-col gap-1">
                  {(detailData.models || []).length === 0 ? (
                    <span className="text-xs text-text-muted">-</span>
                  ) : (
                    detailData.models.map((m) => (
                      <div key={m.model} className="flex items-center justify-between gap-2 text-xs">
                        <code className="font-mono text-[11px] text-primary truncate" data-i18n-skip="true">{m.model}</code>
                        <span className="text-[11px] text-text-muted shrink-0" data-i18n-skip="true">{m.count}</span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-2">
                <p className="text-xs font-semibold text-text-main uppercase tracking-wide">Recent Requests</p>
                <button
                  type="button"
                  onClick={() => handleClearLogs(detailData.ip)}
                  className="text-[11px] text-red-500 hover:underline cursor-pointer"
                >
                  Clear IP Logs
                </button>
              </div>
              <div className="overflow-x-auto max-h-72 overflow-y-auto custom-scrollbar rounded-xl border border-border/60">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="sticky top-0 bg-bg border-b border-border/60 text-[10px] font-semibold text-text-muted uppercase">
                    <tr>
                      <th className="py-2 px-3">Time</th>
                      <th className="py-2 px-3">Endpoint</th>
                      <th className="py-2 px-3">Model</th>
                      <th className="py-2 px-3">Status</th>
                      <th className="py-2 px-3">API Key</th>
                      <th className="py-2 px-3">Client / User-Agent</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/40">
                    {(detailData.logs || []).length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-6 text-center text-text-muted">No request history</td>
                      </tr>
                    ) : (
                      detailData.logs.map((entry) => (
                        <tr key={entry.id} className="hover:bg-surface-2/30">
                          <td className="py-2 px-3 whitespace-nowrap text-[11px] text-text-muted" data-i18n-skip="true">
                            {formatDateTime(entry.createdAt)}
                          </td>
                          <td className="py-2 px-3 whitespace-nowrap">
                            <code className="font-mono text-[11px] text-text-main" data-i18n-skip="true">
                              {entry.method} {entry.path}
                            </code>
                          </td>
                          <td className="py-2 px-3">
                            <code className="font-mono text-[11px] text-primary" data-i18n-skip="true">
                              {entry.model || "-"}
                            </code>
                          </td>
                          <td className="py-2 px-3 whitespace-nowrap">
                            <span
                              className={`inline-flex px-1.5 py-0.5 rounded border text-[10px] font-mono ${statusBadgeClass(entry.status, entry.blocked)}`}
                              data-i18n-skip="true"
                            >
                              {entry.blocked ? "BLOCKED 403" : entry.status}
                            </span>
                          </td>
                          <td className="py-2 px-3 whitespace-nowrap text-[11px] text-text-main" data-i18n-skip="true">
                            {entry.apiKeyName || "-"}
                          </td>
                          <td className="py-2 px-3 max-w-[260px]">
                            <p className="text-[11px] text-text-main truncate" data-i18n-skip="true">
                              {entry.clientInfo ? `${entry.clientInfo.client} (${entry.clientInfo.os})` : "-"}
                            </p>
                            {entry.userAgent && (
                              <p className="text-[10px] text-text-muted font-mono truncate" title={entry.userAgent} data-i18n-skip="true">
                                {entry.userAgent}
                              </p>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        ) : null}
      </Modal>

      <ConfirmModal
        isOpen={Boolean(confirmState)}
        onClose={() => setConfirmState(null)}
        onConfirm={confirmState?.onConfirm}
        title={confirmState?.title || "Confirm"}
        message={confirmState?.message}
        variant="danger"
      />
    </div>
  );
}
