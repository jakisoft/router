"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Layers, BarChart3, MessageSquare, ShieldBan, Menu } from "lucide-react";

const TABS = [
  { href: "/dashboard/providers", label: "Providers", icon: Layers },
  { href: "/dashboard/usage", label: "Usage", icon: BarChart3 },
  { href: "/dashboard/chat", label: "Chat", icon: MessageSquare },
  { href: "/dashboard/ip-security", label: "Security", icon: ShieldBan },
];

export default function MobileBottomNav({ onOpenMenu }) {
  const pathname = usePathname();
  if (pathname === "/dashboard/chat" || pathname.startsWith("/dashboard/chat/") || pathname === "/dashboard/basic-chat") return null;

  return (
    <nav
      aria-label="Mobile navigation"
      className="lg:hidden fixed bottom-0 inset-x-0 z-30 px-3 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-1.5 pointer-events-none"
    >
      <div className="pointer-events-auto mx-auto max-w-md rounded-2xl glass-menu px-1.5 py-1.5 grid grid-cols-5 gap-1">
        {TABS.map((item) => {
          const Icon = item.icon;
          const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl text-[10px] font-semibold transition-all ${
                active ? "bg-primary/14 text-primary" : "text-text-muted hover:text-text-main"
              }`}
            >
              <Icon className="size-4.5" />
              <span className="truncate">{item.label}</span>
            </Link>
          );
        })}
        <button
          type="button"
          onClick={onOpenMenu}
          className="flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl text-[10px] font-semibold text-text-muted hover:text-text-main transition-all cursor-pointer"
        >
          <Menu className="size-4.5" />
          <span>More</span>
        </button>
      </div>
    </nav>
  );
}
