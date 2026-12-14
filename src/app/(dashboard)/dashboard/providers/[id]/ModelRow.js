import PropTypes from "prop-types";
import { CapacityBadges } from "@/shared/components";
import ModelTestResponseDropdown from "@/shared/components/ModelTestResponseDropdown";
import { translate } from "@/i18n/runtime";

export default function ModelRow({ model, fullModel, alias, copied, onCopy, testStatus, testResult, isCustom, isFree, onDeleteAlias, onTest, isTesting, onDisable, caps, thinkingSuffix }) {
  const displayModel = thinkingSuffix ? `${fullModel}(${thinkingSuffix})` : fullModel;
  const effectiveStatus = testStatus || (testResult ? (testResult.ok ? "ok" : "error") : undefined);
  const statusRing = effectiveStatus === "ok"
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
    <div className={`group flex min-w-0 flex-col justify-between gap-2.5 rounded-2xl glass-subcard p-3.5 transition-all ${statusRing}`}>
      <div className="flex min-w-0 items-start justify-between gap-2">
        <div className="flex min-w-0 flex-1 items-start gap-2.5">
          <div className="size-7 rounded-xl glass-pill flex items-center justify-center shrink-0 mt-0.5">
            <span
              className="material-symbols-outlined text-[16px] text-text-muted"
              style={iconColor ? { color: iconColor } : undefined}
            >
              {effectiveStatus === "ok" ? "check_circle" : effectiveStatus === "error" ? "cancel" : "smart_toy"}
            </span>
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <code className="w-full truncate rounded-xl glass-input px-2.5 py-1 font-mono text-xs text-text-main" title={displayModel}>
              {displayModel}
            </code>
            <div className="flex min-w-0 items-center justify-between gap-1.5 px-0.5">
              {model.name ? (
                <span className="truncate text-[11px] text-text-muted" title={model.name}>{model.name}</span>
              ) : <span />}
              <CapacityBadges caps={caps} colorOverride="text-text-muted/75" size={12} />
            </div>
          </div>
        </div>
      </div>

      <div className="flex items-center justify-end gap-1.5 pt-2 border-t border-border/45">
        {onTest && (
          <button
            type="button"
            onClick={onTest}
            disabled={isTesting}
            className="inline-flex h-7 items-center gap-1 rounded-xl glass-pill hover:border-primary/35 px-2.5 text-[11px] font-medium text-text-muted hover:text-primary transition-all cursor-pointer disabled:opacity-50"
            title={translate("Test model")}
          >
            <span className="material-symbols-outlined text-[15px]" style={isTesting ? { animation: "spin 1s linear infinite" } : undefined}>
              {isTesting ? "progress_activity" : "science"}
            </span>
            <span>{isTesting ? translate("Testing...") : translate("Test")}</span>
          </button>
        )}
        <button
          type="button"
          onClick={() => onCopy(displayModel, `model-${model.id}`)}
          className="inline-flex h-7 items-center gap-1 rounded-xl glass-pill hover:border-primary/35 px-2.5 text-[11px] font-medium text-text-muted hover:text-primary transition-all cursor-pointer"
          title={translate("Copy model ID")}
        >
          <span className="material-symbols-outlined text-[15px]">
            {copied === `model-${model.id}` ? "check" : "content_copy"}
          </span>
          <span>{copied === `model-${model.id}` ? translate("Copied") : translate("Copy")}</span>
        </button>
        {isCustom ? (
          <button
            type="button"
            onClick={onDeleteAlias}
            className="inline-flex h-7 w-7 items-center justify-center rounded-xl border border-rose-500/20 bg-rose-500/10 text-rose-500 hover:bg-rose-500/20 transition-colors cursor-pointer"
            title={translate("Remove custom model")}
          >
            <span className="material-symbols-outlined text-[15px]">close</span>
          </button>
        ) : onDisable ? (
          <button
            type="button"
            onClick={onDisable}
            className="inline-flex h-7 w-7 items-center justify-center rounded-xl glass-pill text-text-muted hover:border-rose-500/30 hover:bg-rose-500/10 hover:text-rose-500 transition-colors cursor-pointer"
            title={translate("Disable this model")}
          >
            <span className="material-symbols-outlined text-[15px]">close</span>
          </button>
        ) : null}
      </div>

      {testResult && <ModelTestResponseDropdown result={testResult} />}
    </div>
  );
}

ModelRow.propTypes = {
  model: PropTypes.shape({
    id: PropTypes.string.isRequired,
  }).isRequired,
  fullModel: PropTypes.string.isRequired,
  alias: PropTypes.string,
  copied: PropTypes.string,
  onCopy: PropTypes.func.isRequired,
  testStatus: PropTypes.oneOf(["ok", "error"]),
  testResult: PropTypes.object,
  isCustom: PropTypes.bool,
  isFree: PropTypes.bool,
  onDeleteAlias: PropTypes.func,
  onTest: PropTypes.func,
  isTesting: PropTypes.bool,
  onDisable: PropTypes.func,
  caps: PropTypes.object,
  thinkingSuffix: PropTypes.string,
};
