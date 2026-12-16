"use client";

import { useEffect, useState, useRef, useCallback } from "react";
import PropTypes from "prop-types";
import {
  Rocket,
  CheckCircle2,
  XCircle,
  Loader2,
  Circle,
  SkipForward,
  Terminal,
  Copy,
  Check,
  ExternalLink,
  RefreshCw,
  ChevronDown,
  ChevronUp,
  AlertTriangle,
  X,
} from "lucide-react";
import Button from "./Button";
import { useCopyToClipboard } from "@/shared/hooks/useCopyToClipboard";

function StepIcon({ status }) {
  if (status === "done") {
    return <CheckCircle2 className="size-4 text-emerald-500 shrink-0" />;
  }
  if (status === "active") {
    return <Loader2 className="size-4 text-primary animate-spin shrink-0" />;
  }
  if (status === "error") {
    return <XCircle className="size-4 text-rose-500 shrink-0" />;
  }
  if (status === "skipped") {
    return <SkipForward className="size-4 text-text-muted shrink-0" />;
  }
  return <Circle className="size-4 text-text-muted/40 shrink-0" />;
}

StepIcon.propTypes = {
  status: PropTypes.string,
};

export default function UpdateModal({
  isOpen,
  onClose,
  versionInfo,
  initialStatus = null,
  onStatusChange,
}) {
  const [tab, setTab] = useState("auto");
  const [status, setStatus] = useState(initialStatus);
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState("");
  const [reconnecting, setReconnecting] = useState(false);
  const [showLogs, setShowLogs] = useState(true);
  const [reloadCountdown, setReloadCountdown] = useState(0);
  const { copied, copy } = useCopyToClipboard(2000);
  const pollTimerRef = useRef(null);
  const reloadTimerRef = useRef(null);
  const logBoxRef = useRef(null);
  const wasRunningRef = useRef(false);

  const isRunning = Boolean(status && !status.done);
  const isDone = Boolean(status && status.done);
  const isSuccess = Boolean(isDone && status.success);
  const isError = Boolean(isDone && !status.success);

  useEffect(() => {
    if (initialStatus) {
      setStatus(initialStatus);
      if (!initialStatus.done) {
        wasRunningRef.current = true;
      }
    }
  }, [initialStatus]);

  useEffect(() => {
    if (!isOpen) return;
    if (versionInfo && versionInfo.canAutoUpdate === false && !isRunning) {
      setTab("manual");
    } else {
      setTab("auto");
    }
    setStartError("");
  }, [isOpen, versionInfo?.canAutoUpdate, isRunning]);

  useEffect(() => {
    if (logBoxRef.current) {
      logBoxRef.current.scrollTop = logBoxRef.current.scrollHeight;
    }
  }, [status?.logTail?.length]);

  const stopPolling = useCallback(() => {
    if (pollTimerRef.current) {
      clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  const triggerReloadCountdown = useCallback(() => {
    if (reloadTimerRef.current) return;
    let left = 4;
    setReloadCountdown(left);
    reloadTimerRef.current = setInterval(() => {
      left -= 1;
      setReloadCountdown(left);
      if (left <= 0) {
        clearInterval(reloadTimerRef.current);
        reloadTimerRef.current = null;
        window.location.reload();
      }
    }, 1000);
  }, []);

  const pollOnce = useCallback(async () => {
    try {
      const res = await fetch("/api/version/update/status", { cache: "no-store" });
      if (!res.ok) {
        if (wasRunningRef.current) setReconnecting(true);
        return;
      }
      const data = await res.json();
      setReconnecting(false);

      if (data?.status) {
        setStatus(data.status);
        if (onStatusChange) onStatusChange(data.status);
        if (!data.status.done) {
          wasRunningRef.current = true;
        } else {
          stopPolling();
          if (data.status.success && wasRunningRef.current) {
            triggerReloadCountdown();
          }
        }
      } else if (wasRunningRef.current && data?.currentVersion && versionInfo?.latestVersion && data.currentVersion === versionInfo.latestVersion) {
        stopPolling();
        setStatus((prev) => ({
          ...(prev || {}),
          done: true,
          success: true,
          percent: 100,
          phase: "done",
          resolvedVersion: data.currentVersion,
        }));
        triggerReloadCountdown();
      }
    } catch {
      if (wasRunningRef.current) {
        setReconnecting(true);
      }
    }
  }, [onStatusChange, stopPolling, triggerReloadCountdown, versionInfo?.latestVersion]);

  useEffect(() => {
    if (!isOpen) {
      stopPolling();
      return;
    }
    if (isRunning || wasRunningRef.current) {
      stopPolling();
      pollOnce();
      pollTimerRef.current = setInterval(pollOnce, 1500);
    }
    return () => {
      stopPolling();
    };
  }, [isOpen, isRunning, pollOnce, stopPolling]);

  useEffect(() => {
    return () => {
      stopPolling();
      if (reloadTimerRef.current) {
        clearInterval(reloadTimerRef.current);
        reloadTimerRef.current = null;
      }
    };
  }, [stopPolling]);

  const handleStartAutoUpdate = async () => {
    setStarting(true);
    setStartError("");
    try {
      const res = await fetch("/api/version/update", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetVersion: versionInfo?.latestVersion || "" }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        setStartError(data.message || "Failed to start auto-update");
        return;
      }
      wasRunningRef.current = true;
      if (data.status) {
        setStatus(data.status);
        if (onStatusChange) onStatusChange(data.status);
      }
      stopPolling();
      pollTimerRef.current = setInterval(pollOnce, 1500);
    } catch (err) {
      setStartError(err?.message || "Network error starting auto-update");
    } finally {
      setStarting(false);
    }
  };

  if (!isOpen) return null;

  const currentVersion = status?.currentVersion || versionInfo?.currentVersion || "";
  const targetVersion = status?.resolvedVersion || status?.targetVersion || versionInfo?.latestVersion || "";
  const manualCmd = versionInfo?.manualCmd || versionInfo?.installCmd || "npm i -g @jakisoft/router@latest --prefer-online";
  const deployLabel = versionInfo?.deployLabel || status?.mode || "Production";
  const canAutoUpdate = versionInfo?.canAutoUpdate !== false;
  const percent = Math.max(0, Math.min(100, Math.round(status?.percent ?? 0)));
  const steps = Array.isArray(status?.steps) ? status.steps : [];
  const logTail = Array.isArray(status?.logTail) ? status.logTail : [];
  const triggeredByLabel = status?.triggeredBy === "telegram" ? "Telegram Bot" : "Web Dashboard";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-md p-4">
      <div className="w-full max-w-xl rounded-3xl glass-modal p-5 sm:p-6 flex flex-col gap-4 max-h-[90vh] overflow-y-auto custom-scrollbar">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className={`size-11 rounded-2xl flex items-center justify-center shrink-0 ${
              isSuccess
                ? "bg-emerald-500/15 text-emerald-500"
                : isError
                  ? "bg-rose-500/15 text-rose-500"
                  : "bg-primary/15 text-primary"
            }`}>
              {isSuccess ? (
                <CheckCircle2 className="size-5" />
              ) : isError ? (
                <XCircle className="size-5" />
              ) : isRunning ? (
                <Loader2 className="size-5 animate-spin" />
              ) : (
                <Rocket className="size-5" />
              )}
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-semibold text-text-main truncate">
                {isSuccess
                  ? "JakyRouter Updated"
                  : isError
                    ? "Update Failed"
                    : isRunning
                      ? "Updating JakyRouter..."
                      : "Update JakyRouter"}
              </h2>
              <div className="flex flex-wrap items-center gap-1.5 mt-0.5 text-xs text-text-muted">
                <span className="font-mono px-1.5 py-0.5 rounded-md glass-pill text-text-main">
                  v{currentVersion || "?"} → v{targetVersion || "latest"}
                </span>
                <span className="px-1.5 py-0.5 rounded-md bg-primary/10 text-primary text-[11px] font-medium">
                  {deployLabel}
                </span>
                {(isRunning || isDone) && (
                  <span className="px-1.5 py-0.5 rounded-md glass-pill text-[11px]">
                    via {triggeredByLabel}
                  </span>
                )}
              </div>
            </div>
          </div>

          {!isRunning && (
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-xl text-text-muted hover:text-text-main hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer"
              aria-label="Close"
            >
              <X className="size-4" />
            </button>
          )}
        </div>

        {!isRunning && !isDone && (
          <>
            <div className="inline-flex rounded-2xl glass-pill p-1 gap-1">
              <button
                type="button"
                onClick={() => setTab("auto")}
                className={`flex-1 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                  tab === "auto"
                    ? "bg-primary text-white shadow-sm"
                    : "text-text-muted hover:text-text-main"
                }`}
              >
                Auto Update
              </button>
              <button
                type="button"
                onClick={() => setTab("manual")}
                className={`flex-1 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                  tab === "manual"
                    ? "bg-primary text-white shadow-sm"
                    : "text-text-muted hover:text-text-main"
                }`}
              >
                Manual Command
              </button>
            </div>

            {versionInfo?.releaseNotes && (
              <div className="rounded-2xl glass-subcard p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-text-main">
                    {versionInfo.releaseName || `Release v${targetVersion}`}
                  </span>
                  {versionInfo.releaseUrl && (
                    <a
                      href={versionInfo.releaseUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] text-primary hover:underline"
                    >
                      <span>GitHub Release</span>
                      <ExternalLink className="size-3" />
                    </a>
                  )}
                </div>
                <div className="max-h-36 overflow-y-auto custom-scrollbar text-xs text-text-muted whitespace-pre-wrap leading-relaxed font-mono">
                  {versionInfo.releaseNotes}
                </div>
              </div>
            )}

            {tab === "auto" ? (
              <div className="space-y-3">
                {!canAutoUpdate ? (
                  <div className="flex items-start gap-2.5 rounded-2xl border border-amber-500/25 bg-amber-500/10 p-3.5 text-xs text-amber-600 dark:text-amber-400">
                    <AlertTriangle className="size-4 shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <p className="font-semibold">Auto-update unavailable in {deployLabel}</p>
                      <p>{versionInfo?.autoUpdateDisabledReason || "Switch to Manual Command tab to update safely."}</p>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-2xl glass-subcard p-3.5 text-xs text-text-muted space-y-1.5">
                    <p className="font-semibold text-text-main">What happens automatically:</p>
                    <ul className="list-disc pl-4 space-y-1">
                      <li>Creates a pre-update SQLite database snapshot automatically.</li>
                      <li>Pulls the latest release, updates dependencies, builds production, and restarts the service.</li>
                      <li>Syncs live progress across both Web Dashboard and Owner Telegram Bot.</li>
                    </ul>
                  </div>
                )}

                {startError && (
                  <div className="rounded-2xl border border-rose-500/25 bg-rose-500/10 p-3 text-xs text-rose-500">
                    {startError}
                  </div>
                )}

                <div className="flex flex-col-reverse sm:flex-row gap-2 pt-1">
                  <Button variant="ghost" onClick={onClose} fullWidth>
                    Cancel
                  </Button>
                  <Button
                    variant="primary"
                    fullWidth
                    disabled={!canAutoUpdate || starting}
                    onClick={handleStartAutoUpdate}
                  >
                    {starting ? "Starting Updater..." : `Update Now to v${targetVersion || "latest"}`}
                  </Button>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="rounded-2xl glass-subcard p-3.5 flex items-center justify-between gap-2">
                  <code className="text-xs font-mono text-primary break-all">{manualCmd}</code>
                  <button
                    type="button"
                    onClick={() => copy(manualCmd)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl glass-pill text-xs text-text-main shrink-0 cursor-pointer"
                  >
                    {copied ? <Check className="size-3.5 text-emerald-500" /> : <Copy className="size-3.5" />}
                    <span>{copied ? "Copied" : "Copy"}</span>
                  </button>
                </div>
                <div className="flex justify-end pt-1">
                  <Button variant="secondary" onClick={onClose}>
                    Close
                  </Button>
                </div>
              </div>
            )}
          </>
        )}

        {(isRunning || isDone) && (
          <div className="flex flex-col gap-4">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-text-main">
                  {reconnecting
                    ? "Server restarting — reconnecting automatically..."
                    : isSuccess
                      ? `Online on v${status?.resolvedVersion || targetVersion}`
                      : isError
                        ? "Update stopped with error"
                        : `Phase: ${status?.phase || "running"}`}
                </span>
                <span className="font-mono font-semibold text-primary">{percent}%</span>
              </div>
              <div className="h-2.5 w-full rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${
                    isError
                      ? "bg-rose-500"
                      : isSuccess
                        ? "bg-emerald-500"
                        : "bg-gradient-to-r from-brand-400 via-primary to-emerald-500"
                  }`}
                  style={{ width: `${percent}%` }}
                />
              </div>
            </div>

            {steps.length > 0 && (
              <div className="rounded-2xl glass-subcard p-3.5 space-y-2">
                {steps.map((step) => (
                  <div key={step.id} className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <StepIcon status={step.status} />
                      <span className={
                        step.status === "active"
                          ? "font-semibold text-text-main"
                          : step.status === "done"
                            ? "text-text-main"
                            : step.status === "error"
                              ? "font-semibold text-rose-500"
                              : "text-text-muted"
                      }>
                        {step.label}
                      </span>
                    </div>
                    <span className="text-[11px] font-mono uppercase text-text-muted">
                      {step.status}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {status?.error && (
              <div className="rounded-2xl border border-rose-500/25 bg-rose-500/10 p-3 text-xs text-rose-500 font-mono break-words">
                {status.error}
              </div>
            )}

            {logTail.length > 0 && (
              <div className="rounded-2xl border border-border/60 bg-black/85 text-zinc-200 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowLogs((v) => !v)}
                  className="w-full px-3.5 py-2 flex items-center justify-between text-[11px] font-mono text-zinc-400 hover:text-zinc-200 cursor-pointer border-b border-white/10"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Terminal className="size-3.5" />
                    Live Output ({logTail.length} lines)
                  </span>
                  {showLogs ? <ChevronUp className="size-3.5" /> : <ChevronDown className="size-3.5" />}
                </button>
                {showLogs && (
                  <pre
                    ref={logBoxRef}
                    className="p-3 text-[11px] font-mono leading-relaxed max-h-44 overflow-y-auto whitespace-pre-wrap break-all"
                  >
                    {logTail.join("\n")}
                  </pre>
                )}
              </div>
            )}

            <div className="flex flex-col-reverse sm:flex-row gap-2 pt-1">
              {isRunning ? (
                <Button variant="secondary" fullWidth onClick={onClose}>
                  Run in Background
                </Button>
              ) : isSuccess ? (
                <>
                  <Button variant="ghost" fullWidth onClick={onClose}>
                    Stay Here
                  </Button>
                  <Button variant="primary" fullWidth onClick={() => window.location.reload()}>
                    <RefreshCw className="size-3.5 mr-1.5 inline" />
                    {reloadCountdown > 0 ? `Reloading in ${reloadCountdown}s...` : "Reload Now"}
                  </Button>
                </>
              ) : (
                <>
                  <Button variant="ghost" fullWidth onClick={onClose}>
                    Close
                  </Button>
                  <Button
                    variant="secondary"
                    fullWidth
                    onClick={() => {
                      setStatus(null);
                      wasRunningRef.current = false;
                      setTab("manual");
                    }}
                  >
                    Show Manual Command
                  </Button>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

UpdateModal.propTypes = {
  isOpen: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  versionInfo: PropTypes.object,
  initialStatus: PropTypes.object,
  onStatusChange: PropTypes.func,
};
