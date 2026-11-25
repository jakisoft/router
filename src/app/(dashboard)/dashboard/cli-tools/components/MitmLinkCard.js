"use client";

import Link from "next/link";
import { Card } from "@/shared/components";
import Image from "next/image";
import { ChevronRight } from "lucide-react";

export default function MitmLinkCard({ tool }) {
  return (
    <Link href="/dashboard/mitm" className="group block">
      <Card padding="sm" className="h-full overflow-hidden hover:border-primary/50 hover:shadow-xs transition-all cursor-pointer">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="size-9 rounded-xl bg-surface-2/80 border border-border/60 flex items-center justify-center shrink-0">
              <Image
                src={tool.image}
                alt={tool.name}
                width={26}
                height={26}
                className="size-6 object-contain rounded-md"
                sizes="26px"
                onError={(e) => { e.target.style.display = "none"; }}
                loading="lazy"
                decoding="async"
              />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h3 className="font-semibold text-sm text-text-main truncate group-hover:text-primary transition-colors">{tool.name}</h3>
                <span className="px-1.5 py-0.5 text-[10px] font-medium bg-purple-500/10 text-purple-600 dark:text-purple-400 rounded-full shrink-0">MITM</span>
              </div>
              <p className="text-xs text-text-muted truncate mt-0.5">{tool.description}</p>
            </div>
          </div>
          <ChevronRight className="w-4 h-4 text-text-muted shrink-0 group-hover:text-primary transition-colors" />
        </div>
      </Card>
    </Link>
  );
}
