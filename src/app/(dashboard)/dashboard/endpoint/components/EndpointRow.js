"use client";

import { Copy, Check } from "lucide-react";

export default function EndpointRow({ label, url, copyId, copied, onCopy, badge, actions }) {
  const isCopied = copied === copyId;
  const isRemote = badge === "CF" || badge === "TS";

  return (
    <div className="flex flex-col justify-between gap-3 rounded-xl border border-border/60 bg-bg/60 p-4 min-w-0">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className={`size-2 rounded-full shrink-0 ${isRemote ? "bg-primary" : "bg-emerald-500"}`} />
          <span className="text-xs font-semibold text-text-main tracking-wide uppercase truncate">{label}</span>
        </div>
        {actions && <div className="flex items-center gap-1.5 shrink-0">{actions}</div>}
      </div>

      <div className="flex items-center justify-between gap-2 rounded-xl border border-border/60 bg-surface px-3 h-10 min-w-0">
        <code className="text-xs font-mono text-text-main truncate select-all min-w-0 flex-1">
          {url}
        </code>
        <button
          type="button"
          onClick={() => onCopy(url, copyId)}
          className="inline-flex items-center justify-center size-7 rounded-lg text-text-muted hover:text-text-main hover:bg-surface-2/80 transition-colors cursor-pointer shrink-0"
          title="Copy endpoint URL"
          aria-label="Copy endpoint URL"
        >
          {isCopied ? <Check className="size-3.5 text-emerald-500" /> : <Copy className="size-3.5" />}
        </button>
      </div>
    </div>
  );
}
