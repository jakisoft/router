"use client";

import { useState, useEffect } from "react";
import { usePathname } from "next/navigation";
import { CheckCircle2, AlertCircle, AlertTriangle, Info, X } from "lucide-react";
import { useNotificationStore } from "@/store/notificationStore";
import Sidebar from "../Sidebar";
import Header from "../Header";
import CommandPalette from "../CommandPalette";
import MobileBottomNav from "../MobileBottomNav";

function getToastStyle(type) {
  if (type === "success") {
    return {
      wrapper: "border-emerald-500/30 bg-emerald-500/12 text-emerald-600 dark:text-emerald-400",
      IconComponent: CheckCircle2,
    };
  }
  if (type === "error") {
    return {
      wrapper: "border-rose-500/30 bg-rose-500/12 text-rose-600 dark:text-rose-400",
      IconComponent: AlertCircle,
    };
  }
  if (type === "warning") {
    return {
      wrapper: "border-amber-500/30 bg-amber-500/12 text-amber-600 dark:text-amber-400",
      IconComponent: AlertTriangle,
    };
  }
  return {
    wrapper: "border-sky-500/30 bg-sky-500/12 text-sky-600 dark:text-sky-400",
    IconComponent: Info,
  };
}

export default function DashboardLayout({ children }) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const pathname = usePathname();
  const notifications = useNotificationStore((state) => state.notifications);
  const removeNotification = useNotificationStore((state) => state.removeNotification);

  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCommandOpen((v) => !v);
      }
    };
    const onOpenSidebar = () => setSidebarOpen(true);
    const onOpenCommand = () => setCommandOpen(true);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("jaky:open-sidebar", onOpenSidebar);
    window.addEventListener("jaky:open-command", onOpenCommand);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("jaky:open-sidebar", onOpenSidebar);
      window.removeEventListener("jaky:open-command", onOpenCommand);
    };
  }, []);

  useEffect(() => {
    const preload = () => {
      import("@/shared/components/UsageStats").catch(() => {});
      import("@/app/(dashboard)/dashboard/usage/components/UsageChart").catch(() => {});
      import("@/app/(dashboard)/dashboard/usage/components/ProviderBarChart").catch(() => {});
      import("@/app/(dashboard)/dashboard/usage/components/TopModelsChart").catch(() => {});
    };
    if (typeof window !== "undefined") {
      if ("requestIdleCallback" in window) {
        const id = window.requestIdleCallback(preload, { timeout: 4000 });
        return () => window.cancelIdleCallback(id);
      }
      const timer = setTimeout(preload, 2500);
      return () => clearTimeout(timer);
    }
  }, []);

  return (
    <div className="flex h-dvh w-full overflow-hidden glass-stage">
      <div className="fixed top-4 right-4 z-[80] flex w-[min(92vw,380px)] flex-col gap-2 pointer-events-none">
        {notifications.map((n) => {
          const style = getToastStyle(n.type);
          const Icon = style.IconComponent;
          return (
            <div
              key={n.id}
              className={`pointer-events-auto rounded-2xl border px-3.5 py-2.5 shadow-xl backdrop-blur-xl transition-all scale-in ${style.wrapper}`}
            >
              <div className="flex items-start gap-2.5">
                <Icon className="size-4 shrink-0 mt-0.5" />
                <div className="min-w-0 flex-1">
                  {n.title ? <p className="text-xs font-semibold mb-0.5">{n.title}</p> : null}
                  <p className="text-xs whitespace-pre-wrap break-words leading-relaxed">{n.message}</p>
                </div>
                {n.dismissible ? (
                  <button
                    type="button"
                    onClick={() => removeNotification(n.id)}
                    className="text-current/70 hover:text-current p-0.5 rounded-lg transition-colors"
                    aria-label="Dismiss notification"
                  >
                    <X className="size-3.5" />
                  </button>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>

      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/45 backdrop-blur-sm lg:hidden fade-in"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <div className="hidden lg:flex">
        <Sidebar />
      </div>

      <div
        className={`fixed inset-y-0 left-0 z-50 transform lg:hidden transition-transform duration-300 ease-out ${
          sidebarOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <Sidebar onClose={() => setSidebarOpen(false)} />
      </div>

      <main className="flex flex-col flex-1 h-full min-w-0 relative transition-colors duration-300 isolate overflow-hidden">
        <div className="landing-grid absolute inset-0 pointer-events-none -z-10" aria-hidden="true" />
        {!(pathname === "/dashboard/chat" || pathname.startsWith("/dashboard/chat/") || pathname === "/dashboard/basic-chat") && (
          <Header
            key={pathname}
            onMenuClick={() => setSidebarOpen(true)}
            onOpenCommand={() => setCommandOpen(true)}
          />
        )}
        <div className={`flex-1 overflow-x-hidden custom-scrollbar ${pathname === "/dashboard/chat" || pathname.startsWith("/dashboard/chat/") || pathname === "/dashboard/basic-chat" ? "flex flex-col overflow-hidden" : "overflow-y-auto p-3.5 pb-24 sm:p-5 sm:pb-24 lg:p-7 lg:pb-7"}`}>
          <div className={`${pathname === "/dashboard/chat" || pathname.startsWith("/dashboard/chat/") || pathname === "/dashboard/basic-chat" ? "flex-1 w-full h-full min-h-0 flex flex-col" : "max-w-[1440px] mx-auto"}`}>{children}</div>
        </div>
        <MobileBottomNav onOpenMenu={() => setSidebarOpen(true)} />
      </main>

      <CommandPalette isOpen={commandOpen} onClose={() => setCommandOpen(false)} />
    </div>
  );
}
