"use client";

import { useEffect } from "react";
import { cn } from "@/shared/utils/cn";
import { useTranslate } from "@/i18n/useTranslate";
import Button from "./Button";
import Tooltip from "./Tooltip";

export default function Modal({
  isOpen,
  onClose,
  title,
  children,
  footer,
  size = "md",
  closeOnOverlay = true,
  showTrafficLights = true,
  className,
  bodyClassName,
  zIndexClass = "z-50",
}) {
  const { t } = useTranslate();
  const sizes = {
    sm: "max-w-md",
    md: "max-w-lg",
    lg: "max-w-xl",
    xl: "max-w-2xl",
    full: "max-w-5xl",
  };

  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => { document.body.style.overflow = ""; };
  }, [isOpen]);

  useEffect(() => {
    const handleEscape = (e) => {
      if (e.key === "Escape" && isOpen) onClose();
    };
    document.addEventListener("keydown", handleEscape);
    return () => document.removeEventListener("keydown", handleEscape);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div className={cn("fixed inset-0 flex items-center justify-center p-4 sm:p-6", zIndexClass)}>
      <div
        className="absolute inset-0 bg-black/45 backdrop-blur-md fade-in"
        onClick={closeOnOverlay ? onClose : undefined}
      />

      <div
        className={cn(
          "relative w-full glass-modal rounded-3xl overflow-hidden scale-in",
          sizes[size] || sizes.md,
          className
        )}
      >
        {(title || showTrafficLights) && (
          <div className="flex items-center justify-between gap-3 px-5 sm:px-7 py-4 border-b border-border/60">
            <div className="flex items-center min-w-0 flex-1">
              {showTrafficLights && (
                <div className="hidden md:flex items-center gap-2 mr-3.5 shrink-0">
                  <Tooltip text={t("Close")} position="top" color="#FF5F56">
                    <button
                      onClick={onClose}
                      aria-label={t("Close")}
                      title={t("Close")}
                      className="w-3.5 h-3.5 rounded-full bg-[#FF5F56] hover:brightness-90 transition-all cursor-pointer flex items-center justify-center group/dot"
                    >
                      <span className="text-[8px] font-bold text-white opacity-0 group-hover/dot:opacity-100 transition-opacity leading-none">✕</span>
                    </button>
                  </Tooltip>
                  <div className="w-3.5 h-3.5 rounded-full bg-black/10 dark:bg-white/15 cursor-not-allowed" />
                  <div className="w-3.5 h-3.5 rounded-full bg-black/10 dark:bg-white/15 cursor-not-allowed" />
                </div>
              )}
              {title && (
                <h2 className="text-base sm:text-lg font-semibold text-text-main tracking-tight truncate min-w-0">{title}</h2>
              )}
            </div>
            <button
              onClick={onClose}
              aria-label={t("Close")}
              className="md:hidden shrink-0 p-2 rounded-xl text-text-muted hover:bg-black/5 dark:hover:bg-white/10 hover:text-text-main transition-colors"
            >
              <span className="material-symbols-outlined text-[20px]">close</span>
            </button>
          </div>
        )}

        <div className={cn("p-5 sm:p-7 max-h-[calc(86vh-110px)] overflow-y-auto custom-scrollbar", bodyClassName)}>{children}</div>

        {footer && (
          <div className="flex flex-wrap items-center justify-end gap-3 px-5 sm:px-7 py-4 border-t border-border/60">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

export function ConfirmModal({
  isOpen,
  onClose,
  onConfirm,
  title = "Confirm",
  message,
  confirmText = "Confirm",
  cancelText = "Cancel",
  variant = "danger",
  loading = false,
  zIndexClass = "z-50",
}) {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      size="sm"
      closeOnOverlay={!loading}
      zIndexClass={zIndexClass}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={loading}>
            {cancelText}
          </Button>
          <Button variant={variant} onClick={onConfirm} loading={loading}>
            {confirmText}
          </Button>
        </>
      }
    >
      <p className="text-sm text-text-muted leading-relaxed whitespace-pre-line">{message}</p>
    </Modal>
  );
}
