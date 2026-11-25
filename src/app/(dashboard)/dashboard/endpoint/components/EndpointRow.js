"use client";

import { Copy, Check } from "lucide-react";
import { Input } from "@/shared/components";

export default function EndpointRow({ label, url, copyId, copied, onCopy, badge, actions }) {
  const isCopied = copied === copyId;
  return (
    <div className="grid grid-cols-1 sm:grid-cols-[100px_minmax(0,1fr)_168px] items-stretch sm:items-center gap-2 min-w-0">
      <span
        className={`h-9 inline-flex items-center justify-center text-[11px] font-mono px-2.5 rounded-xl shrink-0 text-center font-semibold ${
          badge === "CF" || badge === "TS"
            ? "bg-primary/10 text-primary border border-primary/20"
            : "bg-surface-2 text-text-muted border border-border/70"
        }`}
      >
        {label}
      </span>
      <Input
        value={url}
        readOnly
        className="min-w-0 w-full"
        inputClassName="h-9 py-1.5 font-mono text-xs"
      />
      <div className="flex items-center justify-end gap-1.5 shrink-0">
        <button
          onClick={() => onCopy(url, copyId)}
          className="inline-flex flex-1 sm:flex-initial sm:min-w-[84px] items-center justify-center gap-1.5 px-3 h-9 rounded-xl border border-border/70 bg-surface hover:bg-surface-2 text-text-muted hover:text-text-main text-xs font-medium transition-colors cursor-pointer"
          title="Copy endpoint URL"
        >
          {isCopied ? <Check className="size-3.5 text-emerald-500" /> : <Copy className="size-3.5" />}
          <span>{isCopied ? "Copied" : "Copy"}</span>
        </button>
        {actions}
      </div>
    </div>
  );
}
