"use client";

import { cn } from "@/shared/utils/cn";

export default function Card({
  children,
  title,
  subtitle,
  icon,
  action,
  padding = "md",
  hover = false,
  elev = false,
  className,
  ...props
}) {
  const paddings = {
    none: "",
    xs: "p-3.5",
    sm: "p-4 sm:p-5",
    md: "p-5 sm:p-6",
    lg: "p-6 sm:p-7",
  };

  return (
    <div
      className={cn(
        "glass-card rounded-2xl transition-all duration-200",
        elev && "shadow-[var(--shadow-elev)]",
        hover && "hover:border-primary/35 hover:shadow-[var(--shadow-warm)] hover:-translate-y-[1px] cursor-pointer",
        paddings[padding],
        className
      )}
      {...props}
    >
      {(title || action) && (
        <div className="flex items-center justify-between gap-3.5 flex-wrap mb-5 pb-3.5 border-b border-border/60">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            {icon && (
              <div className="size-9 rounded-xl bg-primary/12 text-primary ring-1 ring-primary/20 flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[19px]">{icon}</span>
              </div>
            )}
            <div className="min-w-0 flex-1">
              {title && (
                <h3 className="text-sm font-semibold text-text-main tracking-tight break-words">{title}</h3>
              )}
              {subtitle && (
                <p className="text-xs text-text-muted break-words mt-0.5">{subtitle}</p>
              )}
            </div>
          </div>
          {action}
        </div>
      )}
      {children}
    </div>
  );
}

Card.Section = function CardSection({ children, className, ...props }) {
  return (
    <div
      className={cn(
        "p-4 sm:p-5 rounded-2xl glass-subcard",
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
};

Card.Row = function CardRow({ children, className, ...props }) {
  return (
    <div
      className={cn(
        "p-3.5 -mx-3.5 px-3.5 transition-colors",
        "border-b border-border/50 last:border-b-0",
        "hover:bg-white/40 dark:hover:bg-white/[0.04]",
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
};

Card.ListItem = function CardListItem({
  children,
  actions,
  className,
  ...props
}) {
  return (
    <div
      className={cn(
        "group flex items-center justify-between gap-3.5 p-3.5 -mx-3.5 px-3.5",
        "border-b border-border/50 last:border-b-0",
        "hover:bg-white/40 dark:hover:bg-white/[0.04] transition-colors",
        className
      )}
      {...props}
    >
      <div className="flex-1 min-w-0">{children}</div>
      {actions && (
        <div className="flex items-center gap-2 shrink-0">
          {actions}
        </div>
      )}
    </div>
  );
};
