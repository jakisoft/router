"use client";

import { useEffect, useRef, useState } from "react";
import Modal from "./Modal";
import Button from "./Button";
import Input from "./Input";
import { useDialogStore } from "@/store/dialogStore";
import { useTranslate } from "@/i18n/useTranslate";

export default function GlobalDialogHost() {
  const current = useDialogStore((state) => state.queue[0] || null);
  const closeCurrent = useDialogStore((state) => state.closeCurrent);
  const { t } = useTranslate();
  const [promptValue, setPromptValue] = useState("");
  const inputRef = useRef(null);

  useEffect(() => {
    if (!current) return;
    if (current.mode === "prompt") {
      setPromptValue(current.defaultValue || "");
      const id = setTimeout(() => {
        inputRef.current?.focus();
        inputRef.current?.select?.();
      }, 30);
      return () => clearTimeout(id);
    }
  }, [current]);

  if (!current) return null;

  const handleCancel = () => {
    if (current.mode === "confirm") closeCurrent(false);
    else if (current.mode === "prompt") closeCurrent(null);
    else closeCurrent(true);
  };

  const handleConfirm = () => {
    if (current.mode === "confirm") closeCurrent(true);
    else if (current.mode === "prompt") closeCurrent(promptValue);
    else closeCurrent(true);
  };

  return (
    <Modal
      isOpen={true}
      onClose={handleCancel}
      title={t(current.title)}
      size="sm"
      zIndexClass="z-[90]"
      footer={
        <>
          {current.mode !== "alert" && (
            <Button variant="ghost" onClick={handleCancel}>
              {t(current.cancelText || "Cancel")}
            </Button>
          )}
          <Button variant={current.variant || "primary"} onClick={handleConfirm}>
            {t(current.confirmText || "OK")}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        {current.message && (
          <p className="text-sm text-text-muted leading-relaxed whitespace-pre-line break-words">
            {t(current.message)}
          </p>
        )}
        {current.mode === "prompt" && (
          <Input
            ref={inputRef}
            value={promptValue}
            onChange={(e) => setPromptValue(e.target.value)}
            placeholder={t(current.placeholder || "")}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                handleConfirm();
              }
            }}
          />
        )}
      </div>
    </Modal>
  );
}
