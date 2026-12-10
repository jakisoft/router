"use client";

import { useState } from "react";
import PropTypes from "prop-types";
import { SlidersHorizontal, ShieldCheck, ShieldAlert, Gauge, RotateCcw, Lock } from "lucide-react";
import { Button, Modal } from "@/shared/components";
import { hasAnyKeyLimit } from "@/shared/utils/keyLimits";
import KeyAccessEditor from "./KeyAccessEditor";
import KeyLimitsEditor from "./KeyLimitsEditor";

function formatCompact(n) {
  const v = Number(n || 0);
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M`;
  if (v >= 1_000) return `${(v / 1_000).toFixed(1)}K`;
  return String(v);
}

export default function KeyAccessControls({
  apiKey,
  onChange,
  onChangeLimits,
  onResetUsage,
  accessOptions = { prefixes: [], modelsByPrefix: {}, allModels: [] },
  optionsLoading = false,
  onOpenOptions,
}) {
  const access = apiKey.access || {
    restricted: false,
    prefixMode: "all",
    prefixes: [],
    modelMode: "all",
    models: [],
  };
  const limits = apiKey.limits || {};
  const usage = apiKey.usage || {
    totalRequests: 0,
    totalTokens: 0,
    totalCost: 0,
    dayRequests: 0,
    dayTokens: 0,
    dayCost: 0,
    monthRequests: 0,
    monthTokens: 0,
    monthCost: 0,
  };

  const prefixMode = access.prefixMode || "all";
  const prefixes = access.prefixes || [];
  const modelMode = access.modelMode || "all";
  const models = access.models || [];
  const isRestricted = Boolean(access.restricted || prefixMode === "custom" || modelMode === "custom");
  const hasLimits = hasAnyKeyLimit(limits);
  const isExpired = Boolean(limits.expiresAt && new Date(limits.expiresAt).getTime() <= Date.now());

  const [editOpen, setEditOpen] = useState(false);
  const [limitsOpen, setLimitsOpen] = useState(false);
  const [draft, setDraft] = useState({ prefixMode, prefixes, modelMode, models });
  const [limitsDraft, setLimitsDraft] = useState(limits);
  const [saving, setSaving] = useState(false);
  const [savingLimits, setSavingLimits] = useState(false);
  const [resetting, setResetting] = useState(false);

  const openEditor = () => {
    setDraft({
      prefixMode: access.prefixMode || "all",
      prefixes: [...(access.prefixes || [])],
      modelMode: access.modelMode || "all",
      models: [...(access.models || [])],
    });
    if (onOpenOptions) onOpenOptions();
    setEditOpen(true);
  };

  const openLimitsModal = () => {
    setLimitsDraft({
      ...limits,
      allowedIps: [...(limits.allowedIps || [])],
    });
    setLimitsOpen(true);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await onChange({
        prefixMode: draft.prefixMode,
        prefixes: draft.prefixMode === "custom" ? draft.prefixes : [],
        modelMode: draft.modelMode,
        models: draft.modelMode === "custom" ? draft.models : [],
      });
      setEditOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveLimits = async () => {
    if (!onChangeLimits) return;
    setSavingLimits(true);
    try {
      await onChangeLimits(limitsDraft);
      setLimitsOpen(false);
    } finally {
      setSavingLimits(false);
    }
  };

  const handleReset = async () => {
    if (!onResetUsage) return;
    setResetting(true);
    try {
      await onResetUsage();
    } finally {
      setResetting(false);
    }
  };

  const handleResetAll = async () => {
    setSaving(true);
    try {
      await onChange({
        prefixMode: "all",
        prefixes: [],
        modelMode: "all",
        models: [],
      });
    } finally {
      setSaving(false);
    }
  };

  const limitSummaryChips = [];
  if (limits.rpm) limitSummaryChips.push(`${limits.rpm} RPM`);
  if (limits.rph) limitSummaryChips.push(`${limits.rph} RPH`);
  if (limits.rpd) limitSummaryChips.push(`${limits.rpd} RPD`);
  if (limits.maxConcurrent) limitSummaryChips.push(`${limits.maxConcurrent} conc`);
  if (limits.maxRequestsDay) limitSummaryChips.push(`${usage.dayRequests}/${limits.maxRequestsDay} req/d`);
  if (limits.maxRequestsTotal) limitSummaryChips.push(`${usage.totalRequests}/${limits.maxRequestsTotal} req`);
  if (limits.maxTokensDay) limitSummaryChips.push(`${formatCompact(usage.dayTokens)}/${formatCompact(limits.maxTokensDay)} tok/d`);
  if (limits.maxTokensTotal) limitSummaryChips.push(`${formatCompact(usage.totalTokens)}/${formatCompact(limits.maxTokensTotal)} tok`);
  if (limits.maxCostDay) limitSummaryChips.push(`$${Number(usage.dayCost || 0).toFixed(2)}/$${limits.maxCostDay}/d`);
  if (limits.maxCostTotal) limitSummaryChips.push(`$${Number(usage.totalCost || 0).toFixed(2)}/$${limits.maxCostTotal}`);

  return (
    <div className="min-w-0 flex flex-col gap-2" data-testid="key-access">
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-1.5 min-w-0 w-full sm:w-auto">
          {!isRestricted ? (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 text-[11px] font-medium shrink-0">
              <ShieldCheck className="size-3.5 shrink-0" />
              <span>All Prefixes</span>
              <span className="opacity-60">•</span>
              <span>All Models</span>
            </span>
          ) : (
            <>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 text-[11px] font-medium shrink-0">
                <ShieldAlert className="size-3 shrink-0" />
                <span>Restricted</span>
              </span>
              <span className="inline-flex items-center gap-1 max-w-full px-2 py-0.5 rounded-lg bg-surface-2 border border-border/60 text-[11px] text-text-muted">
                <span className="shrink-0">Prefixes:</span>
                {prefixMode === "all" ? (
                  <strong className="text-text-main font-medium">All</strong>
                ) : prefixes.length === 0 ? (
                  <strong className="text-red-500 font-medium">None</strong>
                ) : (
                  <span className="inline-flex flex-wrap items-center gap-1 min-w-0">
                    {prefixes.slice(0, 4).map((p, i) => (
                      <code key={p} className={`${i > 1 ? "hidden sm:inline" : "inline"} px-1.5 py-0.2 rounded bg-primary/10 text-primary font-mono text-[10px] max-w-[128px] sm:max-w-[160px] truncate min-w-0`} data-i18n-skip="true">
                        {p}
                      </code>
                    ))}
                    {prefixes.length > 2 && (
                      <span className="text-[10px] text-text-muted shrink-0 sm:hidden" data-i18n-skip="true">+{prefixes.length - 2}</span>
                    )}
                    {prefixes.length > 4 && (
                      <span className="hidden text-[10px] text-text-muted shrink-0 sm:inline" data-i18n-skip="true">+{prefixes.length - 4}</span>
                    )}
                  </span>
                )}
              </span>
              <span className="inline-flex items-center gap-1 max-w-full px-2 py-0.5 rounded-lg bg-surface-2 border border-border/60 text-[11px] text-text-muted">
                <span className="shrink-0">Models:</span>
                {modelMode === "all" ? (
                  <strong className="text-text-main font-medium">All</strong>
                ) : models.length === 0 ? (
                  <strong className="text-red-500 font-medium">None</strong>
                ) : (
                  <span className="inline-flex flex-wrap items-center gap-1 min-w-0">
                    {models.slice(0, 3).map((m, i) => (
                      <code key={m} className={`${i > 1 ? "hidden sm:inline" : "inline"} px-1.5 py-0.2 rounded bg-primary/10 text-primary font-mono text-[10px] max-w-[128px] sm:max-w-[160px] truncate min-w-0`} data-i18n-skip="true">
                        {m}
                      </code>
                    ))}
                    {models.length > 2 && (
                      <span className="text-[10px] text-text-muted shrink-0 sm:hidden" data-i18n-skip="true">+{models.length - 2}</span>
                    )}
                    {models.length > 3 && (
                      <span className="hidden text-[10px] text-text-muted shrink-0 sm:inline" data-i18n-skip="true">+{models.length - 3}</span>
                    )}
                  </span>
                )}
              </span>
            </>
          )}

          {isExpired && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-red-500/15 text-red-500 border border-red-500/30 text-[11px] font-semibold shrink-0">
              Expired
            </span>
          )}

          {Array.isArray(limits.allowedIps) && limits.allowedIps.length > 0 && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-indigo-500/10 text-indigo-500 border border-indigo-500/20 text-[11px] font-medium shrink-0" data-i18n-skip="true">
              <Lock className="size-3" />
              {limits.allowedIps.length} IP
            </span>
          )}
        </div>

        <div className="grid grid-cols-3 gap-1.5 w-full sm:flex sm:w-auto sm:flex-wrap sm:items-center sm:gap-1.5 sm:shrink-0">
          {isRestricted && (
            <button
              type="button"
              disabled={saving}
              onClick={handleResetAll}
              className="w-full px-2 py-1 rounded-lg text-[11px] font-medium text-text-muted hover:text-text-main hover:bg-surface-2 transition-colors cursor-pointer whitespace-nowrap sm:w-auto"
            >
              Allow All
            </button>
          )}
          <button
            type="button"
            onClick={openEditor}
            className="inline-flex w-full items-center justify-center gap-1 px-2.5 py-1 rounded-lg border border-border/70 bg-surface hover:bg-surface-2 text-text-main text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap sm:w-auto"
          >
            <SlidersHorizontal className="size-3" />
            <span>Access Scope</span>
          </button>
          {onChangeLimits && (
            <button
              type="button"
              onClick={openLimitsModal}
              className={`inline-flex w-full items-center justify-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap sm:w-auto ${
                hasLimits
                  ? "border-primary/40 bg-primary/10 text-primary hover:bg-primary/20"
                  : "border-border/70 bg-surface hover:bg-surface-2 text-text-main"
              }`}
            >
              <Gauge className="size-3" />
              <span>Usage & Limits</span>
            </button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-text-muted pt-1 min-w-0">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0">
          <span className="inline-flex items-center gap-1 whitespace-nowrap" data-i18n-skip="true">
            Today: <strong className="text-text-main">{usage.dayRequests || 0}</strong> req · <strong className="text-text-main">{formatCompact(usage.dayTokens || 0)}</strong> tok · <strong className="text-text-main">${Number(usage.dayCost || 0).toFixed(4)}</strong>
          </span>
          <span className="hidden opacity-50 sm:inline">|</span>
          <span className="inline-flex items-center gap-1 whitespace-nowrap" data-i18n-skip="true">
            Total: <strong className="text-text-main">{usage.totalRequests || 0}</strong> req · <strong className="text-text-main">{formatCompact(usage.totalTokens || 0)}</strong> tok
          </span>
          {limitSummaryChips.map((chip) => (
            <span key={chip} className="px-1.5 py-0.2 rounded bg-primary/10 text-primary font-mono text-[10px]" data-i18n-skip="true">
              {chip}
            </span>
          ))}
        </div>
        {onResetUsage && (usage.totalRequests > 0 || usage.totalTokens > 0) && (
          <button
            type="button"
            disabled={resetting}
            onClick={handleReset}
            className="inline-flex items-center gap-1 text-[11px] text-text-muted hover:text-text-main cursor-pointer"
          >
            <RotateCcw className={`size-3 ${resetting ? "animate-spin" : ""}`} />
            <span>Reset Usage</span>
          </button>
        )}
      </div>

      <Modal
        isOpen={editOpen}
        title={`Access Scope — ${apiKey.name || "API Key"}`}
        size="lg"
        onClose={() => !saving && setEditOpen(false)}
      >
        <div className="flex flex-col gap-4">
          <KeyAccessEditor
            value={draft}
            onChange={setDraft}
            accessOptions={accessOptions}
            loading={optionsLoading}
          />
          <div className="flex flex-col-reverse sm:flex-row gap-2">
            <Button variant="ghost" fullWidth disabled={saving} onClick={() => setEditOpen(false)}>
              Cancel
            </Button>
            <Button fullWidth disabled={saving} onClick={handleSave}>
              {saving ? "Saving..." : "Save Access"}
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        isOpen={limitsOpen}
        title={`Usage & Limits — ${apiKey.name || "API Key"}`}
        size="xl"
        onClose={() => !savingLimits && setLimitsOpen(false)}
      >
        <div className="flex flex-col gap-4">
          <KeyLimitsEditor value={limitsDraft} onChange={setLimitsDraft} />
          <div className="flex flex-col-reverse sm:flex-row gap-2">
            <Button variant="ghost" fullWidth disabled={savingLimits} onClick={() => setLimitsOpen(false)}>
              Cancel
            </Button>
            <Button fullWidth disabled={savingLimits} onClick={handleSaveLimits}>
              {savingLimits ? "Saving..." : "Save Limits"}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

KeyAccessControls.propTypes = {
  apiKey: PropTypes.shape({
    id: PropTypes.string.isRequired,
    name: PropTypes.string,
    access: PropTypes.object,
    limits: PropTypes.object,
    usage: PropTypes.object,
  }).isRequired,
  onChange: PropTypes.func.isRequired,
  onChangeLimits: PropTypes.func,
  onResetUsage: PropTypes.func,
  accessOptions: PropTypes.object,
  optionsLoading: PropTypes.bool,
  onOpenOptions: PropTypes.func,
};
