"use client";

import { useEffect, useMemo, useState } from "react";
import { usePathname } from "next/navigation";
import Link from "next/link";
import PropTypes from "prop-types";
import { Menu, ChevronRight, Search, X, Heart, User, Command } from "lucide-react";
import ProviderIcon from "@/shared/components/ProviderIcon";
import HeaderMenu from "@/shared/components/HeaderMenu";
import HeaderLanguage from "@/shared/components/HeaderLanguage";
import ThemeToggle from "@/shared/components/ThemeToggle";
import DonateModal from "@/shared/components/DonateModal";
import { useHeaderSearchStore } from "@/store/headerSearchStore";
import { OAUTH_PROVIDERS, APIKEY_PROVIDERS } from "@/shared/constants/config";
import { CLI_TOOLS } from "@/shared/constants/cliTools";
import { MEDIA_PROVIDER_KINDS, AI_PROVIDERS } from "@/shared/constants/providers";
import { getProviderIconSrc } from "@/shared/utils/providerIcon";
import { translate } from "@/i18n/runtime";

const getPageInfo = (pathname) => {
  if (!pathname) return { title: "", description: "", breadcrumbs: [] };

  if (pathname === "/dashboard/media-providers/web") {
    return {
      title: "Web Fetch & Search",
      description: "Manage web search and fetch providers and combos",
      icon: "language",
      breadcrumbs: [],
    };
  }

  if (pathname.includes("/media-providers/combo/")) {
    return {
      title: "Combo",
      description: "",
      breadcrumbs: [
        { label: "Media Providers", href: "/dashboard/media-providers/web" },
        { label: "Combo" },
      ],
    };
  }

  const mediaDetailMatch = pathname.match(/\/media-providers\/([^/]+)\/([^/]+)$/);
  if (mediaDetailMatch) {
    const kindId = mediaDetailMatch[1];
    const providerId = mediaDetailMatch[2];
    const kindConfig = MEDIA_PROVIDER_KINDS.find((k) => k.id === kindId);
    const provider = AI_PROVIDERS[providerId];
    return {
      title: provider?.name || providerId,
      description: "",
      breadcrumbs: [
        { label: "Media Providers", href: `/dashboard/media-providers/${kindId}` },
        { label: kindConfig?.label || kindId, href: `/dashboard/media-providers/${kindId}` },
        { label: provider?.name || providerId, image: getProviderIconSrc(providerId) },
      ],
    };
  }

  const mediaKindMatch = pathname.match(/\/media-providers\/([^/]+)$/);
  if (mediaKindMatch) {
    const kindId = mediaKindMatch[1];
    const kindConfig = MEDIA_PROVIDER_KINDS.find((k) => k.id === kindId);
    return {
      title: kindConfig?.label || kindId,
      description: `Manage your ${kindConfig?.label || kindId} providers`,
      icon: kindConfig?.icon || "perm_media",
      breadcrumbs: [],
    };
  }

  if (pathname === "/dashboard/providers/new") {
    return {
      title: "Add New Provider",
      description: "",
      breadcrumbs: [
        { label: "Providers", href: "/dashboard/providers" },
        { label: "Add New Provider" },
      ],
    };
  }

  const providerMatch = pathname.match(/\/providers\/([^/]+)$/);
  if (providerMatch) {
    const providerId = providerMatch[1];
    const providerInfo =
      OAUTH_PROVIDERS[providerId] || APIKEY_PROVIDERS[providerId] || AI_PROVIDERS[providerId];
    if (providerInfo) {
      return {
        title: providerInfo.name,
        description: "",
        breadcrumbs: [
          { label: "Providers", href: "/dashboard/providers" },
          {
            label: providerInfo.name,
            image: getProviderIconSrc(providerInfo.id),
          },
        ],
      };
    }
    return {
      title: "Custom Endpoint",
      description: "",
      breadcrumbs: [
        { label: "Providers", href: "/dashboard/providers" },
        { label: "Custom Endpoint" },
      ],
    };
  }

  const cliToolMatch = pathname.match(/\/cli-tools\/([^/]+)$/);
  if (cliToolMatch) {
    const toolId = cliToolMatch[1];
    const tool = CLI_TOOLS?.[toolId];
    return {
      title: tool?.name || toolId,
      description: "",
      breadcrumbs: [
        { label: "CLI Tools", href: "/dashboard/cli-tools" },
        { label: tool?.name || toolId },
      ],
    };
  }

  if (pathname.includes("/providers") && !pathname.includes("/media-providers"))
    return {
      title: "Providers",
      description: "Manage your AI provider connections",
      icon: "dns",
      breadcrumbs: [],
    };
  if (pathname.includes("/combos"))
    return {
      title: "Combos",
      description: "Model combos with fallback",
      icon: "layers",
      breadcrumbs: [],
    };
  if (pathname.includes("/usage"))
    return {
      title: "Usage & Analytics",
      description: "Monitor your API usage, token consumption, and request logs",
      icon: "bar_chart",
      breadcrumbs: [],
    };
  if (pathname.includes("/auth-files"))
    return {
      title: "Auth Files",
      description: "Map provider credentials stored in the local database",
      icon: "vpn_key",
      breadcrumbs: [],
    };
  if (pathname.includes("/quota"))
    return {
      title: "Quota Tracker",
      description: "Track and manage your API quota limits",
      icon: "data_usage",
      breadcrumbs: [],
    };
  if (pathname.includes("/mitm"))
    return {
      title: "MITM Proxy",
      description: "Intercept CLI tool traffic and route through JakyRouter",
      icon: "security",
      breadcrumbs: [],
    };
  if (pathname.includes("/ip-security"))
    return {
      title: "IP Security",
      description: "Monitor API & web frontend visitors, WAF threats, and IP access rules",
      icon: "shield",
      breadcrumbs: [],
    };
  if (pathname.includes("/token-saver"))
    return {
      title: "Token Saver",
      description: "Compress prompts and outputs to save tokens",
      icon: "savings",
      breadcrumbs: [],
    };
  if (pathname.includes("/pxpipe"))
    return {
      title: "PXPIPE",
      description: "Inspect pipeline execution trace and telemetry",
      icon: "analytics",
      breadcrumbs: [],
    };
  if (pathname.includes("/chat") || pathname.includes("/basic-chat"))
    return {
      title: "Playground Chat",
      description: "Test and chat directly with connected models",
      icon: "chat",
      breadcrumbs: [],
    };
  if (pathname.includes("/cli-tools"))
    return {
      title: "CLI Tools",
      description: "Configure CLI tools",
      icon: "terminal",
      breadcrumbs: [],
    };
  if (pathname.includes("/proxy-pools"))
    return {
      title: "Proxy Pools",
      description: "Manage your proxy pool configurations",
      icon: "lan",
      breadcrumbs: [],
    };
  if (pathname.includes("/skills"))
    return {
      title: "Agent Skills",
      description: "Copy a link and paste to your AI to use JakyRouter",
      icon: "extension",
      breadcrumbs: [],
    };
  if (pathname.includes("/endpoint"))
    return {
      title: "Endpoint",
      description: "API gateway endpoints, tunnels, and access keys",
      icon: "api",
      breadcrumbs: [],
    };
  if (pathname.includes("/profile"))
    return {
      title: "Settings",
      description: "Manage security, backups, and gateway preferences",
      icon: "settings",
      breadcrumbs: [],
    };
  if (pathname.includes("/prompt-injection"))
    return {
      title: "Prompt Injection",
      description: "Inject custom system prompts globally or per model variant",
      icon: "shield_alert",
      breadcrumbs: [],
    };
  if (pathname.includes("/translator"))
    return {
      title: "Translator",
      description: "Debug translation flow between formats",
      icon: "translate",
      breadcrumbs: [],
    };
  if (pathname.includes("/console-log"))
    return {
      title: "Console Log",
      description: "Live server console output",
      icon: "monitor",
      breadcrumbs: [],
    };
  if (pathname === "/dashboard")
    return {
      title: "Endpoint",
      description: "API gateway endpoints, tunnels, and access keys",
      icon: "api",
      breadcrumbs: [],
    };
  return { title: "", description: "", breadcrumbs: [] };
};

export default function Header({ onMenuClick, onOpenCommand, showMenuButton = true }) {
  const pathname = usePathname();
  const [donateOpen, setDonateOpen] = useState(false);
  const [displayName, setDisplayName] = useState("");
  const [loginMethod, setLoginMethod] = useState("");

  const { title, description, breadcrumbs } = useMemo(
    () => getPageInfo(pathname),
    [pathname]
  );

  useEffect(() => {
    let cancelled = false;

    async function loadAuthStatus() {
      try {
        const res = await fetch("/api/auth/status");
        if (!res.ok) return;
        const data = await res.json();
        if (!cancelled) {
          setDisplayName(data?.displayName || data?.samlName || data?.samlEmail || data?.oidcName || data?.oidcEmail || "");
          setLoginMethod(data?.loginMethod || "");
        }
      } catch {
        if (!cancelled) {
          setDisplayName("");
          setLoginMethod("");
        }
      }
    }

    loadAuthStatus();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleLogout = async () => {
    try {
      const res = await fetch("/api/auth/logout", { method: "POST" });
      if (res.ok) {
        window.location.assign("/login");
      }
    } catch (err) {
      console.error("Failed to logout:", err);
    }
  };

  return (
    <header className="sticky top-0 shrink-0 flex items-center justify-between gap-2 sm:gap-3 px-3.5 sm:px-6 lg:px-8 py-2.5 glass-header z-30">
      <div className="flex items-center gap-2.5 min-w-0 flex-1">
        {showMenuButton && (
          <button
            onClick={onMenuClick}
            className="p-2 -ml-1 rounded-xl text-text-muted hover:text-text-main hover:bg-black/5 dark:hover:bg-white/10 transition-colors lg:hidden shrink-0"
            aria-label="Open navigation menu"
          >
            <Menu className="size-5" />
          </button>
        )}

        <div className="flex flex-col min-w-0 flex-1">
          {breadcrumbs.length > 0 ? (
            <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
              {breadcrumbs.map((crumb, index) => (
                <div
                  key={`${crumb.label}-${crumb.href || "current"}`}
                  className={`items-center gap-1.5 sm:gap-2 min-w-0 ${
                    index < breadcrumbs.length - 1 ? "hidden sm:flex min-w-0 max-w-[180px]" : "flex flex-1"
                  }`}
                >
                  {index > 0 && (
                    <ChevronRight className="size-3.5 text-text-muted/60 shrink-0 hidden sm:inline" />
                  )}
                  {crumb.href ? (
                    <Link
                      href={crumb.href}
                      className="text-xs sm:text-sm text-text-muted hover:text-primary transition-colors truncate font-medium"
                    >
                      {crumb.label}
                    </Link>
                  ) : (
                    <div className="flex items-center gap-2 min-w-0">
                      {crumb.image && (
                        <ProviderIcon
                          src={crumb.image}
                          alt={crumb.label}
                          size={24}
                          className="object-contain rounded-lg max-w-[22px] max-h-[22px] sm:max-w-[26px] sm:max-h-[26px] shrink-0"
                          fallbackText={crumb.label.slice(0, 2).toUpperCase()}
                        />
                      )}
                      <h1 className="text-sm sm:text-lg font-semibold text-text-main tracking-tight truncate">
                        {translate(crumb.label)}
                      </h1>
                    </div>
                  )}
                </div>
              ))}
            </div>
          ) : title ? (
            <div className="min-w-0">
              <div className="flex items-center gap-2 min-w-0">
                <h1 className="text-base sm:text-lg font-semibold tracking-tight text-text-main truncate">
                  {translate(title)}
                </h1>
              </div>
              {description && (
                <p className="hidden md:block text-[11px] text-text-muted truncate mt-0.5">
                  {translate(description)}
                </p>
              )}
            </div>
          ) : null}
        </div>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        {displayName && (loginMethod === "OIDC" || loginMethod === "SAML") && (
          <div
            className="hidden xl:flex items-center max-w-[200px] px-2.5 py-1 rounded-full glass-pill text-xs text-text-muted truncate"
            title={displayName}
          >
            <User className="size-3.5 mr-1.5 text-primary shrink-0" />
            <span className="truncate">{displayName}</span>
            <span className="ml-2 shrink-0 rounded-full bg-primary/12 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-primary">
              {loginMethod}
            </span>
          </div>
        )}

        <HeaderSearch />

        {onOpenCommand && (
          <button
            type="button"
            onClick={onOpenCommand}
            className="hidden sm:inline-flex items-center gap-1.5 h-8 px-2.5 rounded-xl glass-pill text-xs text-text-muted hover:text-text-main hover:border-primary/35 transition-all"
            title="Quick Jump (⌘K)"
          >
            <Command className="size-3.5 text-primary" />
            <span className="hidden md:inline text-[11px]">Jump</span>
            <kbd className="text-[10px] font-mono text-text-muted/80">⌘K</kbd>
          </button>
        )}

        <button
          onClick={() => setDonateOpen(true)}
          className="hidden md:flex items-center gap-1.5 px-2.5 h-8 rounded-xl border border-pink-500/25 bg-pink-500/10 text-pink-600 dark:text-pink-400 hover:bg-pink-500/18 transition-colors text-xs font-medium"
          aria-label="Donate"
        >
          <Heart className="size-3.5 fill-current" />
          <span>Donate</span>
        </button>

        <ThemeToggle />
        <HeaderLanguage />
        <HeaderMenu onLogout={handleLogout} />
      </div>
      <DonateModal isOpen={donateOpen} onClose={() => setDonateOpen(false)} />
    </header>
  );
}

function HeaderSearch() {
  const visible = useHeaderSearchStore((s) => s.visible);
  const query = useHeaderSearchStore((s) => s.query);
  const placeholder = useHeaderSearchStore((s) => s.placeholder);
  const setQuery = useHeaderSearchStore((s) => s.setQuery);

  if (!visible) return null;

  return (
    <div className="relative w-32 sm:w-48 lg:w-56">
      <Search className="size-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-text-muted pointer-events-none" />
      <input
        type="text"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={placeholder}
        className="w-full h-8 pl-8 pr-7 rounded-xl glass-input text-xs text-text-main placeholder:text-text-muted/70 focus:outline-none transition-all"
      />
      {query && (
        <button
          type="button"
          onClick={() => setQuery("")}
          className="absolute right-1.5 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-main p-0.5 rounded-full hover:bg-black/5 dark:hover:bg-white/10"
          aria-label="Clear search"
        >
          <X className="size-3" />
        </button>
      )}
    </div>
  );
}

Header.propTypes = {
  onMenuClick: PropTypes.func,
  onOpenCommand: PropTypes.func,
  showMenuButton: PropTypes.bool,
};
