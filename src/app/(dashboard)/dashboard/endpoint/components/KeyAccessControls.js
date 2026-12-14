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

function getMeterColor(pct) {
  if (pct >= 90) return "bg-rose-500";
  if (pct >= 70) return "bg-amber-500";
  return "bg-emerald-500";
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

  const progressBars = [];
  if (limits.maxRequestsDay) {
    const pct = Math.min(100, Math.round(((usage.dayRequests || 0) / limits.maxRequestsDay) * 100));
    progressBars.push({ label: "Daily Req", value: `${usage.dayRequests || 0}/${limits.maxRequestsDay}`, pct });
  }
  if (limits.maxTokensDay) {
    const pct = Math.min(100, Math.round(((usage.dayTokens || 0) / limits.maxTokensDay) * 100));
    progressBars.push({ label: "Daily Tok", value: `${formatCompact(usage.dayTokens)}/${formatCompact(limits.maxTokensDay)}`, pct });
  }
  if (limits.maxCostDay) {
    const pct = Math.min(100, Math.round(((usage.dayCost || 0) / limits.maxCostDay) * 100));
    progressBars.push({ label: "Daily Cost", value: `$${Number(usage.dayCost || 0).toFixed(2)}/$${limits.maxCostDay}`, pct });
  }
  if (limits.maxCostTotal) {
    const pct = Math.min(100, Math.round(((usage.totalCost || 0) / limits.maxCostTotal) * 100));
    progressBars.push({ label: "Total Budget", value: `$${Number(usage.totalCost || 0).toFixed(2)}/$${limits.maxCostTotal}`, pct });
  }

  const rateChips = [];
  if (limits.rpm) rateChips.push(`${limits.rpm} RPM`);
  if (limits.rph) rateChips.push(`${limits.rph} RPH`);
  if (limits.rpd) rateChips.push(`${limits.rpd} RPD`);
  if (limits.maxConcurrent) rateChips.push(`${limits.maxConcurrent} conc`);
  if (limits.expiresAt && !isExpired) {
    rateChips.push(`Exp ${new Date(limits.expiresAt).toLocaleDateString()}`);
  }

  return (
    <div className="min-w-0 flex flex-col gap-2.5" data-testid="key-access">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
          {!isRestricted ? (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 text-[11px] font-medium shrink-0">
              <ShieldCheck className="size-3 shrink-0" />
              <span>Full Access</span>
            </span>
          ) : (
            <>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/12 text-amber-600 dark:text-amber-400 border border-amber-500/20 text-[11px] font-medium shrink-0">
                <ShieldAlert className="size-3 shrink-0" />
                <span>Scoped</span>
              </span>
              {prefixMode === "custom" && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full glass-pill text-[10px] text-text-muted">
                  <span>Prefixes:</span>
                  <strong className="text-primary font-mono">{prefixes.length}</strong>
                </span>
              )}
              {modelMode === "custom" && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full glass-pill text-[10px] text-text-muted">
                  <span>Models:</span>
                  <strong className="text-primary font-mono">{models.length}</strong>
                </span>
              )}
            </>
          )}

          {isExpired && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-500 border border-rose-500/25 text-[10px] font-semibold shrink-0">
              Expired
            </span>
          )}

          {Array.isArray(limits.allowedIps) && limits.allowedIps.length > 0 && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-500/12 text-indigo-500 border border-indigo-500/20 text-[10px] font-medium shrink-0" data-i18n-skip="true">
              <Lock className="size-2.5" />
              {limits.allowedIps.length} IP
            </span>
          )}

          {rateChips.map((chip) => (
            <span key={chip} className="px-2 py-0.5 rounded-full bg-primary/10 text-primary border border-primary/20 font-mono text-[10px]" data-i18n-skip="true">
              {chip}
            </span>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          {isRestricted && (
            <button
              type="button"
              disabled={saving}
              onClick={handleResetAll}
              className="px-2 py-1 rounded-lg text-[11px] font-medium text-text-muted hover:text-text-main hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer"
            >
              Allow All
            </button>
          )}
          <button
            type="button"
            onClick={openEditor}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl glass-pill hover:border-primary/35 text-text-main text-[11px] font-medium transition-all cursor-pointer"
          >
            <SlidersHorizontal className="size-3" />
            <span>Scope</span>
          </button>
          {onChangeLimits && (
            <button
              type="button"
              onClick={openLimitsModal}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border text-[11px] font-medium transition-all cursor-pointer ${
                hasLimits
                  ? "border-primary/35 bg-primary/12 text-primary hover:bg-primary/20"
                  : "glass-pill hover:border-primary/35 text-text-main"
              }`}
            >
              <Gauge className="size-3" />
              <span>Limits</span>
            </button>
          )}
        </div>
      </div>

      {progressBars.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {progressBars.map((bar) => (
            <div key={bar.label} className="rounded-xl glass-pill px-2.5 py-1.5 flex flex-col gap-1">
              <div className="flex items-center justify-between text-[10px]">
                <span className="text-text-muted">{bar.label}</span>
                <span className="font-mono font-medium text-text-main">{bar.value}</span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-black/8 dark:bg-white/10 overflow-hidden">
                <div className={`h-full rounded-full transition-all duration-300 ${getMeterColor(bar.pct)}`} style={{ width: `${bar.pct}%` }} />
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-text-muted">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 min-w-0">
          <span data-i18n-skip="true">
            Today: <strong className="text-text-main">{usage.dayRequests || 0}</strong> req · <strong className="text-text-main">{formatCompact(usage.dayTokens || 0)}</strong> tok · <strong className="text-text-main">${Number(usage.dayCost || 0).toFixed(4)}</strong>
          </span>
          <span className="opacity-40">•</span>
          <span data-i18n-skip="true">
            Total: <strong className="text-text-main">{usage.totalRequests || 0}</strong> req · <strong className="text-text-main">{formatCompact(usage.totalTokens || 0)}</strong> tok
          </span>
        </div>
        {onResetUsage && (usage.totalRequests > 0 || usage.totalTokens > 0) && (
          <button
            type="button"
            disabled={resetting}
            onClick={handleReset}
            className="inline-flex items-center gap-1 text-[11px] text-text-muted hover:text-primary transition-colors cursor-pointer"
          >
            <RotateCcw className={`size-3 ${resetting ? "animate-spin" : ""}`} />
            <span>Reset</span>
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
