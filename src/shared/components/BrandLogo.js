"use client";

import { cn } from "@/shared/utils/cn";

export default function BrandLogo({ size = 36, className = "", imgClassName = "", alt = "JakyRouter" }) {
  return (
    <div
      className={cn(
        "inline-flex items-center justify-center rounded-2xl overflow-hidden bg-[#0B0F19] ring-1 ring-white/20 shadow-[0_6px_18px_-4px_rgba(255,107,0,0.45)] shrink-0 select-none",
        className
      )}
      style={{ width: size, height: size }}
    >
      <img
        src="/favicon.svg"
        alt={alt}
        width={size}
        height={size}
        className={cn("w-full h-full object-contain p-1", imgClassName)}
        draggable={false}
      />
    </div>
  );
}
