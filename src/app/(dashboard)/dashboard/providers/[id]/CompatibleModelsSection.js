"use client";

import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import PropTypes from "prop-types";
import { Button, Checkbox, Pagination } from "@/shared/components";
import ModelTestResponseDropdown from "@/shared/components/ModelTestResponseDropdown";
import { useTranslate } from "@/i18n/useTranslate";
import { useNotificationStore } from "@/store/notificationStore";
import { dialog } from "@/store/dialogStore";
import { getProviderCustomModelRows } from "@/shared/utils/providerCustomModels";
import { MEDIA_GENERATOR_META } from "@/shared/constants/models";
import EditModelModal from "./EditModelModal";
import CustomModelTestModal from "./CustomModelTestModal";

const CompatibleModelRow = memo(function CompatibleModelRow({
  model,
  fullModel,
  copied,
  selected,
  onToggleSelect,
  onCopy,
  onDeleteAlias,
  onEdit,
  onTest,
  onCustomTest,
  testStatus,
  testResult,
  isTesting,
  t,
}) {
  const effectiveStatus = testStatus || (testResult ? (testResult.ok ? "ok" : "error") : undefined);
  const iconColor = effectiveStatus === "ok"
    ? "#22c55e"
    : effectiveStatus === "error"
    ? "#ef4444"
    : undefined;
  const mediaKinds = Array.isArray(model.mediaKinds) ? model.mediaKinds : [];
  const isMediaOnly = mediaKinds.length > 0 && model.chatEnabled === false;

  return (
    <div className={`list-virtual-item flex flex-col justify-between gap-2.5 p-3 rounded-xl border ${selected ? "border-primary/50 bg-primary/[0.04] ring-1 ring-primary/35" : effectiveStatus === "ok" ? "border-emerald-500/40 bg-emerald-500/[0.04]" : effectiveStatus === "error" ? "border-red-500/40 bg-red-500/[0.04]" : "border-border/70 bg-bg/60 hover:border-border"} transition-colors min-w-0`}>
      <div className="flex items-start gap-2.5 min-w-0">
        <div className="pt-0.5 shrink-0">
          <Checkbox checked={selected} onChange={onToggleSelect} aria-label={`Select ${model.id}`} />
        </div>
        <span
          className="material-symbols-outlined text-[18px] text-text-muted shrink-0 mt-0.5"
          style={iconColor ? { color: iconColor } : undefined}
        >
          {effectiveStatus === "ok" ? "check_circle" : effectiveStatus === "error" ? "cancel" : (isMediaOnly ? (MEDIA_GENERATOR_META[mediaKinds[0]]?.icon || "brush") : "smart_toy")}
        </span>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <p className="text-xs font-semibold text-text-main truncate">{model.name || model.id}</p>
            {model.alias && <span className="text-[10px] font-mono text-primary shrink-0">@{model.alias}</span>}
          </div>
          <code className="mt-0.5 block truncate text-[11px] text-text-muted font-mono" title={fullModel}>
            {fullModel}
          </code>
          {mediaKinds.length > 0 && (
            <div className="mt-1.5 flex flex-wrap items-center gap-1">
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
              {isMediaOnly && (
                <span className="inline-flex items-center rounded-md border border-border/70 bg-surface-2 px-1.5 py-0.5 text-[10px] font-medium text-text-muted">
                  {t("Media only")}
                </span>
              )}
            </div>
          )}
        </div>
      </div>
      <div className="flex items-center justify-end gap-1 pt-2 border-t border-border/40">
        {onTest && (
          <button
            type="button"
            onClick={onTest}
            disabled={isTesting}
            className="inline-flex h-7 items-center gap-1 rounded-lg px-2 text-[11px] font-medium text-text-muted hover:text-primary hover:bg-black/[0.05] dark:hover:bg-white/[0.07] transition-colors cursor-pointer disabled:opacity-50"
            title={t("Quick test model")}
          >
            <span className="material-symbols-outlined text-[15px]" style={isTesting ? { animation: "spin 1s linear infinite" } : undefined}>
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
            <span className="material-symbols-outlined text-[15px]">tune</span>
          </button>
        )}
        <button
          type="button"
          onClick={onEdit}
          className="inline-flex size-7 items-center justify-center rounded-lg text-text-muted hover:text-primary hover:bg-black/[0.05] dark:hover:bg-white/[0.07] transition-colors cursor-pointer"
          title={t("Edit model")}
        >
          <span className="material-symbols-outlined text-[15px]">edit</span>
        </button>
        <button
          type="button"
          onClick={() => onCopy(fullModel, `model-${model.id}`)}
          className="inline-flex size-7 items-center justify-center rounded-lg text-text-muted hover:text-primary hover:bg-black/[0.05] dark:hover:bg-white/[0.07] transition-colors cursor-pointer"
          title={copied === `model-${model.id}` ? t("Copied") : t("Copy model ID")}
        >
          <span className="material-symbols-outlined text-[15px]">
            {copied === `model-${model.id}` ? "check" : "content_copy"}
          </span>
        </button>
        <button
          type="button"
          onClick={onDeleteAlias}
          className="inline-flex size-7 items-center justify-center rounded-lg text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer"
          title={t("Remove model")}
        >
          <span className="material-symbols-outlined text-[15px]">delete</span>
        </button>
      </div>
      {testResult && <ModelTestResponseDropdown result={testResult} />}
    </div>
  );
});

export default function CompatibleModelsSection({
  providerStorageAlias,
  providerDisplayAlias,
  modelAliases,
  customModels,
  copied,
  onCopy,
  onSetAlias,
  onDeleteAlias,
  onAddCustomModel,
  onUpdateCustomModel,
  onDeleteCustomModel,
  connections,
  isAnthropic,
}) {
  const { t } = useTranslate();
  const notify = useNotificationStore();
  const [newModel, setNewModel] = useState("");
  const [adding, setAdding] = useState(false);
  const [importing, setImporting] = useState(false);
  const [testingModelIds, setTestingModelIds] = useState(() => new Set());
  const [modelTestResults, setModelTestResults] = useState({});
  const [searchQuery, setSearchQuery] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(24);
  const [selectedIds, setSelectedIds] = useState([]);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [editingModel, setEditingModel] = useState(null);
  const [customTestModel, setCustomTestModel] = useState(null);
  const anchorRef = useRef(null);

  const allModels = useMemo(() => getProviderCustomModelRows({
    customModels,
    modelAliases,
    providerAlias: providerStorageAlias,
    type: "llm",
  }), [customModels, modelAliases, providerStorageAlias]);

  const modelById = useMemo(() => new Map(allModels.map((m) => [m.id, m])), [allModels]);

  const filteredModels = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return allModels;
    return allModels.filter((m) =>
      String(m.id || "").toLowerCase().includes(q) ||
      String(m.name || "").toLowerCase().includes(q) ||
      String(m.alias || "").toLowerCase().includes(q) ||
      (Array.isArray(m.mediaKinds) && m.mediaKinds.some((k) => k.toLowerCase().includes(q)))
    );
  }, [allModels, searchQuery]);

  const totalPages = Math.max(1, Math.ceil(filteredModels.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginatedModels = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredModels.slice(start, start + pageSize);
  }, [filteredModels, safePage, pageSize]);

  useEffect(() => { setPage(1); }, [searchQuery, pageSize]);
  useEffect(() => {
    setSelectedIds((prev) => prev.filter((id) => allModels.some((m) => m.id === id)));
  }, [allModels]);

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const pageAllSelected = paginatedModels.length > 0 && paginatedModels.every((m) => selectedSet.has(m.id));
  const allFilteredSelected = filteredModels.length > 0 && filteredModels.every((m) => selectedSet.has(m.id));

  const handleToggleSelect = useCallback((modelId, event) => {
    const shiftKey = event?.nativeEvent?.shiftKey === true;
    setSelectedIds((prev) => {
      if (shiftKey && anchorRef.current) {
        const idxA = filteredModels.findIndex((m) => m.id === anchorRef.current);
        const idxB = filteredModels.findIndex((m) => m.id === modelId);
        if (idxA !== -1 && idxB !== -1) {
          const [start, end] = idxA < idxB ? [idxA, idxB] : [idxB, idxA];
          const rangeIds = filteredModels.slice(start, end + 1).map((m) => m.id);
          return Array.from(new Set([...prev, ...rangeIds]));
        }
      }
      return prev.includes(modelId) ? prev.filter((id) => id !== modelId) : [...prev, modelId];
    });
    anchorRef.current = modelId;
  }, [filteredModels]);

  const toggleSelectPage = () => {
    if (pageAllSelected) {
      const pageSet = new Set(paginatedModels.map((m) => m.id));
      setSelectedIds((prev) => prev.filter((id) => !pageSet.has(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...paginatedModels.map((m) => m.id)])));
    }
  };

  const toggleSelectAllFiltered = () => {
    setSelectedIds(allFilteredSelected ? [] : filteredModels.map((m) => m.id));
  };

  const handleTestModel = useCallback(async (modelId) => {
    setTestingModelIds((prev) => new Set(prev).add(modelId));
    const start = Date.now();
    const meta = modelById.get(modelId);
    const kind = meta && meta.chatEnabled === false && Array.isArray(meta.mediaKinds) && meta.mediaKinds.length > 0
      ? meta.mediaKinds[0]
      : "llm";
    try {
      const res = await fetch("/api/models/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model: `${providerStorageAlias}/${modelId}`, kind }),
      });
      const data = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }));
      const entry = {
        ...data,
        ok: data?.ok === true,
        status: data?.status || res.status,
        latencyMs: data?.latencyMs ?? (Date.now() - start),
        testedAt: Date.now(),
      };
      setModelTestResults((prev) => ({ ...prev, [modelId]: entry }));
    } catch (err) {
      const message = err?.message || "Network error";
      setModelTestResults((prev) => ({
        ...prev,
        [modelId]: {
          ok: false,
          status: 0,
          latencyMs: Date.now() - start,
          error: message,
          rawResponse: message,
          testedAt: Date.now(),
        },
      }));
    } finally {
      setTestingModelIds((prev) => {
        const next = new Set(prev);
        next.delete(modelId);
        return next;
      });
    }
  }, [providerStorageAlias, modelById]);

  const handleBulkTest = async () => {
    if (selectedIds.length === 0 || bulkBusy) return;
    setBulkBusy(true);
    try {
      const queue = [...selectedIds];
      await Promise.all(
        Array.from({ length: Math.min(4, queue.length) }, async () => {
          while (queue.length > 0) {
            const id = queue.shift();
            if (id) await handleTestModel(id);
          }
        })
      );
    } finally {
      setBulkBusy(false);
    }
  };

  const handleBulkDelete = async () => {
    if (selectedIds.length === 0 || bulkBusy) return;
    const ok = await dialog.confirm({
      title: t("Remove Selected Models"),
      message: t("Remove {count} selected model(s)?", { count: selectedIds.length }),
      confirmText: t("Delete"),
      variant: "danger",
    });
    if (!ok) return;
    setBulkBusy(true);
    try {
      const targets = allModels.filter((m) => selectedSet.has(m.id));
      for (const m of targets) {
        if (m.source === "custom") await onDeleteCustomModel(m.id);
        else if (m.alias) await onDeleteAlias(m.alias);
      }
      setSelectedIds([]);
      notify.success(t("Removed {count} model(s)", { count: targets.length }));
    } finally {
      setBulkBusy(false);
    }
  };

  const handleBulkCopy = () => {
    const text = selectedIds.map((id) => `${providerDisplayAlias}/${id}`).join("\n");
    onCopy(text, "bulk-models");
    notify.success(t("Copied {count} model IDs", { count: selectedIds.length }));
  };

  const handleSaveEdit = async (payload) => {
    if (onUpdateCustomModel) {
      await onUpdateCustomModel(payload);
      return;
    }
    if (payload.originalId !== payload.id) {
      await onDeleteCustomModel(payload.originalId);
      await onAddCustomModel(payload.id);
    }
    if (payload.originalAlias && payload.originalAlias !== payload.alias) {
      await onDeleteAlias(payload.originalAlias);
    }
    if (payload.alias && onSetAlias) {
      await onSetAlias(payload.id, payload.alias, providerStorageAlias);
    }
    notify.success(t("Model updated"));
  };

  const handleAdd = async () => {
    if (!newModel.trim() || adding) return;
    const modelId = newModel.trim();
    if (allModels.some((model) => model.id === modelId)) {
      notify.warning(t("Model already exists for this provider."));
      return;
    }

    setAdding(true);
    try {
      await onAddCustomModel(modelId);
      setNewModel("");
    } catch (error) {
      console.log("Error adding model:", error);
    } finally {
      setAdding(false);
    }
  };

  const handleImport = async () => {
    if (importing) return;
    const activeConnection = connections.find((conn) => conn.isActive !== false);
    if (!activeConnection) return;

    setImporting(true);
    try {
      const res = await fetch(`/api/providers/${activeConnection.id}/models`);
      const data = await res.json();
      if (!res.ok) {
        await dialog.alert({ title: t("Error"), message: data.error || t("Failed to import models"), variant: "danger" });
        return;
      }
      const models = data.models || [];
      if (models.length === 0) {
        notify.warning(t("No models returned from /models."));
        return;
      }
      let importedCount = 0;
      for (const model of models) {
        const modelId = model.id || model.name || model.model;
        if (!modelId) continue;
        if (allModels.some((entry) => entry.id === modelId)) continue;
        await onAddCustomModel(modelId);
        importedCount += 1;
      }
      if (importedCount === 0) {
        notify.info(t("No new models were added."));
      } else {
        notify.success(t("Imported {count} model(s)", { count: importedCount }));
      }
    } catch (error) {
      console.log("Error importing models:", error);
      notify.error(t("Failed to import models"));
    } finally {
      setImporting(false);
    }
  };

  const canImport = connections.some((conn) => conn.isActive !== false);

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-text-muted">
        {isAnthropic
          ? t("Add Anthropic-compatible models manually or import them from the /models endpoint.")
          : t("Add OpenAI-compatible models manually or import them from the /models endpoint.")}
      </p>

      <div className="flex items-end gap-2 flex-wrap">
        <div className="w-full sm:w-auto sm:flex-1 sm:min-w-[240px] min-w-0">
          <label htmlFor="new-compatible-model-input" className="text-xs text-text-muted mb-1 block">{t("Model ID")}</label>
          <input
            id="new-compatible-model-input"
            type="text"
            value={newModel}
            onChange={(e) => setNewModel(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleAdd()}
            placeholder={isAnthropic ? "claude-3-opus-20240229" : "gpt-4o"}
            className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:border-primary"
          />
        </div>
        <Button size="sm" icon="add" onClick={handleAdd} disabled={!newModel.trim() || adding}>
          {adding ? t("Adding...") : t("Add")}
        </Button>
        <Button size="sm" variant="secondary" icon="download" onClick={handleImport} disabled={!canImport || importing}>
          {importing ? t("Importing...") : t("Import from /models")}
        </Button>
      </div>

      {!canImport && (
        <p className="text-xs text-text-muted">
          {t("Add a connection to enable importing models.")}
        </p>
      )}

      {allModels.length > 0 && (
        <>
          <div className="flex flex-wrap items-center gap-3 border-b border-border/45 pb-2.5">
            <div className="relative flex-1 min-w-[200px] max-w-xs">
              <span className="material-symbols-outlined pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[16px] text-text-muted">search</span>
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t("Search models...")}
                className="w-full h-8 pl-8 pr-7 text-xs glass-input rounded-lg focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-main cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[14px]">close</span>
                </button>
              )}
            </div>

            <label className="flex cursor-pointer items-center gap-1.5 text-xs text-text-muted hover:text-primary select-none">
              <Checkbox checked={pageAllSelected} onChange={toggleSelectPage} disabled={bulkBusy} />
              <span>{t("Select page")} ({paginatedModels.length})</span>
            </label>

            {filteredModels.length > paginatedModels.length && (
              <label className="flex cursor-pointer items-center gap-1.5 text-xs text-text-muted hover:text-primary select-none">
                <Checkbox checked={allFilteredSelected} onChange={toggleSelectAllFiltered} disabled={bulkBusy} />
                <span>{t("Select all")} ({filteredModels.length})</span>
              </label>
            )}
          </div>

          {selectedIds.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-primary/30 bg-primary/5 px-3 py-2">
              <span className="text-xs font-semibold text-primary">{selectedIds.length} {t("selected")}</span>
              <div className="ml-auto flex flex-wrap items-center gap-1.5">
                {connections.length > 0 && (
                  <Button size="xs" variant="secondary" icon="science" onClick={handleBulkTest} disabled={bulkBusy}>
                    {t("Test Selected")}
                  </Button>
                )}
                <Button size="xs" variant="secondary" icon="content_copy" onClick={handleBulkCopy} disabled={bulkBusy}>
                  {t("Copy IDs")}
                </Button>
                <Button size="xs" variant="danger" icon="delete" onClick={handleBulkDelete} disabled={bulkBusy}>
                  {t("Delete")}
                </Button>
                <Button size="xs" variant="ghost" onClick={() => setSelectedIds([])} disabled={bulkBusy}>
                  {t("Clear")}
                </Button>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 items-start gap-2.5">
            {paginatedModels.map((entry) => (
              <CompatibleModelRow
                key={`${entry.source}-${providerStorageAlias}/${entry.id}`}
                model={entry}
                fullModel={`${providerDisplayAlias}/${entry.id}`}
                copied={copied}
                selected={selectedSet.has(entry.id)}
                onToggleSelect={(e) => handleToggleSelect(entry.id, e)}
                onCopy={onCopy}
                onEdit={() => setEditingModel({ ...entry, isCustom: true, type: "llm" })}
                onDeleteAlias={() => entry.source === "custom" ? onDeleteCustomModel(entry.id) : onDeleteAlias(entry.alias)}
                onTest={connections.length > 0 ? () => handleTestModel(entry.id) : undefined}
                onCustomTest={connections.length > 0 ? () => setCustomTestModel(entry) : undefined}
                testStatus={modelTestResults[entry.id] ? (modelTestResults[entry.id].ok ? "ok" : "error") : undefined}
                testResult={modelTestResults[entry.id]}
                isTesting={testingModelIds.has(entry.id)}
                t={t}
              />
            ))}
          </div>

          <Pagination
            currentPage={safePage}
            pageSize={pageSize}
            totalItems={filteredModels.length}
            onPageChange={setPage}
            onPageSizeChange={setPageSize}
            pageSizeOptions={[12, 24, 50, 100]}
            className="border-t border-border/40"
          />
        </>
      )}

      <EditModelModal
        isOpen={!!editingModel}
        model={editingModel}
        providerAlias={providerStorageAlias}
        providerDisplayAlias={providerDisplayAlias}
        onSave={handleSaveEdit}
        onClose={() => setEditingModel(null)}
      />

      <CustomModelTestModal
        isOpen={!!customTestModel}
        modelTarget={customTestModel ? `${providerStorageAlias}/${customTestModel.id}` : ""}
        modelLabel={customTestModel ? `${providerDisplayAlias}/${customTestModel.id}` : ""}
        connections={connections}
        onResult={(entry) => {
          if (customTestModel) {
            setModelTestResults((prev) => ({ ...prev, [customTestModel.id]: entry }));
          }
        }}
        onClose={() => setCustomTestModel(null)}
      />
    </div>
  );
}

CompatibleModelsSection.propTypes = {
  providerStorageAlias: PropTypes.string.isRequired,
  providerDisplayAlias: PropTypes.string.isRequired,
  modelAliases: PropTypes.object.isRequired,
  customModels: PropTypes.arrayOf(PropTypes.object),
  copied: PropTypes.string,
  onCopy: PropTypes.func.isRequired,
  onSetAlias: PropTypes.func,
  onDeleteAlias: PropTypes.func.isRequired,
  onAddCustomModel: PropTypes.func.isRequired,
  onUpdateCustomModel: PropTypes.func,
  onDeleteCustomModel: PropTypes.func.isRequired,
  connections: PropTypes.arrayOf(PropTypes.shape({
    id: PropTypes.string,
    isActive: PropTypes.bool,
  })).isRequired,
  isAnthropic: PropTypes.bool,
};
