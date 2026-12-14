"use client";

import { cn } from "@/shared/utils/cn";

export function Spinner({ size = "md", className }) {
  const sizes = {
    sm: "size-4",
    md: "size-6",
    lg: "size-8",
    xl: "size-12",
  };

  return (
    <span
      className={cn(
        "material-symbols-outlined animate-spin text-brand-500",
        sizes[size],
        className
      )}
    >
      progress_activity
    </span>
  );
}

export function Skeleton({ className, ...props }) {
  return (
    <div
      className={cn("shimmer-skeleton rounded-xl", className)}
      {...props}
    />
  );
}

export function CardSkeleton({ className }) {
  return (
    <div className={cn("glass-card p-5 rounded-2xl", className)}>
      <div className="flex items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-3">
          <Skeleton className="size-9 rounded-xl" />
          <div className="space-y-1.5">
            <Skeleton className="h-3.5 w-32" />
            <Skeleton className="h-2.5 w-44" />
          </div>
        </div>
        <Skeleton className="h-7 w-20 rounded-full" />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Skeleton className="h-20 w-full rounded-xl" />
        <Skeleton className="h-20 w-full rounded-xl" />
      </div>
    </div>
  );
}

export function KpiRowSkeleton({ count = 4 }) {
  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="glass-card rounded-2xl p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="size-7 rounded-xl" />
          </div>
          <Skeleton className="h-7 w-28" />
          <Skeleton className="h-2.5 w-36" />
        </div>
      ))}
    </div>
  );
}

export function GridCardsSkeleton({ count = 6, cols = "grid-cols-1 md:grid-cols-2 xl:grid-cols-3" }) {
  return (
    <div className={cn("grid gap-3", cols)}>
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="glass-card rounded-2xl p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <Skeleton className="size-9 rounded-xl shrink-0" />
              <div className="space-y-1.5">
                <Skeleton className="h-3.5 w-28" />
                <Skeleton className="h-2.5 w-20" />
              </div>
            </div>
            <Skeleton className="h-5 w-10 rounded-full shrink-0" />
          </div>
          <Skeleton className="h-2 w-full rounded-full" />
          <div className="flex items-center justify-between pt-2 border-t border-border/50">
            <Skeleton className="h-6 w-20 rounded-lg" />
            <div className="flex gap-1.5">
              <Skeleton className="h-6 w-14 rounded-lg" />
              <Skeleton className="h-6 w-8 rounded-lg" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

export function UsagePageSkeleton() {
  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center justify-between gap-3">
        <Skeleton className="h-9 w-48 rounded-2xl" />
        <Skeleton className="h-9 w-64 rounded-2xl" />
      </div>
      <KpiRowSkeleton count={4} />
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,2fr)_minmax(280px,1fr)] gap-3">
        <div className="glass-card rounded-2xl p-5 h-[360px] flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-6 w-24 rounded-full" />
          </div>
          <Skeleton className="flex-1 w-full rounded-xl" />
        </div>
        <div className="glass-card rounded-2xl p-4 h-[360px] flex flex-col gap-3">
          <Skeleton className="h-4 w-32" />
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-9 w-full rounded-xl" />
          ))}
        </div>
      </div>
      <div className="glass-card rounded-2xl p-5 h-[280px] flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <Skeleton className="h-4 w-44" />
          <Skeleton className="h-8 w-44 rounded-xl" />
        </div>
        <Skeleton className="flex-1 w-full rounded-xl" />
      </div>
    </div>
  );
}

export function ProviderDetailSkeleton() {
  return (
    <div className="flex flex-col gap-5">
      <div className="glass-card rounded-2xl p-5 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <Skeleton className="size-12 rounded-2xl" />
          <div className="space-y-2">
            <Skeleton className="h-5 w-44" />
            <Skeleton className="h-3 w-32" />
          </div>
        </div>
        <Skeleton className="h-9 w-28 rounded-xl" />
      </div>
      <div className="glass-card rounded-2xl p-5 flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <Skeleton className="h-4 w-36" />
          <div className="flex gap-2">
            <Skeleton className="h-8 w-24 rounded-xl" />
            <Skeleton className="h-8 w-28 rounded-xl" />
          </div>
        </div>
        <GridCardsSkeleton count={4} cols="grid-cols-1 xl:grid-cols-2" />
      </div>
      <div className="glass-card rounded-2xl p-5 flex flex-col gap-4">
        <Skeleton className="h-4 w-36" />
        <GridCardsSkeleton count={6} cols="grid-cols-1 md:grid-cols-2 xl:grid-cols-3" />
      </div>
    </div>
  );
}

export function EndpointPageSkeleton() {
  return (
    <div className="flex flex-col gap-5">
      <div className="glass-card rounded-2xl p-5 flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Skeleton className="size-9 rounded-xl" />
            <div className="space-y-1.5">
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-3 w-56" />
            </div>
          </div>
          <Skeleton className="h-6 w-24 rounded-full" />
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
          <Skeleton className="h-32 rounded-2xl" />
          <Skeleton className="h-32 rounded-2xl" />
          <Skeleton className="h-32 rounded-2xl" />
        </div>
      </div>
      <div className="glass-card rounded-2xl p-5 flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <Skeleton className="h-4 w-28" />
          <Skeleton className="h-8 w-28 rounded-xl" />
        </div>
        <GridCardsSkeleton count={4} cols="grid-cols-1 xl:grid-cols-2" />
      </div>
    </div>
  );
}

export function IpSecuritySkeleton() {
  return (
    <div className="flex flex-col gap-5">
      <KpiRowSkeleton count={4} />
      <div className="glass-card rounded-2xl p-5 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Skeleton className="h-9 w-80 rounded-2xl" />
          <Skeleton className="h-9 w-52 rounded-xl" />
        </div>
        <div className="space-y-2.5">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-14 w-full rounded-xl" />
          ))}
        </div>
      </div>
    </div>
  );
}

export function ConsoleLogSkeleton() {
  return (
    <div className="glass-card rounded-2xl p-5 flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <Skeleton className="h-5 w-44" />
        <div className="flex gap-2">
          <Skeleton className="h-8 w-20 rounded-xl" />
          <Skeleton className="h-8 w-24 rounded-xl" />
        </div>
      </div>
      <Skeleton className="h-9 w-full rounded-xl" />
      <Skeleton className="h-[480px] w-full rounded-2xl" />
    </div>
  );
}

export function DashboardPageSkeleton() {
  return (
    <div className="flex flex-col gap-5">
      <KpiRowSkeleton count={4} />
      <CardSkeleton />
      <GridCardsSkeleton count={4} cols="grid-cols-1 md:grid-cols-2" />
    </div>
  );
}

export function PageLoading({ message = "Loading..." }) {
  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center glass-stage p-6">
      <div className="glass-modal rounded-3xl px-8 py-7 flex flex-col items-center gap-3.5 max-w-xs w-full">
        <div className="size-12 rounded-2xl bg-primary/12 text-primary flex items-center justify-center ring-1 ring-primary/20">
          <Spinner size="lg" />
        </div>
        <div className="w-full space-y-2">
          <Skeleton className="h-2.5 w-3/4 mx-auto rounded-full" />
          <Skeleton className="h-2 w-1/2 mx-auto rounded-full" />
        </div>
        <p className="text-xs font-medium text-text-muted">{message}</p>
      </div>
    </div>
  );
}

export default function Loading({ type = "spinner", ...props }) {
  switch (type) {
    case "page":
      return <PageLoading {...props} />;
    case "skeleton":
      return <Skeleton {...props} />;
    case "card":
      return <CardSkeleton {...props} />;
    case "dashboard":
      return <DashboardPageSkeleton {...props} />;
    case "usage":
      return <UsagePageSkeleton {...props} />;
    case "provider-detail":
      return <ProviderDetailSkeleton {...props} />;
    case "endpoint":
      return <EndpointPageSkeleton {...props} />;
    case "ip-security":
      return <IpSecuritySkeleton {...props} />;
    case "console":
      return <ConsoleLogSkeleton {...props} />;
    default:
      return <Spinner {...props} />;
  }
}
