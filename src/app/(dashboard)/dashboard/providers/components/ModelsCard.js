"use client";

import { applyQoderModelNames } from "@/shared/utils/providerCustomModels";

import { useState, useCallback, useEffect } from "react";
import PropTypes from "prop-types";
import { Card, Button, Modal } from "@/shared/components";
import { getModelsByProviderId, getModelKind, modelSupportsMediaKind, sanitizeMediaKinds } from "@/shared/constants/models";
import { getProviderAlias, isOpenAICompatibleProvider } from "@/shared/constants/providers";
import { useCopyToClipboard } from "@/shared/hooks/useCopyToClipboard";
import ModelTestResponseDropdown from "@/shared/components/ModelTestResponseDropdown";
import { translate } from "@/i18n/runtime";
import { CheckCircle2, XCircle, Bot, FlaskConical, Check, Copy, X, Plus } from "lucide-react";

export function ModelRow({ model, fullModel, copied, onCopy, testStatus, testResult, isCustom, isFree, onDeleteAlias, onTest, isTesting }) {
  const effectiveStatus = testStatus || (testResult ? (testResult.ok ? "ok" : "error") : undefined);

  return (
    <div className={`group flex min-w-0 flex-col justify-between gap-2.5 rounded-xl border px-3 py-2.5 transition-colors ${effectiveStatus === "ok" ? "border-emerald-500/40 bg-emerald-500/[0.04]" : effectiveStatus === "error" ? "border-red-500/40 bg-red-500/[0.04]" : "border-border/70 bg-bg/60 hover:border-border"}`}>
      <div className="flex items-start gap-2 min-w-0">
        {effectiveStatus === "ok" ? (
          <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
        ) : effectiveStatus === "error" ? (
          <XCircle className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
        ) : (
          <Bot className="w-4 h-4 text-text-muted shrink-0 mt-0.5" />
        )}
        <div className="flex flex-col gap-0.5 min-w-0 flex-1">
          <code className="text-xs text-text-main font-mono bg-surface-2/80 border border-border/50 px-2 py-0.5 rounded-lg truncate" title={fullModel}>{fullModel}</code>
          {model.name && <span className="text-[11px] text-text-muted pl-0.5 truncate">{model.name}</span>}
        </div>
      </div>
      <div className="flex items-center justify-end gap-1.5 pt-2 border-t border-border/40">
        {isFree && <span className="mr-auto text-[10px] font-bold text-emerald-500 bg-emerald-500/10 px-1.5 py-0.5 rounded">FREE</span>}
        {onTest && (
          <button onClick={onTest} disabled={isTesting} title={translate("Test model")} className="inline-flex h-7 items-center gap-1 rounded-lg border border-border/70 bg-surface px-2 text-[11px] font-medium text-text-muted hover:text-primary hover:bg-surface-2 transition-colors cursor-pointer disabled:opacity-50">
            <FlaskConical className={`w-3.5 h-3.5 ${isTesting ? "animate-spin" : ""}`} />
            <span>{isTesting ? translate("Testing...") : translate("Test")}</span>
          </button>
        )}
        <button onClick={() => onCopy(fullModel, `model-${model.id}`)} title={translate("Copy model ID")} className="inline-flex h-7 items-center gap-1 rounded-lg border border-border/70 bg-surface px-2 text-[11px] font-medium text-text-muted hover:text-primary hover:bg-surface-2 transition-colors cursor-pointer">
          {copied === `model-${model.id}` ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
          <span>{copied === `model-${model.id}` ? translate("Copied") : translate("Copy")}</span>
        </button>
        {isCustom && (
          <button onClick={onDeleteAlias} className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-red-500/20 bg-red-500/10 text-red-500 hover:bg-red-500/20 transition-colors cursor-pointer" title={translate("Remove custom model")}>
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
      {testResult && <ModelTestResponseDropdown result={testResult} />}
    </div>
  );
}

ModelRow.propTypes = {
  model: PropTypes.shape({ id: PropTypes.string.isRequired }).isRequired,
  fullModel: PropTypes.string.isRequired,
  copied: PropTypes.string,
  onCopy: PropTypes.func.isRequired,
  testStatus: PropTypes.oneOf(["ok", "error"]),
  testResult: PropTypes.object,
  isCustom: PropTypes.bool,
  isFree: PropTypes.bool,
  onDeleteAlias: PropTypes.func,
  onTest: PropTypes.func,
  isTesting: PropTypes.bool,
};

function AddCustomModelModal({ isOpen, onSave, onClose }) {
  const [modelId, setModelId] = useState("");

  const handleSave = () => {
    if (!modelId.trim()) return;
    onSave(modelId.trim());
    setModelId("");
  };

  return (
    <Modal isOpen={isOpen} title="Add Custom Model" onClose={onClose}>
      <div className="flex flex-col gap-4">
        <div>
          <label className="text-xs text-text-muted mb-1 block">Model ID</label>
          <input
            className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:border-primary"
            value={modelId}
            onChange={(e) => setModelId(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleSave()}
            placeholder="e.g. flux-1, gpt-image-1, tts-1-hd"
            autoFocus
          />
        </div>
        <div className="flex flex-col-reverse sm:flex-row gap-2">
          <Button onClick={onClose} variant="ghost" fullWidth>Cancel</Button>
          <Button onClick={handleSave} fullWidth disabled={!modelId.trim()}>Add</Button>
        </div>
      </div>
    </Modal>
  );
}

AddCustomModelModal.propTypes = {
  isOpen: PropTypes.bool.isRequired,
  onSave: PropTypes.func.isRequired,
  onClose: PropTypes.func.isRequired,
};

export default function ModelsCard({ providerId, kindFilter, providerAliasOverride, storageAliasOverride }) {
  const { copied, copy } = useCopyToClipboard();
  const [modelAliases, setModelAliases] = useState({});
  const [customModels, setCustomModels] = useState([]);
  const [modelTestResults, setModelTestResults] = useState({});
  const [testingModelId, setTestingModelId] = useState(null);
  const [testError, setTestError] = useState("");
  const [showAddCustomModel, setShowAddCustomModel] = useState(false);

  const isCompat = isOpenAICompatibleProvider(providerId);
  const providerAlias = providerAliasOverride || getProviderAlias(providerId);
  const storageAlias = storageAliasOverride || (isCompat ? providerId : providerAlias);
  const effectiveType = kindFilter || "llm";

  const fetchData = useCallback(async () => {
    try {
      const [aliasRes, customRes] = await Promise.all([
        fetch("/api/models/alias"),
        fetch("/api/models/custom", { cache: "no-store" }),
      ]);
      const aliasData = await aliasRes.json();
      const customData = await customRes.json();
      if (aliasRes.ok) setModelAliases(aliasData.aliases || {});
      if (customRes.ok) setCustomModels(customData.models || []);
    } catch (e) { console.log("ModelsCard fetch error:", e); }
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  const handleSetAlias = async (modelId, alias) => {
    const fullModel = `${storageAlias}/${modelId}`;
    try {
      const res = await fetch("/api/models/alias", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model: fullModel, alias }),
      });
      if (res.ok) await fetchData();
    } catch (e) { console.log("set alias error:", e); }
  };

  const handleDeleteAlias = async (alias) => {
    try {
      const res = await fetch(`/api/models/alias?alias=${encodeURIComponent(alias)}`, { method: "DELETE" });
      if (res.ok) await fetchData();
    } catch (e) { console.log("delete alias error:", e); }
  };

  const handleAddCustomModel = async (modelId) => {
    try {
      const payload = isCompat && kindFilter
        ? {
            providerAlias: storageAlias,
            id: modelId,
            type: "llm",
            mediaKinds: [kindFilter],
            chatEnabled: false,
          }
        : {
            providerAlias: storageAlias,
            id: modelId,
            type: effectiveType,
            ...(kindFilter && kindFilter !== "llm" ? { mediaKinds: [kindFilter] } : {}),
          };
      const res = await fetch("/api/models/custom", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        await fetchData();
        window.dispatchEvent(new CustomEvent("customModelChanged"));
      }
    } catch (e) { console.log("add custom model error:", e); }
  };

  const handleDeleteCustomModel = async (model) => {
    try {
      const modelType = model.type || "llm";
      const existingMedia = sanitizeMediaKinds(model.mediaKinds);
      if (kindFilter && modelType === "llm" && existingMedia.includes(kindFilter)) {
        const nextMedia = existingMedia.filter((k) => k !== kindFilter);
        const res = await fetch("/api/models/custom", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            providerAlias: model.providerAlias || storageAlias,
            originalId: model.id,
            id: model.id,
            type: "llm",
            name: model.name,
            caps: model.caps,
            mediaKinds: nextMedia,
            chatEnabled: nextMedia.length === 0 ? true : model.chatEnabled,
          }),
        });
        if (res.ok) {
          await fetchData();
          window.dispatchEvent(new CustomEvent("customModelChanged"));
        }
        return;
      }
      const params = new URLSearchParams({
        providerAlias: model.providerAlias || storageAlias,
        id: model.id,
        type: modelType,
      });
      const res = await fetch(`/api/models/custom?${params}`, { method: "DELETE" });
      if (res.ok) {
        await fetchData();
        window.dispatchEvent(new CustomEvent("customModelChanged"));
      }
    } catch (e) { console.log("delete custom model error:", e); }
  };

  const handleTestModel = async (modelId) => {
    if (testingModelId) return;
    setTestingModelId(modelId);
    const start = Date.now();
    try {
      const res = await fetch("/api/models/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model: `${providerAlias}/${modelId}`, kind: kindFilter }),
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
      setTestError(entry.ok ? "" : (entry.error || "Model not reachable"));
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
      setTestError(message);
    } finally { setTestingModelId(null); }
  };

  const allBuiltIn = getModelsByProviderId(providerId);
  const builtInModels = kindFilter
    ? allBuiltIn.filter((m) => {
        if (m.kinds) return m.kinds.includes(kindFilter);
        return getModelKind(m, "llm") === kindFilter;
      })
    : allBuiltIn;

  const aliasCandidates = new Set([providerAlias, storageAlias, providerId].filter(Boolean));
  const seenCustomIds = new Set();
  const myCustomModels = customModels.filter((m) => {
    if (!m?.id || !aliasCandidates.has(m.providerAlias)) return false;
    if (builtInModels.some((b) => b.id === m.id)) return false;
    const matchesKind = kindFilter
      ? modelSupportsMediaKind(m, kindFilter)
      : getModelKind(m, "llm") === effectiveType;
    if (!matchesKind || seenCustomIds.has(m.id)) return false;
    seenCustomIds.add(m.id);
    return true;
  });

  const displayModels = applyQoderModelNames(builtInModels, customModels, providerAlias);

  return (
    <>
      <Card>
        <div className="flex items-center justify-between mb-4 pb-3 border-b border-border/60">
          <h2 className="text-sm font-semibold text-text-main uppercase tracking-wide">Models{kindFilter ? ` — ${kindFilter.toUpperCase()}` : ""}</h2>
        </div>
        {testError && <p className="text-xs text-red-500 mb-3 break-words">{testError}</p>}

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 items-start gap-2.5">
          {displayModels.map((model) => {
            const fullModel = `${providerAlias}/${model.id}`;
            const existingAlias = Object.entries(modelAliases).find(([, m]) => m === fullModel)?.[0];
            return (
              <ModelRow
                key={model.id}
                model={model}
                fullModel={`${providerAlias}/${model.id}`}
                alias={existingAlias}
                copied={copied}
                onCopy={copy}
                onSetAlias={(alias) => handleSetAlias(model.id, alias)}
                onDeleteAlias={() => handleDeleteAlias(existingAlias)}
                testStatus={modelTestResults[model.id] ? (modelTestResults[model.id].ok ? "ok" : "error") : undefined}
                testResult={modelTestResults[model.id]}
                onTest={() => handleTestModel(model.id)}
                isTesting={testingModelId === model.id}
                isFree={model.isFree}
              />
            );
          })}

          {myCustomModels.map((model) => (
            <ModelRow
              key={`${model.id}-${model.type || "llm"}`}
              model={{ id: model.id, name: model.name }}
              fullModel={`${providerAlias}/${model.id}`}
              copied={copied}
              onCopy={copy}
              onSetAlias={() => {}}
              onDeleteAlias={() => handleDeleteCustomModel(model)}
              testStatus={modelTestResults[model.id] ? (modelTestResults[model.id].ok ? "ok" : "error") : undefined}
              testResult={modelTestResults[model.id]}
              onTest={() => handleTestModel(model.id)}
              isTesting={testingModelId === model.id}
              isCustom
            />
          ))}

          <button
            onClick={() => setShowAddCustomModel(true)}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-dashed border-black/15 dark:border-white/15 text-xs text-text-muted hover:text-primary hover:border-primary/40 transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Model
          </button>
        </div>
      </Card>

      <AddCustomModelModal
        isOpen={showAddCustomModel}
        onSave={async (modelId) => {
          await handleAddCustomModel(modelId);
          setShowAddCustomModel(false);
        }}
        onClose={() => setShowAddCustomModel(false)}
      />
    </>
  );
}

ModelsCard.propTypes = {
  providerId: PropTypes.string.isRequired,
  kindFilter: PropTypes.string,
  providerAliasOverride: PropTypes.string,
  storageAliasOverride: PropTypes.string,
};
