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
  Copy,
  PowerOff,
  Radio,
  MessageSquare,
} from "lucide-react";
import { cn } from "@/shared/utils/cn";
import { APP_CONFIG, UPDATER_CONFIG } from "@/shared/constants/config";
import { MEDIA_PROVIDER_KINDS } from "@/shared/constants/providers";
import { useCopyToClipboard } from "@/shared/hooks/useCopyToClipboard";
import useSettingsStore from "@/store/settingsStore";
import Button from "./Button";
import { ConfirmModal } from "./Modal";

const VISIBLE_MEDIA_KINDS = ["embedding", "image", "video", "tts", "stt", "systemone"];
const COMBINED_WEB_ITEM = { id: "web", label: "Web Fetch & Search", Icon: Globe, href: "/dashboard/media-providers/web" };

const navItems = [
  { href: "/dashboard/endpoint", label: "Endpoint & Key", Icon: KeyRound },
  { href: "/dashboard/providers", label: "Providers", Icon: Server },
  { href: "/dashboard/combos", label: "Combos & Vision", Icon: Layers },
  { href: "/dashboard/usage", label: "Usage & Analytics", Icon: BarChart3 },
  { href: "/dashboard/quota", label: "Quota Tracker", Icon: Gauge },
  { href: "/dashboard/basic-chat", label: "Playground Chat", Icon: MessageSquare },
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
  const [isDisconnected, setIsDisconnected] = useState(false);
  const [updateInfo, setUpdateInfo] = useState(null);
  const [showUpdateModal, setShowUpdateModal] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);
  const [shutdownCountdown, setShutdownCountdown] = useState(0);
  const [enableTranslator, setEnableTranslator] = useState(false);
  const { copied, copy } = useCopyToClipboard(2000);
  const INSTALL_CMD = UPDATER_CONFIG.installCmdLatest;

  useEffect(() => {
    useSettingsStore.getState().fetchSettings().then((data) => {
      if (data?.enableTranslator) setEnableTranslator(true);
    });
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetch("/api/version")
        .then((res) => res.json())
        .then((data) => {
          if (data.hasUpdate) setUpdateInfo(data);
        })
        .catch(() => {});
    }, 2500);
    return () => clearTimeout(timer);
  }, []);

  const isActive = (href) => {
    if (href === "/dashboard/endpoint") {
      return pathname === "/dashboard" || pathname.startsWith("/dashboard/endpoint");
    }
    return pathname.startsWith(href);
  };

  const handleUpdate = () => {
    setShowUpdateModal(false);
    setIsUpdating(true);
  };

  const handleCopyAndShutdown = async () => {
    try {
      await navigator.clipboard.writeText(INSTALL_CMD);
    } catch {}
    copy(INSTALL_CMD);
    let remaining = UPDATER_CONFIG.shutdownCountdownSec;
    setShutdownCountdown(remaining);
    const timer = setInterval(() => {
      remaining -= 1;
      setShutdownCountdown(remaining);
      if (remaining <= 0) {
        clearInterval(timer);
        fetch("/api/version/shutdown", { method: "POST" }).catch(() => {});
        setIsDisconnected(true);
      }
    }, 1000);
  };

  const handleCancelUpdate = () => {
    setIsUpdating(false);
    setShutdownCountdown(0);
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
            <div className="flex items-center justify-center size-9 rounded-2xl bg-gradient-to-br from-brand-400 to-brand-600 shadow-[0_6px_18px_-4px_rgba(229,106,74,0.55)] ring-1 ring-white/25 text-white transition-transform group-hover:scale-105 shrink-0">
              <Radio className="size-4.5" />
            </div>
            <div className="flex flex-col min-w-0">
              <h1 className="text-sm font-semibold tracking-tight text-text-main truncate">
                {APP_CONFIG.name}
              </h1>
              <span className="text-[11px] text-text-muted font-mono">v{APP_CONFIG.version}</span>
            </div>
          </Link>

          {updateInfo && (
            <div className="flex flex-col gap-1.5 rounded-2xl p-2.5 bg-emerald-500/10 border border-emerald-500/20">
              <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                Update available: v{updateInfo.latestVersion}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => setShowUpdateModal(true)}
                  className="px-2.5 py-0.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-semibold transition-colors cursor-pointer"
                >
                  Update
                </button>
                <button
                  onClick={() => copy(INSTALL_CMD)}
                  title="Copy install command"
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

      <ConfirmModal
        isOpen={showUpdateModal}
        onClose={() => setShowUpdateModal(false)}
        onConfirm={handleUpdate}
        title="Update JakyRouter"
        message={`Show install command for v${updateInfo?.latestVersion || ""}? You can copy it and shutdown to install manually.`}
        confirmText="Show Command"
        cancelText="Cancel"
        variant="primary"
      />

      {(isDisconnected || isUpdating) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-md p-6">
          {isUpdating ? (
            <ManualUpdatePanel
              latestVersion={updateInfo?.latestVersion}
              installCmd={INSTALL_CMD}
              copied={copied}
              onCopyAndShutdown={handleCopyAndShutdown}
              onCancel={handleCancelUpdate}
              countdown={shutdownCountdown}
              isDisconnected={isDisconnected}
            />
          ) : (
            <div className="glass-modal rounded-3xl text-center p-8 max-w-sm w-full">
              <div className="flex items-center justify-center size-16 rounded-2xl bg-rose-500/15 text-rose-500 mx-auto mb-4">
                <PowerOff className="size-8" />
              </div>
              <h2 className="text-xl font-semibold text-text-main mb-2">Server Disconnected</h2>
              <p className="text-sm text-text-muted mb-6">The proxy server has been stopped.</p>
              <Button variant="secondary" fullWidth onClick={() => globalThis.location.reload()}>
                Reload Page
              </Button>
            </div>
          )}
        </div>
      )}
    </>
  );
}

Sidebar.propTypes = {
  onClose: PropTypes.func,
};

function ManualUpdatePanel({ latestVersion, installCmd, copied, onCopyAndShutdown, onCancel, countdown, isDisconnected }) {
  const isCountingDown = countdown > 0;
  return (
    <div className="w-full max-w-lg rounded-3xl glass-modal p-6">
      <div className="flex items-center gap-3 mb-4 min-w-0">
        <div className="flex items-center justify-center size-11 shrink-0 rounded-2xl bg-amber-500/15 text-amber-500">
          <Copy className="size-5" />
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-semibold text-text-main">Update JakyRouter{latestVersion ? ` to v${latestVersion}` : ""}</h2>
          <p className="text-xs text-text-muted">
            {isDisconnected
              ? "Server stopped. Paste the command into a terminal to install."
              : isCountingDown
              ? `Command copied. Server will stop in ${countdown}s...`
              : "Click the button below to copy the install command and shutdown."}
          </p>
        </div>
      </div>

      <p className="text-xs font-medium text-text-muted mb-2">Install command:</p>
      <div className="w-full px-3.5 py-2.5 rounded-xl glass-subcard mb-4">
        <code className="text-xs font-mono text-primary break-all">{installCmd}</code>
      </div>

      <ol className="text-xs text-text-muted space-y-1 list-decimal list-inside mb-5">
        <li>Click <strong className="text-text-main">Copy &amp; Shutdown</strong> below.</li>
        <li>Paste the command into your terminal and press Enter.</li>
        <li>Run <code className="px-1.5 py-0.5 rounded-md glass-pill text-emerald-500">jakyrouter</code> again after install.</li>
      </ol>

      {isDisconnected ? (
        <Button variant="secondary" fullWidth onClick={() => globalThis.location.reload()}>
          Reload Page
        </Button>
      ) : (
        <div className="flex gap-2">
          <Button variant="secondary" onClick={onCancel} disabled={isCountingDown}>
            Cancel
          </Button>
          <Button variant="primary" fullWidth onClick={onCopyAndShutdown} disabled={isCountingDown}>
            {copied ? "Copied — shutting down..." : isCountingDown ? `Shutting down in ${countdown}s` : "Copy & Shutdown"}
          </Button>
        </div>
      )}
    </div>
  );
}

ManualUpdatePanel.propTypes = {
  latestVersion: PropTypes.string,
  installCmd: PropTypes.string.isRequired,
  copied: PropTypes.bool,
  onCopyAndShutdown: PropTypes.func.isRequired,
  onCancel: PropTypes.func.isRequired,
  countdown: PropTypes.number,
  isDisconnected: PropTypes.bool,
};
