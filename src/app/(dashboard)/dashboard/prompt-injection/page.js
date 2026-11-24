"use client";

import { useState, useEffect } from "react";
import { Card, Button, Input, Modal, Toggle, Badge } from "@/shared/components";
import { ShieldAlert, Plus, Pencil, Trash2, Copy, Check, Eye, Globe, Sparkles } from "lucide-react";

const POSITION_LABELS = {
  prepend: "Prepend",
  append: "Append",
  replace: "Replace",
};

export default function PromptInjectionPage() {
  const [loading, setLoading] = useState(true);
  const [savingGlobal, setSavingGlobal] = useState(false);
  const [globalData, setGlobalData] = useState({ enabled: false, content: "", position: "prepend" });
  const [variants, setVariants] = useState([]);
  const [availableModels, setAvailableModels] = useState([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingVariant, setEditingVariant] = useState(null);
  const [formVariant, setFormVariant] = useState({
    name: "",
    model: "",
    content: "",
    position: "prepend",
    enabled: true,
  });
  const [modalSaving, setModalSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState({ type: "", text: "" });
  const [copiedSlug, setCopiedSlug] = useState("");
  const [previewModel, setPreviewModel] = useState("");
  const [previewStack, setPreviewStack] = useState(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  const fetchData = async () => {
    try {
      setLoading(true);
      const [injRes, modRes] = await Promise.all([
        fetch("/api/prompt-injection"),
        fetch("/api/v1/models").catch(() => null),
      ]);
      if (injRes.ok) {
        const data = await injRes.json();
        if (data.global) {
          setGlobalData({
            enabled: Boolean(data.global.enabled),
            content: data.global.content || data.global.prompt || "",
            position: data.global.position || (data.global.mode === "append" || data.global.mode === "replace" ? data.global.mode : "prepend"),
          });
        } else {
          setGlobalData({ enabled: false, content: "", position: "prepend" });
        }
        if (Array.isArray(data.variants)) {
          setVariants(data.variants);
        } else if (data.variants && typeof data.variants === "object") {
          setVariants(Object.entries(data.variants).map(([k, v]) => ({ name: k, ...v })));
        } else {
          setVariants([]);
        }
      }
      if (modRes && modRes.ok) {
        const modData = await modRes.json().catch(() => ({}));
        if (Array.isArray(modData.data)) {
          setAvailableModels(modData.data.map((m) => m.id).filter(Boolean));
        }
      }
    } catch {
      setStatusMsg({ type: "error", text: "Failed to load prompt injection configuration." });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const handleSaveGlobal = async () => {
    try {
      setSavingGlobal(true);
      setStatusMsg({ type: "", text: "" });
      const res = await fetch("/api/prompt-injection", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          global: {
            enabled: globalData.enabled,
            content: globalData.content,
            position: globalData.position,
          },
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || "Failed to save global injection");
      }
      setStatusMsg({ type: "success", text: "Global prompt injection saved." });
      fetchData();
    } catch (err) {
      setStatusMsg({ type: "error", text: err.message });
    } finally {
      setSavingGlobal(false);
    }
  };

  const handleOpenAddModal = () => {
    setEditingVariant(null);
    setStatusMsg({ type: "", text: "" });
    setFormVariant({ name: "", model: "", content: "", position: "prepend", enabled: true });
    setModalOpen(true);
  };

  const handleOpenEditModal = (v) => {
    setEditingVariant(v.name);
    setStatusMsg({ type: "", text: "" });
    setFormVariant({
      name: v.name,
      model: v.model || "",
      content: v.content || v.prompt || "",
      position: v.position || (v.mode === "append" || v.mode === "replace" ? v.mode : "prepend"),
      enabled: v.enabled !== false,
    });
    setModalOpen(true);
  };

  const handleSaveVariant = async (e) => {
    e.preventDefault();
    if (!formVariant.name.trim() || !formVariant.model.trim() || !formVariant.content.trim()) {
      setStatusMsg({ type: "error", text: "Variant slug, target model, and instructions are required." });
      return;
    }

    try {
      setModalSaving(true);
      setStatusMsg({ type: "", text: "" });
      const res = await fetch("/api/prompt-injection", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          variant: {
            name: formVariant.name.trim(),
            model: formVariant.model.trim(),
            content: formVariant.content,
            position: formVariant.position,
            enabled: formVariant.enabled,
          },
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Failed to save variant");
      }
      setModalOpen(false);
      setStatusMsg({ type: "success", text: `Variant "${formVariant.name.trim()}" saved.` });
      fetchData();
    } catch (err) {
      setStatusMsg({ type: "error", text: err.message });
    } finally {
      setModalSaving(false);
    }
  };

  const handleToggleVariant = async (v) => {
    try {
      const res = await fetch("/api/prompt-injection", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          variant: {
            name: v.name,
            model: v.model,
            content: v.content || v.prompt || "",
            position: v.position || "prepend",
            enabled: v.enabled === false,
          },
        }),
      });
      if (res.ok) {
        fetchData();
      }
    } catch {}
  };

  const handleDeleteVariant = async (name) => {
    if (!confirm(`Delete variant "${name}"?`)) return;
    try {
      const res = await fetch(`/api/prompt-injection?variant=${encodeURIComponent(name)}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setStatusMsg({ type: "success", text: `Variant "${name}" deleted.` });
        fetchData();
      }
    } catch {}
  };

  const handleCopySlug = async (slug) => {
    try {
      await navigator.clipboard.writeText(slug);
      setCopiedSlug(slug);
      setTimeout(() => setCopiedSlug(""), 1500);
    } catch {}
  };

  const handlePreview = async (e) => {
    e.preventDefault();
    try {
      setPreviewLoading(true);
      const res = await fetch(`/api/prompt-injection?preview=1&model=${encodeURIComponent(previewModel.trim())}`);
      if (res.ok) {
        const data = await res.json();
        setPreviewStack(data.stack || []);
      }
    } finally {
      setPreviewLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="p-6 max-w-5xl mx-auto flex items-center justify-center min-h-[300px]">
        <div className="inline-block animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight flex items-center gap-2">
            <ShieldAlert className="size-5 text-primary" />
            Prompt Injection Engine
          </h1>
          <p className="text-xs sm:text-sm text-text-muted mt-1">
            Inject system instructions globally or expose custom model variants routed to any model or combo.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant={globalData.enabled ? "success" : "neutral"}>
            Global: {globalData.enabled ? "Active" : "Disabled"}
          </Badge>
          <Badge variant="neutral">Variants: {variants.length}</Badge>
        </div>
      </div>

      {statusMsg.text && (
        <div
          className={`p-3 text-xs sm:text-sm rounded-lg border ${
            statusMsg.type === "error"
              ? "text-red-600 bg-red-50 dark:bg-red-950/30 border-red-200 dark:border-red-900/50"
              : "text-emerald-600 bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900/50"
          }`}
        >
          {statusMsg.text}
        </div>
      )}

      <Card className="p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-border/60">
          <div className="flex items-start gap-2.5">
            <Globe className="size-4 text-primary mt-0.5 shrink-0" />
            <div>
              <h2 className="text-sm sm:text-base font-semibold">Global System Prompt</h2>
              <p className="text-xs text-text-muted mt-0.5">
                Automatically injected across all LLM requests regardless of model or endpoint.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2.5">
            <span className="text-xs font-medium text-text-muted">
              {globalData.enabled ? "Active" : "Disabled"}
            </span>
            <Toggle
              checked={globalData.enabled}
              onChange={(val) => setGlobalData({ ...globalData, enabled: val })}
            />
          </div>
        </div>

        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-xs font-medium text-text-muted">Injection Position:</span>
            {[
              { value: "prepend", label: "Prepend (Before system)" },
              { value: "append", label: "Append (After system)" },
              { value: "replace", label: "Replace (Override system)" },
            ].map((opt) => (
              <label key={opt.value} className="text-xs flex items-center gap-1.5 cursor-pointer">
                <input
                  type="radio"
                  name="globalPosition"
                  value={opt.value}
                  checked={globalData.position === opt.value}
                  onChange={() => setGlobalData({ ...globalData, position: opt.value })}
                  className="text-primary focus:ring-primary"
                />
                {opt.label}
              </label>
            ))}
          </div>

          <textarea
            rows={4}
            value={globalData.content}
            onChange={(e) => setGlobalData({ ...globalData, content: e.target.value })}
            placeholder="Enter instructions to inject into all model conversations..."
            className="w-full text-xs font-mono p-3 rounded-lg border border-border/80 bg-bg text-text focus:outline-none focus:ring-1 focus:ring-primary focus:border-primary resize-y"
          />

          <div className="flex justify-end">
            <Button
              variant="primary"
              className="text-xs px-4 py-1.5"
              loading={savingGlobal}
              onClick={handleSaveGlobal}
            >
              Save Global Configuration
            </Button>
          </div>
        </div>
      </Card>

      <Card className="p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-border/60">
          <div className="flex items-start gap-2.5">
            <Sparkles className="size-4 text-primary mt-0.5 shrink-0" />
            <div>
              <h2 className="text-sm sm:text-base font-semibold">Custom Model Variants</h2>
              <p className="text-xs text-text-muted mt-0.5">
                Expose virtual model slugs with dedicated prompts (can target any provider/model or combo).
              </p>
            </div>
          </div>
          <Button
            variant="primary"
            className="text-xs px-3 py-1.5 flex items-center gap-1.5"
            onClick={handleOpenAddModal}
          >
            <Plus className="size-3.5" />
            Add Variant
          </Button>
        </div>

        {variants.length === 0 ? (
          <div className="py-8 text-center text-xs text-text-muted">
            No model variants configured. Click &ldquo;Add Variant&rdquo; to create one.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-border/60 text-text-muted">
                  <th className="py-2.5 px-3 font-medium">Variant Slug</th>
                  <th className="py-2.5 px-3 font-medium">Target Model / Combo</th>
                  <th className="py-2.5 px-3 font-medium">Position</th>
                  <th className="py-2.5 px-3 font-medium">Prompt Preview</th>
                  <th className="py-2.5 px-3 font-medium">Status</th>
                  <th className="py-2.5 px-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/40">
                {variants.map((v) => {
                  const previewText = v.content || v.prompt || "";
                  const pos = v.position || "prepend";
                  return (
                    <tr key={v.name} className="hover:bg-sidebar/40 transition-colors">
                      <td className="py-3 px-3 font-mono font-semibold text-text">
                        <div className="flex items-center gap-1.5">
                          <span>{v.name}</span>
                          <button
                            type="button"
                            onClick={() => handleCopySlug(v.name)}
                            className="p-1 text-text-muted hover:text-primary rounded"
                            title="Copy variant slug"
                          >
                            {copiedSlug === v.name ? <Check className="size-3 text-emerald-500" /> : <Copy className="size-3" />}
                          </button>
                        </div>
                      </td>
                      <td className="py-3 px-3 font-mono text-text-muted">{v.model}</td>
                      <td className="py-3 px-3">
                        <Badge variant="neutral" className="text-[10px]">
                          {POSITION_LABELS[pos] || pos}
                        </Badge>
                      </td>
                      <td className="py-3 px-3 max-w-[220px] truncate text-text-muted font-mono">
                        {previewText}
                      </td>
                      <td className="py-3 px-3">
                        <button type="button" onClick={() => handleToggleVariant(v)}>
                          <Badge variant={v.enabled !== false ? "success" : "neutral"} className="text-[10px] cursor-pointer">
                            {v.enabled !== false ? "Active" : "Disabled"}
                          </Badge>
                        </button>
                      </td>
                      <td className="py-3 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleOpenEditModal(v)}
                            className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
                          >
                            <Pencil className="size-3" />
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteVariant(v.name)}
                            className="inline-flex items-center gap-1 text-xs text-red-500 hover:underline"
                          >
                            <Trash2 className="size-3" />
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card className="p-5 space-y-3">
        <div className="flex items-center gap-2">
          <Eye className="size-4 text-primary" />
          <h2 className="text-sm sm:text-base font-semibold">Live Injection Preview</h2>
        </div>
        <form onSubmit={handlePreview} className="flex flex-col sm:flex-row gap-2">
          <Input
            type="text"
            list="prompt-inject-models"
            placeholder="Enter model or variant slug (e.g. deepai-vision or deepai/claude-haiku-5-5)"
            value={previewModel}
            onChange={(e) => setPreviewModel(e.target.value)}
            className="flex-1 text-xs"
          />
          <Button type="submit" variant="secondary" className="text-xs px-4" loading={previewLoading}>
            Test Stack
          </Button>
        </form>
        {Array.isArray(previewStack) && (
          <div className="rounded-lg border border-border/60 bg-bg p-3 space-y-2 text-xs">
            {previewStack.length === 0 ? (
              <p className="text-text-muted">No active prompt injections match this model.</p>
            ) : (
              previewStack.map((item, idx) => (
                <div key={`${item.name}-${idx}`} className="border-b last:border-b-0 border-border/40 pb-2 last:pb-0">
                  <div className="flex items-center gap-2 mb-1">
                    <Badge variant="neutral" className="text-[10px]">{item.name}</Badge>
                    <Badge variant="neutral" className="text-[10px]">{item.position}</Badge>
                  </div>
                  <pre className="whitespace-pre-wrap font-mono text-[11px] text-text-muted">{item.text}</pre>
                </div>
              ))
            )}
          </div>
        )}
      </Card>

      <datalist id="prompt-inject-models">
        {availableModels.map((id) => (
          <option key={id} value={id} />
        ))}
      </datalist>

      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingVariant ? `Edit Variant: ${editingVariant}` : "Add Custom Model Variant"}
      >
        <form onSubmit={handleSaveVariant} className="space-y-4 text-xs">
          <div className="space-y-1">
            <label className="font-medium text-text">Variant Route Slug</label>
            <Input
              type="text"
              placeholder="e.g. my-agent-model"
              value={formVariant.name}
              onChange={(e) => setFormVariant({ ...formVariant, name: e.target.value })}
              disabled={Boolean(editingVariant)}
              required
            />
            <p className="text-[11px] text-text-muted">
              Clients call this name directly in the <code>model</code> parameter.
            </p>
          </div>

          <div className="space-y-1">
            <label className="font-medium text-text">Target Base Model or Combo</label>
            <Input
              type="text"
              list="prompt-inject-models"
              placeholder="e.g. deepai-vision or deepai/claude-haiku-5-5"
              value={formVariant.model}
              onChange={(e) => setFormVariant({ ...formVariant, model: e.target.value })}
              required
            />
          </div>

          <div className="space-y-1">
            <label className="font-medium text-text">Placement Position</label>
            <select
              value={formVariant.position}
              onChange={(e) => setFormVariant({ ...formVariant, position: e.target.value })}
              className="w-full text-xs p-2 rounded-lg border border-border/80 bg-bg text-text focus:outline-none focus:ring-1 focus:ring-primary focus:border-primary"
            >
              <option value="prepend">Prepend (Before system prompt)</option>
              <option value="append">Append (After system prompt)</option>
              <option value="replace">Replace (Override system prompt)</option>
            </select>
          </div>

          <div className="space-y-1">
            <label className="font-medium text-text">Injected Instructions</label>
            <textarea
              rows={5}
              value={formVariant.content}
              onChange={(e) => setFormVariant({ ...formVariant, content: e.target.value })}
              placeholder="System prompt instructions..."
              className="w-full font-mono text-xs p-2.5 rounded-lg border border-border/80 bg-bg text-text focus:outline-none focus:ring-1 focus:ring-primary focus:border-primary"
              required
            />
          </div>

          <div className="flex items-center justify-between pt-2">
            <span className="font-medium text-text">Enable Variant</span>
            <Toggle
              checked={formVariant.enabled}
              onChange={(val) => setFormVariant({ ...formVariant, enabled: val })}
            />
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-border/60">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={modalSaving}>
              Save Variant
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
