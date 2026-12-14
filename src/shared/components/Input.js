"use client";

import { useId } from "react";
import { X } from "lucide-react";
import { cn } from "@/shared/utils/cn";

export default function Input({
  label,
  type = "text",
  placeholder,
  value,
  onChange,
  error,
  hint,
  icon,
  disabled = false,
  required = false,
  clearable = true,
  className,
  inputClassName,
  ...props
}) {
  const autoId = useId();
  const inputId = props.id || autoId;
  const canClear =
    clearable &&
    !disabled &&
    !props.readOnly &&
    type !== "password" &&
    typeof onChange === "function" &&
    typeof value === "string" &&
    value.length > 0;

  const handleClear = () => {
    onChange({ target: { value: "", name: props.name || "" } });
  };

  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      {label && (
        <label htmlFor={inputId} className="text-xs font-medium text-text-main tracking-tight">
          {label}
          {required && <span className="text-rose-500 ml-1">*</span>}
        </label>
      )}
      <div className="relative">
        {icon && (
          <div className="absolute inset-y-0 left-0 flex items-center pl-3 pointer-events-none text-text-muted">
            <span className="material-symbols-outlined text-[18px]">{icon}</span>
          </div>
        )}
        <input
          {...props}
          id={inputId}
          type={type}
          placeholder={placeholder}
          value={value}
          onChange={onChange}
          disabled={disabled}
          className={cn(
            "w-full py-2.5 px-3.5 text-sm text-text-main glass-input rounded-xl",
            "placeholder-text-muted/65",
            "focus:outline-none disabled:opacity-50 disabled:cursor-not-allowed",
            "text-[16px] sm:text-sm",
            icon && "pl-10",
            canClear && "pr-8",
            error && "ring-1 ring-rose-500/70 focus:ring-2 focus:ring-rose-500/35 border-rose-500/50",
            inputClassName
          )}
        />
        {canClear && (
          <button
            type="button"
            onClick={handleClear}
            aria-label="Clear input"
            className="absolute right-2 top-1/2 -translate-y-1/2 size-5 rounded-full flex items-center justify-center text-text-muted hover:text-text-main hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
          >
            <X className="size-3.5" />
          </button>
        )}
      </div>
      {error && (
        <p className="text-xs text-rose-500 flex items-center gap-1">
          <span className="material-symbols-outlined text-[14px]">error</span>
          {error}
        </p>
      )}
      {hint && !error && (
        <p className="text-xs text-text-muted">{hint}</p>
      )}
    </div>
  );
}
