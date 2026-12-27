"use client";

import { useEffect, useState } from "react";
import PropTypes from "prop-types";
import { Button, Input, Modal, Select, Toggle } from "@/shared/components";
import { CAPACITY_META, STT_TRANSPORT_META, STT_TRANSPORTS } from "@/shared/constants/models";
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
  const [transport, setTransport] = useState("");
  const [saving, setSaving] = useState(false);

  const isCustom = Boolean(model?.isCustom);
  const modelType = model?.type || "llm";

  useEffect(() => {
    if (!isOpen || !model) return;
    setModelId(model.id || "");
    setDisplayName(model.name || model.id || "");
    setAlias(model.alias || "");
    setCaps(buildCapsState(model.caps));
    setTransport(model.transport || "");
  }, [isOpen, model]);

  const stripPrefix = (val) => {
    const clean = String(val || "").trim();
    const prefix = `${providerAlias}/`;
    return clean.startsWith(prefix) ? clean.slice(prefix.length) : clean;
  };

  const handleSave = async () => {
    const nextId = isCustom ? stripPrefix(modelId) : (model?.id || "");
    if (!nextId || saving) return;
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
        transport: modelType === "stt" ? transport : undefined,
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

        {modelType === "stt" && isCustom && (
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
