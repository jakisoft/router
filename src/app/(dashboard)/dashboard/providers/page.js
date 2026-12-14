"use client";

import { useState, useEffect, useMemo } from "react";
import PropTypes from "prop-types";
import Link from "next/link";
import {
  Plus,
  Play,
  CheckCircle2,
  AlertCircle,
  PauseCircle,
  Search,
  SlidersHorizontal,
  X,
  Sparkles,
  Server,
  Layers,
  Radio,
} from "lucide-react";
import {
  Card,
  GridCardsSkeleton,
  Badge,
  Button,
  Toggle,
} from "@/shared/components";
import ProviderIcon from "@/shared/components/ProviderIcon";
import { getProviderIconSrc, getCustomProviderFaviconSrc, CUSTOM_PROVIDER_FALLBACK_ICON } from "@/shared/utils/providerIcon";
import { OAUTH_PROVIDERS, APIKEY_PROVIDERS } from "@/shared/constants/config";
import {
  FREE_PROVIDERS,
  FREE_TIER_PROVIDERS,
  WEB_COOKIE_PROVIDERS,
  OPENAI_COMPATIBLE_PREFIX,
  ANTHROPIC_COMPATIBLE_PREFIX,
} from "@/shared/constants/providers";
import { getErrorCode, getRelativeTime } from "@/shared/utils";
import { useNotificationStore } from "@/store/notificationStore";
import { useHeaderSearchStore } from "@/store/headerSearchStore";
import ModelAvailabilityBadge from "./components/ModelAvailabilityBadge";
import AddCompatibleModal from "./components/AddCompatibleModal";
import { STATUS_FILTER_OPTIONS, matchesStatusFilter } from "./utils";

function getStatusDisplay(connected, error, errorCode) {
  const parts = [];
  if (connected > 0) {
    parts.push(
      <span
        key="connected"
        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-medium text-[11px]"
      >
        <CheckCircle2 className="size-3" />
        {connected} Active
      </span>
    );
  }
  if (error > 0) {
    const errText = errorCode
      ? `${error} Error (${errorCode})`
      : `${error} Error`;
    parts.push(
      <span
        key="error"
        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-red-500/10 text-red-600 dark:text-red-400 font-medium text-[11px]"
      >
        <AlertCircle className="size-3" />
        {errText}
      </span>
    );
  }
  if (parts.length === 0) {
    return <span className="text-text-muted text-[11px]">No connections</span>;
  }
  return parts;
}

function getConnectionErrorTag(connection) {
  if (!connection) return null;

  const explicitType = connection.lastErrorType;
  if (explicitType === "runtime_error") return "RUNTIME";
  if (
    explicitType === "upstream_auth_error" ||
    explicitType === "auth_missing" ||
    explicitType === "token_refresh_failed" ||
    explicitType === "token_expired"
  )
    return "AUTH";
  if (explicitType === "upstream_rate_limited") return "429";
  if (explicitType === "upstream_unavailable") return "5XX";
  if (explicitType === "network_error") return "NET";

  const numericCode = Number(connection.errorCode);
  if (Number.isFinite(numericCode) && numericCode >= 400)
    return String(numericCode);

  const fromMessage = getErrorCode(connection.lastError);
  if (fromMessage === "401" || fromMessage === "403") return "AUTH";
  if (fromMessage && fromMessage !== "ERR") return fromMessage;

  const msg = (connection.lastError || "").toLowerCase();
  if (
    msg.includes("runtime") ||
    msg.includes("not runnable") ||
    msg.includes("not installed")
  )
    return "RUNTIME";
  if (
    msg.includes("invalid api key") ||
    msg.includes("token invalid") ||
    msg.includes("revoked") ||
    msg.includes("unauthorized")
  )
    return "AUTH";

  return "ERR";
}

const APIKEY_INITIAL_VISIBLE = 24;

export default function ProvidersPage() {
  const [connections, setConnections] = useState([]);
  const [providerNodes, setProviderNodes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeCategory, setActiveCategory] = useState("all");
  const [showAllApikey, setShowAllApikey] = useState(false);
  const [showAddCompatibleModal, setShowAddCompatibleModal] = useState(false);
  const [showAddAnthropicCompatibleModal, setShowAddAnthropicCompatibleModal] =
    useState(false);
  const [testingMode, setTestingMode] = useState(null);
  const [testResults, setTestResults] = useState(null);
  const [statusFilter, setStatusFilter] = useState("all");
  const notify = useNotificationStore();
  const searchQuery = useHeaderSearchStore((s) => s.query);
  const registerSearch = useHeaderSearchStore((s) => s.register);
  const unregisterSearch = useHeaderSearchStore((s) => s.unregister);

  useEffect(() => {
    registerSearch("Search providers...");
    return () => unregisterSearch();
  }, [registerSearch, unregisterSearch]);

  const matchSearch = (name) => {
    if (!searchQuery.trim()) return true;
    if (!name) return false;
    return name.toLowerCase().includes(searchQuery.trim().toLowerCase());
  };

  const sortByPriority = (entries, authType) =>
    [...entries].sort(([ka, a], [kb, b]) => {
      const pa = a.priority ?? 999;
      const pb = b.priority ?? 999;
      if (pa !== pb) return pa - pb;
      const sa = getProviderStats(ka, authType);
      const sb = getProviderStats(kb, authType);
      const ca = sa.connected > 0 ? 1 : 0;
      const cb = sb.connected > 0 ? 1 : 0;
      if (ca !== cb) return cb - ca;
      return (a.name || "").localeCompare(b.name || "");
    });

  useEffect(() => {
    const fetchData = async () => {
      try {
        const [connectionsRes, nodesRes] = await Promise.all([
          fetch("/api/providers"),
          fetch("/api/provider-nodes"),
        ]);
        const connectionsData = await connectionsRes.json();
        const nodesData = await nodesRes.json();
        if (connectionsRes.ok)
          setConnections(connectionsData.connections || []);
        if (nodesRes.ok) setProviderNodes(nodesData.nodes || []);
      } catch (error) {
        console.log("Error fetching data:", error);
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, []);

  const getProviderStats = (providerId, authType) => {
    const authTypes = Array.isArray(authType) ? authType : [authType];
    const providerConnections = connections.filter(
      (c) => c.provider === providerId && authTypes.includes(c.authType)
    );

    const getEffectiveStatus = (conn) => {
      const isCooldown = Object.entries(conn).some(
        ([k, v]) =>
          k.startsWith("modelLock_") && v && new Date(v).getTime() > Date.now()
      );
      return conn.testStatus === "unavailable" && !isCooldown
        ? "active"
        : conn.testStatus;
    };

    const connected = providerConnections.filter((c) => {
      const status = getEffectiveStatus(c);
      return status === "active" || status === "success";
    }).length;

    const errorConns = providerConnections.filter((c) => {
      const status = getEffectiveStatus(c);
      return (
        status === "error" || status === "expired" || status === "unavailable"
      );
    });

    const error = errorConns.length;
    const total = providerConnections.length;
    const allDisabled =
      total > 0 && providerConnections.every((c) => c.isActive === false);

    const latestError = errorConns.sort(
      (a, b) => new Date(b.lastErrorAt || 0) - new Date(a.lastErrorAt || 0)
    )[0];
    const errorCode = latestError ? getConnectionErrorTag(latestError) : null;
    const errorTime = latestError?.lastErrorAt
      ? getRelativeTime(latestError.lastErrorAt)
      : null;

    return { connected, error, total, errorCode, errorTime, allDisabled };
  };

  const matchStatus = (stats, isNoAuth) =>
    matchesStatusFilter(statusFilter, stats, isNoAuth);

  const handleToggleProvider = async (providerId, authType, newActive) => {
    const authTypes = Array.isArray(authType) ? authType : [authType];
    const matches = (c) =>
      c.provider === providerId && authTypes.includes(c.authType);
    const providerConns = connections.filter(matches);
    setConnections((prev) =>
      prev.map((c) => (matches(c) ? { ...c, isActive: newActive } : c))
    );
    await Promise.allSettled(
      providerConns.map((c) =>
        fetch(`/api/providers/${c.id}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ isActive: newActive }),
        })
      )
    );
  };

  const handleBatchTest = async (mode, providerId = null) => {
    if (testingMode) return;
    setTestingMode(mode === "provider" ? providerId : mode);
    setTestResults(null);
    try {
      const res = await fetch("/api/providers/test-batch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode, providerId }),
      });
      const data = await res.json();
      setTestResults(data);
      if (data.summary) {
        const { passed, failed, total } = data.summary;
        if (failed === 0) notify.success(`All ${total} tests passed`);
        else notify.warning(`${passed}/${total} passed, ${failed} failed`);
      }
    } catch (error) {
      setTestResults({ error: "Test request failed" });
      notify.error("Provider test failed");
    } finally {
      setTestingMode(null);
    }
  };

  const compatibleProviders = providerNodes
    .filter((node) => node.type === "openai-compatible")
    .map((node) => ({
      id: node.id,
      name: node.name || "OpenAI Compatible",
      color: "#10A37F",
      textIcon: "OC",
      apiType: node.apiType,
      baseUrl: node.baseUrl || "",
    }))
    .filter(
      (p) => matchSearch(p.name) && matchStatus(getProviderStats(p.id, "apikey"))
    );

  const anthropicCompatibleProviders = providerNodes
    .filter((node) => node.type === "anthropic-compatible")
    .map((node) => ({
      id: node.id,
      name: node.name || "Anthropic Compatible",
      color: "#D97757",
      textIcon: "AC",
      baseUrl: node.baseUrl || "",
    }))
    .filter(
      (p) => matchSearch(p.name) && matchStatus(getProviderStats(p.id, "apikey"))
    );

  const dualAuthTypes = (info, key) => {
    if (key === "kiro") return ["oauth", "apikey", "api_key"];
    const modes = info?.authModes;
    if (!Array.isArray(modes)) {
      return key in FREE_TIER_PROVIDERS || key in APIKEY_PROVIDERS
        ? ["oauth", "apikey", "api_key"]
        : "oauth";
    }
    if (!modes.includes("apikey")) return "oauth";
    return ["oauth", "apikey", "api_key"];
  };

  const oauthEntries = sortByPriority(
    Object.entries(OAUTH_PROVIDERS).filter(
      ([key, info]) =>
        !info.hidden &&
        matchSearch(info.name) &&
        matchStatus(getProviderStats(key, dualAuthTypes(info, key)), info.noAuth)
    ),
    "oauth"
  );

  const freeEntries = Object.entries(FREE_PROVIDERS)
    .filter(
      ([key, info]) =>
        !info.hidden &&
        matchSearch(info.name) &&
        matchStatus(getProviderStats(key, dualAuthTypes(info, key)), info.noAuth)
    )
    .sort(([, a], [, b]) => (b.noAuth ? 1 : 0) - (a.noAuth ? 1 : 0));

  const freeTierEntries = Object.entries(FREE_TIER_PROVIDERS)
    .filter(
      ([key, info]) =>
        !info.hidden &&
        matchSearch(info.name) &&
        (info.serviceKinds ?? ["llm"]).includes("llm") &&
        matchStatus(getProviderStats(key, dualAuthTypes(info, key)), info.noAuth)
    )
    .sort(([ka, a], [kb, b]) => {
      const pa = a.priority ?? 999;
      const pb = b.priority ?? 999;
      if (pa !== pb) return pa - pb;
      const noAuthDiff = (b.noAuth ? 1 : 0) - (a.noAuth ? 1 : 0);
      if (noAuthDiff !== 0) return noAuthDiff;
      const ca = getProviderStats(ka, dualAuthTypes(a, ka)).connected > 0 ? 0 : 1;
      const cb = getProviderStats(kb, dualAuthTypes(b, kb)).connected > 0 ? 0 : 1;
      if (ca !== cb) return ca - cb;
      return (a.name || "").localeCompare(b.name || "");
    });

  const apikeyEntries = Object.entries(APIKEY_PROVIDERS)
    .filter(
      ([key, info]) =>
        !info.hidden &&
        (info.serviceKinds ?? ["llm"]).includes("llm") &&
        matchSearch(info.name) &&
        matchStatus(getProviderStats(key, "apikey"), info.noAuth)
    )
    .sort(([ka, a], [kb, b]) => {
      const ca = getProviderStats(ka, "apikey").total > 0 ? 0 : 1;
      const cb = getProviderStats(kb, "apikey").total > 0 ? 0 : 1;
      if (ca !== cb) return ca - cb;
      return (a.name || "").localeCompare(b.name || "");
    });

  const isApikeySearching = !!searchQuery.trim() || statusFilter !== "all";
  const visibleApikeyEntries =
    isApikeySearching || showAllApikey
      ? apikeyEntries
      : apikeyEntries.slice(0, APIKEY_INITIAL_VISIBLE);
  const hiddenApikeyCount = apikeyEntries.length - APIKEY_INITIAL_VISIBLE;

  const webCookieEntries = Object.entries(WEB_COOKIE_PROVIDERS)
    .filter(
      ([key, info]) =>
        !info.hidden &&
        (info.serviceKinds ?? ["llm"]).includes("llm") &&
        matchSearch(info.name) &&
        matchStatus(getProviderStats(key, "cookie"), info.noAuth)
    )
    .sort(([ka, a], [kb, b]) => {
      const ca = getProviderStats(ka, "cookie").total > 0 ? 0 : 1;
      const cb = getProviderStats(kb, "cookie").total > 0 ? 0 : 1;
      if (ca !== cb) return ca - cb;
      return (a.name || "").localeCompare(b.name || "");
    });

  const customCount = compatibleProviders.length + anthropicCompatibleProviders.length;
  const oauthCount = oauthEntries.length;
  const freeCount = freeEntries.length + freeTierEntries.length;
  const apikeyCount = apikeyEntries.length + webCookieEntries.length;
  const totalCount = customCount + oauthCount + freeCount + apikeyCount;

  const categories = [
    { id: "all", label: "All Providers", count: totalCount },
    { id: "oauth", label: "OAuth", count: oauthCount },
    { id: "apikey", label: "API Keys", count: apikeyCount },
    { id: "free", label: "Free Tier", count: freeCount },
    { id: "custom", label: "Custom Endpoints", count: customCount },
  ];

  if (loading) {
    return (
      <div className="flex flex-col gap-5">
        <GridCardsSkeleton count={8} cols="grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4" />
      </div>
    );
  }

  const hasAnyResult = totalCount > 0;

  return (
    <div className="flex min-w-0 flex-col gap-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-border/50 pb-3">
        <div className="flex items-center gap-1.5 overflow-x-auto custom-scrollbar pb-1 sm:pb-0 -mx-1 px-1">
          {categories.map((cat) => (
            <button
              key={cat.id}
              onClick={() => setActiveCategory(cat.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-medium whitespace-nowrap transition-all cursor-pointer ${
                activeCategory === cat.id
                  ? "bg-gradient-to-b from-brand-400 to-brand-600 text-white shadow-[0_4px_14px_-4px_rgba(229,106,74,0.55)] font-semibold"
                  : "glass-pill text-text-muted hover:text-text-main hover:border-primary/35"
              }`}
            >
              {cat.label}
              <span className={`ml-1.5 text-[10px] px-1.5 py-0.2 rounded-full ${activeCategory === cat.id ? "bg-white/20 text-white" : "bg-black/5 dark:bg-white/10 text-text-muted"}`}>
                {cat.count}
              </span>
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 shrink-0 self-end sm:self-auto">
          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-border/80 bg-surface text-xs text-text-main shadow-2xs">
            <SlidersHorizontal className="size-3.5 text-text-muted shrink-0" />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="bg-transparent text-xs text-text-main outline-none cursor-pointer pr-1"
              aria-label="Filter providers by connection status"
            >
              {STATUS_FILTER_OPTIONS.map((option) => (
                <option key={option.value} value={option.value} className="bg-surface text-text-main">
                  {option.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {!hasAnyResult && (
        <div className="text-center py-12 border border-dashed border-border/80 rounded-2xl bg-surface/30">
          <Search className="size-8 text-text-muted mx-auto mb-2 opacity-50" />
          <p className="text-text-main font-medium text-sm">
            No providers found
          </p>
          <p className="text-text-muted text-xs mt-1">
            Try adjusting your search query or status filter.
          </p>
        </div>
      )}

      {(activeCategory === "all" || activeCategory === "custom") && (
        <div className="flex flex-col gap-3.5">
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-sm sm:text-base font-semibold text-text-main flex flex-wrap items-center gap-2">
                Custom Endpoints
                <span className="text-xs font-normal text-text-muted">
                  (OpenAI / Anthropic Compatible)
                </span>
              </h2>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <button
                onClick={() => setShowAddCompatibleModal(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border/80 bg-surface hover:bg-surface-2 text-text-main text-xs font-medium transition-colors cursor-pointer shadow-2xs"
              >
                <Plus className="size-3.5 text-primary" />
                <span>Add OpenAI Endpoint</span>
              </button>
              <button
                onClick={() => setShowAddAnthropicCompatibleModal(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border/80 bg-surface hover:bg-surface-2 text-text-main text-xs font-medium transition-colors cursor-pointer shadow-2xs"
              >
                <Plus className="size-3.5 text-primary" />
                <span>Add Anthropic Endpoint</span>
              </button>
            </div>
          </div>

          {compatibleProviders.length === 0 && anthropicCompatibleProviders.length === 0 ? (
            <div className="flex items-center justify-center gap-2 py-6 border border-dashed border-border/70 rounded-xl text-text-muted text-xs bg-surface/20">
              <Layers className="size-4 opacity-60" />
              <span>No custom providers configured yet. Use the buttons above to link local or self-hosted LLM endpoints.</span>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {[...compatibleProviders, ...anthropicCompatibleProviders].map((info) => (
                <ApiKeyProviderCard
                  key={info.id}
                  providerId={info.id}
                  provider={info}
                  stats={getProviderStats(info.id, "apikey")}
                  authType="compatible"
                  onToggle={(active) =>
                    handleToggleProvider(info.id, "apikey", active)
                  }
                />
              ))}
            </div>
          )}
        </div>
      )}

      {(activeCategory === "all" || activeCategory === "oauth") && oauthEntries.length > 0 && (
        <div className="flex flex-col gap-3.5">
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <h2 className="text-sm sm:text-base font-semibold text-text-main flex items-center gap-2">
              OAuth Providers
            </h2>
            <div className="flex items-center gap-2 flex-wrap">
              <ModelAvailabilityBadge />
              <button
                onClick={() => handleBatchTest("oauth")}
                disabled={!!testingMode}
                className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors shadow-2xs cursor-pointer ${
                  testingMode === "oauth"
                    ? "bg-primary/20 border-primary/40 text-primary animate-pulse"
                    : "bg-surface border-border text-text-muted hover:text-text-main hover:border-primary/40"
                }`}
                title="Test all OAuth connections"
                aria-label="Test all OAuth connections"
              >
                <Play className={`size-3 ${testingMode === "oauth" ? "animate-spin" : ""}`} />
                <span>{testingMode === "oauth" ? "Testing..." : "Test All"}</span>
              </button>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {oauthEntries.map(([key, info]) => {
              const authTypes = dualAuthTypes(info, key);
              return (
                <ProviderCard
                  key={key}
                  providerId={key}
                  provider={info}
                  stats={getProviderStats(key, authTypes)}
                  authType="oauth"
                  onToggle={(active) => handleToggleProvider(key, authTypes, active)}
                />
              );
            })}
          </div>
        </div>
      )}

      {(activeCategory === "all" || activeCategory === "free") && (freeEntries.length > 0 || freeTierEntries.length > 0) && (
        <div className="flex flex-col gap-3.5">
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <h2 className="text-sm sm:text-base font-semibold text-text-main flex items-center gap-2">
              Free Tier Providers
            </h2>
            <button
              onClick={() => handleBatchTest("free")}
              disabled={!!testingMode}
              className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors shadow-2xs cursor-pointer self-start sm:self-auto ${
                testingMode === "free"
                  ? "bg-primary/20 border-primary/40 text-primary animate-pulse"
                  : "bg-surface border-border text-text-muted hover:text-text-main hover:border-primary/40"
              }`}
              title="Test all Free connections"
              aria-label="Test all Free provider connections"
            >
              <Play className={`size-3 ${testingMode === "free" ? "animate-spin" : ""}`} />
              <span>{testingMode === "free" ? "Testing..." : "Test All"}</span>
            </button>
          </div>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {freeEntries.map(([key, info]) => {
              const freeAuthTypes = dualAuthTypes(info, key);
              return (
                <ProviderCard
                  key={key}
                  providerId={key}
                  provider={info}
                  stats={getProviderStats(key, freeAuthTypes)}
                  authType="free"
                  onToggle={(active) =>
                    handleToggleProvider(key, freeAuthTypes, active)
                  }
                />
              );
            })}
            {freeTierEntries.map(([key, info]) => {
              const freeAuthTypes = dualAuthTypes(info, key);
              return (
                <ApiKeyProviderCard
                  key={key}
                  providerId={key}
                  provider={info}
                  stats={getProviderStats(key, freeAuthTypes)}
                  authType={Array.isArray(freeAuthTypes) ? (freeAuthTypes[0] ?? "apikey") : freeAuthTypes}
                  onToggle={(active) => handleToggleProvider(key, freeAuthTypes, active)}
                />
              );
            })}
          </div>
        </div>
      )}

      {(activeCategory === "all" || activeCategory === "apikey") && apikeyEntries.length > 0 && (
        <div className="flex flex-col gap-3.5">
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <h2 className="text-sm sm:text-base font-semibold text-text-main flex items-center gap-2">
              API Key Providers
            </h2>
            <button
              onClick={() => handleBatchTest("apikey")}
              disabled={!!testingMode}
              className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors shadow-2xs cursor-pointer self-start sm:self-auto ${
                testingMode === "apikey"
                  ? "bg-primary/20 border-primary/40 text-primary animate-pulse"
                  : "bg-surface border-border text-text-muted hover:text-text-main hover:border-primary/40"
              }`}
              title="Test all API Key connections"
              aria-label="Test all API Key connections"
            >
              <Play className={`size-3 ${testingMode === "apikey" ? "animate-spin" : ""}`} />
              <span>{testingMode === "apikey" ? "Testing..." : "Test All"}</span>
            </button>
          </div>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {visibleApikeyEntries.map(([key, info]) => (
              <ApiKeyProviderCard
                key={key}
                providerId={key}
                provider={info}
                stats={getProviderStats(key, "apikey")}
                authType="apikey"
                onToggle={(active) => handleToggleProvider(key, "apikey", active)}
              />
            ))}
            {webCookieEntries.map(([key, info]) => (
              <ApiKeyProviderCard
                key={key}
                providerId={key}
                provider={info}
                stats={getProviderStats(key, "cookie")}
                authType="cookie"
                onToggle={(active) => handleToggleProvider(key, "cookie", active)}
              />
            ))}
          </div>
          {!isApikeySearching && !showAllApikey && hiddenApikeyCount > 0 && (
            <button
              onClick={() => setShowAllApikey(true)}
              className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-primary/40 px-3 py-2.5 text-xs font-medium text-primary transition-colors hover:border-primary hover:bg-primary/5 cursor-pointer"
            >
              Show all {apikeyEntries.length} providers
            </button>
          )}
        </div>
      )}

      <AddCompatibleModal
        variant="openai"
        isOpen={showAddCompatibleModal}
        onClose={() => setShowAddCompatibleModal(false)}
        onCreated={(node) => {
          setProviderNodes((prev) => [...prev, node]);
          setShowAddCompatibleModal(false);
        }}
      />
      <AddCompatibleModal
        variant="anthropic"
        isOpen={showAddAnthropicCompatibleModal}
        onClose={() => setShowAddAnthropicCompatibleModal(false)}
        onCreated={(node) => {
          setProviderNodes((prev) => [...prev, node]);
          setShowAddAnthropicCompatibleModal(false);
        }}
      />

      {testResults && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center px-3 pt-[6vh] sm:pt-[10vh]"
          onClick={() => setTestResults(null)}
        >
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" />
          <div
            className="relative bg-surface border border-border rounded-2xl w-full max-w-[600px] max-h-[86vh] sm:max-h-[80vh] overflow-y-auto shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sticky top-0 z-10 flex items-center justify-between px-5 py-3 border-b border-border bg-surface/95 backdrop-blur-sm rounded-t-2xl">
              <h3 className="font-semibold text-sm">Batch Test Results</h3>
              <button
                onClick={() => setTestResults(null)}
                className="p-1 rounded-lg hover:bg-surface-2 text-text-muted hover:text-text-main transition-colors"
                aria-label="Close test results"
              >
                <X className="size-4" />
              </button>
            </div>
            <div className="p-4 sm:p-5">
              <ProviderTestResultsView results={testResults} />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function ProviderCard({ providerId, provider, stats, authType, onToggle }) {
  const { connected, error, errorCode, errorTime, allDisabled } = stats;
  const isNoAuth = !!provider.noAuth;
  const isHealthy = connected > 0 && error === 0;

  return (
    <Link href={`/dashboard/providers/${providerId}`} className="group min-w-0 block">
      <div
        className={`h-full rounded-2xl glass-card p-4 transition-all duration-200 cursor-pointer hover:-translate-y-[1px] ${
          isHealthy
            ? "border-emerald-500/35 hover:border-emerald-500/60"
            : error > 0
            ? "border-rose-500/35 hover:border-rose-500/60"
            : "hover:border-primary/45"
        } ${allDisabled ? "opacity-50" : ""}`}
      >
        <div className="flex items-center justify-between gap-3 min-w-0">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <div
              className="size-10 shrink-0 rounded-xl flex items-center justify-center p-1.5 border border-black/5 dark:border-white/10"
              style={{
                backgroundColor: `${provider.color?.length > 7 ? provider.color : provider.color + "18"}`,
              }}
            >
              <ProviderIcon
                src={`/providers/${provider.id}.png`}
                alt={provider.name}
                size={26}
                className="object-contain rounded-lg max-w-[26px] max-h-[26px]"
                fallbackText={
                  provider.textIcon || provider.id.slice(0, 2).toUpperCase()
                }
                fallbackColor={provider.color}
              />
            </div>
            <div className="min-w-0 flex-1">
              <h3 className="truncate font-semibold text-xs sm:text-sm text-text-main group-hover:text-primary transition-colors">
                {provider.name}
              </h3>
              <div className="flex min-w-0 items-center gap-1.5 text-xs flex-wrap mt-0.5">
                {allDisabled ? (
                  <span className="inline-flex items-center gap-1 text-[11px] text-text-muted">
                    <PauseCircle className="size-3" />
                    Disabled
                  </span>
                ) : isNoAuth ? (
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-medium text-[11px]">
                    <CheckCircle2 className="size-3" />
                    Ready
                  </span>
                ) : (
                  <>
                    {getStatusDisplay(connected, error, errorCode)}
                    {errorTime && (
                      <span className="text-text-muted text-[10px]">{errorTime}</span>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>
          <div className="flex shrink-0 items-center">
            {stats.total > 0 && (
              <div
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onToggle(!allDisabled ? false : true);
                }}
              >
                <Toggle
                  size="sm"
                  checked={!allDisabled}
                  onChange={() => {}}
                  title={allDisabled ? "Enable provider" : "Disable provider"}
                />
              </div>
            )}
          </div>
        </div>
      </div>
    </Link>
  );
}

ProviderCard.propTypes = {
  providerId: PropTypes.string.isRequired,
  provider: PropTypes.shape({
    id: PropTypes.string.isRequired,
    name: PropTypes.string.isRequired,
    color: PropTypes.string,
    textIcon: PropTypes.string,
  }).isRequired,
  stats: PropTypes.shape({
    connected: PropTypes.number,
    error: PropTypes.number,
    errorCode: PropTypes.string,
    errorTime: PropTypes.string,
  }).isRequired,
  authType: PropTypes.string,
  onToggle: PropTypes.func,
};

function ApiKeyProviderCard({
  providerId,
  provider,
  stats,
  authType,
  onToggle,
}) {
  const { connected, error, errorCode, errorTime, allDisabled } = stats;
  const isCompatible = providerId.startsWith(OPENAI_COMPATIBLE_PREFIX);
  const isAnthropicCompatible = providerId.startsWith(
    ANTHROPIC_COMPATIBLE_PREFIX
  );
  const isHealthy = connected > 0 && error === 0;

  const isCustomNode = isCompatible || isAnthropicCompatible;

  const getIconPath = () => {
    if (isCustomNode) {
      return getCustomProviderFaviconSrc(provider.baseUrl);
    }
    return getProviderIconSrc(provider.id);
  };

  return (
    <Link href={`/dashboard/providers/${providerId}`} className="group min-w-0 block">
      <div
        className={`h-full rounded-2xl glass-card p-4 transition-all duration-200 cursor-pointer hover:-translate-y-[1px] ${
          isHealthy
            ? "border-emerald-500/35 hover:border-emerald-500/60"
            : error > 0
            ? "border-rose-500/35 hover:border-rose-500/60"
            : "hover:border-primary/45"
        } ${allDisabled ? "opacity-50" : ""}`}
      >
        <div className="flex items-center justify-between gap-3 min-w-0">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <div
              className="size-10 shrink-0 rounded-xl flex items-center justify-center p-1.5 border border-black/5 dark:border-white/10 overflow-hidden"
              style={{
                backgroundColor: `${provider.color?.length > 7 ? provider.color : provider.color + "18"}`,
              }}
            >
              <ProviderIcon
                src={getIconPath()}
                fallbackSrc={isCustomNode ? CUSTOM_PROVIDER_FALLBACK_ICON : null}
                alt={provider.name}
                size={26}
                className="object-contain rounded-lg max-w-[26px] max-h-[26px]"
                fallbackText={
                  provider.textIcon || provider.id.slice(0, 2).toUpperCase()
                }
                fallbackColor={provider.color}
              />
            </div>
            <div className="min-w-0 flex-1">
              <h3 className="truncate font-semibold text-xs sm:text-sm text-text-main group-hover:text-primary transition-colors">
                {provider.name}
              </h3>
              <div className="flex min-w-0 items-center gap-1.5 text-xs flex-wrap mt-0.5">
                {allDisabled ? (
                  <span className="inline-flex items-center gap-1 text-[11px] text-text-muted">
                    <PauseCircle className="size-3" />
                    Disabled
                  </span>
                ) : (
                  <>
                    {getStatusDisplay(connected, error, errorCode)}
                    {isCompatible && (
                      <span className="px-1.5 py-0.2 rounded text-[10px] bg-primary/10 text-primary font-medium">
                        {provider.apiType === "responses" ? "Responses" : "Chat"}
                      </span>
                    )}
                    {isAnthropicCompatible && (
                      <span className="px-1.5 py-0.2 rounded text-[10px] bg-primary/10 text-primary font-medium">
                        Messages
                      </span>
                    )}
                    {errorTime && (
                      <span className="text-text-muted text-[10px]">{errorTime}</span>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>
          <div className="flex shrink-0 items-center">
            {stats.total > 0 && (
              <div
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onToggle(!allDisabled ? false : true);
                }}
              >
                <Toggle
                  size="sm"
                  checked={!allDisabled}
                  onChange={() => {}}
                  title={allDisabled ? "Enable provider" : "Disable provider"}
                />
              </div>
            )}
          </div>
        </div>
      </div>
    </Link>
  );
}

ApiKeyProviderCard.propTypes = {
  providerId: PropTypes.string.isRequired,
  provider: PropTypes.shape({
    id: PropTypes.string.isRequired,
    name: PropTypes.string.isRequired,
    color: PropTypes.string,
    textIcon: PropTypes.string,
    apiType: PropTypes.string,
  }).isRequired,
  stats: PropTypes.shape({
    connected: PropTypes.number,
    error: PropTypes.number,
    errorCode: PropTypes.string,
    errorTime: PropTypes.string,
  }).isRequired,
  authType: PropTypes.string,
  onToggle: PropTypes.func,
};

function ProviderTestResultsView({ results }) {
  if (!results) return null;
  if (results.error) {
    return (
      <div className="flex items-center gap-2 p-3 text-red-500 bg-red-500/10 rounded-xl text-xs">
        <AlertCircle className="size-4 shrink-0" />
        <span>{results.error}</span>
      </div>
    );
  }
  const details = results.details || [];
  return (
    <div className="flex flex-col gap-3">
      {results.summary && (
        <div className="flex items-center justify-between p-3 rounded-xl bg-surface-2 text-xs">
          <span className="text-text-muted">Total: {results.summary.total}</span>
          <div className="flex items-center gap-3">
            <span className="text-emerald-500 font-medium">Passed: {results.summary.passed}</span>
            <span className="text-red-500 font-medium">Failed: {results.summary.failed}</span>
          </div>
        </div>
      )}
      <div className="flex flex-col gap-2 max-h-[50vh] overflow-y-auto custom-scrollbar pr-1">
        {details.map((item, idx) => (
          <div
            key={idx}
            className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 sm:gap-3 p-2.5 rounded-xl border border-border/70 text-xs"
          >
            <div className="flex items-center gap-2 min-w-0">
              <span className={`size-2 shrink-0 rounded-full ${item.status === "success" || item.status === "active" ? "bg-emerald-500" : "bg-red-500"}`} />
              <span className="font-medium truncate">{item.name || item.id || `Connection #${idx + 1}`}</span>
            </div>
            <span className="text-text-muted text-[11px] truncate max-w-full sm:max-w-[240px]">
              {item.error || item.message || (item.status === "success" ? "OK" : item.status)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
