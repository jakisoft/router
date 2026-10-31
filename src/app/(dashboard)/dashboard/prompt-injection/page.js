"use client";

import { useState, useEffect } from "react";
import { Card, Button, Input, Modal, Toggle, Badge } from "@/shared/components";

export default function PromptInjectionPage() {
  const [loading, setLoading] = useState(true);
  const [savingGlobal, setSavingGlobal] = useState(false);
  const [globalData, setGlobalData] = useState({ enabled: false, prompt: "", mode: "prepend" });
  const [variants, setVariants] = useState([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingVariant, setEditingVariant] = useState(null);
  const [formVariant, setFormVariant] = useState({ name: "", model: "", prompt: "", mode: "prepend", enabled: true });
  const [modalSaving, setModalSaving] = useState(false);
  const [error, setError] = useState("");

  const fetchData = async () => {
    try {
      setLoading(true);
      const res = await fetch("/api/prompt-injection");
      if (res.ok) {
        const data = await res.json();
        if (data.global) {
          setGlobalData({
            enabled: Boolean(data.global.enabled),
            prompt: data.global.prompt || "",
            mode: data.global.mode || "prepend"
          });
        }
        if (Array.isArray(data.variants)) {
          setVariants(data.variants);
        } else if (data.variants && typeof data.variants === "object") {
          setVariants(Object.entries(data.variants).map(([k, v]) => ({ name: k, ...v })));
        }
      }
    } catch (err) {
      setError("Failed to load prompt injection data");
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
      setError("");
      const res = await fetch("/api/prompt-injection", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ global: globalData })
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Failed to save global injection");
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingGlobal(false);
    }
  };

  const handleOpenAddModal = () => {
    setEditingVariant(null);
    setFormVariant({ name: "", model: "", prompt: "", mode: "prepend", enabled: true });
    setModalOpen(true);
  };

  const handleOpenEditModal = (v) => {
    setEditingVariant(v.name);
    setFormVariant({
      name: v.name,
      model: v.model || "",
      prompt: v.prompt || "",
      mode: v.mode || "prepend",
      enabled: v.enabled !== false
    });
    setModalOpen(true);
  };

  const handleSaveVariant = async (e) => {
    e.preventDefault();
    if (!formVariant.name.trim() || !formVariant.model.trim()) {
      setError("Variant name and target model are required");
      return;
    }

    try {
      setModalSaving(true);
      setError("");
      const res = await fetch("/api/prompt-injection", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ variant: formVariant })
      });
      if (res.ok) {
        setModalOpen(false);
        fetchData();
      } else {
        const data = await res.json();
        setError(data.error || "Failed to save variant");
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setModalSaving(false);
    }
  };

  const handleDeleteVariant = async (name) => {
    if (!confirm(`Are you sure you want to delete variant "${name}"?`)) return;
    try {
      const res = await fetch(`/api/prompt-injection?variant=${encodeURIComponent(name)}`, {
        method: "DELETE"
      });
      if (res.ok) {
        fetchData();
      }
    } catch {}
  };

  if (loading) {
    return (
      <div className="p-6 max-w-5xl mx-auto flex items-center justify-center min-h-[300px]">
        <div className="inline-block animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
      </div>
    );
  }

  return (
    <div className="p-6 max-w-5xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Prompt Injection Engine</h1>
        <p className="text-sm text-text-muted mt-1">
          Inject custom instructions into model turns globally or create distinct model variants.
        </p>
      </div>

      {error && (
        <div className="p-3 text-sm text-red-600 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 rounded-lg">
          {error}
        </div>
      )}

      <Card className="p-5 space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-border/60">
          <div>
            <h2 className="text-base font-semibold">Global System Prompt</h2>
            <p className="text-xs text-text-muted mt-0.5">
              Automatically injected across all LLM requests regardless of model or endpoint.
            </p>
          </div>
          <div className="flex items-center gap-3">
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
          <div className="flex items-center gap-4">
            <label className="text-xs font-medium text-text-muted">Injection Position:</label>
            <div className="flex items-center gap-2">
              <label className="text-xs flex items-center gap-1.5 cursor-pointer">
                <input
                  type="radio"
                  name="globalMode"
                  value="prepend"
                  checked={globalData.mode === "prepend"}
                  onChange={() => setGlobalData({ ...globalData, mode: "prepend" })}
                  className="text-primary focus:ring-primary"
                />
                Prepend (Before system turn)
              </label>
              <label className="text-xs flex items-center gap-1.5 cursor-pointer ml-3">
                <input
                  type="radio"
                  name="globalMode"
                  value="append"
                  checked={globalData.mode === "append"}
                  onChange={() => setGlobalData({ ...globalData, mode: "append" })}
                  className="text-primary focus:ring-primary"
                />
                Append (After system turn)
              </label>
            </div>
          </div>

          <textarea
            rows={4}
            value={globalData.prompt}
            onChange={(e) => setGlobalData({ ...globalData, prompt: e.target.value })}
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
        <div className="flex items-center justify-between pb-3 border-b border-border/60">
          <div>
            <h2 className="text-base font-semibold">Custom Model Variants</h2>
            <p className="text-xs text-text-muted mt-0.5">
              Route requests to custom model slugs with dedicated prompts (e.g. <code>claude-3-7-sonnet-custom</code>).
            </p>
          </div>
          <Button
            variant="primary"
            className="text-xs px-3 py-1.5"
            onClick={handleOpenAddModal}
          >
            Add Variant
          </Button>
        </div>

        {variants.length === 0 ? (
          <div className="py-8 text-center text-xs text-text-muted">
            No model variants configured. Click "Add Variant" to create one.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-border/60 text-text-muted">
                  <th className="py-2.5 px-3 font-medium">Variant Name</th>
                  <th className="py-2.5 px-3 font-medium">Upstream Model</th>
                  <th className="py-2.5 px-3 font-medium">Mode</th>
                  <th className="py-2.5 px-3 font-medium">Status</th>
                  <th className="py-2.5 px-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/40 font-mono">
                {variants.map((v) => (
                  <tr key={v.name} className="hover:bg-sidebar/40 transition-colors">
                    <td className="py-3 px-3 font-semibold text-text">{v.name}</td>
                    <td className="py-3 px-3 text-text-muted">{v.model}</td>
                    <td className="py-3 px-3 capitalize font-sans">{v.mode || "prepend"}</td>
                    <td className="py-3 px-3 font-sans">
                      <Badge variant={v.enabled !== false ? "success" : "neutral"} className="text-[10px]">
                        {v.enabled !== false ? "Active" : "Disabled"}
                      </Badge>
                    </td>
                    <td className="py-3 px-3 text-right font-sans space-x-2">
                      <button
                        onClick={() => handleOpenEditModal(v)}
                        className="text-xs text-primary hover:underline"
                      >
                        Edit
                      </button>
                      <button
                        onClick={() => handleDeleteVariant(v.name)}
                        className="text-xs text-red-500 hover:underline"
                      >
                        Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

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
              placeholder="e.g. claude-3-7-sonnet-custom"
              value={formVariant.name}
              onChange={(e) => setFormVariant({ ...formVariant, name: e.target.value })}
              disabled={Boolean(editingVariant)}
              required
            />
            <p className="text-[11px] text-text-muted">
              Clients call this model name directly in the <code>model</code> parameter.
            </p>
          </div>

          <div className="space-y-1">
            <label className="font-medium text-text">Target Base Model</label>
            <Input
              type="text"
              placeholder="e.g. claude-3-7-sonnet"
              value={formVariant.model}
              onChange={(e) => setFormVariant({ ...formVariant, model: e.target.value })}
              required
            />
          </div>

          <div className="space-y-1">
            <label className="font-medium text-text">Placement Mode</label>
            <select
              value={formVariant.mode}
              onChange={(e) => setFormVariant({ ...formVariant, mode: e.target.value })}
              className="w-full text-xs p-2 rounded-lg border border-border/80 bg-bg text-text focus:outline-none focus:ring-1 focus:ring-primary focus:border-primary"
            >
              <option value="prepend">Prepend to prompt</option>
              <option value="append">Append to prompt</option>
              <option value="replace">Replace existing system prompt</option>
            </select>
          </div>

          <div className="space-y-1">
            <label className="font-medium text-text">Injected Instructions</label>
            <textarea
              rows={5}
              value={formVariant.prompt}
              onChange={(e) => setFormVariant({ ...formVariant, prompt: e.target.value })}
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
            <Button
              type="button"
              variant="secondary"
              onClick={() => setModalOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              loading={modalSaving}
            >
              Save Variant
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
