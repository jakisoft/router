"use client";

import { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import PropTypes from "prop-types";
import {
  ChevronUp,
  ChevronDown,
  Network,
  Zap,
  Pencil,
  Trash2,
  RefreshCw,
  Gauge,
  Activity,
  Clock,
} from "lucide-react";
import { getStatusVariant as getConnectionStatusVariant } from "@/shared/utils/connectionStatus";
import { Badge, Toggle, Tooltip, Skeleton } from "@/shared/components";
import ProviderIcon from "@/shared/components/ProviderIcon";
import ModelTestResponseDropdown from "@/shared/components/ModelTestResponseDropdown";
import { getProviderIconSrc, getCustomProviderFaviconSrc, CUSTOM_PROVIDER_FALLBACK_ICON } from "@/shared/utils/providerIcon";
import { translate, onLocaleChange } from "@/i18n/runtime";
import CooldownTimer from "./CooldownTimer";

function formatCompact(n) {
  const v = Number(n || 0);
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M`;
  if (v >= 1_000) return `${(v / 1_000).toFixed(1)}K`;
  return String(v);
}

function formatResetCountdown(iso) {
  if (!iso) return "";
  const ms = new Date(iso).getTime() - Date.now();
  if (!Number.isFinite(ms) || ms <= 0) return "resetting";
  const mins = Math.ceil(ms / 60000);
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  const remMin = mins % 60;
  if (hrs < 24) return remMin > 0 ? `${hrs}h ${remMin}m` : `${hrs}h`;
  const days = Math.floor(hrs / 24);
  const remHr = hrs % 24;
  return remHr > 0 ? `${days}d ${remHr}h` : `${days}d`;
}

function resolveQuotaPct(q) {
  if (!q) return null;
  if (q.unlimited) return 100;
  if (typeof q.remainingPercentage === "number" && Number.isFinite(q.remainingPercentage)) {
    return Math.max(0, Math.min(100, Math.round(q.remainingPercentage)));
  }
  if (typeof q.percentage === "number" && Number.isFinite(q.percentage)) {
    const val = q.percentageIsUsed ? 100 - q.percentage : q.percentage;
    return Math.max(0, Math.min(100, Math.round(val)));
  }
  if (typeof q.total === "number" && q.total > 0) {
    const rem = typeof q.remaining === "number" ? q.remaining : q.total - (q.used || 0);
    return Math.max(0, Math.min(100, Math.round((rem / q.total) * 100)));
  }
  return null;
}

function quotaBarColor(pct) {
  if (pct === null) return "bg-primary";
  if (pct <= 15) return "bg-rose-500";
  if (pct <= 40) return "bg-amber-500";
  return "bg-emerald-500";
}

function quotaTextColor(pct) {
  if (pct === null) return "text-text-main";
  if (pct <= 15) return "text-rose-500";
  if (pct <= 40) return "text-amber-500";
  return "text-emerald-600 dark:text-emerald-400";
}

export default function ConnectionRow({
  connection,
  providerId,
  providerInfo,
  selected = false,
  onToggleSelect,
  proxyPools,
  isOAuth,
  isFirst,
  isLast,
  onMoveUp,
  onMoveDown,
  onToggleActive,
  onUpdateProxy,
  onEdit,
  onDelete,
  oneByOneStatus = null,
  autoPing = null,
  quotaInfo = null,
  quotaLoading = false,
  supportsQuota = false,
  onRefreshQuota = null,
  localUsage = null,
}) {
  const [showProxyDropdown, setShowProxyDropdown] = useState(false);
  const [updatingProxy, setUpdatingProxy] = useState(false);
  const proxyDropdownRef = useRef(null);
  const proxyBtnRef = useRef(null);
  const [proxyDropdownStyle, setProxyDropdownStyle] = useState(null);
  const [, setLocaleTick] = useState(0);

  useEffect(() => onLocaleChange(() => setLocaleTick((v) => v + 1)), []);

  const proxyPoolMap = new Map((proxyPools || []).map((pool) => [pool.id, pool]));
  const boundProxyPoolId = connection.providerSpecificData?.proxyPoolId || null;
  const boundProxyPool = boundProxyPoolId ? proxyPoolMap.get(boundProxyPoolId) : null;
  const hasLegacyProxy =
    connection.providerSpecificData?.connectionProxyEnabled === true &&
    !!connection.providerSpecificData?.connectionProxyUrl;
  const hasAnyProxy = !!boundProxyPoolId || hasLegacyProxy;
  const proxyDisplayText = boundProxyPool
    ? `Pool: ${boundProxyPool.name}`
    : boundProxyPoolId
    ? `Pool: ${boundProxyPoolId} (inactive/missing)`
    : hasLegacyProxy
    ? `Legacy: ${connection.providerSpecificData?.connectionProxyUrl}`
    : "";

  const autoPingTooltip = (() => {
    if (!autoPing) return "";
    const activeModes = [];
    if (autoPing.reactiveOn) activeModes.push("On reset");
    if (autoPing.scheduleOn)
      activeModes.push(`Scheduled (${autoPing.scheduleSummary || "active"})`);
    if (activeModes.length > 0) {
      return `Auto-ping active: ${activeModes.join(" + ")}. Click to configure.`;
    }
    return autoPing.provider === "codex"
      ? "Auto-starts the next 5h Codex window after reset or on schedule. Click to configure."
      : "Auto-starts a new window on quota reset or fixed schedule. Click to configure.";
  })();

  let maskedProxyUrl = "";
  if (boundProxyPool?.proxyUrl || connection.providerSpecificData?.connectionProxyUrl) {
    const rawProxyUrl =
      boundProxyPool?.proxyUrl || connection.providerSpecificData?.connectionProxyUrl;
    try {
      const parsed = new URL(rawProxyUrl);
      maskedProxyUrl = `${parsed.protocol}//${parsed.hostname}${parsed.port ? `:${parsed.port}` : ""}`;
    } catch {
      maskedProxyUrl = rawProxyUrl;
    }
  }

  let proxyBadgeVariant = "default";
  if (boundProxyPool?.isActive === true) {
    proxyBadgeVariant = "success";
  } else if (boundProxyPoolId || hasLegacyProxy) {
    proxyBadgeVariant = "error";
  }

  const toggleProxyDropdown = () => {
    if (showProxyDropdown) {
      setShowProxyDropdown(false);
      return;
    }
    const rect = proxyBtnRef.current?.getBoundingClientRect();
    if (!rect) {
      setShowProxyDropdown(true);
      return;
    }
    const estimatedHeight = ((proxyPools?.length || 0) + 1) * 34 + 8;
    const spaceBelow = window.innerHeight - rect.bottom;
    const flipUp = spaceBelow < estimatedHeight && rect.top > spaceBelow;
    setProxyDropdownStyle({
      position: "fixed",
      right: window.innerWidth - rect.right,
      ...(flipUp
        ? { bottom: window.innerHeight - rect.top + 6, maxHeight: Math.max(rect.top - 8, 120) }
        : { top: rect.bottom + 6, maxHeight: Math.max(spaceBelow - 8, 120) }),
    });
    setShowProxyDropdown(true);
  };

  useEffect(() => {
    if (!showProxyDropdown) return;
    const handleClick = (e) => {
      if (
        proxyDropdownRef.current?.contains(e.target) ||
        proxyBtnRef.current?.contains(e.target)
      )
        return;
      setShowProxyDropdown(false);
    };
    const close = () => setShowProxyDropdown(false);
    document.addEventListener("mousedown", handleClick);
    window.addEventListener("resize", close);
    document.addEventListener("scroll", close, true);
    return () => {
      document.removeEventListener("mousedown", handleClick);
      window.removeEventListener("resize", close);
      document.removeEventListener("scroll", close, true);
    };
  }, [showProxyDropdown]);

  const handleSelectProxy = async (poolId) => {
    setShowProxyDropdown(false);
    setUpdatingProxy(true);
    try {
      await onUpdateProxy(poolId === "__none__" ? null : poolId);
    } finally {
      setUpdatingProxy(false);
    }
  };

  let displayName = connection.name || connection.id;
  let secondaryDisplayName = null;
  let authLabel = "OAuth";

  if (connection.authType === "apikey" || connection.authType === "api_key") {
    authLabel = "API Key";
    if (connection.name) {
      displayName = connection.name;
      if (connection.apiKey) {
        secondaryDisplayName = `${connection.apiKey.slice(0, 6)}•••${connection.apiKey.slice(-4)}`;
      }
    } else if (connection.apiKey) {
      displayName = `${connection.apiKey.slice(0, 6)}•••${connection.apiKey.slice(-4)}`;
    }
  } else if (connection.authType === "cookie") {
    authLabel = "Cookie";
    displayName = connection.name || "Browser Session";
    if (connection.displayName || connection.email) {
      secondaryDisplayName = connection.displayName || connection.email;
    }
  } else {
    displayName = connection.displayName || connection.name || connection.email || connection.id;
    if (connection.displayName && connection.email && connection.displayName !== connection.email) {
      secondaryDisplayName = connection.email;
    } else if (connection.name && connection.email && connection.name !== connection.email) {
      secondaryDisplayName = connection.email;
    }
  }

  const modelLockUntil = Object.entries(connection)
    .filter(([k, v]) => k.startsWith("modelLock_") && v)
    .map(([, v]) => v)
    .sort()
    .reverse()[0];
  const isCooldown = modelLockUntil && new Date(modelLockUntil).getTime() > Date.now();

  const effectiveStatus =
    connection.testStatus === "unavailable" && !isCooldown
      ? "active"
      : connection.testStatus;

  const getStatusVariant = () =>
    getConnectionStatusVariant(connection.isActive, effectiveStatus);

  const getOneByOneVariant = () => {
    if (!oneByOneStatus) return "default";
    if (oneByOneStatus.state === "success") return "success";
    if (oneByOneStatus.state === "failed") return "error";
    if (oneByOneStatus.state === "testing") return "primary";
    return "default";
  };

  const getOneByOneLabel = () => {
    if (!oneByOneStatus) return null;
    if (oneByOneStatus.state === "queued") return translate("queued");
    if (oneByOneStatus.state === "testing") return translate("testing");
    if (oneByOneStatus.state === "success") return translate("success");
    if (oneByOneStatus.state === "failed") return translate("failed");
    return null;
  };

  const connectionResponseResult = (() => {
    if (oneByOneStatus?.state === "failed") {
      return {
        ok: false,
        status: oneByOneStatus.status || null,
        latencyMs: oneByOneStatus.latencyMs ?? null,
        error: oneByOneStatus.error || translate("Test failed"),
        rawResponse: oneByOneStatus.rawResponse || oneByOneStatus.error || translate("Test failed"),
        testedAt: oneByOneStatus.testedAt || 1,
        defaultOpen: true,
        label: "Connection Error",
      };
    }
    if (oneByOneStatus?.state === "success") {
      return {
        ok: true,
        status: oneByOneStatus.status || 200,
        latencyMs: oneByOneStatus.latencyMs ?? null,
        responseText: oneByOneStatus.message || translate("Connection verified"),
        rawResponse: oneByOneStatus.rawResponse || null,
        testedAt: oneByOneStatus.testedAt || 1,
        defaultOpen: false,
        label: "Connection Test",
      };
    }
    if (connection.lastError && connection.isActive !== false) {
      return {
        ok: false,
        error: connection.lastError,
        rawResponse: connection.lastError,
        defaultOpen: false,
        label: "Connection Error",
      };
    }
    return null;
  })();

  const resolvedProviderId = providerId || connection.provider;
  const isCustomProvider = Boolean(
    providerInfo?.baseUrl ||
    String(resolvedProviderId || "").startsWith("openai-compatible-") ||
    String(resolvedProviderId || "").startsWith("anthropic-compatible-")
  );
  const iconSrc = isCustomProvider
    ? getCustomProviderFaviconSrc(providerInfo?.baseUrl)
    : getProviderIconSrc(resolvedProviderId);
  const fallbackIconSrc = isCustomProvider ? CUSTOM_PROVIDER_FALLBACK_ICON : null;
  const fallbackText = providerInfo?.textIcon || (resolvedProviderId || "PR").slice(0, 2).toUpperCase();
  const providerColor = providerInfo?.color || "#E56A4A";

  const quotas = Array.isArray(quotaInfo?.quotas) ? quotaInfo.quotas.slice(0, 3) : [];
  const planName = quotaInfo?.plan || connection.providerSpecificData?.plan || null;

  return (
    <div
      className={`group flex h-full min-w-0 flex-col justify-between gap-3.5 rounded-2xl glass-subcard p-4 sm:p-5 transition-all duration-200 ${
        selected ? "ring-1 ring-primary/50 border-primary/40 bg-primary/[0.04]" : "hover:border-primary/30"
      } ${connection.isActive === false ? "opacity-65" : ""}`}
    >
      <div className="flex flex-col gap-3 min-w-0">
        <div className="flex items-start justify-between gap-2.5 min-w-0">
          <div className="flex items-start gap-2.5 min-w-0 flex-1">
            {onToggleSelect && (
              <div className="pt-2 shrink-0">
                <input
                  type="checkbox"
                  checked={selected}
                  onChange={onToggleSelect}
                  aria-label={`Select ${displayName}`}
                  className="ios-checkbox"
                />
              </div>
            )}

            <div
              className="size-10 rounded-xl flex items-center justify-center shrink-0 border border-border/60 overflow-hidden shadow-2xs"
              style={{ backgroundColor: `${providerColor}18` }}
            >
              <ProviderIcon
                src={iconSrc}
                fallbackSrc={fallbackIconSrc}
                alt={providerInfo?.name || resolvedProviderId || "Provider"}
                size={26}
                className="object-contain max-w-7 max-h-7 rounded-md"
                fallbackText={fallbackText}
                fallbackColor={providerColor}
              />
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                <p className="text-sm font-semibold truncate max-w-full text-text-main" title={displayName}>
                  {displayName}
                </p>
                {planName && (
                  <span className="px-1.5 py-0.5 rounded-full bg-primary/12 text-primary border border-primary/20 text-[10px] font-semibold uppercase tracking-wide shrink-0">
                    {planName}
                  </span>
                )}
              </div>
              {secondaryDisplayName && (
                <code className="inline-block mt-0.5 px-1.5 py-0.5 rounded-md glass-pill text-[10px] text-text-muted font-mono truncate max-w-full">
                  {secondaryDisplayName}
                </code>
              )}
            </div>
          </div>

          <div className="shrink-0 pt-0.5">
            <Toggle
              size="sm"
              checked={connection.isActive ?? true}
              onChange={onToggleActive}
              title={connection.isActive ?? true ? translate("Disable connection") : translate("Enable connection")}
            />
          </div>
        </div>

        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          <Badge variant={getStatusVariant()} size="sm" dot>
            {connection.isActive === false ? "disabled" : effectiveStatus || "Unknown"}
          </Badge>
          <span className="px-2 py-0.5 rounded-full text-[10px] glass-pill text-text-muted font-medium">
            {authLabel}
          </span>
          <span className="px-2 py-0.5 rounded-full text-[10px] glass-pill text-text-muted font-mono">
            #{connection.priority}
          </span>
          {connection.globalPriority && (
            <span className="px-2 py-0.5 rounded-full text-[10px] glass-pill text-text-muted font-mono">
              Auto:{connection.globalPriority}
            </span>
          )}
          {hasAnyProxy && (
            <Badge variant={proxyBadgeVariant} size="sm">
              {boundProxyPool?.name || "Proxy"}
            </Badge>
          )}
          {isCooldown && connection.isActive !== false && <CooldownTimer until={modelLockUntil} />}
          {getOneByOneLabel() && (
            <Badge variant={getOneByOneVariant()} size="sm">
              {getOneByOneLabel()}
            </Badge>
          )}
        </div>

        <div className="rounded-xl glass-pill p-2.5 flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-text-muted">
              <Gauge className="size-3 text-primary" />
              {supportsQuota ? "Provider Quota & Telemetry" : "Connection Telemetry"}
            </span>
            {supportsQuota && onRefreshQuota && (
              <button
                type="button"
                onClick={onRefreshQuota}
                disabled={quotaLoading}
                className="inline-flex items-center gap-1 text-[10px] font-medium text-text-muted hover:text-primary transition-colors cursor-pointer disabled:opacity-50"
                title="Refresh provider quota"
              >
                <RefreshCw className={`size-3 ${quotaLoading ? "animate-spin text-primary" : ""}`} />
                <span>Refresh</span>
              </button>
            )}
          </div>

          {supportsQuota && quotaLoading && quotas.length === 0 ? (
            <div className="space-y-2 py-0.5">
              <Skeleton className="h-2.5 w-full rounded-full" />
              <Skeleton className="h-2.5 w-3/4 rounded-full" />
            </div>
          ) : quotas.length > 0 ? (
            <div className="flex flex-col gap-2">
              {quotas.map((q, idx) => {
                const pct = resolveQuotaPct(q);
                const resetTxt = formatResetCountdown(q.resetAt);
                const valueLabel = q.unlimited
                  ? "Unlimited"
                  : q.isCreditBalance
                  ? `${q.currency || "$"}${Number(q.remaining ?? Math.max(0, (q.total || 0) - (q.used || 0))).toFixed(2)}`
                  : pct !== null
                  ? `${pct}% left`
                  : q.message || "Active";
                return (
                  <div key={`${q.name || idx}`} className="flex flex-col gap-1">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="text-text-muted truncate capitalize" title={q.name}>
                        {q.name || "Quota"}
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0 font-mono">
                        <span className={`font-semibold ${quotaTextColor(pct)}`}>{valueLabel}</span>
                        {resetTxt && (
                          <span className="inline-flex items-center gap-0.5 text-[10px] text-text-muted">
                            <Clock className="size-2.5" />
                            {resetTxt}
                          </span>
                        )}
                      </div>
                    </div>
                    {pct !== null && (
                      <div className="h-1.5 w-full rounded-full bg-black/8 dark:bg-white/10 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${quotaBarColor(pct)}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ) : quotaInfo?.error ? (
            <p className="text-[11px] text-amber-600 dark:text-amber-400 truncate" title={quotaInfo.error}>
              {quotaInfo.error}
            </p>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] text-text-muted pt-0.5 border-t border-border/40">
            <span className="inline-flex items-center gap-1">
              <Activity className="size-3 text-primary/80" />
              <strong className="text-text-main font-mono">{formatCompact(localUsage?.requests || 0)}</strong> req
              <span className="opacity-45">·</span>
              <strong className="text-text-main font-mono">{formatCompact(localUsage?.totalTokens || 0)}</strong> tok
              {localUsage?.cost > 0 && (
                <>
                  <span className="opacity-45">·</span>
                  <strong className="text-amber-500 font-mono">${Number(localUsage.cost).toFixed(2)}</strong>
                </>
              )}
            </span>
            {maskedProxyUrl ? (
              <code className="truncate max-w-[170px] font-mono text-[10px] text-text-muted" title={proxyDisplayText}>
                {maskedProxyUrl}
              </code>
            ) : (
              <span className="text-[10px] font-mono text-text-muted/80">
                {connection.updatedAt ? new Date(connection.updatedAt).toLocaleDateString() : "Ready"}
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-2.5">
        <div className="flex items-center justify-between gap-2.5 pt-3 border-t border-border/50">
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onMoveUp}
              disabled={isFirst}
              className={`size-8 inline-flex items-center justify-center rounded-xl glass-pill transition-colors ${
                isFirst
                  ? "opacity-35 cursor-not-allowed"
                  : "text-text-muted hover:text-primary hover:border-primary/35 cursor-pointer"
              }`}
              aria-label="Move connection up"
              title="Higher priority"
            >
              <ChevronUp className="size-4" />
            </button>
            <button
              type="button"
              onClick={onMoveDown}
              disabled={isLast}
              className={`size-8 inline-flex items-center justify-center rounded-xl glass-pill transition-colors ${
                isLast
                  ? "opacity-35 cursor-not-allowed"
                  : "text-text-muted hover:text-primary hover:border-primary/35 cursor-pointer"
              }`}
              aria-label="Move connection down"
              title="Lower priority"
            >
              <ChevronDown className="size-4" />
            </button>
          </div>

          <div className="flex items-center gap-2 flex-wrap justify-end">
            {(proxyPools || []).length > 0 && (
              <div className="relative">
                <button
                  ref={proxyBtnRef}
                  type="button"
                  onClick={toggleProxyDropdown}
                  className={`h-8 inline-flex items-center gap-1.5 rounded-xl px-2.5 text-xs font-medium transition-all cursor-pointer border ${
                    hasAnyProxy
                      ? "border-primary/35 bg-primary/12 text-primary"
                      : "glass-pill text-text-muted hover:text-text-main hover:border-primary/35"
                  }`}
                  disabled={updatingProxy}
                >
                  <Network className="size-3.5" />
                  <span>Proxy</span>
                </button>
                {showProxyDropdown &&
                  createPortal(
                    <div
                      ref={proxyDropdownRef}
                      style={proxyDropdownStyle}
                      className="z-50 max-w-[78vw] min-w-[170px] overflow-y-auto rounded-2xl glass-popover p-1.5 space-y-0.5"
                    >
                      <button
                        type="button"
                        onClick={() => handleSelectProxy("__none__")}
                        className={`w-full text-left px-3 py-1.5 text-xs rounded-xl transition-colors ${
                          !boundProxyPoolId
                            ? "text-primary font-semibold bg-primary/12"
                            : "text-text-main hover:bg-black/5 dark:hover:bg-white/10"
                        }`}
                      >
                        None
                      </button>
                      {(proxyPools || []).map((pool) => (
                        <button
                          key={pool.id}
                          type="button"
                          onClick={() => handleSelectProxy(pool.id)}
                          className={`w-full text-left px-3 py-1.5 text-xs rounded-xl transition-colors ${
                            boundProxyPoolId === pool.id
                              ? "text-primary font-semibold bg-primary/12"
                              : "text-text-main hover:bg-black/5 dark:hover:bg-white/10"
                          }`}
                        >
                          {pool.name}
                        </button>
                      ))}
                    </div>,
                    document.body
                  )}
              </div>
            )}

            {autoPing && (
              <Tooltip text={autoPingTooltip}>
                <button
                  type="button"
                  onClick={autoPing.onConfigure}
                  className={`h-8 inline-flex items-center gap-1.5 rounded-xl px-2.5 text-xs font-medium transition-all cursor-pointer border ${
                    autoPing.isActive
                      ? "border-primary/35 bg-primary/12 text-primary"
                      : "glass-pill text-text-muted hover:text-text-main hover:border-primary/35"
                  }`}
                >
                  <Zap className="size-3.5" />
                  <span>Ping</span>
                </button>
              </Tooltip>
            )}

            <button
              type="button"
              onClick={onEdit}
              className="h-8 inline-flex items-center gap-1.5 rounded-xl px-2.5 text-xs text-text-muted hover:text-text-main glass-pill hover:border-primary/35 transition-all cursor-pointer"
            >
              <Pencil className="size-3.5" />
              <span>Edit</span>
            </button>

            <button
              type="button"
              onClick={onDelete}
              className="h-8 inline-flex items-center justify-center rounded-xl px-2.5 text-xs text-rose-500 hover:bg-rose-500/15 border border-rose-500/20 bg-rose-500/8 transition-colors cursor-pointer"
              title="Delete connection"
            >
              <Trash2 className="size-3.5" />
            </button>
          </div>
        </div>

        {connectionResponseResult && (
          <ModelTestResponseDropdown
            result={connectionResponseResult}
            defaultOpen={connectionResponseResult.defaultOpen}
            label={connectionResponseResult.label}
          />
        )}
      </div>
    </div>
  );
}

ConnectionRow.propTypes = {
  connection: PropTypes.shape({
    id: PropTypes.string,
    provider: PropTypes.string,
    name: PropTypes.string,
    email: PropTypes.string,
    displayName: PropTypes.string,
    modelLockUntil: PropTypes.string,
    testStatus: PropTypes.string,
    isActive: PropTypes.bool,
    lastError: PropTypes.string,
    priority: PropTypes.number,
    globalPriority: PropTypes.number,
    updatedAt: PropTypes.string,
  }).isRequired,
  providerId: PropTypes.string,
  providerInfo: PropTypes.object,
  selected: PropTypes.bool,
  onToggleSelect: PropTypes.func,
  proxyPools: PropTypes.arrayOf(
    PropTypes.shape({
      id: PropTypes.string,
      name: PropTypes.string,
      proxyUrl: PropTypes.string,
      noProxy: PropTypes.string,
    })
  ),
  isOAuth: PropTypes.bool,
  isFirst: PropTypes.bool,
  isLast: PropTypes.bool,
  onMoveUp: PropTypes.func.isRequired,
  onMoveDown: PropTypes.func.isRequired,
  onToggleActive: PropTypes.func.isRequired,
  onUpdateProxy: PropTypes.func.isRequired,
  onEdit: PropTypes.func.isRequired,
  onDelete: PropTypes.func.isRequired,
  oneByOneStatus: PropTypes.object,
  autoPing: PropTypes.object,
  quotaInfo: PropTypes.object,
  quotaLoading: PropTypes.bool,
  supportsQuota: PropTypes.bool,
  onRefreshQuota: PropTypes.func,
  localUsage: PropTypes.object,
};
