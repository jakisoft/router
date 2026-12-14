"use client";

import { cn } from "@/shared/utils/cn";

export default function SegmentedControl({
  options = [],
  value,
  onChange,
  size = "md",
  className,
}) {
  const sizes = {
    sm: "h-7 px-3 text-xs rounded-lg",
    md: "h-8 px-3.5 text-xs sm:text-sm rounded-xl",
    lg: "h-10 px-4 text-sm rounded-xl",
  };

  return (
    <div
      className={cn(
        "inline-flex items-center p-1 rounded-2xl overflow-x-auto glass-pill",
        className
      )}
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          onClick={() => onChange(option.value)}
          className={cn(
            "shrink-0 inline-flex items-center justify-center font-medium transition-all duration-150",
            sizes[size],
            value === option.value
              ? "bg-white/90 dark:bg-white/14 text-text-main font-semibold shadow-[0_1px_4px_rgba(15,23,42,0.10),inset_0_1px_0_rgba(255,255,255,0.8)] dark:shadow-[0_2px_8px_rgba(0,0,0,0.35),inset_0_1px_0_rgba(255,255,255,0.14)]"
              : "text-text-muted hover:text-text-main"
          )}
        >
          {option.icon && (
            <span className="material-symbols-outlined text-[15px] mr-1.5">
              {option.icon}
            </span>
          )}
          {option.label}
        </button>
      ))}
    </div>
  );
}
