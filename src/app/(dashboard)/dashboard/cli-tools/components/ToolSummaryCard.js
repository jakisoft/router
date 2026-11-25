"use client";

import Link from "next/link";
import Image from "next/image";
import { Card } from "@/shared/components";
import { ChevronRight } from "lucide-react";

function getStatus(status, tool) {
  if (tool?.configType === "guide") return { label: "Guide", cls: "bg-blue-500/10 text-blue-600 dark:text-blue-400" };
  if (!status) return { label: "Unknown", cls: "bg-gray-500/10 text-gray-500" };
  if (!status.installed) return { label: "Not installed", cls: "bg-gray-500/10 text-gray-500" };
  if (status.hasJakyRouter) return { label: "Connected", cls: "bg-green-500/10 text-green-600 dark:text-green-400" };
  return { label: "Not configured", cls: "bg-yellow-500/10 text-yellow-600 dark:text-yellow-400" };
}

export default function ToolSummaryCard({ toolId, tool, status }) {
  const s = getStatus(status, tool);
  return (
    <Link href={`/dashboard/cli-tools/${toolId}`} className="group block">
      <Card padding="sm" className="h-full overflow-hidden hover:border-primary/50 hover:shadow-xs transition-all cursor-pointer">
        <div className="flex h-full items-center gap-3">
          <div className="size-9 rounded-xl bg-surface-2/80 border border-border/60 flex items-center justify-center shrink-0">
            {tool.image ? (
              <Image src={tool.image} alt={tool.name} width={26} height={26} className="size-6 object-contain rounded-md" sizes="26px" onError={(e) => { e.target.style.display = "none"; }} loading="lazy" decoding="async" />
            ) : tool.icon ? (
              <span className="material-symbols-outlined text-[22px]" style={{ color: tool.color }}>{tool.icon}</span>
            ) : null}
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="font-semibold text-sm text-text-main truncate group-hover:text-primary transition-colors">{tool.name}</h3>
            <span className={`inline-block mt-1 px-2 py-0.5 text-[10px] font-medium rounded-full ${s.cls}`}>{s.label}</span>
          </div>
          <ChevronRight className="w-4 h-4 text-text-muted shrink-0 group-hover:text-primary transition-colors" />
        </div>
      </Card>
    </Link>
  );
}
