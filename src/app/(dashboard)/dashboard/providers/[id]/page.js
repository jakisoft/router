"use client";

import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import dynamic from "next/dynamic";
import { getProviderIconSrc, getCustomProviderFaviconSrc, CUSTOM_PROVIDER_FALLBACK_ICON } from "@/shared/utils/providerIcon";
import ProviderIcon from "@/shared/components/ProviderIcon";
import { Card, Button, Badge, Modal, ProviderDetailSkeleton, Toggle, Checkbox, Select, NoAuthProxyCard, ConfirmModal, Pagination } from "@/shared/components";
import { OAUTH_PROVIDERS, APIKEY_PROVIDERS, FREE_PROVIDERS, FREE_TIER_PROVIDERS, WEB_COOKIE_PROVIDERS, USAGE_SUPPORTED_PROVIDERS, USAGE_APIKEY_PROVIDERS, getProviderAlias, isOpenAICompatibleProvider, isAnthropicCompatibleProvider, AI_PROVIDERS } from "@/shared/constants/providers";
import { parseQuotaData, getQuotaCache, setQuotaCache } from "@/app/(dashboard)/dashboard/usage/components/ProviderLimits/utils";
import { getModelsByProviderId, getModelKind } from "@/shared/constants/models";
import { getThinkingLevels } from "open-sse/providers/thinkingLevels.js";
import { useCopyToClipboard } from "@/shared/hooks/useCopyToClipboard";
import { useModelCaps } from "@/shared/hooks/useModelCaps";
import { translate, onLocaleChange } from "@/i18n/runtime";
import { fetchSuggestedModels } from "@/shared/utils/providerModelsFetcher";
import { getProviderCustomModelRows } from "@/shared/utils/providerCustomModels";
import { useNotificationStore } from "@/store/notificationStore";
import { dialog } from "@/store/dialogStore";
import ModelRow from "./ModelRow";
import CompatibleModelsSection from "./CompatibleModelsSection";
import ConnectionRow from "./ConnectionRow";
import CustomConfigCard from "./CustomConfigCard";
import WebLoginButton, { WEB_LOGIN_PROVIDERS } from "../components/WebLoginButton.js";
import MinimaxLeaseButton from "../components/MinimaxLeaseButton.js";
import { getScheduleSlotLabels } from "@/shared/services/quotaPingSchedule";

const OAuthModal = dynamic(() => import("@/shared/components/OAuthModal"), { ssr: false });
const KiroOAuthWrapper = dynamic(() => import("@/shared/components/KiroOAuthWrapper"), { ssr: false });
const CursorAuthModal = dynamic(() => import("@/shared/components/CursorAuthModal"), { ssr: false });
const ZedAuthModal = dynamic(() => import("@/shared/components/ZedAuthModal"), { ssr: false });
const XiaomiMimoAuthModal = dynamic(() => import("@/shared/components/XiaomiMimoAuthModal"), { ssr: false });
const IFlowCookieModal = dynamic(() => import("@/shared/components/IFlowCookieModal"), { ssr: false });
const GitLabAuthModal = dynamic(() => import("@/shared/components/GitLabAuthModal"), { ssr: false });
const EditConnectionModal = dynamic(() => import("@/shared/components/EditConnectionModal"), { ssr: false });
const AddApiKeyModal = dynamic(() => import("./AddApiKeyModal"), { ssr: false });
const EditCompatibleNodeModal = dynamic(() => import("./EditCompatibleNodeModal"), { ssr: false });
const AddCustomModelModal = dynamic(() => import("./AddCustomModelModal"), { ssr: false });
const BulkImportCodexModal = dynamic(() => import("./BulkImportCodexModal"), { ssr: false });
const BulkImportGrokCliModal = dynamic(() => import("./BulkImportGrokCliModal"), { ssr: false });
const AutoPingScheduleModal = dynamic(() => import("./AutoPingScheduleModal"), { ssr: false });
const EditModelModal = dynamic(() => import("./EditModelModal"), { ssr: false });
const CustomModelTestModal = dynamic(() => import("./CustomModelTestModal"), { ssr: false });

async function runPool(items, concurrency, fn) {
  const queue = [...items];
  const workers = Math.min(concurrency, Math.max(1, queue.length));
  await Promise.all(
    Array.from({ length: workers }, async () => {
      while (queue.length > 0) {
        const item = queue.shift();
        if (item !== undefined) await fn(item);
      }
    })
  );
}

const ONE_BY_ONE_DELAY_MS = 1000;

const MCODE_LEASE_PROVIDERS = new Set(["minimax-code", "minimax-code-global"]);

const AUTO_PING_SETTINGS_KEYS = {
  claude: "claudeAutoPing",
  codex: "codexAutoPing",
};

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export default function ProviderDetailPage() {
  const params = useParams();
  const router = useRouter();
  const providerId = params.id;
  const { getCaps } = useModelCaps();
  const [connections, setConnections] = useState([]);
  const [loading, setLoading] = useState(true);
  const [providerNode, setProviderNode] = useState(null);
  const [proxyPools, setProxyPools] = useState([]);
  const [showOAuthModal, setShowOAuthModal] = useState(false);
  const [showXiaomiMimoModal, setShowXiaomiMimoModal] = useState(false);
  const [showIFlowCookieModal, setShowIFlowCookieModal] = useState(false);
  const [showAddApiKeyModal, setShowAddApiKeyModal] = useState(false);
  const [addConnectionError, setAddConnectionError] = useState("");
  const [showBulkImportCodex, setShowBulkImportCodex] = useState(false);
  const [showBulkImportGrokCli, setShowBulkImportGrokCli] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showEditNodeModal, setShowEditNodeModal] = useState(false);
  const [showBulkProxyModal, setShowBulkProxyModal] = useState(false);
  const [selectedConnection, setSelectedConnection] = useState(null);
  const [modelAliases, setModelAliases] = useState({});
  const [customModels, setCustomModels] = useState([]);
  const [headerImgError, setHeaderImgError] = useState(false);
  const [modelTestResults, setModelTestResults] = useState({});
  const [modelsTestError, setModelsTestError] = useState("");
  const [testingModelIds, setTestingModelIds] = useState(() => new Set());
  const [showAddCustomModel, setShowAddCustomModel] = useState(false);
  const [selectedConnectionIds, setSelectedConnectionIds] = useState([]);
  const [bulkProxyPoolId, setBulkProxyPoolId] = useState("__none__");
  const [bulkUpdatingProxy, setBulkUpdatingProxy] = useState(false);
  const [providerStrategy, setProviderStrategy] = useState(null);
  const [providerStickyLimit, setProviderStickyLimit] = useState("");
  const [thinkingMode, setThinkingMode] = useState("auto");
  const [, setLocaleTick] = useState(0);

  useEffect(() => onLocaleChange(() => setLocaleTick((v) => v + 1)), []);
  const [autoPing, setAutoPing] = useState({ enabled: false, connections: {}, schedules: {} });
  const [scheduleConnection, setScheduleConnection] = useState(null);
  const [suggestedModels, setSuggestedModels] = useState([]);
  const [liveModels, setLiveModels] = useState([]);
  const [liveModelsError, setLiveModelsError] = useState(null);
  const [kiloFreeModels, setKiloFreeModels] = useState([]);
  const [disabledModelIds, setDisabledModelIds] = useState([]);
  const [confirmState, setConfirmState] = useState(null);
  const [showAgRiskModal, setShowAgRiskModal] = useState(false);
  const [oneByOneRunning, setOneByOneRunning] = useState(false);
  const [oneByOneStopping, setOneByOneStopping] = useState(false);
  const [oneByOneCurrentConnectionId, setOneByOneCurrentConnectionId] = useState(null);
  const [oneByOneResults, setOneByOneResults] = useState({});
  const [oneByOneSummary, setOneByOneSummary] = useState(null);
  const stopOneByOneRef = useRef(false);
  const [importingQoderModels, setImportingQoderModels] = useState(false);
  const [importingClineModels, setImportingClineModels] = useState(false);
  const [connectionQuotas, setConnectionQuotas] = useState({});
  const [connectionQuotaLoading, setConnectionQuotaLoading] = useState({});
  const [connectionLocalUsage, setConnectionLocalUsage] = useState({});
  const [connSearch, setConnSearch] = useState("");
  const [connStatusFilter, setConnStatusFilter] = useState("all");
  const [connPage, setConnPage] = useState(1);
  const [connPageSize, setConnPageSize] = useState(24);
  const connAnchorRef = useRef(null);
  const [modelSearch, setModelSearch] = useState("");
  const [modelPage, setModelPage] = useState(1);
  const [modelPageSize, setModelPageSize] = useState(24);
  const [selectedModelKeys, setSelectedModelKeys] = useState([]);
  const [bulkModelBusy, setBulkModelBusy] = useState(false);
  const [editingModel, setEditingModel] = useState(null);
  const [customTestModel, setCustomTestModel] = useState(null);
  const modelAnchorRef = useRef(null);
  const notify = useNotificationStore();
  const { copied, copy } = useCopyToClipboard();

  const AG_RISK_STORAGE_KEY = "ag_risk_confirmed";

  const openOAuthConnection = () => {
    setShowOAuthModal(true);
  };

  const triggerOAuthConnection = () => {
    if (providerId === "antigravity" && typeof window !== "undefined") {
      const confirmed = window.localStorage.getItem(AG_RISK_STORAGE_KEY) === "true";
      if (!confirmed) {
        setShowAgRiskModal(true);
        return;
      }
    }
    if (providerId === "xiaomi-mimo") {
      setShowXiaomiMimoModal(true);
      return;
    }
    if (isOAuth) {
      openOAuthConnection();
      return;
    }
    setAddConnectionError("");
    setShowAddApiKeyModal(true);
  };

  const triggerApiKeyConnection = () => {
    setAddConnectionError("");
    setShowAddApiKeyModal(true);
  };

  const triggerAddConnection = () => {
    if (isOAuth) {
      triggerOAuthConnection();
      return;
    }
    triggerApiKeyConnection();
  };

  const handleAgRiskConfirm = () => {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(AG_RISK_STORAGE_KEY, "true");
    }
    setShowAgRiskModal(false);
    if (isOAuth) {
      openOAuthConnection();
      return;
    }
    triggerApiKeyConnection();
  };

  const providerInfo = providerNode
    ? {
        id: providerNode.id,
        name: providerNode.name || (providerNode.type === "anthropic-compatible" ? "Anthropic Compatible" : "OpenAI Compatible"),
        color: providerNode.type === "anthropic-compatible" ? "#D97757" : "#10A37F",
        textIcon: providerNode.type === "anthropic-compatible" ? "AC" : "OC",
        apiType: providerNode.apiType,
        baseUrl: providerNode.baseUrl,
        type: providerNode.type,
      }
    : (OAUTH_PROVIDERS[providerId] || APIKEY_PROVIDERS[providerId] || FREE_PROVIDERS[providerId] || FREE_TIER_PROVIDERS[providerId] || WEB_COOKIE_PROVIDERS[providerId]);
  const authModes = providerInfo?.authModes || [];
  const isOAuth = !!OAUTH_PROVIDERS[providerId] || !!FREE_PROVIDERS[providerId] || authModes.includes("oauth");
  const supportsApiKeyAuth = !!APIKEY_PROVIDERS[providerId] || authModes.includes("apikey");
  const isFreeNoAuth = !!FREE_PROVIDERS[providerId]?.noAuth;
  const staticModels = getModelsByProviderId(providerId);
  const models = (providerId === "cursor" || providerId === "zed") && liveModels.length > 0
    ? liveModels
    : staticModels;
  const providerAlias = getProviderAlias(providerId);

  const isOpenAICompatible = isOpenAICompatibleProvider(providerId);
  const isAnthropicCompatible = isAnthropicCompatibleProvider(providerId);
  const isCompatible = isOpenAICompatible || isAnthropicCompatible;
  const hasDualAuthModes = !isCompatible && isOAuth && supportsApiKeyAuth;
  const oauthConnectionLabel =
    providerId === "xai" ? "Grok Build OAuth"
    : providerId === "grok-cli" ? "Grok CLI Device Login"
    : providerId === "kimi" ? "Kimi Coding OAuth"
    : "OAuth";
  const apiKeyConnectionLabel =
    providerId === "xai" ? "xAI API Key"
    : providerId === "kimi" ? "Kimi API Key"
    : (providerId === "qoder" || providerId === "qoder-cn") ? "PAT"
    : "API Key";
  const resolveThinkingSuffix = (modelId) => {
    if (!thinkingMode || thinkingMode === "auto") return null;
    const levels = getThinkingLevels(providerId, modelId);
    return levels && levels.includes(thinkingMode) ? thinkingMode : null;
  };
  const providerStorageAlias = isCompatible ? providerId : providerAlias;
  const providerThinkingLevels = (() => {
    const set = new Set();
    const seen = new Set();
    const addLevels = (modelId) => {
      if (!modelId || seen.has(modelId)) return;
      seen.add(modelId);
      const lv = getThinkingLevels(providerId, modelId);
      if (lv) lv.forEach((l) => { if (l !== "none") set.add(l); });
    };
    for (const m of models) addLevels(m.id);
    for (const m of kiloFreeModels) addLevels(m.id);
    for (const entry of customModels) {
      if (entry.providerAlias !== providerStorageAlias) continue;
      if ((entry.kind || entry.type || "llm") !== "llm") continue;
      addLevels(entry.id);
    }
    return set.size ? ["auto", ...[...set]] : null;
  })();
  const providerDisplayAlias = isCompatible
    ? (providerNode?.prefix || providerId)
    : providerAlias;

  const fetchDisabledModels = useCallback(async () => {
    try {
      const res = await fetch(`/api/models/disabled?providerAlias=${encodeURIComponent(providerStorageAlias)}`, { cache: "no-store" });
      const data = await res.json();
      if (res.ok) setDisabledModelIds(data.ids || []);
    } catch (error) {
      console.log("Error fetching disabled models:", error);
    }
  }, [providerStorageAlias]);

  const handleDisableModel = async (modelId) => {
    try {
      const res = await fetch("/api/models/disabled", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ providerAlias: providerStorageAlias, ids: [modelId] }),
      });
      if (res.ok) await fetchDisabledModels();
    } catch (error) {
      console.log("Error disabling model:", error);
    }
  };

  const handleEnableModel = async (modelId) => {
    try {
      const res = await fetch(`/api/models/disabled?providerAlias=${encodeURIComponent(providerStorageAlias)}&id=${encodeURIComponent(modelId)}`, { method: "DELETE" });
      if (res.ok) await fetchDisabledModels();
    } catch (error) {
      console.log("Error enabling model:", error);
    }
  };

  const handleDisableAll = async (ids) => {
    if (!ids.length) return;
    setConfirmState({
      title: "Disable All Models",
      message: `Disable all ${ids.length} model(s)?`,
      onConfirm: async () => {
        setConfirmState(null);
        try {
          const res = await fetch("/api/models/disabled", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ providerAlias: providerStorageAlias, ids }),
          });
          if (res.ok) await fetchDisabledModels();
        } catch (error) {
          console.log("Error disabling all models:", error);
        }
      }
    });
  };

  const handleEnableAll = async () => {
    try {
      const res = await fetch(`/api/models/disabled?providerAlias=${encodeURIComponent(providerStorageAlias)}`, { method: "DELETE" });
      if (res.ok) await fetchDisabledModels();
    } catch (error) {
      console.log("Error enabling all models:", error);
    }
  };

  const fetchAliases = useCallback(async () => {
    try {
      const res = await fetch("/api/models/alias");
      const data = await res.json();
      if (res.ok) {
        setModelAliases(data.aliases || {});
      }
    } catch (error) {
      console.log("Error fetching aliases:", error);
    }
  }, []);

  const fetchCustomModels = useCallback(async () => {
    try {
      const res = await fetch("/api/models/custom", { cache: "no-store" });
      const data = await res.json();
      if (res.ok) {
        setCustomModels(data.models || []);
      }
    } catch (error) {
      console.log("Error fetching custom models:", error);
    }
  }, []);

  useEffect(() => {
    if (providerId !== "kilocode") return;
    fetch("/api/providers/kilo/free-models")
      .then((res) => res.json())
      .then((data) => { if (data.models?.length) setKiloFreeModels(data.models); })
      .catch(() => {});
  }, [providerId]);

  const fetchConnections = useCallback(async () => {
    try {
      const [connectionsRes, nodesRes, proxyPoolsRes, settingsRes] = await Promise.all([
        fetch("/api/providers", { cache: "no-store" }),
        fetch("/api/provider-nodes", { cache: "no-store" }),
        fetch("/api/proxy-pools?isActive=true", { cache: "no-store" }),
        fetch("/api/settings", { cache: "no-store" }),
      ]);
      const connectionsData = await connectionsRes.json();
      const nodesData = await nodesRes.json();
      const proxyPoolsData = await proxyPoolsRes.json();
      const settingsData = settingsRes.ok ? await settingsRes.json() : {};
      if (connectionsRes.ok) {
        const filtered = (connectionsData.connections || []).filter(c => c.provider === providerId);
        setConnections(filtered);
      }
      if (proxyPoolsRes.ok) {
        setProxyPools(proxyPoolsData.proxyPools || []);
      }
      const override = (settingsData.providerStrategies || {})[providerId] || {};
      setProviderStrategy(override.fallbackStrategy || null);
      setProviderStickyLimit(override.stickyRoundRobinLimit != null ? String(override.stickyRoundRobinLimit) : "1");
      const thinkingCfg = (settingsData.providerThinking || {})[providerId] || {};
      setThinkingMode(thinkingCfg.mode || "auto");
      const autoPingSettingsKey = AUTO_PING_SETTINGS_KEYS[providerId];
      const apCfg = autoPingSettingsKey ? settingsData[autoPingSettingsKey] || {} : {};
      setAutoPing({ enabled: apCfg.enabled === true, connections: apCfg.connections || {}, schedules: apCfg.schedules || {} });
      if (nodesRes.ok) {
        let node = (nodesData.nodes || []).find((entry) => entry.id === providerId) || null;

        if (!node && isCompatible) {
          for (let attempt = 0; attempt < 3; attempt += 1) {
            await new Promise((resolve) => setTimeout(resolve, 150));
            const retryRes = await fetch("/api/provider-nodes", { cache: "no-store" });
            if (!retryRes.ok) continue;
            const retryData = await retryRes.json();
            node = (retryData.nodes || []).find((entry) => entry.id === providerId) || null;
            if (node) break;
          }
        }

        setProviderNode(node);
      }
    } catch (error) {
      console.log("Error fetching connections:", error);
    } finally {
      setLoading(false);
    }
  }, [providerId, isCompatible]);

  const handleUpdateNode = async (formData) => {
    try {
      const res = await fetch(`/api/provider-nodes/${providerId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formData),
      });
      const data = await res.json();
      if (res.ok) {
        setProviderNode(data.node);
        await fetchConnections();
        setShowEditNodeModal(false);
      }
    } catch (error) {
      console.log("Error updating provider node:", error);
    }
  };

  const saveProviderStrategy = async (strategy, stickyLimit) => {
    try {
      const settingsRes = await fetch("/api/settings", { cache: "no-store" });
      const settingsData = settingsRes.ok ? await settingsRes.json() : {};
      const current = settingsData.providerStrategies || {};

      const override = {};
      if (strategy) override.fallbackStrategy = strategy;
      if (strategy === "round-robin" && stickyLimit !== "") {
        override.stickyRoundRobinLimit = Number(stickyLimit) || 3;
      }

      const updated = { ...current };
      if (Object.keys(override).length === 0) {
        delete updated[providerId];
      } else {
        updated[providerId] = override;
      }

      await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ providerStrategies: updated }),
      });
    } catch (error) {
      console.log("Error saving provider strategy:", error);
    }
  };

  const handleRoundRobinToggle = (enabled) => {
    const strategy = enabled ? "round-robin" : null;
    const sticky = enabled ? (providerStickyLimit || "1") : providerStickyLimit;
    if (enabled && !providerStickyLimit) setProviderStickyLimit("1");
    setProviderStrategy(strategy);
    saveProviderStrategy(strategy, sticky);
  };

  const handleStickyLimitChange = (value) => {
    setProviderStickyLimit(value);
    saveProviderStrategy("round-robin", value);
  };

  const saveThinkingConfig = async (mode) => {
    try {
      const settingsRes = await fetch("/api/settings", { cache: "no-store" });
      const settingsData = settingsRes.ok ? await settingsRes.json() : {};
      const current = settingsData.providerThinking || {};
      const updated = { ...current };
      if (!mode || mode === "auto") {
        delete updated[providerId];
      } else {
        updated[providerId] = { mode };
      }
      await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ providerThinking: updated }),
      });
    } catch (error) {
      console.log("Error saving thinking config:", error);
    }
  };

  const handleThinkingModeChange = (mode) => {
    setThinkingMode(mode);
    saveThinkingConfig(mode);
  };

  const saveAutoPing = async (next) => {
    const autoPingSettingsKey = AUTO_PING_SETTINGS_KEYS[providerId];
    if (!autoPingSettingsKey) return;

    setAutoPing(next);
    try {
      await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ [autoPingSettingsKey]: next }),
      });
    } catch (error) {
      console.log("Error saving auto-ping config:", error);
    }
  };

  const handleSaveAutoPing = (connectionId, { reactive, schedule }) => {
    saveAutoPing({
      ...autoPing,
      connections: { ...autoPing.connections, [connectionId]: reactive },
      schedules: { ...autoPing.schedules, [connectionId]: schedule },
    });
  };

  useEffect(() => {
    fetchConnections();
    fetchAliases();
    fetchCustomModels();
    fetchDisabledModels();
  }, [fetchConnections, fetchAliases, fetchCustomModels, fetchDisabledModels]);

  useEffect(() => {
    const isLiveCatalog = providerId === "cursor" || providerId === "zed";
    if (!isLiveCatalog) {
      setLiveModels([]);
      return;
    }

    const connection = connections.find((item) => item.isActive !== false);
    if (!connection?.id) {
      setLiveModels([]);
      if (providerId === "zed") setLiveModelsError(null);
      return;
    }

    let cancelled = false;
    if (providerId === "zed") setLiveModelsError(null);
    fetch(`/api/providers/${connection.id}/models`, { cache: "no-store" })
      .then(async (res) => ({ ok: res.ok, data: await res.json().catch(() => null) }))
      .then(({ ok, data }) => {
        if (cancelled) return;
        if (ok && Array.isArray(data?.models) && data.models.length > 0) {
          setLiveModels(data.models);
          if (providerId === "zed" && data?.warning) setLiveModelsError(data.warning);
          return;
        }
        if (providerId === "zed") {
          setLiveModels([]);
          setLiveModelsError(data?.warning || data?.error || "Zed returned no live models.");
        }
      })
      .catch(() => {
        if (!cancelled && providerId === "zed") {
          setLiveModels([]);
          setLiveModelsError("Failed to reach the Zed model catalog.");
        }
      });

    return () => { cancelled = true; };
  }, [providerId, connections]);

  useEffect(() => {
    const fetcher = (OAUTH_PROVIDERS[providerId] || APIKEY_PROVIDERS[providerId] || FREE_PROVIDERS[providerId] || FREE_TIER_PROVIDERS[providerId])?.modelsFetcher;
    if (!fetcher) return;
    fetchSuggestedModels(fetcher).then(setSuggestedModels);
  }, [providerId]);

  const handleSetAlias = async (modelId, alias, providerAliasOverride = providerAlias) => {
    const fullModel = `${providerAliasOverride}/${modelId}`;
    try {
      const res = await fetch("/api/models/alias", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model: fullModel, alias }),
      });
      if (res.ok) {
        await fetchAliases();
      } else {
        const data = await res.json();
        notify.error(data.error || translate("Failed to set alias"));
      }
    } catch (error) {
      console.log("Error setting alias:", error);
    }
  };

  const handleDeleteAlias = async (alias) => {
    try {
      const res = await fetch(`/api/models/alias?alias=${encodeURIComponent(alias)}`, {
        method: "DELETE",
      });
      if (res.ok) {
        await fetchAliases();
      }
    } catch (error) {
      console.log("Error deleting alias:", error);
    }
  };

  const handleAddCustomModel = async (modelId, type = "llm", providerAliasOverride = providerStorageAlias, caps, transport, mediaKinds, chatEnabled) => {
    try {
      const res = await fetch("/api/models/custom", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          providerAlias: providerAliasOverride,
          id: modelId,
          type,
          ...(caps ? { caps } : {}),
          ...(transport ? { transport } : {}),
          ...(Array.isArray(mediaKinds) && mediaKinds.length > 0 ? { mediaKinds } : {}),
          ...(typeof chatEnabled === "boolean" ? { chatEnabled } : {}),
        }),
      });
      if (res.ok) {
        await fetchCustomModels();
        if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("customModelChanged"));
      } else {
        const data = await res.json();
        notify.error(data.error || translate("Failed to add custom model"));
      }
    } catch (error) {
      console.log("Error adding custom model:", error);
    }
  };

  const handleUpdateCustomModel = async (payload) => {
    try {
      const hasMediaUpdate = Array.isArray(payload.mediaKinds) || typeof payload.chatEnabled === "boolean";
      if (payload.isCustom || payload.name !== payload.id || payload.caps || hasMediaUpdate) {
        const res = await fetch("/api/models/custom", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            providerAlias: providerStorageAlias,
            originalId: payload.originalId,
            id: payload.id,
            type: payload.type || "llm",
            name: payload.name,
            caps: payload.caps,
            transport: payload.transport,
            mediaKinds: payload.mediaKinds,
            chatEnabled: payload.chatEnabled,
          }),
        });
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          notify.error(data.error || translate("Failed to update model"));
          return;
        }
        await fetchCustomModels();
        if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("customModelChanged"));
      }
      if (payload.originalAlias && payload.originalAlias !== payload.alias) {
        await handleDeleteAlias(payload.originalAlias);
      }
      if (payload.alias) {
        await handleSetAlias(payload.id, payload.alias, providerStorageAlias);
      }
      notify.success(translate("Model updated"));
    } catch (error) {
      console.log("Error updating model:", error);
      notify.error(translate("Failed to update model"));
    }
  };

  const handleDeleteCustomModel = async (modelId, type = "llm", providerAliasOverride = providerStorageAlias) => {
    try {
      const params = new URLSearchParams({ providerAlias: providerAliasOverride, id: modelId, type });
      const res = await fetch(`/api/models/custom?${params}`, { method: "DELETE" });
      if (res.ok) {
        await fetchCustomModels();
        if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("customModelChanged"));
      }
    } catch (error) {
      console.log("Error deleting custom model:", error);
    }
  };

  const handleImportQoderModels = async () => {
    if (importingQoderModels) return;
    const activeConnection = connections.find((conn) => conn.isActive !== false);
    if (!activeConnection) {
      notify.warning(translate("Please add an active Qoder connection first"));
      return;
    }

    setImportingQoderModels(true);
    try {
      const res = await fetch(`/api/providers/${activeConnection.id}/models`);
      const data = await res.json();
      if (!res.ok) {
        await dialog.alert({ title: translate("Error"), message: data.error || translate("Failed to fetch models"), variant: "danger" });
        return;
      }
      const models = data.models || [];
      if (models.length === 0) {
        notify.warning(translate("No models returned"));
        return;
      }

      let importedCount = 0;
      for (const model of models) {
        const modelId = model.id || model.name;
        if (!modelId) continue;

        const cleanModelId = modelId.replace(/^(qoder-cn|qoder)\//, "");
        const alreadyExists = customModels.some(
          (entry) => entry.providerAlias === providerStorageAlias && entry.id === cleanModelId && (entry.kind || entry.type || "llm") === "llm"
        ) || Object.values(modelAliases).includes(`${providerStorageAlias}/${cleanModelId}`);
        if (alreadyExists) {
          continue;
        }

        await handleAddCustomModel(cleanModelId, "llm", providerStorageAlias);
        importedCount += 1;
      }

      if (importedCount === 0) {
        notify.info(translate("All models already exist, no new models added"));
      } else {
        notify.success(translate("Successfully added") + ` ${importedCount} ` + translate("models"));
      }
    } catch (error) {
      console.log("Error importing Qoder models:", error);
      notify.error(translate("Error fetching models") + ": " + error.message);
    } finally {
      setImportingQoderModels(false);
    }
  };
  const handleImportClineModels = async () => {
    if (importingClineModels) return;
    const activeConnection = connections.find((conn) => conn.isActive !== false);
    if (!activeConnection) {
      notify.warning(translate("Please add an active Cline connection first"));
      return;
    }
    setImportingClineModels(true);
    try {
      const res = await fetch(`/api/providers/${activeConnection.id}/models`);
      const data = await res.json();
      if (!res.ok) {
        await dialog.alert({ title: translate("Error"), message: data.error || translate("Failed to fetch models"), variant: "danger" });
        return;
      }
      const models = data.models || [];
      if (models.length === 0) {
        notify.warning(translate("No models returned"));
        return;
      }
      let importedCount = 0;
      for (const model of models) {
        const modelId = model.id || model.name;
        if (!modelId) continue;
        const alreadyExists = customModels.some(
          (entry) => entry.providerAlias === providerStorageAlias && entry.id === modelId && (entry.kind || entry.type || "llm") === "llm"
        ) || Object.values(modelAliases).includes(`${providerStorageAlias}/${modelId}`);
        if (alreadyExists) {
          continue;
        }
        await handleAddCustomModel(modelId, "llm", providerStorageAlias);
        importedCount += 1;
      }
      if (importedCount === 0) {
        notify.info(translate("All models already exist, no new models added"));
      } else {
        notify.success(translate("Successfully added") + ` ${importedCount} ` + translate("models"));
      }
    } catch (error) {
      console.log("Error importing Cline models:", error);
      notify.error(translate("Error fetching models") + ": " + error.message);
    } finally {
      setImportingClineModels(false);
    }
  };

  const handleRunOneByOneTest = async () => {
    if (oneByOneRunning || connections.length === 0) return;

    const queuedState = Object.fromEntries(
      connections.map((connection) => [connection.id, { state: "queued", error: null }]),
    );

    stopOneByOneRef.current = false;
    setOneByOneRunning(true);
    setOneByOneStopping(false);
    setOneByOneCurrentConnectionId(null);
    setOneByOneResults(queuedState);
    setOneByOneSummary({ total: connections.length, completed: 0, passed: 0, failed: 0, stopped: false });

    let passed = 0;
    let failed = 0;

    try {
      for (let index = 0; index < connections.length; index += 1) {
        if (stopOneByOneRef.current) {
          setOneByOneSummary({
            total: connections.length,
            completed: index,
            passed,
            failed,
            stopped: true,
          });
          break;
        }

        const connection = connections[index];
        setOneByOneCurrentConnectionId(connection.id);
        setOneByOneResults((prev) => ({
          ...prev,
          [connection.id]: { state: "testing", error: null },
        }));

        const connStart = Date.now();
        try {
          const res = await fetch(`/api/providers/${connection.id}/test`, { method: "POST" });
          const data = await res.json().catch(() => ({ valid: false, error: `HTTP ${res.status}` }));
          const valid = !!data.valid;
          const latencyMs = Date.now() - connStart;

          if (valid) {
            passed += 1;
          } else {
            failed += 1;
          }

          setOneByOneResults((prev) => ({
            ...prev,
            [connection.id]: {
              state: valid ? "success" : "failed",
              status: res.status,
              latencyMs,
              message: data.message || null,
              error: valid ? null : (data.error || null),
              rawResponse: JSON.stringify(data, null, 2),
              testedAt: Date.now(),
            },
          }));
        } catch (error) {
          failed += 1;
          setOneByOneResults((prev) => ({
            ...prev,
            [connection.id]: {
              state: "failed",
              status: 0,
              latencyMs: Date.now() - connStart,
              error: error.message || "Test failed",
              rawResponse: error.message || "Test failed",
              testedAt: Date.now(),
            },
          }));
        }

        setOneByOneSummary({
          total: connections.length,
          completed: index + 1,
          passed,
          failed,
          stopped: false,
        });

        if (index < connections.length - 1) {
          await sleep(ONE_BY_ONE_DELAY_MS);
        }
      }
    } finally {
      setOneByOneCurrentConnectionId(null);
      setOneByOneRunning(false);
      setOneByOneStopping(false);
      stopOneByOneRef.current = false;
    }
  };

  const handleStopOneByOneTest = () => {
    if (!oneByOneRunning) return;
    stopOneByOneRef.current = true;
    setOneByOneStopping(true);
  };

  const handleDelete = async (id) => {
    setConfirmState({
      title: "Delete Connection",
      message: "Delete this connection?",
      onConfirm: async () => {
        setConfirmState(null);
        try {
          const res = await fetch(`/api/providers/${id}`, { method: "DELETE" });
          if (res.ok) {
            setConnections(prev => prev.filter(c => c.id !== id));
          }
        } catch (error) {
          console.log("Error deleting connection:", error);
        }
      }
    });
  };

  const handleBulkDelete = () => {
    const count = selectedConnectionIds.length;
    if (count === 0) return;
    setConfirmState({
      title: `Delete ${count} Connection${count > 1 ? "s" : ""}`,
      message: `Delete ${count} connection${count > 1 ? "s" : ""}? This cannot be undone.`,
      onConfirm: async () => {
        setConfirmState(null);
        let failed = 0;
        const idsToDelete = [...selectedConnectionIds];
        await runPool(idsToDelete, 8, async (id) => {
          try {
            const res = await fetch(`/api/providers/${id}`, { method: "DELETE" });
            if (!res.ok) failed += 1;
          } catch (error) {
            console.log("Error deleting connection:", error);
            failed += 1;
          }
        });
        setConnections(prev => prev.filter(c => !idsToDelete.includes(c.id)));
        setSelectedConnectionIds([]);
        if (failed > 0) {
          notify.warning(`Deleted ${idsToDelete.length - failed} connection(s), ${failed} failed.`);
        } else {
          notify.success(`Deleted ${idsToDelete.length} connection(s)`);
        }
      }
    });
  };

  const handleOAuthSuccess = () => {
    fetchConnections();
    setShowOAuthModal(false);
  };

  const handleIFlowCookieSuccess = () => {
    fetchConnections();
    setShowIFlowCookieModal(false);
  };

  const handleSaveApiKey = async (formData) => {
    setAddConnectionError("");
    try {
      const res = await fetch("/api/providers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider: providerId, ...formData }),
      });

      let data = null;
      try {
        data = await res.json();
      } catch {
        data = null;
      }

      if (res.ok) {
        await fetchConnections();
        setShowAddApiKeyModal(false);
        return;
      }

      setAddConnectionError(data?.error || "Failed to save connection");
    } catch (error) {
      console.log("Error saving connection:", error);
      setAddConnectionError("Failed to save connection");
    }
  };

  const handleUpdateConnection = async (formData) => {
    try {
      const res = await fetch(`/api/providers/${selectedConnection.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formData),
      });
      if (res.ok) {
        await fetchConnections();
        setShowEditModal(false);
      }
    } catch (error) {
      console.log("Error updating connection:", error);
    }
  };

  const handleUpdateConnectionStatus = async (id, isActive) => {
    try {
      const res = await fetch(`/api/providers/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive }),
      });
      if (res.ok) {
        setConnections(prev => prev.map(c => c.id === id ? { ...c, isActive } : c));
      }
    } catch (error) {
      console.log("Error updating connection status:", error);
    }
  };

  const handleSwapPriority = async (index1, index2) => {
    const newConnections = [...connections];
    [newConnections[index1], newConnections[index2]] = [newConnections[index2], newConnections[index1]];
    setConnections(newConnections);

    try {
      await Promise.all([
        fetch(`/api/providers/${newConnections[index1].id}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ priority: index1 }),
        }),
        fetch(`/api/providers/${newConnections[index2].id}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ priority: index2 }),
        }),
      ]);
    } catch (error) {
      console.log("Error swapping priority:", error);
      await fetchConnections();
    }
  };

  const selectedConnections = connections.filter((conn) => selectedConnectionIds.includes(conn.id));
  const allSelected = connections.length > 0 && selectedConnectionIds.length === connections.length;

  const toggleSelectConnection = (connectionId) => {
    setSelectedConnectionIds((prev) => (
      prev.includes(connectionId)
        ? prev.filter((id) => id !== connectionId)
        : [...prev, connectionId]
    ));
  };

  const toggleSelectAllConnections = () => {
    if (allSelected) {
      setSelectedConnectionIds([]);
      return;
    }
    setSelectedConnectionIds(connections.map((conn) => conn.id));
  };

  const clearSelection = () => {
    setSelectedConnectionIds([]);
    setBulkProxyPoolId("__none__");
  };

  useEffect(() => {
    setSelectedConnectionIds((prev) => prev.filter((id) => connections.some((conn) => conn.id === id)));
  }, [connections]);

  const selectedProxySummary = (() => {
    if (selectedConnections.length === 0) return "";
    const poolIds = new Set(selectedConnections.map((conn) => conn.providerSpecificData?.proxyPoolId || "__none__"));
    if (poolIds.size === 1) {
      const onlyId = [...poolIds][0];
      if (onlyId === "__none__") return "All selected currently unbound";
      const pool = proxyPools.find((p) => p.id === onlyId);
      return `All selected currently bound to ${pool?.name || onlyId}`;
    }
    return "Selected connections have mixed proxy bindings";
  })();

  const openBulkProxyModal = () => {
    if (selectedConnections.length === 0) return;
    const uniquePoolIds = [...new Set(selectedConnections.map((conn) => conn.providerSpecificData?.proxyPoolId || "__none__"))];
    setBulkProxyPoolId(uniquePoolIds.length === 1 ? uniquePoolIds[0] : "__none__");
    setShowBulkProxyModal(true);
  };

  const closeBulkProxyModal = () => {
    if (bulkUpdatingProxy) return;
    setShowBulkProxyModal(false);
  };

  const applyProxyAssignments = async (assignments) => {
    setBulkUpdatingProxy(true);
    try {
      let failed = 0;
      await runPool(assignments, 8, async ({ connectionId, proxyPoolId }) => {
        try {
          const res = await fetch(`/api/providers/${connectionId}`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ proxyPoolId }),
          });
          if (!res.ok) failed += 1;
        } catch (e) {
          console.log("Error applying proxy for", connectionId, e);
          failed += 1;
        }
      });
      if (failed > 0) notify.warning(`Updated with ${failed} failed request(s).`);
      else notify.success(translate("Proxy updated"));
      await fetchConnections();
      setShowBulkProxyModal(false);
    } finally {
      setBulkUpdatingProxy(false);
    }
  };

  const handleApplySinglePool = (proxyPoolId) => {
    const base = selectedConnectionIds.length > 0 ? selectedConnections : connections;
    const targets = base.map((c) => ({ connectionId: c.id, proxyPoolId }));
    return applyProxyAssignments(targets);
  };

  const handleApplyOneToOne = () => {
    const activePools = proxyPools.filter((p) => p.isActive === true);
    if (activePools.length === 0) {
      notify.warning(translate("No active proxy pools available."));
      return;
    }
    const base = selectedConnectionIds.length > 0 ? selectedConnections : connections;
    const targets = base.map((c, i) => ({
      connectionId: c.id,
      proxyPoolId: activePools[i % activePools.length].id,
    }));
    return applyProxyAssignments(targets);
  };

  const isSelected = (connectionId) => selectedConnectionIds.includes(connectionId);

  const supportsProviderQuota = (conn) => {
    const p = conn?.provider || providerId;
    if (!p) return false;
    if (conn?.authType === "mcode-lease") return true;
    if (conn?.authType === "apikey" || conn?.authType === "api_key") {
      return Array.isArray(USAGE_APIKEY_PROVIDERS) && USAGE_APIKEY_PROVIDERS.includes(p);
    }
    return Array.isArray(USAGE_SUPPORTED_PROVIDERS) && USAGE_SUPPORTED_PROVIDERS.includes(p);
  };

  const fetchSingleConnectionQuota = useCallback(async (conn, force = false) => {
    if (!conn?.id || !supportsProviderQuota(conn)) return;
    if (!force) {
      const cached = getQuotaCache(conn.id);
      if (cached) {
        setConnectionQuotas((prev) => ({ ...prev, [conn.id]: cached }));
        return;
      }
    }
    setConnectionQuotaLoading((prev) => ({ ...prev, [conn.id]: true }));
    try {
      const res = await fetch(`/api/usage/${encodeURIComponent(conn.id)}`, { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (res.ok && !data.error) {
        const parsedQuotas = parseQuotaData(conn.provider || providerId, data);
        const entry = {
          quotas: parsedQuotas,
          plan: data.plan || data.tier || data.subscription?.plan || null,
          error: null,
        };
        setQuotaCache(conn.id, entry);
        setConnectionQuotas((prev) => ({ ...prev, [conn.id]: entry }));
      } else {
        setConnectionQuotas((prev) => ({
          ...prev,
          [conn.id]: { quotas: [], plan: null, error: data.error || data.message || null },
        }));
      }
    } catch {
      setConnectionQuotas((prev) => ({
        ...prev,
        [conn.id]: { quotas: [], plan: null, error: "Quota check unavailable" },
      }));
    } finally {
      setConnectionQuotaLoading((prev) => ({ ...prev, [conn.id]: false }));
    }
  }, [providerId]);

  const filteredConnections = useMemo(() => {
    const q = connSearch.trim().toLowerCase();
    return connections.filter((conn) => {
      if (connStatusFilter === "active" && conn.isActive === false) return false;
      if (connStatusFilter === "inactive" && conn.isActive !== false) return false;
      if (connStatusFilter === "error" && conn.testStatus !== "error" && conn.testStatus !== "unavailable") return false;
      if (!q) return true;
      return (
        String(conn.name || "").toLowerCase().includes(q) ||
        String(conn.email || "").toLowerCase().includes(q) ||
        String(conn.displayName || "").toLowerCase().includes(q) ||
        String(conn.apiKey || "").toLowerCase().includes(q) ||
        String(conn.id || "").toLowerCase().includes(q)
      );
    });
  }, [connections, connSearch, connStatusFilter]);

  const connTotalPages = Math.max(1, Math.ceil(filteredConnections.length / connPageSize));
  const safeConnPage = Math.min(connPage, connTotalPages);
  const paginatedConnections = useMemo(() => {
    const start = (safeConnPage - 1) * connPageSize;
    return filteredConnections.slice(start, start + connPageSize);
  }, [filteredConnections, safeConnPage, connPageSize]);

  useEffect(() => { setConnPage(1); }, [connSearch, connStatusFilter, connPageSize]);

  const handleToggleSelectConnection = useCallback((connectionId, event) => {
    const shiftKey = event?.nativeEvent?.shiftKey === true;
    setSelectedConnectionIds((prev) => {
      if (shiftKey && connAnchorRef.current) {
        const idxA = filteredConnections.findIndex((c) => c.id === connAnchorRef.current);
        const idxB = filteredConnections.findIndex((c) => c.id === connectionId);
        if (idxA !== -1 && idxB !== -1) {
          const [start, end] = idxA < idxB ? [idxA, idxB] : [idxB, idxA];
          const rangeIds = filteredConnections.slice(start, end + 1).map((c) => c.id);
          return Array.from(new Set([...prev, ...rangeIds]));
        }
      }
      return prev.includes(connectionId)
        ? prev.filter((id) => id !== connectionId)
        : [...prev, connectionId];
    });
    connAnchorRef.current = connectionId;
  }, [filteredConnections]);

  const connPageAllSelected = paginatedConnections.length > 0 && paginatedConnections.every((c) => selectedConnectionIds.includes(c.id));
  const toggleSelectConnectionPage = () => {
    if (connPageAllSelected) {
      const pageSet = new Set(paginatedConnections.map((c) => c.id));
      setSelectedConnectionIds((prev) => prev.filter((id) => !pageSet.has(id)));
    } else {
      setSelectedConnectionIds((prev) => Array.from(new Set([...prev, ...paginatedConnections.map((c) => c.id)])));
    }
  };

  useEffect(() => {
    if (!paginatedConnections.length) return;
    let cancelled = false;
    const eligible = paginatedConnections.filter((c) => c.isActive !== false && supportsProviderQuota(c));
    if (!eligible.length) return;
    const run = async () => {
      const queue = [...eligible];
      const workers = Array.from({ length: Math.min(3, queue.length) }, async () => {
        while (queue.length && !cancelled) {
          const next = queue.shift();
          if (next) await fetchSingleConnectionQuota(next, false);
        }
      });
      await Promise.all(workers);
    };
    run();
    return () => {
      cancelled = true;
    };
  }, [paginatedConnections, fetchSingleConnectionQuota]);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/usage/stats?period=all", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (cancelled || !data?.byAccount) return;
        const map = {};
        for (const item of Object.values(data.byAccount)) {
          if (!item?.connectionId) continue;
          const prev = map[item.connectionId] || { requests: 0, totalTokens: 0, cost: 0 };
          prev.requests += Number(item.requests || 0);
          prev.totalTokens += Number(item.promptTokens || 0) + Number(item.completionTokens || 0);
          prev.cost += Number(item.cost || 0);
          map[item.connectionId] = prev;
        }
        setConnectionLocalUsage(map);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [providerId]);

  const connectionIndexMap = useMemo(
    () => new Map(connections.map((c, idx) => [c.id, idx])),
    [connections]
  );

  const connectionsList = (
    <>
      <div className="max-h-[52vh] sm:max-h-[56vh] lg:max-h-[520px] xl:max-h-[580px] overflow-y-auto custom-scrollbar pr-1.5 -mr-1">
        <div className="grid min-w-0 grid-cols-1 md:grid-cols-2 2xl:grid-cols-3 gap-3.5 items-stretch">
        {paginatedConnections.map((conn) => {
          const origIndex = connectionIndexMap.get(conn.id) ?? 0;
          return (
            <ConnectionRow
              key={conn.id}
              connection={conn}
              providerId={providerId}
              providerInfo={providerInfo}
              selected={isSelected(conn.id)}
              onToggleSelect={(e) => handleToggleSelectConnection(conn.id, e)}
              proxyPools={proxyPools}
              isOAuth={isOAuth}
              isFirst={origIndex === 0}
              isLast={origIndex === connections.length - 1}
              onMoveUp={() => handleSwapPriority(origIndex, origIndex - 1)}
              onMoveDown={() => handleSwapPriority(origIndex, origIndex + 1)}
              onToggleActive={(isActive) => handleUpdateConnectionStatus(conn.id, isActive)}
              supportsQuota={supportsProviderQuota(conn)}
              quotaInfo={connectionQuotas[conn.id] || null}
              quotaLoading={Boolean(connectionQuotaLoading[conn.id])}
              onRefreshQuota={() => fetchSingleConnectionQuota(conn, true)}
              localUsage={connectionLocalUsage[conn.id] || null}
              autoPing={AUTO_PING_SETTINGS_KEYS[providerId] && conn.authType === "oauth" ? {
                isActive: autoPing.connections[conn.id] === true || autoPing.schedules?.[conn.id]?.enabled === true,
                reactiveOn: autoPing.connections[conn.id] === true,
                provider: providerId,
                scheduleOn: autoPing.schedules?.[conn.id]?.enabled === true,
                scheduleSummary: getScheduleSlotLabels(autoPing.schedules?.[conn.id]).join(" / "),
                onConfigure: () => setScheduleConnection(conn),
              } : null}
              onUpdateProxy={async (proxyPoolId) => {
                try {
                  const res = await fetch(`/api/providers/${conn.id}`, {
                    method: "PUT",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ proxyPoolId: proxyPoolId || null }),
                  });
                  if (res.ok) {
                    setConnections(prev => prev.map(c =>
                      c.id === conn.id
                        ? { ...c, providerSpecificData: { ...c.providerSpecificData, proxyPoolId: proxyPoolId || null } }
                        : c
                    ));
                  }
                } catch (error) {
                  console.log("Error updating proxy:", error);
                }
              }}
              onEdit={() => {
                setSelectedConnection(conn);
                setShowEditModal(true);
              }}
              onDelete={() => handleDelete(conn.id)}
              oneByOneStatus={oneByOneResults[conn.id] || null}
            />
          );
        })}
        </div>
      </div>
      <Pagination
        currentPage={safeConnPage}
        pageSize={connPageSize}
        totalItems={filteredConnections.length}
        onPageChange={setConnPage}
        onPageSizeChange={setConnPageSize}
        pageSizeOptions={[12, 24, 50, 100]}
        className="mt-4 border-t border-border/40"
      />
    </>
  );

  const activePools = proxyPools.filter((p) => p.isActive === true);

  const bulkActionModal = (
    <Modal
      isOpen={showBulkProxyModal}
      onClose={closeBulkProxyModal}
      title={`Apply Proxy (${connections.length} connections)`}
    >
      <div className="flex flex-col gap-3">
        <div className="flex flex-col">
          <button
            onClick={handleApplyOneToOne}
            disabled={bulkUpdatingProxy || activePools.length === 0}
            className="flex items-center gap-2 rounded-lg px-3 py-2 text-left transition-colors hover:bg-black/[0.04] dark:hover:bg-white/[0.04] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <span className="material-symbols-outlined text-text-muted text-[18px]">sync_alt</span>
            <span className="text-sm text-text-main">One-to-one (rotate)</span>
          </button>
          <button
            onClick={() => handleApplySinglePool(null)}
            disabled={bulkUpdatingProxy}
            className="flex items-center gap-2 rounded-lg px-3 py-2 text-left transition-colors hover:bg-black/[0.04] dark:hover:bg-white/[0.04] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <span className="material-symbols-outlined text-text-muted text-[18px]">link_off</span>
            <span className="text-sm text-text-main">None (unbind all)</span>
          </button>
          {proxyPools.map((pool) => (
            <button
              key={pool.id}
              onClick={() => handleApplySinglePool(pool.id)}
              disabled={bulkUpdatingProxy || pool.isActive !== true}
              className="flex items-center gap-2 rounded-lg px-3 py-2 text-left transition-colors hover:bg-black/[0.04] dark:hover:bg-white/[0.04] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <span className="material-symbols-outlined text-text-muted text-[18px]">lan</span>
              <span className="truncate text-sm text-text-main">{pool.name}</span>
              {pool.isActive !== true && (
                <span className="text-[10px] text-text-muted">(inactive)</span>
              )}
            </button>
          ))}
        </div>

        {bulkUpdatingProxy && <p className="text-xs text-text-muted">Applying...</p>}

        <Button onClick={closeBulkProxyModal} variant="ghost" fullWidth disabled={bulkUpdatingProxy}>
          Cancel
        </Button>
      </div>
    </Modal>
  );

  const handleTestModel = async (modelId, kindOverride = null) => {
    if (testingModelIds.has(modelId)) return;
    setTestingModelIds((prev) => new Set(prev).add(modelId));
    const start = Date.now();
    const customOverride = customModels.find(
      (entry) => entry.providerAlias === providerStorageAlias && entry.id === modelId
    );
    const autoKind = kindOverride || (
      customOverride?.chatEnabled === false && Array.isArray(customOverride?.mediaKinds) && customOverride.mediaKinds.length > 0
        ? customOverride.mediaKinds[0]
        : "llm"
    );
    const suffix = autoKind === "llm" ? resolveThinkingSuffix(modelId) : null;
    const targetModel = suffix ? `${providerStorageAlias}/${modelId}(${suffix})` : `${providerStorageAlias}/${modelId}`;
    try {
      const res = await fetch("/api/models/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model: targetModel, kind: autoKind }),
      });
      const data = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }));
      const entry = {
        ...data,
        ok: data?.ok === true,
        status: data?.status || res.status,
        latencyMs: data?.latencyMs ?? (Date.now() - start),
        testedAt: Date.now(),
      };
      setModelTestResults((prev) => ({ ...prev, [modelId]: entry }));
      setModelsTestError(entry.ok ? "" : (entry.error || "Model not reachable"));
    } catch (err) {
      const message = err?.message || "Network error";
      setModelTestResults((prev) => ({
        ...prev,
        [modelId]: {
          ok: false,
          status: 0,
          latencyMs: Date.now() - start,
          error: message,
          rawResponse: message,
          testedAt: Date.now(),
        },
      }));
      setModelsTestError(message);
    } finally {
      setTestingModelIds((prev) => { const n = new Set(prev); n.delete(modelId); return n; });
    }
  };

  const renderModelsSection = () => {
    if (isCompatible) {
      return (
        <CompatibleModelsSection
          providerStorageAlias={providerStorageAlias}
          providerDisplayAlias={providerDisplayAlias}
          modelAliases={modelAliases}
          customModels={customModels}
          copied={copied}
          onCopy={copy}
          onSetAlias={handleSetAlias}
          onDeleteAlias={handleDeleteAlias}
          onAddCustomModel={(modelId) => handleAddCustomModel(modelId, "llm", providerStorageAlias)}
          onUpdateCustomModel={handleUpdateCustomModel}
          onDeleteCustomModel={(modelId) => handleDeleteCustomModel(modelId, "llm", providerStorageAlias)}
          connections={connections}
          isAnthropic={isAnthropicCompatible}
        />
      );
    }
    const allModels = [
      ...models,
      ...kiloFreeModels.filter((fm) => !models.some((m) => m.id === fm.id)),
    ].filter((m) => { const k = getModelKind(m); return !k || k === "llm"; });
    const disabledSet = new Set(disabledModelIds);
    const displayModels = allModels.filter((m) => !disabledSet.has(m.id));
    const disabledDisplayModels = allModels.filter((m) => disabledSet.has(m.id));
    const customModelRows = getProviderCustomModelRows({
      customModels,
      modelAliases,
      providerAlias: providerStorageAlias,
      builtInModels: models,
      type: "llm",
    });

    const customOverrideById = new Map(
      customModels
        .filter((entry) => entry?.id && entry.providerAlias === providerStorageAlias)
        .map((entry) => [entry.id, entry])
    );

    const unifiedRows = [
      ...customModelRows.map((model) => ({
        rowKey: `custom:${model.id}`,
        id: model.id,
        name: model.name,
        alias: model.alias || "",
        source: model.source,
        isCustom: true,
        isFree: false,
        fullModel: `${providerDisplayAlias}/${model.id}`,
        caps: model.caps || getCaps(`${providerId}/${model.id}`),
        mediaKinds: model.mediaKinds || [],
        chatEnabled: model.chatEnabled !== false,
        transport: model.transport || "",
      })),
      ...displayModels.map((model) => {
        const fullStorage = `${providerStorageAlias}/${model.id}`;
        const oldFormatModel = `${providerId}/${model.id}`;
        const existingAlias = Object.entries(modelAliases).find(
          ([, m]) => m === fullStorage || m === oldFormatModel
        )?.[0] || "";
        const override = customOverrideById.get(model.id);
        return {
          rowKey: `builtin:${model.id}`,
          id: model.id,
          name: override?.name || model.name,
          alias: existingAlias,
          source: "builtin",
          isCustom: false,
          isFree: model.isFree,
          fullModel: `${providerDisplayAlias}/${model.id}`,
          caps: override?.caps || getCaps(`${providerId}/${model.id}`),
          mediaKinds: Array.isArray(override?.mediaKinds) ? override.mediaKinds : [],
          chatEnabled: override?.chatEnabled !== false,
          transport: override?.transport || "",
        };
      }),
    ];

    const mq = modelSearch.trim().toLowerCase();
    const filteredModelRows = mq
      ? unifiedRows.filter((r) =>
          String(r.id || "").toLowerCase().includes(mq) ||
          String(r.name || "").toLowerCase().includes(mq) ||
          String(r.alias || "").toLowerCase().includes(mq)
        )
      : unifiedRows;

    const modelTotalPages = Math.max(1, Math.ceil(filteredModelRows.length / modelPageSize));
    const safeModelPage = Math.min(modelPage, modelTotalPages);
    const paginatedModelRows = filteredModelRows.slice(
      (safeModelPage - 1) * modelPageSize,
      safeModelPage * modelPageSize
    );

    const selectedModelSet = new Set(selectedModelKeys);
    const selectedModelItems = unifiedRows.filter((r) => selectedModelSet.has(r.rowKey));
    const modelPageAllSelected = paginatedModelRows.length > 0 && paginatedModelRows.every((r) => selectedModelSet.has(r.rowKey));
    const modelFilteredAllSelected = filteredModelRows.length > 0 && filteredModelRows.every((r) => selectedModelSet.has(r.rowKey));

    const toggleModelSelect = (rowKey, event) => {
      const shiftKey = event?.nativeEvent?.shiftKey === true;
      setSelectedModelKeys((prev) => {
        if (shiftKey && modelAnchorRef.current) {
          const idxA = filteredModelRows.findIndex((r) => r.rowKey === modelAnchorRef.current);
          const idxB = filteredModelRows.findIndex((r) => r.rowKey === rowKey);
          if (idxA !== -1 && idxB !== -1) {
            const [start, end] = idxA < idxB ? [idxA, idxB] : [idxB, idxA];
            const rangeKeys = filteredModelRows.slice(start, end + 1).map((r) => r.rowKey);
            return Array.from(new Set([...prev, ...rangeKeys]));
          }
        }
        return prev.includes(rowKey) ? prev.filter((k) => k !== rowKey) : [...prev, rowKey];
      });
      modelAnchorRef.current = rowKey;
    };

    const toggleModelPage = () => {
      if (modelPageAllSelected) {
        const pageSet = new Set(paginatedModelRows.map((r) => r.rowKey));
        setSelectedModelKeys((prev) => prev.filter((k) => !pageSet.has(k)));
      } else {
        setSelectedModelKeys((prev) => Array.from(new Set([...prev, ...paginatedModelRows.map((r) => r.rowKey)])));
      }
    };

    const toggleModelAllFiltered = () => {
      setSelectedModelKeys(modelFilteredAllSelected ? [] : filteredModelRows.map((r) => r.rowKey));
    };

    const handleBulkTestModels = async () => {
      if (selectedModelItems.length === 0 || bulkModelBusy) return;
      setBulkModelBusy(true);
      try {
        await runPool(selectedModelItems, 4, async (item) => {
          await handleTestModel(item.id);
        });
      } finally {
        setBulkModelBusy(false);
      }
    };

    const handleBulkCopyModels = () => {
      const text = selectedModelItems.map((r) => {
        const suffix = resolveThinkingSuffix(r.id);
        return suffix ? `${r.fullModel}(${suffix})` : r.fullModel;
      }).join("\n");
      copy(text, "bulk-models");
      notify.success(`${translate("Copied")} ${selectedModelItems.length} ${translate("models")}`);
    };

    const handleBulkRemoveOrDisableModels = async () => {
      if (selectedModelItems.length === 0 || bulkModelBusy) return;
      const customItems = selectedModelItems.filter((r) => r.isCustom);
      const builtInItems = selectedModelItems.filter((r) => !r.isCustom);
      const ok = await dialog.confirm({
        title: translate("Update Selected Models"),
        message: `${customItems.length ? `${translate("Delete")} ${customItems.length} custom` : ""}${customItems.length && builtInItems.length ? " & " : ""}${builtInItems.length ? `${translate("Disable")} ${builtInItems.length} built-in` : ""} ${translate("model(s)")}?`,
        confirmText: translate("Confirm"),
        variant: "danger",
      });
      if (!ok) return;
      setBulkModelBusy(true);
      try {
        if (customItems.length > 0) {
          await runPool(customItems, 6, async (item) => {
            if (item.source === "custom") {
              await handleDeleteCustomModel(item.id, "llm", providerStorageAlias);
            } else if (item.alias) {
              await handleDeleteAlias(item.alias);
            }
          });
        }
        if (builtInItems.length > 0) {
          await fetch("/api/models/disabled", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ providerAlias: providerStorageAlias, ids: builtInItems.map((i) => i.id) }),
          });
          await fetchDisabledModels();
        }
        setSelectedModelKeys([]);
        notify.success(`${translate("Updated")} ${selectedModelItems.length} ${translate("model(s)")}`);
      } finally {
        setBulkModelBusy(false);
      }
    };

    return (
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-3 border-b border-border/45 pb-3">
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <span className="material-symbols-outlined pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[16px] text-text-muted">search</span>
            <input
              type="text"
              value={modelSearch}
              onChange={(e) => { setModelSearch(e.target.value); setModelPage(1); }}
              placeholder={translate("Search models...")}
              className="w-full h-8 pl-8 pr-7 text-xs glass-input rounded-lg focus:outline-none"
            />
            {modelSearch && (
              <button
                type="button"
                onClick={() => { setModelSearch(""); setModelPage(1); }}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-main cursor-pointer"
              >
                <span className="material-symbols-outlined text-[14px]">close</span>
              </button>
            )}
          </div>

          {paginatedModelRows.length > 0 && (
            <label className="flex cursor-pointer items-center gap-1.5 text-xs text-text-muted hover:text-primary select-none">
              <Checkbox checked={modelPageAllSelected} onChange={toggleModelPage} disabled={bulkModelBusy} />
              <span>{translate("Select page")} ({paginatedModelRows.length})</span>
            </label>
          )}

          {filteredModelRows.length > paginatedModelRows.length && (
            <label className="flex cursor-pointer items-center gap-1.5 text-xs text-text-muted hover:text-primary select-none">
              <Checkbox checked={modelFilteredAllSelected} onChange={toggleModelAllFiltered} disabled={bulkModelBusy} />
              <span>{translate("Select all")} ({filteredModelRows.length})</span>
            </label>
          )}

          <div className="ml-auto flex flex-wrap items-center gap-1.5">
            <Button size="xs" variant="secondary" icon="add" onClick={() => setShowAddCustomModel(true)}>
              {translate("Add Model")}
            </Button>
            {(providerId === "qoder" || providerId === "qoder-cn") && connections.some((conn) => conn.isActive !== false) && (
              <Button size="xs" variant="secondary" icon="download" onClick={handleImportQoderModels} disabled={importingQoderModels}>
                {importingQoderModels ? translate("Fetching...") : translate("Fetch Qoder Models")}
              </Button>
            )}
            {(providerId === "cline" || providerId === "clinepass") && connections.some((conn) => conn.isActive !== false) && (
              <Button size="xs" variant="secondary" icon="download" onClick={handleImportClineModels} disabled={importingClineModels}>
                {importingClineModels ? translate("Fetching...") : translate("Import from /models")}
              </Button>
            )}
          </div>
        </div>

        {selectedModelItems.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-primary/30 bg-primary/5 px-3 py-2">
            <span className="text-xs font-semibold text-primary">
              {selectedModelItems.length} {translate("selected")}
            </span>
            <div className="ml-auto flex flex-wrap items-center gap-1.5">
              {(connections.length > 0 || isFreeNoAuth) && (
                <Button size="xs" variant="secondary" icon="science" onClick={handleBulkTestModels} disabled={bulkModelBusy}>
                  {translate("Test Selected")}
                </Button>
              )}
              <Button size="xs" variant="secondary" icon="content_copy" onClick={handleBulkCopyModels} disabled={bulkModelBusy}>
                {translate("Copy IDs")}
              </Button>
              <Button size="xs" variant="danger" icon="delete" onClick={handleBulkRemoveOrDisableModels} disabled={bulkModelBusy}>
                {translate("Remove / Disable")}
              </Button>
              <Button size="xs" variant="ghost" onClick={() => setSelectedModelKeys([])} disabled={bulkModelBusy}>
                {translate("Clear")}
              </Button>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 items-start gap-2.5">
          {paginatedModelRows.map((item) => (
            <ModelRow
              key={item.rowKey}
              model={{ id: item.id, name: item.name }}
              fullModel={item.fullModel}
              alias={item.alias}
              copied={copied}
              onCopy={copy}
              selected={selectedModelSet.has(item.rowKey)}
              onToggleSelect={(e) => toggleModelSelect(item.rowKey, e)}
              onEdit={() => setEditingModel({
                id: item.id,
                name: item.name,
                alias: item.alias,
                isCustom: item.isCustom,
                caps: item.caps,
                mediaKinds: item.mediaKinds,
                chatEnabled: item.chatEnabled,
                transport: item.transport,
                type: "llm",
              })}
              onDeleteAlias={() => {
                if (item.source === "custom") {
                  handleDeleteCustomModel(item.id, "llm", providerStorageAlias);
                } else if (item.alias) {
                  handleDeleteAlias(item.alias);
                }
              }}
              testStatus={modelTestResults[item.id] ? (modelTestResults[item.id].ok ? "ok" : "error") : undefined}
              testResult={modelTestResults[item.id]}
              onTest={connections.length > 0 || isFreeNoAuth ? () => handleTestModel(item.id) : undefined}
              onCustomTest={connections.length > 0 || isFreeNoAuth ? () => setCustomTestModel({
                id: item.id,
                fullModel: item.fullModel,
                thinkingSuffix: resolveThinkingSuffix(item.id),
              }) : undefined}
              isTesting={testingModelIds.has(item.id)}
              isCustom={item.isCustom}
              onDisable={!item.isCustom ? () => handleDisableModel(item.id) : undefined}
              caps={item.caps}
              mediaKinds={item.mediaKinds}
              chatEnabled={item.chatEnabled}
              thinkingSuffix={resolveThinkingSuffix(item.id)}
            />
          ))}
        </div>

        <Pagination
          currentPage={safeModelPage}
          pageSize={modelPageSize}
          totalItems={filteredModelRows.length}
          onPageChange={setModelPage}
          onPageSizeChange={(sz) => { setModelPageSize(sz); setModelPage(1); }}
          pageSizeOptions={[12, 24, 50, 100]}
          className="border-t border-border/40"
        />

        {suggestedModels.length > 0 && (() => {
          const addedFullModels = new Set([
            ...Object.values(modelAliases),
            ...customModelRows.map((model) => model.fullModel),
          ]);
          const hardcodedIds = new Set(models.map((m) => m.id));
          const notAdded = suggestedModels.filter(
            (m) => !addedFullModels.has(`${providerStorageAlias}/${m.id}`) && !hardcodedIds.has(m.id)
          );
          if (notAdded.length === 0) return null;
          return (
            <div className="w-full pt-3 border-t border-border/50">
              <p className="text-xs font-medium text-text-muted mb-2">Suggested free models (≥200k context):</p>
              <div className="flex flex-wrap gap-2">
                {notAdded.map((m) => (
                  <button
                    key={m.id}
                    onClick={async () => {
                      await handleAddCustomModel(m.id, "llm", providerStorageAlias);
                    }}
                    className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-border/70 bg-bg/60 text-xs text-text-muted hover:text-primary hover:border-primary/40 hover:bg-primary/5 transition-colors cursor-pointer"
                    title={`${m.name} · ${(m.contextLength / 1000).toFixed(0)}k ctx`}
                  >
                    <span className="material-symbols-outlined text-[13px]">add</span>
                    {m.id.split("/").pop()}
                  </button>
                ))}
              </div>
            </div>
          );
        })()}

        {disabledDisplayModels.length > 0 && (
          <div className="w-full pt-3 border-t border-border/50">
            <p className="text-xs font-medium text-text-muted mb-2">Disabled models ({disabledDisplayModels.length}):</p>
            <div className="flex flex-wrap gap-2">
              {disabledDisplayModels.map((m) => (
                <button
                  key={m.id}
                  onClick={() => handleEnableModel(m.id)}
                  className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-dashed border-border/70 bg-bg/40 text-xs text-text-muted hover:text-primary hover:border-primary/40 hover:bg-primary/5 transition-colors cursor-pointer"
                  title="Restore model"
                >
                  <span className="material-symbols-outlined text-[13px]">add</span>
                  {m.id}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  };

  if (loading) {
    return <ProviderDetailSkeleton />;
  }

  if (!providerInfo) {
    return (
      <div className="text-center py-20">
        <p className="text-text-muted">Provider not found</p>
        <Link href="/dashboard/providers" className="text-primary mt-4 inline-block">
          Back to Providers
        </Link>
      </div>
    );
  }

  const getHeaderIconPath = () => {
    if (isCompatible) {
      return getCustomProviderFaviconSrc(providerInfo.baseUrl);
    }
    return getProviderIconSrc(providerInfo.id);
  };

  return (
    <div className="flex min-w-0 flex-col gap-5">
      <Card padding="sm">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-center gap-3.5">
            <Link
              href="/dashboard/providers"
              className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg text-text-muted hover:text-primary hover:bg-black/[0.05] dark:hover:bg-white/[0.07] transition-colors"
              title="Back to Providers"
            >
              <span className="material-symbols-outlined text-[20px]">arrow_back</span>
            </Link>
            <div className="flex shrink-0 items-center justify-center">
              <ProviderIcon
                src={getHeaderIconPath()}
                fallbackSrc={isCompatible ? CUSTOM_PROVIDER_FALLBACK_ICON : null}
                alt={providerInfo.name}
                size={34}
                className="max-h-9 max-w-9 rounded-lg object-contain"
                fallbackText={providerInfo.textIcon || providerInfo.id.slice(0, 2).toUpperCase()}
                fallbackColor={providerInfo.color}
              />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2.5 flex-wrap">
                <h1 className="truncate text-lg sm:text-xl font-bold tracking-tight text-text-main">{providerInfo.name}</h1>
                <span className="px-2 py-0.5 rounded-full bg-surface-2 border border-border/60 text-[11px] font-medium text-text-muted">
                  {connections.length} connection{connections.length === 1 ? "" : "s"}
                </span>
              </div>
              <p className="text-xs text-text-muted mt-0.5 font-mono truncate">
                Prefix: {providerDisplayAlias}/
              </p>
            </div>
          </div>

          {(providerInfo.notice?.apiKeyUrl || providerInfo.notice?.signupUrl || providerInfo.website) && (
            <a
              href={providerInfo.notice?.apiKeyUrl || providerInfo.notice?.signupUrl || providerInfo.website}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl border border-border/70 bg-bg/60 px-3 text-xs font-medium text-primary hover:border-primary/40 hover:bg-primary/5 transition-colors shrink-0"
            >
              <span className="material-symbols-outlined text-[15px]">open_in_new</span>
              {providerInfo.notice?.apiKeyUrl ? "Get API Key" : "Sign up / Learn more"}
            </a>
          )}
        </div>
      </Card>

      {providerInfo.deprecated && (
        <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-yellow-500/10 border border-yellow-500/30">
          <span className="material-symbols-outlined text-[16px] text-yellow-500 mt-0.5 shrink-0">warning</span>
          <p className="text-xs text-red-600 dark:text-yellow-400 leading-relaxed">{providerInfo.deprecationNotice}</p>
        </div>
      )}

      {providerInfo.notice?.text && !providerInfo.deprecated && (
        <div className="flex flex-col gap-2 rounded-lg border border-blue-500/30 bg-blue-500/10 px-3 py-2 sm:flex-row sm:items-center">
          <span className="material-symbols-outlined text-[16px] text-blue-500 shrink-0">info</span>
          <p className="min-w-0 flex-1 text-xs leading-relaxed text-blue-600 dark:text-blue-400">{providerInfo.notice.text}</p>
          {providerInfo.notice.apiKeyUrl && (
            <a
              href={providerInfo.notice.apiKeyUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex justify-center rounded bg-blue-500 px-2 py-1 text-xs font-medium text-white transition-colors hover:bg-blue-600 sm:py-0.5"
            >
              Get API Key →
            </a>
          )}
        </div>
      )}

      {isCompatible && providerNode && (
        <Card>
          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <h2 className="text-lg font-semibold">{isAnthropicCompatible ? "Anthropic Compatible Details" : "OpenAI Compatible Details"}</h2>
              <p className="break-all text-sm text-text-muted">
                {isAnthropicCompatible ? "Messages API" : (providerNode.apiType === "responses" ? "Responses API" : "Chat Completions")} · {(providerNode.baseUrl || "").replace(/\/$/, "")}/
                {isAnthropicCompatible ? "messages" : (providerNode.apiType === "responses" ? "responses" : "chat/completions")}
              </p>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:flex sm:items-center">
              <Button
                size="sm"
                icon="add"
                onClick={() => {
                  setAddConnectionError("");
                  setShowAddApiKeyModal(true);
                }}
                className="w-full sm:w-auto"
              >
                Add API Key
              </Button>
              <Button
                size="sm"
                variant="secondary"
                icon="edit"
                onClick={() => setShowEditNodeModal(true)}
                className="w-full sm:w-auto"
              >
                Edit
              </Button>
              <Button
                size="sm"
                variant="secondary"
                icon="delete"
                onClick={async () => {
                  setConfirmState({
                    title: "Delete Compatible Node",
                    message: `Delete this ${isAnthropicCompatible ? "Anthropic" : "OpenAI"} Compatible node?`,
                    onConfirm: async () => {
                      setConfirmState(null);
                      try {
                        const res = await fetch(`/api/provider-nodes/${providerId}`, { method: "DELETE" });
                        if (res.ok) {
                          router.push("/dashboard/providers");
                        }
                      } catch (error) {
                        console.log("Error deleting provider node:", error);
                      }
                    }
                  });
                }}
                className="w-full sm:w-auto"
              >
                Delete
              </Button>
            </div>
          </div>
        </Card>
      )}

      {isFreeNoAuth ? (
        <NoAuthProxyCard providerId={providerId} />
      ) : (
        <Card>
          <div className="mb-4 pb-3 border-b border-border/60 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="material-symbols-outlined text-[20px] text-primary shrink-0">hub</span>
              <div className="flex items-center gap-2 min-w-0">
                <h2 className="text-sm font-semibold text-text-main uppercase tracking-wide">Connections</h2>
                {connections.length > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-surface-2 border border-border/60 text-[11px] font-medium text-text-muted">
                    {connections.length}
                  </span>
                )}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
              {connections.length > 0 && proxyPools.length > 0 && (
                <Button
                  size="sm"
                  variant="secondary"
                  icon="lan"
                  onClick={() => setShowBulkProxyModal(true)}
                >
                  Apply Proxy
                </Button>
              )}
              {connections.length > 0 && (
                <>
                  {selectedConnectionIds.length > 0 && (
                    <Button
                      size="sm"
                      variant="danger"
                      icon="delete"
                      onClick={handleBulkDelete}
                    >
                      Delete Selected ({selectedConnectionIds.length})
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="secondary"
                    icon="sync"
                    onClick={handleRunOneByOneTest}
                    disabled={oneByOneRunning}
                  >
                    {oneByOneRunning ? "Testing..." : "Test All"}
                  </Button>
                  {oneByOneRunning && (
                    <Button
                      size="sm"
                      variant="ghost"
                      icon="stop"
                      onClick={handleStopOneByOneTest}
                      disabled={oneByOneStopping}
                    >
                      {oneByOneStopping ? "Stopping..." : "Stop"}
                    </Button>
                  )}
                </>
              )}
              <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border/60 bg-surface-2/50 px-2.5 py-1">
                <span className="text-xs text-text-muted font-medium">Round Robin</span>
                <Toggle
                  size="sm"
                  checked={providerStrategy === "round-robin"}
                  onChange={handleRoundRobinToggle}
                />
                {providerStrategy === "round-robin" && (
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs text-text-muted">Sticky:</span>
                    <input
                      type="number"
                      min={1}
                      value={providerStickyLimit}
                      onChange={(e) => handleStickyLimitChange(e.target.value)}
                      placeholder="1"
                      className="w-14 px-2 py-0.5 text-xs border border-border rounded-md bg-surface focus:outline-none focus:border-primary"
                    />
                  </div>
                )}
              </div>
            </div>
          </div>

          {connections.length === 0 ? (
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-3 min-w-0">
                <span className="material-symbols-outlined text-[22px] text-primary shrink-0">{isOAuth ? "lock" : "key"}</span>
                <div className="min-w-0">
                  <p className="text-sm text-text-muted">No connections yet</p>
                  {hasDualAuthModes && (
                    <p className="text-xs text-text-muted">
                      Choose {oauthConnectionLabel} or {apiKeyConnectionLabel}.
                    </p>
                  )}
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                {hasDualAuthModes ? (
                  <>
                    <Button size="sm" icon="lock" variant="secondary" onClick={triggerOAuthConnection}>
                      {oauthConnectionLabel}
                    </Button>
                    <Button size="sm" icon="key" onClick={triggerApiKeyConnection}>
                      {apiKeyConnectionLabel}
                    </Button>
                  </>
                ) : (
                  <>
                    {!isCompatible && WEB_LOGIN_PROVIDERS.has(providerId) && (
                      <WebLoginButton providerId={providerId} onConnected={fetchConnections} />
                    )}
                    {!isCompatible && MCODE_LEASE_PROVIDERS.has(providerId) && (
                      <MinimaxLeaseButton providerId={providerId} onConnected={fetchConnections} />
                    )}
                    {!isCompatible && providerId === "iflow" && (
                      <Button size="sm" icon="cookie" variant="secondary" onClick={() => setShowIFlowCookieModal(true)}>
                        Cookie
                      </Button>
                    )}
                    {providerId === "codex" && (
                      <Button size="sm" icon="playlist_add" variant="secondary" onClick={() => setShowBulkImportCodex(true)}>
                        {translate("Bulk Add")}
                      </Button>
                    )}
                    {providerId === "grok-cli" && (
                      <Button size="sm" icon="playlist_add" variant="secondary" onClick={() => setShowBulkImportGrokCli(true)}>
                        {translate("Bulk Add")}
                      </Button>
                    )}
                    <Button
                      size="sm"
                      icon="add"
                      onClick={triggerAddConnection}
                    >
                      {isCompatible ? "Add API Key" : (providerId === "iflow" ? "OAuth" : "Add Connection")}
                    </Button>
                  </>
                )}
              </div>
            </div>
          ) : (
            <>
              {oneByOneSummary && (
                <div className="mb-4 rounded-lg border border-border/60 bg-surface-2/40 px-3 py-2 text-xs text-text-muted">
                  <div className="flex flex-wrap items-center gap-3">
                    <span>Total: {oneByOneSummary.total}</span>
                    <span>Completed: {oneByOneSummary.completed}</span>
                    <span>Passed: {oneByOneSummary.passed}</span>
                    <span>Failed: {oneByOneSummary.failed}</span>
                    {oneByOneSummary.stopped && (
                      <span className="text-amber-600 dark:text-amber-400">Stopped</span>
                    )}
                    {oneByOneRunning && oneByOneCurrentConnectionId && (
                      <span className="truncate max-w-full">Running: {connections.find((conn) => conn.id === oneByOneCurrentConnectionId)?.name || oneByOneCurrentConnectionId}</span>
                    )}
                  </div>
                </div>
              )}
              {connections.length > 0 && (
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2.5 border-b border-border/45 pb-3">
                  <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[220px]">
                    <div className="relative flex-1 min-w-[180px] max-w-xs">
                      <span className="material-symbols-outlined pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[16px] text-text-muted">search</span>
                      <input
                        type="text"
                        value={connSearch}
                        onChange={(e) => setConnSearch(e.target.value)}
                        placeholder={translate("Search connections or API keys...")}
                        className="w-full h-8 pl-8 pr-7 text-xs glass-input rounded-lg focus:outline-none"
                      />
                      {connSearch && (
                        <button
                          type="button"
                          onClick={() => setConnSearch("")}
                          className="absolute right-2 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-main cursor-pointer"
                        >
                          <span className="material-symbols-outlined text-[14px]">close</span>
                        </button>
                      )}
                    </div>
                    <Select
                      size="xs"
                      searchable={false}
                      value={connStatusFilter}
                      onChange={(e) => setConnStatusFilter(e.target.value)}
                      options={[
                        { value: "all", label: translate("All") },
                        { value: "active", label: translate("Active") },
                        { value: "inactive", label: translate("Inactive") },
                        { value: "error", label: translate("Error") },
                      ]}
                      className="w-28"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    {paginatedConnections.length > 0 && (
                      <label className="flex cursor-pointer items-center gap-1.5 text-xs text-text-muted hover:text-primary select-none">
                        <Checkbox checked={connPageAllSelected} onChange={toggleSelectConnectionPage} />
                        <span>{translate("Select page")} ({paginatedConnections.length})</span>
                      </label>
                    )}
                    <label className="flex cursor-pointer items-center gap-1.5 text-xs text-text-muted hover:text-primary select-none">
                      <Checkbox checked={allSelected} onChange={toggleSelectAllConnections} />
                      <span className="font-medium">{translate("Select All")} ({connections.length})</span>
                    </label>
                    {selectedConnectionIds.length > 0 && (
                      <span className="px-2.5 py-0.5 rounded-full bg-primary/12 text-primary text-[11px] font-semibold">
                        {selectedConnectionIds.length} {translate("selected")}
                      </span>
                    )}
                  </div>
                </div>
              )}
              {connectionsList}
              {!isCompatible && (
                <div className="mt-4 pt-3 border-t border-border/40 flex flex-wrap gap-2">
                  {WEB_LOGIN_PROVIDERS.has(providerId) && (
                    <WebLoginButton providerId={providerId} onConnected={fetchConnections} />
                  )}
                  {MCODE_LEASE_PROVIDERS.has(providerId) && (
                    <MinimaxLeaseButton providerId={providerId} onConnected={fetchConnections} />
                  )}
                  {providerId === "iflow" && (
                    <Button
                      size="sm"
                      icon="cookie"
                      variant="secondary"
                      onClick={() => setShowIFlowCookieModal(true)}
                      title="Add connection using browser cookie"
                      className="w-full sm:w-auto"
                    >
                      Cookie
                    </Button>
                  )}
                  {providerId === "codex" && (
                    <Button
                      size="sm"
                      icon="playlist_add"
                      variant="secondary"
                      onClick={() => setShowBulkImportCodex(true)}
                      title={translate("Bulk import codex accounts from JSON")}
                      className="w-full sm:w-auto"
                    >
                      {translate("Bulk Add")}
                    </Button>
                  )}
                  {providerId === "grok-cli" && (
                    <Button
                      size="sm"
                      icon="playlist_add"
                      variant="secondary"
                      onClick={() => setShowBulkImportGrokCli(true)}
                      title={translate("Bulk import Grok CLI accounts from JSON")}
                      className="w-full sm:w-auto"
                    >
                      {translate("Bulk Add")}
                    </Button>
                  )}
                  {hasDualAuthModes ? (
                    <>
                      <Button
                        size="sm"
                        icon="lock"
                        variant="secondary"
                        onClick={triggerOAuthConnection}
                        className="w-full sm:w-auto"
                      >
                        {oauthConnectionLabel}
                      </Button>
                      <Button
                        size="sm"
                        icon="key"
                        onClick={triggerApiKeyConnection}
                        className="w-full sm:w-auto"
                      >
                        {apiKeyConnectionLabel}
                      </Button>
                    </>
                  ) : (
                    <Button
                      size="sm"
                      icon="add"
                      onClick={triggerAddConnection}
                      className="w-full sm:w-auto"
                    >
                      Add API Key
                    </Button>
                  )}
                </div>
              )}
            </>
          )}
        </Card>
      )}

      <CustomConfigCard providerId={providerId} />

      <Card>
        <div className="mb-4 pb-3 border-b border-border/60 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2.5">
            <span className="material-symbols-outlined text-[20px] text-primary shrink-0">smart_toy</span>
            <h2 className="text-sm font-semibold text-text-main uppercase tracking-wide">
              {"Available Models"}
            </h2>
            {providerThinkingLevels && (
              <Select
                size="xs"
                searchable={false}
                value={thinkingMode}
                onChange={(e) => handleThinkingModeChange(e.target.value)}
                title={translate("Appends (level) suffix to copied model names")}
                options={providerThinkingLevels.map((opt) => ({
                  value: opt,
                  label: `${translate("Thinking")}: ${translate(opt.charAt(0).toUpperCase() + opt.slice(1))}`,
                }))}
                className="w-40"
              />
            )}
          </div>
          {!isCompatible && (() => {
            const allIds = [
              ...models,
              ...kiloFreeModels.filter((fm) => !models.some((m) => m.id === fm.id)),
            ].filter((m) => { const k = getModelKind(m); return !k || k === "llm"; }).map((m) => m.id);
            const activeIds = allIds.filter((id) => !disabledModelIds.includes(id));
            return (
              <div className="flex gap-2">
                {disabledModelIds.length > 0 && (
                  <Button size="sm" variant="secondary" icon="restart_alt" onClick={handleEnableAll}>
                    Active All
                  </Button>
                )}
                {activeIds.length > 0 && (
                  <Button size="sm" variant="secondary" icon="block" onClick={() => handleDisableAll(activeIds)}>
                    Disable All
                  </Button>
                )}
              </div>
            );
          })()}
        </div>
        {!!modelsTestError && (
          <div className="mb-3">
            <p className="text-xs text-red-500 break-words">{modelsTestError}</p>
            {/RegionError|hosted in China|regionNotAllowed/i.test(modelsTestError) && (() => {
              const str = typeof modelsTestError === "string" ? modelsTestError : JSON.stringify(modelsTestError);
              const linkMatch = str.match(/https:\/\/opencode\.ai\/workspace\/[^\s"')]+/);
              const wrkMatch = str.match(/wrk_[0-9A-Za-z]+/);
              const targetUrl = linkMatch
                ? (linkMatch[0].endsWith("/go") ? linkMatch[0] : `${linkMatch[0]}/go`)
                : wrkMatch
                  ? `https://opencode.ai/workspace/${wrkMatch[0]}/go`
                  : "https://opencode.ai";

              return (
                <div className="mt-1.5">
                  <a
                    href={targetUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-md bg-amber-500/10 px-2 py-0.5 text-xs font-medium text-amber-600 hover:bg-amber-500/20 dark:text-amber-400 transition-colors"
                  >
                    <span>Allow China-hosted models</span>
                    <span className="material-symbols-outlined text-[13px]">open_in_new</span>
                  </a>
                </div>
              );
            })()}
          </div>
        )}
        {providerId === "zed" && !!liveModelsError && (
          <p className="text-xs text-red-500 mb-3 break-words">{liveModelsError}</p>
        )}
        {renderModelsSection()}
      </Card>

      {bulkActionModal}

      {providerId === "kiro" ? (
        <KiroOAuthWrapper
          isOpen={showOAuthModal}
          providerInfo={providerInfo}
          onSuccess={handleOAuthSuccess}
          onClose={() => setShowOAuthModal(false)}
        />
      ) : providerId === "cursor" ? (
        <CursorAuthModal
          isOpen={showOAuthModal}
          onSuccess={handleOAuthSuccess}
          onClose={() => setShowOAuthModal(false)}
        />
      ) : providerId === "zed" ? (
        <ZedAuthModal
          isOpen={showOAuthModal}
          providerInfo={providerInfo}
          onSuccess={handleOAuthSuccess}
          onClose={() => setShowOAuthModal(false)}
        />
      ) : providerId === "gitlab" ? (
        <GitLabAuthModal
          isOpen={showOAuthModal}
          providerInfo={providerInfo}
          onSuccess={handleOAuthSuccess}
          onClose={() => setShowOAuthModal(false)}
        />
      ) : (
        <OAuthModal
          isOpen={showOAuthModal}
          provider={providerId}
          providerInfo={providerInfo}
          onSuccess={handleOAuthSuccess}
          onClose={() => setShowOAuthModal(false)}
        />
      )}

      <XiaomiMimoAuthModal
        isOpen={showXiaomiMimoModal}
        onSuccess={handleOAuthSuccess}
        onClose={() => setShowXiaomiMimoModal(false)}
      />
      {providerId === "iflow" && (
        <IFlowCookieModal
          isOpen={showIFlowCookieModal}
          onSuccess={handleIFlowCookieSuccess}
          onClose={() => setShowIFlowCookieModal(false)}
        />
      )}
      <AddApiKeyModal
        isOpen={showAddApiKeyModal}
        provider={providerId}
        providerName={providerInfo.name}
        isCompatible={isCompatible}
        isAnthropic={isAnthropicCompatible}
        authType={providerInfo?.authType}
        authHint={providerInfo?.authHint}
        website={providerInfo?.website}
        proxyPools={proxyPools}
        error={addConnectionError}
        existingNames={connections.map((c) => c.name).filter(Boolean)}
        onSave={handleSaveApiKey}
        onBulkDone={fetchConnections}
        onClose={() => {
          setAddConnectionError("");
          setShowAddApiKeyModal(false);
        }}
      />
      <EditConnectionModal
        isOpen={showEditModal}
        connection={selectedConnection}
        proxyPools={proxyPools}
        onSave={handleUpdateConnection}
        onClose={() => setShowEditModal(false)}
      />
      {isCompatible && (
        <EditCompatibleNodeModal
          isOpen={showEditNodeModal}
          node={providerNode}
          onSave={handleUpdateNode}
          onClose={() => setShowEditNodeModal(false)}
          isAnthropic={isAnthropicCompatible}
        />
      )}
      {!isCompatible && (
        <AddCustomModelModal
          isOpen={showAddCustomModel}
          providerAlias={providerStorageAlias}
          providerDisplayAlias={providerDisplayAlias}
          onSave={async (modelId, modelType, caps, transport, mediaKinds, chatEnabled) => {
            await handleAddCustomModel(modelId, modelType || "llm", providerStorageAlias, caps, transport, mediaKinds, chatEnabled);
            setShowAddCustomModel(false);
          }}
          onClose={() => setShowAddCustomModel(false)}
        />
      )}

      {!isCompatible && (
        <>
          <EditModelModal
            isOpen={!!editingModel}
            model={editingModel}
            providerAlias={providerStorageAlias}
            providerDisplayAlias={providerDisplayAlias}
            onSave={handleUpdateCustomModel}
            onClose={() => setEditingModel(null)}
          />
          <CustomModelTestModal
            isOpen={!!customTestModel}
            modelTarget={customTestModel ? `${providerStorageAlias}/${customTestModel.id}` : ""}
            modelLabel={customTestModel ? customTestModel.fullModel : ""}
            connections={connections}
            thinkingLevels={providerThinkingLevels}
            defaultThinking={customTestModel?.thinkingSuffix || ""}
            onResult={(entry) => {
              if (customTestModel) {
                setModelTestResults((prev) => ({ ...prev, [customTestModel.id]: entry }));
              }
            }}
            onClose={() => setCustomTestModel(null)}
          />
        </>
      )}

      {providerId === "codex" && (
        <BulkImportCodexModal
          isOpen={showBulkImportCodex}
          onClose={() => setShowBulkImportCodex(false)}
          onSuccess={fetchConnections}
        />
      )}

      {providerId === "grok-cli" && (
        <BulkImportGrokCliModal
          isOpen={showBulkImportGrokCli}
          onClose={() => setShowBulkImportGrokCli(false)}
          onSuccess={fetchConnections}
        />
      )}

      {scheduleConnection && (
        <AutoPingScheduleModal
          isOpen={!!scheduleConnection}
          onClose={() => setScheduleConnection(null)}
          connection={scheduleConnection}
          reactive={autoPing.connections[scheduleConnection.id] === true}
          schedule={autoPing.schedules?.[scheduleConnection.id] || null}
          onSave={(result) => handleSaveAutoPing(scheduleConnection.id, result)}
        />
      )}

      <ConfirmModal
        isOpen={showAgRiskModal}
        onClose={() => setShowAgRiskModal(false)}
        onConfirm={handleAgRiskConfirm}
        title="Risk Notice"
        message={providerInfo?.deprecationNotice}
        confirmText="I Understand, Continue"
        cancelText="Cancel"
        variant="danger"
      />

      <ConfirmModal
        isOpen={!!confirmState}
        onClose={() => setConfirmState(null)}
        onConfirm={confirmState?.onConfirm}
        title={confirmState?.title || "Confirm"}
        message={confirmState?.message}
        variant="danger"
      />
    </div>
  );
}
