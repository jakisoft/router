"use client";

import { useState } from "react";
import PropTypes from "prop-types";
import { SlidersHorizontal, ShieldCheck, ShieldAlert } from "lucide-react";
import { Button, Modal } from "@/shared/components";
import KeyAccessEditor from "./KeyAccessEditor";

export default function KeyAccessControls({
  apiKey,
  onChange,
  accessOptions = { prefixes: [], modelsByPrefix: {}, allModels: [] },
  optionsLoading = false,
  onOpenOptions,
}) {
  const access = apiKey.access || {
    restricted: false,
    prefixMode: "all",
    prefixes: [],
    modelMode: "all",
    models: [],
  };

  const prefixMode = access.prefixMode || "all";
  const prefixes = access.prefixes || [];
  const modelMode = access.modelMode || "all";
  const models = access.models || [];
  const isRestricted = Boolean(access.restricted || prefixMode === "custom" || modelMode === "custom");

  const [editOpen, setEditOpen] = useState(false);
  const [draft, setDraft] = useState({
    prefixMode,
    prefixes,
    modelMode,
    models,
  });
  const [saving, setSaving] = useState(false);

  const openEditor = () => {
    setDraft({
      prefixMode: access.prefixMode || "all",
      prefixes: [...(access.prefixes || [])],
      modelMode: access.modelMode || "all",
      models: [...(access.models || [])],
    });
    if (onOpenOptions) onOpenOptions();
    setEditOpen(true);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await onChange({
        prefixMode: draft.prefixMode,
        prefixes: draft.prefixMode === "custom" ? draft.prefixes : [],
        modelMode: draft.modelMode,
        models: draft.modelMode === "custom" ? draft.models : [],
      });
      setEditOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const handleResetAll = async () => {
    setSaving(true);
    try {
      await onChange({
        prefixMode: "all",
        prefixes: [],
        modelMode: "all",
        models: [],
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-w-0" data-testid="key-access">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
          {!isRestricted ? (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 text-[11px] font-medium">
              <ShieldCheck className="size-3.5 shrink-0" />
              <span>All Prefixes</span>
              <span className="opacity-60">•</span>
              <span>All Models</span>
            </span>
          ) : (
            <>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 text-[11px] font-medium">
                <ShieldAlert className="size-3 shrink-0" />
                <span>Restricted</span>
              </span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-surface-2 border border-border/60 text-[11px] text-text-muted">
                <span>Prefixes:</span>
                {prefixMode === "all" ? (
                  <strong className="text-text-main font-medium">All</strong>
                ) : prefixes.length === 0 ? (
                  <strong className="text-red-500 font-medium">None</strong>
                ) : (
                  <span className="inline-flex flex-wrap items-center gap-1">
                    {prefixes.slice(0, 4).map((p) => (
                      <code key={p} className="px-1.5 py-0.2 rounded bg-primary/10 text-primary font-mono text-[10px]" data-i18n-skip="true">
                        {p}
                      </code>
                    ))}
                    {prefixes.length > 4 && (
                      <span className="text-[10px] text-text-muted" data-i18n-skip="true">+{prefixes.length - 4}</span>
                    )}
                  </span>
                )}
              </span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-surface-2 border border-border/60 text-[11px] text-text-muted">
                <span>Models:</span>
                {modelMode === "all" ? (
                  <strong className="text-text-main font-medium">All</strong>
                ) : models.length === 0 ? (
                  <strong className="text-red-500 font-medium">None</strong>
                ) : (
                  <span className="inline-flex flex-wrap items-center gap-1">
                    {models.slice(0, 3).map((m) => (
                      <code key={m} className="px-1.5 py-0.2 rounded bg-primary/10 text-primary font-mono text-[10px] max-w-[160px] truncate" data-i18n-skip="true">
                        {m}
                      </code>
                    ))}
                    {models.length > 3 && (
                      <span className="text-[10px] text-text-muted" data-i18n-skip="true">+{models.length - 3}</span>
                    )}
                  </span>
                )}
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {isRestricted && (
            <button
              type="button"
              disabled={saving}
              onClick={handleResetAll}
              className="px-2 py-1 rounded-lg text-[11px] font-medium text-text-muted hover:text-text-main hover:bg-surface-2 transition-colors cursor-pointer"
            >
              Allow All
            </button>
          )}
          <button
            type="button"
            onClick={openEditor}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-border/70 bg-surface hover:bg-surface-2 text-text-main text-[11px] font-medium transition-colors cursor-pointer"
          >
            <SlidersHorizontal className="size-3" />
            <span>Access Scope</span>
          </button>
        </div>
      </div>

      <Modal
        isOpen={editOpen}
        title={`Access Scope — ${apiKey.name || "API Key"}`}
        size="lg"
        onClose={() => !saving && setEditOpen(false)}
      >
        <div className="flex flex-col gap-4">
          <KeyAccessEditor
            value={draft}
            onChange={setDraft}
            accessOptions={accessOptions}
            loading={optionsLoading}
          />
          <div className="flex flex-col-reverse sm:flex-row gap-2">
            <Button
              variant="ghost"
              fullWidth
              disabled={saving}
              onClick={() => setEditOpen(false)}
            >
              Cancel
            </Button>
            <Button
              fullWidth
              disabled={saving}
              onClick={handleSave}
            >
              {saving ? "Saving..." : "Save Access"}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

KeyAccessControls.propTypes = {
  apiKey: PropTypes.shape({
    id: PropTypes.string.isRequired,
    name: PropTypes.string,
    access: PropTypes.shape({
      restricted: PropTypes.bool,
      allow: PropTypes.arrayOf(PropTypes.string),
      prefixMode: PropTypes.oneOf(["all", "custom"]),
      prefixes: PropTypes.arrayOf(PropTypes.string),
      modelMode: PropTypes.oneOf(["all", "custom"]),
      models: PropTypes.arrayOf(PropTypes.string),
    }),
  }).isRequired,
  onChange: PropTypes.func.isRequired,
  accessOptions: PropTypes.object,
  optionsLoading: PropTypes.bool,
  onOpenOptions: PropTypes.func,
};
