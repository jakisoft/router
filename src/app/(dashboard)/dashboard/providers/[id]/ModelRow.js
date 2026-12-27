"use client";

import { memo } from "react";
import PropTypes from "prop-types";
import { CapacityBadges, Checkbox } from "@/shared/components";
import { MEDIA_GENERATOR_META } from "@/shared/constants/models";
import ModelTestResponseDropdown from "@/shared/components/ModelTestResponseDropdown";
import { useTranslate } from "@/i18n/useTranslate";

const ModelRow = memo(function ModelRow({
  model,
  fullModel,
  alias,
  copied,
  onCopy,
  testStatus,
  testResult,
  isCustom,
  onDeleteAlias,
  onTest,
  onCustomTest,
  onEdit,
  isTesting,
  onDisable,
  caps,
  mediaKinds = [],
  chatEnabled = true,
  thinkingSuffix,
  selected = false,
  onToggleSelect,
}) {
  const { t } = useTranslate();
  const displayModel = thinkingSuffix ? `${fullModel}(${thinkingSuffix})` : fullModel;
  const effectiveStatus = testStatus || (testResult ? (testResult.ok ? "ok" : "error") : undefined);
  const statusRing = selected
    ? "border-primary/50 bg-primary/[0.04] ring-1 ring-primary/35"
    : effectiveStatus === "ok"
    ? "border-emerald-500/40 bg-emerald-500/[0.06]"
    : effectiveStatus === "error"
    ? "border-rose-500/40 bg-rose-500/[0.06]"
    : "hover:border-primary/35";

  const iconColor = effectiveStatus === "ok"
    ? "#10b981"
    : effectiveStatus === "error"
    ? "#f43f5e"
    : undefined;

  return (
    <div className={`list-virtual-item group flex min-w-0 flex-col justify-between gap-3 rounded-2xl glass-subcard p-3.5 transition-colors ${statusRing}`}>
      <div className="flex min-w-0 items-start justify-between gap-2">
        <div className="flex min-w-0 flex-1 items-start gap-2.5">
          {onToggleSelect && (
            <div className="pt-0.5 shrink-0">
              <Checkbox
                checked={selected}
                onChange={onToggleSelect}
                aria-label={`Select ${model.id}`}
              />
            </div>
          )}
          <span
            className="material-symbols-outlined text-[18px] text-text-muted shrink-0 mt-0.5"
            style={iconColor ? { color: iconColor } : undefined}
          >
            {effectiveStatus === "ok" ? "check_circle" : effectiveStatus === "error" ? "cancel" : "smart_toy"}
          </span>
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <code className="w-full truncate font-mono text-xs font-medium text-text-main" title={displayModel}>
              {displayModel}
            </code>
            <div className="flex min-w-0 items-center justify-between gap-1.5">
              <div className="flex items-center gap-1.5 min-w-0">
                {model.name && model.name !== model.id ? (
                  <span className="truncate text-[11px] text-text-muted" title={model.name}>{model.name}</span>
                ) : null}
                {alias ? (
                  <span className="shrink-0 text-[10px] font-mono text-primary">@{alias}</span>
                ) : null}
              </div>
              <CapacityBadges caps={caps} colorOverride="text-text-muted/75" size={12} />
            </div>
            {Array.isArray(mediaKinds) && mediaKinds.length > 0 && (
              <div className="mt-1 flex flex-wrap items-center gap-1">
                {mediaKinds.map((kind) => {
                  const meta = MEDIA_GENERATOR_META[kind];
                  if (!meta) return null;
                  return (
                    <span
                      key={kind}
                      className="inline-flex items-center gap-1 rounded-md border border-primary/25 bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary"
                    >
                      <span className="material-symbols-outlined text-[11px]">{meta.icon}</span>
                      {meta.shortLabel}
                    </span>
                  );
                })}
                {chatEnabled === false && (
                  <span className="inline-flex items-center rounded-md border border-border/70 bg-surface-2 px-1.5 py-0.5 text-[10px] font-medium text-text-muted">
                    {t("Media only")}
                  </span>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="flex items-center justify-end gap-1 pt-2 border-t border-border/40">
        {onTest && (
          <button
            type="button"
            onClick={onTest}
            disabled={isTesting}
            className="inline-flex h-7 items-center gap-1 rounded-lg px-2 text-xs font-medium text-text-muted hover:text-primary hover:bg-black/[0.05] dark:hover:bg-white/[0.07] transition-colors cursor-pointer disabled:opacity-50"
            title={t("Quick test model")}
          >
            <span className="material-symbols-outlined text-[16px]" style={isTesting ? { animation: "spin 1s linear infinite" } : undefined}>
              {isTesting ? "progress_activity" : "science"}
            </span>
            <span>{isTesting ? t("Testing...") : t("Test")}</span>
          </button>
        )}
        {onCustomTest && (
          <button
            type="button"
            onClick={onCustomTest}
            className="inline-flex size-7 items-center justify-center rounded-lg text-text-muted hover:text-primary hover:bg-black/[0.05] dark:hover:bg-white/[0.07] transition-colors cursor-pointer"
            title={t("Custom test")}
          >
            <span className="material-symbols-outlined text-[16px]">tune</span>
          </button>
        )}
        {onEdit && (
          <button
            type="button"
            onClick={onEdit}
            className="inline-flex size-7 items-center justify-center rounded-lg text-text-muted hover:text-primary hover:bg-black/[0.05] dark:hover:bg-white/[0.07] transition-colors cursor-pointer"
            title={t("Edit model")}
          >
            <span className="material-symbols-outlined text-[16px]">edit</span>
          </button>
        )}
        <button
          type="button"
          onClick={() => onCopy(displayModel, `model-${model.id}`)}
          className="inline-flex size-7 items-center justify-center rounded-lg text-text-muted hover:text-primary hover:bg-black/[0.05] dark:hover:bg-white/[0.07] transition-colors cursor-pointer"
          title={copied === `model-${model.id}` ? t("Copied") : t("Copy model ID")}
        >
          <span className="material-symbols-outlined text-[16px]">
            {copied === `model-${model.id}` ? "check" : "content_copy"}
          </span>
        </button>
        {isCustom ? (
          <button
            type="button"
            onClick={onDeleteAlias}
            className="inline-flex size-7 items-center justify-center rounded-lg text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer"
            title={t("Remove custom model")}
          >
            <span className="material-symbols-outlined text-[16px]">delete</span>
          </button>
        ) : onDisable ? (
          <button
            type="button"
            onClick={onDisable}
            className="inline-flex size-7 items-center justify-center rounded-lg text-text-muted hover:text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer"
            title={t("Disable this model")}
          >
            <span className="material-symbols-outlined text-[16px]">close</span>
          </button>
        ) : null}
      </div>

      {testResult && <ModelTestResponseDropdown result={testResult} />}
    </div>
  );
});

ModelRow.propTypes = {
  model: PropTypes.shape({
    id: PropTypes.string.isRequired,
    name: PropTypes.string,
  }).isRequired,
  fullModel: PropTypes.string.isRequired,
  alias: PropTypes.string,
  copied: PropTypes.string,
  onCopy: PropTypes.func.isRequired,
  testStatus: PropTypes.oneOf(["ok", "error"]),
  testResult: PropTypes.object,
  isCustom: PropTypes.bool,
  onDeleteAlias: PropTypes.func,
  onTest: PropTypes.func,
  onCustomTest: PropTypes.func,
  onEdit: PropTypes.func,
  isTesting: PropTypes.bool,
  onDisable: PropTypes.func,
  caps: PropTypes.object,
  thinkingSuffix: PropTypes.string,
  selected: PropTypes.bool,
  onToggleSelect: PropTypes.func,
};

export default ModelRow;
