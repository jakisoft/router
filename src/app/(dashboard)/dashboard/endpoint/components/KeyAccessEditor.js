"use client";

import { useMemo } from "react";
import PropTypes from "prop-types";
import TagMultiSelect from "./TagMultiSelect";

export default function KeyAccessEditor({
  value,
  onChange,
  accessOptions = { prefixes: [], modelsByPrefix: {}, allModels: [] },
  loading = false,
}) {
  const prefixMode = value?.prefixMode || "all";
  const prefixes = value?.prefixes || [];
  const modelMode = value?.modelMode || "all";
  const models = value?.models || [];

  const prefixSelectOptions = useMemo(() => {
    return (accessOptions?.prefixes || []).map((p) => ({
      value: p.value,
      label: p.value,
      sublabel: p.label !== p.value ? p.label : "",
      badge: p.kind === "combo" ? "combo" : p.kind === "node" ? "node" : "provider",
      meta: `${p.modelCount} models`,
    }));
  }, [accessOptions]);

  const availableModels = useMemo(() => {
    const modelsByPrefix = accessOptions?.modelsByPrefix || {};
    if (prefixMode === "custom") {
      if (prefixes.length === 0) return [];
      const list = [];
      const seen = new Set();
      const lowerKeys = new Map(
        Object.keys(modelsByPrefix).map((k) => [k.toLowerCase(), k])
      );
      for (const p of prefixes) {
        const matchedKey = lowerKeys.get(String(p).toLowerCase());
        const items = matchedKey ? modelsByPrefix[matchedKey] || [] : [];
        for (const m of items) {
          const mk = String(m.value).toLowerCase();
          if (seen.has(mk)) continue;
          seen.add(mk);
          list.push(m);
        }
      }
      return list;
    }
    return accessOptions?.allModels || [];
  }, [accessOptions, prefixMode, prefixes]);

  const modelSelectOptions = useMemo(() => {
    return availableModels.map((m) => ({
      value: m.value,
      label: m.value,
      sublabel: m.label !== m.value ? m.label : "",
      badge: m.prefix,
      meta: m.kind && m.kind !== "llm" ? m.kind : "",
    }));
  }, [availableModels]);

  const emit = (next) => {
    const pMode = next.prefixMode ?? prefixMode;
    const pList = pMode === "custom" ? (next.prefixes ?? prefixes) : [];
    const mMode = next.modelMode ?? modelMode;
    const mList = mMode === "custom" ? (next.models ?? models) : [];
    onChange({
      prefixMode: pMode,
      prefixes: pList,
      modelMode: mMode,
      models: mList,
      restricted: pMode === "custom" || mMode === "custom",
    });
  };

  const handlePrefixesChange = (nextPrefixes) => {
    let nextModels = models;
    if (modelMode === "custom" && nextPrefixes.length > 0) {
      const allowedSet = new Set(nextPrefixes.map((p) => String(p).toLowerCase()));
      nextModels = models.filter((m) => {
        if (!m.includes("/")) return allowedSet.has("combo");
        const mp = m.slice(0, m.indexOf("/")).toLowerCase();
        return allowedSet.has(mp);
      });
    }
    emit({ prefixes: nextPrefixes, models: nextModels });
  };

  const isEmptySelectionWarning =
    (prefixMode === "custom" && prefixes.length === 0) ||
    (modelMode === "custom" && models.length === 0);

  return (
    <div className="flex flex-col gap-4 rounded-2xl glass-subcard p-4 sm:p-5">
      <div className="flex items-center justify-between gap-3 pb-3 border-b border-border/50">
        <div>
          <p className="text-xs font-semibold text-text-main uppercase tracking-wider">
            Access Scope (Optional)
          </p>
          <p className="text-xs text-text-muted mt-1">
            Leave on All for full access, or restrict by specific prefixes and models
          </p>
        </div>
        {(prefixMode === "custom" || modelMode === "custom") && (
          <button
            type="button"
            onClick={() => emit({ prefixMode: "all", prefixes: [], modelMode: "all", models: [] })}
            className="px-2.5 py-1 rounded-lg glass-pill text-xs font-medium text-primary hover:border-primary/35 cursor-pointer shrink-0"
          >
            Reset to All
          </button>
        )}
      </div>

      <TagMultiSelect
        label="Allowed Prefixes"
        description={
          prefixMode === "all"
            ? "All available prefixes are allowed"
            : "Only selected prefixes can be accessed by this key"
        }
        mode={prefixMode}
        onModeChange={(nextMode) => emit({ prefixMode: nextMode })}
        allLabel="All"
        customLabel="Custom"
        selected={prefixes}
        onChange={handlePrefixesChange}
        options={prefixSelectOptions}
        placeholder="Pick prefixes or type custom prefix..."
        emptyMessage="No prefixes found. Type a prefix and press Enter."
        allowManual={true}
        loading={loading}
      />

      <div className="pt-2 border-t border-border/50">
        <TagMultiSelect
          label="Allowed Models"
          description={
            modelMode === "all"
              ? prefixMode === "custom"
                ? "All models within the selected prefixes are allowed"
                : "All models across all prefixes are allowed"
              : prefixMode === "custom"
                ? "Choose specific models available in the selected prefixes"
                : "Choose specific models or combos allowed for this key"
          }
          mode={modelMode}
          onModeChange={(nextMode) => emit({ modelMode: nextMode })}
          allLabel="All"
          customLabel="Custom"
          selected={models}
          onChange={(nextModels) => emit({ models: nextModels })}
          options={modelSelectOptions}
          placeholder={
            prefixMode === "custom" && prefixes.length === 0
              ? "Select at least one prefix first..."
              : "Pick models or type prefix/model..."
          }
          emptyMessage={
            prefixMode === "custom" && prefixes.length === 0
              ? "Select one or more prefixes above first"
              : "No models found. Type prefix/model and press Enter."
          }
          allowManual={true}
          loading={loading}
        />
      </div>

      {isEmptySelectionWarning && (
        <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-600 dark:text-amber-400">
          Custom mode is active with no tags selected — this key will not be able to call any model until you add at least one tag.
        </div>
      )}
    </div>
  );
}

KeyAccessEditor.propTypes = {
  value: PropTypes.shape({
    prefixMode: PropTypes.oneOf(["all", "custom"]),
    prefixes: PropTypes.arrayOf(PropTypes.string),
    modelMode: PropTypes.oneOf(["all", "custom"]),
    models: PropTypes.arrayOf(PropTypes.string),
  }),
  onChange: PropTypes.func.isRequired,
  accessOptions: PropTypes.shape({
    prefixes: PropTypes.array,
    modelsByPrefix: PropTypes.object,
    allModels: PropTypes.array,
  }),
  loading: PropTypes.bool,
};
