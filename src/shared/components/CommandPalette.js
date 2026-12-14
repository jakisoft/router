"use client";

import { useState, useEffect, useMemo, useRef } from "react";
import { useRouter } from "next/navigation";
import {
  Search,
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
  Network,
  Sparkles,
  Settings,
  Sun,
  Moon,
  ArrowRight,
  Globe,
  MessageSquare,
} from "lucide-react";
import { useTheme } from "@/shared/hooks/useTheme";
import { OAUTH_PROVIDERS, APIKEY_PROVIDERS } from "@/shared/constants/config";
import { FREE_PROVIDERS } from "@/shared/constants/providers";

const ROUTE_ITEMS = [
  { id: "endpoint", label: "Endpoint & API Keys", hint: "Gateway URLs, tunnels & keys", href: "/dashboard/endpoint", icon: KeyRound, group: "Navigation" },
  { id: "providers", label: "Providers", hint: "Manage AI provider accounts", href: "/dashboard/providers", icon: Server, group: "Navigation" },
  { id: "combos", label: "Combos & Vision Adapter", hint: "Model fallback chains & routing", href: "/dashboard/combos", icon: Layers, group: "Navigation" },
  { id: "usage", label: "Usage & Analytics", hint: "Tokens, costs, topology & charts", href: "/dashboard/usage", icon: BarChart3, group: "Navigation" },
  { id: "quota", label: "Quota Tracker", hint: "Live provider rate limits & resets", href: "/dashboard/quota", icon: Gauge, group: "Navigation" },
  { id: "ip-security", label: "IP Security & Web Monitor", hint: "API & Web visitors, WAF & bans", href: "/dashboard/ip-security", icon: ShieldBan, group: "Security" },
  { id: "prompt-injection", label: "Prompt Injection", hint: "Global & per-model system prompts", href: "/dashboard/prompt-injection", icon: ShieldAlert, group: "Security" },
  { id: "token-saver", label: "Token Saver", hint: "Compress prompts and outputs", href: "/dashboard/token-saver", icon: Zap, group: "Optimization" },
  { id: "cli-tools", label: "CLI Tools", hint: "Configure Claude, Codex, Cursor, Cline", href: "/dashboard/cli-tools", icon: Terminal, group: "Tools" },
  { id: "console-log", label: "Console Log", hint: "Live server SSE terminal logs", href: "/dashboard/console-log", icon: ScrollText, group: "System" },
  { id: "proxy-pools", label: "Proxy Pools", hint: "Outbound HTTP/SOCKS proxy pools", href: "/dashboard/proxy-pools", icon: Network, group: "System" },
  { id: "skills", label: "Agent Skills", hint: "Shareable skill links for AI agents", href: "/dashboard/skills", icon: Sparkles, group: "System" },
  { id: "web-media", label: "Web Fetch & Search", hint: "Media & web search providers", href: "/dashboard/media-providers/web", icon: Globe, group: "System" },
  { id: "basic-chat", label: "Basic Chat", hint: "Test connected models directly", href: "/dashboard/basic-chat", icon: MessageSquare, group: "Tools" },
  { id: "settings", label: "Settings & Profile", hint: "Auth, backup, Telegram & preferences", href: "/dashboard/profile", icon: Settings, group: "System" },
];

export default function CommandPalette({ isOpen, onClose }) {
  const router = useRouter();
  const { isDark, toggleTheme } = useTheme();
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef(null);

  const providerItems = useMemo(() => {
    const map = new Map();
    const sources = [OAUTH_PROVIDERS, FREE_PROVIDERS, APIKEY_PROVIDERS];
    for (const src of sources) {
      for (const [id, info] of Object.entries(src || {})) {
        if (!info || info.hidden || map.has(id)) continue;
        map.set(id, {
          id: `provider-${id}`,
          label: info.name || id,
          hint: `Provider · ${id}`,
          href: `/dashboard/providers/${id}`,
          icon: Server,
          group: "Providers",
        });
      }
    }
    return Array.from(map.values());
  }, []);

  const allItems = useMemo(() => {
    const actionItems = [
      {
        id: "toggle-theme",
        label: isDark ? "Switch to Light Mode" : "Switch to Dark Mode",
        hint: "Appearance",
        icon: isDark ? Sun : Moon,
        group: "Actions",
        action: () => toggleTheme(),
      },
    ];
    return [...ROUTE_ITEMS, ...actionItems, ...providerItems];
  }, [isDark, toggleTheme, providerItems]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allItems.slice(0, 12);
    return allItems
      .filter((item) => item.label.toLowerCase().includes(q) || item.hint.toLowerCase().includes(q))
      .slice(0, 16);
  }, [allItems, query]);

  useEffect(() => {
    if (isOpen) {
      setQuery("");
      setActiveIndex(0);
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [isOpen]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  const runItem = (item) => {
    if (!item) return;
    onClose();
    if (item.action) {
      item.action();
    } else if (item.href) {
      router.push(item.href);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        setActiveIndex((prev) => (filtered.length ? (prev + 1) % filtered.length : 0));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setActiveIndex((prev) => (filtered.length ? (prev - 1 + filtered.length) % filtered.length : 0));
      } else if (e.key === "Enter" && filtered[activeIndex]) {
        e.preventDefault();
        runItem(filtered[activeIndex]);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, filtered, activeIndex]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[70] flex items-start justify-center pt-[12vh] px-4">
      <div
        className="absolute inset-0 bg-black/45 backdrop-blur-md fade-in"
        onClick={onClose}
      />
      <div className="relative w-full max-w-xl glass-modal rounded-3xl overflow-hidden scale-in">
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-border/60">
          <Search className="size-4 text-primary shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to page, provider, or action..."
            className="flex-1 bg-transparent text-sm text-text-main placeholder:text-text-muted/70 focus:outline-none"
          />
          <kbd className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-lg glass-pill text-[10px] font-mono text-text-muted">
            ESC
          </kbd>
        </div>

        <div className="max-h-[380px] overflow-y-auto custom-scrollbar p-2">
          {filtered.length === 0 ? (
            <div className="py-10 text-center text-xs text-text-muted">
              No matching pages, providers, or actions.
            </div>
          ) : (
            <div className="flex flex-col gap-0.5">
              {filtered.map((item, idx) => {
                const Icon = item.icon;
                const active = idx === activeIndex;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => runItem(item)}
                    className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-2xl text-left transition-all ${
                      active
                        ? "bg-primary/14 text-text-main shadow-2xs"
                        : "text-text-muted hover:text-text-main hover:bg-black/[0.03] dark:hover:bg-white/[0.04]"
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className={`size-8 rounded-xl flex items-center justify-center shrink-0 ${
                        active ? "bg-primary/18 text-primary" : "glass-pill text-text-muted"
                      }`}>
                        <Icon className="size-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs sm:text-sm font-medium text-text-main truncate">{item.label}</p>
                        <p className="text-[11px] text-text-muted truncate">{item.hint}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-[10px] px-2 py-0.5 rounded-full glass-pill text-text-muted">
                        {item.group}
                      </span>
                      {active && <ArrowRight className="size-3.5 text-primary" />}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="px-4 py-2.5 border-t border-border/60 flex items-center justify-between text-[10px] text-text-muted">
          <div className="flex items-center gap-3">
            <span>↑↓ Navigate</span>
            <span>↵ Open</span>
          </div>
          <span className="font-mono">JakyRouter Spotlight</span>
        </div>
      </div>
    </div>
  );
}
