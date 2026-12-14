"use client";

import { cn } from "@/shared/utils/cn";

export default function Toggle({
  checked = false,
  onChange,
  label,
  description,
  disabled = false,
  size = "md",
  title,
  className,
}) {
  const sizes = {
    sm: { track: "w-9 h-5", thumb: "size-4", translate: "translate-x-4" },
    md: { track: "w-11 h-6", thumb: "size-5", translate: "translate-x-5" },
    lg: { track: "w-14 h-7", thumb: "size-6", translate: "translate-x-7" },
  };

  const handleClick = () => {
    if (!disabled && onChange) onChange(!checked);
  };

  return (
    <div
      className={cn(
        "flex items-center gap-3",
        disabled && "opacity-50 cursor-not-allowed",
        className
      )}
    >
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        title={title}
        onClick={handleClick}
        className={cn(
          "relative inline-flex shrink-0 cursor-pointer rounded-full p-0.5",
          "transition-all duration-200 ease-out",
          "focus:outline-none focus:ring-2 focus:ring-brand-500/30",
          checked
            ? "bg-gradient-to-r from-brand-500 to-brand-400 shadow-[inset_0_1px_2px_rgba(0,0,0,0.12),0_2px_8px_-2px_rgba(229,106,74,0.5)]"
            : "bg-black/12 dark:bg-white/15 shadow-[inset_0_1px_2px_rgba(0,0,0,0.12)]",
          sizes[size].track,
          disabled && "cursor-not-allowed"
        )}
      >
        <span
          className={cn(
            "pointer-events-none inline-block rounded-full bg-white shadow-[0_1px_4px_rgba(0,0,0,0.22)]",
            "transform transition-transform duration-200 ease-out",
            checked ? sizes[size].translate : "translate-x-0",
            sizes[size].thumb
          )}
        />
      </button>
      {(label || description) && (
        <div className="flex flex-col">
          {label && (
            <span className="text-sm font-medium text-text-main">{label}</span>
          )}
          {description && (
            <span className="text-xs text-text-muted">{description}</span>
          )}
        </div>
      )}
    </div>
  );
}
