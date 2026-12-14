"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronDown,
  History,
  Plus,
  Trash2,
  Paperclip,
  ArrowUp,
  Square,
  Copy,
  Check,
  Search,
  Sparkles,
  X,
  AlertCircle,
} from "lucide-react";
import { Badge, Skeleton } from "@/shared/components";
import ProviderIcon from "@/shared/components/ProviderIcon";
import { getModelsByProviderId } from "@/shared/constants/models";
import { isAnthropicCompatibleProvider, isOpenAICompatibleProvider } from "@/shared/constants/providers";
import { getProviderIconSrc, CUSTOM_PROVIDER_FALLBACK_ICON } from "@/shared/utils/providerIcon";

const STARTER_PROMPTS = [
  { title: "Test latency & streaming", text: "Reply with a short 3-bullet summary confirming you are online and ready." },
  { title: "Write clean TypeScript", text: "Write a clean TypeScript debounce hook with cleanup on unmount." },
  { title: "Debug an API error", text: "Explain the most common causes of HTTP 429 rate-limit errors and how to design exponential backoff." },
  { title: "Compare architectures", text: "Briefly compare SSE streaming vs WebSockets for LLM chat gateways." },
];

const STORAGE_KEYS = {
  sessions: "basic-chat.sessions",
  activeSessionId: "basic-chat.activeSessionId",
  activeProviderId: "basic-chat.activeProviderId",
  draft: "basic-chat.draft",
};

function createId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return `chat_${Date.now()}_${Math.random().toString(16).slice(2)}`;
}

function safeParse(value, fallback) {
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

function textValue(value) {
  if (typeof value === "string") return value;
  if (value == null) return "";
  if (Array.isArray(value)) return value.map(textValue).filter(Boolean).join(" ");
  if (typeof value === "object") {
    if (typeof value.message === "string") return value.message;
    if (typeof value.error === "string") return value.error;
    try {
      return JSON.stringify(value);
    } catch {
      return String(value);
    }
  }
  return String(value);
}

function humanize(value = "") {
  return String(value)
    .replace(/[-_]/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase())
    .trim() || "Unknown";
}

function formatRelativeTime(value) {
  if (!value) return "Now";
  const time = new Date(value).getTime();
  if (Number.isNaN(time)) return "Now";
  const diffMinutes = Math.max(1, Math.round((Date.now() - time) / 60000));
  if (diffMinutes < 60) return `${diffMinutes}m`;
  const diffHours = Math.round(diffMinutes / 60);
  if (diffHours < 24) return `${diffHours}h`;
  return `${Math.round(diffHours / 24)}d`;
}

function makeSessionTitle(text = "") {
  const normalized = textValue(text).replace(/\s+/g, " ").trim();
  if (!normalized) return "New chat";
  return normalized.length > 52 ? `${normalized.slice(0, 52).trimEnd()}…` : normalized;
}

function buildUserContent(message) {
  const text = textValue(message.content).trim();
  const attachments = Array.isArray(message.attachments) ? message.attachments : [];

  if (attachments.length === 0) return text;

  const content = [];
  if (text) content.push({ type: "text", text });

  for (const attachment of attachments) {
    if (attachment?.dataUrl) {
      content.push({ type: "image_url", image_url: { url: attachment.dataUrl } });
    }
  }

  return content.length > 0 ? content : text;
}

function readAssistantText(chunk) {
  if (!chunk || typeof chunk !== "object") return "";
  const choice = chunk.choices?.[0];
  const delta = choice?.delta || {};
  const pieces = [delta.content, choice?.message?.content, chunk.output_text, chunk.text]
    .map(textValue)
    .filter(Boolean);
  return pieces[0] || "";
}

async function fileToDataUrl(file) {
  return await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(reader.error || new Error("Failed to read file"));
    reader.readAsDataURL(file);
  });
}

function cloneSession(session) {
  return {
    ...session,
    messages: Array.isArray(session.messages) ? session.messages.map((message) => ({ ...message })) : [],
  };
}

function getProviderLabel(connection) {
  return connection?.name || humanize(connection?.provider || connection?.id || "provider");
}

function normalizeStaticModel(model, connection) {
  if (!model?.id) return null;
  return {
    id: `${connection.provider}/${model.id}`,
    requestModel: `${connection.provider}/${model.id}`,
    name: model.name || model.id,
    providerId: connection.provider,
    providerName: getProviderLabel(connection),
    source: "static",
  };
}

function normalizeLiveModel(model, connection) {
  const rawId = typeof model === "string" ? model : model?.id || model?.name || model?.model || "";
  if (!rawId) return null;

  const displayName = typeof model === "string"
    ? model
    : model?.name || model?.displayName || rawId;

  let requestModel = rawId;
  const isCompatible = isOpenAICompatibleProvider(connection.provider) || isAnthropicCompatibleProvider(connection.provider);
  if (isCompatible && !rawId.includes("/")) {
    requestModel = `${connection.provider}/${rawId}`;
  }

  return {
    id: requestModel,
    requestModel,
    name: displayName,
    providerId: connection.provider,
    providerName: getProviderLabel(connection),
    source: "live",
  };
}

function parseProviderModelsPayload(data) {
  if (Array.isArray(data?.models)) return data.models;
  if (Array.isArray(data?.data)) return data.data;
  if (Array.isArray(data?.results)) return data.results;
  if (Array.isArray(data)) return data;
  return [];
}

function dedupeModels(models) {
  const map = new Map();
  for (const model of models) {
    if (!model?.id) continue;
    if (!map.has(model.id)) map.set(model.id, model);
  }
  return Array.from(map.values());
}

export default function BasicChatPageClient() {
  const [providerGroups, setProviderGroups] = useState([]);
  const [loadingData, setLoadingData] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [sessions, setSessions] = useState(() => {
    if (typeof window === "undefined") return [];
    try {
      const saved = safeParse(globalThis.localStorage.getItem(STORAGE_KEYS.sessions), []);
      return Array.isArray(saved) ? saved.map((session) => ({
        ...session,
        messages: Array.isArray(session.messages) ? session.messages : [],
      })) : [];
    } catch { return []; }
  });
  const [activeSessionId, setActiveSessionId] = useState(() => {
    if (typeof window === "undefined") return "";
    return globalThis.localStorage.getItem(STORAGE_KEYS.activeSessionId) || "";
  });
  const [activeProviderId, setActiveProviderId] = useState(() => {
    if (typeof window === "undefined") return "";
    return globalThis.localStorage.getItem(STORAGE_KEYS.activeProviderId) || "";
  });
  const [activeModelId, setActiveModelId] = useState("");
  const [draft, setDraft] = useState(() => {
    if (typeof window === "undefined") return "";
    return globalThis.localStorage.getItem(STORAGE_KEYS.draft) || "";
  });
  const [attachments, setAttachments] = useState([]);
  const [isSending, setIsSending] = useState(false);
  const [streamingMessageId, setStreamingMessageId] = useState("");
  const [streamingText, setStreamingText] = useState("");
  const [isHydrated, setIsHydrated] = useState(false);
  const [modelMenuOpen, setModelMenuOpen] = useState(false);
  const [modelSearch, setModelSearch] = useState("");
  const [historyOpen, setHistoryOpen] = useState(false);
  const [copiedMsgId, setCopiedMsgId] = useState("");
  const fileInputRef = useRef(null);
  const abortRef = useRef(null);
  const initializedRef = useRef(false);
  const modelMenuRef = useRef(null);
  const historyMenuRef = useRef(null);
  const messagesEndRef = useRef(null);

  useEffect(() => {
    setIsHydrated(true);
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function loadData() {
      setLoadingData(true);
      setLoadError("");

      try {
        const providersRes = await fetch("/api/providers", { cache: "no-store" });
        const providersData = await providersRes.json().catch(() => ({}));
        const connections = Array.isArray(providersData.connections)
          ? providersData.connections.filter((connection) => connection?.isActive !== false)
          : [];

        if (connections.length === 0) {
          if (!cancelled) {
            setProviderGroups([]);
            setLoadError("No providers connected yet.");
          }
          return;
        }

        const providerMap = new Map();

        for (const connection of connections) {
          const providerId = connection.provider || connection.id;
          const providerName = getProviderLabel(connection);
          const providerType = isOpenAICompatibleProvider(providerId)
            ? "openai-compatible"
            : isAnthropicCompatibleProvider(providerId)
              ? "anthropic-compatible"
              : providerId;

          if (!providerMap.has(providerId)) {
            providerMap.set(providerId, {
              providerId,
              providerName,
              providerType,
              connections: [],
              models: [],
            });
          }

          const group = providerMap.get(providerId);
          group.providerName = group.providerName || providerName;
          group.providerType = group.providerType || providerType;
          group.connections.push(connection);

          const staticModels = getModelsByProviderId(providerId)
            .map((model) => normalizeStaticModel(model, connection))
            .filter(Boolean);
          group.models.push(...staticModels);
        }

        const liveResults = await Promise.all(
          connections.map(async (connection) => {
            try {
              const response = await fetch(`/api/providers/${connection.id}/models`, { cache: "no-store" });
              const data = await response.json().catch(() => ({}));
              if (!response.ok) return { connection, models: [] };
              const models = parseProviderModelsPayload(data)
                .map((model) => normalizeLiveModel(model, connection))
                .filter(Boolean);
              return { connection, models };
            } catch {
              return { connection, models: [] };
            }
          })
        );

        for (const result of liveResults) {
          const providerId = result.connection.provider || result.connection.id;
          const group = providerMap.get(providerId);
          if (!group) continue;
          group.models.push(...result.models);
        }

        const normalized = Array.from(providerMap.values())
          .map((group) => ({
            ...group,
            models: dedupeModels(group.models).sort((a, b) => a.name.localeCompare(b.name)),
          }))
          .filter((group) => group.models.length > 0)
          .sort((a, b) => a.providerName.localeCompare(b.providerName));

        if (!cancelled) {
          setProviderGroups(normalized);
          if (normalized.length === 0) {
            setLoadError("Providers connected but no models available.");
          }
        }
      } catch (error) {
        if (!cancelled) {
          setLoadError(textValue(error?.message) || "Failed to load providers/models.");
          setProviderGroups([]);
        }
      } finally {
        if (!cancelled) setLoadingData(false);
      }
    }

    loadData();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (modelMenuRef.current && !modelMenuRef.current.contains(event.target)) {
        setModelMenuOpen(false);
      }
      if (historyMenuRef.current && !historyMenuRef.current.contains(event.target)) {
        setHistoryOpen(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const modelIndex = useMemo(() => {
    const map = new Map();
    for (const group of providerGroups) {
      for (const model of group.models) {
        map.set(model.id, {
          ...model,
          providerId: group.providerId,
          providerName: group.providerName,
        });
      }
    }
    return map;
  }, [providerGroups]);

  const activeProviderGroup = useMemo(() => {
    return providerGroups.find((group) => group.providerId === activeProviderId) || providerGroups[0] || null;
  }, [providerGroups, activeProviderId]);

  const activeModel = useMemo(() => {
    if (activeModelId && modelIndex.has(activeModelId)) return modelIndex.get(activeModelId);
    if (activeSessionId) {
      const session = sessions.find((item) => item.id === activeSessionId);
      if (session?.modelId && modelIndex.has(session.modelId)) return modelIndex.get(session.modelId);
    }
    return activeProviderGroup?.models?.[0] || null;
  }, [activeModelId, modelIndex, activeProviderGroup, sessions, activeSessionId]);

  const currentSession = useMemo(() => sessions.find((session) => session.id === activeSessionId) || null, [sessions, activeSessionId]);
  const currentMessages = currentSession?.messages || [];
  const sessionItems = useMemo(() => [...sessions].sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()), [sessions]);
  const canSend = !isSending && !!activeModel && (draft.trim().length > 0 || attachments.length > 0);

  useEffect(() => {
    if (!isHydrated) return;
    try {
      globalThis.localStorage.setItem(STORAGE_KEYS.sessions, JSON.stringify(sessions));
      globalThis.localStorage.setItem(STORAGE_KEYS.activeSessionId, activeSessionId);
      globalThis.localStorage.setItem(STORAGE_KEYS.activeProviderId, activeProviderId);
      globalThis.localStorage.setItem(STORAGE_KEYS.draft, draft);
    } catch {
    }
  }, [isHydrated, sessions, activeSessionId, activeProviderId, draft]);

  useEffect(() => {
    if (!isHydrated || loadingData || initializedRef.current) return;
    if (providerGroups.length === 0) return;

    const savedProvider = providerGroups.find((group) => group.providerId === activeProviderId) || providerGroups[0];
    const savedModel = activeModelId && modelIndex.has(activeModelId)
      ? modelIndex.get(activeModelId)
      : savedProvider.models[0];

    if (sessions.length > 0) {
      const session = sessions.find((item) => item.id === activeSessionId) || sessions[0];
      const sessionModel = session?.modelId && modelIndex.has(session.modelId)
        ? modelIndex.get(session.modelId)
        : savedModel;
      initializedRef.current = true;
      setActiveSessionId(session.id);
      setActiveProviderId(sessionModel?.providerId || savedProvider.providerId);
      setActiveModelId(sessionModel?.id || savedModel.id);
      return;
    }

    const session = {
      id: createId(),
      title: "New chat",
      providerId: savedProvider.providerId,
      providerName: savedProvider.providerName,
      modelId: savedModel.id,
      modelName: savedModel.name,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      messages: [],
    };

    initializedRef.current = true;
    setSessions([session]);
    setActiveSessionId(session.id);
    setActiveProviderId(savedProvider.providerId);
    setActiveModelId(savedModel.id);
  }, [isHydrated, loadingData, providerGroups, modelIndex, sessions, activeSessionId, activeProviderId, activeModelId]);

  const updateSession = (sessionId, updater) => {
    setSessions((prev) => prev.map((session) => (session.id === sessionId ? updater(cloneSession(session)) : session)));
  };

  const ensureSessionForModel = (model) => {
    if (!model) return null;
    return {
      id: createId(),
      title: "New chat",
      providerId: model.providerId,
      providerName: model.providerName,
      modelId: model.id,
      modelName: model.name,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      messages: [],
    };
  };

  const handleNewChat = () => {
    const model = activeModel || activeProviderGroup?.models?.[0] || null;
    if (!model) return;
    const session = ensureSessionForModel(model);
    if (!session) return;
    setSessions((prev) => [session, ...prev]);
    setActiveSessionId(session.id);
    setActiveProviderId(session.providerId);
    setActiveModelId(session.modelId);
    setDraft("");
    setAttachments([]);
    setStreamingMessageId("");
    setStreamingText("");
    setHistoryOpen(false);
  };

  const handleSelectSession = (sessionId) => {
    const session = sessions.find((item) => item.id === sessionId);
    if (!session) return;
    setActiveSessionId(sessionId);
    setActiveProviderId(session.providerId || activeProviderId);
    setActiveModelId(session.modelId || activeModelId);
    setHistoryOpen(false);
  };

  const handleDeleteCurrentChat = () => {
    if (!activeSessionId) return;
    const nextSessions = sessions.filter((session) => session.id !== activeSessionId);
    const fallback = nextSessions[0] || null;
    setSessions(nextSessions);
    if (fallback) {
      setActiveSessionId(fallback.id);
      setActiveProviderId(fallback.providerId);
      setActiveModelId(fallback.modelId);
    } else {
      setActiveSessionId("");
      setActiveProviderId("");
      setActiveModelId("");
    }
  };

  const handleSelectProvider = (providerId) => {
    const group = providerGroups.find((item) => item.providerId === providerId);
    if (!group || group.models.length === 0) return;
    const nextModel = group.models[0];

    const current = sessions.find((session) => session.id === activeSessionId);
    if (current && current.messages.length > 0) {
      const session = ensureSessionForModel(nextModel);
      if (!session) return;
      setSessions((prev) => [session, ...prev]);
      setActiveSessionId(session.id);
    } else if (current) {
      setSessions((prev) => prev.map((item) => (item.id === current.id ? {
        ...item,
        providerId: group.providerId,
        providerName: group.providerName,
        modelId: nextModel.id,
        modelName: nextModel.name,
      } : item)));
      setActiveSessionId(current.id);
    }

    setActiveProviderId(group.providerId);
    setActiveModelId(nextModel.id);
    setModelMenuOpen(false);
  };

  const handleSelectModel = (modelId) => {
    const model = modelIndex.get(modelId);
    if (!model) return;

    const current = sessions.find((session) => session.id === activeSessionId);
    if (current && current.messages.length > 0) {
      const session = ensureSessionForModel(model);
      if (!session) return;
      setSessions((prev) => [session, ...prev]);
      setActiveSessionId(session.id);
    } else if (current) {
      setSessions((prev) => prev.map((item) => (item.id === current.id ? {
        ...item,
        providerId: model.providerId,
        providerName: model.providerName,
        modelId: model.id,
        modelName: model.name,
      } : item)));
      setActiveSessionId(current.id);
    } else {
      const session = ensureSessionForModel(model);
      if (!session) return;
      setSessions((prev) => [session, ...prev]);
      setActiveSessionId(session.id);
    }

    setActiveProviderId(model.providerId);
    setActiveModelId(model.id);
    setModelMenuOpen(false);
  };

  const handleAttachFiles = async (event) => {
    const files = Array.from(event.target.files || []);
    if (files.length === 0) return;

    const images = files.filter((file) => file.type.startsWith("image/"));
    if (images.length === 0) {
      event.target.value = "";
      return;
    }

    const converted = await Promise.all(images.map(async (file) => ({
      id: createId(),
      name: file.name,
      type: file.type,
      size: file.size,
      dataUrl: await fileToDataUrl(file),
    })));

    setAttachments((prev) => [...prev, ...converted]);
    event.target.value = "";
  };

  const removeAttachment = (attachmentId) => {
    setAttachments((prev) => prev.filter((attachment) => attachment.id !== attachmentId));
  };

  const handleStop = () => {
    abortRef.current?.abort();
  };

  const finalizeSessionTitle = (sessionId, titleSeed) => {
    const title = makeSessionTitle(titleSeed);
    updateSession(sessionId, (session) => ({
      ...session,
      title: session.title === "New chat" ? title : session.title,
      updatedAt: new Date().toISOString(),
    }));
  };

  const sendMessage = async () => {
    const model = activeModel || activeProviderGroup?.models?.[0] || null;
    if (!model) return;

    const userText = draft.trim();
    if (!userText && attachments.length === 0) return;

    let sessionId = activeSessionId;
    let session = sessions.find((item) => item.id === sessionId);
    if (!session) {
      session = ensureSessionForModel(model);
      if (!session) return;
      sessionId = session.id;
      setSessions((prev) => [session, ...prev]);
      setActiveSessionId(sessionId);
    }

    const userMessage = {
      id: createId(),
      role: "user",
      content: userText,
      attachments: attachments.map((attachment) => ({
        id: attachment.id,
        name: attachment.name,
        type: attachment.type,
        dataUrl: attachment.dataUrl,
      })),
      createdAt: new Date().toISOString(),
    };

    const assistantMessageId = createId();
    const assistantMessage = {
      id: assistantMessageId,
      role: "assistant",
      content: "",
      createdAt: new Date().toISOString(),
      status: "streaming",
    };

    const nextMessages = [...(session.messages || []), userMessage, assistantMessage];
    setSessions((prev) => prev.map((item) => (item.id === sessionId ? {
      ...item,
      providerId: model.providerId,
      providerName: model.providerName,
      modelId: model.id,
      modelName: model.name,
      messages: nextMessages,
      updatedAt: new Date().toISOString(),
      title: item.title === "New chat" ? makeSessionTitle(userText) : item.title,
    } : item)));
    setDraft("");
    setAttachments([]);
    setIsSending(true);
    setStreamingMessageId(assistantMessageId);
    setStreamingText("");
    abortRef.current?.abort();
    abortRef.current = new AbortController();

    const requestMessages = nextMessages
      .filter((message) => !(message.role === "assistant" && message.id === assistantMessageId))
      .map((message) => ({
        role: message.role,
        content: message.role === "user" ? buildUserContent(message) : message.content,
      }));

    try {
      const response = await fetch("/api/dashboard/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "text/event-stream",
        },
        body: JSON.stringify({
          model: model.requestModel || model.id,
          messages: requestMessages,
          stream: true,
        }),
        signal: abortRef.current.signal,
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(textValue(errorData.error || errorData.message || `Request failed (${response.status})`));
      }

      const reader = response.body?.getReader();
      if (!reader) {
        const data = await response.json().catch(() => ({}));
        const fallbackText = textValue(data?.choices?.[0]?.message?.content || data?.output_text || data?.error || data?.message || "");
        updateSession(sessionId, (currentSession) => ({
          ...currentSession,
          messages: currentSession.messages.map((message) => (message.id === assistantMessageId ? { ...message, content: fallbackText, status: "done" } : message)),
          updatedAt: new Date().toISOString(),
        }));
        return;
      }

      const decoder = new TextDecoder();
      let buffer = "";
      let assistantText = "";

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() || "";

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith("data:")) continue;

          const payload = trimmed.slice(5).trim();
          if (!payload || payload === "[DONE]") continue;

          try {
            const chunk = JSON.parse(payload);
            const text = readAssistantText(chunk);
            if (!text) continue;

            assistantText += text;
            setStreamingText(assistantText);
            updateSession(sessionId, (currentSession) => ({
              ...currentSession,
              messages: currentSession.messages.map((message) => (message.id === assistantMessageId ? { ...message, content: assistantText, status: "streaming" } : message)),
              updatedAt: new Date().toISOString(),
            }));
          } catch {
          }
        }
      }

      updateSession(sessionId, (currentSession) => ({
        ...currentSession,
        messages: currentSession.messages.map((message) => (message.id === assistantMessageId ? { ...message, content: assistantText || message.content, status: "done" } : message)),
        updatedAt: new Date().toISOString(),
      }));
      finalizeSessionTitle(sessionId, userText);
    } catch (error) {
      if (error.name !== "AbortError") {
        const errorText = textValue(error?.message || error);
        updateSession(sessionId, (currentSession) => ({
          ...currentSession,
          messages: currentSession.messages.map((message) => (message.id === assistantMessageId ? { ...message, content: message.content || `Error: ${errorText}`, status: "error" } : message)),
          updatedAt: new Date().toISOString(),
        }));
        setLoadError(errorText || "Failed to send message.");
      }
    } finally {
      setIsSending(false);
      setStreamingMessageId("");
      setStreamingText("");
      abortRef.current = null;
    }
  };

  const handleKeyDown = (event) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      if (canSend) sendMessage();
    }
  };

  const handleCopyMessage = async (msg) => {
    try {
      await navigator.clipboard.writeText(textValue(msg.content));
      setCopiedMsgId(msg.id);
      setTimeout(() => setCopiedMsgId(""), 1500);
    } catch {}
  };

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [currentMessages.length, streamingText]);

  const filteredProviderGroups = useMemo(() => {
    const q = modelSearch.trim().toLowerCase();
    if (!q) return providerGroups;
    return providerGroups
      .map((group) => ({
        ...group,
        models: group.models.filter(
          (m) =>
            m.name.toLowerCase().includes(q) ||
            m.requestModel.toLowerCase().includes(q) ||
            group.providerName.toLowerCase().includes(q)
        ),
      }))
      .filter((group) => group.models.length > 0);
  }, [providerGroups, modelSearch]);

  const modelLabel = activeModel ? `${activeModel.name}` : loadingData ? "Loading models..." : "Select model";
  const modelSubLabel = activeModel ? activeModel.requestModel : "Choose from connected providers";
  const isCustomActive = Boolean(
    activeModel?.providerId &&
    (isOpenAICompatibleProvider(activeModel.providerId) || isAnthropicCompatibleProvider(activeModel.providerId))
  );

  return (
    <div className="relative flex-1 flex flex-col h-full min-h-0 min-w-0 overflow-hidden">
      <div className="relative mx-auto flex flex-1 h-full min-h-0 w-full max-w-5xl flex-col px-3.5 sm:px-6 pt-3 pb-3 sm:pb-5">
        <div className="flex shrink-0 items-center justify-between gap-2.5 pb-3 border-b border-border/50">
          <div ref={modelMenuRef} className="relative min-w-0 flex-1 max-w-md">
            <button
              type="button"
              onClick={() => setModelMenuOpen((value) => !value)}
              className="flex w-full sm:w-auto max-w-full min-w-0 items-center gap-3 rounded-2xl glass-card px-3.5 h-11 text-left transition-all hover:border-primary/40 cursor-pointer"
            >
              <div className="size-7 rounded-xl glass-pill flex items-center justify-center shrink-0 overflow-hidden">
                <ProviderIcon
                  src={activeModel ? getProviderIconSrc(activeModel.providerId) : null}
                  fallbackSrc={isCustomActive ? CUSTOM_PROVIDER_FALLBACK_ICON : null}
                  alt={modelLabel}
                  size={20}
                  className="size-5 object-contain rounded"
                  fallbackText={(activeModel?.providerName || "AI").slice(0, 2).toUpperCase()}
                />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="text-xs sm:text-sm font-semibold text-text-main truncate">{modelLabel}</span>
                  <ChevronDown className={`size-3.5 shrink-0 text-text-muted transition-transform ${modelMenuOpen ? "rotate-180" : ""}`} />
                </div>
                <p className="truncate text-[10px] font-mono text-text-muted">{modelSubLabel}</p>
              </div>
            </button>

            {modelMenuOpen ? (
              <div className="absolute left-0 top-[calc(100%+10px)] z-30 w-[min(540px,calc(100vw-2rem))] overflow-hidden rounded-3xl glass-modal scale-in">
                <div className="border-b border-border/60 p-3.5 flex flex-col gap-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold uppercase tracking-wider text-text-muted">Connected Models</p>
                    <span className="px-2 py-0.5 rounded-full glass-pill text-[10px] font-mono text-text-muted">
                      {providerGroups.reduce((sum, g) => sum + g.models.length, 0)} available
                    </span>
                  </div>
                  <div className="relative">
                    <Search className="size-3.5 text-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={modelSearch}
                      onChange={(e) => setModelSearch(e.target.value)}
                      placeholder="Filter by provider or model..."
                      className="w-full h-9 pl-9 pr-8 rounded-xl glass-input text-xs text-text-main placeholder:text-text-muted/65 focus:outline-none"
                    />
                    {modelSearch && (
                      <button
                        type="button"
                        onClick={() => setModelSearch("")}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-main"
                      >
                        <X className="size-3.5" />
                      </button>
                    )}
                  </div>
                </div>
                <div className="max-h-[56vh] overflow-y-auto p-3 space-y-3 custom-scrollbar">
                  {filteredProviderGroups.length === 0 ? (
                    <div className="py-10 text-center text-xs text-text-muted">No matching models found.</div>
                  ) : filteredProviderGroups.map((group) => {
                    const isCustomGroup = isOpenAICompatibleProvider(group.providerId) || isAnthropicCompatibleProvider(group.providerId);
                    return (
                      <div key={group.providerId} className="rounded-2xl glass-subcard p-3">
                        <div className="flex items-center justify-between gap-2 mb-2.5 px-1">
                          <div className="flex items-center gap-2 min-w-0">
                            <ProviderIcon
                              src={getProviderIconSrc(group.providerId)}
                              fallbackSrc={isCustomGroup ? CUSTOM_PROVIDER_FALLBACK_ICON : null}
                              alt={group.providerName}
                              size={18}
                              className="size-4.5 object-contain rounded"
                              fallbackText={group.providerName.slice(0, 2).toUpperCase()}
                            />
                            <p className="text-xs font-semibold text-text-main truncate">{group.providerName}</p>
                          </div>
                          <Badge size="sm" variant="default">{group.models.length}</Badge>
                        </div>
                        <div className="grid gap-2 sm:grid-cols-2">
                          {group.models.map((model) => {
                            const isActive = model.id === activeModelId;
                            return (
                              <button
                                key={model.id}
                                type="button"
                                onClick={() => handleSelectModel(model.id)}
                                className={`rounded-xl border px-3 py-2.5 text-left transition-all cursor-pointer ${
                                  isActive
                                    ? "border-primary/45 bg-primary/12 text-text-main shadow-2xs"
                                    : "glass-pill hover:border-primary/30 text-text-main"
                                }`}
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <div className="min-w-0">
                                    <p className="truncate text-xs font-semibold text-text-main">{model.name}</p>
                                    <p className="truncate text-[10px] font-mono text-text-muted mt-0.5">{model.requestModel}</p>
                                  </div>
                                  {isActive ? <Check className="size-3.5 text-primary shrink-0 mt-0.5" /> : null}
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : null}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleNewChat}
              disabled={!activeModel}
              className="inline-flex items-center justify-center gap-1.5 h-10 px-3 sm:px-3.5 rounded-2xl glass-pill hover:border-primary/35 text-xs font-medium text-text-main transition-all cursor-pointer disabled:opacity-45"
              title="New conversation"
            >
              <Plus className="size-4 text-primary" />
              <span className="hidden sm:inline">New</span>
            </button>
            <button
              type="button"
              onClick={() => setHistoryOpen((value) => !value)}
              className={`inline-flex items-center justify-center gap-1.5 h-10 px-3 sm:px-3.5 rounded-2xl border text-xs font-medium transition-all cursor-pointer ${
                historyOpen
                  ? "border-primary/40 bg-primary/12 text-primary"
                  : "glass-pill hover:border-primary/35 text-text-main"
              }`}
              title="Chat history"
            >
              <History className="size-4" />
              <span className="hidden sm:inline">History</span>
              {sessionItems.length > 0 && (
                <span className="px-1.5 py-0.2 rounded-full bg-black/5 dark:bg-white/10 text-[10px] font-mono">
                  {sessionItems.length}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={handleDeleteCurrentChat}
              disabled={!activeSessionId || sessions.length === 0}
              className="inline-flex items-center justify-center size-10 rounded-2xl border border-rose-500/20 bg-rose-500/8 text-rose-500 hover:bg-rose-500/18 transition-colors cursor-pointer disabled:opacity-40"
              title="Clear current chat"
            >
              <Trash2 className="size-4" />
            </button>
          </div>
        </div>

        {historyOpen ? (
          <div ref={historyMenuRef} className="absolute right-3.5 sm:right-6 top-[64px] z-25 w-[min(360px,calc(100vw-2rem))] rounded-3xl glass-modal p-3 scale-in">
            <div className="px-2 pb-2 mb-1 border-b border-border/50 flex items-center justify-between">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-text-muted">Recent Chats</p>
              <span className="text-[10px] font-mono text-text-muted">{sessionItems.length} saved</span>
            </div>
            <div className="max-h-[48vh] space-y-1.5 overflow-y-auto pt-1 custom-scrollbar">
              {sessionItems.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-border/60 glass-subcard p-5 text-center text-xs text-text-muted">
                  No conversations yet.
                </div>
              ) : sessionItems.map((session) => {
                const isActive = session.id === activeSessionId;
                const latestMessage = [...(session.messages || [])].reverse().find((message) => message.role === "user") || session.messages?.[0];
                return (
                  <button
                    key={session.id}
                    type="button"
                    onClick={() => handleSelectSession(session.id)}
                    className={`w-full rounded-2xl border px-3.5 py-2.5 text-left transition-all cursor-pointer ${
                      isActive
                        ? "border-primary/40 bg-primary/12"
                        : "glass-pill hover:border-primary/30"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-semibold text-text-main">{session.title}</p>
                        <p className="mt-0.5 truncate text-[11px] text-text-muted">{textValue(latestMessage?.content) || "Empty chat"}</p>
                      </div>
                      <span className="text-[10px] font-mono text-text-muted shrink-0">{formatRelativeTime(session.updatedAt)}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}

        {loadError ? (
          <div className="mt-3 rounded-2xl border border-rose-500/25 bg-rose-500/10 px-4 py-3 text-rose-600 dark:text-rose-300 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <AlertCircle className="size-4 shrink-0" />
              <p className="text-xs leading-relaxed break-words">{loadError}</p>
            </div>
            <button type="button" onClick={() => setLoadError("")} className="text-current/70 hover:text-current shrink-0">
              <X className="size-3.5" />
            </button>
          </div>
        ) : null}

        <div className="flex flex-1 flex-col min-h-0">
          <div className="flex-1 overflow-y-auto py-5 custom-scrollbar">
            {loadingData && currentMessages.length === 0 ? (
              <div className="max-w-3xl mx-auto space-y-4 pt-6">
                <Skeleton className="h-8 w-56 rounded-xl" />
                <Skeleton className="h-4 w-80 rounded-lg" />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-4">
                  <Skeleton className="h-24 rounded-2xl" />
                  <Skeleton className="h-24 rounded-2xl" />
                  <Skeleton className="h-24 rounded-2xl" />
                  <Skeleton className="h-24 rounded-2xl" />
                </div>
              </div>
            ) : currentMessages.length === 0 ? (
              <div className="flex min-h-[48vh] items-center justify-start px-1 sm:px-4">
                <div className="w-full max-w-2xl space-y-6">
                  <div className="space-y-2.5 text-left">
                    <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full glass-pill text-[11px] font-semibold text-primary">
                      <Sparkles className="size-3.5" />
                      <span>Playground</span>
                    </div>
                    <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-text-main">
                      Test any model live.
                    </h2>
                    <p className="text-xs sm:text-sm leading-relaxed text-text-muted max-w-lg">
                      Stream responses directly through your connected providers, attach vision images, and switch models seamlessly.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {STARTER_PROMPTS.map((item) => (
                      <button
                        key={item.title}
                        type="button"
                        onClick={() => setDraft(item.text)}
                        className="group rounded-2xl glass-card p-4 text-left hover:border-primary/40 hover:-translate-y-[1px] transition-all cursor-pointer"
                      >
                        <p className="text-xs font-semibold text-text-main group-hover:text-primary transition-colors">
                          {item.title}
                        </p>
                        <p className="text-[11px] text-text-muted mt-1 line-clamp-2 leading-relaxed">
                          {item.text}
                        </p>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : null}

            <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 sm:gap-5 px-1 sm:px-2">
              {currentMessages.map((message) => {
                const isUser = message.role === "user";
                const isAssistant = message.role === "assistant";
                const isStreaming = isAssistant && message.id === streamingMessageId && message.status === "streaming";
                const content = textValue(message.content) || (isAssistant ? streamingText : "");

                return (
                  <div key={message.id} className={`flex w-full ${isUser ? "justify-end" : "justify-start"}`}>
                    <div
                      className={`group relative min-w-0 max-w-[min(92%,44rem)] rounded-3xl px-4 sm:px-5 py-3.5 ${
                        isUser
                          ? "bg-primary/14 border border-primary/25 text-text-main shadow-2xs"
                          : "glass-card text-text-main"
                      }`}
                    >
                      <div className="mb-1.5 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className={`text-[11px] font-semibold ${isUser ? "text-primary" : "text-text-main"}`}>
                            {isUser ? "You" : activeModel?.name || "Assistant"}
                          </span>
                          {isStreaming && (
                            <span className="size-1.5 rounded-full bg-emerald-500 animate-ping" />
                          )}
                        </div>
                        {content && !isStreaming && (
                          <button
                            type="button"
                            onClick={() => handleCopyMessage(message)}
                            className="opacity-70 sm:opacity-0 sm:group-hover:opacity-100 inline-flex items-center gap-1 px-2 py-0.5 rounded-lg glass-pill text-[10px] text-text-muted hover:text-text-main transition-all cursor-pointer"
                            title="Copy message"
                          >
                            {copiedMsgId === message.id ? <Check className="size-3 text-emerald-500" /> : <Copy className="size-3" />}
                            <span>{copiedMsgId === message.id ? "Copied" : "Copy"}</span>
                          </button>
                        )}
                      </div>

                      {message.attachments?.length ? (
                        <div className="mb-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3 mt-2">
                          {message.attachments.map((attachment) => (
                            <a key={attachment.id} href={attachment.dataUrl} target="_blank" rel="noreferrer" className="overflow-hidden rounded-2xl border border-border/60 bg-black/10">
                              <img src={attachment.dataUrl} alt={attachment.name} className="h-28 w-full object-cover" loading="lazy" decoding="async" />
                            </a>
                          ))}
                        </div>
                      ) : null}

                      <div className="whitespace-pre-wrap break-words text-sm sm:text-[15px] leading-relaxed">
                        {content}
                        {isAssistant && isStreaming && !streamingText ? <span className="inline-block animate-pulse text-primary">▋</span> : null}
                      </div>
                    </div>
                  </div>
                );
              })}
              <div ref={messagesEndRef} />
            </div>
          </div>

          <div className="shrink-0 pt-2">
            {attachments.length > 0 ? (
              <div className="mx-auto mb-2.5 flex w-full max-w-3xl flex-wrap gap-2 px-1">
                {attachments.map((attachment) => (
                  <div key={attachment.id} className="flex items-center gap-2 rounded-full glass-pill px-3 py-1.5">
                    <span className="text-xs text-text-main max-w-[12rem] truncate">{attachment.name}</span>
                    <button type="button" onClick={() => removeAttachment(attachment.id)} className="text-text-muted hover:text-rose-500 transition-colors" aria-label="Remove attachment">
                      <X className="size-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            ) : null}

            <div className="mx-auto w-full max-w-3xl">
              <div className="rounded-3xl glass-modal p-3 sm:p-3.5 transition-all focus-within:border-primary/45 focus-within:shadow-[var(--shadow-warm)]">
                <textarea
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder={activeModel ? `Message ${activeModel.name}...` : "Select a model to start chatting..."}
                  rows={2}
                  className="w-full resize-none bg-transparent px-2 text-sm sm:text-[15px] leading-6 text-text-main outline-none placeholder:text-text-muted/60 custom-scrollbar max-h-[24vh] overflow-y-auto"
                />

                <div className="mt-2.5 pt-2 border-t border-border/50 flex items-center justify-between gap-3">
                  <div className="flex min-w-0 flex-1 items-center gap-2">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={!activeModel || loadingData}
                      className="shrink-0 inline-flex items-center gap-1.5 h-8 px-2.5 rounded-xl glass-pill text-text-muted hover:text-text-main hover:border-primary/35 transition-all cursor-pointer disabled:opacity-40"
                      title="Attach image"
                    >
                      <Paperclip className="size-3.5" />
                      <span className="hidden sm:inline text-xs font-medium">Image</span>
                    </button>
                    <input ref={fileInputRef} type="file" accept="image/*" multiple className="hidden" onChange={handleAttachFiles} />
                    <span className="text-[11px] font-mono text-text-muted truncate">
                      {activeModel ? activeModel.requestModel : "No model selected"}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {isSending ? (
                      <button
                        type="button"
                        onClick={handleStop}
                        className="h-9 px-3.5 rounded-xl border border-rose-500/30 bg-rose-500/12 text-rose-500 hover:bg-rose-500/20 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <Square className="size-3 fill-current" />
                        <span>Stop</span>
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={sendMessage}
                      disabled={!canSend}
                      className={`h-9 px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-all cursor-pointer ${
                        canSend
                          ? "bg-gradient-to-b from-brand-400 to-brand-600 text-white shadow-[0_4px_14px_-4px_rgba(229,106,74,0.55)] hover:brightness-105"
                          : "glass-pill text-text-muted/50 cursor-not-allowed"
                      }`}
                    >
                      <span>Send</span>
                      <ArrowUp className="size-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
