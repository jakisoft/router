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
  Key,
  Shield,
  Clock,
  AlertTriangle,
} from "lucide-react";
import { getStatusVariant as getConnectionStatusVariant } from "@/shared/utils/connectionStatus";
import { Badge, Toggle, Tooltip } from "@/shared/components";
import ModelTestResponseDropdown from "@/shared/components/ModelTestResponseDropdown";
import { translate, onLocaleChange } from "@/i18n/runtime";
import CooldownTimer from "./CooldownTimer";

export default function ConnectionRow({
  connection,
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

  const noProxyText =
    boundProxyPool?.noProxy || connection.providerSpecificData?.connectionNoProxy || "";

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
        ? { bottom: window.innerHeight - rect.top + 4, maxHeight: Math.max(rect.top - 8, 120) }
        : { top: rect.bottom + 4, maxHeight: Math.max(spaceBelow - 8, 120) }),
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
        secondaryDisplayName = `${connection.apiKey.slice(0, 6)}...${connection.apiKey.slice(-4)}`;
      }
    } else if (connection.apiKey) {
      displayName = `${connection.apiKey.slice(0, 6)}...${connection.apiKey.slice(-4)}`;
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

  return (
    <div
      className={`group flex min-w-0 flex-col gap-2 rounded-xl px-3 py-2.5 transition-all ${
        connection.isActive === false ? "opacity-60" : ""
      }`}
    >
      <div className="flex min-w-0 flex-col gap-3 md:flex-row md:items-center md:justify-between">
      <div className="flex min-w-0 flex-1 items-start gap-2.5 sm:items-center">
        <div className="flex shrink-0 flex-col -space-y-1">
          <button
            onClick={onMoveUp}
            disabled={isFirst}
            className={`p-0.5 rounded transition-colors ${
              isFirst
                ? "text-text-muted/30 cursor-not-allowed"
                : "hover:bg-surface-2 text-text-muted hover:text-primary cursor-pointer"
            }`}
            aria-label="Move connection up"
          >
            <ChevronUp className="size-3.5" />
          </button>
          <button
            onClick={onMoveDown}
            disabled={isLast}
            className={`p-0.5 rounded transition-colors ${
              isLast
                ? "text-text-muted/30 cursor-not-allowed"
                : "hover:bg-surface-2 text-text-muted hover:text-primary cursor-pointer"
            }`}
            aria-label="Move connection down"
          >
            <ChevronDown className="size-3.5" />
          </button>
        </div>

        <div className="size-8 rounded-lg bg-surface-2 flex items-center justify-center shrink-0 border border-border/50 text-text-muted">
          {authLabel === "API Key" ? <Key className="size-4" /> : <Shield className="size-4" />}
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 min-w-0 flex-wrap">
            <p className="text-xs sm:text-sm font-semibold truncate max-w-full text-text-main">{displayName}</p>
            {secondaryDisplayName && (
              <code className="px-1.5 py-0.5 rounded bg-surface-2 border border-border/40 text-[11px] text-text-muted font-mono truncate max-w-full">
                {secondaryDisplayName}
              </code>
            )}
          </div>

          <div className="mt-1.5 flex min-w-0 flex-wrap items-center gap-1.5">
            <Badge variant={getStatusVariant()} size="sm" dot>
              {connection.isActive === false ? "disabled" : effectiveStatus || "Unknown"}
            </Badge>
            <span className="px-1.5 py-0.5 rounded text-[10px] bg-surface-2 text-text-muted font-medium border border-border/60">
              {authLabel}
            </span>
            {hasAnyProxy && (
              <Badge variant={proxyBadgeVariant} size="sm">
                Proxy
              </Badge>
            )}
            {isCooldown && connection.isActive !== false && <CooldownTimer until={modelLockUntil} />}
            <span className="text-[10px] text-text-muted font-mono">#{connection.priority}</span>
            {connection.globalPriority && (
              <span className="text-[10px] text-text-muted font-mono">Auto:{connection.globalPriority}</span>
            )}
            {getOneByOneLabel() && (
              <Badge variant={getOneByOneVariant()} size="sm">
                {getOneByOneLabel()}
              </Badge>
            )}
          </div>

          {hasAnyProxy && (
            <div className="mt-1.5 flex items-center gap-1.5 flex-wrap min-w-0">
              <span className="max-w-full truncate text-[10px] text-text-muted" title={proxyDisplayText}>
                {proxyDisplayText}
              </span>
              {maskedProxyUrl && (
                <code className="max-w-full truncate rounded bg-surface-2 px-1.5 py-0.5 font-mono text-[9px] text-text-muted border border-border/50">
                  {maskedProxyUrl}
                </code>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="flex items-center justify-between md:justify-end gap-2 shrink-0 pt-2 md:pt-0 border-t border-border/40 md:border-t-0">
        <div className="flex items-center gap-1.5 flex-wrap">
          {(proxyPools || []).length > 0 && (
            <div className="relative">
              <button
                ref={proxyBtnRef}
                onClick={toggleProxyDropdown}
                className={`h-7 inline-flex items-center gap-1 rounded-lg px-2 text-xs font-medium transition-colors cursor-pointer border ${
                  hasAnyProxy
                    ? "border-primary/40 bg-primary/10 text-primary"
                    : "border-border/60 hover:bg-surface-2 text-text-muted hover:text-text-main"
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
                    className="z-50 max-w-[78vw] min-w-[160px] overflow-y-auto rounded-xl border border-border bg-surface p-1 shadow-xl"
                  >
                    <button
                      onClick={() => handleSelectProxy("__none__")}
                      className={`w-full text-left px-3 py-1.5 text-xs rounded-lg transition-colors ${
                        !boundProxyPoolId
                          ? "text-primary font-semibold bg-primary/10"
                          : "text-text-main hover:bg-surface-2"
                      }`}
                    >
                      None
                    </button>
                    {(proxyPools || []).map((pool) => (
                      <button
                        key={pool.id}
                        onClick={() => handleSelectProxy(pool.id)}
                        className={`w-full text-left px-3 py-1.5 text-xs rounded-lg transition-colors ${
                          boundProxyPoolId === pool.id
                            ? "text-primary font-semibold bg-primary/10"
                            : "text-text-main hover:bg-surface-2"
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
                onClick={autoPing.onConfigure}
                className={`h-7 inline-flex items-center gap-1 rounded-lg px-2 text-xs font-medium transition-colors cursor-pointer border ${
                  autoPing.isActive
                    ? "border-primary/40 bg-primary/10 text-primary"
                    : "border-border/60 hover:bg-surface-2 text-text-muted hover:text-text-main"
                }`}
              >
                <Zap className="size-3.5" />
                <span>Auto-ping</span>
              </button>
            </Tooltip>
          )}

          <button
            onClick={onEdit}
            className="h-7 inline-flex items-center gap-1 rounded-lg px-2 text-xs text-text-muted hover:text-text-main hover:bg-surface-2 border border-border/60 transition-colors cursor-pointer"
          >
            <Pencil className="size-3.5" />
            <span>Edit</span>
          </button>

          <button
            onClick={onDelete}
            className="h-7 inline-flex items-center justify-center rounded-lg px-2 text-xs text-red-500 hover:bg-red-500/10 border border-red-500/20 transition-colors cursor-pointer"
            title="Delete connection"
          >
            <Trash2 className="size-3.5" />
          </button>
        </div>

        <Toggle
          size="sm"
          checked={connection.isActive ?? true}
          onChange={onToggleActive}
          title={connection.isActive ?? true ? translate("Disable connection") : translate("Enable connection")}
        />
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
  );
}

ConnectionRow.propTypes = {
  connection: PropTypes.shape({
    id: PropTypes.string,
    name: PropTypes.string,
    email: PropTypes.string,
    displayName: PropTypes.string,
    modelLockUntil: PropTypes.string,
    testStatus: PropTypes.string,
    isActive: PropTypes.bool,
    lastError: PropTypes.string,
    priority: PropTypes.number,
    globalPriority: PropTypes.number,
  }).isRequired,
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
};
