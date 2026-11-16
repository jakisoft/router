"use client";

import { Copy, Check } from "lucide-react";
import { Input } from "@/shared/components";

export default function EndpointRow({ label, url, copyId, copied, onCopy, badge, actions }) {
  const isCopied = copied === copyId;
  return (
    <div className="flex flex-col sm:flex-row sm:items-center gap-2 min-w-0">
      <div className="flex items-center gap-2 flex-1 min-w-0">
        <span
          className={`text-[11px] font-mono px-2 py-1 rounded-lg shrink-0 min-w-[76px] text-center font-medium ${
            badge === "CF" || badge === "TS"
              ? "bg-primary/10 text-primary border border-primary/20"
              : "bg-surface-2 text-text-muted border border-border/60"
          }`}
        >
          {label}
        </span>
        <Input value={url} readOnly className="flex-1 font-mono text-xs h-8.5" />
      </div>
      <div className="flex items-center gap-1 self-end sm:self-auto shrink-0">
        <button
          onClick={() => onCopy(url, copyId)}
          className="flex items-center gap-1 px-2.5 h-8.5 rounded-lg border border-border/80 bg-surface hover:bg-surface-2 text-text-muted hover:text-text-main text-xs transition-colors cursor-pointer"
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
