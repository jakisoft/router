import { NextResponse } from "next/server";
import {
  getProviderConnections,
  getProviderNodes,
  getCombos,
  getCustomModels,
  getModelAliases,
} from "@/lib/localDb";
import { getDisabledModels } from "@/lib/disabledModelsDb";
import {
  AI_PROVIDERS,
  FREE_PROVIDERS,
  getProviderAlias,
  isOpenAICompatibleProvider,
  isAnthropicCompatibleProvider,
  isCustomEmbeddingProvider,
} from "@/shared/constants/providers";
import { PROVIDER_MODELS, PROVIDER_ID_TO_ALIAS } from "@/shared/constants/models";
import { buildModelsList } from "@/app/api/v1/models/route.js";

export const dynamic = "force-dynamic";

const ALL_KINDS = ["llm", "image", "video", "tts", "stt", "embedding", "webSearch", "webFetch"];

export async function GET() {
  try {
    const [connections, nodes, combos, customModels, modelAliases, disabledByAlias, liveModels] = await Promise.all([
      getProviderConnections().catch(() => []),
      getProviderNodes().catch(() => []),
      getCombos().catch(() => []),
      getCustomModels().catch(() => []),
      getModelAliases().catch(() => ({})),
      getDisabledModels().catch(() => ({})),
      buildModelsList(ALL_KINDS, { skipDynamicFetch: false }).catch(() => []),
    ]);

    const prefixMap = new Map();
    const modelsByPrefixMap = new Map();

    const ensurePrefix = (rawPrefix, meta = {}) => {
      const value = String(rawPrefix || "").trim();
      if (!value) return null;
      const key = value.toLowerCase();
      if (!prefixMap.has(key)) {
        prefixMap.set(key, {
          value,
          label: meta.label || value,
          kind: meta.kind || "provider",
          providerIds: meta.providerId ? [meta.providerId] : [],
        });
      } else {
        const existing = prefixMap.get(key);
        if (meta.label && existing.label === existing.value) existing.label = meta.label;
        if (meta.providerId && !existing.providerIds.includes(meta.providerId)) {
          existing.providerIds.push(meta.providerId);
        }
      }
      if (!modelsByPrefixMap.has(key)) {
        modelsByPrefixMap.set(key, new Map());
      }
      return key;
    };

    const addModelToPrefix = (rawPrefix, modelValue, displayName = null, kind = "llm") => {
      const pKey = ensurePrefix(rawPrefix);
      if (!pKey) return;
      const val = String(modelValue || "").trim();
      if (!val) return;
      const mKey = val.toLowerCase();
      const map = modelsByPrefixMap.get(pKey);
      if (!map.has(mKey)) {
        const prefixObj = prefixMap.get(pKey);
        map.set(mKey, {
          value: val,
          label: displayName || val,
          prefix: prefixObj.value,
          kind: kind || "llm",
        });
      }
    };

    const nodeById = new Map();
    for (const node of nodes || []) {
      if (!node?.id) continue;
      nodeById.set(node.id, node);
      if (node.prefix) {
        ensurePrefix(node.prefix, {
          label: node.name || node.prefix,
          kind: "node",
          providerId: node.id,
        });
      }
    }

    const activeConnections = (connections || []).filter((c) => c && c.isActive !== false);
    const activeProviderIds = new Set();
    for (const conn of activeConnections) {
      if (!conn?.provider) continue;
      activeProviderIds.add(conn.provider);
      const isCompatible =
        isOpenAICompatibleProvider(conn.provider) ||
        isAnthropicCompatibleProvider(conn.provider) ||
        isCustomEmbeddingProvider(conn.provider);
      if (isCompatible) {
        const node = nodeById.get(conn.provider);
        const prefix = conn?.providerSpecificData?.prefix || node?.prefix;
        if (prefix) {
          ensurePrefix(prefix, {
            label: node?.name || conn.name || prefix,
            kind: "node",
            providerId: conn.provider,
          });
        }
      } else {
        const alias = getProviderAlias(conn.provider) || PROVIDER_ID_TO_ALIAS[conn.provider] || conn.provider;
        const info = AI_PROVIDERS[conn.provider];
        ensurePrefix(alias, {
          label: info?.name || conn.name || alias,
          kind: "provider",
          providerId: conn.provider,
        });
      }
    }

    for (const [id, info] of Object.entries(FREE_PROVIDERS || {})) {
      if (info?.noAuth && !info?.hidden && !activeProviderIds.has(id)) {
        const alias = getProviderAlias(id) || id;
        ensurePrefix(alias, {
          label: info.name || alias,
          kind: "provider",
          providerId: id,
        });
      }
    }

    if (Array.isArray(combos) && combos.length > 0) {
      ensurePrefix("combo", { label: "Combos", kind: "combo" });
      for (const combo of combos) {
        if (combo?.name) {
          addModelToPrefix("combo", combo.name, combo.name, combo.kind || "combo");
        }
      }
    }

    for (const entry of liveModels || []) {
      if (!entry?.id) continue;
      if (entry.owned_by === "combo") {
        ensurePrefix("combo", { label: "Combos", kind: "combo" });
        addModelToPrefix("combo", entry.id, entry.id, entry.kind || "combo");
        continue;
      }
      if (entry.owned_by === "variant") {
        ensurePrefix("variant", { label: "Variants", kind: "variant" });
        addModelToPrefix("variant", entry.id, entry.id, "variant");
        continue;
      }
      const slash = entry.id.indexOf("/");
      if (slash > 0) {
        const prefix = entry.id.slice(0, slash);
        const modelName = entry.id.slice(slash + 1);
        addModelToPrefix(prefix, entry.id, modelName, entry.kind || "llm");
      }
    }

    for (const cm of customModels || []) {
      if (!cm?.id || !cm?.providerAlias) continue;
      const node = nodeById.get(cm.providerAlias);
      const prefix = node?.prefix || cm.providerAlias;
      const fullVal = `${prefix}/${cm.id}`;
      addModelToPrefix(prefix, fullVal, cm.name || cm.id, cm.kind || cm.type || "llm");
    }

    for (const [, fullModel] of Object.entries(modelAliases || {})) {
      if (typeof fullModel !== "string" || !fullModel.includes("/")) continue;
      const slash = fullModel.indexOf("/");
      const rawPrefix = fullModel.slice(0, slash);
      const rest = fullModel.slice(slash + 1);
      const node = nodeById.get(rawPrefix);
      const prefix = node?.prefix || rawPrefix;
      addModelToPrefix(prefix, `${prefix}/${rest}`, rest, "llm");
    }

    for (const conn of activeConnections) {
      const staticAlias = PROVIDER_ID_TO_ALIAS[conn.provider] || getProviderAlias(conn.provider) || conn.provider;
      const outputAlias = (conn?.providerSpecificData?.prefix || nodeById.get(conn.provider)?.prefix || staticAlias).trim();
      const staticList = PROVIDER_MODELS[staticAlias] || [];
      const disabledSet = new Set([
        ...(disabledByAlias[outputAlias] || []),
        ...(disabledByAlias[staticAlias] || []),
        ...(disabledByAlias[conn.provider] || []),
      ]);
      for (const m of staticList) {
        if (!m?.id || disabledSet.has(m.id)) continue;
        addModelToPrefix(outputAlias, `${outputAlias}/${m.id}`, m.name || m.id, m.kind || m.type || "llm");
      }
    }

    const prefixes = [];
    const modelsByPrefix = {};
    const allModels = [];
    const seenAll = new Set();

    const sortedPrefixEntries = Array.from(prefixMap.entries()).sort((a, b) => {
      const order = { node: 0, provider: 1, combo: 2, variant: 3 };
      const diff = (order[a[1].kind] ?? 9) - (order[b[1].kind] ?? 9);
      if (diff !== 0) return diff;
      return a[1].value.localeCompare(b[1].value);
    });

    for (const [pKey, pMeta] of sortedPrefixEntries) {
      const mList = Array.from((modelsByPrefixMap.get(pKey) || new Map()).values()).sort((a, b) =>
        a.value.localeCompare(b.value)
      );
      prefixes.push({
        value: pMeta.value,
        label: pMeta.label,
        kind: pMeta.kind,
        modelCount: mList.length,
      });
      modelsByPrefix[pMeta.value] = mList;
      for (const m of mList) {
        const mk = m.value.toLowerCase();
        if (!seenAll.has(mk)) {
          seenAll.add(mk);
          allModels.push(m);
        }
      }
    }

    return NextResponse.json({
      prefixes,
      modelsByPrefix,
      allModels,
    });
  } catch (error) {
    console.log("Error fetching key access options:", error);
    return NextResponse.json({ error: "Failed to fetch access options" }, { status: 500 });
  }
}
