"use client";

import { useState, useEffect, useMemo, useRef } from "react";
import PropTypes from "prop-types";
import { Button, Badge, Input, Modal, Select } from "@/shared/components";
import { AI_PROVIDERS } from "@/shared/constants/providers";
import { planBulkImport } from "@/shared/utils/bulkAdd";
import { Upload, FileText, X } from "lucide-react";

const BULK_PLACEHOLDER = `name1|sk-key1\nname2|sk-key2\nsk-key-only-auto-named`;

export default function AddApiKeyModal({ isOpen, provider, providerName, isCompatible, isAnthropic, authType, authHint, website, proxyPools, error, existingNames, onSave, onBulkDone, onClose }) {
  const NONE_PROXY_POOL_VALUE = "__none__";
  const isOllamaLocal = provider === "ollama-local";
  const isCookie = authType === "cookie";
  const isXaiApiKey = provider === "xai" && !isCookie;
  const credentialLabel = isCookie ? "Cookie Value" : provider === "qoder" || provider === "qoder-cn" ? "Personal Access Token (PAT)" : "API Key";
  const credentialPlaceholder = isCookie
    ? (provider === "grok-web" ? "sso=xxxxx... or just the raw value" : "eyJhbGciOi...")
    : (isXaiApiKey ? "xai-..." : provider === "qoder" || provider === "qoder-cn" ? "pt-..." : "");

  const isAzure = provider === "azure";
  const isCloudflareAi = provider === "cloudflare-ai";
  const usesAwsCredentialForm =
    AI_PROVIDERS?.[provider]?.credentialForm === "aws";
  const apiKeyOptionalWith = AI_PROVIDERS?.[provider]?.apiKeyOptionalWith || null;
  const providerRegions = AI_PROVIDERS?.[provider]?.regions || null;
  const defaultRegion = AI_PROVIDERS?.[provider]?.defaultRegion || providerRegions?.[0]?.id || "";

  const computeNextFreeName = () => {
    const base = (providerName || provider || "Key").trim();
    const used = new Set((existingNames || []).map((n) => String(n || "").trim().toLowerCase()));
    let idx = 1;
    while (used.has(`${base} ${idx}`.toLowerCase())) idx += 1;
    return `${base} ${idx}`;
  };

  const [formData, setFormData] = useState({
    name: "",
    apiKey: "",
    defaultModel: "",
    priority: 1,
    proxyPoolId: NONE_PROXY_POOL_VALUE,
    ollamaHostUrl: "",
  });

  useEffect(() => {
    if (isOpen) {
      setFormData((prev) => (prev.name ? prev : { ...prev, name: computeNextFreeName() }));
    }
  }, [isOpen, provider, providerName]);
  const [azureData, setAzureData] = useState({
    azureEndpoint: "",
    apiVersion: "2024-10-01-preview",
    deployment: "",
    organization: "",
  });
  const [cloudflareData, setCloudflareData] = useState({ accountId: "" });
  const [bedrockData, setBedrockData] = useState({
    profile: "",
    region: "",
    accessKeyId: "",
    sessionToken: "",
  });
  const [region, setRegion] = useState(defaultRegion);
  const [validating, setValidating] = useState(false);
  const [validationResult, setValidationResult] = useState(null);
  const [saving, setSaving] = useState(false);
  const [cliDetecting, setCliDetecting] = useState(false);
  const [cliDetectError, setCliDetectError] = useState(null);

  const handleCommandCodeAutoImport = async () => {
    setCliDetecting(true);
    setCliDetectError(null);
    try {
      const res = await fetch("/api/oauth/commandcode/auto-import");
      const data = await res.json();
      if (data.found && data.apiKey) {
        setFormData((prev) => ({
          ...prev,
          name: prev.name || data.userName || data.keyName || "CommandCode CLI",
          apiKey: data.apiKey,
        }));
      } else {
        setCliDetectError(data.error || "Could not find Command Code credentials");
      }
    } catch {
      setCliDetectError("Failed to auto-import from Command Code CLI");
    } finally {
      setCliDetecting(false);
    }
  };
  const bulkPlaceholder = isCloudflareAi
    ? `name1|sk-key1|acc123456\nname2|sk-key2|def789012\nsk-key-only-auto-named`
    : provider === "qoder" || provider === "qoder-cn"
      ? `name1|pt-xxxxx\nname2|pt-yyyyy\npt-only-auto-named`
      : BULK_PLACEHOLDER;

  const [mode, setMode] = useState("single");
  const [bulkText, setBulkText] = useState("");
  const [bulkUploadMode, setBulkUploadMode] = useState("replace");
  const [bulkFileInfo, setBulkFileInfo] = useState(null);
  const [bulkFileError, setBulkFileError] = useState("");
  const [bulkDragOver, setBulkDragOver] = useState(false);
  const [bulkValidate, setBulkValidate] = useState(true);
  const [bulkProgress, setBulkProgress] = useState({ current: 0, total: 0 });
  const [bulkResult, setBulkResult] = useState(null);
  const bulkFileInputRef = useRef(null);

  const bulkPlan = useMemo(
    () => planBulkImport(bulkText, existingNames, { isCloudflareAi }),
    [bulkText, existingNames, isCloudflareAi]
  );

  const handleBulkFileLoad = (file) => {
    if (!file) return;
    setBulkFileError("");
    if (file.size > 2 * 1024 * 1024) {
      setBulkFileError("File size exceeds 2 MB limit");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === "string" ? reader.result : "";
      if (!content.trim()) {
        setBulkFileError("Selected file is empty");
        return;
      }
      setBulkText((prev) => {
        if (bulkUploadMode === "append" && prev.trim()) {
          return `${prev.trimEnd()}\n${content}`;
        }
        return content;
      });
      setBulkFileInfo({ name: file.name, size: file.size });
      setBulkResult(null);
    };
    reader.onerror = () => setBulkFileError("Failed to read file");
    reader.readAsText(file);
  };

  const buildProviderSpecificData = () => {
    if (isOllamaLocal && formData.ollamaHostUrl.trim()) {
      return { baseUrl: formData.ollamaHostUrl.trim() };
    }
    if (isAzure) {
      return {
        azureEndpoint: azureData.azureEndpoint,
        apiVersion: azureData.apiVersion,
        deployment: azureData.deployment,
        organization: azureData.organization,
      };
    }
    if (isCloudflareAi) {
      return { accountId: cloudflareData.accountId };
    }
    if (usesAwsCredentialForm) {
      const data = {};
      if (bedrockData.profile.trim()) data.profile = bedrockData.profile.trim();
      if (bedrockData.region.trim()) data.region = bedrockData.region.trim();
      if (bedrockData.accessKeyId.trim()) data.accessKeyId = bedrockData.accessKeyId.trim();
      if (bedrockData.sessionToken.trim()) data.sessionToken = bedrockData.sessionToken.trim();
      return Object.keys(data).length ? data : undefined;
    }
    if (providerRegions && region) {
      return { region };
    }
    return undefined;
  };

  const apiKeySatisfied = () => {
    const psd = buildProviderSpecificData();
    if (apiKeyOptionalWith && psd?.[apiKeyOptionalWith]) return true;
    if (usesAwsCredentialForm) return !!formData.apiKey && !!psd?.accessKeyId;
    return !!formData.apiKey;
  };

  const handleValidate = async () => {
    setValidating(true);
    try {
      const res = await fetch("/api/providers/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider, apiKey: formData.apiKey, providerSpecificData: buildProviderSpecificData() }),
      });
      const data = await res.json();
      setValidationResult(data.valid ? "success" : "failed");
    } catch {
      setValidationResult("failed");
    } finally {
      setValidating(false);
    }
  };

  const handleSubmit = async () => {
    if (!provider) return;
    if (!isOllamaLocal && !apiKeySatisfied()) return;
    if (!isOllamaLocal) {
      if (!formData.name) return;
    }
    if (isCompatible && !formData.defaultModel.trim()) return;

    setSaving(true);
    try {
      let isValid = false;
      try {
        setValidating(true);
        setValidationResult(null);
        const res = await fetch("/api/providers/validate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ provider, apiKey: formData.apiKey, providerSpecificData: buildProviderSpecificData() }),
        });
        const data = await res.json();
        isValid = !!data.valid;
        setValidationResult(isValid ? "success" : "failed");
      } catch {
        setValidationResult("failed");
      } finally {
        setValidating(false);
      }

      await onSave({
        name: formData.name || (isOllamaLocal ? "Ollama Local" : ""),
        apiKey: formData.apiKey,
        defaultModel: isCompatible ? formData.defaultModel.trim() : undefined,
        priority: formData.priority,
        proxyPoolId: formData.proxyPoolId === NONE_PROXY_POOL_VALUE ? null : formData.proxyPoolId,
        testStatus: isValid ? "active" : "unknown",
        providerSpecificData: buildProviderSpecificData()
      });
    } finally {
      setSaving(false);
    }
  };

  const handleBulkSubmit = async () => {
    const plan = bulkPlan.entries;
    if (!plan.length) return;
    setSaving(true);
    setBulkResult(null);
    setBulkProgress({ current: 0, total: plan.length });
    let success = 0;
    let failed = 0;
    let done = 0;
    const queue = [...plan];
    const concurrency = Math.min(4, queue.length);

    const worker = async () => {
      while (queue.length > 0) {
        const entry = queue.shift();
        if (!entry) break;
        try {
          let isValid = false;
          if (bulkValidate) {
            try {
              const vres = await fetch("/api/providers/validate", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  provider,
                  apiKey: entry.apiKey,
                  ...(entry.providerSpecificData ? { providerSpecificData: entry.providerSpecificData } : {}),
                }),
              });
              const vdata = await vres.json().catch(() => ({}));
              isValid = !!vdata.valid;
            } catch {
              isValid = false;
            }
          }
          const res = await fetch("/api/providers", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              provider,
              apiKey: entry.apiKey,
              name: entry.name,
              priority: 1,
              testStatus: isValid ? "active" : "unknown",
              ...(entry.providerSpecificData ? { providerSpecificData: entry.providerSpecificData } : {}),
            }),
          });
          if (res.ok) success += 1;
          else failed += 1;
        } catch {
          failed += 1;
        } finally {
          done += 1;
          setBulkProgress({ current: done, total: plan.length });
        }
      }
    };

    await Promise.all(Array.from({ length: concurrency }, worker));
    setSaving(false);
    setBulkProgress({ current: 0, total: 0 });
    setBulkResult({ success, failed, duplicates: bulkPlan.duplicateCount });
    if (success > 0 && onBulkDone) onBulkDone();
  };

  if (!provider) return null;

  return (
    <Modal isOpen={isOpen} title={`Add ${providerName || provider} ${credentialLabel}`} onClose={onClose} size="lg">
      <div className="flex flex-col gap-5">
        {!usesAwsCredentialForm && (
          <div className="inline-flex rounded-2xl glass-pill p-1 gap-1">
            <button
              type="button"
              onClick={() => { setMode("single"); setBulkResult(null); }}
              className={`flex-1 px-4 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                mode === "single"
                  ? "bg-primary text-white shadow-sm"
                  : "text-text-muted hover:text-text-main"
              }`}
            >
              Single
            </button>
            <button
              type="button"
              onClick={() => { setMode("bulk"); setBulkResult(null); }}
              className={`flex-1 px-4 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                mode === "bulk"
                  ? "bg-primary text-white shadow-sm"
                  : "text-text-muted hover:text-text-main"
              }`}
            >
              Bulk Add
            </button>
          </div>
        )}

        {mode === "bulk" && (
          <div className="flex flex-col gap-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-text-muted leading-relaxed">
                {isCloudflareAi
                  ? <>Format: <code className="px-1.5 py-0.5 rounded-md bg-surface-2 font-mono">name|apiKey|accountId</code>, CSV, or JSON.</>
                  : provider === "qoder" || provider === "qoder-cn"
                    ? <>Format: <code className="px-1.5 py-0.5 rounded-md bg-surface-2 font-mono">name|pt-...</code>, <code className="px-1.5 py-0.5 rounded-md bg-surface-2 font-mono">pt-...</code>, CSV, or JSON.</>
                    : <>Format: <code className="px-1.5 py-0.5 rounded-md bg-surface-2 font-mono">name|apiKey</code>, <code className="px-1.5 py-0.5 rounded-md bg-surface-2 font-mono">apiKey</code>, CSV, or JSON.</>
                }
              </p>
              <div className="flex flex-wrap items-center gap-1.5">
                <input
                  ref={bulkFileInputRef}
                  type="file"
                  accept=".txt,.csv,.json,text/*"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) handleBulkFileLoad(file);
                    e.target.value = "";
                  }}
                />
                <Select
                  size="xs"
                  searchable={false}
                  value={bulkUploadMode}
                  onChange={(e) => setBulkUploadMode(e.target.value)}
                  disabled={saving}
                  options={[
                    { value: "replace", label: "File: Replace" },
                    { value: "append", label: "File: Append" },
                  ]}
                  className="w-28"
                />
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => bulkFileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-2.5 h-7 rounded-lg glass-pill text-text-main text-[11px] font-medium hover:border-primary/40 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <Upload className="size-3" />
                  <span>Upload .txt / .csv / .json</span>
                </button>
              </div>
            </div>

            {bulkFileInfo && (
              <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-primary/8 border border-primary/20 text-[11px]">
                <div className="flex items-center gap-2 min-w-0">
                  <FileText className="size-3.5 text-primary shrink-0" />
                  <span className="font-mono truncate text-text-main">{bulkFileInfo.name}</span>
                  <span className="text-text-muted shrink-0">({Math.max(1, Math.round(bulkFileInfo.size / 1024))} KB)</span>
                </div>
                <button
                  type="button"
                  onClick={() => setBulkFileInfo(null)}
                  className="text-text-muted hover:text-text-main cursor-pointer"
                >
                  <X className="size-3.5" />
                </button>
              </div>
            )}

            {bulkFileError && (
              <div className="text-xs font-medium px-3 py-2 rounded-xl bg-rose-500/10 text-rose-500">
                {bulkFileError}
              </div>
            )}

            <textarea
              className={`glass-input w-full rounded-2xl p-4 text-xs font-mono text-text-main resize-y min-h-[160px] focus:outline-none focus:ring-2 focus:ring-brand-500/30 focus:border-brand-500/40 transition-all ${
                bulkDragOver ? "ring-2 ring-primary border-primary bg-primary/5" : ""
              }`}
              placeholder={`${bulkPlaceholder}\n# Or drag & drop .txt, .csv, or .json file here`}
              value={bulkText}
              disabled={saving}
              onChange={(e) => setBulkText(e.target.value)}
              onDragOver={(e) => {
                e.preventDefault();
                setBulkDragOver(true);
              }}
              onDragLeave={() => setBulkDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setBulkDragOver(false);
                const file = e.dataTransfer.files?.[0];
                if (file) handleBulkFileLoad(file);
              }}
            />

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {bulkText.trim() && (
                  <>
                    <Badge variant="success">Ready: {bulkPlan.entries.length}</Badge>
                    {bulkPlan.duplicateCount > 0 && (
                      <Badge variant="default">Duplicates skipped: {bulkPlan.duplicateCount}</Badge>
                    )}
                  </>
                )}
              </div>
              <label className="inline-flex items-center gap-2 text-xs text-text-muted cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={bulkValidate}
                  onChange={(e) => setBulkValidate(e.target.checked)}
                  disabled={saving}
                  className="size-3.5 rounded border-black/20 dark:border-white/20"
                />
                <span>Validate keys before saving</span>
              </label>
            </div>

            {saving && bulkProgress.total > 0 && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs text-text-muted">
                  <span>{bulkValidate ? "Validating & adding keys..." : "Adding keys..."}</span>
                  <span className="font-mono">{bulkProgress.current} / {bulkProgress.total}</span>
                </div>
                <div className="h-2 w-full rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
                  <div
                    className="h-full bg-primary rounded-full transition-all duration-200"
                    style={{ width: `${Math.round((bulkProgress.current / bulkProgress.total) * 100)}%` }}
                  />
                </div>
              </div>
            )}

            {bulkResult && (
              <div className={`text-xs font-medium px-3.5 py-2.5 rounded-xl ${bulkResult.failed > 0 ? "bg-amber-500/10 text-amber-500" : "bg-emerald-500/10 text-emerald-500"}`}>
                ✓ {bulkResult.success} added{bulkResult.duplicates > 0 ? `, ${bulkResult.duplicates} duplicate skipped` : ""}{bulkResult.failed > 0 ? `, ✗ ${bulkResult.failed} failed` : ""}
              </div>
            )}
            <div className="flex flex-col-reverse sm:flex-row gap-3 pt-3 border-t border-border-subtle">
              <Button onClick={onClose} variant="ghost" fullWidth disabled={saving}>Cancel</Button>
              <Button onClick={handleBulkSubmit} fullWidth disabled={saving || bulkPlan.entries.length === 0}>
                {saving
                  ? `Adding ${bulkProgress.current}/${bulkProgress.total}...`
                  : `Add ${bulkPlan.entries.length || ""} ${bulkPlan.entries.length === 1 ? "Key" : "Keys"}`.trim()}
              </Button>
            </div>
          </div>
        )}

        {mode === "single" && (<>
        <Input
          label="Name"
          value={formData.name}
          onChange={(e) => setFormData({ ...formData, name: e.target.value })}
          placeholder={isOllamaLocal ? "Ollama Local" : "Production Key"}
          inputClassName="h-10 py-2"
        />
        {isOllamaLocal && (
          <div className="flex flex-col gap-1.5">
            <label className="text-sm font-medium text-text-main">Ollama Host URL</label>
            <div className="flex items-center gap-2 min-w-0">
              <Input
                value={formData.ollamaHostUrl}
                onChange={(e) => setFormData({ ...formData, ollamaHostUrl: e.target.value })}
                placeholder="http://localhost:11434"
                className="flex-1 min-w-0"
                inputClassName="h-10 py-2 font-mono text-sm"
              />
              <Button onClick={handleValidate} disabled={validating || saving} variant="secondary" className="h-10 shrink-0">
                {validating ? "Checking..." : "Check"}
              </Button>
            </div>
          </div>
        )}
        {provider === "commandcode" && (
          <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-[10px] bg-surface-2 border border-border">
            <div className="min-w-0 flex-1">
              <div className="text-xs font-medium text-text-main">Command Code CLI detected?</div>
              <div className="text-xs text-text-muted">Import API key directly from ~/.commandcode/auth.json</div>
              {cliDetectError && <div className="text-xs text-red-400 mt-1">{cliDetectError}</div>}
            </div>
            <Button
              size="sm"
              variant="secondary"
              onClick={handleCommandCodeAutoImport}
              disabled={cliDetecting || saving}
              className="shrink-0"
            >
              {cliDetecting ? "Importing..." : "Import from CLI"}
            </Button>
          </div>
        )}
        {!isOllamaLocal && (
          <div className="flex flex-col gap-1.5">
            <label className="text-sm font-medium text-text-main">{credentialLabel}</label>
            <div className="flex items-center gap-2 min-w-0">
              <Input
                type={isCookie ? "text" : "password"}
                value={formData.apiKey}
                onChange={(e) => setFormData({ ...formData, apiKey: e.target.value })}
                placeholder={credentialPlaceholder}
                className="flex-1 min-w-0"
                inputClassName="h-10 py-2 font-mono text-sm"
              />
              <Button onClick={handleValidate} disabled={!apiKeySatisfied() || validating || saving} variant="secondary" className="h-10 shrink-0">
                {validating ? "Checking..." : "Check"}
              </Button>
            </div>
          </div>
        )}
        {isXaiApiKey && (
          <p className="text-xs text-text-muted">
            Use a direct xAI API key from console.x.ai. This is separate from Grok Build OAuth.
          </p>
        )}
        {isCookie && authHint && (
          <p className="text-xs text-text-muted">
            {authHint}
            {website && (
              <>
                {" "}
                <a href={website} target="_blank" rel="noopener noreferrer" className="text-primary underline">
                  Open {website.replace(/^https?:\/\//, "")}
                </a>
              </>
            )}
          </p>
        )}
        {providerRegions && (
          <Select
            label="Region"
            value={region}
            onChange={(e) => setRegion(e.target.value)}
            options={providerRegions.map((r) => ({ value: r.id, label: r.label }))}
          />
        )}
        {isCompatible && (
          <Input
            label="Default Model"
            value={formData.defaultModel}
            onChange={(e) => setFormData({ ...formData, defaultModel: e.target.value })}
            placeholder={isAnthropic ? "claude-3-5-sonnet-latest" : "gpt-4o-mini"}
            inputClassName="h-10 py-2"
          />
        )}
        {isOllamaLocal && (
          <p className="text-xs text-text-muted">
            Leave blank to use <code>http://localhost:11434</code>. For remote Ollama, enter the full host URL (e.g. <code>http://192.168.1.10:11434</code>).
          </p>
        )}
        {validationResult && (
          <div className="flex items-center">
            <Badge variant={validationResult === "success" ? "success" : "error"}>
              {validationResult === "success" ? "Valid Key" : "Invalid Key"}
            </Badge>
          </div>
        )}
        {error && (
          <p className="text-xs text-red-500 break-words">{error}</p>
        )}
        {isCompatible && (
          <p className="text-xs text-text-muted">
            Enter the model ID exactly as your compatible endpoint expects it. This model will be saved as the connection default.
          </p>
        )}
        {isCloudflareAi && (
          <div className="bg-surface-2/60 p-4 rounded-xl border border-border">
            <h3 className="font-semibold mb-3 text-sm">Cloudflare Workers AI</h3>
            <Input
              label="Account ID"
              value={cloudflareData.accountId}
              onChange={(e) => setCloudflareData({ ...cloudflareData, accountId: e.target.value })}
              placeholder="abc123def456..."
              inputClassName="h-10 py-2"
            />
            <p className="text-xs text-text-muted mt-2">
              Find your Account ID in the right sidebar of <a href="https://dash.cloudflare.com" target="_blank" rel="noopener noreferrer" className="text-primary underline">dash.cloudflare.com</a>
            </p>
          </div>
        )}
        {usesAwsCredentialForm && (
          <div className="bg-surface-2/60 p-4 rounded-xl border border-border">
            <h3 className="font-semibold mb-3 text-sm">AWS Bedrock Credentials</h3>
            <div className="flex flex-col gap-3">
              <Input
                label="AWS Profile (SSO — recommended)"
                value={bedrockData.profile}
                onChange={(e) => setBedrockData({ ...bedrockData, profile: e.target.value })}
                placeholder="my-sso-profile"
              />
              <Input
                label="Region"
                value={bedrockData.region}
                onChange={(e) => setBedrockData({ ...bedrockData, region: e.target.value })}
                placeholder="us-east-1"
              />
            </div>
            <p className="text-xs text-text-muted mt-2">
              Set a profile from <code>~/.aws/config</code> and leave the API key empty, then run
              {" "}<code>aws sso login --profile {bedrockData.profile || "my-sso-profile"}</code>.
              Credentials refresh automatically.
            </p>
            <div className="flex flex-col gap-3 mt-4">
              <Input
                label="Access Key ID (only for static keys)"
                value={bedrockData.accessKeyId}
                onChange={(e) => setBedrockData({ ...bedrockData, accessKeyId: e.target.value })}
                placeholder="AKIA..."
              />
              <Input
                label="Session Token (only for temporary ASIA… keys)"
                type="password"
                value={bedrockData.sessionToken}
                onChange={(e) => setBedrockData({ ...bedrockData, sessionToken: e.target.value })}
                placeholder="FwoGZXIvYXdz..."
              />
            </div>
            <p className="text-xs text-text-muted mt-2">
              For static keys instead: put the AWS <strong>secret</strong> access key in the API Key
              field above and the access key id here. A profile, if set, takes precedence.
            </p>
          </div>
        )}
        {isAzure && (
          <div className="bg-surface-2/60 p-4 rounded-xl border border-border">
            <h3 className="font-semibold mb-3 text-sm">Azure OpenAI Configuration</h3>
            <div className="flex flex-col gap-3">
              <Input
                label="Azure Endpoint"
                value={azureData.azureEndpoint}
                onChange={(e) => setAzureData({ ...azureData, azureEndpoint: e.target.value })}
                placeholder="https://your-resource.openai.azure.com"
              />
              <Input
                label="Deployment Name"
                value={azureData.deployment}
                onChange={(e) => setAzureData({ ...azureData, deployment: e.target.value })}
                placeholder="gpt-4"
              />
              <Input
                label="API Version"
                value={azureData.apiVersion}
                onChange={(e) => setAzureData({ ...azureData, apiVersion: e.target.value })}
                placeholder="2024-10-01-preview"
              />
              <Input
                label="Organization"
                value={azureData.organization}
                onChange={(e) => setAzureData({ ...azureData, organization: e.target.value })}
                placeholder="Organization ID"
              />
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Input
            label="Priority"
            type="number"
            value={formData.priority}
            onChange={(e) => setFormData({ ...formData, priority: Number.parseInt(e.target.value) || 1 })}
            inputClassName="h-10 py-2"
          />

          <Select
            label="Proxy Pool"
            value={formData.proxyPoolId}
            onChange={(e) => setFormData({ ...formData, proxyPoolId: e.target.value })}
            options={[
              { value: NONE_PROXY_POOL_VALUE, label: "None" },
              ...(proxyPools || []).map((pool) => ({ value: pool.id, label: pool.name })),
            ]}
            placeholder="None"
            selectClassName="h-10 py-2"
          />
        </div>

        {(proxyPools || []).length === 0 && (
          <p className="text-xs text-text-muted">
            No active proxy pools available. Create one in Proxy Pools first if needed.
          </p>
        )}

        <div className="flex flex-col-reverse sm:flex-row gap-2 pt-2 border-t border-border-subtle">
          <Button onClick={onClose} variant="ghost" fullWidth>
            Cancel
          </Button>
          <Button onClick={handleSubmit} fullWidth disabled={saving || (!isOllamaLocal && (!formData.name || !apiKeySatisfied())) || (isCompatible && !formData.defaultModel.trim()) || (isAzure && (!azureData.azureEndpoint || !azureData.deployment || !azureData.organization)) || (isCloudflareAi && !cloudflareData.accountId)}>
            {saving ? "Saving..." : "Save"}
          </Button>
        </div>
        </>)}
      </div>
    </Modal>
  );
}

AddApiKeyModal.propTypes = {
  isOpen: PropTypes.bool.isRequired,
  provider: PropTypes.string,
  providerName: PropTypes.string,
  isCompatible: PropTypes.bool,
  isAnthropic: PropTypes.bool,
  authType: PropTypes.string,
  authHint: PropTypes.string,
  website: PropTypes.string,
  proxyPools: PropTypes.arrayOf(PropTypes.shape({
    id: PropTypes.string,
    name: PropTypes.string,
  })),
  error: PropTypes.string,
  existingNames: PropTypes.arrayOf(PropTypes.string),
  onSave: PropTypes.func.isRequired,
  onBulkDone: PropTypes.func,
  onClose: PropTypes.func.isRequired,
};
