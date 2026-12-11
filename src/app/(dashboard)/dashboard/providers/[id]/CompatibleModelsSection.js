"use client";

import { useState } from "react";
import PropTypes from "prop-types";
import { Button } from "@/shared/components";
import ModelTestResponseDropdown from "@/shared/components/ModelTestResponseDropdown";
import { translate } from "@/i18n/runtime";
import { getProviderCustomModelRows } from "@/shared/utils/providerCustomModels";

function CompatibleModelRow({ modelId, fullModel, copied, onCopy, onDeleteAlias, onTest, testStatus, testResult, isTesting }) {
  const effectiveStatus = testStatus || (testResult ? (testResult.ok ? "ok" : "error") : undefined);
  const iconColor = effectiveStatus === "ok"
    ? "#22c55e"
    : effectiveStatus === "error"
    ? "#ef4444"
    : undefined;

  return (
    <div className={`flex flex-col justify-between gap-2.5 p-3 rounded-xl border ${effectiveStatus === "ok" ? "border-emerald-500/40 bg-emerald-500/[0.04]" : effectiveStatus === "error" ? "border-red-500/40 bg-red-500/[0.04]" : "border-border/70 bg-bg/60 hover:border-border"} transition-colors min-w-0`}>
      <div className="flex items-start gap-2.5 min-w-0">
        <span
          className="material-symbols-outlined text-[18px] text-text-muted shrink-0 mt-0.5"
          style={iconColor ? { color: iconColor } : undefined}
        >
          {effectiveStatus === "ok" ? "check_circle" : effectiveStatus === "error" ? "cancel" : "smart_toy"}
        </span>
        <div className="flex-1 min-w-0">
          <p className="text-xs font-semibold text-text-main truncate">{modelId}</p>
          <code className="mt-1 block truncate text-[11px] text-text-muted font-mono bg-surface-2/80 border border-border/50 px-2 py-0.5 rounded-lg" title={fullModel}>
            {fullModel}
          </code>
        </div>
      </div>
      <div className="flex items-center justify-end gap-1.5 pt-2 border-t border-border/40">
        {onTest && (
          <button
            onClick={onTest}
            disabled={isTesting}
            className="inline-flex h-7 items-center gap-1 rounded-lg border border-border/70 bg-surface px-2 text-[11px] font-medium text-text-muted hover:text-primary hover:bg-surface-2 transition-colors cursor-pointer disabled:opacity-50"
            title={translate("Test model")}
          >
            <span className="material-symbols-outlined text-[14px]" style={isTesting ? { animation: "spin 1s linear infinite" } : undefined}>
              {isTesting ? "progress_activity" : "science"}
            </span>
            <span>{isTesting ? translate("Testing...") : translate("Test")}</span>
          </button>
        )}
        <button
          onClick={() => onCopy(fullModel, `model-${modelId}`)}
          className="inline-flex h-7 items-center gap-1 rounded-lg border border-border/70 bg-surface px-2 text-[11px] font-medium text-text-muted hover:text-primary hover:bg-surface-2 transition-colors cursor-pointer"
          title={translate("Copy model ID")}
        >
          <span className="material-symbols-outlined text-[14px]">
            {copied === `model-${modelId}` ? "check" : "content_copy"}
          </span>
          <span>{copied === `model-${modelId}` ? translate("Copied") : translate("Copy")}</span>
        </button>
        <button
          onClick={onDeleteAlias}
          className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-red-500/20 bg-red-500/10 text-red-500 hover:bg-red-500/20 transition-colors cursor-pointer"
          title={translate("Remove model")}
        >
          <span className="material-symbols-outlined text-[14px]">delete</span>
        </button>
      </div>
      {testResult && <ModelTestResponseDropdown result={testResult} />}
    </div>
  );
}

export default function CompatibleModelsSection({ providerStorageAlias, providerDisplayAlias, modelAliases, customModels, copied, onCopy, onDeleteAlias, onAddCustomModel, onDeleteCustomModel, connections, isAnthropic }) {
  const [newModel, setNewModel] = useState("");
  const [adding, setAdding] = useState(false);
  const [importing, setImporting] = useState(false);
  const [testingModelIds, setTestingModelIds] = useState(new Set());
  const [modelTestResults, setModelTestResults] = useState({});

  const handleTestModel = async (modelId) => {
    if (testingModelIds.has(modelId)) return;
    setTestingModelIds((prev) => new Set(prev).add(modelId));
    const start = Date.now();
    try {
      const res = await fetch("/api/models/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model: `${providerStorageAlias}/${modelId}` }),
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
  };

  const allModels = getProviderCustomModelRows({
    customModels,
    modelAliases,
    providerAlias: providerStorageAlias,
    type: "llm",
  });

  const handleAdd = async () => {
    if (!newModel.trim() || adding) return;
    const modelId = newModel.trim();
    if (allModels.some((model) => model.id === modelId)) {
      alert("Model already exists for this provider.");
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
        alert(data.error || "Failed to import models");
        return;
      }
      const models = data.models || [];
      if (models.length === 0) {
        alert("No models returned from /models.");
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
        alert("No new models were added.");
      }
    } catch (error) {
      console.log("Error importing models:", error);
    } finally {
      setImporting(false);
    }
  };

  const canImport = connections.some((conn) => conn.isActive !== false);

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-text-muted">
        Add {isAnthropic ? "Anthropic" : "OpenAI"}-compatible models manually or import them from the /models endpoint.
      </p>

      <div className="flex items-end gap-2 flex-wrap">
        <div className="w-full sm:w-auto sm:flex-1 sm:min-w-[240px] min-w-0">
          <label htmlFor="new-compatible-model-input" className="text-xs text-text-muted mb-1 block">Model ID</label>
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
          {adding ? "Adding..." : "Add"}
        </Button>
        <Button size="sm" variant="secondary" icon="download" onClick={handleImport} disabled={!canImport || importing}>
          {importing ? "Importing..." : "Import from /models"}
        </Button>
      </div>

      {!canImport && (
        <p className="text-xs text-text-muted">
          Add a connection to enable importing models.
        </p>
      )}

      {allModels.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 items-start gap-2.5">
          {allModels.map(({ id, alias, source }) => (
            <CompatibleModelRow
              key={`${source}-${providerStorageAlias}/${id}`}
              modelId={id}
              fullModel={`${providerDisplayAlias}/${id}`}
              copied={copied}
              onCopy={onCopy}
              onDeleteAlias={() => source === "custom" ? onDeleteCustomModel(id) : onDeleteAlias(alias)}
              onTest={connections.length > 0 ? () => handleTestModel(id) : undefined}
              testStatus={modelTestResults[id] ? (modelTestResults[id].ok ? "ok" : "error") : undefined}
              testResult={modelTestResults[id]}
              isTesting={testingModelIds.has(id)}
            />
          ))}
        </div>
      )}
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
  onDeleteAlias: PropTypes.func.isRequired,
  onAddCustomModel: PropTypes.func.isRequired,
  onDeleteCustomModel: PropTypes.func.isRequired,
  connections: PropTypes.arrayOf(PropTypes.shape({
    id: PropTypes.string,
    isActive: PropTypes.bool,
  })).isRequired,
  isAnthropic: PropTypes.bool,
};
