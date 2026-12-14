"use client";

import Link from "next/link";
import Image from "next/image";
import { Card } from "@/shared/components";
import { ChevronRight } from "lucide-react";

function getStatus(status, tool) {
  if (tool?.configType === "guide") return { label: "Guide", cls: "bg-sky-500/12 text-sky-600 dark:text-sky-400 border border-sky-500/20" };
  if (!status) return { label: "Unknown", cls: "glass-pill text-text-muted" };
  if (!status.installed) return { label: "Not installed", cls: "glass-pill text-text-muted" };
  if (status.hasJakyRouter) return { label: "Connected", cls: "bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20" };
  return { label: "Not configured", cls: "bg-amber-500/12 text-amber-600 dark:text-amber-400 border border-amber-500/20" };
}

export default function ToolSummaryCard({ toolId, tool, status }) {
  const s = getStatus(status, tool);
  return (
    <Link href={`/dashboard/cli-tools/${toolId}`} className="group block h-full">
      <Card padding="sm" hover className="h-full overflow-hidden">
        <div className="flex h-full items-center gap-3">
          <div className="size-10 rounded-xl glass-pill flex items-center justify-center shrink-0">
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
          <ChevronRight className="w-4 h-4 text-text-muted shrink-0 group-hover:text-primary group-hover:translate-x-0.5 transition-all" />
        </div>
      </Card>
    </Link>
  );
}
