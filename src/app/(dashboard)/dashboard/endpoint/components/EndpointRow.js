"use client";

import { Copy, Check } from "lucide-react";
import { Input } from "@/shared/components";

export default function EndpointRow({ label, url, copyId, copied, onCopy, badge, actions }) {
  const isCopied = copied === copyId;
  return (
    <div className="flex flex-col sm:flex-row sm:items-center gap-2 min-w-0">
      <div className="flex items-center gap-2 flex-1 min-w-0">
        <span
          className={`h-9 inline-flex items-center justify-center text-[11px] font-mono px-2.5 rounded-[10px] shrink-0 min-w-[80px] text-center font-medium ${
            badge === "CF" || badge === "TS"
              ? "bg-primary/10 text-primary border border-primary/20"
              : "bg-surface-2 text-text-muted border border-border/60"
          }`}
        >
          {label}
        </span>
        <Input
          value={url}
          readOnly
          className="flex-1 min-w-0"
          inputClassName="h-9 py-1.5 font-mono text-xs"
        />
      </div>
      <div className="flex items-center justify-end gap-1.5 sm:justify-start shrink-0">
        <button
          onClick={() => onCopy(url, copyId)}
          className="inline-flex items-center gap-1.5 px-3 h-9 rounded-[10px] border border-border/80 bg-surface hover:bg-surface-2 text-text-muted hover:text-text-main text-xs font-medium transition-colors cursor-pointer"
          title="Copy endpoint URL"
        >
          {isCopied ? <Check className="size-3.5 text-emerald-500" /> : <Copy className="size-3.5" />}
          <span className="sm:hidden">{isCopied ? "Copied" : "Copy"}</span>
        </button>
        {actions}
      </div>
    </div>
  );
}
