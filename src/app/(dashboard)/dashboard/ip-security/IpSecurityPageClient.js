"use client";

import { useState, useEffect, useCallback, useMemo } from "react";

const fmtNum = (n) => new Intl.NumberFormat("en-US").format(Math.round(Number(n || 0)));

const fmtAdaptive = (n) => {
  const v = Math.round(Number(n || 0));
  if (v >= 1_000_000_000_000) return `${(v / 1_000_000_000_000).toFixed(2)}T`;
  if (v >= 1_000_000_000) return `${(v / 1_000_000_000).toFixed(2)}B`;
  return fmtNum(v);
};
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
  LogIn,
  Flame,
  SlidersHorizontal,
  Save,
  X,
  Monitor,
  Bot,
} from "lucide-react";
import { Card, Button, Input, Modal, ConfirmModal, IpSecuritySkeleton, Toggle } from "@/shared/components";
import { useCopyToClipboard } from "@/shared/hooks/useCopyToClipboard";
import CountryFlag from "./CountryFlag";
import AdminAuditPanel from "./AdminAuditPanel";

const DURATION_OPTIONS = [
  { value: "permanent", label: "Permanent", minutes: 0 },
  { value: "60", label: "1 Hour", minutes: 60 },
  { value: "360", label: "6 Hours", minutes: 360 },
  { value: "1440", label: "24 Hours", minutes: 1440 },
  { value: "10080", label: "7 Days", minutes: 10080 },
  { value: "43200", label: "30 Days", minutes: 43200 },
];

const THREAT_CATEGORY_LABELS = {
  scanner: "Scanner Probe",
  sqli_xss: "SQLi / XSS",
  invalid_key_flood: "Key Brute-Force",
  rate_limit: "IP Rate Limit",
  prompt_injection: "Prompt Injection",
  prompt_leak: "Output Leak",
  proxy_blocked: "Proxy / VPN",
  country_blocked: "Country Block",
  login_bruteforce: "Login Brute-Force",
};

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

function loginStatusBadge(status) {
  switch (status) {
    case "success":
      return { cls: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30", label: "Success" };
    case "2fa_pending":
      return { cls: "bg-blue-500/15 text-blue-500 border-blue-500/30", label: "2FA Pending" };
    case "locked":
      return { cls: "bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30", label: "Locked" };
    case "blocked":
      return { cls: "bg-red-500/15 text-red-500 border-red-500/30", label: "Blocked" };
    case "2fa_denied":
      return { cls: "bg-red-500/15 text-red-500 border-red-500/30", label: "2FA Denied" };
    default:
      return { cls: "bg-red-500/15 text-red-500 border-red-500/30", label: "Failed" };
  }
}

function authStateBadge(state) {
  switch (state) {
    case "authenticated":
      return { cls: "bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 border-emerald-500/25", label: "Authenticated" };
    case "blocked":
      return { cls: "bg-rose-500/15 text-rose-500 border-rose-500/30", label: "Blocked" };
    case "unauthorized":
      return { cls: "bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30", label: "Unauthorized" };
    case "api_key":
      return { cls: "bg-sky-500/15 text-sky-500 border-sky-500/30", label: "API Key" };
    default:
      return { cls: "glass-pill text-text-muted border-border/60", label: "Guest" };
  }
}

function severityBadge(severity) {
  switch (severity) {
    case "critical":
      return "bg-red-600/15 text-red-500 border-red-500/40";
    case "high":
      return "bg-orange-500/15 text-orange-500 border-orange-500/30";
    case "low":
      return "bg-blue-500/15 text-blue-500 border-blue-500/30";
    default:
      return "bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30";
  }
}

export default function IpSecurityPageClient() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [autoRefresh, setAutoRefresh] = useState(false);
  const [activeTab, setActiveTab] = useState("web");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  const [stats, setStats] = useState({
    uniqueIps: 0,
    totalRequests: 0,
    uniqueApiIps: 0,
    totalApiRequests: 0,
    uniqueWebIps: 0,
    totalWebRequests: 0,
    webBlockedRequests: 0,
    blockedRequests: 0,
    activeBlockedIps: 0,
    totalBlockedHits: 0,
    totalLoginAttempts: 0,
    failedLoginAttempts: 0,
    totalThreats: 0,
  });
  const [requestIps, setRequestIps] = useState([]);
  const [webIps, setWebIps] = useState([]);
  const [loginAttempts, setLoginAttempts] = useState([]);
  const [securityThreats, setSecurityThreats] = useState([]);
  const [blockedIps, setBlockedIps] = useState([]);
  const [securityConfig, setSecurityConfig] = useState(null);
  const [configDraft, setConfigDraft] = useState(null);
  const [countryInput, setCountryInput] = useState("");
  const [savingConfig, setSavingConfig] = useState(false);
  const [configSavedNotice, setConfigSavedNotice] = useState(false);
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
        setWebIps(data.webIps || []);
        setLoginAttempts(data.loginAttempts || []);
        setSecurityThreats(data.securityThreats || []);
        setBlockedIps(data.blockedIps || []);
        setCurrentClientIp(data.currentClientIp || "");
        if (data.securityConfig) {
          setSecurityConfig(data.securityConfig);
          setConfigDraft((prev) => prev || data.securityConfig);
        }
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

  const openBlockModal = (prefillIp = "", defaultScope = "api", defaultReason = "") => {
    setBlockIpInput(prefillIp);
    setBlockScope(defaultScope);
    setBlockDuration("permanent");
    setBlockReason(defaultReason);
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

  const handleClearLogs = (type = "requests", targetIp = null) => {
    const labelMap = {
      requests: targetIp ? `request logs for ${targetIp}` : "all API request IP logs",
      web: targetIp ? `web frontend logs for ${targetIp}` : "all web frontend visitor logs",
      logins: "all login attempt logs",
      threats: "all security threat logs",
    };
    setConfirmState({
      title: "Clear Logs",
      message: `Remove ${labelMap[type] || "logs"}? Active blocked IP rules will remain intact.`,
      onConfirm: async () => {
        setConfirmState(null);
        try {
          const params = new URLSearchParams({ type });
          if (targetIp) params.set("ip", targetIp);
          const res = await fetch(`/api/ip-security/logs?${params.toString()}`, { method: "DELETE" });
          if (res.ok) {
            await fetchOverview({ silent: true });
            if (detailIp && (!targetIp || detailIp === targetIp)) {
              openDetailModal(detailIp);
            }
          }
        } catch (error) {
          console.log("Error clearing logs:", error);
        }
      },
    });
  };

  const handleSaveConfig = async () => {
    if (!configDraft) return;
    setSavingConfig(true);
    setConfigSavedNotice(false);
    try {
      const res = await fetch("/api/ip-security/config", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(configDraft),
      });
      if (res.ok) {
        const data = await res.json();
        setSecurityConfig(data.config);
        setConfigDraft(data.config);
        setConfigSavedNotice(true);
        setTimeout(() => setConfigSavedNotice(false), 2500);
      }
    } catch (error) {
      console.log("Error saving security config:", error);
    } finally {
      setSavingConfig(false);
    }
  };

  const addBlockedCountry = () => {
    const code = countryInput.trim().toUpperCase();
    if (!/^[A-Z]{2}$/.test(code) || !configDraft) return;
    const current = configDraft.blockedCountries || [];
    if (!current.includes(code)) {
      setConfigDraft({ ...configDraft, blockedCountries: [...current, code] });
    }
    setCountryInput("");
  };

  const removeBlockedCountry = (code) => {
    if (!configDraft) return;
    setConfigDraft({
      ...configDraft,
      blockedCountries: (configDraft.blockedCountries || []).filter((c) => c !== code),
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

  const filteredWebIps = useMemo(() => {
    const q = search.trim().toLowerCase();
    return webIps.filter((item) => {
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
        item.lastAuthState,
        item.clientInfo?.client,
        item.clientInfo?.os,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [webIps, search, statusFilter]);

  const filteredLogins = useMemo(() => {
    const q = search.trim().toLowerCase();
    return loginAttempts.filter((item) => {
      if (statusFilter === "blocked" && item.status === "success") return false;
      if (statusFilter === "allowed" && item.status !== "success") return false;
      if (!q) return true;
      const hay = [
        item.ip,
        item.status,
        item.reason,
        item.geo?.country,
        item.geo?.city,
        item.geo?.isp,
        item.clientInfo?.client,
        item.clientInfo?.os,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [loginAttempts, search, statusFilter]);

  const filteredThreats = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return securityThreats;
    return securityThreats.filter((item) => {
      const hay = [
        item.ip,
        item.category,
        item.severity,
        item.path,
        item.detail,
        item.action,
        item.apiKeyName,
        item.geo?.country,
        item.geo?.isp,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [securityThreats, search]);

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
      ((blockScope === "all" || blockScope === "dashboard") && currentClientIp && base === currentClientIp.toLowerCase())
    );
  }, [blockIpInput, blockScope, currentClientIp]);

  if (loading) {
    return <IpSecuritySkeleton />;
  }

  return (
    <div className="flex min-w-0 flex-col gap-5">
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        <Card padding="sm">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[10px] font-semibold text-text-muted uppercase tracking-wider truncate">Unique IPs</p>
              <p className="text-2xl font-bold text-text-main mt-1 font-mono tabular-nums truncate" title={fmtNum(stats.uniqueIps)} data-i18n-skip="true">{fmtAdaptive(stats.uniqueIps)}</p>
            </div>
            <div className="size-9 rounded-xl bg-primary/12 text-primary flex items-center justify-center shrink-0">
              <Globe className="size-4.5" />
            </div>
          </div>
        </Card>

        <Card padding="sm">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[10px] font-semibold text-text-muted uppercase tracking-wider truncate">Web Frontend</p>
              <p className="text-2xl font-bold text-sky-500 mt-1 font-mono tabular-nums truncate" title={fmtNum(stats.totalWebRequests)} data-i18n-skip="true">{fmtAdaptive(stats.totalWebRequests)}</p>
              <p className="text-[10px] text-text-muted truncate tabular-nums" data-i18n-skip="true">{fmtNum(stats.uniqueWebIps)} visitors</p>
            </div>
            <div className="size-9 rounded-xl bg-sky-500/12 text-sky-500 flex items-center justify-center shrink-0">
              <Monitor className="size-4.5" />
            </div>
          </div>
        </Card>

        <Card padding="sm">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[10px] font-semibold text-text-muted uppercase tracking-wider truncate">API Requests</p>
              <p className="text-2xl font-bold text-emerald-500 mt-1 font-mono tabular-nums truncate" title={fmtNum(stats.totalApiRequests)} data-i18n-skip="true">{fmtAdaptive(stats.totalApiRequests)}</p>
              <p className="text-[10px] text-text-muted truncate tabular-nums" data-i18n-skip="true">{fmtNum(stats.uniqueApiIps)} clients</p>
            </div>
            <div className="size-9 rounded-xl bg-emerald-500/12 text-emerald-500 flex items-center justify-center shrink-0">
              <Activity className="size-4.5" />
            </div>
          </div>
        </Card>

        <Card padding="sm">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[10px] font-semibold text-text-muted uppercase tracking-wider truncate">Failed Logins</p>
              <p className="text-2xl font-bold text-amber-500 mt-1 font-mono tabular-nums truncate" title={fmtNum(stats.failedLoginAttempts)} data-i18n-skip="true">{fmtAdaptive(stats.failedLoginAttempts)}</p>
            </div>
            <div className="size-9 rounded-xl bg-amber-500/12 text-amber-500 flex items-center justify-center shrink-0">
              <LogIn className="size-4.5" />
            </div>
          </div>
        </Card>

        <Card padding="sm">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[10px] font-semibold text-text-muted uppercase tracking-wider truncate">Threats Caught</p>
              <p className="text-2xl font-bold text-orange-500 mt-1 font-mono tabular-nums truncate" title={fmtNum(stats.totalThreats)} data-i18n-skip="true">{fmtAdaptive(stats.totalThreats)}</p>
            </div>
            <div className="size-9 rounded-xl bg-orange-500/12 text-orange-500 flex items-center justify-center shrink-0">
              <Flame className="size-4.5" />
            </div>
          </div>
        </Card>

        <Card padding="sm">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[10px] font-semibold text-text-muted uppercase tracking-wider truncate">Blocked IPs</p>
              <p className="text-2xl font-bold text-rose-500 mt-1 font-mono tabular-nums truncate" title={fmtNum(stats.activeBlockedIps)} data-i18n-skip="true">{fmtAdaptive(stats.activeBlockedIps)}</p>
            </div>
            <div className="size-9 rounded-xl bg-rose-500/12 text-rose-500 flex items-center justify-center shrink-0">
              <ShieldBan className="size-4.5" />
            </div>
          </div>
        </Card>
      </div>

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4 pb-3 border-b border-border/60">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="size-9 rounded-2xl bg-primary/12 text-primary ring-1 ring-primary/20 flex items-center justify-center shrink-0">
              <ShieldBan className="size-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-text-main tracking-tight">IP Security &amp; Traffic Monitor</h2>
              <p className="text-xs text-text-muted">Track both Web Frontend visitors and API clients with GeoIP, WAF threats, and firewall bans</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setAutoRefresh((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-2.5 h-8 rounded-xl border text-xs font-medium transition-all cursor-pointer ${
                autoRefresh
                  ? "border-emerald-500/40 bg-emerald-500/12 text-emerald-600 dark:text-emerald-400"
                  : "glass-pill text-text-muted hover:text-text-main hover:border-primary/35"
              }`}
            >
              <span className={`size-1.5 rounded-full ${autoRefresh ? "bg-emerald-500 animate-pulse" : "bg-text-muted/50"}`} />
              <span>Live</span>
            </button>

            <button
              type="button"
              onClick={() => fetchOverview({ refreshGeo: false })}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 px-2.5 h-8 rounded-xl glass-pill hover:border-primary/35 text-xs font-medium text-text-main transition-all cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`size-3.5 ${refreshing ? "animate-spin" : ""}`} />
              <span>Refresh</span>
            </button>

            {(activeTab === "web" || activeTab === "requests" || activeTab === "logins" || activeTab === "threats") && (
              <button
                type="button"
                onClick={() => handleClearLogs(activeTab, null)}
                className="inline-flex items-center gap-1.5 px-2.5 h-8 rounded-xl glass-pill hover:bg-rose-500/12 hover:text-rose-500 hover:border-rose-500/30 text-xs font-medium text-text-muted transition-all cursor-pointer"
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
          <div className="flex flex-wrap items-center gap-1 rounded-2xl glass-pill p-1">
            <button
              type="button"
              onClick={() => { setActiveTab("web"); setStatusFilter("all"); }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium transition-all cursor-pointer ${
                activeTab === "web" ? "bg-sky-500 text-white shadow-2xs" : "text-text-muted hover:text-text-main"
              }`}
            >
              <Monitor className="size-3.5" />
              <span>Web Frontend</span>
              <span className={`px-1.5 py-0.2 rounded-full text-[10px] ${activeTab === "web" ? "bg-white/20 text-white" : "glass-pill text-text-muted"}`} data-i18n-skip="true">
                {webIps.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => { setActiveTab("requests"); setStatusFilter("all"); }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium transition-all cursor-pointer ${
                activeTab === "requests" ? "bg-primary text-white shadow-2xs" : "text-text-muted hover:text-text-main"
              }`}
            >
              <span>API Requests</span>
              <span className={`px-1.5 py-0.2 rounded-full text-[10px] ${activeTab === "requests" ? "bg-white/20 text-white" : "glass-pill text-text-muted"}`} data-i18n-skip="true">
                {requestIps.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => { setActiveTab("logins"); setStatusFilter("all"); }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium transition-all cursor-pointer ${
                activeTab === "logins" ? "bg-amber-500 text-white shadow-2xs" : "text-text-muted hover:text-text-main"
              }`}
            >
              <span>Login Attempts</span>
              <span className={`px-1.5 py-0.2 rounded-full text-[10px] ${activeTab === "logins" ? "bg-white/20 text-white" : "glass-pill text-text-muted"}`} data-i18n-skip="true">
                {loginAttempts.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("threats")}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium transition-all cursor-pointer ${
                activeTab === "threats" ? "bg-orange-500 text-white shadow-2xs" : "text-text-muted hover:text-text-main"
              }`}
            >
              <span>Threats</span>
              <span className={`px-1.5 py-0.2 rounded-full text-[10px] ${activeTab === "threats" ? "bg-white/20 text-white" : "glass-pill text-text-muted"}`} data-i18n-skip="true">
                {securityThreats.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("blocked")}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium transition-all cursor-pointer ${
                activeTab === "blocked" ? "bg-rose-500 text-white shadow-2xs" : "text-text-muted hover:text-text-main"
              }`}
            >
              <span>Blocked</span>
              <span className={`px-1.5 py-0.2 rounded-full text-[10px] ${activeTab === "blocked" ? "bg-white/20 text-white" : "glass-pill text-text-muted"}`} data-i18n-skip="true">
                {blockedIps.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("audit")}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium transition-all cursor-pointer ${
                activeTab === "audit" ? "bg-violet-500 text-white shadow-2xs" : "text-text-muted hover:text-text-main"
              }`}
            >
              <ShieldCheck className="size-3.5" />
              <span>Audit Log</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("rules")}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium transition-all cursor-pointer ${
                activeTab === "rules" ? "bg-primary text-white shadow-2xs" : "text-text-muted hover:text-text-main"
              }`}
            >
              <SlidersHorizontal className="size-3.5" />
              <span>Rules</span>
            </button>
          </div>

          {activeTab !== "rules" && activeTab !== "audit" && (
            <div className="flex flex-wrap items-center gap-2 flex-1 sm:flex-initial justify-end">
              {(activeTab === "web" || activeTab === "requests" || activeTab === "logins") && (
                <div className="inline-flex items-center rounded-2xl glass-pill p-0.5">
                  {["all", "allowed", "blocked"].map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setStatusFilter(f)}
                      className={`px-2.5 py-1 rounded-xl text-[11px] font-medium transition-all cursor-pointer ${
                        statusFilter === f
                          ? "bg-white/90 dark:bg-white/15 text-text-main font-semibold shadow-2xs"
                          : "text-text-muted hover:text-text-main"
                      }`}
                    >
                      {f === "all"
                        ? "All"
                        : f === "allowed"
                          ? activeTab === "logins" ? "Success" : "Allowed"
                          : activeTab === "logins" ? "Failed" : "Blocked"}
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
                  className="w-full h-8 pl-8 pr-7 rounded-xl glass-input text-xs text-text-main placeholder:text-text-muted/70 outline-none"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch("")}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-main"
                  >
                    <X className="size-3" />
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {activeTab === "web" && (
          filteredWebIps.length === 0 ? (
            <div className="text-center py-12 rounded-2xl border border-dashed border-border/70 glass-subcard">
              <div className="inline-flex items-center justify-center size-12 rounded-2xl bg-sky-500/12 text-sky-500 mb-3">
                <Monitor className="size-6" />
              </div>
              <p className="text-sm font-medium text-text-main mb-1">No web frontend visitors recorded yet</p>
              <p className="text-xs text-text-muted">Visits to /, /login, /dashboard, and internal web endpoints will appear here automatically</p>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-border/60 glass-subcard">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-border/60 bg-black/[0.025] dark:bg-white/[0.04] text-[10px] font-semibold text-text-muted uppercase tracking-wider">
                    <th className="py-2.5 px-3.5 whitespace-nowrap">Visitor IP</th>
                    <th className="py-2.5 px-3.5 whitespace-nowrap">Location &amp; ISP</th>
                    <th className="py-2.5 px-3.5 whitespace-nowrap text-center">Web Requests</th>
                    <th className="py-2.5 px-3.5 whitespace-nowrap">Last Page / Route</th>
                    <th className="py-2.5 px-3.5 whitespace-nowrap">Browser / Client</th>
                    <th className="py-2.5 px-3.5 whitespace-nowrap text-center">Access</th>
                    <th className="py-2.5 px-3.5 whitespace-nowrap text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/45 text-xs">
                  {filteredWebIps.map((item) => {
                    const authMeta = authStateBadge(item.isBlocked ? "blocked" : item.lastAuthState);
                    return (
                      <tr key={item.ip} className="hover:bg-black/[0.025] dark:hover:bg-white/[0.04] transition-colors">
                        <td className="py-3 px-3.5 align-middle whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            <code className="font-mono font-semibold text-text-main" data-i18n-skip="true">{item.ip}</code>
                            <button
                              type="button"
                              onClick={() => copy(item.ip, `web_ip_${item.ip}`)}
                              className="p-1 rounded-md text-text-muted hover:text-text-main hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                              title="Copy IP"
                            >
                              {copied === `web_ip_${item.ip}` ? <Check className="size-3 text-emerald-500" /> : <Copy className="size-3" />}
                            </button>
                            {currentClientIp && item.ip === currentClientIp && (
                              <span className="px-1.5 py-0.2 rounded-full bg-primary/12 text-primary text-[10px] font-semibold">You</span>
                            )}
                          </div>
                          <p className="text-[10px] text-text-muted mt-0.5">{formatRelativeTime(item.lastSeen)}</p>
                        </td>

                        <td className="py-3 px-3.5 align-middle">
                          <div className="flex items-center gap-2 min-w-0">
                            <CountryFlag countryCode={item.geo?.countryCode} isLocal={item.geo?.isLocal} size="sm" />
                            <div className="min-w-0">
                              <p className="text-xs font-medium text-text-main truncate max-w-[180px]" data-i18n-skip="true">
                                {[item.geo?.city, item.geo?.country].filter(Boolean).join(", ") || "Unknown"}
                              </p>
                              <div className="flex items-center gap-1 flex-wrap mt-0.5">
                                <span className="text-[10px] text-text-muted truncate max-w-[150px]" data-i18n-skip="true">
                                  {item.geo?.isp || item.geo?.org || "-"}
                                </span>
                                {item.geo?.isProxy && (
                                  <span className="px-1.5 py-0.2 rounded-full bg-amber-500/15 text-amber-500 text-[9px] font-semibold">VPN</span>
                                )}
                                {item.geo?.isHosting && (
                                  <span className="px-1.5 py-0.2 rounded-full bg-purple-500/15 text-purple-500 text-[9px] font-semibold">DC</span>
                                )}
                              </div>
                            </div>
                          </div>
                        </td>

                        <td className="py-3 px-3.5 align-middle text-center whitespace-nowrap">
                          <span className="text-sm font-bold font-mono text-sky-500 tabular-nums" data-i18n-skip="true">{fmtNum(item.totalRequests)}</span>
                          <div className="text-[10px] text-text-muted mt-0.5 tabular-nums" data-i18n-skip="true">
                            {fmtNum(item.uniquePaths || 1)} paths{item.blockedRequests > 0 ? ` · ${fmtNum(item.blockedRequests)} blk` : ""}
                          </div>
                        </td>

                        <td className="py-3 px-3.5 align-middle max-w-[230px]">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className={`px-1.5 py-0.5 rounded border text-[9px] font-mono shrink-0 ${statusBadgeClass(item.lastStatus, item.lastBlocked)}`} data-i18n-skip="true">
                              {item.lastStatus}
                            </span>
                            <code className="font-mono text-[11px] text-text-main truncate" title={item.lastPath} data-i18n-skip="true">
                              {item.lastMethod} {item.lastPath || "/"}
                            </code>
                          </div>
                        </td>

                        <td className="py-3 px-3.5 align-middle whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            {item.clientInfo?.isBot && <Bot className="size-3.5 text-amber-500 shrink-0" />}
                            <div>
                              <p className="text-xs font-medium text-text-main" data-i18n-skip="true">{item.clientInfo?.client || "Browser"}</p>
                              <p className="text-[10px] text-text-muted" data-i18n-skip="true">{item.clientInfo?.os || "Unknown"}</p>
                            </div>
                          </div>
                        </td>

                        <td className="py-3 px-3.5 align-middle text-center whitespace-nowrap">
                          <span className={`inline-flex px-2 py-0.5 rounded-full border text-[10px] font-semibold ${authMeta.cls}`}>
                            {authMeta.label}
                          </span>
                        </td>

                        <td className="py-3 px-3.5 align-middle text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openDetailModal(item.ip)}
                              className="inline-flex items-center gap-1 px-2.5 h-7 rounded-lg glass-pill hover:border-primary/35 text-[11px] font-medium text-text-main cursor-pointer"
                            >
                              <Eye className="size-3" />
                              <span>Inspect</span>
                            </button>
                            {item.isBlocked ? (
                              <button
                                type="button"
                                onClick={() => handleUnblock({ id: item.blockedRule?.id, ip: item.ip })}
                                className="inline-flex items-center gap-1 px-2.5 h-7 rounded-lg border border-emerald-500/30 bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/20 text-[11px] font-medium cursor-pointer"
                              >
                                <Unlock className="size-3" />
                                <span>Unblock</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => openBlockModal(item.ip, "dashboard")}
                                className="inline-flex items-center gap-1 px-2.5 h-7 rounded-lg border border-rose-500/25 bg-rose-500/10 text-rose-500 hover:bg-rose-500/20 text-[11px] font-medium cursor-pointer"
                              >
                                <Ban className="size-3" />
                                <span>Block</span>
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        )}

        {activeTab === "requests" && (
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
                    <th className="py-2.5 px-3.5 whitespace-nowrap">IP Address</th>
                    <th className="py-2.5 px-3.5 whitespace-nowrap">Location</th>
                    <th className="py-2.5 px-3.5 whitespace-nowrap">ISP / Network</th>
                    <th className="py-2.5 px-3.5 whitespace-nowrap text-center">Requests</th>
                    <th className="py-2.5 px-3.5 whitespace-nowrap">Last Activity</th>
                    <th className="py-2.5 px-3.5 whitespace-nowrap text-center">Status</th>
                    <th className="py-2.5 px-3.5 whitespace-nowrap text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50 text-xs">
                  {filteredRequestIps.map((item) => (
                    <tr key={item.ip} className="hover:bg-surface-2/40 transition-colors">
                      <td className="py-3 px-3.5 align-middle whitespace-nowrap">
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
                        {(item.geo?.isLocal || item.geo?.isProxy || item.geo?.isHosting || currentClientIp === item.ip) && (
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
                        )}
                      </td>

                      <td className="py-3 px-3.5 align-middle">
                        <div className="flex items-center gap-2.5 min-w-[140px]">
                          <CountryFlag countryCode={item.geo?.countryCode} isLocal={item.geo?.isLocal} size="sm" />
                          <div className="min-w-0">
                            <p className="font-medium text-text-main truncate max-w-[155px] leading-tight" data-i18n-skip="true">
                              {item.geo?.country || "Unknown"}
                              {item.geo?.countryCode && !item.geo?.isLocal ? ` (${item.geo.countryCode})` : ""}
                            </p>
                            <p className="text-[11px] text-text-muted truncate max-w-[155px] leading-tight mt-0.5" data-i18n-skip="true">
                              {[item.geo?.city, item.geo?.region].filter(Boolean).join(", ") || "-"}
                            </p>
                          </div>
                        </div>
                      </td>

                      <td className="py-3 px-3.5 align-middle">
                        <div className="min-w-[120px] max-w-[175px]">
                          <p className="text-text-main truncate leading-tight" data-i18n-skip="true">
                            {item.geo?.isp || item.geo?.org || "-"}
                          </p>
                          <p className="text-[10px] font-mono text-text-muted truncate leading-tight mt-0.5" data-i18n-skip="true">
                            {item.geo?.asn || "-"}
                          </p>
                        </div>
                      </td>

                      <td className="py-3 px-3.5 align-middle text-center whitespace-nowrap">
                        <span className="font-semibold font-mono text-text-main tabular-nums" data-i18n-skip="true">{fmtNum(item.totalRequests)}</span>
                        {item.blockedRequests > 0 && (
                          <p className="text-[10px] text-red-500 font-medium leading-tight mt-0.5 tabular-nums" data-i18n-skip="true">
                            {fmtNum(item.blockedRequests)} blocked
                          </p>
                        )}
                      </td>

                      <td className="py-3 px-3.5 align-middle">
                        <div className="flex flex-col gap-0.5 max-w-[235px]">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className={`px-1.5 py-0.2 rounded border text-[10px] font-mono shrink-0 ${statusBadgeClass(item.lastStatus, item.lastBlocked)}`} data-i18n-skip="true">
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

                      <td className="py-3 px-3.5 align-middle text-center whitespace-nowrap">
                        {item.isBlocked ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-red-500/15 text-red-500 border border-red-500/30 text-[10px] font-semibold">
                            <ShieldBan className="size-3" />
                            <span>Blocked</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 text-[10px] font-semibold">
                            <ShieldCheck className="size-3" />
                            <span>Allowed</span>
                          </span>
                        )}
                      </td>

                      <td className="py-3 px-3.5 align-middle text-right whitespace-nowrap">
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
                              onClick={() => openBlockModal(item.ip, "api")}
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
        )}

        {activeTab === "logins" && (
          filteredLogins.length === 0 ? (
            <div className="text-center py-12 rounded-xl border border-dashed border-border/70 bg-bg/40">
              <div className="inline-flex items-center justify-center size-12 rounded-2xl bg-amber-500/10 text-amber-500 mb-3">
                <LogIn className="size-6" />
              </div>
              <p className="text-sm font-medium text-text-main mb-1">No login attempts recorded yet</p>
              <p className="text-xs text-text-muted">Dashboard sign-in successes, failures, lockouts, and 2FA events will appear here</p>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-border/60">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-border/60 bg-bg/70 text-[11px] font-semibold text-text-muted uppercase tracking-wider">
                    <th className="py-2.5 px-3.5 whitespace-nowrap">Time</th>
                    <th className="py-2.5 px-3.5 whitespace-nowrap">IP Address</th>
                    <th className="py-2.5 px-3.5 whitespace-nowrap">Location</th>
                    <th className="py-2.5 px-3.5 whitespace-nowrap">Client / Device</th>
                    <th className="py-2.5 px-3.5 whitespace-nowrap text-center">Result</th>
                    <th className="py-2.5 px-3.5 whitespace-nowrap">Reason</th>
                    <th className="py-2.5 px-3.5 whitespace-nowrap text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50 text-xs">
                  {filteredLogins.map((row) => {
                    const badge = loginStatusBadge(row.status);
                    return (
                      <tr key={row.id} className="hover:bg-surface-2/40 transition-colors">
                        <td className="py-3 px-3.5 align-middle whitespace-nowrap">
                          <p className="text-text-main font-medium" data-i18n-skip="true">{formatRelativeTime(row.createdAt)}</p>
                          <p className="text-[10px] text-text-muted" data-i18n-skip="true">{formatDateTime(row.createdAt)}</p>
                        </td>

                        <td className="py-3 px-3.5 align-middle whitespace-nowrap">
                          <code className="font-mono font-semibold text-text-main" data-i18n-skip="true">{row.ip}</code>
                          {row.geo?.isp && (
                            <p className="text-[10px] text-text-muted truncate max-w-[150px]" data-i18n-skip="true">{row.geo.isp}</p>
                          )}
                        </td>

                        <td className="py-3 px-3.5 align-middle">
                          <div className="flex items-center gap-2.5 min-w-[130px]">
                            <CountryFlag countryCode={row.geo?.countryCode} isLocal={row.geo?.isLocal} size="sm" />
                            <div className="min-w-0">
                              <p className="font-medium text-text-main truncate max-w-[140px] leading-tight" data-i18n-skip="true">
                                {row.geo?.country || "Unknown"}
                              </p>
                              <p className="text-[10px] text-text-muted truncate max-w-[140px] leading-tight mt-0.5" data-i18n-skip="true">
                                {[row.geo?.city, row.geo?.region].filter(Boolean).join(", ") || "-"}
                              </p>
                            </div>
                          </div>
                        </td>

                        <td className="py-3 px-3.5 align-middle">
                          <p className="text-text-main truncate max-w-[170px]" data-i18n-skip="true">
                            {row.clientInfo ? `${row.clientInfo.client} (${row.clientInfo.os})` : "-"}
                          </p>
                          {row.userAgent && (
                            <p className="text-[10px] font-mono text-text-muted truncate max-w-[170px]" title={row.userAgent} data-i18n-skip="true">
                              {row.userAgent}
                            </p>
                          )}
                        </td>

                        <td className="py-3 px-3.5 align-middle text-center whitespace-nowrap">
                          <span className={`inline-flex px-2.5 py-0.5 rounded-full border text-[10px] font-semibold ${badge.cls}`}>
                            {badge.label}
                          </span>
                        </td>

                        <td className="py-3 px-3.5 align-middle">
                          <p className="text-text-muted max-w-[180px] truncate" title={row.reason} data-i18n-skip="true">
                            {row.reason || "-"}
                          </p>
                        </td>

                        <td className="py-3 px-3.5 align-middle text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openDetailModal(row.ip)}
                              className="inline-flex items-center gap-1 px-2.5 h-7 rounded-lg border border-border/70 bg-surface hover:bg-surface-2 text-text-main text-[11px] font-medium cursor-pointer"
                            >
                              <Eye className="size-3" />
                              <span>Details</span>
                            </button>
                            {row.isBlocked ? (
                              <button
                                type="button"
                                onClick={() => handleUnblock({ id: row.blockedRuleId, ip: row.ip })}
                                className="inline-flex items-center gap-1 px-2.5 h-7 rounded-lg border border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-[11px] font-medium cursor-pointer"
                              >
                                <Unlock className="size-3" />
                                <span>Unblock</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => openBlockModal(row.ip, "all", "Suspicious login attempts")}
                                className="inline-flex items-center gap-1 px-2.5 h-7 rounded-lg border border-red-500/30 bg-red-500/10 hover:bg-red-500/20 text-red-500 text-[11px] font-medium cursor-pointer"
                              >
                                <Ban className="size-3" />
                                <span>Block</span>
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        )}

        {activeTab === "threats" && (
          filteredThreats.length === 0 ? (
            <div className="text-center py-12 rounded-xl border border-dashed border-border/70 bg-bg/40">
              <div className="inline-flex items-center justify-center size-12 rounded-2xl bg-emerald-500/10 text-emerald-500 mb-3">
                <ShieldCheck className="size-6" />
              </div>
              <p className="text-sm font-medium text-text-main mb-1">No security threats detected</p>
              <p className="text-xs text-text-muted">Scanner probes, brute-force attacks, scraping floods, and prompt-leak attempts will appear here</p>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-border/60">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-border/60 bg-bg/70 text-[11px] font-semibold text-text-muted uppercase tracking-wider">
                    <th className="py-2.5 px-3.5 whitespace-nowrap">Time</th>
                    <th className="py-2.5 px-3.5 whitespace-nowrap">IP & Location</th>
                    <th className="py-2.5 px-3.5 whitespace-nowrap">Threat Type</th>
                    <th className="py-2.5 px-3.5 whitespace-nowrap">Target & Detail</th>
                    <th className="py-2.5 px-3.5 whitespace-nowrap text-center">Action</th>
                    <th className="py-2.5 px-3.5 whitespace-nowrap text-right">Controls</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50 text-xs">
                  {filteredThreats.map((t) => (
                    <tr key={t.id} className="hover:bg-surface-2/40 transition-colors">
                      <td className="py-3 px-3.5 align-middle whitespace-nowrap">
                        <p className="text-text-main font-medium" data-i18n-skip="true">{formatRelativeTime(t.createdAt)}</p>
                        <p className="text-[10px] text-text-muted" data-i18n-skip="true">{formatDateTime(t.createdAt)}</p>
                      </td>

                      <td className="py-3 px-3.5 align-middle">
                        <div className="flex items-center gap-2.5">
                          <CountryFlag countryCode={t.geo?.countryCode} isLocal={t.geo?.isLocal} size="sm" />
                          <div className="min-w-0">
                            <code className="font-mono font-semibold text-text-main block leading-tight" data-i18n-skip="true">{t.ip}</code>
                            <p className="text-[10px] text-text-muted truncate max-w-[150px] leading-tight mt-0.5" data-i18n-skip="true">
                              {t.geo?.country || "Unknown"}{t.geo?.isp ? ` • ${t.geo.isp}` : ""}
                            </p>
                          </div>
                        </div>
                      </td>

                      <td className="py-3 px-3.5 align-middle whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <span className={`inline-flex px-2 py-0.5 rounded-full border text-[10px] font-semibold uppercase ${severityBadge(t.severity)}`}>
                            {t.severity}
                          </span>
                          <span className="font-medium text-text-main">
                            {THREAT_CATEGORY_LABELS[t.category] || t.category}
                          </span>
                        </div>
                      </td>

                      <td className="py-3 px-3.5 align-middle">
                        <div className="max-w-[280px]">
                          <code className="text-[11px] font-mono text-text-main block truncate" data-i18n-skip="true">
                            {t.method} {t.path}
                          </code>
                          <p className="text-[11px] text-text-muted truncate mt-0.5" title={t.detail} data-i18n-skip="true">
                            {t.detail}
                          </p>
                        </div>
                      </td>

                      <td className="py-3 px-3.5 align-middle text-center whitespace-nowrap">
                        <span className={`inline-flex px-2 py-0.5 rounded-full border text-[10px] font-semibold ${
                          t.action === "auto_banned"
                            ? "bg-red-500/15 text-red-500 border-red-500/30"
                            : t.action === "blocked" || t.action === "redacted"
                              ? "bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30"
                              : "bg-surface-2 text-text-muted border-border/60"
                        }`}>
                          {t.action === "auto_banned" ? "Auto-Banned" : t.action === "redacted" ? "Redacted" : t.action === "blocked" ? "Blocked" : "Logged"}
                        </span>
                      </td>

                      <td className="py-3 px-3.5 align-middle text-right whitespace-nowrap">
                        {t.isBlocked ? (
                          <button
                            type="button"
                            onClick={() => handleUnblock({ id: t.blockedRuleId, ip: t.ip })}
                            className="inline-flex items-center gap-1 px-2.5 h-7 rounded-lg border border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-[11px] font-medium cursor-pointer"
                          >
                            <Unlock className="size-3" />
                            <span>Unblock</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => openBlockModal(t.ip, "all", t.detail || t.category)}
                            className="inline-flex items-center gap-1 px-2.5 h-7 rounded-lg border border-red-500/30 bg-red-500/10 hover:bg-red-500/20 text-red-500 text-[11px] font-medium cursor-pointer"
                          >
                            <Ban className="size-3" />
                            <span>Block</span>
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        )}

        {activeTab === "blocked" && (
          filteredBlockedIps.length === 0 ? (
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
                    <th className="py-2.5 px-3.5 whitespace-nowrap">IP / CIDR</th>
                    <th className="py-2.5 px-3.5 whitespace-nowrap">Location</th>
                    <th className="py-2.5 px-3.5 whitespace-nowrap text-center">Scope</th>
                    <th className="py-2.5 px-3.5 whitespace-nowrap">Reason</th>
                    <th className="py-2.5 px-3.5 whitespace-nowrap text-center">Blocked Hits</th>
                    <th className="py-2.5 px-3.5 whitespace-nowrap">Expires</th>
                    <th className="py-2.5 px-3.5 whitespace-nowrap text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50 text-xs">
                  {filteredBlockedIps.map((rule) => (
                    <tr key={rule.id} className="hover:bg-surface-2/40 transition-colors">
                      <td className="py-3 px-3.5 align-middle whitespace-nowrap">
                        <code className="font-mono font-semibold text-red-500 block" data-i18n-skip="true">{rule.ip}</code>
                        <p className="text-[10px] text-text-muted mt-0.5" data-i18n-skip="true">
                          {formatDateTime(rule.createdAt)}
                        </p>
                      </td>

                      <td className="py-3 px-3.5 align-middle">
                        <div className="flex items-center gap-2.5 min-w-[130px]">
                          <CountryFlag countryCode={rule.geo?.countryCode} isLocal={rule.geo?.isLocal} size="sm" />
                          <div className="min-w-0">
                            <p className="font-medium text-text-main truncate max-w-[140px] leading-tight" data-i18n-skip="true">
                              {rule.geo?.country || "Unknown"}
                            </p>
                            <p className="text-[10px] text-text-muted truncate max-w-[140px] leading-tight mt-0.5" data-i18n-skip="true">
                              {rule.geo?.isp || "-"}
                            </p>
                          </div>
                        </div>
                      </td>

                      <td className="py-3 px-3.5 align-middle text-center whitespace-nowrap">
                        <span
                          className={`inline-flex px-2.5 py-0.5 rounded-full text-[10px] font-semibold border ${
                            rule.scope === "all"
                              ? "bg-red-500/15 text-red-500 border-red-500/30"
                              : "bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30"
                          }`}
                        >
                          {rule.scope === "all" ? "API & Dashboard" : "API Only"}
                        </span>
                      </td>

                      <td className="py-3 px-3.5 align-middle">
                        <p className="text-text-main max-w-[200px] truncate" title={rule.reason} data-i18n-skip="true">
                          {rule.reason || "-"}
                        </p>
                      </td>

                      <td className="py-3 px-3.5 align-middle text-center whitespace-nowrap">
                        <span className="font-semibold text-text-main" data-i18n-skip="true">{rule.blockedHits || 0}</span>
                        {rule.lastBlockedAt && (
                          <p className="text-[10px] text-text-muted" data-i18n-skip="true">
                            {formatRelativeTime(rule.lastBlockedAt)}
                          </p>
                        )}
                      </td>

                      <td className="py-3 px-3.5 align-middle whitespace-nowrap">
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

                      <td className="py-3 px-3.5 align-middle text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {!rule.ip.includes("/") && (
                            <button
                              type="button"
                              onClick={() => openDetailModal(rule.ip)}
                              className="inline-flex items-center gap-1 px-2.5 h-7 rounded-lg border border-border/70 bg-surface hover:bg-surface-2 text-text-main text-[11px] font-medium cursor-pointer"
                            >
                              <Eye className="size-3" />
                              <span>Details</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleUnblock({ id: rule.id })}
                            className="inline-flex items-center gap-1 px-2.5 h-7 rounded-lg border border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-[11px] font-medium cursor-pointer"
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
          )
        )}

        {activeTab === "audit" && <AdminAuditPanel embedded />}

        {activeTab === "rules" && configDraft && (
          <div className="flex flex-col gap-4">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="rounded-xl border border-border/70 bg-bg/50 p-4 flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold text-text-main uppercase tracking-wide">Login Brute-Force Auto-Ban</p>
                    <p className="text-[11px] text-text-muted mt-0.5">Automatically block IPs after repeated failed dashboard logins</p>
                  </div>
                  <Toggle
                    size="sm"
                    checked={Boolean(configDraft.autoBanLoginEnabled)}
                    onChange={(v) => setConfigDraft({ ...configDraft, autoBanLoginEnabled: v })}
                  />
                </div>
                {configDraft.autoBanLoginEnabled && (
                  <div className="grid grid-cols-3 gap-2 pt-2 border-t border-border/50">
                    <Input
                      label="Max Fails"
                      type="number"
                      value={configDraft.autoBanLoginThreshold}
                      onChange={(e) => setConfigDraft({ ...configDraft, autoBanLoginThreshold: Number(e.target.value) })}
                    />
                    <Input
                      label="Window (min)"
                      type="number"
                      value={configDraft.autoBanLoginWindowMin}
                      onChange={(e) => setConfigDraft({ ...configDraft, autoBanLoginWindowMin: Number(e.target.value) })}
                    />
                    <Input
                      label="Ban (min, 0=Perm)"
                      type="number"
                      value={configDraft.autoBanLoginDurationMin}
                      onChange={(e) => setConfigDraft({ ...configDraft, autoBanLoginDurationMin: Number(e.target.value) })}
                    />
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-border/70 bg-bg/50 p-4 flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold text-text-main uppercase tracking-wide">Anti-Scanner & Intrusion Trap</p>
                    <p className="text-[11px] text-text-muted mt-0.5">Block vulnerability probes (/.env, /.git, /wp-admin, SQLi/XSS) and auto-ban repeat offenders</p>
                  </div>
                  <Toggle
                    size="sm"
                    checked={Boolean(configDraft.antiScanEnabled)}
                    onChange={(v) => setConfigDraft({ ...configDraft, antiScanEnabled: v })}
                  />
                </div>
                {configDraft.antiScanEnabled && (
                  <div className="grid grid-cols-2 gap-2 pt-2 border-t border-border/50">
                    <Input
                      label="Auto-Ban After Probes"
                      type="number"
                      value={configDraft.antiScanAutoBanThreshold}
                      onChange={(e) => setConfigDraft({ ...configDraft, antiScanAutoBanThreshold: Number(e.target.value) })}
                    />
                    <Input
                      label="Ban Duration (min)"
                      type="number"
                      value={configDraft.antiScanBanDurationMin}
                      onChange={(e) => setConfigDraft({ ...configDraft, antiScanBanDurationMin: Number(e.target.value) })}
                    />
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-border/70 bg-bg/50 p-4 flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold text-text-main uppercase tracking-wide">Invalid API Key Brute-Force</p>
                    <p className="text-[11px] text-text-muted mt-0.5">Auto-ban IPs flooding invalid API keys (401 Unauthorized)</p>
                  </div>
                  <Toggle
                    size="sm"
                    checked={Boolean(configDraft.antiKeyBruteEnabled)}
                    onChange={(v) => setConfigDraft({ ...configDraft, antiKeyBruteEnabled: v })}
                  />
                </div>
                {configDraft.antiKeyBruteEnabled && (
                  <div className="grid grid-cols-3 gap-2 pt-2 border-t border-border/50">
                    <Input
                      label="Max Invalid"
                      type="number"
                      value={configDraft.antiKeyBruteThreshold}
                      onChange={(e) => setConfigDraft({ ...configDraft, antiKeyBruteThreshold: Number(e.target.value) })}
                    />
                    <Input
                      label="Window (min)"
                      type="number"
                      value={configDraft.antiKeyBruteWindowMin}
                      onChange={(e) => setConfigDraft({ ...configDraft, antiKeyBruteWindowMin: Number(e.target.value) })}
                    />
                    <Input
                      label="Ban (min)"
                      type="number"
                      value={configDraft.antiKeyBruteBanDurationMin}
                      onChange={(e) => setConfigDraft({ ...configDraft, antiKeyBruteBanDurationMin: Number(e.target.value) })}
                    />
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-border/70 bg-bg/50 p-4 flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold text-text-main uppercase tracking-wide">Anti-Scraping IP Rate Limit</p>
                    <p className="text-[11px] text-text-muted mt-0.5">Limit maximum API requests per minute from a single IP address</p>
                  </div>
                  <Toggle
                    size="sm"
                    checked={Boolean(configDraft.ipRateLimitEnabled)}
                    onChange={(v) => setConfigDraft({ ...configDraft, ipRateLimitEnabled: v })}
                  />
                </div>
                {configDraft.ipRateLimitEnabled && (
                  <div className="pt-2 border-t border-border/50">
                    <Input
                      label="Max Requests / Minute per IP"
                      type="number"
                      value={configDraft.ipRateLimitRpm}
                      onChange={(e) => setConfigDraft({ ...configDraft, ipRateLimitRpm: Number(e.target.value) })}
                    />
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-border/70 bg-bg/50 p-4 flex flex-col gap-3">
                <p className="text-xs font-semibold text-text-main uppercase tracking-wide">Anti-Leak & Hardening</p>
                <div className="flex items-center justify-between gap-3 py-1">
                  <div>
                    <p className="text-xs font-medium text-text-main">Sanitize Upstream Errors</p>
                    <p className="text-[11px] text-text-muted">Strip upstream URLs, billing links, API keys, and internal node IDs from error responses</p>
                  </div>
                  <Toggle
                    size="sm"
                    checked={Boolean(configDraft.sanitizeUpstreamErrors)}
                    onChange={(v) => setConfigDraft({ ...configDraft, sanitizeUpstreamErrors: v })}
                  />
                </div>
                <div className="flex items-center justify-between gap-3 py-1 border-t border-border/40">
                  <div>
                    <p className="text-xs font-medium text-text-main">HTTP Security Headers</p>
                    <p className="text-[11px] text-text-muted">Apply nosniff, frame protection, and strict referrer headers on responses</p>
                  </div>
                  <Toggle
                    size="sm"
                    checked={Boolean(configDraft.securityHeadersEnabled)}
                    onChange={(v) => setConfigDraft({ ...configDraft, securityHeadersEnabled: v })}
                  />
                </div>
                <div className="flex items-center justify-between gap-3 py-1 border-t border-border/40">
                  <div>
                    <p className="text-xs font-medium text-text-main">Telegram Security Alerts</p>
                    <p className="text-[11px] text-text-muted">Send real-time alerts to Telegram owner on auto-bans, intrusions, and leaks</p>
                  </div>
                  <Toggle
                    size="sm"
                    checked={Boolean(configDraft.telegramAlertsEnabled)}
                    onChange={(v) => setConfigDraft({ ...configDraft, telegramAlertsEnabled: v })}
                  />
                </div>
              </div>

              <div className="rounded-xl border border-border/70 bg-bg/50 p-4 flex flex-col gap-3">
                <p className="text-xs font-semibold text-text-main uppercase tracking-wide">GeoIP & Network Filtering</p>
                <div className="flex items-center justify-between gap-3 py-1">
                  <div>
                    <p className="text-xs font-medium text-text-main">Block Proxy / VPN Traffic</p>
                    <p className="text-[11px] text-text-muted">Reject API requests from IPs flagged as Proxy or VPN</p>
                  </div>
                  <Toggle
                    size="sm"
                    checked={Boolean(configDraft.blockProxyVpn)}
                    onChange={(v) => setConfigDraft({ ...configDraft, blockProxyVpn: v })}
                  />
                </div>
                <div className="pt-2 border-t border-border/40 flex flex-col gap-2">
                  <p className="text-xs font-medium text-text-main">Blocked Countries (ISO 2-Letter Code)</p>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      maxLength={2}
                      value={countryInput}
                      onChange={(e) => setCountryInput(e.target.value.toUpperCase())}
                      onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addBlockedCountry(); } }}
                      placeholder="e.g. RU, CN, KP"
                      className="h-8 w-36 px-2.5 rounded-lg border border-border/70 bg-surface text-xs font-mono uppercase text-text-main outline-none focus:border-primary"
                    />
                    <Button size="xs" variant="secondary" onClick={addBlockedCountry}>
                      Add Country
                    </Button>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 min-h-[26px]">
                    {(configDraft.blockedCountries || []).length === 0 ? (
                      <span className="text-[11px] text-text-muted">No countries blocked</span>
                    ) : (
                      configDraft.blockedCountries.map((cc) => (
                        <span
                          key={cc}
                          className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg border border-red-500/30 bg-red-500/10 text-xs font-mono text-text-main"
                        >
                          <CountryFlag countryCode={cc} size="sm" />
                          <span data-i18n-skip="true">{cc}</span>
                          <button
                            type="button"
                            onClick={() => removeBlockedCountry(cc)}
                            className="text-text-muted hover:text-red-500 cursor-pointer"
                          >
                            <X className="size-3" />
                          </button>
                        </span>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2 border-t border-border/50">
              {configSavedNotice && (
                <span className="text-xs text-emerald-500 font-medium">Protection rules saved</span>
              )}
              <Button size="sm" disabled={savingConfig} onClick={handleSaveConfig}>
                <Save className="size-3.5 mr-1.5" />
                <span>{savingConfig ? "Saving..." : "Save Protection Rules"}</span>
              </Button>
            </div>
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
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setBlockScope("api")}
                className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                  blockScope === "api"
                    ? "border-primary bg-primary/12 text-text-main"
                    : "glass-pill text-text-muted hover:text-text-main"
                }`}
              >
                <p className="text-xs font-semibold">API Only</p>
                <p className="text-[10px] text-text-muted mt-0.5">Blocks /v1 &amp; LLM APIs</p>
              </button>
              <button
                type="button"
                onClick={() => setBlockScope("dashboard")}
                className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                  blockScope === "dashboard"
                    ? "border-sky-500 bg-sky-500/12 text-text-main"
                    : "glass-pill text-text-muted hover:text-text-main"
                }`}
              >
                <p className="text-xs font-semibold">Web Only</p>
                <p className="text-[10px] text-text-muted mt-0.5">Blocks web frontend &amp; UI</p>
              </button>
              <button
                type="button"
                onClick={() => setBlockScope("all")}
                className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                  blockScope === "all"
                    ? "border-rose-500 bg-rose-500/12 text-text-main"
                    : "glass-pill text-text-muted hover:text-text-main"
                }`}
              >
                <p className="text-xs font-semibold">All Traffic</p>
                <p className="text-[10px] text-text-muted mt-0.5">Blocks API &amp; Web UI</p>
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
                <CountryFlag countryCode={detailData.geo?.countryCode} isLocal={detailData.geo?.isLocal} size="lg" />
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
                  {detailData.geo?.country || "Unknown"} {detailData.geo?.countryCode && !detailData.geo?.isLocal ? `(${detailData.geo.countryCode})` : ""}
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

              <div className="rounded-xl glass-subcard p-3">
                <div className="flex items-center gap-1.5 text-[11px] text-text-muted mb-1">
                  <Activity className="size-3.5" />
                  <span>Traffic Summary</span>
                </div>
                <div className="flex items-baseline gap-2">
                  <span className="text-lg font-bold font-mono text-text-main tabular-nums" data-i18n-skip="true">{fmtNum(detailData.stats?.totalRequests)}</span>
                  <span className="text-[11px] text-text-muted">total</span>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-[10px] mt-1 font-mono tabular-nums">
                  <span className="text-sky-500" data-i18n-skip="true">{fmtNum(detailData.stats?.webRequests)} web</span>
                  <span className="text-text-muted">•</span>
                  <span className="text-emerald-500" data-i18n-skip="true">{fmtNum(detailData.stats?.apiRequests)} api</span>
                  <span className="text-text-muted">•</span>
                  <span className="text-rose-500" data-i18n-skip="true">{fmtNum(detailData.stats?.blockedRequests)} blk</span>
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
                  onClick={() => handleClearLogs("requests", detailData.ip)}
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
                      <th className="py-2 px-3">Source</th>
                      <th className="py-2 px-3">Endpoint / Page</th>
                      <th className="py-2 px-3">Model</th>
                      <th className="py-2 px-3">Status</th>
                      <th className="py-2 px-3">API Key / Auth</th>
                      <th className="py-2 px-3">Client / User-Agent</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/40">
                    {(detailData.logs || []).length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-6 text-center text-text-muted">No request history</td>
                      </tr>
                    ) : (
                      detailData.logs.map((entry) => (
                        <tr key={entry.id} className="hover:bg-surface-2/30">
                          <td className="py-2 px-3 whitespace-nowrap text-[11px] text-text-muted align-middle" data-i18n-skip="true">
                            {formatDateTime(entry.createdAt)}
                          </td>
                          <td className="py-2 px-3 whitespace-nowrap align-middle">
                            <span className={`inline-flex px-1.5 py-0.5 rounded-full text-[9px] font-semibold uppercase border ${
                              entry.trafficType === "web"
                                ? "bg-sky-500/12 text-sky-500 border-sky-500/25"
                                : "bg-emerald-500/12 text-emerald-500 border-emerald-500/25"
                            }`}>
                              {entry.trafficType === "web" ? "WEB" : "API"}
                            </span>
                          </td>
                          <td className="py-2 px-3 whitespace-nowrap align-middle">
                            <code className="font-mono text-[11px] text-text-main" data-i18n-skip="true">
                              {entry.method} {entry.path}
                            </code>
                          </td>
                          <td className="py-2 px-3 align-middle">
                            <code className="font-mono text-[11px] text-primary" data-i18n-skip="true">
                              {entry.model || "-"}
                            </code>
                          </td>
                          <td className="py-2 px-3 whitespace-nowrap align-middle">
                            <span
                              className={`inline-flex px-1.5 py-0.5 rounded border text-[10px] font-mono ${statusBadgeClass(entry.status, entry.blocked)}`}
                              data-i18n-skip="true"
                            >
                              {entry.blocked ? "BLOCKED 403" : entry.status}
                            </span>
                          </td>
                          <td className="py-2 px-3 whitespace-nowrap text-[11px] text-text-main align-middle" data-i18n-skip="true">
                            {entry.apiKeyName || (entry.trafficType === "web" ? entry.authState || "guest" : "-")}
                          </td>
                          <td className="py-2 px-3 max-w-[260px] align-middle">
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
