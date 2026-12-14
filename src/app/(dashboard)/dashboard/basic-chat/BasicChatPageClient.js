"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Menu,
  ChevronDown,
  ChevronRight,
  History,
  Plus,
  Trash2,
  Paperclip,
  Camera,
  Image as ImageIcon,
  ArrowUp,
  Square,
  Copy,
  Check,
  Pencil,
  RotateCcw,
  Search,
  Sparkles,
  X,
  AlertCircle,
  MessageSquare,
  Bot,
  FileText,
  FileCode,
  FileSpreadsheet,
  File as FileIcon,
  Globe,
  Link2,
  Activity,
  Calculator,
  Clock,
  Loader2,
  CheckCircle2,
  XCircle,
  Layers,
  FolderOpen,
  Wrench,
  Send,
  FilePlus2,
  Braces,
  Shapes,
  Download,
  Eye,
} from "lucide-react";
import { Badge, Skeleton, ThemeToggle } from "@/shared/components";
import ProviderIcon from "@/shared/components/ProviderIcon";
import { getModelsByProviderId } from "@/shared/constants/models";
import { isAnthropicCompatibleProvider, isOpenAICompatibleProvider } from "@/shared/constants/providers";
import { getProviderIconSrc, getCustomProviderFaviconSrc, CUSTOM_PROVIDER_FALLBACK_ICON } from "@/shared/utils/providerIcon";
import MarkdownContent from "./components/MarkdownContent";
import DocPreviewModal from "./components/DocPreviewModal";
import WorkspaceDrawer from "./components/WorkspaceDrawer";

const CHAT_STARTER_PROMPTS = [
  { title: "Test latency & streaming", text: "Reply with a short 3-bullet summary confirming you are online and ready." },
  { title: "Write clean TypeScript", text: "Write a clean TypeScript debounce hook with cleanup on unmount and explain how it works." },
  { title: "Analyze a document", text: "Attach a PDF, DOCX, CSV, or code file and ask me to summarize key points or audit bugs." },
  { title: "Compare architectures", text: "Compare SSE streaming vs WebSockets for LLM gateways using a clean Markdown table." },
];

const AGENT_STARTER_PROMPTS = [
  { title: "Audit live router & write report", text: "Check my live router status, providers, and usage today, then save a clean Markdown report named router-report.md and send it to me." },
  { title: "Search web & summarize", text: "Search the web for the latest Next.js release highlights and summarize the top 3 changes with source links." },
  { title: "Create SVG visual diagram", text: "Create a sleek modern architecture SVG diagram showing Client -> JakyRouter -> Multi-Provider LLM and send it as media." },
  { title: "Calculate & export CSV", text: "Calculate daily and monthly costs for 2.4M input tokens ($1.25/M) and 680K output tokens ($5/M), then save cost-breakdown.csv to workspace." },
];

const STORAGE_KEYS = {
  sessions: "basic-chat.sessions",
  activeSessionId: "basic-chat.activeSessionId",
  activeProviderId: "basic-chat.activeProviderId",
  draft: "basic-chat.draft",
  mode: "basic-chat.mode",
};

const ACCEPTED_DOC_TYPES = ".pdf,.docx,.txt,.md,.markdown,.csv,.tsv,.json,.xml,.yaml,.yml,.html,.htm,.css,.js,.mjs,.cjs,.ts,.tsx,.jsx,.py,.go,.rs,.java,.c,.cpp,.h,.sh,.sql,.log,.ini,.toml,.env,.svg";

const CODE_EXTENSIONS = new Set(["js", "mjs", "cjs", "ts", "tsx", "jsx", "py", "go", "rs", "java", "c", "cpp", "h", "sh", "sql", "json", "xml", "yaml", "yml", "html", "htm", "css", "toml", "ini", "env", "svg"]);
const SHEET_EXTENSIONS = new Set(["csv", "tsv"]);
const EXTRACT_SERVER_EXTENSIONS = new Set(["pdf", "docx"]);

const AGENT_TOOLS_CATALOG = [
  {
    id: "web_search",
    label: "Web Search",
    desc: "Live internet search",
    icon: Globe,
    definition: {
      type: "function",
      function: {
        name: "web_search",
        description: "Search the live web for recent information, news, documentation, or facts.",
        parameters: {
          type: "object",
          properties: {
            query: { type: "string", description: "Search query string" },
            max_results: { type: "number", description: "Maximum results (1-8)" },
          },
          required: ["query"],
        },
      },
    },
  },
  {
    id: "web_fetch",
    label: "Web Fetch",
    desc: "Read public webpages",
    icon: Link2,
    definition: {
      type: "function",
      function: {
        name: "web_fetch",
        description: "Fetch and read the text content of a public http/https webpage or JSON endpoint.",
        parameters: {
          type: "object",
          properties: {
            url: { type: "string", description: "Full http or https URL to fetch" },
          },
          required: ["url"],
        },
      },
    },
  },
  {
    id: "router_status",
    label: "Router Status",
    desc: "Live gateway telemetry",
    icon: Activity,
    definition: {
      type: "function",
      function: {
        name: "router_status",
        description: "Inspect live JakyRouter gateway status: active providers, connections, combos, and today's request/token/cost stats.",
        parameters: {
          type: "object",
          properties: {},
        },
      },
    },
  },
  {
    id: "list_files",
    label: "List Files",
    desc: "Browse workspace files",
    icon: FolderOpen,
    definition: {
      type: "function",
      function: {
        name: "list_files",
        description: "List all files currently stored in the current session's Agent Workspace.",
        parameters: {
          type: "object",
          properties: {},
        },
      },
    },
  },
  {
    id: "read_file",
    label: "Read File",
    desc: "Read workspace file",
    icon: FileText,
    definition: {
      type: "function",
      function: {
        name: "read_file",
        description: "Read the text content of a file in the Agent Workspace.",
        parameters: {
          type: "object",
          properties: {
            path: { type: "string", description: "Relative file path in workspace, e.g. notes.md" },
          },
          required: ["path"],
        },
      },
    },
  },
  {
    id: "write_file",
    label: "Write File",
    desc: "Create & send docs/code",
    icon: FilePlus2,
    definition: {
      type: "function",
      function: {
        name: "write_file",
        description: "Create or overwrite a document, code, CSV, JSON, HTML, or Markdown file in the Agent Workspace. Set deliver=true to attach it directly in chat.",
        parameters: {
          type: "object",
          properties: {
            path: { type: "string", description: "Filename/path, e.g. report.md, data.csv, app.html" },
            content: { type: "string", description: "Full file content" },
            deliver: { type: "boolean", description: "Attach this file to the chat message (default true)" },
          },
          required: ["path", "content"],
        },
      },
    },
  },
  {
    id: "delete_file",
    label: "Delete File",
    desc: "Remove workspace file",
    icon: Trash2,
    definition: {
      type: "function",
      function: {
        name: "delete_file",
        description: "Delete a file from the Agent Workspace.",
        parameters: {
          type: "object",
          properties: {
            path: { type: "string", description: "Relative file path to remove" },
          },
          required: ["path"],
        },
      },
    },
  },
  {
    id: "send_file",
    label: "Send File",
    desc: "Deliver file/media to chat",
    icon: Send,
    definition: {
      type: "function",
      function: {
        name: "send_file",
        description: "Send an existing workspace document or image/media file directly into the chat response for user preview and download.",
        parameters: {
          type: "object",
          properties: {
            path: { type: "string", description: "Relative file path in workspace" },
            caption: { type: "string", description: "Optional short caption" },
          },
          required: ["path"],
        },
      },
    },
  },
  {
    id: "generate_svg",
    label: "Generate SVG",
    desc: "Create diagrams & visuals",
    icon: Shapes,
    definition: {
      type: "function",
      function: {
        name: "generate_svg",
        description: "Generate a clean standalone SVG visual diagram, chart, or illustration, save it to workspace, and deliver it inline in chat.",
        parameters: {
          type: "object",
          properties: {
            filename: { type: "string", description: "Filename ending in .svg, e.g. architecture.svg" },
            svg: { type: "string", description: "Complete valid <svg xmlns='http://www.w3.org/2000/svg' viewBox='...'>...</svg> markup" },
            caption: { type: "string", description: "Optional caption" },
          },
          required: ["filename", "svg"],
        },
      },
    },
  },
  {
    id: "transform_data",
    label: "Data Parser",
    desc: "Inspect JSON / CSV data",
    icon: Braces,
    definition: {
      type: "function",
      function: {
        name: "transform_data",
        description: "Parse and summarize structured JSON or CSV text.",
        parameters: {
          type: "object",
          properties: {
            format: { type: "string", enum: ["json", "csv"] },
            data: { type: "string", description: "Raw JSON or CSV text" },
          },
          required: ["format", "data"],
        },
      },
    },
  },
  {
    id: "calculator",
    label: "Calculator",
    desc: "Exact math evaluator",
    icon: Calculator,
    definition: {
      type: "function",
      function: {
        name: "calculator",
        description: "Evaluate an exact mathematical expression (supports +, -, *, /, ^, parentheses, and Math.* functions).",
        parameters: {
          type: "object",
          properties: {
            expression: { type: "string", description: "Math expression to evaluate" },
          },
          required: ["expression"],
        },
      },
    },
  },
  {
    id: "current_time",
    label: "Clock",
    desc: "Current UTC/ISO time",
    icon: Clock,
    definition: {
      type: "function",
      function: {
        name: "current_time",
        description: "Get the exact current date and time in ISO/UTC format.",
        parameters: {
          type: "object",
          properties: {},
        },
      },
    },
  },
];

const MAX_AGENT_STEPS = 8;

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
    if (typeof value.error?.message === "string") return value.error.message;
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

function formatFileSize(bytes = 0) {
  const n = Number(bytes || 0);
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

function getFileExtension(name = "") {
  const idx = String(name).lastIndexOf(".");
  if (idx === -1) return "";
  return String(name).slice(idx + 1).toLowerCase();
}

function getDocumentIcon(ext = "") {
  if (SHEET_EXTENSIONS.has(ext)) return FileSpreadsheet;
  if (CODE_EXTENSIONS.has(ext)) return FileCode;
  if (["pdf", "docx", "doc", "md", "markdown", "txt", "log"].includes(ext)) return FileText;
  return FileIcon;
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

function makeSessionTitle(text = "", attachments = []) {
  const normalized = textValue(text).replace(/\s+/g, " ").trim();
  if (normalized) {
    return normalized.length > 52 ? `${normalized.slice(0, 52).trimEnd()}…` : normalized;
  }
  if (attachments.length > 0) {
    const first = attachments[0];
    return first.kind === "image" ? "Image analysis" : makeSessionTitle(first.name || "Document");
  }
  return "New chat";
}

function buildUserContent(message) {
  const text = textValue(message.content).trim();
  const attachments = Array.isArray(message.attachments) ? message.attachments : [];

  if (attachments.length === 0) return text;

  const docBlocks = [];
  const imageParts = [];

  for (const attachment of attachments) {
    if (attachment?.kind === "image" && attachment?.dataUrl) {
      imageParts.push({ type: "image_url", image_url: { url: attachment.dataUrl } });
    } else if (attachment?.kind === "document") {
      const ext = attachment.ext || getFileExtension(attachment.name);
      const docBody = attachment.extractedText || attachment.note || "[Empty document]";
      docBlocks.push(
        `[Attached Document: ${attachment.name} (${ext.toUpperCase() || "FILE"}, ${formatFileSize(attachment.size)})]\n\`\`\`${ext || "text"}\n${docBody}\n\`\`\``
      );
    }
  }

  const combinedText = [text, ...docBlocks].filter(Boolean).join("\n\n");

  if (imageParts.length === 0) {
    return combinedText || "Please analyze the attached file.";
  }

  const content = [];
  if (combinedText) {
    content.push({ type: "text", text: combinedText });
  }
  content.push(...imageParts);
  return content;
}

function readAssistantText(chunk) {
  if (!chunk || typeof chunk !== "object") return "";
  const choice = chunk.choices?.[0];
  const delta = choice?.delta || {};
  const pieces = [delta.content, choice?.message?.content, chunk.output_text, chunk.text]
    .map((v) => (typeof v === "string" ? v : ""))
    .filter(Boolean);
  return pieces[0] || "";
}

function mergeToolCallDeltas(acc, deltaCalls) {
  if (!Array.isArray(deltaCalls)) return;
  for (const tc of deltaCalls) {
    const idx = typeof tc.index === "number" ? tc.index : acc.length;
    if (!acc[idx]) {
      acc[idx] = {
        id: tc.id || `call_${createId().slice(0, 8)}`,
        type: tc.type || "function",
        function: {
          name: tc.function?.name || "",
          arguments: tc.function?.arguments || "",
        },
      };
    } else {
      if (tc.id) acc[idx].id = tc.id;
      if (tc.function?.name) acc[idx].function.name += tc.function.name;
      if (tc.function?.arguments) acc[idx].function.arguments += tc.function.arguments;
    }
  }
}

function parseFallbackXmlToolCalls(text) {
  const calls = [];
  const regex = /<tool_call>\s*([\s\S]*?)\s*<\/tool_call>/gi;
  let match;
  while ((match = regex.exec(text)) !== null) {
    try {
      const parsed = JSON.parse(match[1]);
      if (parsed?.name) {
        calls.push({
          id: `call_${createId().slice(0, 8)}`,
          type: "function",
          function: {
            name: String(parsed.name),
            arguments: JSON.stringify(parsed.arguments || {}),
          },
        });
      }
    } catch {}
  }
  return calls;
}

function stripFallbackXmlToolCalls(text) {
  return String(text || "").replace(/<tool_call>[\s\S]*?<\/tool_call>/gi, "").trim();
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

function sanitizeSessionsForStorage(sessions) {
  return sessions.slice(0, 30).map((s) => ({
    ...s,
    messages: (s.messages || []).slice(-60).map((m) => ({
      ...m,
      attachments: (m.attachments || []).map((a) => ({
        id: a.id,
        kind: a.kind,
        name: a.name,
        ext: a.ext,
        type: a.type,
        size: a.size,
        dataUrl: a.kind === "image" && a.dataUrl && a.dataUrl.length < 180000 ? a.dataUrl : undefined,
        extractedText: a.extractedText ? a.extractedText.slice(0, 8000) : undefined,
      })),
      artifacts: (m.artifacts || []).map((art) => ({
        ...art,
        previewText: art.previewText ? art.previewText.slice(0, 10000) : undefined,
      })),
    })),
  }));
}

function getProviderLabel(connection, nodeMap) {
  const node = nodeMap?.get(connection?.provider);
  return node?.name || connection?.name || humanize(connection?.provider || connection?.id || "provider");
}

function normalizeStaticModel(model, connection, nodeMap) {
  if (!model?.id) return null;
  const node = nodeMap?.get(connection.provider);
  const prefix = node?.prefix || connection.provider;
  const requestModel = model.id.includes("/") ? model.id : `${prefix}/${model.id}`;
  return {
    id: `${connection.provider}::${requestModel}`,
    requestModel,
    name: model.name || model.id,
    providerId: connection.provider,
    providerName: getProviderLabel(connection, nodeMap),
    baseUrl: node?.baseUrl || "",
    source: "static",
  };
}

function normalizeLiveModel(model, connection, nodeMap) {
  const rawId = typeof model === "string" ? model : model?.id || model?.name || model?.model || "";
  if (!rawId) return null;

  const displayName = typeof model === "string"
    ? model
    : model?.name || model?.displayName || rawId;

  const node = nodeMap?.get(connection.provider);
  const prefix = node?.prefix || connection.provider;
  const requestModel = rawId.includes("/") ? rawId : `${prefix}/${rawId}`;

  return {
    id: `${connection.provider}::${requestModel}`,
    requestModel,
    name: displayName,
    providerId: connection.provider,
    providerName: getProviderLabel(connection, nodeMap),
    baseUrl: node?.baseUrl || "",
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

function getToolMeta(name) {
  return AGENT_TOOLS_CATALOG.find((t) => t.id === name) || {
    id: name,
    label: humanize(name),
    icon: Bot,
  };
}

function AgentStepsList({ steps = [] }) {
  const [expandedIds, setExpandedIds] = useState({});
  if (!steps.length) return null;

  const toggleStep = (id) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div className="mb-3 space-y-1.5">
      {steps.map((step) => {
        const meta = getToolMeta(step.name);
        const ToolIcon = meta.icon;
        const isOpen = !!expandedIds[step.id];
        const argSummary = step.arguments && Object.keys(step.arguments).length > 0
          ? Object.values(step.arguments)
              .map((v) => String(v))
              .join(" · ")
              .slice(0, 90)
          : "";

        return (
          <div key={step.id} className="rounded-2xl bg-black/[0.03] dark:bg-white/[0.04] border border-border/45 overflow-hidden backdrop-blur-md">
            <button
              type="button"
              onClick={() => toggleStep(step.id)}
              className="w-full flex items-center justify-between gap-2.5 px-3 py-2 text-left hover:bg-black/[0.025] dark:hover:bg-white/[0.03] transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-2 min-w-0 flex-1">
                {step.status === "running" ? (
                  <Loader2 className="size-3.5 text-primary animate-spin shrink-0" />
                ) : step.status === "error" ? (
                  <XCircle className="size-3.5 text-rose-500 shrink-0" />
                ) : (
                  <CheckCircle2 className="size-3.5 text-emerald-500 shrink-0" />
                )}
                <ToolIcon className="size-3.5 text-text-muted shrink-0" />
                <span className="text-[11px] font-semibold text-text-main shrink-0">{meta.label}</span>
                {argSummary && (
                  <span className="text-[11px] font-mono text-text-muted truncate">{argSummary}</span>
                )}
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {typeof step.durationMs === "number" && (
                  <span className="text-[10px] font-mono text-text-muted tabular-nums">{step.durationMs}ms</span>
                )}
                <ChevronRight className={`size-3.5 text-text-muted transition-transform ${isOpen ? "rotate-90" : ""}`} />
              </div>
            </button>
            {isOpen && (
              <div className="border-t border-border/40 px-3 py-2.5 space-y-2 bg-black/[0.02] dark:bg-black/25">
                {step.arguments && Object.keys(step.arguments).length > 0 && (
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-text-muted mb-1">Input</p>
                    <pre className="text-[11px] font-mono text-text-main whitespace-pre-wrap break-all max-h-32 overflow-y-auto custom-scrollbar">
                      {JSON.stringify(step.arguments, null, 2)}
                    </pre>
                  </div>
                )}
                {step.output !== undefined && (
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-text-muted mb-1">Output</p>
                    <pre className="text-[11px] font-mono text-text-muted whitespace-pre-wrap break-words max-h-48 overflow-y-auto custom-scrollbar">
                      {typeof step.output === "string" ? step.output : JSON.stringify(step.output, null, 2)}
                    </pre>
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

export default function BasicChatPageClient() {
  const [providerGroups, setProviderGroups] = useState([]);
  const [loadingData, setLoadingData] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [mode, setMode] = useState(() => {
    if (typeof window === "undefined") return "chat";
    return globalThis.localStorage.getItem(STORAGE_KEYS.mode) === "agent" ? "agent" : "chat";
  });
  const [enabledTools, setEnabledTools] = useState(() =>
    AGENT_TOOLS_CATALOG.reduce((acc, t) => ({ ...acc, [t.id]: true }), {})
  );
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
  const [isDragging, setIsDragging] = useState(false);
  const [previewDoc, setPreviewDoc] = useState(null);
  const [isSending, setIsSending] = useState(false);
  const [streamingMessageId, setStreamingMessageId] = useState("");
  const [streamingText, setStreamingText] = useState("");
  const [isHydrated, setIsHydrated] = useState(false);

  const [modelMenuOpen, setModelMenuOpen] = useState(false);
  const [modelSearch, setModelSearch] = useState("");
  const [sessionsDrawerOpen, setSessionsDrawerOpen] = useState(false);
  const [sessionSearch, setSessionSearch] = useState("");
  const [renamingSessionId, setRenamingSessionId] = useState("");
  const [renameText, setRenameText] = useState("");

  const [attachMenuOpen, setAttachMenuOpen] = useState(false);
  const [modeMenuOpen, setModeMenuOpen] = useState(false);
  const [toolsMenuOpen, setToolsMenuOpen] = useState(false);

  const [editingMsgId, setEditingMsgId] = useState("");
  const [editingMsgText, setEditingMsgText] = useState("");
  const [copiedMsgId, setCopiedMsgId] = useState("");

  const [workspaceOpen, setWorkspaceOpen] = useState(false);
  const [workspaceFiles, setWorkspaceFiles] = useState([]);
  const [workspaceLoading, setWorkspaceLoading] = useState(false);

  const cameraInputRef = useRef(null);
  const imageInputRef = useRef(null);
  const docInputRef = useRef(null);
  const abortRef = useRef(null);
  const initializedRef = useRef(false);
  const messagesEndRef = useRef(null);
  const searchInputRef = useRef(null);
  const composerControlsRef = useRef(null);

  useEffect(() => {
    setIsHydrated(true);
  }, []);

  useEffect(() => {
    if (modelMenuOpen) {
      setTimeout(() => searchInputRef.current?.focus(), 40);
    }
  }, [modelMenuOpen]);

  const refreshWorkspace = useCallback(async (targetSessionId) => {
    const sid = targetSessionId || activeSessionId || "default";
    setWorkspaceLoading(true);
    try {
      const res = await fetch(`/api/dashboard/chat/workspace?sessionId=${encodeURIComponent(sid)}`, { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (res.ok && Array.isArray(data.files)) {
        setWorkspaceFiles(data.files);
      }
    } catch {
    } finally {
      setWorkspaceLoading(false);
    }
  }, [activeSessionId]);

  useEffect(() => {
    if (mode === "agent" && activeSessionId) {
      refreshWorkspace(activeSessionId);
    }
  }, [mode, activeSessionId, refreshWorkspace]);

  useEffect(() => {
    let cancelled = false;

    async function loadData() {
      setLoadingData(true);
      setLoadError("");

      try {
        const [providersRes, nodesRes, combosRes] = await Promise.all([
          fetch("/api/providers", { cache: "no-store" }),
          fetch("/api/provider-nodes", { cache: "no-store" }).catch(() => null),
          fetch("/api/combos", { cache: "no-store" }).catch(() => null),
        ]);
        const providersData = await providersRes.json().catch(() => ({}));
        const nodesData = nodesRes ? await nodesRes.json().catch(() => ({})) : {};
        const combosData = combosRes ? await combosRes.json().catch(() => ({})) : {};

        const nodeMap = new Map();
        for (const node of Array.isArray(nodesData.nodes) ? nodesData.nodes : []) {
          if (node?.id) nodeMap.set(node.id, node);
        }

        const connections = Array.isArray(providersData.connections)
          ? providersData.connections.filter((connection) => connection?.isActive !== false)
          : [];

        const providerMap = new Map();

        const activeCombos = (Array.isArray(combosData.combos) ? combosData.combos : []).filter(
          (cb) => cb?.name && Array.isArray(cb.models) && cb.models.length > 0
        );
        if (activeCombos.length > 0) {
          providerMap.set("__combos__", {
            providerId: "__combos__",
            providerName: "Combos",
            providerType: "combo",
            baseUrl: "",
            connections: [],
            models: activeCombos.map((cb) => ({
              id: `__combos__::${cb.name}`,
              requestModel: cb.name,
              name: cb.name,
              providerId: "__combos__",
              providerName: "Combos",
              baseUrl: "",
              source: "combo",
            })),
          });
        }

        for (const connection of connections) {
          const providerId = connection.provider || connection.id;
          const node = nodeMap.get(providerId);
          const providerName = getProviderLabel(connection, nodeMap);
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
              baseUrl: node?.baseUrl || "",
              connections: [],
              models: [],
            });
          }

          const group = providerMap.get(providerId);
          group.providerName = group.providerName || providerName;
          group.providerType = group.providerType || providerType;
          if (!group.baseUrl && node?.baseUrl) group.baseUrl = node.baseUrl;
          group.connections.push(connection);

          const staticModels = getModelsByProviderId(providerId)
            .map((model) => normalizeStaticModel(model, connection, nodeMap))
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
                .map((model) => normalizeLiveModel(model, connection, nodeMap))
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
          .sort((a, b) => {
            if (a.providerId === "__combos__") return -1;
            if (b.providerId === "__combos__") return 1;
            return a.providerName.localeCompare(b.providerName);
          });

        if (!cancelled) {
          setProviderGroups(normalized);
          if (normalized.length === 0) {
            setLoadError("No active providers or models connected yet.");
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
    const handleKey = (event) => {
      if (event.key === "Escape") {
        setModelMenuOpen(false);
        setSessionsDrawerOpen(false);
        setWorkspaceOpen(false);
        setAttachMenuOpen(false);
        setModeMenuOpen(false);
        setToolsMenuOpen(false);
        setPreviewDoc(null);
      }
    };
    const handleClickOutside = (event) => {
      if (composerControlsRef.current && !composerControlsRef.current.contains(event.target)) {
        setAttachMenuOpen(false);
        setModeMenuOpen(false);
        setToolsMenuOpen(false);
      }
    };

    document.addEventListener("keydown", handleKey);
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("keydown", handleKey);
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, []);

  const modelIndex = useMemo(() => {
    const map = new Map();
    for (const group of providerGroups) {
      for (const model of group.models) {
        map.set(model.id, {
          ...model,
          providerId: group.providerId,
          providerName: group.providerName,
          baseUrl: group.baseUrl || model.baseUrl || "",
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
  const filteredSessions = useMemo(() => {
    const q = sessionSearch.trim().toLowerCase();
    if (!q) return sessionItems;
    return sessionItems.filter((s) => s.title.toLowerCase().includes(q) || (s.modelName || "").toLowerCase().includes(q));
  }, [sessionItems, sessionSearch]);

  const hasPendingAttachments = attachments.some((a) => a.extracting);
  const canSend = !isSending && !hasPendingAttachments && !!activeModel && (draft.trim().length > 0 || attachments.length > 0);
  const enabledToolCount = useMemo(() => Object.values(enabledTools).filter(Boolean).length, [enabledTools]);

  useEffect(() => {
    if (!isHydrated) return;
    try {
      globalThis.localStorage.setItem(STORAGE_KEYS.sessions, JSON.stringify(sanitizeSessionsForStorage(sessions)));
      globalThis.localStorage.setItem(STORAGE_KEYS.activeSessionId, activeSessionId);
      globalThis.localStorage.setItem(STORAGE_KEYS.activeProviderId, activeProviderId);
      globalThis.localStorage.setItem(STORAGE_KEYS.draft, draft);
      globalThis.localStorage.setItem(STORAGE_KEYS.mode, mode);
    } catch {
    }
  }, [isHydrated, sessions, activeSessionId, activeProviderId, draft, mode]);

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
      mode,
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
  }, [isHydrated, loadingData, providerGroups, modelIndex, sessions, activeSessionId, activeProviderId, activeModelId, mode]);

  const updateSession = (sessionId, updater) => {
    setSessions((prev) => prev.map((session) => (session.id === sessionId ? updater(cloneSession(session)) : session)));
  };

  const ensureSessionForModel = (model) => {
    if (!model) return null;
    return {
      id: createId(),
      title: "New chat",
      mode,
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
    setEditingMsgId("");
    setSessionsDrawerOpen(false);
    setLoadError("");
    setWorkspaceFiles([]);
  };

  const handleSelectSession = (sessionId) => {
    const session = sessions.find((item) => item.id === sessionId);
    if (!session) return;
    setActiveSessionId(sessionId);
    setActiveProviderId(session.providerId || activeProviderId);
    setActiveModelId(session.modelId || activeModelId);
    if (session.mode === "chat" || session.mode === "agent") setMode(session.mode);
    setEditingMsgId("");
    setSessionsDrawerOpen(false);
  };

  const handleDeleteSession = (sessionId) => {
    const nextSessions = sessions.filter((session) => session.id !== sessionId);
    setSessions(nextSessions);
    if (sessionId === activeSessionId) {
      const fallback = nextSessions[0] || null;
      if (fallback) {
        setActiveSessionId(fallback.id);
        setActiveProviderId(fallback.providerId);
        setActiveModelId(fallback.modelId);
      } else {
        setActiveSessionId("");
        setWorkspaceFiles([]);
      }
    }
  };

  const handleSaveRename = (sessionId) => {
    const clean = renameText.trim();
    if (clean) {
      updateSession(sessionId, (s) => ({ ...s, title: clean }));
    }
    setRenamingSessionId("");
    setRenameText("");
  };

  const handleSelectModel = (modelId) => {
    const model = modelIndex.get(modelId);
    if (!model) return;

    const current = sessions.find((session) => session.id === activeSessionId);
    if (current) {
      setSessions((prev) => prev.map((item) => (item.id === current.id ? {
        ...item,
        providerId: model.providerId,
        providerName: model.providerName,
        modelId: model.id,
        modelName: model.name,
      } : item)));
    } else {
      const session = ensureSessionForModel(model);
      if (session) {
        setSessions((prev) => [session, ...prev]);
        setActiveSessionId(session.id);
      }
    }

    setActiveProviderId(model.providerId);
    setActiveModelId(model.id);
    setModelMenuOpen(false);
  };

  const mirrorFileToWorkspace = async (file, targetSessionId) => {
    if (mode !== "agent" || !targetSessionId) return;
    try {
      const fd = new FormData();
      fd.append("sessionId", targetSessionId);
      fd.append("file", file);
      await fetch("/api/dashboard/chat/workspace", { method: "POST", body: fd });
      refreshWorkspace(targetSessionId);
    } catch {}
  };

  const processFiles = async (fileList) => {
    const files = Array.from(fileList || []);
    if (files.length === 0) return;

    const sid = activeSessionId || "default";

    for (const file of files) {
      const id = createId();
      const isImage = file.type.startsWith("image/");
      const ext = getFileExtension(file.name);

      if (mode === "agent") {
        mirrorFileToWorkspace(file, sid);
      }

      if (isImage) {
        try {
          const dataUrl = await fileToDataUrl(file);
          setAttachments((prev) => [
            ...prev,
            {
              id,
              kind: "image",
              name: file.name,
              ext: ext || "img",
              type: file.type,
              size: file.size,
              dataUrl,
              extracting: false,
            },
          ]);
        } catch {
          setLoadError(`Failed to read image ${file.name}`);
        }
      } else {
        setAttachments((prev) => [
          ...prev,
          {
            id,
            kind: "document",
            name: file.name,
            ext: ext || "file",
            type: file.type || "text/plain",
            size: file.size,
            extractedText: "",
            note: "",
            extracting: true,
          },
        ]);

        try {
          let extractedText = "";
          let note = "";

          if (EXTRACT_SERVER_EXTENSIONS.has(ext) || file.type === "application/pdf") {
            const fd = new FormData();
            fd.append("file", file);
            const res = await fetch("/api/dashboard/chat/extract-file", {
              method: "POST",
              body: fd,
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(data.error || "Extraction failed");
            extractedText = data.text || "";
            note = data.note || "";
          } else {
            const rawText = await file.text();
            extractedText = rawText.length > 100000
              ? `${rawText.slice(0, 100000)}\n\n[Truncated at 100000 chars]`
              : rawText;
          }

          setAttachments((prev) =>
            prev.map((item) =>
              item.id === id
                ? { ...item, extractedText, note, extracting: false }
                : item
            )
          );
        } catch (err) {
          setAttachments((prev) => prev.filter((item) => item.id !== id));
          setLoadError(`Failed to attach ${file.name}: ${textValue(err?.message || err)}`);
        }
      }
    }
  };

  const handleFileInputChange = async (event) => {
    setAttachMenuOpen(false);
    await processFiles(event.target.files);
    event.target.value = "";
  };

  const handlePaste = async (event) => {
    const items = Array.from(event.clipboardData?.items || []);
    const pastedFiles = items
      .filter((item) => item.kind === "file")
      .map((item) => item.getAsFile())
      .filter(Boolean);
    if (pastedFiles.length > 0) {
      await processFiles(pastedFiles);
    }
  };

  const handleDrop = async (event) => {
    event.preventDefault();
    setIsDragging(false);
    if (event.dataTransfer?.files?.length) {
      await processFiles(event.dataTransfer.files);
    }
  };

  const removeAttachment = (attachmentId) => {
    setAttachments((prev) => prev.filter((attachment) => attachment.id !== attachmentId));
  };

  const handleStop = () => {
    abortRef.current?.abort();
  };

  const streamSingleTurn = async ({ modelId, messages, tools, signal, onTextDelta }) => {
    const payload = {
      model: modelId,
      messages,
      stream: true,
    };
    if (tools && tools.length > 0) {
      payload.tools = tools;
      payload.tool_choice = "auto";
    }

    const response = await fetch("/api/dashboard/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "text/event-stream",
      },
      body: JSON.stringify(payload),
      signal,
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => "");
      const parsedErr = safeParse(errorText, null);
      const msg = parsedErr
        ? textValue(parsedErr.error?.message || parsedErr.error || parsedErr.message)
        : errorText.slice(0, 300);
      throw new Error(msg || `Request failed (HTTP ${response.status})`);
    }

    const contentType = response.headers.get("content-type") || "";
    if (contentType.includes("application/json")) {
      const data = await response.json();
      if (data?.error) {
        throw new Error(textValue(data.error));
      }
      const msgObj = data?.choices?.[0]?.message || {};
      const text = textValue(msgObj.content || data?.output_text || "");
      if (text && onTextDelta) onTextDelta(text);
      const toolCalls = Array.isArray(msgObj.tool_calls) ? msgObj.tool_calls : [];
      return { text, toolCalls };
    }

    const reader = response.body?.getReader();
    if (!reader) {
      return { text: "", toolCalls: [] };
    }

    const decoder = new TextDecoder();
    let buffer = "";
    let fullText = "";
    const toolCallsAcc = [];

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() || "";

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;

        if (trimmed.startsWith("data:")) {
          const dataStr = trimmed.slice(5).trim();
          if (!dataStr || dataStr === "[DONE]") continue;
          const chunk = safeParse(dataStr, null);
          if (!chunk) continue;
          if (chunk.error) {
            throw new Error(textValue(chunk.error));
          }
          const deltaCalls = chunk.choices?.[0]?.delta?.tool_calls || chunk.choices?.[0]?.message?.tool_calls;
          if (deltaCalls) {
            mergeToolCallDeltas(toolCallsAcc, deltaCalls);
          }
          const piece = readAssistantText(chunk);
          if (piece) {
            fullText += piece;
            if (onTextDelta) onTextDelta(fullText);
          }
        } else if (trimmed.startsWith("{") && trimmed.endsWith("}")) {
          const obj = safeParse(trimmed, null);
          if (obj?.error) {
            throw new Error(textValue(obj.error));
          }
          const piece = readAssistantText(obj);
          if (piece) {
            fullText += piece;
            if (onTextDelta) onTextDelta(fullText);
          }
        }
      }
    }

    return {
      text: fullText,
      toolCalls: toolCallsAcc.filter((tc) => tc?.function?.name),
    };
  };

  const executeConversationTurn = async ({ sessionId, model, baseMessages, titleSeed, seedAttachments }) => {
    const assistantMessageId = createId();
    const isAgentMode = mode === "agent";
    const assistantMessage = {
      id: assistantMessageId,
      role: "assistant",
      mode,
      modelName: model.name,
      content: "",
      steps: [],
      artifacts: [],
      createdAt: new Date().toISOString(),
      status: "streaming",
    };

    const nextMessages = [...baseMessages, assistantMessage];
    setSessions((prev) => prev.map((item) => (item.id === sessionId ? {
      ...item,
      mode,
      providerId: model.providerId,
      providerName: model.providerName,
      modelId: model.id,
      modelName: model.name,
      messages: nextMessages,
      updatedAt: new Date().toISOString(),
      title: item.title === "New chat" ? makeSessionTitle(titleSeed, seedAttachments) : item.title,
    } : item)));

    setIsSending(true);
    setStreamingMessageId(assistantMessageId);
    setStreamingText("");
    abortRef.current?.abort();
    abortRef.current = new AbortController();

    const conversationMessages = baseMessages.map((message) => ({
      role: message.role,
      content: message.role === "user" ? buildUserContent(message) : textValue(message.content),
    }));

    const activeAgentTools = isAgentMode
      ? AGENT_TOOLS_CATALOG.filter((t) => enabledTools[t.id]).map((t) => t.definition)
      : [];

    const workingMessages = isAgentMode
      ? [
          {
            role: "system",
            content:
              "You are an autonomous AI Agent operating inside JakyRouter Playground with a dedicated workspace file manager. You have live tools to search the web, fetch webpages, inspect router status, read/write/delete/list workspace files, send documents or media directly to the chat, create SVG visual diagrams/charts, parse JSON/CSV data, compute math, and check current time. When creating reports, code exports, datasets, or diagrams, save them via write_file or generate_svg so the user receives previewable & downloadable files directly in chat. Format answers with clean rich Markdown.",
          },
          ...conversationMessages,
        ]
      : conversationMessages;

    const stepsList = [];
    const artifactsList = [];
    let finalAssistantText = "";

    const patchAssistant = (patch) => {
      updateSession(sessionId, (currentSession) => ({
        ...currentSession,
        messages: currentSession.messages.map((message) =>
          message.id === assistantMessageId ? { ...message, ...patch } : message
        ),
        updatedAt: new Date().toISOString(),
      }));
    };

    try {
      const maxTurns = isAgentMode && activeAgentTools.length > 0 ? MAX_AGENT_STEPS : 1;

      for (let stepIdx = 0; stepIdx < maxTurns; stepIdx++) {
        const turnResult = await streamSingleTurn({
          modelId: model.requestModel || model.id,
          messages: workingMessages,
          tools: activeAgentTools,
          signal: abortRef.current.signal,
          onTextDelta: (partial) => {
            const visible = isAgentMode ? stripFallbackXmlToolCalls(partial) : partial;
            finalAssistantText = visible;
            setStreamingText(visible);
            patchAssistant({
              content: visible,
              steps: [...stepsList],
              artifacts: [...artifactsList],
              status: "streaming",
            });
          },
        });

        let toolCalls = turnResult.toolCalls || [];
        if (isAgentMode && toolCalls.length === 0 && turnResult.text.includes("<tool_call>")) {
          toolCalls = parseFallbackXmlToolCalls(turnResult.text);
        }

        if (!isAgentMode || toolCalls.length === 0 || stepIdx === maxTurns - 1) {
          finalAssistantText = isAgentMode ? stripFallbackXmlToolCalls(turnResult.text) : turnResult.text;
          break;
        }

        workingMessages.push({
          role: "assistant",
          content: stripFallbackXmlToolCalls(turnResult.text) || null,
          tool_calls: toolCalls,
        });

        let workspaceDirty = false;
        for (const tc of toolCalls) {
          const toolName = tc.function?.name || "";
          const parsedArgs = safeParse(tc.function?.arguments || "{}", {});
          const stepRecord = {
            id: tc.id || createId(),
            name: toolName,
            arguments: parsedArgs,
            status: "running",
            output: undefined,
            durationMs: undefined,
          };
          stepsList.push(stepRecord);
          patchAssistant({
            content: finalAssistantText,
            steps: [...stepsList],
            artifacts: [...artifactsList],
            status: "streaming",
          });

          const started = Date.now();
          let toolOutput;
          let ok = true;
          try {
            const toolRes = await fetch("/api/dashboard/chat/agent-tool", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ name: toolName, arguments: parsedArgs, sessionId }),
              signal: abortRef.current.signal,
            });
            const toolData = await toolRes.json().catch(() => ({}));
            ok = toolRes.ok && toolData.ok !== false;
            toolOutput = toolData.result ?? toolData;
            if (toolData.artifact) {
              const existsIdx = artifactsList.findIndex((a) => a.path === toolData.artifact.path);
              if (existsIdx >= 0) artifactsList[existsIdx] = toolData.artifact;
              else artifactsList.push(toolData.artifact);
            }
            if (["write_file", "delete_file", "generate_svg"].includes(toolName)) {
              workspaceDirty = true;
            }
          } catch (toolErr) {
            if (toolErr.name === "AbortError") throw toolErr;
            ok = false;
            toolOutput = { error: textValue(toolErr?.message || toolErr) };
          }

          stepRecord.status = ok ? "done" : "error";
          stepRecord.output = toolOutput;
          stepRecord.durationMs = Date.now() - started;
          patchAssistant({
            content: finalAssistantText,
            steps: [...stepsList],
            artifacts: [...artifactsList],
            status: "streaming",
          });

          workingMessages.push({
            role: "tool",
            tool_call_id: tc.id || stepRecord.id,
            name: toolName,
            content: typeof toolOutput === "string" ? toolOutput : JSON.stringify(toolOutput),
          });
        }

        if (workspaceDirty) {
          refreshWorkspace(sessionId);
        }

        finalAssistantText = "";
        setStreamingText("");
      }

      patchAssistant({
        content: finalAssistantText || (artifactsList.length > 0 ? "Delivered file(s) below." : "(No response content)"),
        steps: [...stepsList],
        artifacts: [...artifactsList],
        status: "done",
      });
    } catch (error) {
      if (error.name !== "AbortError") {
        const errorText = textValue(error?.message || error);
        patchAssistant({
          content: finalAssistantText || `Error: ${errorText}`,
          steps: [...stepsList],
          artifacts: [...artifactsList],
          status: "error",
        });
        setLoadError(errorText || "Failed to send message.");
      } else {
        patchAssistant({
          content: finalAssistantText || "(Stopped)",
          steps: [...stepsList],
          artifacts: [...artifactsList],
          status: "done",
        });
      }
    } finally {
      setIsSending(false);
      setStreamingMessageId("");
      setStreamingText("");
      abortRef.current = null;
    }
  };

  const sendMessage = async () => {
    const model = activeModel || activeProviderGroup?.models?.[0] || null;
    if (!model) return;

    const userText = draft.trim();
    if (!userText && attachments.length === 0) return;

    setLoadError("");
    let sessionId = activeSessionId;
    let session = sessions.find((item) => item.id === sessionId);
    if (!session) {
      session = ensureSessionForModel(model);
      if (!session) return;
      sessionId = session.id;
      setSessions((prev) => [session, ...prev]);
      setActiveSessionId(sessionId);
    }

    const snapshotAttachments = attachments.map((attachment) => ({
      id: attachment.id,
      kind: attachment.kind,
      name: attachment.name,
      ext: attachment.ext,
      type: attachment.type,
      size: attachment.size,
      dataUrl: attachment.dataUrl,
      extractedText: attachment.extractedText,
      note: attachment.note,
    }));

    const userMessage = {
      id: createId(),
      role: "user",
      content: userText,
      attachments: snapshotAttachments,
      createdAt: new Date().toISOString(),
    };

    const baseMessages = [...(session.messages || []), userMessage];
    setDraft("");
    setAttachments([]);

    await executeConversationTurn({
      sessionId,
      model,
      baseMessages,
      titleSeed: userText,
      seedAttachments: snapshotAttachments,
    });
  };

  const handleStartEditMessage = (msg) => {
    if (isSending) return;
    setEditingMsgId(msg.id);
    setEditingMsgText(textValue(msg.content));
  };

  const handleSaveEditAndResend = async (msg) => {
    const model = activeModel || activeProviderGroup?.models?.[0] || null;
    if (!model || !currentSession) return;
    const trimmed = editingMsgText.trim();
    if (!trimmed && !(msg.attachments?.length)) return;

    const idx = currentMessages.findIndex((m) => m.id === msg.id);
    if (idx === -1) return;

    const updatedUserMsg = { ...msg, content: trimmed };
    const baseMessages = [...currentMessages.slice(0, idx), updatedUserMsg];
    setEditingMsgId("");
    setEditingMsgText("");
    setLoadError("");

    await executeConversationTurn({
      sessionId: currentSession.id,
      model,
      baseMessages,
      titleSeed: trimmed,
      seedAttachments: msg.attachments || [],
    });
  };

  const handleRegenerateMessage = async (msg) => {
    if (isSending) return;
    const model = activeModel || activeProviderGroup?.models?.[0] || null;
    if (!model || !currentSession) return;

    const idx = currentMessages.findIndex((m) => m.id === msg.id);
    if (idx <= 0) return;

    const baseMessages = currentMessages.slice(0, idx);
    const lastUser = [...baseMessages].reverse().find((m) => m.role === "user");
    setLoadError("");

    await executeConversationTurn({
      sessionId: currentSession.id,
      model,
      baseMessages,
      titleSeed: lastUser?.content || currentSession.title,
      seedAttachments: lastUser?.attachments || [],
    });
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

  const totalModelCount = useMemo(
    () => providerGroups.reduce((sum, g) => sum + g.models.length, 0),
    [providerGroups]
  );

  const modelLabel = activeModel ? activeModel.name : loadingData ? "Loading..." : "Select model";
  const modelSubLabel = activeModel ? activeModel.requestModel : "Choose connected model";
  const isCustomActive = Boolean(
    activeModel?.providerId &&
    (isOpenAICompatibleProvider(activeModel.providerId) || isAnthropicCompatibleProvider(activeModel.providerId))
  );
  const activeIconSrc = activeModel
    ? isCustomActive
      ? getCustomProviderFaviconSrc(activeModel.baseUrl)
      : activeModel.providerId === "__combos__"
        ? null
        : getProviderIconSrc(activeModel.providerId)
    : null;

  const starterPrompts = mode === "agent" ? AGENT_STARTER_PROMPTS : CHAT_STARTER_PROMPTS;

  return (
    <div
      className="relative flex-1 flex flex-col h-full min-h-0 min-w-0 overflow-hidden bg-bg/30 backdrop-blur-2xl"
      onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
      onDragLeave={(e) => { if (e.currentTarget === e.target) setIsDragging(false); }}
      onDrop={handleDrop}
    >
      {isDragging && (
        <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-primary/10 backdrop-blur-md">
          <div className="rounded-3xl glass-modal border-2 border-dashed border-primary px-8 py-6 text-center">
            <Paperclip className="size-8 text-primary mx-auto mb-2" />
            <p className="text-sm font-semibold text-text-main">Drop photos, images, or documents</p>
            <p className="text-xs text-text-muted mt-1">PNG, JPG, WEBP, PDF, DOCX, TXT, MD, CSV, JSON & code</p>
          </div>
        </div>
      )}

      <header className="sticky top-0 z-20 shrink-0 h-14 sm:h-16 px-3 sm:px-5 flex items-center justify-between gap-2 bg-bg/45 backdrop-blur-2xl border-b border-border/35">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent("jaky:open-sidebar"))}
            className="lg:hidden inline-flex items-center justify-center size-9 rounded-xl glass-pill text-text-muted hover:text-text-main shrink-0 cursor-pointer"
            aria-label="Open menu"
          >
            <Menu className="size-4.5" />
          </button>

          <button
            type="button"
            onClick={() => setModelMenuOpen(true)}
            className="flex min-w-0 max-w-[240px] sm:max-w-[320px] items-center gap-2.5 rounded-2xl px-2.5 sm:px-3 h-10 bg-black/[0.03] dark:bg-white/[0.04] hover:bg-black/[0.06] dark:hover:bg-white/[0.08] border border-transparent hover:border-border/50 text-left transition-all cursor-pointer"
          >
            <div className="size-6 rounded-lg flex items-center justify-center shrink-0 overflow-hidden bg-black/[0.04] dark:bg-white/[0.06]">
              {activeModel?.providerId === "__combos__" ? (
                <Layers className="size-3.5 text-primary" />
              ) : (
                <ProviderIcon
                  src={activeIconSrc}
                  fallbackSrc={isCustomActive ? CUSTOM_PROVIDER_FALLBACK_ICON : null}
                  alt={modelLabel}
                  size={18}
                  className="size-4.5 object-contain rounded"
                  fallbackText={(activeModel?.providerName || "AI").slice(0, 2).toUpperCase()}
                />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1 min-w-0">
                <span className="text-xs sm:text-sm font-semibold text-text-main truncate">{modelLabel}</span>
                <ChevronDown className="size-3.5 shrink-0 text-text-muted" />
              </div>
              <p className="hidden sm:block truncate text-[10px] font-mono text-text-muted leading-tight">{modelSubLabel}</p>
            </div>
          </button>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {mode === "agent" && (
            <button
              type="button"
              onClick={() => {
                setWorkspaceOpen(true);
                refreshWorkspace(activeSessionId);
              }}
              className={`inline-flex items-center justify-center gap-1.5 h-9 px-2.5 sm:px-3 rounded-xl border text-xs font-medium transition-all cursor-pointer ${
                workspaceOpen
                  ? "border-primary/40 bg-primary/12 text-primary"
                  : "glass-pill hover:border-primary/35 text-text-main"
              }`}
              title="Agent Workspace Files"
            >
              <FolderOpen className="size-4 text-primary" />
              <span className="hidden sm:inline">Files</span>
              {workspaceFiles.length > 0 && (
                <span className="px-1.5 py-0.2 rounded-full bg-primary/15 text-primary text-[10px] font-mono font-semibold">
                  {workspaceFiles.length}
                </span>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={handleNewChat}
            disabled={!activeModel}
            className="inline-flex items-center justify-center gap-1.5 h-9 px-2.5 sm:px-3 rounded-xl glass-pill hover:border-primary/35 text-xs font-medium text-text-main transition-all cursor-pointer disabled:opacity-45"
            title="New session"
          >
            <Plus className="size-4 text-primary" />
            <span className="hidden md:inline">New</span>
          </button>

          <button
            type="button"
            onClick={() => setSessionsDrawerOpen(true)}
            className="inline-flex items-center justify-center gap-1.5 h-9 px-2.5 sm:px-3 rounded-xl glass-pill hover:border-primary/35 text-xs font-medium text-text-main transition-all cursor-pointer"
            title="Sessions"
          >
            <History className="size-4" />
            <span className="hidden md:inline">Sessions</span>
            {sessionItems.length > 0 && (
              <span className="px-1.5 rounded-full bg-black/5 dark:bg-white/10 text-[10px] font-mono">
                {sessionItems.length}
              </span>
            )}
          </button>

          <ThemeToggle />
        </div>
      </header>

      {loadError ? (
        <div className="mx-auto mt-3 w-full max-w-3xl px-3 sm:px-6 shrink-0">
          <div className="rounded-2xl border border-rose-500/25 bg-rose-500/10 backdrop-blur-md px-4 py-2.5 text-rose-600 dark:text-rose-300 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <AlertCircle className="size-4 shrink-0" />
              <p className="text-xs leading-relaxed break-words">{loadError}</p>
            </div>
            <button type="button" onClick={() => setLoadError("")} className="text-current/70 hover:text-current shrink-0 cursor-pointer">
              <X className="size-3.5" />
            </button>
          </div>
        </div>
      ) : null}

      <div className="flex-1 overflow-y-auto custom-scrollbar">
        <div className="mx-auto w-full max-w-3xl px-3.5 sm:px-6 pt-6 pb-8">
          {loadingData && currentMessages.length === 0 ? (
            <div className="space-y-4 pt-8">
              <Skeleton className="h-8 w-52 rounded-xl" />
              <Skeleton className="h-4 w-72 rounded-lg" />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-4">
                <Skeleton className="h-24 rounded-2xl" />
                <Skeleton className="h-24 rounded-2xl" />
                <Skeleton className="h-24 rounded-2xl" />
                <Skeleton className="h-24 rounded-2xl" />
              </div>
            </div>
          ) : currentMessages.length === 0 ? (
            <div className="flex min-h-[54vh] items-center justify-start">
              <div className="w-full space-y-6">
                <div className="space-y-2.5 text-left">
                  <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full glass-pill text-[11px] font-semibold text-primary">
                    {mode === "agent" ? <Bot className="size-3.5" /> : <Sparkles className="size-3.5" />}
                    <span>{mode === "agent" ? "Agent Mode" : "Chat Mode"}</span>
                  </div>
                  <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-text-main">
                    {mode === "agent" ? "Research, build files & run tools." : "What would you like to build?"}
                  </h2>
                  <p className="text-xs sm:text-sm leading-relaxed text-text-muted max-w-lg">
                    {mode === "agent"
                      ? "Autonomous multi-step agent with live web search, webpage fetch, router telemetry, SVG visuals, and a per-session workspace file manager."
                      : "Stream directly through any connected provider or combo. Attach camera photos, images, or documents (PDF, DOCX, code, CSV)."}
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {starterPrompts.map((item) => (
                    <button
                      key={item.title}
                      type="button"
                      onClick={() => setDraft(item.text)}
                      className="group rounded-2xl bg-black/[0.025] dark:bg-white/[0.035] hover:bg-black/[0.045] dark:hover:bg-white/[0.06] border border-border/40 hover:border-primary/35 backdrop-blur-md p-4 text-left transition-all cursor-pointer"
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
          ) : (
            <div className="flex flex-col gap-6 sm:gap-7">
              {currentMessages.map((message) => {
                const isUser = message.role === "user";
                const isAssistant = message.role === "assistant";
                const isStreaming = isAssistant && message.id === streamingMessageId && message.status === "streaming";
                const content = textValue(message.content) || (isAssistant && isStreaming ? streamingText : "");
                const imageAttachments = (message.attachments || []).filter((a) => a.kind === "image" && a.dataUrl);
                const docAttachments = (message.attachments || []).filter((a) => a.kind === "document");
                const artifacts = Array.isArray(message.artifacts) ? message.artifacts : [];
                const isEditing = editingMsgId === message.id;

                if (isUser) {
                  return (
                    <div key={message.id} className="group flex flex-col items-end gap-1.5">
                      {imageAttachments.length > 0 && (
                        <div className="flex flex-wrap justify-end gap-2 max-w-[min(92%,38rem)]">
                          {imageAttachments.map((attachment) => (
                            <button
                              key={attachment.id}
                              type="button"
                              onClick={() => setPreviewDoc(attachment)}
                              className="group/img relative h-32 w-32 sm:h-40 sm:w-40 overflow-hidden rounded-2xl shadow-md cursor-pointer focus:outline-none"
                              title="Preview image"
                            >
                              <img
                                src={attachment.dataUrl}
                                alt="Attached preview"
                                className="h-full w-full object-cover transition-transform duration-200 group-hover/img:scale-105"
                                loading="lazy"
                              />
                            </button>
                          ))}
                        </div>
                      )}

                      {docAttachments.length > 0 && (
                        <div className="flex flex-wrap justify-end gap-2 max-w-[min(92%,38rem)]">
                          {docAttachments.map((doc) => {
                            const DocIcon = getDocumentIcon(doc.ext);
                            return (
                              <button
                                key={doc.id}
                                type="button"
                                onClick={() => setPreviewDoc(doc)}
                                className="flex items-center gap-2.5 rounded-2xl bg-black/[0.04] dark:bg-white/[0.06] hover:bg-black/[0.07] dark:hover:bg-white/[0.1] backdrop-blur-md px-3 py-2 max-w-[240px] text-left transition-colors cursor-pointer"
                              >
                                <div className="size-8 rounded-xl bg-primary/14 text-primary flex items-center justify-center shrink-0">
                                  <DocIcon className="size-4" />
                                </div>
                                <div className="min-w-0 flex-1">
                                  <p className="text-xs font-medium text-text-main truncate">{doc.name}</p>
                                  <p className="text-[10px] font-mono text-text-muted uppercase">
                                    {(doc.ext || "DOC")} · {formatFileSize(doc.size)}
                                  </p>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {isEditing ? (
                        <div className="w-full max-w-[min(96%,40rem)] rounded-2xl glass-modal p-3 space-y-2.5">
                          <textarea
                            value={editingMsgText}
                            onChange={(e) => setEditingMsgText(e.target.value)}
                            rows={3}
                            className="w-full resize-none bg-transparent text-sm leading-6 text-text-main outline-none custom-scrollbar"
                            autoFocus
                          />
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => { setEditingMsgId(""); setEditingMsgText(""); }}
                              className="h-8 px-3 rounded-xl glass-pill text-xs text-text-muted hover:text-text-main cursor-pointer"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSaveEditAndResend(message)}
                              className="h-8 px-3.5 rounded-xl bg-primary text-white text-xs font-semibold cursor-pointer"
                            >
                              Save & Resend
                            </button>
                          </div>
                        </div>
                      ) : content ? (
                        <div className="max-w-[min(88%,38rem)] rounded-3xl rounded-tr-lg bg-primary/14 dark:bg-primary/20 backdrop-blur-md px-4 py-2.5 text-sm sm:text-[15px] leading-relaxed text-text-main whitespace-pre-wrap break-words">
                          {content}
                        </div>
                      ) : null}

                      {!isEditing && (
                        <div className="flex items-center gap-1 pr-1 opacity-80 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                          {content && (
                            <button
                              type="button"
                              onClick={() => handleCopyMessage(message)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] text-text-muted hover:text-text-main hover:bg-black/[0.05] dark:hover:bg-white/[0.06] transition-colors cursor-pointer"
                              title="Copy message"
                            >
                              {copiedMsgId === message.id ? <Check className="size-3.5 text-emerald-500" /> : <Copy className="size-3.5" />}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleStartEditMessage(message)}
                            disabled={isSending}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] text-text-muted hover:text-text-main hover:bg-black/[0.05] dark:hover:bg-white/[0.06] transition-colors cursor-pointer disabled:opacity-40"
                            title="Edit & resend"
                          >
                            <Pencil className="size-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                }

                return (
                  <div key={message.id} className="group flex flex-col items-start gap-2 w-full min-w-0">
                    <div className="flex items-center gap-2">
                      <div className="size-6 rounded-lg bg-black/[0.04] dark:bg-white/[0.06] flex items-center justify-center shrink-0 overflow-hidden">
                        {activeModel?.providerId === "__combos__" ? (
                          <Layers className="size-3.5 text-primary" />
                        ) : (
                          <ProviderIcon
                            src={activeIconSrc}
                            fallbackSrc={isCustomActive ? CUSTOM_PROVIDER_FALLBACK_ICON : null}
                            alt={message.modelName || activeModel?.name || "AI"}
                            size={16}
                            className="size-4 object-contain"
                            fallbackText={(activeModel?.providerName || "AI").slice(0, 2).toUpperCase()}
                          />
                        )}
                      </div>
                      <span className="text-xs font-semibold text-text-main">
                        {message.modelName || activeModel?.name || "Assistant"}
                      </span>
                      {message.mode === "agent" && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-primary/12 text-primary text-[10px] font-semibold">
                          <Bot className="size-2.5" />
                          Agent
                        </span>
                      )}
                      {isStreaming && (
                        <span className="size-1.5 rounded-full bg-emerald-500 animate-ping" />
                      )}
                    </div>

                    <div className="w-full min-w-0 pl-0 sm:pl-8">
                      {Array.isArray(message.steps) && message.steps.length > 0 && (
                        <AgentStepsList steps={message.steps} />
                      )}

                      {content ? (
                        <MarkdownContent
                          content={content}
                          onImageClick={(src) => setPreviewDoc({ name: "Image", kind: "image", dataUrl: src, ext: "png" })}
                        />
                      ) : isStreaming ? (
                        <div className="inline-flex items-center gap-2 py-1 text-xs text-text-muted">
                          <Loader2 className="size-3.5 animate-spin text-primary" />
                          <span>{message.steps?.some((s) => s.status === "running") ? "Executing tool..." : "Thinking..."}</span>
                        </div>
                      ) : null}

                      {artifacts.length > 0 && (
                        <div className="mt-3.5 flex flex-wrap gap-2.5">
                          {artifacts.map((art) => {
                            if (art.kind === "image") {
                              return (
                                <div key={art.path} className="group/art relative overflow-hidden rounded-2xl border border-border/50 bg-white/80 dark:bg-zinc-900/70 max-w-sm shadow-sm">
                                  <button
                                    type="button"
                                    onClick={() => setPreviewDoc(art)}
                                    className="block w-full cursor-pointer"
                                  >
                                    <img
                                      src={art.url}
                                      alt={art.name}
                                      className="max-h-64 w-auto object-contain mx-auto p-1"
                                      loading="lazy"
                                    />
                                  </button>
                                  <div className="flex items-center justify-between gap-2 px-3 py-1.5 border-t border-border/40 bg-black/[0.03] dark:bg-white/[0.03]">
                                    <span className="text-[11px] font-mono text-text-muted truncate">{art.name}</span>
                                    <div className="flex items-center gap-1 shrink-0">
                                      <button
                                        type="button"
                                        onClick={() => setPreviewDoc(art)}
                                        className="p-1 rounded-lg text-text-muted hover:text-text-main cursor-pointer"
                                        title="Preview"
                                      >
                                        <Eye className="size-3.5" />
                                      </button>
                                      <a
                                        href={art.downloadUrl}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="p-1 rounded-lg text-text-muted hover:text-primary"
                                        title="Download"
                                      >
                                        <Download className="size-3.5" />
                                      </a>
                                    </div>
                                  </div>
                                </div>
                              );
                            }

                            const ArtIcon = getDocumentIcon(art.ext);
                            return (
                              <div
                                key={art.path}
                                className="flex items-center gap-2.5 rounded-2xl bg-black/[0.035] dark:bg-white/[0.045] border border-border/50 backdrop-blur-md pl-3 pr-2 py-2 max-w-[280px]"
                              >
                                <button
                                  type="button"
                                  onClick={() => setPreviewDoc(art)}
                                  className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                                >
                                  <div className="size-9 rounded-xl bg-primary/12 text-primary flex items-center justify-center shrink-0">
                                    <ArtIcon className="size-4.5" />
                                  </div>
                                  <div className="min-w-0 flex-1">
                                    <p className="text-xs font-semibold text-text-main truncate">{art.name}</p>
                                    <p className="text-[10px] font-mono text-text-muted uppercase">
                                      {(art.ext || "DOC")} · {formatFileSize(art.size)}
                                    </p>
                                  </div>
                                </button>
                                <div className="flex items-center gap-0.5 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => setPreviewDoc(art)}
                                    className="size-7 rounded-lg text-text-muted hover:text-text-main hover:bg-black/[0.05] dark:hover:bg-white/[0.06] flex items-center justify-center cursor-pointer"
                                    title="Preview document"
                                  >
                                    <Eye className="size-3.5" />
                                  </button>
                                  <a
                                    href={art.downloadUrl}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="size-7 rounded-lg text-text-muted hover:text-primary hover:bg-black/[0.05] dark:hover:bg-white/[0.06] flex items-center justify-center"
                                    title="Download file"
                                  >
                                    <Download className="size-3.5" />
                                  </a>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {!isStreaming && (
                        <div className="mt-2.5 flex items-center gap-1 opacity-85 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                          {content && (
                            <button
                              type="button"
                              onClick={() => handleCopyMessage(message)}
                              className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg text-[11px] text-text-muted hover:text-text-main hover:bg-black/[0.05] dark:hover:bg-white/[0.06] transition-colors cursor-pointer"
                              title="Copy response"
                            >
                              {copiedMsgId === message.id ? <Check className="size-3.5 text-emerald-500" /> : <Copy className="size-3.5" />}
                              <span>{copiedMsgId === message.id ? "Copied" : "Copy"}</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleRegenerateMessage(message)}
                            disabled={isSending}
                            className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg text-[11px] text-text-muted hover:text-text-main hover:bg-black/[0.05] dark:hover:bg-white/[0.06] transition-colors cursor-pointer disabled:opacity-40"
                            title="Regenerate response"
                          >
                            <RotateCcw className="size-3.5" />
                            <span>Retry</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
              <div ref={messagesEndRef} />
            </div>
          )}
        </div>
      </div>

      <div className="shrink-0 px-3 sm:px-6 pb-3 sm:pb-5 pt-2 bg-gradient-to-t from-bg/70 via-bg/35 to-transparent backdrop-blur-xl">
        {attachments.length > 0 ? (
          <div className="mx-auto mb-2.5 flex w-full max-w-3xl flex-wrap items-end gap-2.5 px-1">
            {attachments.map((attachment) => {
              if (attachment.kind === "image" && attachment.dataUrl) {
                return (
                  <div key={attachment.id} className="relative group size-16 sm:size-18 rounded-2xl overflow-hidden shadow-md shrink-0">
                    <img
                      src={attachment.dataUrl}
                      alt="Preview"
                      className="size-full object-cover cursor-pointer"
                      onClick={() => setPreviewDoc(attachment)}
                    />
                    <button
                      type="button"
                      onClick={() => removeAttachment(attachment.id)}
                      className="absolute top-1 right-1 size-5 rounded-full bg-black/65 text-white hover:bg-rose-500 flex items-center justify-center transition-colors cursor-pointer"
                      aria-label="Remove image"
                    >
                      <X className="size-3" />
                    </button>
                  </div>
                );
              }

              const DocIcon = getDocumentIcon(attachment.ext);
              return (
                <div key={attachment.id} className="relative flex items-center gap-2.5 rounded-2xl bg-black/[0.04] dark:bg-white/[0.06] backdrop-blur-md pl-2.5 pr-8 py-2 max-w-[230px] shrink-0">
                  <button
                    type="button"
                    onClick={() => !attachment.extracting && setPreviewDoc(attachment)}
                    className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <div className="size-9 rounded-xl bg-primary/14 text-primary flex items-center justify-center shrink-0">
                      {attachment.extracting ? (
                        <Loader2 className="size-4 animate-spin" />
                      ) : (
                        <DocIcon className="size-4" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-medium text-text-main truncate">{attachment.name}</p>
                      <p className="text-[10px] font-mono text-text-muted uppercase">
                        {attachment.extracting
                          ? "Reading..."
                          : `${attachment.ext || "DOC"} · ${formatFileSize(attachment.size)}`}
                      </p>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => removeAttachment(attachment.id)}
                    className="absolute top-1.5 right-1.5 size-5 rounded-full bg-black/15 dark:bg-white/15 text-text-muted hover:text-rose-500 flex items-center justify-center transition-colors cursor-pointer"
                    aria-label="Remove document"
                  >
                    <X className="size-3" />
                  </button>
                </div>
              );
            })}
          </div>
        ) : null}

        <div className="mx-auto w-full max-w-3xl" ref={composerControlsRef}>
          <div className="relative rounded-3xl glass-modal p-3 sm:p-3.5 transition-all focus-within:border-primary/45 focus-within:shadow-[var(--shadow-warm)]">
            <textarea
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={handleKeyDown}
              onPaste={handlePaste}
              placeholder={
                activeModel
                  ? mode === "agent"
                    ? `Ask ${activeModel.name} agent to research, create files, or run tools...`
                    : `Message ${activeModel.name}...`
                  : "Select a model to start chatting..."
              }
              rows={2}
              className="w-full resize-none bg-transparent px-2 text-sm sm:text-[15px] leading-6 text-text-main outline-none placeholder:text-text-muted/60 custom-scrollbar max-h-[24vh] overflow-y-auto"
            />

            <input ref={cameraInputRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={handleFileInputChange} />
            <input ref={imageInputRef} type="file" accept="image/*" multiple className="hidden" onChange={handleFileInputChange} />
            <input ref={docInputRef} type="file" accept={ACCEPTED_DOC_TYPES} multiple className="hidden" onChange={handleFileInputChange} />

            <div className="mt-2 pt-2 border-t border-border/40 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => {
                      setAttachMenuOpen((v) => !v);
                      setModeMenuOpen(false);
                      setToolsMenuOpen(false);
                    }}
                    disabled={!activeModel || loadingData}
                    className={`inline-flex items-center justify-center size-9 rounded-xl border transition-all cursor-pointer disabled:opacity-40 ${
                      attachMenuOpen
                        ? "border-primary/40 bg-primary/12 text-primary"
                        : "glass-pill text-text-muted hover:text-text-main hover:border-primary/35"
                    }`}
                    title="Attach photo, image, or file"
                    aria-label="Attach photo, image, or file"
                  >
                    <Paperclip className="size-4" />
                  </button>

                  {attachMenuOpen && (
                    <div className="absolute left-0 bottom-[calc(100%+10px)] z-30 w-56 rounded-2xl glass-menu p-1.5 scale-in">
                      <button
                        type="button"
                        onClick={() => { setAttachMenuOpen(false); cameraInputRef.current?.click(); }}
                        className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-left text-xs font-medium text-text-main hover:bg-black/[0.05] dark:hover:bg-white/[0.06] transition-colors cursor-pointer"
                      >
                        <Camera className="size-4 text-primary shrink-0" />
                        <div>
                          <p className="font-semibold">Ambil Foto</p>
                          <p className="text-[10px] text-text-muted">Foto langsung dari kamera</p>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => { setAttachMenuOpen(false); imageInputRef.current?.click(); }}
                        className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-left text-xs font-medium text-text-main hover:bg-black/[0.05] dark:hover:bg-white/[0.06] transition-colors cursor-pointer"
                      >
                        <ImageIcon className="size-4 text-sky-500 shrink-0" />
                        <div>
                          <p className="font-semibold">Tambahkan Gambar</p>
                          <p className="text-[10px] text-text-muted">PNG, JPG, WEBP dari galeri</p>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => { setAttachMenuOpen(false); docInputRef.current?.click(); }}
                        className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-left text-xs font-medium text-text-main hover:bg-black/[0.05] dark:hover:bg-white/[0.06] transition-colors cursor-pointer"
                      >
                        <FileText className="size-4 text-emerald-500 shrink-0" />
                        <div>
                          <p className="font-semibold">Tambahkan File</p>
                          <p className="text-[10px] text-text-muted">PDF, DOCX, MD, CSV, JSON, kode</p>
                        </div>
                      </button>
                    </div>
                  )}
                </div>

                <div className="relative">
                  <button
                    type="button"
                    onClick={() => {
                      setModeMenuOpen((v) => !v);
                      setAttachMenuOpen(false);
                      setToolsMenuOpen(false);
                    }}
                    className={`inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border text-xs font-semibold transition-all cursor-pointer ${
                      mode === "agent"
                        ? "border-primary/35 bg-primary/10 text-primary"
                        : "glass-pill text-text-main hover:border-primary/35"
                    }`}
                  >
                    {mode === "agent" ? <Bot className="size-3.5" /> : <MessageSquare className="size-3.5" />}
                    <span>{mode === "agent" ? "Agent" : "Chat"}</span>
                    <ChevronDown className={`size-3.5 transition-transform ${modeMenuOpen ? "rotate-180" : ""}`} />
                  </button>

                  {modeMenuOpen && (
                    <div className="absolute left-0 bottom-[calc(100%+10px)] z-30 w-64 rounded-2xl glass-menu p-1.5 scale-in">
                      <button
                        type="button"
                        onClick={() => { setMode("chat"); setModeMenuOpen(false); }}
                        className={`w-full flex items-start gap-2.5 px-3 py-2.5 rounded-xl text-left transition-colors cursor-pointer ${
                          mode === "chat"
                            ? "bg-primary/12 text-primary"
                            : "text-text-main hover:bg-black/[0.05] dark:hover:bg-white/[0.06]"
                        }`}
                      >
                        <MessageSquare className="size-4 mt-0.5 shrink-0" />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between">
                            <p className="text-xs font-semibold">Chat Mode</p>
                            {mode === "chat" && <Check className="size-3.5" />}
                          </div>
                          <p className="text-[10px] text-text-muted mt-0.5">Direct fast streaming with vision & document context.</p>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => { setMode("agent"); setModeMenuOpen(false); }}
                        className={`w-full flex items-start gap-2.5 px-3 py-2.5 rounded-xl text-left transition-colors cursor-pointer mt-0.5 ${
                          mode === "agent"
                            ? "bg-primary/12 text-primary"
                            : "text-text-main hover:bg-black/[0.05] dark:hover:bg-white/[0.06]"
                        }`}
                      >
                        <Bot className="size-4 mt-0.5 shrink-0" />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between">
                            <p className="text-xs font-semibold">Agent Mode</p>
                            {mode === "agent" && <Check className="size-3.5" />}
                          </div>
                          <p className="text-[10px] text-text-muted mt-0.5">Multi-step tools, workspace files, SVG media & live search.</p>
                        </div>
                      </button>
                    </div>
                  )}
                </div>

                {mode === "agent" && (
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => {
                        setToolsMenuOpen((v) => !v);
                        setAttachMenuOpen(false);
                        setModeMenuOpen(false);
                      }}
                      className={`inline-flex items-center gap-1.5 h-9 px-2.5 sm:px-3 rounded-xl border text-xs font-medium transition-all cursor-pointer ${
                        toolsMenuOpen
                          ? "border-primary/40 bg-primary/12 text-primary"
                          : "glass-pill text-text-muted hover:text-text-main hover:border-primary/35"
                      }`}
                      title="Configure Agent tools"
                    >
                      <Wrench className="size-3.5" />
                      <span className="hidden sm:inline">Tools</span>
                      <span className="font-mono text-[10px] px-1.5 py-0.2 rounded-full bg-black/5 dark:bg-white/10">
                        {enabledToolCount}
                      </span>
                    </button>

                    {toolsMenuOpen && (
                      <div className="absolute left-0 sm:left-auto sm:right-0 bottom-[calc(100%+10px)] z-30 w-[min(320px,calc(100vw-2rem))] rounded-2xl glass-menu p-2 scale-in">
                        <div className="flex items-center justify-between px-2 py-1.5 mb-1 border-b border-border/45">
                          <span className="text-[11px] font-semibold uppercase tracking-wider text-text-muted">Agent Tools</span>
                          <span className="text-[10px] font-mono text-text-muted">{enabledToolCount}/{AGENT_TOOLS_CATALOG.length} active</span>
                        </div>
                        <div className="max-h-64 overflow-y-auto space-y-0.5 custom-scrollbar">
                          {AGENT_TOOLS_CATALOG.map((tool) => {
                            const Icon = tool.icon;
                            const active = !!enabledTools[tool.id];
                            return (
                              <button
                                key={tool.id}
                                type="button"
                                onClick={() => setEnabledTools((prev) => ({ ...prev, [tool.id]: !prev[tool.id] }))}
                                className="w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-xl text-left hover:bg-black/[0.04] dark:hover:bg-white/[0.05] transition-colors cursor-pointer"
                              >
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <Icon className={`size-3.5 shrink-0 ${active ? "text-primary" : "text-text-muted"}`} />
                                  <div className="min-w-0">
                                    <p className="text-xs font-medium text-text-main truncate">{tool.label}</p>
                                    <p className="text-[10px] text-text-muted truncate">{tool.desc}</p>
                                  </div>
                                </div>
                                <span
                                  className={`size-4 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                                    active ? "bg-primary border-primary text-white" : "border-border/80"
                                  }`}
                                >
                                  {active && <Check className="size-3" />}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {isSending ? (
                  <button
                    type="button"
                    onClick={handleStop}
                    aria-label="Stop generating"
                    title="Stop generating"
                    className="size-9 rounded-xl border border-rose-500/35 bg-rose-500/15 text-rose-500 hover:bg-rose-500/25 inline-flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <Square className="size-3.5 fill-current" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={sendMessage}
                    disabled={!canSend}
                    aria-label="Send message"
                    title="Send message"
                    className={`size-9 rounded-xl inline-flex items-center justify-center transition-all ${
                      canSend
                        ? "bg-gradient-to-b from-brand-400 to-brand-600 text-white shadow-[0_4px_14px_-4px_rgba(229,106,74,0.55)] hover:brightness-105 cursor-pointer"
                        : "glass-pill text-text-muted/45 cursor-not-allowed"
                    }`}
                  >
                    <ArrowUp className="size-4" />
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {modelMenuOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start sm:items-center justify-center p-3 sm:p-6 bg-black/40 backdrop-blur-sm fade-in"
          onClick={() => setModelMenuOpen(false)}
        >
          <div
            className="w-full max-w-2xl max-h-[82vh] flex flex-col overflow-hidden rounded-3xl glass-modal scale-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="border-b border-border/60 p-4 flex flex-col gap-3 shrink-0">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <p className="text-sm font-semibold text-text-main">Select Model</p>
                  <span className="px-2 py-0.5 rounded-full glass-pill text-[11px] font-mono text-text-muted">
                    {totalModelCount} available
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setModelMenuOpen(false)}
                  className="size-8 rounded-xl glass-pill text-text-muted hover:text-text-main flex items-center justify-center cursor-pointer"
                  aria-label="Close model picker"
                >
                  <X className="size-4" />
                </button>
              </div>
              <div className="relative">
                <Search className="size-4 text-text-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={modelSearch}
                  onChange={(e) => setModelSearch(e.target.value)}
                  placeholder="Search provider, combo, or model..."
                  className="w-full h-10 pl-10 pr-9 rounded-xl glass-input text-xs sm:text-sm text-text-main placeholder:text-text-muted/65 focus:outline-none"
                />
                {modelSearch && (
                  <button
                    type="button"
                    onClick={() => setModelSearch("")}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-main cursor-pointer"
                  >
                    <X className="size-4" />
                  </button>
                )}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3.5 custom-scrollbar">
              {filteredProviderGroups.length === 0 ? (
                <div className="py-12 text-center text-xs text-text-muted">No matching models found.</div>
              ) : filteredProviderGroups.map((group) => {
                const isCustomGroup = isOpenAICompatibleProvider(group.providerId) || isAnthropicCompatibleProvider(group.providerId);
                const groupIconSrc = group.providerId === "__combos__"
                  ? null
                  : isCustomGroup
                    ? getCustomProviderFaviconSrc(group.baseUrl)
                    : getProviderIconSrc(group.providerId);

                return (
                  <div key={group.providerId} className="rounded-2xl glass-subcard p-3.5">
                    <div className="flex items-center justify-between gap-2 mb-3 px-0.5">
                      <div className="flex items-center gap-2 min-w-0">
                        {group.providerId === "__combos__" ? (
                          <Layers className="size-4 text-primary shrink-0" />
                        ) : (
                          <ProviderIcon
                            src={groupIconSrc}
                            fallbackSrc={isCustomGroup ? CUSTOM_PROVIDER_FALLBACK_ICON : null}
                            alt={group.providerName}
                            size={18}
                            className="size-4.5 object-contain rounded shrink-0"
                            fallbackText={group.providerName.slice(0, 2).toUpperCase()}
                          />
                        )}
                        <p className="text-xs font-semibold text-text-main truncate">{group.providerName}</p>
                      </div>
                      <Badge size="sm" variant="default">{group.models.length}</Badge>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {group.models.map((model) => {
                        const isActive = model.id === activeModel?.id;
                        return (
                          <button
                            key={model.id}
                            type="button"
                            onClick={() => handleSelectModel(model.id)}
                            className={`rounded-xl border px-3.5 py-2.5 text-left transition-all cursor-pointer min-w-0 ${
                              isActive
                                ? "border-primary/50 bg-primary/12 text-text-main shadow-2xs"
                                : "glass-pill hover:border-primary/35 text-text-main"
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2 min-w-0">
                              <div className="min-w-0 flex-1">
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
        </div>
      )}

      {sessionsDrawerOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/35 backdrop-blur-xs fade-in"
          onClick={() => setSessionsDrawerOpen(false)}
        >
          <div
            className="w-full max-w-sm h-full flex flex-col glass-modal border-l border-border/60 rounded-none sm:rounded-l-3xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3.5 border-b border-border/60 flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2">
                <History className="size-4 text-primary" />
                <p className="text-sm font-semibold text-text-main">Sessions</p>
                <span className="px-2 py-0.5 rounded-full glass-pill text-[10px] font-mono text-text-muted">
                  {sessionItems.length}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleNewChat}
                  disabled={!activeModel}
                  className="inline-flex items-center gap-1 h-8 px-2.5 rounded-xl bg-primary text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  <Plus className="size-3.5" />
                  <span>New</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSessionsDrawerOpen(false)}
                  className="size-8 rounded-xl glass-pill text-text-muted hover:text-text-main flex items-center justify-center cursor-pointer"
                  aria-label="Close sessions"
                >
                  <X className="size-4" />
                </button>
              </div>
            </div>

            <div className="p-3 border-b border-border/45 shrink-0">
              <div className="relative">
                <Search className="size-3.5 text-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={sessionSearch}
                  onChange={(e) => setSessionSearch(e.target.value)}
                  placeholder="Search conversations..."
                  className="w-full h-9 pl-9 pr-3 rounded-xl glass-input text-xs text-text-main placeholder:text-text-muted/65 focus:outline-none"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-2 custom-scrollbar">
              {filteredSessions.length === 0 ? (
                <div className="py-12 text-center text-xs text-text-muted rounded-2xl border border-dashed border-border/60">
                  No conversations found.
                </div>
              ) : filteredSessions.map((session) => {
                const isActive = session.id === activeSessionId;
                const isRenaming = renamingSessionId === session.id;
                const latestMsg = [...(session.messages || [])].reverse().find((m) => m.role === "user") || session.messages?.[0];
                return (
                  <div
                    key={session.id}
                    className={`group rounded-2xl border p-3 transition-all ${
                      isActive
                        ? "border-primary/45 bg-primary/10"
                        : "glass-subcard hover:border-primary/30"
                    }`}
                  >
                    {isRenaming ? (
                      <form
                        onSubmit={(e) => { e.preventDefault(); handleSaveRename(session.id); }}
                        className="flex items-center gap-1.5"
                      >
                        <input
                          type="text"
                          value={renameText}
                          onChange={(e) => setRenameText(e.target.value)}
                          className="flex-1 h-8 px-2.5 rounded-lg glass-input text-xs text-text-main focus:outline-none"
                          autoFocus
                        />
                        <button type="submit" className="size-8 rounded-lg bg-primary text-white flex items-center justify-center cursor-pointer">
                          <Check className="size-3.5" />
                        </button>
                      </form>
                    ) : (
                      <div className="flex items-start gap-2">
                        <button
                          type="button"
                          onClick={() => handleSelectSession(session.id)}
                          className="min-w-0 flex-1 text-left cursor-pointer"
                        >
                          <div className="flex items-center gap-1.5">
                            {session.mode === "agent" ? (
                              <Bot className="size-3.5 text-primary shrink-0" />
                            ) : (
                              <MessageSquare className="size-3.5 text-text-muted shrink-0" />
                            )}
                            <p className="truncate text-xs font-semibold text-text-main">{session.title}</p>
                          </div>
                          <p className="mt-1 truncate text-[11px] text-text-muted">
                            {textValue(latestMsg?.content) || "Empty session"}
                          </p>
                          <div className="mt-1.5 flex items-center gap-2 text-[10px] font-mono text-text-muted">
                            <span className="truncate max-w-[140px]">{session.modelName || "Model"}</span>
                            <span>·</span>
                            <span>{formatRelativeTime(session.updatedAt)}</span>
                          </div>
                        </button>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => { setRenamingSessionId(session.id); setRenameText(session.title); }}
                            className="size-7 rounded-lg glass-pill text-text-muted hover:text-text-main flex items-center justify-center cursor-pointer"
                            title="Rename session"
                          >
                            <Pencil className="size-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteSession(session.id)}
                            className="size-7 rounded-lg bg-rose-500/10 text-rose-500 hover:bg-rose-500/20 flex items-center justify-center cursor-pointer"
                            title="Delete session"
                          >
                            <Trash2 className="size-3" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      <WorkspaceDrawer
        isOpen={workspaceOpen}
        sessionId={activeSessionId}
        files={workspaceFiles}
        loading={workspaceLoading}
        onClose={() => setWorkspaceOpen(false)}
        onRefresh={() => refreshWorkspace(activeSessionId)}
        onPreview={(file) => setPreviewDoc(file)}
        onAttachToChat={(file) => {
          setDraft((prev) => `${prev ? `${prev}\n` : ""}Please inspect workspace file \`${file.path}\`.`);
          setWorkspaceOpen(false);
        }}
      />

      <DocPreviewModal doc={previewDoc} onClose={() => setPreviewDoc(null)} />
    </div>
  );
}
