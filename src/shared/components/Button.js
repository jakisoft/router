"use client";

import { cn } from "@/shared/utils/cn";

const variants = {
  primary: "bg-gradient-to-b from-brand-400 to-brand-600 hover:from-brand-500 hover:to-brand-700 text-white shadow-[0_4px_14px_-4px_rgba(229,106,74,0.55)] ring-1 ring-white/20 disabled:from-surface-3 disabled:to-surface-3 disabled:text-text-muted disabled:shadow-none",
  secondary: "glass-pill hover:bg-white/80 dark:hover:bg-white/10 text-text-main disabled:opacity-50",
  outline: "border border-border bg-transparent text-text-main hover:bg-white/50 dark:hover:bg-white/[0.06] hover:border-brand-500/40",
  ghost: "text-text-muted hover:bg-black/[0.045] dark:hover:bg-white/[0.07] hover:text-text-main",
  danger: "bg-gradient-to-b from-rose-500 to-rose-600 hover:from-rose-600 hover:to-rose-700 text-white shadow-[0_4px_14px_-4px_rgba(244,63,94,0.5)] ring-1 ring-white/20 disabled:from-surface-3 disabled:to-surface-3 disabled:text-text-muted",
  success: "bg-gradient-to-b from-emerald-500 to-emerald-600 hover:from-emerald-600 hover:to-emerald-700 text-white shadow-[0_4px_14px_-4px_rgba(16,185,129,0.5)] ring-1 ring-white/20 disabled:from-surface-3 disabled:to-surface-3 disabled:text-text-muted",
};

const sizes = {
  xs: "h-8 px-3 text-xs rounded-xl gap-1.5",
  sm: "h-9 px-3.5 text-xs rounded-xl gap-1.5",
  md: "h-10 px-4.5 text-sm rounded-xl gap-2",
  lg: "h-11 px-6 text-sm rounded-2xl gap-2",
};

export default function Button({
  children,
  variant = "primary",
  size = "md",
  icon,
  iconRight,
  disabled = false,
  loading = false,
  fullWidth = false,
  className,
  ...props
}) {
  return (
    <button
      className={cn(
        "inline-flex items-center justify-center font-medium transition-all duration-150 ease-out cursor-pointer whitespace-nowrap",
        "active:scale-[0.97] disabled:opacity-50 disabled:cursor-not-allowed disabled:active:scale-100",
        variants[variant],
        sizes[size],
        fullWidth && "w-full",
        className
      )}
      disabled={disabled || loading}
      {...props}
    >
      {loading ? (
        <span className={cn("material-symbols-outlined animate-spin", size === "xs" ? "text-[15px]" : "text-[18px]")}>progress_activity</span>
      ) : icon ? (
        <span className={cn("material-symbols-outlined", size === "xs" ? "text-[15px]" : "text-[18px]")}>{icon}</span>
      ) : null}
      {children}
      {iconRight && !loading && (
        <span className={cn("material-symbols-outlined", size === "xs" ? "text-[15px]" : "text-[18px]")}>{iconRight}</span>
      )}
    </button>
  );
}
