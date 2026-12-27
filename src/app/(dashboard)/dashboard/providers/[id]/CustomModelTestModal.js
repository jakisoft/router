"use client";

import { useEffect, useState } from "react";
import PropTypes from "prop-types";
import { Badge, Button, Input, Modal, Select, Toggle } from "@/shared/components";
import { useTranslate } from "@/i18n/useTranslate";

export default function CustomModelTestModal({
  isOpen,
  modelTarget,
  modelLabel,
  connections = [],
  thinkingLevels = null,
  defaultThinking = "",
  onResult,
  onClose,
}) {
  const { t } = useTranslate();
  const [prompt, setPrompt] = useState("Reply with OK and state your model name briefly.");
  const [systemPrompt, setSystemPrompt] = useState("");
  const [maxTokens, setMaxTokens] = useState("512");
  const [temperature, setTemperature] = useState("");
  const [stream, setStream] = useState(false);
  const [connectionId, setConnectionId] = useState("__auto__");
  const [thinkingSuffix, setThinkingSuffix] = useState("");
  const [extraBodyText, setExtraBodyText] = useState("");
  const [jsonError, setJsonError] = useState("");
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState(null);
  const [showRaw, setShowRaw] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setResult(null);
    setJsonError("");
    setShowRaw(false);
    setThinkingSuffix(defaultThinking || "");
  }, [isOpen, modelTarget, defaultThinking]);

  const activeConnections = (connections || []).filter((c) => c.isActive !== false);

  const handleRunTest = async () => {
    if (!modelTarget || testing) return;
    setJsonError("");
    let extraBody = undefined;
    if (extraBodyText.trim()) {
      try {
        const parsed = JSON.parse(extraBodyText);
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
          setJsonError(t("Extra payload must be a JSON object"));
          return;
        }
        extraBody = parsed;
      } catch (err) {
        setJsonError(`${t("Invalid JSON")}: ${err.message}`);
        return;
      }
    }

    const baseTarget = String(modelTarget).replace(/\([^)]*\)$/, "");
    const effectiveModel = thinkingSuffix && thinkingSuffix !== "none"
      ? `${baseTarget}(${thinkingSuffix})`
      : baseTarget;

    setTesting(true);
    const start = Date.now();
    try {
      const res = await fetch("/api/models/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: effectiveModel,
          kind: "llm",
          prompt: prompt.trim() || "hi",
          systemPrompt: systemPrompt.trim() || undefined,
          maxTokens: maxTokens ? Number(maxTokens) : undefined,
          temperature: temperature !== "" ? Number(temperature) : undefined,
          stream,
          connectionId: connectionId !== "__auto__" ? connectionId : undefined,
          extraBody,
        }),
      });
      const data = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }));
      const entry = {
        ...data,
        ok: data?.ok === true,
        status: data?.status || res.status,
        latencyMs: data?.latencyMs ?? (Date.now() - start),
        testedAt: Date.now(),
      };
      setResult(entry);
      if (onResult) onResult(entry);
    } catch (err) {
      const message = err?.message || "Network error";
      const entry = {
        ok: false,
        status: 0,
        latencyMs: Date.now() - start,
        error: message,
        rawResponse: message,
        testedAt: Date.now(),
      };
      setResult(entry);
      if (onResult) onResult(entry);
    } finally {
      setTesting(false);
    }
  };

  const handleReset = () => {
    setPrompt("Reply with OK and state your model name briefly.");
    setSystemPrompt("");
    setMaxTokens("512");
    setTemperature("");
    setStream(false);
    setConnectionId("__auto__");
    setThinkingSuffix(defaultThinking || "");
    setExtraBodyText("");
    setJsonError("");
    setResult(null);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`${t("Custom Test")}: ${modelLabel || modelTarget || ""}`}
      size="lg"
    >
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-medium text-text-main">{t("User Prompt")}</label>
          <textarea
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            rows={3}
            disabled={testing}
            placeholder={t("Enter custom prompt to test this model...")}
            className="w-full rounded-xl glass-input px-3 py-2 text-xs text-text-main focus:outline-none resize-y"
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-medium text-text-main">{t("System Prompt (optional)")}</label>
          <textarea
            value={systemPrompt}
            onChange={(e) => setSystemPrompt(e.target.value)}
            rows={2}
            disabled={testing}
            placeholder={t("Optional system instruction...")}
            className="w-full rounded-xl glass-input px-3 py-2 text-xs text-text-main focus:outline-none resize-y"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Input
            label={t("Max Tokens")}
            type="number"
            min={1}
            max={65536}
            value={maxTokens}
            onChange={(e) => setMaxTokens(e.target.value)}
            disabled={testing}
            placeholder="512"
          />
          <Input
            label={t("Temperature")}
            type="number"
            step="0.1"
            min={0}
            max={2}
            value={temperature}
            onChange={(e) => setTemperature(e.target.value)}
            disabled={testing}
            placeholder={t("Default")}
          />
          <div className="flex flex-col justify-end pb-2">
            <Toggle
              size="sm"
              checked={stream}
              onChange={setStream}
              label={t("Stream (SSE)")}
              disabled={testing}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {activeConnections.length > 0 && (
            <Select
              label={t("Target Connection")}
              value={connectionId}
              onChange={(e) => setConnectionId(e.target.value)}
              disabled={testing}
              options={[
                { value: "__auto__", label: t("Auto (Router Strategy)") },
                ...activeConnections.map((c) => ({
                  value: c.id,
                  label: c.name || c.email || c.displayName || c.id.slice(0, 8),
                })),
              ]}
            />
          )}

          {Array.isArray(thinkingLevels) && thinkingLevels.length > 0 && (
            <Select
              label={t("Thinking Suffix")}
              value={thinkingSuffix}
              onChange={(e) => setThinkingSuffix(e.target.value)}
              disabled={testing}
              searchable={false}
              options={[
                { value: "", label: t("None / Default") },
                ...thinkingLevels.filter((lvl) => lvl !== "auto").map((lvl) => ({
                  value: lvl,
                  label: lvl,
                })),
              ]}
            />
          )}
        </div>

        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-medium text-text-main">{t("Extra JSON Body (optional)")}</label>
          <textarea
            value={extraBodyText}
            onChange={(e) => { setExtraBodyText(e.target.value); setJsonError(""); }}
            rows={2}
            disabled={testing}
            placeholder='{"top_p": 0.9}'
            className="w-full rounded-xl glass-input px-3 py-2 text-xs font-mono text-text-main focus:outline-none resize-y"
          />
          {jsonError && <p className="text-xs text-rose-500">{jsonError}</p>}
        </div>

        {result && (
          <div className={`rounded-2xl border p-3.5 flex flex-col gap-2.5 ${result.ok ? "border-emerald-500/35 bg-emerald-500/[0.05]" : "border-rose-500/35 bg-rose-500/[0.05]"}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className={`material-symbols-outlined text-[18px] ${result.ok ? "text-emerald-500" : "text-rose-500"}`}>
                  {result.ok ? "check_circle" : "error"}
                </span>
                <Badge variant={result.ok ? "success" : "error"} size="sm">
                  {result.ok ? t("Passed") : t("Failed")} · HTTP {result.status || 0}
                </Badge>
                <span className="text-xs font-mono text-text-muted">{result.latencyMs}ms</span>
                {result.usage?.total_tokens != null && (
                  <span className="text-xs font-mono text-text-muted">
                    {result.usage.total_tokens} tok
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => setShowRaw((v) => !v)}
                className="text-xs text-primary hover:underline cursor-pointer"
              >
                {showRaw ? t("Hide Raw JSON") : t("Show Raw JSON")}
              </button>
            </div>

            {result.error && (
              <p className="text-xs text-rose-500 break-words font-mono">{result.error}</p>
            )}

            {result.reasoning && (
              <div className="rounded-xl bg-black/[0.03] dark:bg-white/[0.04] p-2.5">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-text-muted mb-1">{t("Reasoning")}</p>
                <pre className="text-xs text-text-muted whitespace-pre-wrap break-words font-mono max-h-32 overflow-y-auto">
                  {result.reasoning}
                </pre>
              </div>
            )}

            {result.responseText && (
              <div className="rounded-xl bg-black/[0.03] dark:bg-white/[0.04] p-2.5">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-text-muted mb-1">{t("Response")}</p>
                <pre className="text-xs text-text-main whitespace-pre-wrap break-words max-h-48 overflow-y-auto">
                  {result.responseText}
                </pre>
              </div>
            )}

            {showRaw && result.rawResponse && (
              <pre className="rounded-xl bg-black/[0.04] dark:bg-white/[0.05] p-2.5 text-[11px] font-mono text-text-muted whitespace-pre-wrap break-all max-h-56 overflow-y-auto">
                {result.rawResponse}
              </pre>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-border/40">
          <Button variant="ghost" size="sm" onClick={handleReset} disabled={testing}>
            {t("Reset")}
          </Button>
          <Button variant="ghost" size="sm" onClick={onClose} disabled={testing}>
            {t("Close")}
          </Button>
          <Button size="sm" icon="science" onClick={handleRunTest} loading={testing} disabled={testing}>
            {testing ? t("Testing...") : t("Run Custom Test")}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

CustomModelTestModal.propTypes = {
  isOpen: PropTypes.bool.isRequired,
  modelTarget: PropTypes.string,
  modelLabel: PropTypes.string,
  connections: PropTypes.arrayOf(PropTypes.object),
  thinkingLevels: PropTypes.arrayOf(PropTypes.string),
  defaultThinking: PropTypes.string,
  onResult: PropTypes.func,
  onClose: PropTypes.func.isRequired,
};
