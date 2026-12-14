"use client";

import { cn } from "@/shared/utils/cn";

const variants = {
  default: "glass-pill text-text-muted",
  neutral: "glass-pill text-text-muted",
  primary: "bg-brand-500/12 text-brand-600 dark:text-brand-300 border border-brand-500/20",
  success: "bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20",
  warning: "bg-amber-500/12 text-amber-600 dark:text-amber-400 border border-amber-500/20",
  error: "bg-rose-500/12 text-rose-600 dark:text-rose-400 border border-rose-500/20",
  info: "bg-sky-500/12 text-sky-600 dark:text-sky-400 border border-sky-500/20",
};

const sizes = {
  sm: "px-2 py-0.5 text-[10px]",
  md: "px-2.5 py-1 text-xs",
  lg: "px-3 py-1.5 text-sm",
};

export default function Badge({
  children,
  variant = "default",
  size = "md",
  dot = false,
  icon,
  className,
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full font-medium",
        variants[variant] || variants.default,
        sizes[size],
        className
      )}
    >
      {dot && (
        <span
          className={cn(
            "size-1.5 rounded-full",
            variant === "success" && "bg-emerald-500",
            variant === "warning" && "bg-amber-500",
            variant === "error" && "bg-rose-500",
            variant === "info" && "bg-sky-500",
            variant === "primary" && "bg-brand-500",
            (variant === "default" || variant === "neutral") && "bg-slate-400"
          )}
        />
      )}
      {icon && <span className="material-symbols-outlined text-[13px]">{icon}</span>}
      {children}
    </span>
  );
}
