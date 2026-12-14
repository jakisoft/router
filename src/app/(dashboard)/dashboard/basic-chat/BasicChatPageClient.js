"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Menu,
  MoreVertical,
  ChevronDown,
  ChevronRight,
  ChevronLeft,
  History,
  Plus,
  Trash2,
  Paperclip,
  Camera,
  Image as ImageIcon,
  ArrowUp,
  ArrowDown,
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
  Loader2,
  CheckCircle2,
  XCircle,
  Layers,
  FolderOpen,
  Wrench,
  Download,
  Terminal,
  MonitorPlay,
  Wand2,
  ShieldAlert,
  ShieldCheck,
  Music,
  Film,
  Slash,
  Brain,
  SlidersHorizontal,
  Sun,
  Moon,
  ClipboardCheck,
  Globe,
  PanelRightOpen,
  CornerDownRight,
  Clock,
  WifiOff,
  Archive,
  ListChecks,
  MessageCircleQuestion,
} from "lucide-react";
import { Badge, Skeleton } from "@/shared/components";
import { useTheme } from "@/shared/hooks/useTheme";
import ProviderIcon from "@/shared/components/ProviderIcon";
import { getModelsByProviderId } from "@/shared/constants/models";
import { isAnthropicCompatibleProvider, isOpenAICompatibleProvider } from "@/shared/constants/providers";
import { getProviderIconSrc, getCustomProviderFaviconSrc, CUSTOM_PROVIDER_FALLBACK_ICON } from "@/shared/utils/providerIcon";
import { AGENT_TOOLS_CATALOG, CHAT_SAFE_TOOL_IDS, getToolMeta, formatNaturalToolStep } from "./agentToolsCatalog";
import MarkdownContent, { CustomCodeBlock } from "./components/MarkdownContent";
import WorkspacePanel from "./components/WorkspacePanel";
import { AskUserCard, PlanApprovalCard, LiveTaskTracker, CitationsCluster } from "./components/InteractiveCards";

const CHAT_STARTER_PROMPTS = [
  { title: "Deep web research", text: "/deep-research Bandingkan model AI terbaru saat ini lengkap dengan tabel dan sumber." },
  { title: "Interactive slide deck", text: "/slide-deck Buatkan presentasi 7 slide tentang arsitektur AI Gateway modern." },
  { title: "Analyze a document", text: "Attach a PDF, DOCX, XLSX, PPTX, ZIP, or code file to summarize or audit." },
  { title: "Fact-check a claim", text: "/fact-checker Cek fakta terbaru mengenai perkembangan standar WebGPU di browser modern." },
];

const AGENT_STARTER_PROMPTS = [
  { title: "Build & preview web app", text: "/frontend-studio Build a sleek interactive Pomodoro timer and deliver a live preview." },
  { title: "Plan & build feature", text: "Help me design and build a Node.js script to audit API endpoints — ask clarifying questions first." },
  { title: "Audit VPS & router", text: "/router-ops Check live router status and VPS health, then save ops-report.md." },
  { title: "Code & run tests", text: "/code-architect Write a rate-limiter module in Node.js with unit tests and run tests to verify." },
];

const ACCEPTED_MEDIA_TYPES = "image/*,audio/*,video/*";
const ACCEPTED_DOC_TYPES = ".pdf,.docx,.xlsx,.pptx,.zip,.txt,.md,.markdown,.csv,.tsv,.json,.xml,.yaml,.yml,.html,.htm,.css,.js,.mjs,.cjs,.ts,.tsx,.jsx,.py,.go,.rs,.java,.c,.cpp,.h,.sh,.sql,.log,.ini,.toml,.env,.svg";
const CODE_EXTENSIONS = new Set(["js", "mjs", "cjs", "ts", "tsx", "jsx", "py", "go", "rs", "java", "c", "cpp", "h", "sh", "sql", "json", "xml", "yaml", "yml", "html", "htm", "css", "toml", "ini", "env", "svg"]);
const SHEET_EXTENSIONS = new Set(["csv", "tsv", "xlsx"]);
const EXTRACT_SERVER_EXTENSIONS = new Set(["pdf", "docx", "xlsx", "pptx", "zip"]);
const UUID_V4_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const THINKING_OPTIONS = [
  { id: "auto", label: "Auto", desc: "Model decides reasoning depth" },
  { id: "high", label: "Extended", desc: "Deep multi-step thinking" },
  { id: "medium", label: "Balanced", desc: "Moderate reasoning budget" },
  { id: "low", label: "Fast", desc: "Minimal reasoning overhead" },
  { id: "off", label: "Direct", desc: "Skip verbose internal thinking" },
];

function createUuidV4() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function textValue(value) {
  if (typeof value === "string") return value;
  if (value == null) return "";
  if (Array.isArray(value)) return value.map(textValue).filter(Boolean).join(" ");
  if (typeof value === "object") {
    if (typeof value.message === "string") return value.message;
    if (typeof value.error === "string") return value.error;
    if (typeof value.error?.message === "string") return value.error.message;
    try { return JSON.stringify(value); } catch { return String(value); }
  }
  return String(value);
}

function humanize(value = "") {
  return String(value).replace(/[-_]/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()).trim() || "Unknown";
}

function formatFileSize(bytes = 0) {
  const n = Number(bytes || 0);
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

function formatCompactTokens(n = 0) {
  const num = Number(n || 0);
  if (num < 1000) return `${num}`;
  return `${(num / 1000).toFixed(1)}k`;
}

function getFileExtension(name = "") {
  const idx = String(name).lastIndexOf(".");
  return idx === -1 ? "" : String(name).slice(idx + 1).toLowerCase();
}

function getDocumentIcon(ext = "") {
  if (ext === "zip") return Archive;
  if (SHEET_EXTENSIONS.has(ext)) return FileSpreadsheet;
  if (CODE_EXTENSIONS.has(ext)) return FileCode;
  if (["pdf", "docx", "doc", "pptx", "md", "markdown", "txt", "log"].includes(ext)) return FileText;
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
  if (normalized) return normalized.length > 52 ? `${normalized.slice(0, 52).trimEnd()}…` : normalized;
  if (attachments.length > 0) {
    const first = attachments[0];
    return first.kind === "image" ? "Image analysis" : makeSessionTitle(first.name || "Attachment");
  }
  return "New chat";
}

async function fileToDataUrl(file) {
  return await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(reader.error || new Error("Failed to read file"));
    reader.readAsDataURL(file);
  });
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
  const displayName = typeof model === "string" ? model : model?.name || model?.displayName || rawId;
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
  for (const m of models) {
    if (m?.id && !map.has(m.id)) map.set(m.id, m);
  }
  return Array.from(map.values());
}

function formatStepDuration(ms) {
  if (typeof ms !== "number" || ms <= 0) return "";
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

function snapshotAssistantVersion(msg) {
  return {
    content: msg.content || "",
    blocks: Array.isArray(msg.blocks) ? msg.blocks : [],
    plan: Array.isArray(msg.plan) ? msg.plan : [],
    steps: Array.isArray(msg.steps) ? msg.steps : [],
    artifacts: Array.isArray(msg.artifacts) ? msg.artifacts : [],
    sources: Array.isArray(msg.sources) ? msg.sources : [],
    modelName: msg.modelName || "",
    createdAt: msg.createdAt || new Date().toISOString(),
  };
}

function ThinkingDisclosure({ block, isStreaming }) {
  const [open, setOpen] = useState(false);
  const active = isStreaming && !block?.done;
  const durLabel = block?.durationMs ? formatStepDuration(block.durationMs) : "";

  return (
    <div className="mb-2.5">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center gap-1.5 py-0.5 text-xs text-text-muted hover:text-text-main transition-colors cursor-pointer"
      >
        {active ? (
          <Loader2 className="size-3.5 text-primary animate-spin shrink-0" />
        ) : (
          <Brain className="size-3.5 text-text-muted/80 shrink-0" />
        )}
        <span className="font-medium">
          {active ? "Thinking..." : durLabel ? `Thought for ${durLabel}` : "Thought process"}
        </span>
        <ChevronRight className={`size-3.5 text-text-muted/70 transition-transform ${open ? "rotate-90" : ""}`} />
      </button>
      {open && (
        <div className="mt-1.5 ml-1.5 pl-3.5 border-l-2 border-border/60 text-xs leading-relaxed text-text-muted whitespace-pre-wrap break-words max-h-60 overflow-y-auto custom-scrollbar">
          {block?.content || ""}
        </div>
      )}
    </div>
  );
}

function ToolActivityThread({ steps = [], onOpenWorkspaceTarget, liveFilePaths }) {
  const [groupOpen, setGroupOpen] = useState(false);
  const [expandedIds, setExpandedIds] = useState({});
  if (!steps.length) return null;

  const runningStep = [...steps].reverse().find((s) => s.status === "running");
  const hasError = steps.some((s) => s.status === "error");
  const hasRejected = steps.some((s) => s.status === "rejected");
  const totalMs = steps.reduce((acc, s) => acc + (typeof s.durationMs === "number" ? s.durationMs : 0), 0);
  const activeStep = runningStep || steps[steps.length - 1];

  const workspaceChanges = [];
  const seenTargets = new Map();
  for (const s of steps) {
    if (!["write_file", "patch_file", "preview_web"].includes(s.name)) continue;
    const livePort = s.name === "preview_web" && s.arguments?.port ? Number.parseInt(String(s.arguments.port), 10) : null;
    const rawPath = s.output?.file?.path || s.arguments?.path || "";
    const key = livePort ? `port:${livePort}` : rawPath;
    if (!key) continue;
    const item = {
      key,
      toolName: s.name,
      path: rawPath,
      name: s.output?.file?.name || (rawPath ? rawPath.split("/").pop() : `localhost:${livePort}`),
      title: s.arguments?.title || "",
      ext: s.output?.file?.ext || getFileExtension(rawPath),
      size: s.output?.file?.size || 0,
      livePort,
      urlPath: s.arguments?.urlPath || "/",
      fileObj: s.output?.file || null,
      status: s.status,
    };
    if (seenTargets.has(key)) {
      workspaceChanges[seenTargets.get(key)] = item;
    } else {
      seenTargets.set(key, workspaceChanges.length);
      workspaceChanges.push(item);
    }
  }

  const summaryLabel = runningStep
    ? formatNaturalToolStep(runningStep)
    : steps.length === 1
      ? formatNaturalToolStep(activeStep)
      : `${steps.length} steps · ${formatNaturalToolStep(activeStep)}`;

  return (
    <div className="my-2.5 space-y-2">
      <button
        type="button"
        onClick={() => setGroupOpen((v) => !v)}
        className="group/tl inline-flex items-center gap-2 max-w-full py-1 text-left text-xs text-text-muted hover:text-text-main transition-colors cursor-pointer"
      >
        {runningStep ? (
          <Loader2 className="size-3.5 text-primary animate-spin shrink-0" />
        ) : hasError ? (
          <XCircle className="size-3.5 text-rose-500 shrink-0" />
        ) : hasRejected ? (
          <ShieldAlert className="size-3.5 text-amber-500 shrink-0" />
        ) : (
          <CheckCircle2 className="size-3.5 text-emerald-500/85 shrink-0" />
        )}
        <span className="truncate font-medium">{summaryLabel}</span>
        {totalMs > 0 && !runningStep && (
          <span className="text-[10.5px] font-mono text-text-muted/70 shrink-0 tabular-nums">{formatStepDuration(totalMs)}</span>
        )}
        <ChevronRight className={`size-3.5 text-text-muted/70 shrink-0 transition-transform ${groupOpen ? "rotate-90" : ""}`} />
      </button>

      {workspaceChanges.length === 1 && (() => {
        const ch = workspaceChanges[0];
        const isLive = Boolean(ch.livePort || !liveFilePaths || !ch.path || liveFilePaths.has(ch.path) || ch.status === "running");
        const isPreview = ch.toolName === "preview_web";
        const isEdit = ch.toolName === "patch_file";
        const BadgeIcon = isPreview ? MonitorPlay : getDocumentIcon(ch.ext);
        const badgeStyle = isPreview
          ? "bg-primary/14 text-primary"
          : isEdit
          ? "bg-amber-500/14 text-amber-500"
          : "bg-emerald-500/14 text-emerald-500";
        const tagText = ch.status === "running"
          ? (isPreview ? "Starting..." : isEdit ? "Editing..." : "Writing...")
          : !isLive
          ? "Deleted"
          : isPreview
          ? (ch.livePort ? `Live :${ch.livePort}` : "Preview")
          : isEdit
          ? "Edited"
          : "Created";
        return (
          <button
            type="button"
            disabled={!isLive || ch.status === "running"}
            onClick={() => onOpenWorkspaceTarget?.(ch)}
            className={`group/wf w-full sm:w-auto sm:min-w-[300px] sm:max-w-[440px] flex items-center gap-3 rounded-2xl glass-subcard px-3.5 py-2.5 text-left transition-all ${
              isLive && ch.status !== "running"
                ? "border-primary/25 hover:border-primary/55 hover:shadow-md cursor-pointer"
                : "opacity-60 cursor-default"
            }`}
          >
            <div className={`size-9 rounded-xl flex items-center justify-center shrink-0 ${badgeStyle}`}>
              {ch.status === "running" ? <Loader2 className="size-4 animate-spin" /> : <BadgeIcon className="size-4" />}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 min-w-0">
                <p className="text-xs font-semibold font-mono text-text-main truncate group-hover/wf:text-primary transition-colors">
                  {ch.title || ch.name}
                </p>
                <span className={`px-1.5 py-0.5 rounded-md text-[10px] font-semibold shrink-0 ${badgeStyle}`}>
                  {tagText}
                </span>
              </div>
              {ch.path && (
                <p className="text-[11px] font-mono text-text-muted truncate mt-0.5">
                  {ch.path}{ch.size ? ` · ${formatFileSize(ch.size)}` : ""}
                </p>
              )}
            </div>
            {isLive && ch.status !== "running" && (
              <span className="inline-flex items-center gap-1 h-7 px-2.5 rounded-lg bg-primary/12 text-primary group-hover/wf:bg-primary group-hover/wf:text-white text-[11px] font-semibold transition-colors shrink-0">
                <PanelRightOpen className="size-3" />
                <span>{isPreview ? "Preview" : "Code"}</span>
              </span>
            )}
          </button>
        );
      })()}

      {workspaceChanges.length > 1 && (
        <div className="w-full max-w-md rounded-2xl glass-subcard border border-primary/20 overflow-hidden">
          <div className="px-3.5 py-2 border-b border-border/45 flex items-center justify-between gap-2 bg-black/[0.02] dark:bg-white/[0.02]">
            <div className="flex items-center gap-2">
              <FolderOpen className="size-3.5 text-primary shrink-0" />
              <span className="text-xs font-semibold text-text-main">Workspace Files</span>
            </div>
            <span className="text-[10.5px] font-mono text-text-muted">{workspaceChanges.length} updated</span>
          </div>
          <div className="divide-y divide-border/35">
            {workspaceChanges.map((ch) => {
              const isLive = Boolean(ch.livePort || !liveFilePaths || !ch.path || liveFilePaths.has(ch.path) || ch.status === "running");
              const isPreview = ch.toolName === "preview_web";
              const isEdit = ch.toolName === "patch_file";
              const RowIcon = isPreview ? MonitorPlay : getDocumentIcon(ch.ext);
              const tagColor = isPreview ? "text-primary" : isEdit ? "text-amber-500" : "text-emerald-500";
              return (
                <button
                  key={ch.key}
                  type="button"
                  disabled={!isLive || ch.status === "running"}
                  onClick={() => onOpenWorkspaceTarget?.(ch)}
                  className={`group/row w-full flex items-center justify-between gap-2.5 px-3.5 py-2 text-left transition-colors ${
                    isLive && ch.status !== "running" ? "hover:bg-black/[0.03] dark:hover:bg-white/[0.04] cursor-pointer" : "opacity-55 cursor-default"
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    {ch.status === "running" ? (
                      <Loader2 className="size-3.5 text-primary animate-spin shrink-0" />
                    ) : (
                      <RowIcon className={`size-3.5 shrink-0 ${tagColor}`} />
                    )}
                    <span className="text-xs font-mono text-text-main truncate group-hover/row:text-primary transition-colors">
                      {ch.path || ch.title || ch.name}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className={`text-[10.5px] font-semibold ${!isLive ? "text-text-muted" : tagColor}`}>
                      {ch.status === "running" ? "Writing" : !isLive ? "Deleted" : isPreview ? (ch.livePort ? `:${ch.livePort}` : "Preview") : isEdit ? "Edited" : "Created"}
                    </span>
                    {isLive && ch.status !== "running" && (
                      <ChevronRight className="size-3.5 text-text-muted group-hover/row:text-primary transition-colors" />
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {groupOpen && (
        <div className="mt-1 ml-1.5 pl-3.5 border-l-2 border-border/55 space-y-1.5 max-h-80 overflow-y-auto custom-scrollbar">
          {steps.map((step, idx) => {
            const meta = getToolMeta(step.name);
            const ToolIcon = meta.icon;
            const isOpen = !!expandedIds[step.id];
            const naturalLine = formatNaturalToolStep(step);
            const isTerminalLike = step.name === "run_terminal" || step.name === "run_tests" || step.name === "run_code";
            const terminalText = isTerminalLike && step.output && typeof step.output === "object"
              ? [
                  step.output.command ? `$ ${step.output.command}` : "",
                  step.output.stdout || "",
                  step.output.stderr ? `[stderr]\n${step.output.stderr}` : "",
                ].filter(Boolean).join("\n")
              : null;

            return (
              <div key={step.id || idx} className="min-w-0">
                <button
                  type="button"
                  onClick={() => setExpandedIds((prev) => ({ ...prev, [step.id]: !prev[step.id] }))}
                  className="w-full flex items-center justify-between gap-2 py-1 px-1.5 -ml-1.5 rounded-lg text-left hover:bg-black/[0.03] dark:hover:bg-white/[0.04] transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    {step.status === "running" ? (
                      <Loader2 className="size-3 text-primary animate-spin shrink-0" />
                    ) : step.status === "rejected" ? (
                      <ShieldAlert className="size-3 text-amber-500 shrink-0" />
                    ) : step.status === "error" ? (
                      <XCircle className="size-3 text-rose-500 shrink-0" />
                    ) : (
                      <ToolIcon className="size-3 text-text-muted shrink-0" />
                    )}
                    <span className="text-[11.5px] font-medium text-text-main truncate">{naturalLine}</span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {step.status === "rejected" && <span className="text-[10px] font-semibold text-amber-500">Rejected</span>}
                    {isTerminalLike && typeof step.output?.exitCode === "number" && (
                      <span className={`text-[10px] font-mono px-1 rounded ${step.output.exitCode === 0 ? "bg-emerald-500/12 text-emerald-500" : "bg-rose-500/12 text-rose-500"}`}>
                        exit {step.output.exitCode}
                      </span>
                    )}
                    {typeof step.durationMs === "number" && (
                      <span className="text-[10px] font-mono text-text-muted/80 tabular-nums">{formatStepDuration(step.durationMs)}</span>
                    )}
                    <ChevronRight className={`size-3 text-text-muted/70 transition-transform ${isOpen ? "rotate-90" : ""}`} />
                  </div>
                </button>
                {isOpen && (
                  <div className="mt-1 mb-2 space-y-2 pl-5">
                    {step.arguments && Object.keys(step.arguments).length > 0 && (
                      <div>
                        <p className="text-[10px] font-semibold uppercase tracking-wider text-text-muted mb-1">Input</p>
                        <CustomCodeBlock
                          code={step.name === "run_terminal" && step.arguments.command ? step.arguments.command : step.name === "run_code" && step.arguments.code ? step.arguments.code : JSON.stringify(step.arguments, null, 2)}
                          lang={step.name === "run_terminal" ? "bash" : step.name === "run_code" ? (step.arguments.language || "javascript") : "json"}
                          compact
                          maxHeightClass="max-h-36"
                        />
                      </div>
                    )}
                    {step.output !== undefined && (
                      <div>
                        <p className="text-[10px] font-semibold uppercase tracking-wider text-text-muted mb-1">Output</p>
                        <CustomCodeBlock
                          code={terminalText || (typeof step.output === "string" ? step.output : JSON.stringify(step.output, null, 2))}
                          lang={terminalText ? "bash" : "json"}
                          compact
                          maxHeightClass="max-h-52"
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function BasicChatPageClient({ initialSessionId = "" }) {
  const router = useRouter();
  const { isDark, toggleTheme } = useTheme();

  const [providerGroups, setProviderGroups] = useState([]);
  const [loadingData, setLoadingData] = useState(true);
  const [loadingSession, setLoadingSession] = useState(Boolean(initialSessionId));
  const [loadError, setLoadError] = useState("");

  const [sessionId, setSessionId] = useState(() => (UUID_V4_RE.test(initialSessionId) ? initialSessionId.toLowerCase() : ""));
  const [sessionMeta, setSessionMeta] = useState({ title: "New chat" });
  const [messages, setMessages] = useState([]);
  const [sessionList, setSessionList] = useState([]);
  const [sessionPlan, setSessionPlan] = useState([]);

  const [mode, setMode] = useState("chat");
  const [planMode, setPlanMode] = useState(false);
  const [chatWebSearch, setChatWebSearch] = useState(true);
  const [toolSearch, setToolSearch] = useState("");
  const [toolCategory, setToolCategory] = useState("all");
  const [thinkingEffort, setThinkingEffort] = useState("auto");
  const [activeProviderId, setActiveProviderId] = useState("");
  const [activeModelId, setActiveModelId] = useState("");

  const [draft, setDraft] = useState("");
  const [attachments, setAttachments] = useState([]);
  const [isDragging, setIsDragging] = useState(false);
  const [lightboxImage, setLightboxImage] = useState(null);
  const [activeArtifact, setActiveArtifact] = useState(null);
  const [customArtifacts, setCustomArtifacts] = useState([]);

  const [activeRunId, setActiveRunId] = useState("");
  const [streamingMessageId, setStreamingMessageId] = useState("");
  const [pendingApproval, setPendingApproval] = useState(null);
  const [pendingQuestion, setPendingQuestion] = useState(null);
  const [pendingPlanApproval, setPendingPlanApproval] = useState(null);
  const [runStatusNote, setRunStatusNote] = useState("");
  const [runTurnCount, setRunTurnCount] = useState(0);
  const [runUsage, setRunUsage] = useState(null);
  const [connectionState, setConnectionState] = useState("idle");
  const [queuedPrompts, setQueuedPrompts] = useState([]);
  const [showScrollDown, setShowScrollDown] = useState(false);

  const [enabledTools, setEnabledTools] = useState(() =>
    AGENT_TOOLS_CATALOG.reduce((acc, t) => ({ ...acc, [t.id]: true }), {})
  );
  const [autoApproveAll, setAutoApproveAll] = useState(false);
  const [alwaysAllowedTools, setAlwaysAllowedTools] = useState({});
  const [sampling, setSampling] = useState({ systemPrompt: "", temperature: "", topP: "", maxTokens: "" });

  const [skills, setSkills] = useState([]);
  const [memories, setMemories] = useState([]);
  const [workspaceFiles, setWorkspaceFiles] = useState([]);
  const [workspaceFolders, setWorkspaceFolders] = useState([]);
  const [workspaceLoading, setWorkspaceLoading] = useState(false);

  const [modelMenuOpen, setModelMenuOpen] = useState(false);
  const [modelSearch, setModelSearch] = useState("");
  const [sessionsDrawerOpen, setSessionsDrawerOpen] = useState(false);
  const [sessionSearch, setSessionSearch] = useState("");
  const [renamingSessionId, setRenamingSessionId] = useState("");
  const [renameText, setRenameText] = useState("");

  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [attachMenuOpen, setAttachMenuOpen] = useState(false);
  const [modeMenuOpen, setModeMenuOpen] = useState(false);
  const [toolsModalOpen, setToolsModalOpen] = useState(false);
  const [samplingModalOpen, setSamplingModalOpen] = useState(false);
  const [slashMenuForceOpen, setSlashMenuForceOpen] = useState(false);

  const [editingMsgId, setEditingMsgId] = useState("");
  const [editingMsgText, setEditingMsgText] = useState("");
  const [copiedMsgId, setCopiedMsgId] = useState("");

  const [workspaceOpen, setWorkspaceOpen] = useState(false);
  const [workspaceTab, setWorkspaceTab] = useState("files");

  const cameraInputRef = useRef(null);
  const imageInputRef = useRef(null);
  const docInputRef = useRef(null);
  const eventSourceRef = useRef(null);
  const reconnectTimerRef = useRef(null);
  const reconnectAttemptRef = useRef(0);
  const activeRunTargetRef = useRef(null);
  const pendingVersionsMapRef = useRef(new Map());
  const queuedPromptsRef = useRef([]);
  const scrollContainerRef = useRef(null);
  const isNearBottomRef = useRef(true);
  const pendingDeltasRef = useRef([]);
  const rafRef = useRef(0);
  const messagesEndRef = useRef(null);
  const searchInputRef = useRef(null);
  const composerControlsRef = useRef(null);
  const moreMenuRef = useRef(null);
  const textareaRef = useRef(null);
  const sessionIdRef = useRef(UUID_V4_RE.test(initialSessionId) ? initialSessionId.toLowerCase() : "");
  const activeLocalSessionRef = useRef("");
  const messagesRef = useRef([]);
  const sendDirectRef = useRef(null);
  const lastWorkspaceSyncKeyRef = useRef("");
  const btwAbortRef = useRef(null);
  const [btwCard, setBtwCard] = useState(null);
  const [btwCopied, setBtwCopied] = useState(false);
  const [dismissedModeHints, setDismissedModeHints] = useState({});
  const [deleteConfirmSession, setDeleteConfirmSession] = useState(null);
  const [deletingSession, setDeletingSession] = useState(false);

  useEffect(() => {
    sessionIdRef.current = sessionId;
  }, [sessionId]);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  useEffect(() => {
    queuedPromptsRef.current = queuedPrompts;
  }, [queuedPrompts]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(200, Math.max(46, el.scrollHeight))}px`;
  }, [draft]);

  const isSending = Boolean(activeRunId || streamingMessageId);

  const refreshSessionsList = useCallback(async () => {
    try {
      const res = await fetch("/api/dashboard/chat/sessions", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setSessionList(Array.isArray(data.sessions) ? data.sessions : []);
      }
    } catch {}
  }, []);

  const refreshSkills = useCallback(async () => {
    try {
      const res = await fetch("/api/dashboard/chat/skills", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.skills)) setSkills(data.skills);
      }
    } catch {}
  }, []);

  const refreshMemories = useCallback(async () => {
    try {
      const res = await fetch("/api/dashboard/chat/memory", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.memories)) setMemories(data.memories);
      }
    } catch {}
  }, []);

  const refreshWorkspace = useCallback(async (targetSid) => {
    const sid = targetSid || sessionIdRef.current || "default";
    setWorkspaceLoading(true);
    try {
      const res = await fetch(`/api/dashboard/chat/workspace?sessionId=${encodeURIComponent(sid)}`, { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        const nextFiles = Array.isArray(data.files) ? data.files : [];
        const nextFolders = Array.isArray(data.folders) ? data.folders : [];
        setWorkspaceFiles(nextFiles);
        setWorkspaceFolders(nextFolders);
        const liveMap = new Map(nextFiles.map((f) => [f.path, f]));
        setActiveArtifact((cur) => {
          if (!cur || !cur.path) return cur;
          const live = liveMap.get(cur.path);
          return live ? { ...cur, ...live } : null;
        });
      }
    } catch {
    } finally {
      setWorkspaceLoading(false);
    }
  }, []);

  const closeEventSource = useCallback(() => {
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
    pendingDeltasRef.current = [];
    if (eventSourceRef.current) {
      try { eventSourceRef.current.close(); } catch {}
      eventSourceRef.current = null;
    }
  }, []);

  const scrollToBottomIfPinned = useCallback((behavior = "auto") => {
    const el = scrollContainerRef.current;
    if (!el || !isNearBottomRef.current) return;
    if (behavior === "smooth") {
      el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
    } else {
      el.scrollTop = el.scrollHeight;
    }
  }, []);

  const scrollToBottomNow = useCallback(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    isNearBottomRef.current = true;
    setShowScrollDown(false);
    el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, []);

  const liveWorkspacePathSet = useMemo(() => new Set(workspaceFiles.map((f) => f.path)), [workspaceFiles]);

  const openWorkspaceStepTarget = useCallback((target) => {
    if (!target) return;
    if (target.livePort) {
      setActiveArtifact({
        id: `live_port_${target.livePort}`,
        name: `localhost:${target.livePort}`,
        title: target.title || `localhost:${target.livePort}`,
        ext: "html",
        kind: "preview",
        livePreview: true,
        livePort: target.livePort,
        urlPath: target.urlPath || "/",
        url: `/api/dashboard/chat/preview-proxy/${target.livePort}${target.urlPath || "/"}`,
        _openMode: "preview",
      });
      setWorkspaceTab("artifact");
      setWorkspaceOpen(true);
      return;
    }
    const found = workspaceFiles.find((f) => f.path === target.path) || target.fileObj;
    if (!found) {
      refreshWorkspace(sessionId);
      setWorkspaceTab("files");
      setWorkspaceOpen(true);
      return;
    }
    const isPreviewTarget = target.toolName === "preview_web";
    setActiveArtifact({ ...found, _openMode: isPreviewTarget ? "preview" : "code" });
    setWorkspaceTab(isPreviewTarget ? "artifact" : "files");
    setWorkspaceOpen(true);
  }, [workspaceFiles, refreshWorkspace, sessionId]);

  const openInWorkspaceArtifact = useCallback((item) => {
    if (!item) return;
    const key = item.path || item.id || item.name;
    if (!item.path) {
      setCustomArtifacts((prev) => {
        if (prev.some((a) => (a.id || a.name) === key)) return prev;
        return [...prev, item];
      });
    }
    setActiveArtifact(item);
    setWorkspaceTab("artifact");
    setWorkspaceOpen(true);
  }, []);

  const persistMessagesToServer = useCallback((sid, nextMessages) => {
    if (!sid || !UUID_V4_RE.test(sid)) return;
    fetch(`/api/dashboard/chat/sessions/${encodeURIComponent(sid)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: nextMessages }),
    }).catch(() => {});
  }, []);

  const subscribeToRun = useCallback((runId, targetSid, assistantMsgId) => {
    closeEventSource();
    reconnectAttemptRef.current = 0;
    activeRunTargetRef.current = { runId, targetSid, assistantMsgId };
    setActiveRunId(runId);
    setStreamingMessageId(assistantMsgId);
    setConnectionState("live");

    const es = new EventSource(`/api/dashboard/chat/runs/${encodeURIComponent(runId)}/events`);
    eventSourceRef.current = es;

    const finalizeRunState = (snap) => {
      activeRunTargetRef.current = null;
      setConnectionState("idle");
      setActiveRunId("");
      setStreamingMessageId("");
      setPendingApproval(null);
      setPendingQuestion(null);
      setPendingPlanApproval(null);
      setRunStatusNote("");
      closeEventSource();
      if (snap?.workspaceDirty) refreshWorkspace(targetSid);
      if (snap?.skillsDirty) refreshSkills();
      if (snap?.memoryDirty) refreshMemories();
      refreshSessionsList();

      const pendingVer = pendingVersionsMapRef.current.get(assistantMsgId);
      if (pendingVer && snap) {
        pendingVersionsMapRef.current.delete(assistantMsgId);
        setMessages((prev) => {
          const next = prev.map((m) => {
            if (m.id !== assistantMsgId) return m;
            const currentSnap = snapshotAssistantVersion(m);
            const mergedVersions = [...pendingVer, currentSnap];
            return { ...m, versions: mergedVersions, activeVersionIdx: mergedVersions.length - 1 };
          });
          messagesRef.current = next;
          persistMessagesToServer(targetSid, next);
          return next;
        });
      }

      if (queuedPromptsRef.current.length > 0 && sendDirectRef.current) {
        const [nextJob, ...restJobs] = queuedPromptsRef.current;
        queuedPromptsRef.current = restJobs;
        setQueuedPrompts(restJobs);
        setTimeout(() => {
          if (nextJob.forceAgent) setMode("agent");
          sendDirectRef.current?.(nextJob.text, nextJob.attachments || [], nextJob.forceAgent ? "agent" : null);
        }, 180);
      }
    };

    const flushPendingDeltas = () => {
      rafRef.current = 0;
      const batch = pendingDeltasRef.current;
      if (!batch.length) return;
      pendingDeltasRef.current = [];

      setMessages((prev) => {
        let changed = false;
        const next = prev.map((m) => {
          if (m.id !== assistantMsgId) return m;
          changed = true;
          let blocks = Array.isArray(m.blocks) ? [...m.blocks] : [];
          let content = m.content || "";

          for (const d of batch) {
            if (d.kind === "text") {
              const idx = blocks.findIndex((b) => b.id === d.blockId);
              if (idx >= 0) blocks[idx] = { ...blocks[idx], content: d.content };
              else blocks.push({ id: d.blockId, type: "text", content: d.content });
              content = d.fullContent || d.content;
            } else if (d.kind === "thinking") {
              const idx = blocks.findIndex((b) => b.id === d.blockId);
              if (idx >= 0) blocks[idx] = { ...blocks[idx], content: d.content, durationMs: d.durationMs, done: false };
              else blocks.push({ id: d.blockId, type: "thinking", content: d.content, durationMs: d.durationMs, done: false });
            }
          }
          return { ...m, blocks, content, status: "streaming" };
        });
        return changed ? next : prev;
      });

      requestAnimationFrame(() => scrollToBottomIfPinned("auto"));
    };

    const applySnapshot = (snap) => {
      if (!snap) return;
      pendingDeltasRef.current = [];
      setPendingApproval(snap.pendingApproval || null);
      setPendingQuestion(snap.pendingQuestion || null);
      setPendingPlanApproval(snap.pendingPlanApproval || null);
      setRunStatusNote(snap.statusNote || "");
      if (typeof snap.turnCount === "number") setRunTurnCount(snap.turnCount);
      if (snap.usage) setRunUsage(snap.usage);
      if (Array.isArray(snap.plan) && snap.plan.length > 0) setSessionPlan(snap.plan);
      if (snap.error) setLoadError(snap.error);
      if (snap.workspaceDirty) {
        const syncKey = `${targetSid}:${(snap.steps || []).length}:${snap.status}`;
        if (lastWorkspaceSyncKeyRef.current !== syncKey) {
          lastWorkspaceSyncKeyRef.current = syncKey;
          refreshWorkspace(targetSid);
        }
      }
      setMessages((prev) => {
        const exists = prev.some((m) => m.id === snap.assistantMessageId);
        const updatedMsg = {
          id: snap.assistantMessageId,
          role: "assistant",
          mode: snap.mode,
          content: snap.content || "",
          blocks: Array.isArray(snap.blocks) ? snap.blocks : [],
          plan: snap.plan || [],
          steps: snap.steps || [],
          artifacts: snap.artifacts || [],
          sources: snap.sources || [],
          modeSwitchSuggestion: snap.modeSwitchSuggestion || null,
          selfImprovement: snap.selfImprovement || null,
          usage: snap.usage || null,
          status: snap.status === "running" ? "streaming" : snap.status,
        };
        if (exists) {
          const next = prev.map((m) => (m.id === snap.assistantMessageId ? { ...m, ...updatedMsg } : m));
          messagesRef.current = next;
          return next;
        }
        const next = [...prev, updatedMsg];
        messagesRef.current = next;
        return next;
      });
      requestAnimationFrame(() => scrollToBottomIfPinned("auto"));
    };

    es.onopen = () => {
      reconnectAttemptRef.current = 0;
      setConnectionState("live");
    };

    es.addEventListener("delta", (ev) => {
      try {
        pendingDeltasRef.current.push(JSON.parse(ev.data));
        if (!rafRef.current) {
          rafRef.current = requestAnimationFrame(flushPendingDeltas);
        }
      } catch {}
    });

    es.addEventListener("update", (ev) => {
      try { applySnapshot(JSON.parse(ev.data)); } catch {}
    });

    es.addEventListener("end", (ev) => {
      let snap = null;
      try {
        snap = JSON.parse(ev.data);
        applySnapshot(snap);
      } catch {}
      finalizeRunState(snap);
    });

    const scheduleReconnect = () => {
      if (!activeRunTargetRef.current || activeRunTargetRef.current.runId !== runId) return;
      reconnectAttemptRef.current += 1;
      const delayMs = Math.min(10000, 1000 * Math.pow(2, Math.min(4, reconnectAttemptRef.current - 1)));
      setConnectionState("reconnecting");
      reconnectTimerRef.current = setTimeout(async () => {
        if (!activeRunTargetRef.current || activeRunTargetRef.current.runId !== runId) return;
        try {
          const res = await fetch(`/api/dashboard/chat/sessions/${encodeURIComponent(targetSid)}`, { cache: "no-store" });
          if (res.ok) {
            const data = await res.json();
            if (Array.isArray(data.session?.messages)) {
              messagesRef.current = data.session.messages;
              setMessages(data.session.messages);
            }
            if (Array.isArray(data.session?.plan)) setSessionPlan(data.session.plan);
            if (data.activeRun && data.activeRun.status === "running") {
              applySnapshot(data.activeRun);
              subscribeToRun(data.activeRun.runId, targetSid, data.activeRun.assistantMessageId);
              return;
            }
            finalizeRunState({ workspaceDirty: true, skillsDirty: false, memoryDirty: false });
            return;
          }
        } catch {}
        scheduleReconnect();
      }, delayMs);
    };

    es.onerror = () => {
      if (eventSourceRef.current) {
        try { eventSourceRef.current.close(); } catch {}
        eventSourceRef.current = null;
      }
      scheduleReconnect();
    };
  }, [closeEventSource, scrollToBottomIfPinned, refreshWorkspace, refreshSkills, refreshMemories, refreshSessionsList, persistMessagesToServer]);

  useEffect(() => {
    const syncOnResume = async () => {
      if (document.visibilityState && document.visibilityState !== "visible") return;
      const sid = sessionIdRef.current;
      if (!sid || !UUID_V4_RE.test(sid)) return;
      if (!activeRunTargetRef.current) return;
      try {
        const res = await fetch(`/api/dashboard/chat/sessions/${encodeURIComponent(sid)}`, { cache: "no-store" });
        if (!res.ok) return;
        const data = await res.json();
        if (Array.isArray(data.session?.messages)) {
          messagesRef.current = data.session.messages;
          setMessages(data.session.messages);
        }
        if (Array.isArray(data.session?.plan)) setSessionPlan(data.session.plan);
        if (data.activeRun && data.activeRun.status === "running") {
          subscribeToRun(data.activeRun.runId, sid, data.activeRun.assistantMessageId);
        } else {
          activeRunTargetRef.current = null;
          setConnectionState("idle");
          setActiveRunId("");
          setStreamingMessageId("");
          setPendingApproval(null);
          setPendingQuestion(null);
          setPendingPlanApproval(null);
          setRunStatusNote("");
          closeEventSource();
          refreshWorkspace(sid);
          refreshSessionsList();
        }
      } catch {}
    };
    document.addEventListener("visibilitychange", syncOnResume);
    window.addEventListener("online", syncOnResume);
    return () => {
      document.removeEventListener("visibilitychange", syncOnResume);
      window.removeEventListener("online", syncOnResume);
    };
  }, [subscribeToRun, closeEventSource, refreshWorkspace, refreshSessionsList]);

  useEffect(() => {
    return () => closeEventSource();
  }, [closeEventSource]);

  useEffect(() => {
    refreshSessionsList();
    refreshSkills();
    refreshMemories();
  }, [refreshSessionsList, refreshSkills, refreshMemories]);

  useEffect(() => {
    const normalizedInitial = UUID_V4_RE.test(initialSessionId) ? initialSessionId.toLowerCase() : "";
    if (normalizedInitial && normalizedInitial === activeLocalSessionRef.current) {
      return;
    }

    let cancelled = false;
    async function loadSessionFromServer(sid) {
      closeEventSource();
      activeRunTargetRef.current = null;
      setConnectionState("idle");
      setActiveRunId("");
      setStreamingMessageId("");
      setPendingApproval(null);
      setPendingQuestion(null);
      setPendingPlanApproval(null);
      setRunStatusNote("");
      setRunTurnCount(0);
      setRunUsage(null);
      setActiveArtifact(null);
      setCustomArtifacts([]);
      setQueuedPrompts([]);
      setLoadError("");

      if (!sid) {
        activeLocalSessionRef.current = "";
        sessionIdRef.current = "";
        setSessionId("");
        setSessionMeta({ title: "New chat" });
        messagesRef.current = [];
        setMessages([]);
        setSessionPlan([]);
        setWorkspaceFiles([]);
        setWorkspaceFolders([]);
        setLoadingSession(false);
        return;
      }

      setLoadingSession(true);
      try {
        const res = await fetch(`/api/dashboard/chat/sessions/${encodeURIComponent(sid)}`, { cache: "no-store" });
        if (!res.ok) {
          if (!cancelled) {
            activeLocalSessionRef.current = sid;
            sessionIdRef.current = sid;
            setSessionId(sid);
            setSessionMeta({ title: "New chat" });
            messagesRef.current = [];
            setMessages([]);
            setSessionPlan([]);
          }
          return;
        }
        const data = await res.json();
        if (cancelled) return;
        const s = data.session;
        activeLocalSessionRef.current = s.id;
        sessionIdRef.current = s.id;
        setSessionId(s.id);
        setSessionMeta({ title: s.title || "New chat", updatedAt: s.updatedAt });
        const loadedMsgs = Array.isArray(s.messages) ? s.messages : [];
        messagesRef.current = loadedMsgs;
        setMessages(loadedMsgs);
        setSessionPlan(Array.isArray(s.plan) ? s.plan : []);
        setMode(s.mode === "agent" ? "agent" : "chat");
        if (typeof s.planMode === "boolean") setPlanMode(s.planMode);
        if (s.thinkingEffort) setThinkingEffort(s.thinkingEffort);
        if (s.providerId) setActiveProviderId(s.providerId);
        if (s.modelId) setActiveModelId(s.modelId);
        refreshWorkspace(s.id);

        if (data.activeRun && data.activeRun.status === "running") {
          setPendingApproval(data.activeRun.pendingApproval || null);
          setPendingQuestion(data.activeRun.pendingQuestion || null);
          setPendingPlanApproval(data.activeRun.pendingPlanApproval || null);
          setRunStatusNote(data.activeRun.statusNote || "");
          setRunTurnCount(data.activeRun.turnCount || 0);
          subscribeToRun(data.activeRun.runId, s.id, data.activeRun.assistantMessageId);
        }
      } catch {
      } finally {
        if (!cancelled) setLoadingSession(false);
      }
    }

    loadSessionFromServer(normalizedInitial);
    return () => { cancelled = true; };
  }, [initialSessionId, closeEventSource, subscribeToRun, refreshWorkspace]);

  useEffect(() => {
    let cancelled = false;
    async function loadModels() {
      setLoadingData(true);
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
          ? providersData.connections.filter((c) => c?.isActive !== false)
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
          if (!group.baseUrl && node?.baseUrl) group.baseUrl = node.baseUrl;
          group.connections.push(connection);
          const staticModels = getModelsByProviderId(providerId)
            .map((m) => normalizeStaticModel(m, connection, nodeMap))
            .filter(Boolean);
          group.models.push(...staticModels);
        }

        const liveResults = await Promise.all(
          connections.map(async (connection) => {
            try {
              const r = await fetch(`/api/providers/${connection.id}/models`, { cache: "no-store" });
              const d = await r.json().catch(() => ({}));
              if (!r.ok) return { connection, models: [] };
              return {
                connection,
                models: parseProviderModelsPayload(d).map((m) => normalizeLiveModel(m, connection, nodeMap)).filter(Boolean),
              };
            } catch {
              return { connection, models: [] };
            }
          })
        );

        for (const result of liveResults) {
          const group = providerMap.get(result.connection.provider || result.connection.id);
          if (group) group.models.push(...result.models);
        }

        const normalized = Array.from(providerMap.values())
          .map((g) => ({ ...g, models: dedupeModels(g.models).sort((a, b) => a.name.localeCompare(b.name)) }))
          .filter((g) => g.models.length > 0)
          .sort((a, b) => {
            if (a.providerId === "__combos__") return -1;
            if (b.providerId === "__combos__") return 1;
            return a.providerName.localeCompare(b.providerName);
          });

        if (!cancelled) {
          setProviderGroups(normalized);
          if (normalized.length === 0) setLoadError("No active providers or models connected yet.");
        }
      } catch (err) {
        if (!cancelled) setLoadError(textValue(err?.message) || "Failed to load models.");
      } finally {
        if (!cancelled) setLoadingData(false);
      }
    }
    loadModels();
    return () => { cancelled = true; };
  }, []);

  const modelIndex = useMemo(() => {
    const map = new Map();
    for (const group of providerGroups) {
      for (const model of group.models) {
        map.set(model.id, { ...model, providerId: group.providerId, providerName: group.providerName, baseUrl: group.baseUrl || model.baseUrl || "" });
      }
    }
    return map;
  }, [providerGroups]);

  const activeModel = useMemo(() => {
    if (activeModelId && modelIndex.has(activeModelId)) return modelIndex.get(activeModelId);
    const savedGroup = providerGroups.find((g) => g.providerId === activeProviderId) || providerGroups[0];
    return savedGroup?.models?.[0] || null;
  }, [activeModelId, activeProviderId, modelIndex, providerGroups]);

  useEffect(() => {
    if (loadingData || modelIndex.size === 0 || typeof window === "undefined") return;
    try {
      const raw = sessionStorage.getItem("basic-chat.replay");
      if (!raw) return;
      sessionStorage.removeItem("basic-chat.replay");
      const parsed = JSON.parse(raw);
      if (parsed?.prompt) setDraft(String(parsed.prompt));
      if (parsed?.model) {
        const needle = String(parsed.model).toLowerCase();
        const found = Array.from(modelIndex.values()).find(
          (m) => m.requestModel.toLowerCase() === needle || m.name.toLowerCase() === needle || m.requestModel.toLowerCase().endsWith(`/${needle}`)
        );
        if (found) {
          setActiveProviderId(found.providerId);
          setActiveModelId(found.id);
        }
      }
    } catch {}
  }, [loadingData, modelIndex]);

  useEffect(() => {
    if (modelMenuOpen) setTimeout(() => searchInputRef.current?.focus(), 40);
  }, [modelMenuOpen]);

  const handleNewChat = useCallback(() => {
    closeEventSource();
    activeRunTargetRef.current = null;
    activeLocalSessionRef.current = "";
    sessionIdRef.current = "";
    setConnectionState("idle");
    setActiveRunId("");
    setStreamingMessageId("");
    setPendingApproval(null);
    setPendingQuestion(null);
    setPendingPlanApproval(null);
    setRunStatusNote("");
    setRunTurnCount(0);
    setRunUsage(null);
    setSessionId("");
    setSessionMeta({ title: "New chat" });
    messagesRef.current = [];
    setMessages([]);
    setSessionPlan([]);
    setActiveArtifact(null);
    setCustomArtifacts([]);
    setWorkspaceOpen(false);
    setQueuedPrompts([]);
    setDraft("");
    setAttachments([]);
    setEditingMsgId("");
    setSessionsDrawerOpen(false);
    setMoreMenuOpen(false);
    setLoadError("");
    if (typeof window !== "undefined" && window.location.pathname !== "/dashboard/chat") {
      window.history.replaceState(null, "", "/dashboard/chat");
    }
    router.push("/dashboard/chat");
  }, [closeEventSource, router]);

  useEffect(() => {
    const handleKey = (event) => {
      if (event.key === "Escape") {
        setModelMenuOpen(false);
        setSessionsDrawerOpen(false);
        setMoreMenuOpen(false);
        setAttachMenuOpen(false);
        setModeMenuOpen(false);
        setToolsModalOpen(false);
        setSamplingModalOpen(false);
        setSlashMenuForceOpen(false);
        setLightboxImage(null);
      } else if ((event.metaKey || event.ctrlKey) && event.shiftKey && event.key.toLowerCase() === "o") {
        event.preventDefault();
        handleNewChat();
      } else if ((event.metaKey || event.ctrlKey) && event.key === "/") {
        event.preventDefault();
        setSlashMenuForceOpen((v) => !v);
      } else if ((event.metaKey || event.ctrlKey) && event.key === ".") {
        event.preventDefault();
        setWorkspaceOpen((v) => !v);
      }
    };
    const handleClickOutside = (event) => {
      if (composerControlsRef.current && !composerControlsRef.current.contains(event.target)) {
        setAttachMenuOpen(false);
        setModeMenuOpen(false);
        setSlashMenuForceOpen(false);
      }
      if (moreMenuRef.current && !moreMenuRef.current.contains(event.target)) {
        setMoreMenuOpen(false);
      }
    };
    document.addEventListener("keydown", handleKey);
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("keydown", handleKey);
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [handleNewChat]);

  const sessionArtifacts = useMemo(() => {
    const livePaths = new Set(workspaceFiles.map((f) => f.path));
    const map = new Map();
    for (const m of messages) {
      if (!Array.isArray(m.artifacts)) continue;
      for (const a of m.artifacts) {
        if (a.path && !livePaths.has(a.path)) continue;
        const key = a.path || a.id || a.name;
        if (key) map.set(key, a);
      }
    }
    for (const ca of customArtifacts) {
      if (ca.path && !livePaths.has(ca.path)) continue;
      const key = ca.path || ca.id || ca.name;
      if (key && !map.has(key)) map.set(key, ca);
    }
    return Array.from(map.values());
  }, [messages, customArtifacts, workspaceFiles]);

  const estimatedSessionTokens = useMemo(() => {
    if (runUsage?.totalTokens) return runUsage.totalTokens;
    let chars = 0;
    for (const m of messages) {
      chars += textValue(m.content).length;
    }
    return Math.round(chars / 4);
  }, [messages, runUsage]);

  const lastUserMessageId = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].role === "user") return messages[i].id;
    }
    return "";
  }, [messages]);

  const lastAssistantMessageId = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].role === "assistant") return messages[i].id;
    }
    return "";
  }, [messages]);

  const filteredSessions = useMemo(() => {
    const q = sessionSearch.trim().toLowerCase();
    if (!q) return sessionList;
    return sessionList.filter((s) => (s.title || "").toLowerCase().includes(q) || (s.modelName || "").toLowerCase().includes(q));
  }, [sessionList, sessionSearch]);

  const slashMatch = useMemo(() => {
    const m = /^\/([a-z0-9-_]*)$/i.exec(draft);
    return m ? m[1].toLowerCase() : null;
  }, [draft]);

  const showSlashMenu = slashMenuForceOpen || slashMatch !== null;
  const slashQuickActions = useMemo(() => {
    const q = slashMatch || "";
    const builtins = [
      { slug: "btw", name: "Side Question", icon: MessageCircleQuestion, isAction: true },
      { slug: "task", name: "Task", icon: ListChecks, isAction: true },
      { slug: "files", name: "Files", icon: FolderOpen, isAction: true },
      { slug: "terminal", name: "Terminal", icon: Terminal, isAction: true },
      { slug: "skills", name: "Skills", icon: Wand2, isAction: true },
      { slug: "memory", name: "Memory", icon: Brain, isAction: true },
      { slug: "plan", name: "Plan Mode", icon: ClipboardCheck, isAction: true },
      { slug: "new", name: "New", icon: Plus, isAction: true },
    ];
    if (!q) return builtins;
    return builtins.filter((item) => item.slug.includes(q) || item.name.toLowerCase().includes(q));
  }, [slashMatch]);

  const slashSkillItems = useMemo(() => {
    const q = slashMatch || "";
    const list = mode === "chat"
      ? [...skills].sort((a, b) => {
          const aChat = !Array.isArray(a.modes) || a.modes.includes("chat") ? 0 : 1;
          const bChat = !Array.isArray(b.modes) || b.modes.includes("chat") ? 0 : 1;
          return aChat - bChat || a.slug.localeCompare(b.slug);
        })
      : skills;
    if (!q) return list;
    return list.filter((item) => item.slug.toLowerCase().includes(q) || item.name.toLowerCase().includes(q) || (item.description || "").toLowerCase().includes(q));
  }, [skills, slashMatch, mode]);

  const hasPendingAttachments = attachments.some((a) => a.extracting || a.uploading);
  const canSend = !hasPendingAttachments && !!activeModel && (draft.trim().length > 0 || attachments.length > 0);
  const modeToolsCatalog = useMemo(() => {
    if (mode === "agent") return AGENT_TOOLS_CATALOG;
    return AGENT_TOOLS_CATALOG.filter((t) => CHAT_SAFE_TOOL_IDS.has(t.id));
  }, [mode]);
  const enabledToolCount = useMemo(() => {
    return modeToolsCatalog.filter((t) => {
      if (mode === "chat" && !chatWebSearch && (t.id === "web_search" || t.id === "web_fetch")) return false;
      return Boolean(enabledTools[t.id]);
    }).length;
  }, [modeToolsCatalog, enabledTools, mode, chatWebSearch]);
  const filteredModalTools = useMemo(() => {
    const q = toolSearch.trim().toLowerCase();
    return modeToolsCatalog.filter((t) => {
      if (toolCategory !== "all" && t.category !== toolCategory) return false;
      if (!q) return true;
      return t.label.toLowerCase().includes(q) || t.desc.toLowerCase().includes(q) || t.id.toLowerCase().includes(q);
    });
  }, [modeToolsCatalog, toolSearch, toolCategory]);

  const handleSelectSession = (sid) => {
    setSessionsDrawerOpen(false);
    router.push(`/dashboard/chat/${sid}`);
  };

  const handleConfirmDeleteSession = async () => {
    const sid = deleteConfirmSession?.id;
    if (!sid || deletingSession) return;
    setDeletingSession(true);
    try {
      await fetch(`/api/dashboard/chat/sessions/${encodeURIComponent(sid)}`, { method: "DELETE" });
      setSessionList((prev) => prev.filter((s) => s.id !== sid));
      setDeleteConfirmSession(null);
      if (sid === sessionId) handleNewChat();
    } catch {
    } finally {
      setDeletingSession(false);
    }
  };

  const handleSwitchToAgentAndRun = async (msgId, suggestion) => {
    setDismissedModeHints((prev) => ({ ...prev, [msgId]: true }));
    setMode("agent");
    if (sessionId) {
      fetch(`/api/dashboard/chat/sessions/${encodeURIComponent(sessionId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "agent" }),
      }).catch(() => {});
    }
    const idx = messagesRef.current.findIndex((m) => m.id === msgId);
    let fallbackUserText = "";
    if (idx > 0) {
      for (let i = idx - 1; i >= 0; i--) {
        if (messagesRef.current[i]?.role === "user") {
          fallbackUserText = textValue(messagesRef.current[i].content);
          break;
        }
      }
    }
    const nextPrompt = String(suggestion?.suggestedPrompt || fallbackUserText || "").trim();
    if (nextPrompt && !isSending) {
      await sendDirectMessage(nextPrompt, [], "agent");
    }
  };

  const handleSaveRename = async (sid) => {
    const clean = renameText.trim();
    if (clean) {
      await fetch(`/api/dashboard/chat/sessions/${encodeURIComponent(sid)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: clean }),
      }).catch(() => {});
      setSessionList((prev) => prev.map((s) => (s.id === sid ? { ...s, title: clean } : s)));
      if (sid === sessionId) setSessionMeta((m) => ({ ...m, title: clean }));
    }
    setRenamingSessionId("");
    setRenameText("");
  };

  const handleSelectModel = (modelId) => {
    const model = modelIndex.get(modelId);
    if (!model) return;
    setActiveProviderId(model.providerId);
    setActiveModelId(model.id);
    setModelMenuOpen(false);
    if (sessionId) {
      fetch(`/api/dashboard/chat/sessions/${encodeURIComponent(sessionId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          providerId: model.providerId,
          providerName: model.providerName,
          modelId: model.id,
          modelName: model.name,
        }),
      }).catch(() => {});
    }
  };

  const handleSelectSlashItem = (item) => {
    setSlashMenuForceOpen(false);
    if (item.isAction) {
      if (item.slug === "btw") {
        setDraft("/btw ");
        setTimeout(() => textareaRef.current?.focus(), 20);
        return;
      }
      if (item.slug === "task") {
        setDraft("/task ");
        setTimeout(() => textareaRef.current?.focus(), 20);
        return;
      }
      setDraft("");
      if (item.slug === "files") { setWorkspaceTab("files"); setWorkspaceOpen(true); refreshWorkspace(sessionId); }
      else if (item.slug === "terminal") { setWorkspaceTab("terminal"); setWorkspaceOpen(true); }
      else if (item.slug === "skills") { setWorkspaceTab("skills"); setWorkspaceOpen(true); refreshSkills(); }
      else if (item.slug === "memory") { setWorkspaceTab("memory"); setWorkspaceOpen(true); refreshMemories(); }
      else if (item.slug === "plan") { setMode("agent"); setPlanMode((v) => !v); }
      else if (item.slug === "new") handleNewChat();
      return;
    }
    const supportsChat = !Array.isArray(item.modes) || item.modes.includes("chat");
    if (mode !== "agent" && !supportsChat) {
      setMode("agent");
    }
    setDraft(`/${item.slug} `);
    setTimeout(() => textareaRef.current?.focus(), 20);
  };

  const handleExportSession = (format) => {
    setMoreMenuOpen(false);
    const title = sessionMeta.title || "chat";
    const safeTitle = title.replace(/[^a-z0-9-_]+/gi, "-").slice(0, 48) || "chat";
    let body = "";
    let mime = "text/plain;charset=utf-8";
    let ext = "txt";

    if (format === "json") {
      body = JSON.stringify({ id: sessionId, title, mode, plan: sessionPlan, messages }, null, 2);
      mime = "application/json;charset=utf-8";
      ext = "json";
    } else if (format === "html") {
      const rows = messages.map((m) => {
        const who = m.role === "user" ? "User" : (m.modelName || "Assistant");
        const escaped = textValue(m.content).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
        return `<section class="msg ${m.role}"><h3>${who}</h3><pre>${escaped}</pre></section>`;
      }).join("\n");
      body = `<!doctype html><html><head><meta charset="utf-8"/><title>${safeTitle}</title><style>body{font-family:system-ui,sans-serif;max-width:860px;margin:32px auto;padding:0 16px;background:#0f1117;color:#f3f4f6}.msg{margin:16px 0;padding:16px;border-radius:16px;border:1px solid rgba(255,255,255,.1)}.user{background:rgba(229,106,74,.14)}.assistant{background:rgba(255,255,255,.04)}h3{margin:0 0 8px;font-size:13px;opacity:.75}pre{white-space:pre-wrap;font-family:inherit;margin:0;line-height:1.6}</style></head><body><h1>${safeTitle}</h1>${rows}</body></html>`;
      mime = "text/html;charset=utf-8";
      ext = "html";
    } else {
      body = `# ${title}\n\n` + messages.map((m) => {
        const who = m.role === "user" ? "**User**" : `**${m.modelName || "Assistant"}**`;
        return `### ${who}\n\n${textValue(m.content)}`;
      }).join("\n\n---\n\n");
      mime = "text/markdown;charset=utf-8";
      ext = "md";
    }

    const blob = new Blob([body], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${safeTitle}.${ext}`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const uploadFileToSessionWorkspace = async (file, targetSid) => {
    const safeName = String(file.name || "file").replace(/[^a-zA-Z0-9._ -]/g, "_");
    const uploadPath = `uploads/${Date.now()}-${safeName}`;
    const fd = new FormData();
    fd.append("sessionId", targetSid);
    fd.append("path", uploadPath);
    fd.append("file", file);
    const res = await fetch("/api/dashboard/chat/workspace", { method: "POST", body: fd });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.file) {
      throw new Error(data?.error || `Failed to store ${file.name}`);
    }
    return data.file;
  };

  const processFiles = async (fileList) => {
    const files = Array.from(fileList || []);
    if (files.length === 0) return;
    const targetSid = sessionId || createUuidV4();
    if (!sessionId) {
      activeLocalSessionRef.current = targetSid;
      sessionIdRef.current = targetSid;
      setSessionId(targetSid);
      window.history.replaceState(null, "", `/dashboard/chat/${targetSid}`);
    }

    for (const file of files) {
      const id = createUuidV4();
      const isImage = file.type.startsWith("image/");
      const isAudio = file.type.startsWith("audio/");
      const isVideo = file.type.startsWith("video/");
      const ext = getFileExtension(file.name);
      const kind = isImage ? "image" : isAudio ? "audio" : isVideo ? "video" : "document";

      setAttachments((prev) => [
        ...prev,
        {
          id,
          kind,
          name: file.name,
          ext: ext || (isImage ? "img" : isAudio ? "mp3" : isVideo ? "mp4" : "file"),
          type: file.type || "application/octet-stream",
          size: file.size,
          url: "",
          downloadUrl: "",
          workspacePath: "",
          dataUrl: "",
          extractedText: "",
          note: "",
          uploading: true,
          extracting: kind === "document",
        },
      ]);

      try {
        const stored = await uploadFileToSessionWorkspace(file, targetSid);
        refreshWorkspace(targetSid);

        if (kind !== "document") {
          setAttachments((prev) => prev.map((item) => (
            item.id === id
              ? { ...item, url: stored.url, downloadUrl: stored.downloadUrl, workspacePath: stored.path, uploading: false, extracting: false }
              : item
          )));
        } else {
          setAttachments((prev) => prev.map((item) => (
            item.id === id ? { ...item, url: stored.url, downloadUrl: stored.downloadUrl, workspacePath: stored.path, uploading: false } : item
          )));
          let extractedText = "";
          let note = "";
          if (EXTRACT_SERVER_EXTENSIONS.has(ext) || file.type === "application/pdf") {
            const fd = new FormData();
            fd.append("file", file);
            const res = await fetch("/api/dashboard/chat/extract-file", { method: "POST", body: fd });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(data.error || "Extraction failed");
            extractedText = data.text || "";
            note = data.note || "";
          } else {
            const rawText = await file.text();
            extractedText = rawText.length > 120000 ? `${rawText.slice(0, 120000)}\n\n[Truncated]` : rawText;
          }
          setAttachments((prev) => prev.map((item) => (
            item.id === id ? { ...item, extractedText, note, extracting: false } : item
          )));
        }
      } catch (err) {
        if (isImage) {
          try {
            const fallbackUrl = await fileToDataUrl(file);
            setAttachments((prev) => prev.map((item) => (
              item.id === id ? { ...item, dataUrl: fallbackUrl, uploading: false, extracting: false } : item
            )));
            continue;
          } catch {}
        }
        setAttachments((prev) => prev.filter((item) => item.id !== id));
        setLoadError(`Failed to attach ${file.name}: ${textValue(err?.message || err)}`);
      }
    }
  };

  const startServerRun = useCallback(async ({ targetSid, baseMessages, titleSeed, seedAttachments, forceMode, priorVersions = null }) => {
    const model = activeModel;
    if (!model) return;
    const effectiveMode = forceMode === "agent" ? "agent" : (mode === "agent" && !forceMode ? "agent" : "chat");
    const activeTools = effectiveMode === "agent"
      ? AGENT_TOOLS_CATALOG.filter((t) => enabledTools[t.id]).map((t) => t.definition)
      : AGENT_TOOLS_CATALOG.filter((t) => {
          if (!CHAT_SAFE_TOOL_IDS.has(t.id)) return false;
          if (!chatWebSearch && (t.id === "web_search" || t.id === "web_fetch")) return false;
          return Boolean(enabledTools[t.id]);
        }).map((t) => t.definition);

    const nextTitle = sessionMeta.title === "New chat" ? makeSessionTitle(titleSeed, seedAttachments) : sessionMeta.title;
    setSessionMeta((m) => ({ ...m, title: nextTitle }));

    try {
      const res = await fetch("/api/dashboard/chat/runs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId: targetSid,
          sessionMeta: { title: nextTitle },
          baseMessages,
          mode: effectiveMode,
          model,
          tools: activeTools,
          sampling,
          planMode: effectiveMode === "agent" && planMode,
          thinkingEffort,
          autoApproveAll,
          alwaysAllowedTools,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `Failed to start run (HTTP ${res.status})`);

      if (Array.isArray(priorVersions) && priorVersions.length > 0 && data.assistantMessageId) {
        pendingVersionsMapRef.current.set(data.assistantMessageId, priorVersions);
      }

      activeLocalSessionRef.current = data.sessionId;
      sessionIdRef.current = data.sessionId;
      setSessionId(data.sessionId);
      if (data.session?.messages) {
        messagesRef.current = data.session.messages;
        setMessages(data.session.messages);
      }
      if (typeof window !== "undefined" && window.location.pathname !== `/dashboard/chat/${data.sessionId}`) {
        window.history.replaceState(null, "", `/dashboard/chat/${data.sessionId}`);
      }
      refreshSessionsList();
      subscribeToRun(data.runId, data.sessionId, data.assistantMessageId);
    } catch (err) {
      setStreamingMessageId("");
      setActiveRunId("");
      setConnectionState("idle");
      messagesRef.current = baseMessages;
      setMessages(baseMessages);
      setLoadError(textValue(err?.message || err));
    }
  }, [activeModel, mode, enabledTools, chatWebSearch, sessionMeta.title, sampling, planMode, thinkingEffort, autoApproveAll, alwaysAllowedTools, refreshSessionsList, subscribeToRun]);

  const sendDirectMessage = useCallback(async (rawText, rawAttachments, explicitMode = null) => {
    if (!activeModel) return;
    const userText = String(rawText || "").trim();
    const listAtts = Array.isArray(rawAttachments) ? rawAttachments : [];
    if (!userText && listAtts.length === 0) return;

    const builtInAction = /^\/(files|terminal|skills|memory|plan|new)$/i.exec(userText);
    if (builtInAction && listAtts.length === 0) {
      handleSelectSlashItem({ slug: builtInAction[1].toLowerCase(), isAction: true });
      return;
    }

    const slashSkillReq = /^\/([a-z0-9-_]+)/i.exec(userText);
    let forceMode = explicitMode || mode;
    if (slashSkillReq && mode !== "agent") {
      const matchedSkill = skills.find((s) => s.slug.toLowerCase() === slashSkillReq[1].toLowerCase());
      const chatCompatible = !matchedSkill || !Array.isArray(matchedSkill.modes) || matchedSkill.modes.includes("chat");
      if (!chatCompatible) {
        forceMode = "agent";
        setMode("agent");
      }
    }

    setLoadError("");
    setSlashMenuForceOpen(false);
    isNearBottomRef.current = true;
    setShowScrollDown(false);
    const targetSid = sessionIdRef.current || createUuidV4();
    const snapshotAttachments = listAtts.map((a) => ({
      id: a.id,
      kind: a.kind,
      name: a.name,
      ext: a.ext,
      type: a.type,
      size: a.size,
      url: a.url || "",
      downloadUrl: a.downloadUrl || "",
      workspacePath: a.workspacePath || "",
      dataUrl: a.url ? "" : (a.dataUrl || ""),
      extractedText: a.extractedText || "",
      note: a.note || "",
    }));

    const userMessage = {
      id: createUuidV4(),
      role: "user",
      content: userText,
      attachments: snapshotAttachments,
      createdAt: new Date().toISOString(),
    };

    const optimisticAssistant = {
      id: createUuidV4(),
      role: "assistant",
      mode: forceMode,
      modelName: activeModel.name,
      content: "",
      blocks: [],
      plan: sessionPlan,
      steps: [],
      artifacts: [],
      sources: [],
      status: "streaming",
      createdAt: new Date().toISOString(),
    };

    const baseMessagesSnapshot = [...messagesRef.current, userMessage];
    const nextWithOptimistic = [...baseMessagesSnapshot, optimisticAssistant];
    messagesRef.current = nextWithOptimistic;
    setMessages(nextWithOptimistic);
    setStreamingMessageId(optimisticAssistant.id);
    requestAnimationFrame(() => scrollToBottomIfPinned("smooth"));

    await startServerRun({
      targetSid,
      baseMessages: baseMessagesSnapshot,
      titleSeed: userText,
      seedAttachments: snapshotAttachments,
      forceMode,
    });
  }, [activeModel, mode, skills, sessionPlan, scrollToBottomIfPinned, startServerRun]);

  useEffect(() => {
    sendDirectRef.current = sendDirectMessage;
  }, [sendDirectMessage]);

  const runBtwQuestion = useCallback(async (question) => {
    const cleanQ = String(question || "").trim();
    if (!cleanQ || !activeModel) return;
    if (btwAbortRef.current) {
      try { btwAbortRef.current.abort(); } catch {}
    }
    const controller = new AbortController();
    btwAbortRef.current = controller;
    setBtwCopied(false);
    setBtwCard({ question: cleanQ, answer: "", loading: true, error: "" });

    const recentContext = (messagesRef.current || [])
      .slice(-8)
      .map((m) => `${m.role === "user" ? "User" : "Assistant"}: ${textValue(m.content).slice(0, 700)}`)
      .join("\n\n");
    const wsNames = workspaceFiles.slice(0, 20).map((f) => f.path).join(", ");
    const sysPrompt = [
      "You are answering an ephemeral /btw side-question without modifying the main conversation or running tools.",
      "Be concise, direct, and helpful. Match the user's language.",
      wsNames ? `Current workspace files: ${wsNames}` : "",
      recentContext ? `Recent conversation context:\n${recentContext}` : "",
    ].filter(Boolean).join("\n\n");

    try {
      const res = await fetch("/api/dashboard/chat/completions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          model: activeModel.requestModel,
          stream: true,
          messages: [
            { role: "system", content: sysPrompt },
            { role: "user", content: cleanQ },
          ],
        }),
      });

      if (!res.ok || !res.body) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData?.error?.message || errData?.error || `Request failed (${res.status})`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      let acc = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const lines = buf.split("\n");
        buf = lines.pop() || "";
        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line.startsWith("data:")) continue;
          const payload = line.slice(5).trim();
          if (!payload || payload === "[DONE]") continue;
          try {
            const parsed = JSON.parse(payload);
            const delta = parsed?.choices?.[0]?.delta?.content ?? parsed?.delta?.text ?? "";
            if (typeof delta === "string" && delta) {
              acc += delta;
              setBtwCard((cur) => (cur ? { ...cur, answer: acc, loading: true } : cur));
            }
          } catch {}
        }
      }

      setBtwCard((cur) => (cur ? { ...cur, answer: acc || "No response received.", loading: false } : cur));
    } catch (err) {
      if (err?.name === "AbortError") return;
      setBtwCard((cur) => (cur ? { ...cur, loading: false, error: textValue(err?.message || err) } : cur));
    }
  }, [activeModel, workspaceFiles]);

  const sendMessage = async () => {
    if (!activeModel) return;
    const userText = draft.trim();
    if (!userText && attachments.length === 0) return;

    const btwMatch = /^\/btw(?:\s+([\s\S]+))?$/i.exec(userText);
    if (btwMatch && attachments.length === 0) {
      const q = (btwMatch[1] || "").trim();
      if (!q) {
        setDraft("/btw ");
        textareaRef.current?.focus();
        return;
      }
      setDraft("");
      setSlashMenuForceOpen(false);
      runBtwQuestion(q);
      return;
    }

    if (/^\/task\s*$/i.test(userText) && attachments.length === 0) {
      setDraft("");
      setSlashMenuForceOpen(false);
      setWorkspaceTab("tasks");
      setWorkspaceOpen(true);
      return;
    }

    const taskMatch = /^\/task\s+([\s\S]+)$/i.exec(userText);
    const taskTitle = taskMatch ? taskMatch[1].trim() : "";
    const normalizedText = taskMatch
      ? `Execute this as a tracked multi-step task: first break the work down with update_plan, mark each step in_progress/done as you go, verify every deliverable, and summarize what is complete.\n\nTask: ${taskTitle}`
      : userText;

    if (isSending) {
      if (taskMatch) {
        setQueuedPrompts((prev) => [
          ...prev,
          {
            id: createUuidV4(),
            kind: "task",
            label: taskTitle,
            text: normalizedText,
            attachments: [...attachments],
            forceAgent: true,
          },
        ]);
        setDraft("");
        setAttachments([]);
        setSlashMenuForceOpen(false);
        return;
      }
      if (activeRunId && attachments.length === 0) {
        const res = await fetch(`/api/dashboard/chat/runs/${encodeURIComponent(activeRunId)}/steer`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: normalizedText }),
        }).catch(() => null);
        if (res?.ok) {
          setDraft("");
          return;
        }
      }
      setQueuedPrompts((prev) => [
        ...prev,
        {
          id: createUuidV4(),
          kind: "message",
          label: normalizedText,
          text: normalizedText,
          attachments: [...attachments],
          forceAgent: false,
        },
      ]);
      setDraft("");
      setAttachments([]);
      return;
    }

    if (taskMatch && mode !== "agent") {
      setMode("agent");
    }

    const currentAttachments = [...attachments];
    setDraft("");
    setAttachments([]);
    await sendDirectMessage(normalizedText, currentAttachments, taskMatch ? "agent" : null);
  };

  const handleQueueCurrentDraft = () => {
    const userText = draft.trim();
    if (!userText && attachments.length === 0) return;
    const taskMatch = /^\/task\s+([\s\S]+)$/i.exec(userText);
    const taskTitle = taskMatch ? taskMatch[1].trim() : userText;
    const normalizedText = taskMatch
      ? `Execute this as a tracked multi-step task: first break the work down with update_plan, mark each step in_progress/done as you go, verify every deliverable, and summarize what is complete.\n\nTask: ${taskTitle}`
      : userText;
    setQueuedPrompts((prev) => [
      ...prev,
      {
        id: createUuidV4(),
        kind: taskMatch ? "task" : "message",
        label: taskTitle,
        text: normalizedText,
        attachments: [...attachments],
        forceAgent: Boolean(taskMatch),
      },
    ]);
    setDraft("");
    setAttachments([]);
  };

  const handleSaveEditAndResend = async (msg) => {
    if (isSending || !activeModel) return;
    const trimmed = editingMsgText.trim();
    if (!trimmed && !(msg.attachments?.length)) return;
    const idx = messages.findIndex((m) => m.id === msg.id);
    if (idx === -1) return;

    const prevAssistant = messages[idx + 1]?.role === "assistant" ? messages[idx + 1] : null;
    const priorVersions = prevAssistant
      ? (Array.isArray(prevAssistant.versions) && prevAssistant.versions.length > 0
          ? prevAssistant.versions
          : [snapshotAssistantVersion(prevAssistant)])
      : null;

    const forceMode = prevAssistant?.mode === "agent" ? "agent" : mode;
    const updatedUser = { ...msg, content: trimmed };
    const baseMessages = [...messages.slice(0, idx), updatedUser];
    const optimisticAssistant = {
      id: createUuidV4(),
      role: "assistant",
      mode: forceMode,
      modelName: activeModel.name,
      content: "",
      blocks: [],
      plan: sessionPlan,
      steps: [],
      artifacts: [],
      sources: [],
      status: "streaming",
      createdAt: new Date().toISOString(),
    };

    isNearBottomRef.current = true;
    const nextWithOptimistic = [...baseMessages, optimisticAssistant];
    messagesRef.current = nextWithOptimistic;
    setMessages(nextWithOptimistic);
    setStreamingMessageId(optimisticAssistant.id);
    setEditingMsgId("");
    setEditingMsgText("");
    setLoadError("");

    await startServerRun({
      targetSid: sessionId || createUuidV4(),
      baseMessages,
      titleSeed: trimmed,
      seedAttachments: msg.attachments || [],
      forceMode,
      priorVersions,
    });
  };

  const handleRegenerateMessage = async (msg) => {
    if (isSending || !activeModel) return;
    const idx = messages.findIndex((m) => m.id === msg.id);
    if (idx <= 0) return;

    const existingVersions = Array.isArray(msg.versions) && msg.versions.length > 0
      ? msg.versions
      : [snapshotAssistantVersion(msg)];

    const forceMode = msg.mode === "agent" ? "agent" : mode;
    const baseMessages = messages.slice(0, idx);
    const lastUser = [...baseMessages].reverse().find((m) => m.role === "user");
    const optimisticAssistant = {
      id: createUuidV4(),
      role: "assistant",
      mode: forceMode,
      modelName: activeModel.name,
      content: "",
      blocks: [],
      plan: sessionPlan,
      steps: [],
      artifacts: [],
      sources: [],
      status: "streaming",
      createdAt: new Date().toISOString(),
    };

    isNearBottomRef.current = true;
    const nextWithOptimistic = [...baseMessages, optimisticAssistant];
    messagesRef.current = nextWithOptimistic;
    setMessages(nextWithOptimistic);
    setStreamingMessageId(optimisticAssistant.id);
    setLoadError("");

    await startServerRun({
      targetSid: sessionId || createUuidV4(),
      baseMessages,
      titleSeed: lastUser?.content || sessionMeta.title,
      seedAttachments: lastUser?.attachments || [],
      forceMode,
      priorVersions: existingVersions,
    });
  };

  const handleSwitchAssistantVersion = (msgId, targetIdx) => {
    setMessages((prev) => {
      const next = prev.map((m) => {
        if (m.id !== msgId || !Array.isArray(m.versions) || !m.versions[targetIdx]) return m;
        const chosen = m.versions[targetIdx];
        return {
          ...m,
          content: chosen.content,
          blocks: chosen.blocks,
          plan: chosen.plan,
          steps: chosen.steps,
          artifacts: chosen.artifacts,
          sources: chosen.sources || [],
          modelName: chosen.modelName || m.modelName,
          activeVersionIdx: targetIdx,
        };
      });
      messagesRef.current = next;
      persistMessagesToServer(sessionId, next);
      return next;
    });
  };

  const handleApprovalDecision = async (decision) => {
    if (!activeRunId || !pendingApproval) return;
    if (decision === "always") {
      setAlwaysAllowedTools((prev) => ({ ...prev, [pendingApproval.toolName]: true }));
    }
    setPendingApproval(null);
    await fetch(`/api/dashboard/chat/runs/${encodeURIComponent(activeRunId)}/approve`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ decision }),
    }).catch(() => {});
  };

  const handleAnswerQuestion = async (answers) => {
    if (!activeRunId || !pendingQuestion) return;
    setPendingQuestion(null);
    await fetch(`/api/dashboard/chat/runs/${encodeURIComponent(activeRunId)}/answer`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ answers, skipped: false }),
    }).catch(() => {});
  };

  const handleSkipQuestion = async () => {
    if (!activeRunId || !pendingQuestion) return;
    setPendingQuestion(null);
    await fetch(`/api/dashboard/chat/runs/${encodeURIComponent(activeRunId)}/answer`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ answers: {}, skipped: true }),
    }).catch(() => {});
  };

  const handleApprovePlan = async () => {
    if (!activeRunId || !pendingPlanApproval) return;
    setPendingPlanApproval(null);
    await fetch(`/api/dashboard/chat/runs/${encodeURIComponent(activeRunId)}/plan`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ decision: "approve" }),
    }).catch(() => {});
  };

  const handleRevisePlan = async (feedback) => {
    if (!activeRunId || !pendingPlanApproval) return;
    setPendingPlanApproval(null);
    await fetch(`/api/dashboard/chat/runs/${encodeURIComponent(activeRunId)}/plan`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ decision: "revise", feedback }),
    }).catch(() => {});
  };

  const handleClearSessionPlan = () => {
    setSessionPlan([]);
    if (sessionId && UUID_V4_RE.test(sessionId)) {
      fetch(`/api/dashboard/chat/sessions/${encodeURIComponent(sessionId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plan: [] }),
      }).catch(() => {});
    }
  };

  const handleStop = async () => {
    if (!activeRunId) return;
    setQueuedPrompts([]);
    await fetch(`/api/dashboard/chat/runs/${encodeURIComponent(activeRunId)}/stop`, { method: "POST" }).catch(() => {});
  };

  const handleKeyDown = (event) => {
    if (event.key === "Enter" && !event.shiftKey) {
      if (showSlashMenu && slashMatch !== null && !draft.includes(" ")) {
        const firstMatch = slashSkillItems[0]
          ? { ...slashSkillItems[0], isAction: false }
          : slashQuickActions[0] || null;
        if (firstMatch) {
          event.preventDefault();
          handleSelectSlashItem(firstMatch);
          return;
        }
      }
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
    scrollToBottomIfPinned("smooth");
  }, [messages.length, pendingApproval, pendingQuestion, pendingPlanApproval, scrollToBottomIfPinned]);

  const filteredProviderGroups = useMemo(() => {
    const q = modelSearch.trim().toLowerCase();
    if (!q) return providerGroups;
    return providerGroups
      .map((g) => ({
        ...g,
        models: g.models.filter((m) => m.name.toLowerCase().includes(q) || m.requestModel.toLowerCase().includes(q) || g.providerName.toLowerCase().includes(q)),
      }))
      .filter((g) => g.models.length > 0);
  }, [providerGroups, modelSearch]);

  const totalModelCount = useMemo(() => providerGroups.reduce((s, g) => s + g.models.length, 0), [providerGroups]);
  const modelLabel = activeModel ? activeModel.name : loadingData ? "Loading..." : "Select model";
  const modelSubLabel = activeModel ? activeModel.requestModel : "Choose connected model";
  const isCustomActive = Boolean(activeModel?.providerId && (isOpenAICompatibleProvider(activeModel.providerId) || isAnthropicCompatibleProvider(activeModel.providerId)));
  const activeIconSrc = activeModel
    ? isCustomActive ? getCustomProviderFaviconSrc(activeModel.baseUrl) : activeModel.providerId === "__combos__" ? null : getProviderIconSrc(activeModel.providerId)
    : null;

  const starterPrompts = mode === "agent" ? AGENT_STARTER_PROMPTS : CHAT_STARTER_PROMPTS;
  const hasSamplingCustom = Boolean(sampling.systemPrompt.trim() || sampling.temperature !== "" || sampling.topP !== "" || sampling.maxTokens !== "");
  const activeThinkingOpt = THINKING_OPTIONS.find((t) => t.id === thinkingEffort) || THINKING_OPTIONS[0];
  const workspaceBadgeCount = workspaceFiles.length;

  return (
    <div
      className="relative flex-1 flex h-full min-h-0 min-w-0 overflow-hidden bg-transparent"
      onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
      onDragLeave={(e) => { if (e.currentTarget === e.target) setIsDragging(false); }}
      onDrop={(e) => { e.preventDefault(); setIsDragging(false); if (e.dataTransfer?.files?.length) processFiles(e.dataTransfer.files); }}
    >
      {isDragging && (
        <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-primary/10 backdrop-blur-md">
          <div className="rounded-3xl glass-menu border-2 border-dashed border-primary px-8 py-6 text-center">
            <Paperclip className="size-8 text-primary mx-auto mb-2" />
            <p className="text-sm font-semibold text-text-main">Drop photos, audio, video, archives, or documents</p>
            <p className="text-xs text-text-muted mt-1">PDF, DOCX, XLSX, PPTX, ZIP, images, media &amp; code (up to 25 MB)</p>
          </div>
        </div>
      )}

      <div className="relative flex-1 flex flex-col h-full min-h-0 min-w-0 overflow-hidden">
        <header className="sticky top-0 z-20 shrink-0 h-14 sm:h-15 px-3 sm:px-5 flex items-center justify-between gap-2 glass-header">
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
              className="flex min-w-0 max-w-[200px] sm:max-w-[280px] items-center gap-2 rounded-2xl px-2.5 h-9.5 bg-black/[0.03] dark:bg-white/[0.04] hover:bg-black/[0.06] dark:hover:bg-white/[0.08] border border-transparent hover:border-border/50 text-left transition-all cursor-pointer"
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

            {isSending && (
              <div className={`hidden md:inline-flex items-center gap-1.5 px-2.5 h-7 rounded-full text-[11px] font-medium shrink-0 ${
                connectionState === "reconnecting"
                  ? "bg-amber-500/14 text-amber-500 border border-amber-500/30"
                  : "bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25"
              }`}>
                {connectionState === "reconnecting" ? <WifiOff className="size-3 animate-pulse" /> : <span className="size-1.5 rounded-full bg-emerald-500 animate-ping" />}
                <span>{connectionState === "reconnecting" ? "Reconnecting..." : runStatusNote || (runTurnCount > 1 ? `Turn ${runTurnCount}` : "Working")}</span>
              </div>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                if (!workspaceOpen) {
                  setWorkspaceTab(activeArtifact || sessionArtifacts.length > 0 ? "artifact" : "files");
                  refreshWorkspace(sessionId);
                }
                setWorkspaceOpen((v) => !v);
              }}
              className={`inline-flex items-center gap-1.5 h-9 px-2.5 rounded-xl border text-xs font-semibold transition-all cursor-pointer ${
                workspaceOpen ? "border-primary/45 bg-primary/14 text-primary" : "glass-pill hover:border-primary/35 text-text-main"
              }`}
              title="Toggle Workspace panel (Ctrl+.)"
            >
              <PanelRightOpen className="size-4" />
              <span className="hidden sm:inline">Workspace</span>
              {workspaceBadgeCount > 0 && (
                <span className="px-1.5 rounded-full bg-primary/15 text-primary text-[10px] font-mono">{workspaceBadgeCount}</span>
              )}
            </button>

            <button
              type="button"
              onClick={handleNewChat}
              disabled={!activeModel}
              className="inline-flex items-center justify-center size-9 rounded-xl glass-pill hover:border-primary/35 text-primary transition-all cursor-pointer disabled:opacity-45"
              title="New chat (Ctrl+Shift+O)"
            >
              <Plus className="size-4" />
            </button>

            <button
              type="button"
              onClick={() => { setSessionsDrawerOpen(true); refreshSessionsList(); }}
              className="relative inline-flex items-center justify-center size-9 rounded-xl glass-pill hover:border-primary/35 text-text-main transition-all cursor-pointer"
              title="History"
            >
              <History className="size-4" />
              {sessionList.some((s) => s.isRunning) && (
                <span className="absolute top-1.5 right-1.5 size-2 rounded-full bg-emerald-500 animate-pulse" />
              )}
            </button>

            <div className="relative" ref={moreMenuRef}>
              <button
                type="button"
                onClick={() => setMoreMenuOpen((v) => !v)}
                className={`inline-flex items-center justify-center size-9 rounded-xl border transition-all cursor-pointer ${
                  moreMenuOpen ? "border-primary/40 bg-primary/12 text-primary" : "glass-pill hover:border-primary/35 text-text-main"
                }`}
                title="More actions"
                aria-label="More actions"
              >
                <MoreVertical className="size-4" />
              </button>

              {moreMenuOpen && (
                <div className="absolute right-0 top-[calc(100%+8px)] z-40 w-60 rounded-2xl glass-menu p-1.5 scale-in">
                  {estimatedSessionTokens > 0 && (
                    <div className="px-3 py-1.5 mb-1 rounded-xl bg-black/[0.03] dark:bg-white/[0.04] flex items-center justify-between text-[11px] font-mono text-text-muted">
                      <span>Context est.</span>
                      <span className="text-text-main font-semibold">{formatCompactTokens(estimatedSessionTokens)} tok</span>
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => { setMoreMenuOpen(false); setSamplingModalOpen(true); }}
                    className="w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-left text-xs font-medium text-text-main hover:bg-black/[0.05] dark:hover:bg-white/[0.07] cursor-pointer"
                  >
                    <span className="flex items-center gap-2.5"><SlidersHorizontal className="size-4 text-sky-500" />System Prompt &amp; Sampling</span>
                    {hasSamplingCustom && <span className="size-2 rounded-full bg-primary" />}
                  </button>

                  {messages.length > 0 && (
                    <>
                      <div className="my-1.5 border-t border-border/50" />
                      <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-text-muted">Export Chat</div>
                      <div className="grid grid-cols-3 gap-1 px-1.5 pb-1">
                        {["md", "html", "json"].map((fmt) => (
                          <button
                            key={fmt}
                            type="button"
                            onClick={() => handleExportSession(fmt)}
                            className="h-7 rounded-lg glass-pill text-[11px] font-mono font-semibold text-text-main hover:border-primary/40 hover:text-primary uppercase cursor-pointer"
                          >
                            .{fmt}
                          </button>
                        ))}
                      </div>
                    </>
                  )}

                  <div className="my-1.5 border-t border-border/50" />
                  <button
                    type="button"
                    onClick={() => { toggleTheme(); setMoreMenuOpen(false); }}
                    className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-left text-xs font-medium text-text-main hover:bg-black/[0.05] dark:hover:bg-white/[0.07] cursor-pointer"
                  >
                    {isDark ? <Sun className="size-4 text-amber-400" /> : <Moon className="size-4 text-indigo-500" />}
                    <span>{isDark ? "Light Mode" : "Dark Mode"}</span>
                  </button>
                  {sessionId && (
                    <button
                      type="button"
                      onClick={() => {
                        setMoreMenuOpen(false);
                        setDeleteConfirmSession({ id: sessionId, title: sessionMeta.title || "this session" });
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-left text-xs font-medium text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                    >
                      <Trash2 className="size-4" />
                      <span>Delete Chat</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </header>

        {loadError && (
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
        )}

        <div
          ref={scrollContainerRef}
          onScroll={() => {
            const el = scrollContainerRef.current;
            if (!el) return;
            const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
            isNearBottomRef.current = distFromBottom < 96;
            setShowScrollDown(distFromBottom > 260);
          }}
          className="relative isolate z-0 flex-1 overflow-y-auto custom-scrollbar"
        >
          <div className="mx-auto w-full max-w-3xl px-3.5 sm:px-6 pt-6 pb-8">
            {(loadingData || loadingSession) && messages.length === 0 ? (
              <div className="space-y-4 pt-8">
                <Skeleton className="h-8 w-52 rounded-xl" />
                <Skeleton className="h-4 w-72 rounded-lg" />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-4">
                  <Skeleton className="h-20 rounded-2xl" />
                  <Skeleton className="h-20 rounded-2xl" />
                  <Skeleton className="h-20 rounded-2xl" />
                  <Skeleton className="h-20 rounded-2xl" />
                </div>
              </div>
            ) : messages.length === 0 ? (
              <div className="flex min-h-[54vh] items-center justify-start">
                <div className="w-full space-y-6">
                  <div className="space-y-2 text-left">
                    <div className="inline-flex items-center gap-1.5 text-xs font-medium text-primary">
                      {mode === "agent" ? <Bot className="size-4" /> : <Sparkles className="size-4" />}
                      <span>{mode === "agent" ? "Agent" : "Chat"}</span>
                    </div>
                    <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight text-text-main">
                      {mode === "agent" ? "What would you like to build?" : "How can I help you today?"}
                    </h2>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {starterPrompts.map((item) => (
                      <button
                        key={item.title}
                        type="button"
                        onClick={() => setDraft(item.text)}
                        className="group rounded-2xl bg-black/[0.025] dark:bg-white/[0.03] hover:bg-black/[0.045] dark:hover:bg-white/[0.06] border border-border/40 hover:border-primary/35 backdrop-blur-md p-3.5 text-left transition-all cursor-pointer"
                      >
                        <p className="text-xs font-semibold text-text-main group-hover:text-primary transition-colors">{item.title}</p>
                        <p className="text-[11px] text-text-muted mt-1 line-clamp-2 leading-relaxed">{item.text}</p>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-6 sm:gap-7">
                {messages.map((message) => {
                  const isUser = message.role === "user";
                  const isAssistant = message.role === "assistant";
                  const isStreaming = isAssistant && (message.id === streamingMessageId || message.status === "streaming") && isSending;
                  const content = textValue(message.content);
                  const imageAttachments = (message.attachments || []).filter((a) => a.kind === "image" && (a.url || a.dataUrl));
                  const avAttachments = (message.attachments || []).filter((a) => (a.kind === "audio" || a.kind === "video") && (a.url || a.dataUrl));
                  const docAttachments = (message.attachments || []).filter((a) => a.kind === "document");
                  const artifacts = Array.isArray(message.artifacts) ? message.artifacts : [];
                  const sources = Array.isArray(message.sources) ? message.sources : [];
                  const versions = Array.isArray(message.versions) ? message.versions : [];
                  const activeVerIdx = typeof message.activeVersionIdx === "number" ? message.activeVersionIdx : Math.max(0, versions.length - 1);
                  const isEditing = editingMsgId === message.id;
                  const isLastUser = isUser && message.id === lastUserMessageId;
                  const isLastAssistant = isAssistant && message.id === lastAssistantMessageId;

                  if (isUser) {
                    return (
                      <div key={message.id} className="group flex flex-col items-end gap-1.5">
                        {imageAttachments.length > 0 && (
                          <div className="flex flex-wrap justify-end gap-2 max-w-[min(92%,38rem)]">
                            {imageAttachments.map((attachment) => {
                              const imgSrc = attachment.url || attachment.dataUrl;
                              return (
                                <button key={attachment.id} type="button" onClick={() => setLightboxImage({ src: imgSrc, name: attachment.name })} className="group/img relative h-32 w-32 sm:h-40 sm:w-40 overflow-hidden rounded-2xl shadow-md cursor-pointer focus:outline-none">
                                  <img src={imgSrc} alt={attachment.name || "Attached preview"} className="h-full w-full object-cover transition-transform duration-200 group-hover/img:scale-105" loading="lazy" />
                                </button>
                              );
                            })}
                          </div>
                        )}

                        {avAttachments.length > 0 && (
                          <div className="flex flex-wrap justify-end gap-2 max-w-[min(92%,38rem)]">
                            {avAttachments.map((media) => {
                              const src = media.url || media.dataUrl;
                              return (
                                <div key={media.id} className="rounded-2xl overflow-hidden bg-black/[0.04] dark:bg-white/[0.06] backdrop-blur-md p-2 max-w-xs space-y-1">
                                  {media.kind === "video" ? <video src={src} controls playsInline className="max-h-48 rounded-xl bg-black" /> : <audio src={src} controls className="w-64" />}
                                  <p className="text-[10px] font-mono text-text-muted truncate px-1">{media.name}</p>
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {docAttachments.length > 0 && (
                          <div className="flex flex-wrap justify-end gap-2 max-w-[min(92%,38rem)]">
                            {docAttachments.map((doc) => {
                              const DocIcon = getDocumentIcon(doc.ext);
                              return (
                                <button key={doc.id} type="button" onClick={() => openInWorkspaceArtifact(doc)} className="flex items-center gap-2.5 rounded-2xl bg-black/[0.04] dark:bg-white/[0.06] hover:bg-black/[0.07] dark:hover:bg-white/[0.1] backdrop-blur-md px-3 py-2 max-w-[250px] text-left transition-colors cursor-pointer">
                                  <div className="size-8 rounded-xl bg-primary/14 text-primary flex items-center justify-center shrink-0"><DocIcon className="size-4" /></div>
                                  <div className="min-w-0 flex-1">
                                    <p className="text-xs font-medium text-text-main truncate">{doc.name}</p>
                                    <p className="text-[10px] font-mono text-text-muted uppercase">{(doc.ext || "DOC")} · {formatFileSize(doc.size)}</p>
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        )}

                        {isEditing ? (
                          <div className="w-full max-w-[min(96%,40rem)] rounded-3xl glass-menu border border-primary/40 p-3.5 space-y-2.5 scale-in">
                            <textarea
                              value={editingMsgText}
                              onChange={(e) => setEditingMsgText(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === "Escape") {
                                  e.preventDefault();
                                  setEditingMsgId("");
                                  setEditingMsgText("");
                                } else if (e.key === "Enter" && !e.shiftKey) {
                                  e.preventDefault();
                                  handleSaveEditAndResend(message);
                                }
                              }}
                              rows={Math.min(8, Math.max(2, editingMsgText.split("\n").length))}
                              className="w-full resize-none bg-transparent text-sm sm:text-[15px] leading-relaxed text-text-main outline-none custom-scrollbar"
                              autoFocus
                            />
                            <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-border/40">
                              <span className="text-[10.5px] text-text-muted hidden sm:inline">Enter to save · Esc to cancel</span>
                              <div className="flex items-center gap-2 ml-auto">
                                <button type="button" onClick={() => { setEditingMsgId(""); setEditingMsgText(""); }} className="h-8 px-3 rounded-xl glass-pill text-xs text-text-muted hover:text-text-main cursor-pointer">Cancel</button>
                                <button type="button" onClick={() => handleSaveEditAndResend(message)} disabled={!editingMsgText.trim() && !(message.attachments?.length)} className="h-8 px-3.5 rounded-xl bg-primary text-white text-xs font-semibold hover:brightness-105 cursor-pointer disabled:opacity-45">Save &amp; Resend</button>
                              </div>
                            </div>
                          </div>
                        ) : content ? (
                          <div className="max-w-[min(88%,38rem)] rounded-3xl rounded-tr-lg bg-primary/14 dark:bg-primary/20 backdrop-blur-md px-4 py-2.5 text-sm sm:text-[15px] leading-relaxed text-text-main whitespace-pre-wrap break-words">
                            {content}
                          </div>
                        ) : null}

                        {!isEditing && (
                          <div className={`flex items-center gap-1 pr-1 transition-opacity ${isLastUser ? "opacity-75 hover:opacity-100" : "opacity-60 sm:opacity-0 sm:group-hover:opacity-100"}`}>
                            {content && (
                              <button type="button" onClick={() => handleCopyMessage(message)} className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] text-text-muted hover:text-text-main hover:bg-black/[0.05] dark:hover:bg-white/[0.06] cursor-pointer" title="Copy">
                                {copiedMsgId === message.id ? <Check className="size-3.5 text-emerald-500" /> : <Copy className="size-3.5" />}
                              </button>
                            )}
                            {isLastUser && (
                              <button type="button" onClick={() => { setEditingMsgId(message.id); setEditingMsgText(content); }} disabled={isSending} className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] text-text-muted hover:text-text-main hover:bg-black/[0.05] dark:hover:bg-white/[0.06] cursor-pointer disabled:opacity-40" title="Edit last message">
                                <Pencil className="size-3.5" />
                                <span className="hidden sm:inline">Edit</span>
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  }

                  return (
                    <div key={message.id} className="group flex flex-col items-start gap-1.5 w-full min-w-0">
                      <div className="flex items-center gap-2">
                        <div className="size-5.5 rounded-lg bg-black/[0.04] dark:bg-white/[0.06] flex items-center justify-center shrink-0 overflow-hidden">
                          {activeModel?.providerId === "__combos__" ? (
                            <Layers className="size-3 text-primary" />
                          ) : (
                            <ProviderIcon
                              src={activeIconSrc}
                              fallbackSrc={isCustomActive ? CUSTOM_PROVIDER_FALLBACK_ICON : null}
                              alt={message.modelName || activeModel?.name || "AI"}
                              size={15}
                              className="size-3.5 object-contain"
                              fallbackText={(activeModel?.providerName || "AI").slice(0, 2).toUpperCase()}
                            />
                          )}
                        </div>
                        <span className="text-xs font-semibold text-text-main">{message.modelName || activeModel?.name || "Assistant"}</span>
                        {isStreaming && <span className="size-1.5 rounded-full bg-emerald-500 animate-ping" />}
                        {isStreaming && runStatusNote && (
                          <span className="text-[11px] text-amber-500 font-medium truncate">{runStatusNote}</span>
                        )}
                      </div>

                      <div className="w-full min-w-0 pl-0 sm:pl-7.5">
                        {Array.isArray(message.blocks) && message.blocks.length > 0 ? (
                          <div className="space-y-1.5">
                            {message.blocks.map((blk, bIdx) => {
                              const isLastBlk = bIdx === message.blocks.length - 1;
                              if (blk.type === "thinking") {
                                return <ThinkingDisclosure key={blk.id || bIdx} block={blk} isStreaming={isStreaming && isLastBlk} />;
                              }
                              if (blk.type === "tools") {
                                return (
                                  <ToolActivityThread
                                    key={blk.id || bIdx}
                                    steps={blk.steps || []}
                                    onOpenWorkspaceTarget={openWorkspaceStepTarget}
                                    liveFilePaths={liveWorkspacePathSet}
                                  />
                                );
                              }
                              if (blk.type === "steer" && blk.content) {
                                return (
                                  <div key={blk.id || bIdx} className="my-2 inline-flex items-start gap-2 rounded-2xl bg-primary/10 border border-primary/25 px-3 py-1.5 text-xs text-text-main max-w-full">
                                    <CornerDownRight className="size-3.5 text-primary shrink-0 mt-0.5" />
                                    <span className="break-words"><strong className="text-primary font-semibold">Steered:</strong> {blk.content}</span>
                                  </div>
                                );
                              }
                              if (blk.type === "text" && blk.content) {
                                return (
                                  <div key={blk.id || bIdx} className="min-w-0">
                                    <MarkdownContent
                                      content={blk.content}
                                      onImageClick={(src) => setLightboxImage({ src, name: "Image" })}
                                      onOpenArtifact={openInWorkspaceArtifact}
                                    />
                                    {isStreaming && isLastBlk && (
                                      <span className="inline-block w-1.5 h-4 ml-0.5 align-middle rounded-sm bg-primary/80 animate-pulse" />
                                    )}
                                  </div>
                                );
                              }
                              return null;
                            })}
                            {isStreaming && !pendingApproval && !pendingQuestion && !pendingPlanApproval && message.blocks[message.blocks.length - 1]?.type === "tools" && !(message.blocks[message.blocks.length - 1]?.steps || []).some((s) => s.status === "running") && (
                              <div className="inline-flex items-center gap-2 py-1 text-xs text-text-muted">
                                <span className="inline-block size-2 rounded-full bg-primary/75 animate-pulse" />
                                <span>{runStatusNote || "Working..."}</span>
                              </div>
                            )}
                          </div>
                        ) : (
                          <>
                            {Array.isArray(message.steps) && message.steps.length > 0 && (
                              <ToolActivityThread
                                steps={message.steps}
                                onOpenWorkspaceTarget={openWorkspaceStepTarget}
                                liveFilePaths={liveWorkspacePathSet}
                              />
                            )}
                            {content ? (
                              <div className="min-w-0">
                                <MarkdownContent
                                  content={content}
                                  onImageClick={(src) => setLightboxImage({ src, name: "Image" })}
                                  onOpenArtifact={openInWorkspaceArtifact}
                                />
                                {isStreaming && (
                                  <span className="inline-block w-1.5 h-4 ml-0.5 align-middle rounded-sm bg-primary/80 animate-pulse" />
                                )}
                              </div>
                            ) : isStreaming ? (
                              <div className="inline-flex items-center gap-2 py-1 text-xs text-text-muted">
                                <Loader2 className="size-3.5 animate-spin text-primary" />
                                <span>
                                  {pendingQuestion
                                    ? "Waiting for your answer..."
                                    : pendingPlanApproval
                                      ? "Waiting for plan approval..."
                                      : pendingApproval
                                        ? "Waiting for your approval..."
                                        : runStatusNote || "Thinking..."}
                                </span>
                              </div>
                            ) : null}
                          </>
                        )}

                        {isStreaming && pendingQuestion && (
                          <AskUserCard
                            questionData={pendingQuestion}
                            onSubmit={handleAnswerQuestion}
                            onSkip={handleSkipQuestion}
                          />
                        )}

                        {isStreaming && pendingPlanApproval && (
                          <PlanApprovalCard
                            planData={pendingPlanApproval}
                            onApprove={handleApprovePlan}
                            onRevise={handleRevisePlan}
                          />
                        )}

                        {isStreaming && pendingApproval && (
                          <div className="mt-3.5 rounded-2xl glass-menu border border-primary/40 p-4 space-y-3 scale-in">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <div className="size-8 rounded-xl bg-amber-500/15 text-amber-500 flex items-center justify-center shrink-0">
                                <ShieldAlert className="size-4.5" />
                              </div>
                              <div className="min-w-0">
                                <p className="text-xs font-semibold text-text-main">Permission Required · {getToolMeta(pendingApproval.toolName).label}</p>
                                <p className="text-[11px] text-text-muted">
                                  Agent wants to run <code className="font-mono text-primary">{pendingApproval.toolName}</code>
                                  {pendingApproval.args?.background ? <> <span className="text-emerald-500 font-semibold">(background)</span></> : null}
                                  {pendingApproval.args?.cwd ? <> in <code className="font-mono text-amber-500">{pendingApproval.args.cwd}</code></> : pendingApproval.toolName === "run_terminal" ? <> in <code className="font-mono text-text-main">workspace</code></> : null}
                                </p>
                              </div>
                            </div>
                            <CustomCodeBlock
                              code={pendingApproval.toolName === "run_terminal" && pendingApproval.args?.command ? pendingApproval.args.command : pendingApproval.toolName === "run_code" && pendingApproval.args?.code ? pendingApproval.args.code : JSON.stringify(pendingApproval.args || {}, null, 2)}
                              lang={pendingApproval.toolName === "run_terminal" ? "bash" : pendingApproval.toolName === "run_code" ? (pendingApproval.args?.language || "javascript") : "json"}
                              compact
                              maxHeightClass="max-h-44"
                            />
                            <div className="flex flex-wrap items-center justify-end gap-2">
                              <button type="button" onClick={() => handleApprovalDecision("reject")} className="h-8 px-3 rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-500 hover:bg-rose-500/20 text-xs font-semibold cursor-pointer">Reject</button>
                              <button type="button" onClick={() => handleApprovalDecision("always")} className="inline-flex items-center gap-1.5 h-8 px-3 rounded-xl glass-pill hover:border-primary/40 text-xs font-semibold text-text-main cursor-pointer">
                                <ShieldCheck className="size-3.5 text-emerald-500" />Always Allow
                              </button>
                              <button type="button" onClick={() => handleApprovalDecision("approve")} className="h-8 px-3.5 rounded-xl bg-primary text-white hover:brightness-105 text-xs font-semibold cursor-pointer">Approve</button>
                            </div>
                          </div>
                        )}

                        {artifacts.length > 0 && (() => {
                          const livePaths = new Set(workspaceFiles.map((f) => f.path));
                          const visibleArtifacts = artifacts.filter((a) => !a.path || livePaths.has(a.path));
                          if (visibleArtifacts.length === 0) return null;
                          const mediaArts = visibleArtifacts.filter((a) => ["image", "video", "audio"].includes(a.kind));
                          const workspaceArts = visibleArtifacts.filter((a) => !["image", "video", "audio"].includes(a.kind));
                          const primaryWsArt = workspaceArts.find((a) => a.livePreview) || workspaceArts[workspaceArts.length - 1] || null;
                          return (
                            <div className="mt-3.5 space-y-2.5">
                              {mediaArts.length > 0 && (
                                <div className="flex flex-wrap gap-2.5">
                                  {mediaArts.map((art) => {
                                    if (art.kind === "video") {
                                      return (
                                        <div key={art.path} className="w-full max-w-lg rounded-2xl overflow-hidden border border-border/50 bg-black/90 shadow-sm">
                                          <video src={art.url} controls playsInline className="w-full max-h-80 bg-black" />
                                          <div className="flex items-center justify-between gap-2 px-3 py-1.5 bg-zinc-900 text-zinc-300">
                                            <span className="text-[11px] font-mono truncate">{art.name}</span>
                                            <div className="flex items-center gap-1 shrink-0">
                                              <button type="button" onClick={() => openInWorkspaceArtifact(art)} className="p-1 text-zinc-400 hover:text-white cursor-pointer" title="Open in Workspace"><PanelRightOpen className="size-3.5" /></button>
                                              <a href={art.downloadUrl} target="_blank" rel="noreferrer" className="p-1 text-zinc-400 hover:text-white"><Download className="size-3.5" /></a>
                                            </div>
                                          </div>
                                        </div>
                                      );
                                    }
                                    if (art.kind === "audio") {
                                      return (
                                        <div key={art.path} className="w-full max-w-md rounded-2xl glass-subcard p-3 space-y-2">
                                          <div className="flex items-center justify-between gap-2">
                                            <div className="flex items-center gap-2 min-w-0"><Music className="size-4 text-primary shrink-0" /><span className="text-xs font-semibold text-text-main truncate">{art.name}</span></div>
                                            <a href={art.downloadUrl} target="_blank" rel="noreferrer" className="p-1 rounded-lg text-text-muted hover:text-primary"><Download className="size-3.5" /></a>
                                          </div>
                                          <audio src={art.url} controls className="w-full h-9" />
                                        </div>
                                      );
                                    }
                                    return (
                                      <div key={art.path} className="overflow-hidden rounded-2xl border border-border/50 bg-white/85 dark:bg-zinc-900/80 max-w-sm shadow-sm">
                                        <button type="button" onClick={() => openInWorkspaceArtifact(art)} className="block w-full cursor-pointer">
                                          <img src={art.url} alt={art.name} className="max-h-64 w-auto object-contain mx-auto p-1" loading="lazy" />
                                        </button>
                                        <div className="flex items-center justify-between gap-2 px-3 py-1.5 border-t border-border/40 bg-black/[0.03] dark:bg-white/[0.03]">
                                          <span className="text-[11px] font-mono text-text-muted truncate">{art.name}</span>
                                          <div className="flex items-center gap-1 shrink-0">
                                            <button type="button" onClick={() => openInWorkspaceArtifact(art)} className="p-1 rounded-lg text-text-muted hover:text-text-main cursor-pointer"><PanelRightOpen className="size-3.5" /></button>
                                            <a href={art.downloadUrl} target="_blank" rel="noreferrer" className="p-1 rounded-lg text-text-muted hover:text-primary"><Download className="size-3.5" /></a>
                                          </div>
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              )}

                              {primaryWsArt && (
                                <div className="w-full sm:w-auto sm:min-w-[300px] sm:max-w-[400px] inline-flex items-center gap-3 rounded-2xl glass-subcard hover:border-primary/45 px-3.5 py-2.5 transition-all">
                                  <button type="button" onClick={() => openInWorkspaceArtifact(primaryWsArt)} className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer">
                                    <div className="size-9 rounded-xl bg-primary/14 text-primary flex items-center justify-center shrink-0">
                                      {primaryWsArt.livePreview ? <MonitorPlay className="size-4.5" /> : <FolderOpen className="size-4.5" />}
                                    </div>
                                    <div className="min-w-0 flex-1">
                                      <p className="text-xs font-semibold text-text-main truncate">{primaryWsArt.title || primaryWsArt.name}</p>
                                      <p className="text-[11px] text-text-muted truncate">
                                        {primaryWsArt.livePreview ? "Interactive preview" : (primaryWsArt.ext || "file").toUpperCase()}
                                        {workspaceArts.length > 1 ? ` · +${workspaceArts.length - 1} more in Workspace` : " · Open in Workspace"}
                                      </p>
                                    </div>
                                  </button>
                                  <div className="flex items-center gap-1 shrink-0">
                                    <button type="button" onClick={() => openInWorkspaceArtifact(primaryWsArt)} className="inline-flex items-center gap-1 h-7.5 px-2.5 rounded-lg bg-primary/14 text-primary hover:bg-primary/22 text-[11px] font-semibold cursor-pointer">
                                      <span>Open</span>
                                    </button>
                                    {primaryWsArt.downloadUrl && (
                                      <a href={primaryWsArt.downloadUrl} target="_blank" rel="noreferrer" className="size-7.5 rounded-lg text-text-muted hover:text-primary inline-flex items-center justify-center" title="Download"><Download className="size-3.5" /></a>
                                    )}
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })()}

                        {!isStreaming && sources.length > 0 && <CitationsCluster sources={sources} />}

                        {!isStreaming && message.selfImprovement && (
                          <div className="mt-2.5">
                            <button
                              type="button"
                              onClick={async () => {
                                const si = message.selfImprovement;
                                if (si.action === "save_memory") {
                                  refreshMemories();
                                  setWorkspaceTab("memory");
                                  setWorkspaceOpen(true);
                                  return;
                                }
                                if (si.slug) {
                                  refreshSkills();
                                  try {
                                    const res = await fetch(`/api/dashboard/chat/skills?slug=${encodeURIComponent(si.slug)}`, { cache: "no-store" });
                                    const data = await res.json().catch(() => ({}));
                                    if (data?.skill) {
                                      openInWorkspaceArtifact({
                                        id: `skill_${data.skill.slug}`,
                                        name: `${data.skill.slug}.md`,
                                        title: `${data.skill.slug}/SKILL.md`,
                                        ext: "md",
                                        kind: "document",
                                        previewText: data.skill.content || "",
                                      });
                                      return;
                                    }
                                  } catch {}
                                  setWorkspaceTab("skills");
                                  setWorkspaceOpen(true);
                                }
                              }}
                              className="group inline-flex items-center gap-2 max-w-full rounded-xl glass-pill hover:border-primary/40 px-3 py-1.5 text-left transition-all cursor-pointer"
                              title={message.selfImprovement.detail || "Inspect learned skill or memory"}
                            >
                              {message.selfImprovement.action === "save_memory" ? (
                                <Brain className="size-3.5 text-primary shrink-0" />
                              ) : (
                                <Sparkles className="size-3.5 text-primary shrink-0" />
                              )}
                              <span className="text-[11.5px] font-medium text-text-main group-hover:text-primary transition-colors truncate">
                                {message.selfImprovement.label}
                              </span>
                              {message.selfImprovement.version > 1 && (
                                <span className="text-[10px] font-mono text-text-muted shrink-0">v{message.selfImprovement.version}</span>
                              )}
                            </button>
                          </div>
                        )}

                        {!isStreaming && mode === "chat" && message.modeSwitchSuggestion && !dismissedModeHints[message.id] && (
                          <div className="mt-3.5 rounded-2xl glass-menu border border-primary/35 p-4 space-y-3 max-w-xl scale-in">
                            <div className="flex items-start gap-3">
                              <div className="size-9 rounded-xl bg-primary/14 text-primary flex items-center justify-center shrink-0">
                                <Bot className="size-4.5" />
                              </div>
                              <div className="min-w-0 flex-1 space-y-1.5">
                                <p className="text-xs font-semibold text-text-main">Butuh Mode Agent untuk melanjutkan</p>
                                <p className="text-xs text-text-muted leading-relaxed">{message.modeSwitchSuggestion.reason}</p>
                                {Array.isArray(message.modeSwitchSuggestion.capabilities) && message.modeSwitchSuggestion.capabilities.length > 0 && (
                                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                                    {message.modeSwitchSuggestion.capabilities.map((cap, cIdx) => (
                                      <span key={cIdx} className="px-2 py-0.5 rounded-lg glass-pill text-[10.5px] font-medium text-primary">
                                        {cap}
                                      </span>
                                    ))}
                                  </div>
                                )}
                              </div>
                            </div>
                            <div className="flex flex-wrap items-center justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => setDismissedModeHints((prev) => ({ ...prev, [message.id]: true }))}
                                className="h-8.5 px-3 rounded-xl glass-pill text-xs font-medium text-text-muted hover:text-text-main cursor-pointer"
                              >
                                Tetap di Chat
                              </button>
                              <button
                                type="button"
                                onClick={() => handleSwitchToAgentAndRun(message.id, message.modeSwitchSuggestion)}
                                className="inline-flex items-center gap-1.5 h-8.5 px-3.5 rounded-xl bg-primary text-white hover:brightness-105 text-xs font-semibold cursor-pointer"
                              >
                                <Bot className="size-3.5" />
                                <span>Pindah ke Agent &amp; Jalankan</span>
                              </button>
                            </div>
                          </div>
                        )}

                        {!isStreaming && (
                          <div className={`mt-2.5 flex items-center gap-1 flex-wrap transition-opacity ${isLastAssistant ? "opacity-85 hover:opacity-100" : "opacity-65 sm:opacity-0 sm:group-hover:opacity-100"}`}>
                            {versions.length > 1 && (
                              <div className="inline-flex items-center gap-0.5 mr-1 px-1 py-0.5 rounded-lg glass-pill text-[11px] font-mono text-text-muted">
                                <button
                                  type="button"
                                  disabled={activeVerIdx <= 0}
                                  onClick={() => handleSwitchAssistantVersion(message.id, activeVerIdx - 1)}
                                  className="p-0.5 rounded hover:text-text-main disabled:opacity-35 cursor-pointer"
                                  aria-label="Previous version"
                                >
                                  <ChevronLeft className="size-3.5" />
                                </button>
                                <span className="px-1 tabular-nums">{activeVerIdx + 1}/{versions.length}</span>
                                <button
                                  type="button"
                                  disabled={activeVerIdx >= versions.length - 1}
                                  onClick={() => handleSwitchAssistantVersion(message.id, activeVerIdx + 1)}
                                  className="p-0.5 rounded hover:text-text-main disabled:opacity-35 cursor-pointer"
                                  aria-label="Next version"
                                >
                                  <ChevronRight className="size-3.5" />
                                </button>
                              </div>
                            )}
                            {content && (
                              <button type="button" onClick={() => handleCopyMessage(message)} className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg text-[11px] text-text-muted hover:text-text-main hover:bg-black/[0.05] dark:hover:bg-white/[0.06] cursor-pointer">
                                {copiedMsgId === message.id ? <Check className="size-3.5 text-emerald-500" /> : <Copy className="size-3.5" />}
                                <span>{copiedMsgId === message.id ? "Copied" : "Copy"}</span>
                              </button>
                            )}
                            {isLastAssistant && (
                              <button type="button" onClick={() => handleRegenerateMessage(message)} disabled={isSending} className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg text-[11px] text-text-muted hover:text-text-main hover:bg-black/[0.05] dark:hover:bg-white/[0.06] cursor-pointer disabled:opacity-40">
                                <RotateCcw className="size-3.5" />
                                <span>Retry</span>
                              </button>
                            )}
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

          {showScrollDown && (
            <button
              type="button"
              onClick={scrollToBottomNow}
              className="sticky bottom-4 left-1/2 -translate-x-1/2 z-20 mx-auto flex items-center justify-center size-9 rounded-full glass-menu border border-border/60 text-text-main hover:text-primary shadow-lg transition-all cursor-pointer"
              title="Scroll to bottom"
              aria-label="Scroll to bottom"
            >
              <ArrowDown className="size-4" />
            </button>
          )}
        </div>

        <div className="relative z-30 shrink-0 px-3 sm:px-6 pb-3 sm:pb-5 pt-2 bg-gradient-to-t from-bg/75 via-bg/40 to-transparent backdrop-blur-xl">
          <LiveTaskTracker
            plan={sessionPlan}
            isRunning={isSending}
            onClear={handleClearSessionPlan}
          />

          {btwCard && (
            <div className="mx-auto mb-2.5 w-full max-w-3xl scale-in">
              <div className="rounded-2xl glass-menu border border-primary/35 p-3.5 sm:p-4 space-y-2.5 shadow-xl">
                <div className="flex items-start justify-between gap-2.5">
                  <div className="flex items-start gap-2.5 min-w-0 flex-1">
                    <div className="size-7 rounded-xl bg-primary/14 text-primary flex items-center justify-center shrink-0 mt-0.5">
                      <MessageCircleQuestion className="size-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-[11px] font-mono font-bold text-primary">/btw</span>
                        <span className="text-[10.5px] text-text-muted">Side answer · not added to chat history</span>
                      </div>
                      <p className="text-xs font-semibold text-text-main mt-0.5 break-words">{btwCard.question}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {btwCard.answer && !btwCard.loading && (
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(btwCard.answer);
                            setBtwCopied(true);
                            setTimeout(() => setBtwCopied(false), 1500);
                          } catch {}
                        }}
                        className="size-7 rounded-lg glass-pill text-text-muted hover:text-text-main inline-flex items-center justify-center cursor-pointer"
                        title="Copy answer"
                      >
                        {btwCopied ? <Check className="size-3.5 text-emerald-500" /> : <Copy className="size-3.5" />}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        if (btwAbortRef.current) {
                          try { btwAbortRef.current.abort(); } catch {}
                        }
                        setBtwCard(null);
                      }}
                      className="size-7 rounded-lg glass-pill text-text-muted hover:text-rose-500 inline-flex items-center justify-center cursor-pointer"
                      title="Dismiss"
                    >
                      <X className="size-3.5" />
                    </button>
                  </div>
                </div>

                <div className="max-h-56 overflow-y-auto custom-scrollbar pl-9.5 pr-1 text-xs sm:text-[13px] leading-relaxed text-text-main">
                  {btwCard.error ? (
                    <p className="text-rose-500">{btwCard.error}</p>
                  ) : btwCard.answer ? (
                    <MarkdownContent content={btwCard.answer} />
                  ) : (
                    <div className="inline-flex items-center gap-2 text-text-muted py-1">
                      <Loader2 className="size-3.5 animate-spin text-primary" /><span>Thinking...</span>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {queuedPrompts.length > 0 && (
            <div className="mx-auto mb-2 w-full max-w-3xl space-y-1.5">
              {queuedPrompts.map((item, idx) => (
                <div key={item.id || idx} className="rounded-2xl bg-primary/10 border border-primary/30 px-3.5 py-2 flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    {item.kind === "task" ? <ListChecks className="size-3.5 text-primary shrink-0" /> : <Clock className="size-3.5 text-primary shrink-0" />}
                    <span className="font-semibold text-primary shrink-0">
                      {item.kind === "task" ? `Queued /task #${idx + 1}:` : `Queued #${idx + 1}:`}
                    </span>
                    <span className="text-text-main truncate">{item.label || item.text || `${item.attachments?.length} attachment(s)`}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setQueuedPrompts((prev) => prev.filter((q) => q.id !== item.id))}
                    className="p-1 rounded-lg text-text-muted hover:text-rose-500 cursor-pointer shrink-0"
                    title="Remove from queue"
                  >
                    <X className="size-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {attachments.length > 0 && (
            <div className="mx-auto mb-2.5 flex w-full max-w-3xl flex-wrap items-end gap-2.5 px-1">
              {attachments.map((attachment) => {
                const imgSrc = attachment.url || attachment.dataUrl;
                if (attachment.kind === "image" && imgSrc) {
                  return (
                    <div key={attachment.id} className="relative group size-16 sm:size-18 rounded-2xl overflow-hidden shadow-md shrink-0">
                      <img src={imgSrc} alt="Preview" className="size-full object-cover cursor-pointer" onClick={() => setLightboxImage({ src: imgSrc, name: attachment.name })} />
                      <button type="button" onClick={() => setAttachments((p) => p.filter((x) => x.id !== attachment.id))} className="absolute top-1 right-1 size-5 rounded-full bg-black/65 text-white hover:bg-rose-500 flex items-center justify-center cursor-pointer" aria-label="Remove"><X className="size-3" /></button>
                    </div>
                  );
                }
                const DocIcon = attachment.kind === "audio" ? Music : attachment.kind === "video" ? Film : getDocumentIcon(attachment.ext);
                const busyLabel = attachment.uploading ? "Uploading..." : attachment.extracting ? "Reading..." : `${attachment.ext || attachment.kind} · ${formatFileSize(attachment.size)}`;
                return (
                  <div key={attachment.id} className="relative flex items-center gap-2.5 rounded-2xl bg-black/[0.04] dark:bg-white/[0.06] backdrop-blur-md pl-2.5 pr-8 py-2 max-w-[235px] shrink-0">
                    <button type="button" onClick={() => !attachment.uploading && !attachment.extracting && openInWorkspaceArtifact(attachment)} className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer">
                      <div className="size-9 rounded-xl bg-primary/14 text-primary flex items-center justify-center shrink-0">
                        {attachment.uploading || attachment.extracting ? <Loader2 className="size-4 animate-spin" /> : <DocIcon className="size-4" />}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-medium text-text-main truncate">{attachment.name}</p>
                        <p className="text-[10px] font-mono text-text-muted uppercase">{busyLabel}</p>
                      </div>
                    </button>
                    <button type="button" onClick={() => setAttachments((p) => p.filter((x) => x.id !== attachment.id))} className="absolute top-1.5 right-1.5 size-5 rounded-full bg-black/15 dark:bg-white/15 text-text-muted hover:text-rose-500 flex items-center justify-center cursor-pointer" aria-label="Remove"><X className="size-3" /></button>
                  </div>
                );
              })}
            </div>
          )}

          <div className="mx-auto w-full max-w-3xl" ref={composerControlsRef}>
            <div className="relative rounded-3xl glass-modal p-3 sm:p-3.5 transition-all focus-within:border-primary/45 focus-within:shadow-[var(--shadow-warm)]">
              {showSlashMenu && (slashSkillItems.length > 0 || slashQuickActions.length > 0) && (
                <div className="absolute left-0 right-0 bottom-[calc(100%+12px)] z-40 rounded-2xl glass-menu p-3 scale-in space-y-2.5">
                  <div className="flex items-center justify-between gap-2 px-1 pb-2 border-b border-border/50">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-text-muted">
                      <Wand2 className="size-3.5 text-primary" /><span>Skills &amp; Commands</span>
                    </div>
                    <button type="button" onClick={() => { setSlashMenuForceOpen(false); setWorkspaceTab("skills"); setWorkspaceOpen(true); }} className="text-[11px] font-semibold text-primary hover:underline cursor-pointer">+ Install Skill</button>
                  </div>

                  {slashQuickActions.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2">
                      {slashQuickActions.map((act) => {
                        const ActIcon = act.icon;
                        return (
                          <button
                            key={act.slug}
                            type="button"
                            onClick={() => handleSelectSlashItem(act)}
                            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-xl glass-pill text-xs font-medium text-text-main hover:border-primary/40 hover:text-primary transition-colors cursor-pointer"
                          >
                            <ActIcon className="size-3.5 text-primary" />
                            <span>/{act.slug}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {slashSkillItems.length > 0 && (
                    <div className="max-h-56 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-2 custom-scrollbar pt-0.5">
                      {slashSkillItems.map((item) => {
                        const agentOnly = Array.isArray(item.modes) && !item.modes.includes("chat");
                        return (
                          <button
                            key={item.slug}
                            type="button"
                            onClick={() => handleSelectSlashItem({ ...item, isAction: false })}
                            className="flex items-start justify-between gap-2.5 px-3 py-2.5 rounded-xl border border-transparent bg-black/[0.03] dark:bg-white/[0.04] hover:border-primary/30 hover:bg-black/[0.05] dark:hover:bg-white/[0.07] text-left transition-colors cursor-pointer"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5">
                                <code className="text-xs font-mono font-bold text-primary truncate">/{item.slug}</code>
                                {agentOnly && (
                                  <span className="px-1.5 py-0.5 rounded bg-primary/12 text-primary text-[9.5px] font-semibold uppercase shrink-0">Agent</span>
                                )}
                              </div>
                              <p className="text-[11px] text-text-muted truncate mt-1">{item.description || item.name}</p>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {attachMenuOpen && (
                <div className="absolute left-0 bottom-[calc(100%+12px)] z-40 w-[min(344px,100%)] max-h-[68vh] overflow-y-auto custom-scrollbar rounded-2xl glass-menu p-3 scale-in">
                  <div className="px-2.5 pt-0.5 pb-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-text-muted">Lampiran</div>
                  <div className="space-y-1">
                    <button type="button" onClick={() => { setAttachMenuOpen(false); cameraInputRef.current?.click(); }} className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left text-xs font-medium text-text-main hover:bg-black/[0.05] dark:hover:bg-white/[0.07] cursor-pointer">
                      <Camera className="size-4 text-primary shrink-0" /><div><p className="font-semibold">Ambil Foto</p><p className="text-[11px] text-text-muted mt-0.5">Foto langsung dari kamera</p></div>
                    </button>
                    <button type="button" onClick={() => { setAttachMenuOpen(false); imageInputRef.current?.click(); }} className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left text-xs font-medium text-text-main hover:bg-black/[0.05] dark:hover:bg-white/[0.07] cursor-pointer">
                      <ImageIcon className="size-4 text-sky-500 shrink-0" /><div><p className="font-semibold">Tambahkan Media</p><p className="text-[11px] text-text-muted mt-0.5">Gambar, Audio, atau Video</p></div>
                    </button>
                    <button type="button" onClick={() => { setAttachMenuOpen(false); docInputRef.current?.click(); }} className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left text-xs font-medium text-text-main hover:bg-black/[0.05] dark:hover:bg-white/[0.07] cursor-pointer">
                      <FileText className="size-4 text-emerald-500 shrink-0" /><div><p className="font-semibold">Tambahkan File</p><p className="text-[11px] text-text-muted mt-0.5">PDF, DOCX, XLSX, PPTX, ZIP, kode</p></div>
                    </button>
                  </div>

                  <div className="my-2.5 border-t border-border/50" />
                  <div className="px-2.5 pt-0.5 pb-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-text-muted">Kemampuan</div>
                  <div className="space-y-1">
                    {mode === "chat" && (
                      <button type="button" onClick={() => setChatWebSearch((v) => !v)} className="w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl text-left text-xs font-medium text-text-main hover:bg-black/[0.05] dark:hover:bg-white/[0.07] cursor-pointer">
                        <span className="flex items-center gap-3 min-w-0"><Globe className="size-4 text-sky-500 shrink-0" /><span className="min-w-0"><span className="block font-semibold">Web Search</span><span className="block text-[11px] text-text-muted mt-0.5">Cari info terbaru + sumber</span></span></span>
                        <span className={`h-5 w-9 rounded-full p-0.5 transition-colors shrink-0 ${chatWebSearch ? "bg-sky-500" : "bg-black/20 dark:bg-white/20"}`}><span className={`block size-4 rounded-full bg-white shadow transition-transform ${chatWebSearch ? "translate-x-4" : "translate-x-0"}`} /></span>
                      </button>
                    )}

                    {mode === "agent" && (
                      <button type="button" onClick={() => setPlanMode((v) => !v)} className="w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl text-left text-xs font-medium text-text-main hover:bg-black/[0.05] dark:hover:bg-white/[0.07] cursor-pointer">
                        <span className="flex items-center gap-3 min-w-0"><ClipboardCheck className="size-4 text-amber-500 shrink-0" /><span className="min-w-0"><span className="block font-semibold">Plan Mode</span><span className="block text-[11px] text-text-muted mt-0.5">Setujui rencana sebelum eksekusi</span></span></span>
                        <span className={`h-5 w-9 rounded-full p-0.5 transition-colors shrink-0 ${planMode ? "bg-amber-500" : "bg-black/20 dark:bg-white/20"}`}><span className={`block size-4 rounded-full bg-white shadow transition-transform ${planMode ? "translate-x-4" : "translate-x-0"}`} /></span>
                      </button>
                    )}

                    <button type="button" onClick={() => { setAttachMenuOpen(false); setSlashMenuForceOpen(true); setTimeout(() => textareaRef.current?.focus(), 20); }} className="w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl text-left text-xs font-medium text-text-main hover:bg-black/[0.05] dark:hover:bg-white/[0.07] cursor-pointer">
                      <span className="flex items-center gap-3 min-w-0"><Slash className="size-4 text-violet-500 shrink-0" /><span className="min-w-0"><span className="block font-semibold">Skills &amp; Commands</span><span className="block text-[11px] text-text-muted mt-0.5">Panggil skill dengan /</span></span></span>
                      <span className="px-2 py-0.5 rounded-full glass-pill text-[10.5px] font-mono text-text-muted shrink-0">{skills.length}</span>
                    </button>

                    <button type="button" onClick={() => { setAttachMenuOpen(false); setToolsModalOpen(true); setToolSearch(""); setToolCategory("all"); }} className="w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl text-left text-xs font-medium text-text-main hover:bg-black/[0.05] dark:hover:bg-white/[0.07] cursor-pointer">
                      <span className="flex items-center gap-3 min-w-0"><Wrench className="size-4 text-primary shrink-0" /><span className="min-w-0"><span className="block font-semibold">Tools</span><span className="block text-[11px] text-text-muted mt-0.5">{mode === "agent" ? "Alat agent & aturan approval" : "Alat yang aktif di chat"}</span></span></span>
                      <span className="px-2 py-0.5 rounded-full bg-primary/15 text-primary text-[10.5px] font-mono font-semibold shrink-0">{enabledToolCount}</span>
                    </button>
                  </div>

                  <div className="my-2.5 border-t border-border/50" />
                  <div className="px-2.5 pt-0.5 pb-2 flex items-center justify-between gap-2">
                    <span className="text-[10.5px] font-semibold uppercase tracking-wider text-text-muted">Extended Thinking</span>
                    <span className="text-[10.5px] text-primary font-medium truncate">{activeThinkingOpt.label}</span>
                  </div>
                  <div className="flex flex-wrap gap-2 px-1.5 pb-1">
                    {THINKING_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setThinkingEffort(opt.id)}
                        title={opt.desc}
                        className={`h-8.5 px-3 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                          thinkingEffort === opt.id
                            ? "bg-primary text-white shadow-xs"
                            : "glass-pill text-text-muted hover:text-text-main hover:border-primary/35"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                  <p className="px-2.5 pt-1 text-[10.5px] text-text-muted leading-relaxed">{activeThinkingOpt.desc}</p>
                </div>
              )}

              {modeMenuOpen && (
                <div className="absolute left-0 bottom-[calc(100%+12px)] z-40 w-[min(300px,100%)] rounded-2xl glass-menu p-2.5 space-y-1.5 scale-in">
                  {[
                    { id: "chat", label: "Chat", desc: "Search, files, questions & interactive Artifacts.", icon: MessageSquare },
                    { id: "agent", label: "Agent", desc: "Autonomous execution, plans, code & VPS terminal.", icon: Bot },
                  ].map((opt) => {
                    const Icon = opt.icon;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => { setMode(opt.id); setModeMenuOpen(false); }}
                        className={`w-full flex items-start gap-3 px-3.5 py-3 rounded-xl text-left transition-colors cursor-pointer ${mode === opt.id ? "bg-primary/12 text-primary" : "text-text-main hover:bg-black/[0.05] dark:hover:bg-white/[0.07]"}`}
                      >
                        <Icon className="size-4 mt-0.5 shrink-0" />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between"><p className="text-xs font-semibold">{opt.label}</p>{mode === opt.id && <Check className="size-3.5" />}</div>
                          <p className="text-[11px] text-text-muted mt-1 leading-relaxed">{opt.desc}</p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              <textarea
                ref={textareaRef}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={handleKeyDown}
                onPaste={(e) => {
                  const pasted = Array.from(e.clipboardData?.items || []).filter((i) => i.kind === "file").map((i) => i.getAsFile()).filter(Boolean);
                  if (pasted.length > 0) processFiles(pasted);
                }}
                placeholder={
                  isSending
                    ? "Steer live, queue follow-up, or ask /btw..."
                    : activeModel
                      ? (mode === "agent" ? `Ask ${activeModel.name} agent or type / for skills & /task...` : `Message ${activeModel.name}...`)
                      : "Select a model to start..."
                }
                rows={1}
                className="w-full resize-none bg-transparent px-2 text-sm sm:text-[15px] leading-6 text-text-main outline-none placeholder:text-text-muted/60 custom-scrollbar max-h-[200px] overflow-y-auto"
              />

              <input ref={cameraInputRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { processFiles(e.target.files); e.target.value = ""; }} />
              <input ref={imageInputRef} type="file" accept={ACCEPTED_MEDIA_TYPES} multiple className="hidden" onChange={(e) => { processFiles(e.target.files); e.target.value = ""; }} />
              <input ref={docInputRef} type="file" accept={ACCEPTED_DOC_TYPES} multiple className="hidden" onChange={(e) => { processFiles(e.target.files); e.target.value = ""; }} />

              <div className="mt-2 pt-2 border-t border-border/40 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                  <button
                    type="button"
                    onClick={() => { setAttachMenuOpen((v) => !v); setModeMenuOpen(false); setSlashMenuForceOpen(false); }}
                    disabled={!activeModel || loadingData}
                    className={`relative inline-flex items-center justify-center size-9 rounded-xl border transition-all cursor-pointer disabled:opacity-40 ${attachMenuOpen ? "border-primary/40 bg-primary/12 text-primary" : "glass-pill text-text-muted hover:text-text-main hover:border-primary/35"}`}
                    title="Lampiran, skills, tools & pengaturan"
                  >
                    <Plus className={`size-4 transition-transform ${attachMenuOpen ? "rotate-45" : ""}`} />
                    {((mode === "chat" && chatWebSearch) || (mode === "agent" && planMode) || thinkingEffort !== "auto") && (
                      <span className="absolute -top-0.5 -right-0.5 size-2 rounded-full bg-primary ring-2 ring-bg" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => { setModeMenuOpen((v) => !v); setAttachMenuOpen(false); setSlashMenuForceOpen(false); }}
                    className={`inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border text-xs font-semibold transition-all cursor-pointer ${mode === "agent" ? "border-primary/35 bg-primary/10 text-primary" : "glass-pill text-text-main hover:border-primary/35"}`}
                  >
                    {mode === "agent" ? <Bot className="size-3.5" /> : <MessageSquare className="size-3.5" />}
                    <span>{mode === "agent" ? "Agent" : "Chat"}</span>
                    <ChevronDown className={`size-3.5 transition-transform ${modeMenuOpen ? "rotate-180" : ""}`} />
                  </button>

                  {mode === "chat" && chatWebSearch && (
                    <button
                      type="button"
                      onClick={() => setChatWebSearch(false)}
                      className="inline-flex items-center gap-1 h-7 px-2 rounded-lg bg-sky-500/12 text-sky-600 dark:text-sky-400 text-[11px] font-medium cursor-pointer"
                      title="Web Search aktif (klik untuk matikan)"
                    >
                      <Globe className="size-3" />
                      <span className="hidden sm:inline">Search</span>
                    </button>
                  )}
                  {mode === "agent" && planMode && (
                    <button
                      type="button"
                      onClick={() => setPlanMode(false)}
                      className="inline-flex items-center gap-1 h-7 px-2 rounded-lg bg-amber-500/12 text-amber-600 dark:text-amber-400 text-[11px] font-medium cursor-pointer"
                      title="Plan Mode aktif (klik untuk matikan)"
                    >
                      <ClipboardCheck className="size-3" />
                      <span className="hidden sm:inline">Plan</span>
                    </button>
                  )}
                  {thinkingEffort !== "auto" && (
                    <button
                      type="button"
                      onClick={() => setThinkingEffort("auto")}
                      className="inline-flex items-center gap-1 h-7 px-2 rounded-lg bg-primary/12 text-primary text-[11px] font-medium cursor-pointer"
                      title="Reset ke Auto"
                    >
                      <Brain className="size-3" />
                      <span className="hidden sm:inline">{activeThinkingOpt.label}</span>
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {isSending ? (
                    <>
                      {canSend && (/^\/btw\s+/i.test(draft.trim()) && attachments.length === 0 ? (
                        <button
                          type="button"
                          onClick={sendMessage}
                          className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl bg-primary text-white hover:brightness-105 text-xs font-semibold cursor-pointer"
                          title="Ask side question without interrupting current run"
                        >
                          <MessageCircleQuestion className="size-3.5" />
                          <span>Ask /btw</span>
                        </button>
                      ) : /^\/task\s+/i.test(draft.trim()) ? (
                        <button
                          type="button"
                          onClick={sendMessage}
                          className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl bg-primary text-white hover:brightness-105 text-xs font-semibold cursor-pointer"
                          title="Queue task to run right after current run finishes without interrupting"
                        >
                          <ListChecks className="size-3.5" />
                          <span>Queue /task</span>
                        </button>
                      ) : (
                        <>
                          {attachments.length === 0 && (
                            <button
                              type="button"
                              onClick={sendMessage}
                              className="inline-flex items-center gap-1 h-9 px-2.5 rounded-xl bg-primary/14 border border-primary/35 text-primary hover:bg-primary/20 text-xs font-semibold cursor-pointer"
                              title="Send live guidance into current run"
                            >
                              <CornerDownRight className="size-3.5" />
                              <span className="hidden sm:inline">Steer</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={handleQueueCurrentDraft}
                            className="inline-flex items-center gap-1 h-9 px-2.5 rounded-xl glass-pill hover:border-primary/40 text-text-main text-xs font-medium cursor-pointer"
                            title="Queue message to run right after this finishes"
                          >
                            <Clock className="size-3.5 text-primary" />
                            <span className="hidden sm:inline">Queue</span>
                          </button>
                        </>
                      ))}
                      <button type="button" onClick={handleStop} aria-label="Stop" title="Stop" className="size-9 rounded-xl border border-rose-500/35 bg-rose-500/15 text-rose-500 hover:bg-rose-500/25 inline-flex items-center justify-center cursor-pointer">
                        <Square className="size-3.5 fill-current" />
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={sendMessage}
                      disabled={!canSend}
                      aria-label="Send"
                      title="Send"
                      className={`size-9 rounded-xl inline-flex items-center justify-center transition-all ${canSend ? "bg-gradient-to-b from-brand-400 to-brand-600 text-white shadow-[0_4px_14px_-4px_rgba(229,106,74,0.55)] hover:brightness-105 cursor-pointer" : "glass-pill text-text-muted/45 cursor-not-allowed"}`}
                    >
                      <ArrowUp className="size-4" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <WorkspacePanel
        isOpen={workspaceOpen}
        activeTab={workspaceTab}
        onTabChange={(t) => setWorkspaceTab(t)}
        sessionId={sessionId || "default"}
        artifact={activeArtifact}
        allArtifacts={sessionArtifacts}
        onSelectArtifact={(item) => setActiveArtifact(item)}
        files={workspaceFiles}
        folders={workspaceFolders}
        plan={sessionPlan}
        isRunning={isSending}
        skills={skills}
        memories={memories}
        loadingFiles={workspaceLoading}
        onClose={() => setWorkspaceOpen(false)}
        onRefreshFiles={() => refreshWorkspace(sessionId)}
        onRefreshSkills={refreshSkills}
        onRefreshMemories={refreshMemories}
        onClearPlan={handleClearSessionPlan}
        onAttachToChat={(file) => {
          setDraft((prev) => `${prev ? `${prev}\n` : ""}Please inspect workspace file \`${file.path}\`.`);
          setTimeout(() => textareaRef.current?.focus(), 20);
        }}
        onInvokeSkill={(skill) => {
          const supportsChat = !Array.isArray(skill.modes) || skill.modes.includes("chat");
          if (mode !== "agent" && !supportsChat) setMode("agent");
          setDraft(`/${skill.slug} `);
          setTimeout(() => textareaRef.current?.focus(), 20);
        }}
      />

      {lightboxImage && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/75 backdrop-blur-md fade-in" onClick={() => setLightboxImage(null)}>
          <div className="relative max-w-4xl max-h-[88vh] flex flex-col items-center gap-3" onClick={(e) => e.stopPropagation()}>
            <button type="button" onClick={() => setLightboxImage(null)} className="absolute -top-3 -right-3 size-9 rounded-full bg-black/75 text-white hover:bg-rose-500 flex items-center justify-center cursor-pointer shadow-lg">
              <X className="size-4" />
            </button>
            <img src={lightboxImage.src} alt={lightboxImage.name || "Image"} className="max-h-[82vh] max-w-full rounded-2xl object-contain shadow-2xl" />
          </div>
        </div>
      )}

      {samplingModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/45 backdrop-blur-sm fade-in" onClick={() => setSamplingModalOpen(false)}>
          <div className="w-full max-w-md rounded-3xl glass-menu p-5 space-y-4 scale-in" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="size-4 text-primary" />
                <p className="text-sm font-semibold text-text-main">System Prompt &amp; Sampling</p>
              </div>
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => setSampling({ systemPrompt: "", temperature: "", topP: "", maxTokens: "" })} className="text-xs font-medium text-primary hover:underline cursor-pointer">Reset</button>
                <button type="button" onClick={() => setSamplingModalOpen(false)} className="size-8 rounded-xl glass-pill text-text-muted hover:text-text-main flex items-center justify-center cursor-pointer"><X className="size-4" /></button>
              </div>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-text-muted">System Prompt</label>
              <textarea
                value={sampling.systemPrompt}
                onChange={(e) => setSampling((s) => ({ ...s, systemPrompt: e.target.value }))}
                placeholder="Optional custom persona, output format, or rules..."
                rows={4}
                className="w-full p-3 rounded-2xl glass-input text-xs sm:text-sm text-text-main resize-none focus:outline-none"
              />
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-text-muted">Temp (0-2)</label>
                <input type="number" step="0.1" min="0" max="2" value={sampling.temperature} onChange={(e) => setSampling((s) => ({ ...s, temperature: e.target.value }))} placeholder="auto" className="w-full h-9 px-2.5 rounded-xl glass-input text-xs font-mono text-text-main focus:outline-none" />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-text-muted">Top-P</label>
                <input type="number" step="0.05" min="0" max="1" value={sampling.topP} onChange={(e) => setSampling((s) => ({ ...s, topP: e.target.value }))} placeholder="auto" className="w-full h-9 px-2.5 rounded-xl glass-input text-xs font-mono text-text-main focus:outline-none" />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-text-muted">Max Tokens</label>
                <input type="number" min="16" value={sampling.maxTokens} onChange={(e) => setSampling((s) => ({ ...s, maxTokens: e.target.value }))} placeholder="auto" className="w-full h-9 px-2.5 rounded-xl glass-input text-xs font-mono text-text-main focus:outline-none" />
              </div>
            </div>
            <button type="button" onClick={() => setSamplingModalOpen(false)} className="w-full h-10 rounded-xl bg-primary text-white text-xs font-semibold cursor-pointer">Done</button>
          </div>
        </div>
      )}

      {toolsModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/45 backdrop-blur-sm fade-in" onClick={() => setToolsModalOpen(false)}>
          <div className="w-full max-w-xl max-h-[84vh] flex flex-col overflow-hidden rounded-3xl glass-menu scale-in" onClick={(e) => e.stopPropagation()}>
            <div className="p-4 border-b border-border/60 flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2">
                <Wrench className="size-4 text-primary" />
                <p className="text-sm font-semibold text-text-main">
                  {mode === "agent" ? "Agent Tools" : "Chat Tools"} ({enabledToolCount}/{modeToolsCatalog.length})
                </p>
              </div>
              <button type="button" onClick={() => setToolsModalOpen(false)} className="size-8 rounded-xl glass-pill text-text-muted hover:text-text-main flex items-center justify-center cursor-pointer"><X className="size-4" /></button>
            </div>
            <div className="p-3.5 border-b border-border/50 shrink-0 space-y-2.5">
              <div className="relative">
                <Search className="size-3.5 text-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={toolSearch}
                  onChange={(e) => setToolSearch(e.target.value)}
                  placeholder="Search tools..."
                  className="w-full h-9 pl-9 pr-3 rounded-xl glass-input text-xs text-text-main focus:outline-none"
                />
              </div>
              <div className="flex items-center gap-1.5 overflow-x-auto custom-scrollbar pb-0.5">
                {[
                  { id: "all", label: "All" },
                  { id: "search", label: "Search" },
                  { id: "interaction", label: "Q&A / Plan" },
                  { id: "artifacts", label: "Artifacts" },
                  { id: "files", label: "Files" },
                  { id: "compute", label: "Compute" },
                  ...(mode === "agent" ? [{ id: "vps", label: "VPS & Git" }] : []),
                  { id: "skills", label: "Skills & Mem" },
                ].map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setToolCategory(cat.id)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                      toolCategory === cat.id ? "bg-primary text-white" : "glass-pill text-text-muted hover:text-text-main"
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>
              {mode === "agent" && (
                <>
                  <div className="flex items-center justify-between gap-3 rounded-2xl glass-subcard px-3.5 py-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <ShieldCheck className={`size-4 shrink-0 ${autoApproveAll ? "text-emerald-500" : "text-text-muted"}`} />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-text-main">Auto-approve non-terminal tools</p>
                        <p className="text-[10px] text-text-muted">VPS Terminal always requires approval unless Always Allowed</p>
                      </div>
                    </div>
                    <button type="button" onClick={() => setAutoApproveAll((v) => !v)} className={`h-6 w-11 rounded-full p-0.5 transition-colors cursor-pointer shrink-0 ${autoApproveAll ? "bg-emerald-500" : "bg-black/20 dark:bg-white/20"}`}>
                      <span className={`block size-5 rounded-full bg-white shadow transition-transform ${autoApproveAll ? "translate-x-5" : "translate-x-0"}`} />
                    </button>
                  </div>
                  {Object.keys(alwaysAllowedTools).length > 0 && (
                    <button type="button" onClick={() => setAlwaysAllowedTools({})} className="text-xs font-medium text-amber-500 hover:underline cursor-pointer">
                      Reset Always-Allow Rules ({Object.keys(alwaysAllowedTools).length})
                    </button>
                  )}
                </>
              )}
            </div>
            <div className="flex-1 overflow-y-auto p-3.5 grid grid-cols-1 sm:grid-cols-2 gap-2 custom-scrollbar">
              {filteredModalTools.map((tool) => {
                const Icon = tool.icon;
                const active = mode === "chat" && !chatWebSearch && (tool.id === "web_search" || tool.id === "web_fetch")
                  ? false
                  : Boolean(enabledTools[tool.id]);
                return (
                  <button
                    key={tool.id}
                    type="button"
                    onClick={() => {
                      if (mode === "chat" && (tool.id === "web_search" || tool.id === "web_fetch") && !chatWebSearch) {
                        setChatWebSearch(true);
                        setEnabledTools((prev) => ({ ...prev, [tool.id]: true }));
                        return;
                      }
                      setEnabledTools((prev) => ({ ...prev, [tool.id]: !prev[tool.id] }));
                    }}
                    className={`flex items-center justify-between gap-2 p-2.5 rounded-xl border text-left transition-all cursor-pointer ${active ? "border-primary/35 bg-primary/8" : "glass-subcard opacity-65"}`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <Icon className={`size-3.5 shrink-0 ${active ? "text-primary" : "text-text-muted"}`} />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-text-main truncate">{tool.label}</p>
                        <p className="text-[10px] text-text-muted truncate">{tool.desc}</p>
                      </div>
                    </div>
                    <span className={`size-4 rounded-md border flex items-center justify-center shrink-0 ${active ? "bg-primary border-primary text-white" : "border-border/80"}`}>
                      {active && <Check className="size-3" />}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {modelMenuOpen && (
        <div className="fixed inset-0 z-50 flex items-start sm:items-center justify-center p-3 sm:p-6 bg-black/45 backdrop-blur-sm fade-in" onClick={() => setModelMenuOpen(false)}>
          <div className="w-full max-w-2xl max-h-[82vh] flex flex-col overflow-hidden rounded-3xl glass-menu scale-in" onClick={(e) => e.stopPropagation()}>
            <div className="border-b border-border/60 p-4 flex flex-col gap-3 shrink-0">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <p className="text-sm font-semibold text-text-main">Select Model</p>
                  <span className="px-2 py-0.5 rounded-full glass-pill text-[11px] font-mono text-text-muted">{totalModelCount} available</span>
                </div>
                <button type="button" onClick={() => setModelMenuOpen(false)} className="size-8 rounded-xl glass-pill text-text-muted hover:text-text-main flex items-center justify-center cursor-pointer"><X className="size-4" /></button>
              </div>
              <div className="relative">
                <Search className="size-4 text-text-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input ref={searchInputRef} type="text" value={modelSearch} onChange={(e) => setModelSearch(e.target.value)} placeholder="Search provider, combo, or model..." className="w-full h-10 pl-10 pr-9 rounded-xl glass-input text-xs sm:text-sm text-text-main focus:outline-none" />
                {modelSearch && <button type="button" onClick={() => setModelSearch("")} className="absolute right-3 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-main cursor-pointer"><X className="size-4" /></button>}
              </div>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-3.5 custom-scrollbar">
              {filteredProviderGroups.length === 0 ? (
                <div className="py-12 text-center text-xs text-text-muted">No matching models found.</div>
              ) : filteredProviderGroups.map((group) => {
                const isCustomGroup = isOpenAICompatibleProvider(group.providerId) || isAnthropicCompatibleProvider(group.providerId);
                const groupIconSrc = group.providerId === "__combos__" ? null : isCustomGroup ? getCustomProviderFaviconSrc(group.baseUrl) : getProviderIconSrc(group.providerId);
                return (
                  <div key={group.providerId} className="rounded-2xl glass-subcard p-3.5">
                    <div className="flex items-center justify-between gap-2 mb-3 px-0.5">
                      <div className="flex items-center gap-2 min-w-0">
                        {group.providerId === "__combos__" ? <Layers className="size-4 text-primary shrink-0" /> : <ProviderIcon src={groupIconSrc} fallbackSrc={isCustomGroup ? CUSTOM_PROVIDER_FALLBACK_ICON : null} alt={group.providerName} size={18} className="size-4.5 object-contain rounded shrink-0" fallbackText={group.providerName.slice(0, 2).toUpperCase()} />}
                        <p className="text-xs font-semibold text-text-main truncate">{group.providerName}</p>
                      </div>
                      <Badge size="sm" variant="default">{group.models.length}</Badge>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {group.models.map((model) => {
                        const isActive = model.id === activeModel?.id;
                        return (
                          <button key={model.id} type="button" onClick={() => handleSelectModel(model.id)} className={`rounded-xl border px-3.5 py-2.5 text-left transition-all cursor-pointer min-w-0 ${isActive ? "border-primary/50 bg-primary/12 text-text-main" : "glass-pill hover:border-primary/35 text-text-main"}`}>
                            <div className="flex items-start justify-between gap-2 min-w-0">
                              <div className="min-w-0 flex-1">
                                <p className="truncate text-xs font-semibold text-text-main">{model.name}</p>
                                <p className="truncate text-[10px] font-mono text-text-muted mt-0.5">{model.requestModel}</p>
                              </div>
                              {isActive && <Check className="size-3.5 text-primary shrink-0 mt-0.5" />}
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
        <div className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-xs fade-in" onClick={() => setSessionsDrawerOpen(false)}>
          <div className="w-full max-w-sm h-full flex flex-col glass-menu border-l border-border/60 rounded-none sm:rounded-l-3xl overflow-hidden" onClick={(e) => e.stopPropagation()}>
            <div className="px-4 py-3.5 border-b border-border/60 flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2">
                <History className="size-4 text-primary" />
                <p className="text-sm font-semibold text-text-main">Sessions</p>
                <span className="px-2 py-0.5 rounded-full glass-pill text-[10px] font-mono text-text-muted">{sessionList.length}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <button type="button" onClick={handleNewChat} className="inline-flex items-center gap-1 h-8 px-2.5 rounded-xl bg-primary text-white text-xs font-semibold cursor-pointer"><Plus className="size-3.5" />New</button>
                <button type="button" onClick={() => setSessionsDrawerOpen(false)} className="size-8 rounded-xl glass-pill text-text-muted hover:text-text-main flex items-center justify-center cursor-pointer"><X className="size-4" /></button>
              </div>
            </div>
            <div className="p-3 border-b border-border/45 shrink-0">
              <div className="relative">
                <Search className="size-3.5 text-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input type="text" value={sessionSearch} onChange={(e) => setSessionSearch(e.target.value)} placeholder="Search conversations..." className="w-full h-9 pl-9 pr-3 rounded-xl glass-input text-xs text-text-main focus:outline-none" />
              </div>
            </div>
            <div className="flex-1 overflow-y-auto p-3 space-y-2 custom-scrollbar">
              {filteredSessions.length === 0 ? (
                <div className="py-12 text-center text-xs text-text-muted rounded-2xl border border-dashed border-border/60">No saved conversations yet.</div>
              ) : filteredSessions.map((session) => {
                const isActive = session.id === sessionId;
                const isRenaming = renamingSessionId === session.id;
                return (
                  <div key={session.id} className={`group rounded-2xl border p-3 transition-all ${isActive ? "border-primary/45 bg-primary/10" : "glass-subcard hover:border-primary/30"}`}>
                    {isRenaming ? (
                      <form onSubmit={(e) => { e.preventDefault(); handleSaveRename(session.id); }} className="flex items-center gap-1.5">
                        <input type="text" value={renameText} onChange={(e) => setRenameText(e.target.value)} className="flex-1 h-8 px-2.5 rounded-lg glass-input text-xs text-text-main focus:outline-none" autoFocus />
                        <button type="submit" className="size-8 rounded-lg bg-primary text-white flex items-center justify-center cursor-pointer"><Check className="size-3.5" /></button>
                      </form>
                    ) : (
                      <div className="flex items-start gap-2">
                        <button type="button" onClick={() => handleSelectSession(session.id)} className="min-w-0 flex-1 text-left cursor-pointer">
                          <div className="flex items-center gap-1.5">
                            {session.isRunning && <span className="size-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />}
                            {session.mode === "agent" ? <Bot className="size-3.5 text-primary shrink-0" /> : <MessageSquare className="size-3.5 text-text-muted shrink-0" />}
                            <p className="truncate text-xs font-semibold text-text-main">{session.title}</p>
                          </div>
                          {session.preview && <p className="mt-1 truncate text-[11px] text-text-muted">{session.preview}</p>}
                          <div className="mt-1.5 flex items-center gap-2 text-[10px] font-mono text-text-muted flex-wrap">
                            <span className="truncate max-w-[130px]">{session.modelName || "Model"}</span>
                            <span>·</span>
                            <span>{formatRelativeTime(session.updatedAt)}</span>
                            {session.hasPendingQuestion && <span className="text-primary font-semibold">· Question</span>}
                            {session.hasPendingPlanApproval && <span className="text-amber-500 font-semibold">· Plan</span>}
                            {session.hasPendingApproval && <span className="text-amber-500 font-semibold">· Approval</span>}
                          </div>
                        </button>
                        <div className="flex items-center gap-1 shrink-0">
                          <button type="button" onClick={() => { setRenamingSessionId(session.id); setRenameText(session.title); }} className="size-7 rounded-lg glass-pill text-text-muted hover:text-text-main flex items-center justify-center cursor-pointer" title="Rename"><Pencil className="size-3" /></button>
                          <button type="button" onClick={() => setDeleteConfirmSession({ id: session.id, title: session.title || "this session" })} className="size-7 rounded-lg bg-rose-500/10 text-rose-500 hover:bg-rose-500/20 flex items-center justify-center cursor-pointer" title="Delete"><Trash2 className="size-3" /></button>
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

      {deleteConfirmSession && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm fade-in"
          onClick={() => !deletingSession && setDeleteConfirmSession(null)}
        >
          <div className="w-full max-w-sm rounded-3xl glass-menu p-5 space-y-4 scale-in" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start gap-3">
              <div className="size-10 rounded-2xl bg-rose-500/14 text-rose-500 flex items-center justify-center shrink-0">
                <Trash2 className="size-5" />
              </div>
              <div className="min-w-0 flex-1 space-y-1">
                <p className="text-sm font-semibold text-text-main">Hapus Sesi Ini?</p>
                <p className="text-xs font-medium text-text-main truncate">{deleteConfirmSession.title}</p>
                <p className="text-xs text-text-muted leading-relaxed pt-0.5">
                  Semua server/port aktif, background process, dan file workspace di sesi ini akan otomatis dihentikan dan dibersihkan agar VPS tetap lega.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={deletingSession}
                onClick={() => setDeleteConfirmSession(null)}
                className="h-9 px-3.5 rounded-xl glass-pill text-xs font-semibold text-text-muted hover:text-text-main cursor-pointer disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={deletingSession}
                onClick={handleConfirmDeleteSession}
                className="inline-flex items-center gap-1.5 h-9 px-4 rounded-xl bg-rose-500 text-white hover:bg-rose-600 text-xs font-semibold cursor-pointer disabled:opacity-60"
              >
                {deletingSession ? <Loader2 className="size-3.5 animate-spin" /> : <Trash2 className="size-3.5" />}
                <span>{deletingSession ? "Membersihkan..." : "Hapus & Bersihkan"}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
