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
  { href: "/dashboard/combos", label: "Combo & Vision Adapter", Icon: Layers },
  { href: "/dashboard/usage", label: "Usage", Icon: BarChart3 },
  { href: "/dashboard/quota", label: "Quota Tracker", Icon: Gauge },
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

  return (
    <>
      <aside className="flex w-72 flex-col border-r border-border/60 bg-sidebar/95 backdrop-blur-xl transition-colors duration-300 h-full min-h-0 select-none">
        <div className="flex items-center gap-2 px-6 pt-5 pb-2">
          <div className="w-2.5 h-2.5 rounded-full bg-[#FF5F56]/90" />
          <div className="w-2.5 h-2.5 rounded-full bg-[#FFBD2E]/90" />
          <div className="w-2.5 h-2.5 rounded-full bg-[#27C93F]/90" />
        </div>

        <div className="px-6 py-3.5 flex flex-col gap-2">
          <Link href="/dashboard" className="flex items-center gap-3 group">
            <div className="flex items-center justify-center size-9 rounded-xl bg-gradient-to-br from-brand-500 to-brand-700 shadow-sm text-white transition-transform group-hover:scale-105">
              <Radio className="size-5" />
            </div>
            <div className="flex flex-col min-w-0">
              <h1 className="text-base font-semibold tracking-tight text-text-main truncate">
                {APP_CONFIG.name}
              </h1>
              <span className="text-[11px] text-text-muted font-mono">v{APP_CONFIG.version}</span>
            </div>
          </Link>
          {updateInfo && (
            <div className="flex flex-col gap-1.5 rounded-lg p-2 bg-green-500/10 border border-green-500/20">
              <span className="text-[11px] font-semibold text-green-600 dark:text-green-400">
                Update available: v{updateInfo.latestVersion}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => setShowUpdateModal(true)}
                  className="px-2 py-0.5 rounded bg-green-600 hover:bg-green-700 text-white text-[10px] font-semibold transition-colors cursor-pointer"
                >
                  Update
                </button>
                <button
                  onClick={() => copy(INSTALL_CMD)}
                  title="Copy install command"
                  className="flex-1 text-left hover:opacity-80 transition-opacity cursor-pointer min-w-0"
                >
                  <code className="block text-[9px] text-green-700 dark:text-green-300 font-mono truncate">
                    {copied ? "copied!" : INSTALL_CMD}
                  </code>
                </button>
              </div>
            </div>
          )}
        </div>

        <nav className="flex-1 px-3 py-2 space-y-0.5 overflow-y-auto custom-scrollbar min-h-0">
          {navItems.map((item) => {
            const ItemIcon = item.Icon;
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={onClose}
                className={cn(
                  "flex items-center gap-3 px-3 py-2 rounded-lg text-xs font-medium transition-all group",
                  active
                    ? "bg-primary/10 text-primary font-semibold shadow-xs"
                    : "text-text-muted hover:bg-surface-2 hover:text-text-main"
                )}
              >
                <ItemIcon className={cn("size-4 shrink-0 transition-colors", active ? "text-primary" : "group-hover:text-primary")} />
                <span className="truncate">{item.label}</span>
              </Link>
            );
          })}

          <div className="pt-3 mt-2 space-y-0.5 border-t border-border/40">
            <p className="px-3 text-[10px] font-bold text-text-muted/60 uppercase tracking-wider mb-1.5">
              System
            </p>

            <button
              onClick={() => setMediaOpen((v) => !v)}
              className={cn(
                "w-full flex items-center gap-3 px-3 py-2 rounded-lg text-xs font-medium transition-all group",
                pathname.startsWith("/dashboard/media-providers")
                  ? "bg-primary/10 text-primary font-semibold shadow-xs"
                  : "text-text-muted hover:bg-surface-2 hover:text-text-main"
              )}
            >
              <Film className="size-4 shrink-0" />
              <span className="flex-1 text-left truncate">Media Providers</span>
              <ChevronDown
                className={cn("size-3.5 transition-transform duration-200", mediaOpen && "rotate-180")}
              />
            </button>
            {mediaOpen && (
              <div className="pl-4 space-y-0.5">
                {MEDIA_PROVIDER_KINDS.filter((k) => VISIBLE_MEDIA_KINDS.includes(k.id)).map((kind) => (
                  <Link
                    key={kind.id}
                    href={`/dashboard/media-providers/${kind.id}`}
                    onClick={onClose}
                    className={cn(
                      "flex items-center gap-2.5 px-3 py-1.5 rounded-lg text-xs transition-all",
                      pathname.startsWith(`/dashboard/media-providers/${kind.id}`)
                        ? "bg-primary/10 text-primary font-semibold"
                        : "text-text-muted hover:bg-surface-2 hover:text-text-main"
                    )}
                  >
                    <span className="size-1.5 rounded-full bg-primary/60" />
                    <span className="truncate">{kind.label}</span>
                  </Link>
                ))}
                <Link
                  key={COMBINED_WEB_ITEM.id}
                  href={COMBINED_WEB_ITEM.href}
                  onClick={onClose}
                  className={cn(
                    "flex items-center gap-2.5 px-3 py-1.5 rounded-lg text-xs transition-all",
                    pathname.startsWith(COMBINED_WEB_ITEM.href)
                      ? "bg-primary/10 text-primary font-semibold"
                      : "text-text-muted hover:bg-surface-2 hover:text-text-main"
                  )}
                >
                  <span className="size-1.5 rounded-full bg-primary/60" />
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
                  className={cn(
                    "flex items-center gap-3 px-3 py-2 rounded-lg text-xs font-medium transition-all group",
                    active
                      ? "bg-primary/10 text-primary font-semibold shadow-xs"
                      : "text-text-muted hover:bg-surface-2 hover:text-text-main"
                  )}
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
                  className={cn(
                    "flex items-center gap-3 px-3 py-2 rounded-lg text-xs font-medium transition-all group",
                    active
                      ? "bg-primary/10 text-primary font-semibold shadow-xs"
                      : "text-text-muted hover:bg-surface-2 hover:text-text-main"
                  )}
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
              className="flex items-center gap-3 px-3 py-2 rounded-lg text-xs font-medium transition-all group w-full text-text-muted hover:bg-surface-2 hover:text-text-main"
            >
              <Laptop className="size-4 shrink-0 group-hover:text-primary transition-colors" />
              <span className="truncate">9Remote</span>
              <span className="ml-auto text-[9px] font-semibold px-1 py-0.5 rounded bg-orange-500/15 text-orange-400">
                HOT
              </span>
            </a>

            <Link
              href="/dashboard/profile"
              onClick={onClose}
              className={cn(
                "flex items-center gap-3 px-3 py-2 rounded-lg text-xs font-medium transition-all group",
                isActive("/dashboard/profile")
                  ? "bg-primary/10 text-primary font-semibold shadow-xs"
                  : "text-text-muted hover:bg-surface-2 hover:text-text-main"
              )}
            >
              <Settings className={cn("size-4 shrink-0 transition-colors", isActive("/dashboard/profile") ? "text-primary" : "group-hover:text-primary")} />
              <span className="truncate">Settings</span>
            </Link>
          </div>
        </nav>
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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-6">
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
            <div className="text-center p-8">
              <div className="flex items-center justify-center size-16 rounded-full bg-red-500/20 text-red-500 mx-auto mb-4">
                <PowerOff className="size-8" />
              </div>
              <h2 className="text-xl font-semibold text-white mb-2">Server Disconnected</h2>
              <p className="text-text-muted mb-6">The proxy server has been stopped.</p>
              <Button variant="secondary" onClick={() => globalThis.location.reload()}>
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
    <div className="w-full max-w-lg rounded-xl bg-neutral-900/95 border border-white/10 p-6 text-white">
      <div className="flex items-center gap-3 mb-4 min-w-0">
        <div className="flex items-center justify-center size-11 shrink-0 rounded-full bg-amber-500/20 text-amber-400">
          <Copy className="size-5" />
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-semibold">Update JakyRouter{latestVersion ? ` to v${latestVersion}` : ""}</h2>
          <p className="text-xs text-white/60">
            {isDisconnected
              ? "Server stopped. Paste the command into a terminal to install."
              : isCountingDown
              ? `Command copied. Server will stop in ${countdown}s...`
              : "Click the button below to copy the install command and shutdown."}
          </p>
        </div>
      </div>

      <p className="text-sm text-white/80 mb-2">Install command:</p>
      <div className="w-full px-3 py-2 rounded bg-white/5 mb-4">
        <code className="text-xs font-mono text-amber-400 break-all">{installCmd}</code>
      </div>

      <ol className="text-xs text-white/70 space-y-1 list-decimal list-inside mb-4">
        <li>Click <strong>Copy & Shutdown</strong> below.</li>
        <li>Paste the command into your terminal and press Enter.</li>
        <li>Run <code className="px-1 rounded bg-white/10 text-green-400">jakyrouter</code> again after install.</li>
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
