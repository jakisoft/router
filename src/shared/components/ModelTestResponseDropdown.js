"use client";

import { useState, useEffect } from "react";
import PropTypes from "prop-types";
import { translate, onLocaleChange } from "@/i18n/runtime";

function formatLatency(latencyMs) {
  const num = Number(latencyMs);
  if (!Number.isFinite(num) || num < 0) return null;
  if (num >= 1000) return `${(num / 1000).toFixed(2)}s`;
  return `${Math.round(num)}ms`;
}

export default function ModelTestResponseDropdown({ result, defaultOpen = true, label = null }) {
  const [open, setOpen] = useState(defaultOpen);
  const [showRaw, setShowRaw] = useState(false);
  const [copied, setCopied] = useState(false);
  const [, setLocaleTick] = useState(0);

  useEffect(() => onLocaleChange(() => setLocaleTick((v) => v + 1)), []);

  const stamp = result?.testedAt || result?.latencyMs || result?.error || "";

  useEffect(() => {
    if (result) {
      setOpen(defaultOpen);
      setShowRaw(false);
    }
  }, [stamp, defaultOpen]);

  if (!result) return null;

  const isOk = result.ok === true;
  const latencyLabel = formatLatency(result.latencyMs);
  const headerLabel = label || (isOk ? "Response" : "Error");
  const mainText = isOk
    ? (result.responseText || result.reasoning || result.note || result.rawResponse || translate("Model responded successfully."))
    : (result.error || result.rawResponse || translate("Request failed."));

  const handleCopy = async (e) => {
    e.stopPropagation();
    const payload = showRaw && result.rawResponse ? result.rawResponse : mainText;
    try {
      await navigator.clipboard.writeText(String(payload || ""));
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
    }
  };

  return (
    <div
      className={`mt-1 overflow-hidden rounded-lg border transition-colors ${
        isOk
          ? "border-emerald-500/30 bg-emerald-500/[0.04]"
          : "border-red-500/30 bg-red-500/[0.04]"
      }`}
    >
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left text-[11px] font-medium transition-colors hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
        aria-expanded={open}
      >
        <div className="flex min-w-0 items-center gap-1.5">
          <span
            className={`inline-flex shrink-0 items-center rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
              isOk
                ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                : "bg-red-500/15 text-red-600 dark:text-red-400"
            }`}
          >
            {isOk ? translate("OK") : translate("ERROR")}
          </span>
          {result.status ? (
            <span className="shrink-0 font-mono text-[10px] text-text-muted" data-i18n-skip="true">
              HTTP {result.status}
            </span>
          ) : null}
          {latencyLabel ? (
            <span className="shrink-0 font-mono text-[10px] text-text-muted" data-i18n-skip="true">
              {latencyLabel}
            </span>
          ) : null}
          <span className="truncate text-[11px] text-text-muted" data-i18n-skip={!open ? "true" : undefined}>
            {open ? translate(headerLabel) : mainText}
          </span>
        </div>
        <span
          className={`material-symbols-outlined shrink-0 text-[16px] text-text-muted transition-transform duration-150 ${
            open ? "rotate-180" : ""
          }`}
        >
          expand_more
        </span>
      </button>

      {open && (
        <div className="border-t border-border/40 bg-surface/80 px-2.5 py-2 text-[11px]">
          <div className="mb-1.5 flex flex-wrap items-center justify-between gap-1.5">
            <div className="flex flex-wrap items-center gap-1.5">
              {result.finishReason && (
                <span className="rounded bg-surface-2 px-1.5 py-0.5 font-mono text-[10px] text-text-muted" data-i18n-skip="true">
                  {translate("finish")}: {result.finishReason}
                </span>
              )}
              {result.usage?.total_tokens != null && (
                <span className="rounded bg-surface-2 px-1.5 py-0.5 font-mono text-[10px] text-text-muted" data-i18n-skip="true">
                  {translate("tokens")}: {result.usage.total_tokens}
                </span>
              )}
              {result.note && (
                <span className="rounded bg-amber-500/10 px-1.5 py-0.5 text-[10px] text-amber-600 dark:text-amber-400">
                  {translate(result.note)}
                </span>
              )}
            </div>
            <div className="flex items-center gap-1">
              {result.rawResponse && (
                <button
                  type="button"
                  onClick={() => setShowRaw((prev) => !prev)}
                  className="inline-flex h-6 items-center gap-1 rounded border border-border/60 bg-surface-2/70 px-1.5 text-[10px] font-medium text-text-muted hover:text-primary cursor-pointer"
                >
                  <span>{showRaw ? translate("Text") : translate("Raw JSON")}</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex h-6 items-center gap-1 rounded border border-border/60 bg-surface-2/70 px-1.5 text-[10px] font-medium text-text-muted hover:text-primary cursor-pointer"
                title={translate("Copy response")}
              >
                <span className="material-symbols-outlined text-[12px]">
                  {copied ? "check" : "content_copy"}
                </span>
                <span>{copied ? translate("Copied") : translate("Copy")}</span>
              </button>
            </div>
          </div>

          {showRaw && result.rawResponse ? (
            <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-md border border-border/50 bg-bg/80 p-2 font-mono text-[10px] leading-relaxed text-text-main">
              {result.rawResponse}
            </pre>
          ) : (
            <div className="flex flex-col gap-1.5">
              {result.reasoning && result.responseText && (
                <details className="rounded-md border border-border/50 bg-bg/60">
                  <summary className="cursor-pointer px-2 py-1 text-[10px] font-medium text-text-muted select-none">
                    {translate("Thinking / Reasoning")}
                  </summary>
                  <pre className="max-h-36 overflow-auto whitespace-pre-wrap break-words border-t border-border/40 p-2 font-mono text-[10px] leading-relaxed text-text-muted">
                    {result.reasoning}
                  </pre>
                </details>
              )}
              <pre
                className={`max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-md border p-2 font-mono text-[11px] leading-relaxed ${
                  isOk
                    ? "border-border/50 bg-bg/80 text-text-main"
                    : "border-red-500/20 bg-red-500/[0.04] text-red-600 dark:text-red-400"
                }`}
              >
                {mainText}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

ModelTestResponseDropdown.propTypes = {
  result: PropTypes.shape({
    ok: PropTypes.bool,
    status: PropTypes.number,
    latencyMs: PropTypes.number,
    error: PropTypes.string,
    responseText: PropTypes.string,
    reasoning: PropTypes.string,
    rawResponse: PropTypes.string,
    finishReason: PropTypes.string,
    note: PropTypes.string,
    usage: PropTypes.object,
    testedAt: PropTypes.number,
  }),
  defaultOpen: PropTypes.bool,
  label: PropTypes.string,
};
