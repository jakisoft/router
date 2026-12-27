"use client";

import { useParams, notFound, useRouter } from "next/navigation";
import Link from "next/link";
import { useEffect, useState, useMemo } from "react";
import { Card, Badge, Button, Toggle, AddCustomEmbeddingModal } from "@/shared/components";
import { dialog } from "@/store/dialogStore";
import ProviderIcon from "@/shared/components/ProviderIcon";
import {
  MEDIA_PROVIDER_KINDS,
  AI_PROVIDERS,
  getProvidersByKind,
  getProviderAlias,
  isOpenAICompatibleProvider,
} from "@/shared/constants/providers";
import { modelSupportsMediaKind } from "@/shared/constants/models";
import {
  getProviderIconSrc,
  getCustomProviderFaviconSrc,
  CUSTOM_PROVIDER_FALLBACK_ICON,
} from "@/shared/utils/providerIcon";

const COMBO_KINDS = new Set([]);
const COMBO_BASE_NAMES = { image: "image-combo", tts: "tts-combo" };

function getEffectiveStatus(conn) {
  const isCooldown = Object.entries(conn).some(
    ([k, v]) => k.startsWith("modelLock_") && v && new Date(v).getTime() > Date.now()
  );
  return conn.testStatus === "unavailable" && !isCooldown ? "active" : conn.testStatus;
}

function MediaProviderCard({ provider, kind, connections, isCustom, mediaModelCount = 0, onToggle }) {
  const providerInfo = AI_PROVIDERS[provider.id];
  const isNoAuth = !!providerInfo?.noAuth;
  const isCompat = isOpenAICompatibleProvider(provider.id);

  const providerConns = connections.filter((c) => c.provider === provider.id);
  const connected = providerConns.filter((c) => { const s = getEffectiveStatus(c); return s === "active" || s === "success"; }).length;
  const error = providerConns.filter((c) => { const s = getEffectiveStatus(c); return s === "error" || s === "expired" || s === "unavailable"; }).length;
  const total = providerConns.length;
  const allDisabled = total > 0 && providerConns.every((c) => c.isActive === false);

  const handleToggleClick = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (onToggle) onToggle(provider.id, allDisabled);
  };

  const renderStatus = () => {
    if (isNoAuth) return <Badge variant="success" size="sm">Ready</Badge>;
    if (allDisabled) return <Badge variant="default" size="sm">Disabled</Badge>;
    if (total === 0) return <span className="text-xs text-text-muted">No connections</span>;
    return (
      <>
        {connected > 0 && <Badge variant="success" size="sm" dot>{connected} Connected</Badge>}
        {error > 0 && <Badge variant="error" size="sm" dot>{error} Error</Badge>}
        {connected === 0 && error === 0 && <Badge variant="default" size="sm">{total} Added</Badge>}
      </>
    );
  };

  const iconSrc = isCompat
    ? getCustomProviderFaviconSrc(provider.baseUrl)
    : (providerInfo ? getProviderIconSrc(provider.id) : `/providers/${provider.id}.png`);

  return (
    <Link href={`/dashboard/media-providers/${kind}/${provider.id}`} className="group min-w-0 block">
      <div
        className={`h-full rounded-2xl border border-border/70 bg-surface p-3.5 sm:p-4 shadow-2xs transition-all cursor-pointer hover:border-primary/50 hover:shadow-xs ${allDisabled ? "opacity-50" : ""}`}
      >
        <div className="flex min-w-0 items-center justify-between gap-3">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <div className="flex items-center justify-center shrink-0">
              <ProviderIcon
                src={iconSrc}
                fallbackSrc={isCompat ? CUSTOM_PROVIDER_FALLBACK_ICON : null}
                alt={provider.name}
                size={26}
                className="object-contain rounded-lg max-w-[26px] max-h-[26px]"
                fallbackText={provider.textIcon || provider.id.slice(0, 2).toUpperCase()}
                fallbackColor={provider.color}
              />
            </div>
            <div className="min-w-0 flex-1">
              <h3 className="font-semibold text-sm text-text-main truncate group-hover:text-primary transition-colors">{provider.name}</h3>
              <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                {isCustom && <Badge variant="default" size="sm">Custom</Badge>}
                {mediaModelCount > 0 && (
                  <Badge variant="primary" size="sm">{mediaModelCount} model{mediaModelCount === 1 ? "" : "s"}</Badge>
                )}
                {renderStatus()}
              </div>
            </div>
          </div>
          {total > 0 && (
            <div
              className="shrink-0"
              onClick={handleToggleClick}
            >
              <Toggle
                size="sm"
                checked={!allDisabled}
                onChange={() => {}}
                title={allDisabled ? "Enable provider" : "Disable provider"}
              />
            </div>
          )}
        </div>
      </div>
    </Link>
  );
}

function ComboList({ combos }) {
  if (combos.length === 0) return null;
  return (
    <div className="flex flex-col gap-2">
      {combos.map((combo) => (
        <Link key={combo.id} href={`/dashboard/media-providers/combo/${combo.id}`} className="min-w-0 block">
          <Card padding="xs" className="hover:bg-black/[0.02] dark:hover:bg-white/[0.02] transition-colors cursor-pointer">
            <div className="flex min-w-0 items-center gap-3">
              <span className="material-symbols-outlined shrink-0 text-primary text-[18px]">layers</span>
              <code className="text-sm font-mono font-medium flex-1 truncate">{combo.name}</code>
              <div className="flex flex-wrap items-center gap-1 sm:shrink-0">
                {combo.models.slice(0, 6).map((entry, i) => {
                  const pid = typeof entry === "string" ? entry.split("/")[0] : "";
                  const p = AI_PROVIDERS[pid];
                  return (
                    <div key={`${entry}-${i}`} title={p?.name || entry} className="size-5 rounded flex items-center justify-center" style={{ backgroundColor: `${(p?.color ?? "#888")}15` }}>
                      <ProviderIcon
                        src={`/providers/${pid}.png`}
                        alt={p?.name || pid}
                        size={18}
                        className="object-contain rounded max-w-[18px] max-h-[18px]"
                        fallbackText={p?.textIcon || pid.slice(0, 2).toUpperCase()}
                        fallbackColor={p?.color}
                      />
                    </div>
                  );
                })}
                {combo.models.length > 6 && (
                  <span className="text-[10px] text-text-muted ml-1">+{combo.models.length - 6}</span>
                )}
              </div>
              <span className="text-[11px] text-text-muted shrink-0">{combo.models.length}</span>
              <span className="material-symbols-outlined shrink-0 text-text-muted text-[16px]">chevron_right</span>
            </div>
          </Card>
        </Link>
      ))}
    </div>
  );
}

export default function MediaProviderKindPage() {
  const { kind } = useParams();
  const router = useRouter();
  const [connections, setConnections] = useState([]);
  const [providerNodes, setProviderNodes] = useState([]);
  const [customModels, setCustomModels] = useState([]);
  const [combos, setCombos] = useState([]);
  const [showAddCustomEmbedding, setShowAddCustomEmbedding] = useState(false);

  useEffect(() => {
    if (kind === "webSearch" || kind === "webFetch") {
      router.replace("/dashboard/media-providers/web");
    }
  }, [kind, router]);

  const kindConfig = MEDIA_PROVIDER_KINDS.find((k) => k.id === kind);
  const isEmbedding = kind === "embedding";
  const supportsCombo = COMBO_KINDS.has(kind);

  useEffect(() => {
    if (!kindConfig) return;
    fetch("/api/providers", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => setConnections(d.connections || []))
      .catch(() => {});
    fetch("/api/provider-nodes", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => setProviderNodes(d.nodes || []))
      .catch(() => {});
    fetch("/api/models/custom", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => setCustomModels(d.models || []))
      .catch(() => {});
    if (supportsCombo) {
      fetch("/api/combos", { cache: "no-store" })
        .then((r) => r.json())
        .then((d) => setCombos(d.combos || []))
        .catch(() => {});
    }
  }, [supportsCombo, kindConfig]);

  const { builtInProviders, customProviders } = useMemo(() => {
    if (!kindConfig) return { builtInProviders: [], customProviders: [] };
    const nativeProviders = getProvidersByKind(kind);
    const nativeIds = new Set(nativeProviders.map((p) => p.id));

    const extraBuiltIn = Object.values(AI_PROVIDERS)
      .filter((p) => {
        if (!p || p.hidden || nativeIds.has(p.id)) return false;
        const alias = getProviderAlias(p.id);
        return customModels.some(
          (m) => (m.providerAlias === p.id || m.providerAlias === alias) && modelSupportsMediaKind(m, kind)
        );
      })
      .map((p) => {
        const alias = getProviderAlias(p.id);
        const count = customModels.filter(
          (m) => (m.providerAlias === p.id || m.providerAlias === alias) && modelSupportsMediaKind(m, kind)
        ).length;
        return { ...p, _mediaModelCount: count };
      });

    const embeddingNodes = isEmbedding
      ? providerNodes
          .filter((n) => n.type === "custom-embedding")
          .map((n) => ({
            id: n.id,
            name: n.name || "Custom Embedding",
            color: "#6366F1",
            textIcon: "CE",
            baseUrl: n.baseUrl || "",
            _mediaModelCount: customModels.filter(
              (m) => (m.providerAlias === n.id || m.providerAlias === n.prefix) && modelSupportsMediaKind(m, kind)
            ).length,
          }))
      : [];

    const compatibleMediaNodes = providerNodes
      .filter((n) => n.type === "openai-compatible")
      .map((n) => {
        const count = customModels.filter(
          (m) => (m.providerAlias === n.id || m.providerAlias === n.prefix) && modelSupportsMediaKind(m, kind)
        ).length;
        return {
          id: n.id,
          name: n.name || "OpenAI Compatible",
          color: "#10A37F",
          textIcon: "OC",
          baseUrl: n.baseUrl || "",
          prefix: n.prefix || n.id,
          _mediaModelCount: count,
        };
      })
      .filter((n) => n._mediaModelCount > 0);

    return {
      builtInProviders: [...nativeProviders, ...extraBuiltIn],
      customProviders: [...compatibleMediaNodes, ...embeddingNodes],
    };
  }, [kind, kindConfig, isEmbedding, providerNodes, customModels]);

  if (!kindConfig) return notFound();

  const kindCombos = combos.filter((c) => c.kind === kind);
  const allProviders = [...builtInProviders, ...customProviders];

  const handleToggleProvider = async (providerId, newActive) => {
    const providerConns = connections.filter((c) => c.provider === providerId);
    setConnections((prev) =>
      prev.map((c) => (c.provider === providerId ? { ...c, isActive: newActive } : c))
    );
    await Promise.allSettled(
      providerConns.map((c) =>
        fetch(`/api/providers/${c.id}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ isActive: newActive }),
        })
      )
    );
  };

  const handleCreateCombo = async () => {
    const base = COMBO_BASE_NAMES[kind] || `${kind}-combo`;
    let name = base;
    let i = 1;
    const existing = new Set(combos.map((c) => c.name));
    while (existing.has(name)) { name = `${base}-${i++}`; }
    const res = await fetch("/api/combos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, models: [], kind }),
    });
    if (res.ok) {
      const created = await res.json();
      router.push(`/dashboard/media-providers/combo/${created.id}`);
    } else {
      const err = await res.json();
      await dialog.alert({ title: "Error", message: err.error || "Failed to create combo", variant: "danger" });
    }
  };

  return (
    <div className="flex flex-col gap-6">
      {(isEmbedding || supportsCombo) && (
        <div className="flex flex-wrap items-center justify-end gap-2">
          {supportsCombo && (
            <Button size="sm" icon="add" onClick={handleCreateCombo}>Create Combo</Button>
          )}
          {isEmbedding && (
            <Button size="sm" icon="add" onClick={() => setShowAddCustomEmbedding(true)}>
              Add Custom Embedding
            </Button>
          )}
        </div>
      )}

      {supportsCombo && kindCombos.length > 0 && (
        <ComboList combos={kindCombos} />
      )}

      {allProviders.length === 0 ? (
        <div className="text-center py-12 border border-dashed border-border rounded-xl text-text-muted text-sm">
          No providers support <strong>{kindConfig.label}</strong> yet.
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {customProviders.map((provider) => (
            <MediaProviderCard
              key={provider.id}
              provider={provider}
              kind={kind}
              connections={connections}
              isCustom
              mediaModelCount={provider._mediaModelCount || 0}
              onToggle={handleToggleProvider}
            />
          ))}
          {builtInProviders.map((provider) => (
            <MediaProviderCard
              key={provider.id}
              provider={provider}
              kind={kind}
              connections={connections}
              mediaModelCount={provider._mediaModelCount || 0}
              onToggle={handleToggleProvider}
            />
          ))}
        </div>
      )}

      {isEmbedding && (
        <AddCustomEmbeddingModal
          isOpen={showAddCustomEmbedding}
          onClose={() => setShowAddCustomEmbedding(false)}
          onCreated={(node) => {
            setProviderNodes((prev) => [...prev, node]);
            setShowAddCustomEmbedding(false);
          }}
        />
      )}
    </div>
  );
}
