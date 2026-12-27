"use client";

import { useState, useEffect } from "react";
import PropTypes from "prop-types";
import { Button, Modal, Select, Toggle } from "@/shared/components";
import ModelTestResponseDropdown from "@/shared/components/ModelTestResponseDropdown";
import {
  CAPACITY_META,
  MEDIA_GENERATOR_KINDS,
  MEDIA_GENERATOR_META,
  STT_TRANSPORT_META,
  STT_TRANSPORTS,
  sanitizeMediaKinds,
} from "@/shared/constants/models";

const defaultCaps = () => Object.fromEntries(Object.keys(CAPACITY_META).map((key) => [key, false]));

export default function AddCustomModelModal({ isOpen, providerAlias, providerDisplayAlias, onSave, onClose }) {
  const [modelId, setModelId] = useState("");
  const [caps, setCaps] = useState(defaultCaps);
  const [modelType, setModelType] = useState("llm");
  const [mediaKinds, setMediaKinds] = useState([]);
  const [chatEnabled, setChatEnabled] = useState(true);
  const [testStatus, setTestStatus] = useState(null);
  const [testResult, setTestResult] = useState(null);
  const [saving, setSaving] = useState(false);
  const [transport, setTransport] = useState("");

  useEffect(() => {
    if (isOpen) {
      setModelId("");
      setCaps(defaultCaps());
      setModelType("llm");
      setMediaKinds([]);
      setChatEnabled(true);
      setTransport("");
      setTestStatus(null);
      setTestResult(null);
    }
  }, [isOpen]);

  const stripAlias = (id) => {
    const prefix = `${providerAlias}/`;
    return id.startsWith(prefix) ? id.slice(prefix.length) : id;
  };

  const toggleMediaGenerator = (enabled) => {
    if (enabled) {
      setMediaKinds((prev) => (prev.length > 0 ? prev : ["image"]));
    } else {
      setMediaKinds([]);
      setChatEnabled(true);
    }
  };

  const toggleMediaKind = (kind) => {
    setMediaKinds((prev) => {
      const exists = prev.includes(kind);
      const next = exists ? prev.filter((k) => k !== kind) : [...prev, kind];
      if (next.length === 0) setChatEnabled(true);
      return next;
    });
  };

  const effectiveTestKind = modelType === "llm" && !chatEnabled && mediaKinds.length > 0
    ? mediaKinds[0]
    : modelType;

  const handleTest = async () => {
    const cleanId = stripAlias(modelId.trim());
    if (!cleanId) return;
    setTestStatus("testing");
    setTestResult(null);
    const start = Date.now();
    try {
      const res = await fetch("/api/models/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model: `${providerAlias}/${cleanId}`, kind: effectiveTestKind }),
      });
      const data = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }));
      const entry = {
        ...data,
        ok: data?.ok === true,
        status: data?.status || res.status,
        latencyMs: data?.latencyMs ?? (Date.now() - start),
        testedAt: Date.now(),
      };
      setTestStatus(entry.ok ? "ok" : "error");
      setTestResult(entry);
    } catch (err) {
      const message = err?.message || "Network error";
      setTestStatus("error");
      setTestResult({
        ok: false,
        status: 0,
        latencyMs: Date.now() - start,
        error: message,
        rawResponse: message,
        testedAt: Date.now(),
      });
    }
  };

  const handleSave = async () => {
    const cleanId = stripAlias(modelId.trim());
    if (!cleanId || saving) return;
    const cleanMediaKinds = sanitizeMediaKinds(mediaKinds);
    setSaving(true);
    try {
      await onSave(
        cleanId,
        modelType,
        modelType === "llm" ? caps : undefined,
        (modelType === "stt" || cleanMediaKinds.includes("stt")) ? transport : null,
        cleanMediaKinds,
        cleanMediaKinds.length > 0 ? chatEnabled : true
      );
    } finally {
      setSaving(false);
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter") handleTest();
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Add Custom Model">
      <div className="flex flex-col gap-4">
        <Select
          label="Model type"
          value={modelType}
          options={[
            { value: "llm", label: "Chat / LLM" },
            { value: "stt", label: "Speech to text (STT)" },
          ]}
          onChange={(e) => {
            setModelType(e.target.value);
            setCaps(defaultCaps());
            setMediaKinds([]);
            setChatEnabled(true);
            setTransport("");
            setTestStatus(null);
            setTestResult(null);
          }}
          disabled={saving || testStatus === "testing"}
          hint={modelType === "llm"
            ? "Chat models appear in this provider's Available Models."
            : "Audio transcription models use /v1/audio/transcriptions."}
        />
        <div>
          <label className="text-sm font-medium mb-1.5 block">Model ID</label>
          <div className="flex gap-2">
            <input
              type="text"
              value={modelId}
              onChange={(e) => { setModelId(e.target.value); setTestStatus(null); setTestResult(null); }}
              onKeyDown={handleKeyDown}
              placeholder="e.g. claude-opus-4-5"
              className="flex-1 px-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:border-primary"
              autoFocus
            />
            <Button
              variant="secondary"
              icon="science"
              loading={testStatus === "testing"}
              onClick={handleTest}
              disabled={!modelId.trim() || testStatus === "testing"}
            >
              {testStatus === "testing" ? "Testing..." : "Test"}
            </Button>
          </div>
          <p className="text-xs text-text-muted mt-1">
            Sent to provider as: <code className="font-mono bg-sidebar px-1 rounded">{stripAlias(modelId.trim()) || "model-id"}</code>
          </p>
        </div>

        {modelType === "llm" && (
          <div>
            <label className="text-sm font-medium mb-1.5 block">Capabilities</label>
            <div className="flex flex-wrap gap-4">
              {Object.entries(CAPACITY_META).map(([key, meta]) => (
                <Toggle
                  key={key}
                  checked={!!caps[key]}
                  onChange={(v) => setCaps((prev) => ({ ...prev, [key]: v }))}
                  label={meta.label}
                  description={meta.desc}
                  size="sm"
                />
              ))}
            </div>
          </div>
        )}

        {modelType === "llm" && (
          <div className="rounded-xl border border-border/70 bg-surface-2/35 p-3 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-medium text-text-main">Media Generator</p>
                <p className="text-xs text-text-muted">Expose this model in Media Providers</p>
              </div>
              <Toggle checked={mediaKinds.length > 0} onChange={toggleMediaGenerator} size="sm" />
            </div>
            {mediaKinds.length > 0 && (
              <>
                <div className="flex flex-wrap gap-1.5">
                  {MEDIA_GENERATOR_KINDS.map((kind) => {
                    const meta = MEDIA_GENERATOR_META[kind];
                    const active = mediaKinds.includes(kind);
                    return (
                      <button
                        key={kind}
                        type="button"
                        onClick={() => toggleMediaKind(kind)}
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                          active
                            ? "border-primary/60 bg-primary/10 text-primary"
                            : "border-border/70 bg-bg/60 text-text-muted hover:text-text-main"
                        }`}
                      >
                        <span className="material-symbols-outlined text-[14px]">{meta.icon}</span>
                        {meta.shortLabel}
                      </button>
                    );
                  })}
                </div>
                <div className="flex items-center justify-between gap-3 pt-1.5 border-t border-border/50">
                  <span className="text-xs text-text-muted">Also supports Chat / LLM</span>
                  <Toggle checked={chatEnabled} onChange={setChatEnabled} size="sm" />
                </div>
              </>
            )}
          </div>
        )}

        {(modelType === "stt" || mediaKinds.includes("stt")) && (
          <Select
            label="Transport"
            value={transport}
            onChange={(e) => setTransport(e.target.value)}
            placeholder="Provider default (REST)"
            options={STT_TRANSPORTS.map((t) => ({ value: t, label: STT_TRANSPORT_META[t].label }))}
            hint="Realtime transport marker for the STT dispatcher. Empty keeps the provider's REST format."
          />
        )}

        {testResult && <ModelTestResponseDropdown result={testResult} />}

        <div className="flex gap-2 pt-1">
          <Button onClick={onClose} variant="ghost" fullWidth size="sm">Cancel</Button>
          <Button
            onClick={handleSave}
            fullWidth
            size="sm"
            disabled={!modelId.trim() || saving}
          >
            {saving ? "Adding..." : "Add Model"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

AddCustomModelModal.propTypes = {
  isOpen: PropTypes.bool.isRequired,
  providerAlias: PropTypes.string.isRequired,
  providerDisplayAlias: PropTypes.string.isRequired,
  onSave: PropTypes.func.isRequired,
  onClose: PropTypes.func.isRequired,
};
