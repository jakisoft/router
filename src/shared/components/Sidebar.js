"use client";

import { useState, useEffect } from "react";
import PropTypes from "prop-types";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  KeyRound,
  Server,
  Layers,
  BarChart3,
  Gauge,
  ShieldAlert,
  ShieldBan,
  Zap,
  Terminal,
  ScrollText,
  Languages,
  Network,
  Sparkles,
  Film,
  Globe,
  Laptop,
  Settings,
  ChevronDown,
  PowerOff,
  MessageSquare,
  Loader2,
  Rocket,
} from "lucide-react";
import { cn } from "@/shared/utils/cn";
import { APP_CONFIG, UPDATER_CONFIG } from "@/shared/constants/config";
import { MEDIA_PROVIDER_KINDS } from "@/shared/constants/providers";
import { useCopyToClipboard } from "@/shared/hooks/useCopyToClipboard";
import useSettingsStore from "@/store/settingsStore";
import BrandLogo from "./BrandLogo";
import Button from "./Button";
import UpdateModal from "./UpdateModal";

const VISIBLE_MEDIA_KINDS = ["embedding", "image", "video", "tts", "stt", "systemone"];
const COMBINED_WEB_ITEM = { id: "web", label: "Web Fetch & Search", Icon: Globe, href: "/dashboard/media-providers/web" };

const navItems = [
  { href: "/dashboard/endpoint", label: "Endpoint & Key", Icon: KeyRound },
  { href: "/dashboard/providers", label: "Providers", Icon: Server },
  { href: "/dashboard/combos", label: "Combos & Vision", Icon: Layers },
  { href: "/dashboard/usage", label: "Usage & Analytics", Icon: BarChart3 },
  { href: "/dashboard/quota", label: "Quota Tracker", Icon: Gauge },
  { href: "/dashboard/chat", label: "Playground Chat", Icon: MessageSquare },
  { href: "/dashboard/prompt-injection", label: "Prompt Injection", Icon: ShieldAlert },
  { href: "/dashboard/ip-security", label: "IP Security", Icon: ShieldBan },
  { href: "/dashboard/token-saver", label: "Token Saver", Icon: Zap },
  { href: "/dashboard/cli-tools", label: "CLI Tools", Icon: Terminal },
];

const debugItems = [
  { href: "/dashboard/console-log", label: "Console Log", Icon: ScrollText },
  { href: "/dashboard/translator", label: "Translator", Icon: Languages },
];

const systemItems = [
  { href: "/dashboard/proxy-pools", label: "Proxy Pools", Icon: Network },
  { href: "/dashboard/skills", label: "Skills", Icon: Sparkles },
];

export default function Sidebar({ onClose }) {
  const pathname = usePathname();
  const [mediaOpen, setMediaOpen] = useState(() => pathname.startsWith("/dashboard/media-providers"));
  const [isDisconnected] = useState(false);
  const [updateInfo, setUpdateInfo] = useState(null);
  const [activeUpdate, setActiveUpdate] = useState(null);
  const [showUpdateModal, setShowUpdateModal] = useState(false);
  const [enableTranslator, setEnableTranslator] = useState(false);
  const { copied, copy } = useCopyToClipboard(2000);
  const INSTALL_CMD = updateInfo?.manualCmd || UPDATER_CONFIG.installCmdLatest;

  useEffect(() => {
    useSettingsStore.getState().fetchSettings().then((data) => {
      if (data?.enableTranslator) setEnableTranslator(true);
    });
  }, []);

  useEffect(() => {
    const fetchVersion = () => {
      fetch("/api/version")
        .then((res) => res.json())
        .then((data) => {
          if (data?.activeUpdate?.running) {
            setActiveUpdate(data.activeUpdate);
            setUpdateInfo(data);
          } else {
            setActiveUpdate(null);
            if (data?.hasUpdate) setUpdateInfo(data);
          }
        })
        .catch(() => {});
    };
    const timer = setTimeout(fetchVersion, 1800);
    const interval = setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      fetchVersion();
    }, 60000);
    return () => {
      clearTimeout(timer);
      clearInterval(interval);
    };
  }, []);

  const isActive = (href) => {
    if (href === "/dashboard/endpoint") {
      return pathname === "/dashboard" || pathname.startsWith("/dashboard/endpoint");
    }
    return pathname.startsWith(href);
  };

  const itemClass = (active) =>
    cn(
      "flex items-center gap-3 px-3 py-2 rounded-xl text-xs font-medium transition-all duration-150 group",
      active
        ? "bg-primary/14 text-primary font-semibold shadow-[inset_0_1px_0_rgba(255,255,255,0.28)] ring-1 ring-primary/20"
        : "text-text-muted hover:bg-black/[0.045] dark:hover:bg-white/[0.06] hover:text-text-main"
    );

  return (
    <>
      <aside className="flex w-[264px] flex-col border-r border-border/70 glass-shell transition-colors duration-300 h-full min-h-0 select-none">
        <div className="flex items-center justify-between px-5 pt-4 pb-1">
          <div className="flex items-center gap-1.5">
            <div className="w-2.5 h-2.5 rounded-full bg-[#FF5F56]/90 shadow-2xs" />
            <div className="w-2.5 h-2.5 rounded-full bg-[#FFBD2E]/90 shadow-2xs" />
            <div className="w-2.5 h-2.5 rounded-full bg-[#27C93F]/90 shadow-2xs" />
          </div>
          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-emerald-500/12 border border-emerald-500/20 text-[10px] font-medium text-emerald-600 dark:text-emerald-400">
            <span className="size-1.5 rounded-full bg-emerald-500 animate-pulse" />
            Gateway Live
          </span>
        </div>

        <div className="px-4 py-3 flex flex-col gap-2">
          <Link href="/dashboard" onClick={onClose} className="flex items-center gap-3 p-2 rounded-2xl hover:bg-black/[0.03] dark:hover:bg-white/[0.04] transition-colors group">
            <BrandLogo size={36} className="transition-transform group-hover:scale-105" />
            <div className="flex flex-col min-w-0">
              <h1 className="text-sm font-semibold tracking-tight text-text-main truncate">
                {APP_CONFIG.name}
              </h1>
              <span className="text-[11px] text-text-muted font-mono">v{APP_CONFIG.version}</span>
            </div>
          </Link>

          {activeUpdate?.running ? (
            <button
              type="button"
              onClick={() => setShowUpdateModal(true)}
              className="flex flex-col gap-1.5 rounded-2xl p-2.5 bg-primary/12 border border-primary/25 text-left hover:bg-primary/18 transition-colors cursor-pointer"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-primary">
                  <Loader2 className="size-3 animate-spin" />
                  Updating... {Math.round(activeUpdate.percent || 0)}%
                </span>
                <span className="text-[10px] font-mono text-text-muted">View</span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
                <div
                  className="h-full bg-primary rounded-full transition-all duration-300"
                  style={{ width: `${Math.max(8, Math.round(activeUpdate.percent || 0))}%` }}
                />
              </div>
            </button>
          ) : updateInfo?.hasUpdate && (
            <div className="flex flex-col gap-1.5 rounded-2xl p-2.5 bg-emerald-500/10 border border-emerald-500/20">
              <div className="flex items-center justify-between gap-1.5">
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                  <Rocket className="size-3" />
                  Update: v{updateInfo.latestVersion}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => setShowUpdateModal(true)}
                  className="px-2.5 py-0.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-semibold transition-colors cursor-pointer shrink-0"
                >
                  Update
                </button>
                <button
                  onClick={() => copy(INSTALL_CMD)}
                  title="Copy update command"
                  className="flex-1 text-left hover:opacity-80 transition-opacity cursor-pointer min-w-0"
                >
                  <code className="block text-[9px] text-emerald-700 dark:text-emerald-300 font-mono truncate">
                    {copied ? "copied!" : INSTALL_CMD}
                  </code>
                </button>
              </div>
            </div>
          )}
        </div>

        <nav className="flex-1 px-3 py-1.5 space-y-0.5 overflow-y-auto custom-scrollbar min-h-0">
          {navItems.map((item) => {
            const ItemIcon = item.Icon;
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={onClose}
                className={itemClass(active)}
              >
                <ItemIcon className={cn("size-4 shrink-0 transition-colors", active ? "text-primary" : "group-hover:text-primary")} />
                <span className="truncate">{item.label}</span>
              </Link>
            );
          })}

          <div className="pt-3 mt-2.5 space-y-0.5 border-t border-border/50">
            <p className="px-3 text-[10px] font-semibold text-text-muted/65 uppercase tracking-wider mb-1.5">
              System
            </p>

            <button
              type="button"
              onClick={() => setMediaOpen((v) => !v)}
              className={cn("w-full", itemClass(pathname.startsWith("/dashboard/media-providers")))}
            >
              <Film className="size-4 shrink-0" />
              <span className="flex-1 text-left truncate">Media Providers</span>
              <ChevronDown
                className={cn("size-3.5 transition-transform duration-200", mediaOpen && "rotate-180")}
              />
            </button>
            {mediaOpen && (
              <div className="pl-4 py-0.5 space-y-0.5">
                {MEDIA_PROVIDER_KINDS.filter((k) => VISIBLE_MEDIA_KINDS.includes(k.id)).map((kind) => (
                  <Link
                    key={kind.id}
                    href={`/dashboard/media-providers/${kind.id}`}
                    onClick={onClose}
                    className={cn(
                      "flex items-center gap-2.5 px-3 py-1.5 rounded-xl text-xs transition-all",
                      pathname.startsWith(`/dashboard/media-providers/${kind.id}`)
                        ? "bg-primary/12 text-primary font-semibold"
                        : "text-text-muted hover:bg-black/[0.04] dark:hover:bg-white/[0.05] hover:text-text-main"
                    )}
                  >
                    <span className="size-1.5 rounded-full bg-primary/65" />
                    <span className="truncate">{kind.label}</span>
                  </Link>
                ))}
                <Link
                  key={COMBINED_WEB_ITEM.id}
                  href={COMBINED_WEB_ITEM.href}
                  onClick={onClose}
                  className={cn(
                    "flex items-center gap-2.5 px-3 py-1.5 rounded-xl text-xs transition-all",
                    pathname.startsWith(COMBINED_WEB_ITEM.href)
                      ? "bg-primary/12 text-primary font-semibold"
                      : "text-text-muted hover:bg-black/[0.04] dark:hover:bg-white/[0.05] hover:text-text-main"
                  )}
                >
                  <span className="size-1.5 rounded-full bg-primary/65" />
                  <span className="truncate">{COMBINED_WEB_ITEM.label}</span>
                </Link>
              </div>
            )}

            {systemItems.map((item) => {
              const ItemIcon = item.Icon;
              const active = isActive(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={onClose}
                  className={itemClass(active)}
                >
                  <ItemIcon className={cn("size-4 shrink-0 transition-colors", active ? "text-primary" : "group-hover:text-primary")} />
                  <span className="truncate">{item.label}</span>
                </Link>
              );
            })}

            {debugItems.map((item) => {
              const show = item.href !== "/dashboard/translator" || enableTranslator;
              if (!show) return null;
              const ItemIcon = item.Icon;
              const active = isActive(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={onClose}
                  className={itemClass(active)}
                >
                  <ItemIcon className={cn("size-4 shrink-0 transition-colors", active ? "text-primary" : "group-hover:text-primary")} />
                  <span className="truncate">{item.label}</span>
                </Link>
              );
            })}

            <a
              href="https://9remote.cc"
              target="_blank"
              rel="noreferrer"
              onClick={onClose}
              className="flex items-center gap-3 px-3 py-2 rounded-xl text-xs font-medium transition-all group w-full text-text-muted hover:bg-black/[0.045] dark:hover:bg-white/[0.06] hover:text-text-main"
            >
              <Laptop className="size-4 shrink-0 group-hover:text-primary transition-colors" />
              <span className="truncate">9Remote</span>
              <span className="ml-auto text-[9px] font-semibold px-1.5 py-0.5 rounded-full bg-orange-500/15 text-orange-500 border border-orange-500/20">
                HOT
              </span>
            </a>

            <Link
              href="/dashboard/profile"
              onClick={onClose}
              className={itemClass(isActive("/dashboard/profile"))}
            >
              <Settings className={cn("size-4 shrink-0 transition-colors", isActive("/dashboard/profile") ? "text-primary" : "group-hover:text-primary")} />
              <span className="truncate">Settings</span>
            </Link>
          </div>
        </nav>

        <div className="px-4 py-3 border-t border-border/50 flex items-center justify-between text-[11px] text-text-muted">
          <span>Quick Jump</span>
          <kbd className="px-1.5 py-0.5 rounded-md glass-pill text-[10px] font-mono text-text-main">⌘K</kbd>
        </div>
      </aside>

      <UpdateModal
        isOpen={showUpdateModal}
        onClose={() => setShowUpdateModal(false)}
        versionInfo={updateInfo}
        initialStatus={activeUpdate}
        onStatusChange={(nextStatus) => {
          if (nextStatus?.running) {
            setActiveUpdate(nextStatus);
          } else {
            setActiveUpdate(null);
            if (nextStatus?.success) {
              setUpdateInfo((prev) => (prev ? { ...prev, hasUpdate: false } : prev));
            }
          }
        }}
      />

      {isDisconnected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-md p-6">
          <div className="glass-modal rounded-3xl text-center p-8 max-w-sm w-full">
            <div className="flex items-center justify-center size-16 rounded-2xl text-rose-500 mx-auto mb-4">
              <PowerOff className="size-8" />
            </div>
            <h2 className="text-xl font-semibold text-text-main mb-2">Server Disconnected</h2>
            <p className="text-sm text-text-muted mb-6">The proxy server has been stopped.</p>
            <Button variant="secondary" fullWidth onClick={() => globalThis.location.reload()}>
              Reload Page
            </Button>
          </div>
        </div>
      )}
    </>
  );
}

Sidebar.propTypes = {
  onClose: PropTypes.func,
};
