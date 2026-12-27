"use client";

import { useEffect, useState } from "react";
import PropTypes from "prop-types";
import { Button, Input, Modal, Select, Toggle } from "@/shared/components";
import {
  CAPACITY_META,
  MEDIA_GENERATOR_KINDS,
  MEDIA_GENERATOR_META,
  STT_TRANSPORT_META,
  STT_TRANSPORTS,
  sanitizeMediaKinds,
} from "@/shared/constants/models";
import { useTranslate } from "@/i18n/useTranslate";

const buildCapsState = (caps) =>
  Object.fromEntries(Object.keys(CAPACITY_META).map((key) => [key, Boolean(caps?.[key])]));

export default function EditModelModal({
  isOpen,
  model,
  providerAlias,
  providerDisplayAlias,
  onSave,
  onClose,
}) {
  const { t } = useTranslate();
  const [modelId, setModelId] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [alias, setAlias] = useState("");
  const [caps, setCaps] = useState(() => buildCapsState());
  const [mediaKinds, setMediaKinds] = useState([]);
  const [chatEnabled, setChatEnabled] = useState(true);
  const [transport, setTransport] = useState("");
  const [saving, setSaving] = useState(false);

  const isCustom = Boolean(model?.isCustom);
  const modelType = model?.type || "llm";
  const isMediaGenerator = mediaKinds.length > 0;

  useEffect(() => {
    if (!isOpen || !model) return;
    setModelId(model.id || "");
    setDisplayName(model.name || model.id || "");
    setAlias(model.alias || "");
    setCaps(buildCapsState(model.caps));
    setMediaKinds(sanitizeMediaKinds(model.mediaKinds));
    setChatEnabled(model.chatEnabled !== false);
    setTransport(model.transport || "");
  }, [isOpen, model]);

  const stripPrefix = (val) => {
    const clean = String(val || "").trim();
    const prefix = `${providerAlias}/`;
    return clean.startsWith(prefix) ? clean.slice(prefix.length) : clean;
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

  const handleSave = async () => {
    const nextId = isCustom ? stripPrefix(modelId) : (model?.id || "");
    if (!nextId || saving) return;
    const cleanMediaKinds = sanitizeMediaKinds(mediaKinds);
    const effectiveChatEnabled = cleanMediaKinds.length > 0 ? chatEnabled : true;
    setSaving(true);
    try {
      await onSave({
        originalId: model.id,
        id: nextId,
        name: displayName.trim() || nextId,
        alias: alias.trim(),
        originalAlias: model.alias || "",
        type: modelType,
        isCustom,
        caps: modelType === "llm" ? caps : undefined,
        mediaKinds: cleanMediaKinds,
        chatEnabled: effectiveChatEnabled,
        transport: (modelType === "stt" || cleanMediaKinds.includes("stt")) ? transport : undefined,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={t("Edit Model")} size="md">
      <div className="flex flex-col gap-4">
        <Input
          label={t("Model ID")}
          value={modelId}
          onChange={(e) => setModelId(e.target.value)}
          disabled={!isCustom || saving}
          placeholder="e.g. gpt-4o"
          hint={`${providerDisplayAlias}/${stripPrefix(modelId) || "model-id"}`}
        />

        <Input
          label={t("Display Name")}
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
          disabled={saving}
          placeholder={t("Optional friendly name")}
        />

        <Input
          label={t("Short Alias")}
          value={alias}
          onChange={(e) => setAlias(e.target.value)}
          disabled={saving}
          placeholder={t("Optional alias (e.g. fast, smart)")}
          hint={t("Leave empty to remove existing alias.")}
        />

        {modelType === "llm" && (
          <div>
            <label className="text-sm font-medium text-text-main mb-2 block">{t("Capabilities")}</label>
            <div className="flex flex-wrap gap-4">
              {Object.entries(CAPACITY_META).map(([key, meta]) => (
                <Toggle
                  key={key}
                  checked={!!caps[key]}
                  onChange={(v) => setCaps((prev) => ({ ...prev, [key]: v }))}
                  label={meta.label}
                  description={meta.desc}
                  size="sm"
                  disabled={saving}
                />
              ))}
            </div>
          </div>
        )}

        {modelType === "llm" && (
          <div className="rounded-xl border border-border/70 bg-surface-2/35 p-3.5 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-medium text-text-main">{t("Media Generator")}</p>
                <p className="text-xs text-text-muted">
                  {t("Enable to expose this model in Media Providers (e.g. Image, Video, TTS, STT, Embedding).")}
                </p>
              </div>
              <Toggle
                checked={isMediaGenerator}
                onChange={toggleMediaGenerator}
                size="sm"
                disabled={saving}
              />
            </div>

            {isMediaGenerator && (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {MEDIA_GENERATOR_KINDS.map((kind) => {
                    const meta = MEDIA_GENERATOR_META[kind];
                    const active = mediaKinds.includes(kind);
                    return (
                      <button
                        key={kind}
                        type="button"
                        onClick={() => toggleMediaKind(kind)}
                        disabled={saving}
                        className={`flex items-center gap-2.5 rounded-xl border px-3 py-2 text-left transition-colors cursor-pointer ${
                          active
                            ? "border-primary/60 bg-primary/10 text-primary"
                            : "border-border/70 bg-bg/60 text-text-muted hover:border-primary/35 hover:text-text-main"
                        }`}
                      >
                        <span className={`material-symbols-outlined text-[17px] shrink-0 ${active ? "text-primary" : meta.color}`}>
                          {meta.icon}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-semibold truncate">{t(meta.label)}</p>
                          <p className="text-[10px] text-text-muted truncate">{meta.desc}</p>
                        </div>
                        <span className="material-symbols-outlined text-[16px] shrink-0">
                          {active ? "check_circle" : "radio_button_unchecked"}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div className="pt-2 border-t border-border/50 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-text-main">{t("Also Supports Chat / LLM")}</p>
                    <p className="text-[11px] text-text-muted">
                      {t("Turn off if this model is strictly a media generator (e.g. image-only model).")}
                    </p>
                  </div>
                  <Toggle
                    checked={chatEnabled}
                    onChange={setChatEnabled}
                    size="sm"
                    disabled={saving}
                  />
                </div>
              </>
            )}
          </div>
        )}

        {(modelType === "stt" || mediaKinds.includes("stt")) && isCustom && (
          <Select
            label={t("Transport")}
            value={transport}
            onChange={(e) => setTransport(e.target.value)}
            placeholder={t("Provider default (REST)")}
            options={STT_TRANSPORTS.map((item) => ({ value: item, label: STT_TRANSPORT_META[item].label }))}
          />
        )}

        <div className="grid grid-cols-2 gap-2 pt-2">
          <Button variant="ghost" fullWidth onClick={onClose} disabled={saving}>
            {t("Cancel")}
          </Button>
          <Button fullWidth onClick={handleSave} disabled={!modelId.trim() || saving} loading={saving}>
            {saving ? t("Saving...") : t("Save Changes")}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

EditModelModal.propTypes = {
  isOpen: PropTypes.bool.isRequired,
  model: PropTypes.object,
  providerAlias: PropTypes.string.isRequired,
  providerDisplayAlias: PropTypes.string.isRequired,
  onSave: PropTypes.func.isRequired,
  onClose: PropTypes.func.isRequired,
};
