"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  X,
  FolderOpen,
  Folder,
  ChevronRight,
  ChevronDown,
  Terminal,
  Wand2,
  Upload,
  FilePlus2,
  RefreshCw,
  Eye,
  Code2,
  Download,
  Trash2,
  FileText,
  FileCode,
  FileSpreadsheet,
  Image as ImageIcon,
  Music,
  Film,
  Search,
  Paperclip,
  Play,
  Plus,
  Loader2,
  CheckCircle2,
  XCircle,
  CircleDashed,
  Brain,
  Server,
  Archive,
  Maximize2,
  Minimize2,
  Copy,
  Check,
  Pencil,
  Save,
  ListChecks,
  OctagonX,
  ActivitySquare,
  PanelLeft,
  WrapText,
  MoreHorizontal,
  ExternalLink,
  RotateCw,
  Monitor,
  Tablet,
  Smartphone,
  SlidersHorizontal,
  Globe,
  FolderPlus,
  FolderInput,
  FolderUp,
  CheckSquare,
} from "lucide-react";
import { ConfirmModal } from "@/shared/components";
import { useTheme } from "@/shared/hooks/useTheme";
import { useTranslate } from "@/i18n/useTranslate";
import MarkdownContent from "./MarkdownContent";
import CodeEditorSurface from "./CodeEditorSurface";

const CODE_EXTS = new Set(["js", "mjs", "cjs", "ts", "tsx", "jsx", "py", "go", "rs", "java", "c", "cpp", "h", "sh", "bash", "zsh", "sql", "json", "xml", "yaml", "yml", "html", "htm", "css", "scss", "toml", "ini", "env", "svg"]);
const TEXT_EDITABLE_EXTS = new Set(["md", "markdown", "txt", "csv", "tsv", "json", "html", "htm", "css", "scss", "js", "mjs", "cjs", "ts", "tsx", "jsx", "py", "go", "rs", "java", "c", "cpp", "h", "sh", "bash", "zsh", "sql", "yaml", "yml", "xml", "log", "ini", "toml", "env", "svg", "mermaid", "mmd"]);
const PREVIEWABLE_EXTS = new Set(["html", "htm", "md", "markdown", "svg", "mermaid", "mmd", "csv", "tsv", "pdf", "png", "jpg", "jpeg", "webp", "gif", "avif", "mp4", "webm", "mp3", "wav"]);

function formatBytes(bytes = 0) {
  const n = Number(bytes || 0);
  if (!n) return "0 B";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

function getFileVisual(file) {
  const ext = String(file?.ext || "").toLowerCase();
  if (file?.kind === "image" || ["png", "jpg", "jpeg", "webp", "gif", "avif"].includes(ext)) return { Icon: ImageIcon, color: "text-pink-500" };
  if (file?.kind === "audio" || ["mp3", "wav", "ogg", "m4a"].includes(ext)) return { Icon: Music, color: "text-violet-500" };
  if (file?.kind === "video" || ["mp4", "webm", "mov"].includes(ext)) return { Icon: Film, color: "text-fuchsia-500" };
  if (ext === "zip") return { Icon: Archive, color: "text-amber-500" };
  if (["csv", "tsv", "xlsx"].includes(ext)) return { Icon: FileSpreadsheet, color: "text-emerald-500" };
  if (["js", "mjs", "cjs"].includes(ext)) return { Icon: FileCode, color: "text-amber-400" };
  if (["ts", "tsx"].includes(ext)) return { Icon: FileCode, color: "text-sky-500" };
  if (ext === "jsx") return { Icon: FileCode, color: "text-cyan-500" };
  if (ext === "py") return { Icon: FileCode, color: "text-emerald-500" };
  if (["html", "htm"].includes(ext)) return { Icon: FileCode, color: "text-orange-500" };
  if (["css", "scss"].includes(ext)) return { Icon: FileCode, color: "text-blue-500" };
  if (["json", "yaml", "yml", "toml"].includes(ext)) return { Icon: FileCode, color: "text-yellow-500" };
  if (["sh", "bash", "zsh"].includes(ext)) return { Icon: Terminal, color: "text-lime-500" };
  if (["md", "markdown"].includes(ext)) return { Icon: FileText, color: "text-indigo-400" };
  if (ext === "svg") return { Icon: ImageIcon, color: "text-orange-400" };
  if (CODE_EXTS.has(ext)) return { Icon: FileCode, color: "text-sky-400" };
  return { Icon: FileText, color: "text-zinc-400" };
}

function getItemKey(item) {
  if (!item) return "";
  return String(item.path || item.id || item.name || "");
}

function isPreviewableItem(item) {
  if (!item) return false;
  const ext = String(item.ext || "").toLowerCase();
  return PREVIEWABLE_EXTS.has(ext) || ["image", "audio", "video"].includes(item.kind);
}

function parseCsvRows(text) {
  const lines = String(text || "").split(/\r?\n/).filter((l) => l.trim());
  return lines.slice(0, 250).map((line) => line.split(",").map((c) => c.trim().replace(/^"|"$/g, "")));
}

function isArchiveFilename(name = "") {
  const lower = String(name || "").toLowerCase();
  return lower.endsWith(".zip") || lower.endsWith(".tar.gz") || lower.endsWith(".tgz") || lower.endsWith(".tar");
}

function makeCopyTargetPath(srcPath, isFolder = false) {
  const clean = String(srcPath || "").replace(/\/+$/, "");
  const slashIdx = clean.lastIndexOf("/");
  const dir = slashIdx >= 0 ? clean.slice(0, slashIdx + 1) : "";
  const base = slashIdx >= 0 ? clean.slice(slashIdx + 1) : clean;
  if (isFolder) return `${dir}${base}-copy`;
  const dotIdx = base.lastIndexOf(".");
  if (dotIdx > 0) return `${dir}${base.slice(0, dotIdx)}-copy${base.slice(dotIdx)}`;
  return `${dir}${base}-copy`;
}

function buildNestedTree(files = [], folders = []) {
  const root = { name: "", path: "", type: "folder", children: [], childMap: new Map() };
  const ensureFolder = (folderPath) => {
    const parts = String(folderPath || "").replace(/^\/+|\/+$/g, "").split("/").filter(Boolean);
    let cur = root;
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      const curPath = parts.slice(0, i + 1).join("/");
      if (!cur.childMap.has(part)) {
        const folderNode = { name: part, path: curPath, type: "folder", children: [], childMap: new Map() };
        cur.childMap.set(part, folderNode);
        cur.children.push(folderNode);
      }
      cur = cur.childMap.get(part);
    }
    return cur;
  };
  for (const folder of folders) {
    ensureFolder(folder);
  }
  for (const file of files) {
    const rawPath = String(file.path || file.name || "").replace(/^\/+/, "");
    const parts = rawPath.split("/").filter(Boolean);
    if (!parts.length) continue;
    const parentPath = parts.length > 1 ? parts.slice(0, -1).join("/") : "";
    const parent = parentPath ? ensureFolder(parentPath) : root;
    parent.children.push({ name: parts[parts.length - 1], path: parts.join("/"), type: "file", file });
  }
  const sortNode = (node) => {
    node.children.sort((a, b) => {
      if (a.type !== b.type) return a.type === "folder" ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
    for (const ch of node.children) {
      if (ch.type === "folder") sortNode(ch);
    }
    return node;
  };
  return sortNode(root).children;
}

export default function WorkspacePanel({
  isOpen,
  activeTab = "files",
  onTabChange,
  sessionId = "",
  artifact = null,
  allArtifacts = [],
  onSelectArtifact,
  files = [],
  folders = [],
  plan = [],
  isRunning = false,
  skills = [],
  memories = [],
  loadingFiles = false,
  onClose,
  onRefreshFiles,
  onRefreshSkills,
  onRefreshMemories,
  onClearPlan,
  onAttachToChat,
  onInvokeSkill,
}) {
  const { isDark } = useTheme();
  const { t } = useTranslate();
  const [confirmAction, setConfirmAction] = useState(null);
  const [mounted, setMounted] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const [expandedFull, setExpandedFull] = useState(false);
  const [panelWidthPct, setPanelWidthPct] = useState(52);
  const [resizing, setResizing] = useState(false);

  const [canvasMode, setCanvasMode] = useState("preview");
  const [viewport, setViewport] = useState("desktop");
  const [treeOpen, setTreeOpen] = useState(true);
  const [mobileFilesDrawer, setMobileFilesDrawer] = useState(false);
  const [studioMenuOpen, setStudioMenuOpen] = useState(false);
  const [studioMenuPos, setStudioMenuPos] = useState({ top: 56, right: 16 });
  const [consoleSub, setConsoleSub] = useState("shell");
  const [detectedPorts, setDetectedPorts] = useState([]);
  const [previewTabs, setPreviewTabs] = useState([]);
  const [activePreviewTabId, setActivePreviewTabId] = useState("");
  const [closedPreviewIds, setClosedPreviewIds] = useState({});
  const [addressDraft, setAddressDraft] = useState("");

  const [selectedItem, setSelectedItem] = useState(null);
  const [fileContents, setFileContents] = useState({});
  const [draftContents, setDraftContents] = useState({});
  const [loadingKeys, setLoadingKeys] = useState({});
  const [savingKey, setSavingKey] = useState("");
  const [savedBadgeKey, setSavedBadgeKey] = useState("");
  const [wordWrap, setWordWrap] = useState(true);
  const [previewNonce, setPreviewNonce] = useState(0);
  const [copiedKey, setCopiedKey] = useState("");

  const [search, setSearch] = useState("");
  const [collapsedDirs, setCollapsedDirs] = useState({});
  const [mobileActionPath, setMobileActionPath] = useState("");
  const [draggingFiles, setDraggingFiles] = useState(false);
  const [creatingFile, setCreatingFile] = useState(false);
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [newFolderInput, setNewFolderInput] = useState("");
  const [newPath, setNewPath] = useState("");
  const [newContent, setNewContent] = useState("");
  const [selectMode, setSelectMode] = useState(false);
  const [selectedPaths, setSelectedPaths] = useState({});
  const [renamingPath, setRenamingPath] = useState("");
  const [renameTarget, setRenameTarget] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const uploadInputRef = useRef(null);
  const uploadFolderInputRef = useRef(null);
  const prevOpenTabRef = useRef({ isOpen: false, activeTab: "" });
  const lastHandledArtifactKeyRef = useRef("");
  const studioMenuRef = useRef(null);
  const studioPopoverRef = useRef(null);

  const [termCmd, setTermCmd] = useState("");
  const [termCwd, setTermCwd] = useState("workspace");
  const [termRunning, setTermRunning] = useState(false);
  const [termLogs, setTermLogs] = useState([]);
  const [copiedCmdId, setCopiedCmdId] = useState("");
  const [cmdHistory, setCmdHistory] = useState([]);
  const [histIdx, setHistIdx] = useState(-1);
  const [bgProcesses, setBgProcesses] = useState([]);
  const [openProcLogId, setOpenProcLogId] = useState("");
  const termEndRef = useRef(null);

  const [skillFilter, setSkillFilter] = useState("all");
  const [editingSkill, setEditingSkill] = useState(false);
  const [skillSlug, setSkillSlug] = useState("");
  const [skillUrl, setSkillUrl] = useState("");
  const [skillName, setSkillName] = useState("");
  const [skillDesc, setSkillDesc] = useState("");
  const [skillBody, setSkillBody] = useState("");

  const [editingMem, setEditingMem] = useState(false);
  const [memKey, setMemKey] = useState("");
  const [memContent, setMemContent] = useState("");
  const [memTags, setMemTags] = useState("");

  useEffect(() => {
    setMounted(true);
    const mq = window.matchMedia("(max-width: 1023px)");
    const sync = () => setIsMobile(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    if (!studioMenuOpen) return;
    const onDown = (e) => {
      const inBtn = studioMenuRef.current && studioMenuRef.current.contains(e.target);
      const inPop = studioPopoverRef.current && studioPopoverRef.current.contains(e.target);
      if (!inBtn && !inPop) {
        setStudioMenuOpen(false);
      }
    };
    const onEsc = (e) => {
      if (e.key === "Escape") setStudioMenuOpen(false);
    };
    const onResize = () => setStudioMenuOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onEsc);
    window.addEventListener("resize", onResize);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onEsc);
      window.removeEventListener("resize", onResize);
    };
  }, [studioMenuOpen]);

  useEffect(() => {
    if (!expandedFull) return;
    const onEsc = (e) => {
      if (e.key === "Escape" && !studioMenuOpen && !confirmAction) {
        setExpandedFull(false);
      }
    };
    document.addEventListener("keydown", onEsc);
    return () => document.removeEventListener("keydown", onEsc);
  }, [expandedFull, studioMenuOpen, confirmAction]);

  const loadItemContent = useCallback(async (item, forceReload = false) => {
    const key = getItemKey(item);
    if (!key) return;
    const ext = String(item.ext || "").toLowerCase();
    const isBin =
      item.kind === "image" ||
      item.kind === "audio" ||
      item.kind === "video" ||
      ["png", "jpg", "jpeg", "webp", "gif", "avif", "mp3", "wav", "ogg", "mp4", "webm", "mov", "pdf", "zip"].includes(ext);
    if (isBin) return;

    const inlineText = item.previewText ?? item.extractedText ?? null;
    if (!forceReload && inlineText !== null && inlineText !== undefined) {
      setFileContents((prev) => ({ ...prev, [key]: inlineText }));
      setDraftContents((prev) => (prev[key] !== undefined ? prev : { ...prev, [key]: inlineText }));
      return;
    }

    if (!item.url) {
      setFileContents((prev) => ({ ...prev, [key]: prev[key] ?? "" }));
      setDraftContents((prev) => ({ ...prev, [key]: prev[key] ?? "" }));
      return;
    }

    setLoadingKeys((prev) => ({ ...prev, [key]: true }));
    try {
      const res = await fetch(`${item.url}${item.url.includes("?") ? "&" : "?"}format=json`, { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      const text = typeof data?.text === "string" ? data.text : "";
      setFileContents((prev) => ({ ...prev, [key]: text }));
      setDraftContents((prev) => (forceReload || prev[key] === undefined ? { ...prev, [key]: text } : prev));
    } catch {
      setFileContents((prev) => ({ ...prev, [key]: prev[key] ?? "" }));
      setDraftContents((prev) => ({ ...prev, [key]: prev[key] ?? "" }));
    } finally {
      setLoadingKeys((prev) => ({ ...prev, [key]: false }));
    }
  }, []);

  const liveFileMap = useMemo(() => new Map(files.map((f) => [f.path, f])), [files]);
  const isLiveOrInline = useCallback((item) => {
    if (!item) return false;
    if (!item.path) return true;
    return liveFileMap.has(item.path);
  }, [liveFileMap]);

  useEffect(() => {
    setSelectedItem(null);
    setFileContents({});
    setDraftContents({});
    setPreviewTabs([]);
    setActivePreviewTabId("");
    setClosedPreviewIds({});
    setCollapsedDirs({});
    setSelectedPaths({});
    setRenamingPath("");
    setMobileActionPath("");
  }, [sessionId]);

  useEffect(() => {
    setSelectedItem((cur) => {
      if (!cur || !cur.path) return cur;
      const live = liveFileMap.get(cur.path);
      if (!live) {
        onSelectArtifact?.(null);
        return null;
      }
      if (live.updatedAt !== cur.updatedAt || live.size !== cur.size) {
        loadItemContent(live, true);
        setPreviewNonce((n) => n + 1);
        return { ...cur, ...live };
      }
      return cur;
    });
    setFileContents((prev) => {
      let changed = false;
      const next = {};
      for (const [k, v] of Object.entries(prev)) {
        if (k.startsWith("skill_") || k.startsWith("code_") || liveFileMap.has(k)) {
          next[k] = v;
        } else {
          changed = true;
        }
      }
      return changed ? next : prev;
    });
    setDraftContents((prev) => {
      let changed = false;
      const next = {};
      for (const [k, v] of Object.entries(prev)) {
        if (k.startsWith("skill_") || k.startsWith("code_") || liveFileMap.has(k)) {
          next[k] = v;
        } else {
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [liveFileMap, loadItemContent, onSelectArtifact]);

  const previewCandidate = useMemo(() => {
    if (isLiveOrInline(selectedItem) && isPreviewableItem(selectedItem)) return selectedItem;
    if (isLiveOrInline(artifact) && isPreviewableItem(artifact)) return artifact;
    const builtIndex = files.find((f) => /(^|\/)(dist|build|out)\/index\.html?$/i.test(f.path || f.name || ""));
    if (builtIndex) return builtIndex;
    const rootIndex = files.find((f) => /^index\.html?$/i.test(f.path || f.name || ""));
    if (rootIndex) return rootIndex;
    const indexHtml = files.find((f) => /(^|\/)index\.html?$/i.test(f.path || f.name || ""));
    if (indexHtml) return indexHtml;
    const anyHtml = files.find((f) => ["html", "htm"].includes(String(f.ext || "").toLowerCase()));
    if (anyHtml) return anyHtml;
    const anyArt = [...allArtifacts].reverse().find((a) => isLiveOrInline(a) && isPreviewableItem(a));
    if (anyArt) return anyArt;
    const anyFile = files.find((f) => isPreviewableItem(f));
    return anyFile || null;
  }, [selectedItem, artifact, files, allArtifacts, isLiveOrInline]);

  const formatFileTabLabel = useCallback((item) => {
    const raw = String(item?.path || item?.name || "Preview");
    const parts = raw.split("/").filter(Boolean);
    if (parts.length <= 2) return parts.join("/") || raw;
    return `${parts[parts.length - 2]}/${parts[parts.length - 1]}`;
  }, []);

  const openPortPreviewTab = useCallback((port, urlPath = "/", focus = true) => {
    const cleanPort = Number.parseInt(String(port || ""), 10);
    if (!Number.isInteger(cleanPort) || cleanPort < 1024 || cleanPort > 65535) return;
    const cleanPath = String(urlPath || "/").startsWith("/") ? String(urlPath || "/") : `/${urlPath}`;
    const tabId = `port:${cleanPort}`;
    setClosedPreviewIds((prev) => {
      if (!prev[tabId]) return prev;
      const next = { ...prev };
      delete next[tabId];
      return next;
    });
    setPreviewTabs((prev) => {
      const idx = prev.findIndex((t) => t.id === tabId);
      if (idx >= 0) {
        const cur = prev[idx];
        if (cur.path === cleanPath) return prev;
        const copy = [...prev];
        copy[idx] = { ...cur, path: cleanPath, nonce: (cur.nonce || 0) + 1 };
        return copy;
      }
      return [...prev, { id: tabId, kind: "port", port: cleanPort, path: cleanPath, label: `:${cleanPort}`, nonce: 0 }];
    });
    if (focus) setActivePreviewTabId(tabId);
  }, []);

  const openFilePreviewTab = useCallback((item, focus = true) => {
    if (!item) return;
    const key = getItemKey(item);
    if (!key) return;
    const tabId = `file:${key}`;
    setClosedPreviewIds((prev) => {
      if (!prev[tabId]) return prev;
      const next = { ...prev };
      delete next[tabId];
      return next;
    });
    setPreviewTabs((prev) => {
      const idx = prev.findIndex((t) => t.id === tabId);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = { ...copy[idx], item, label: formatFileTabLabel(item) };
        return copy;
      }
      return [...prev, { id: tabId, kind: "file", key, item, label: formatFileTabLabel(item), nonce: 0 }];
    });
    if (focus) setActivePreviewTabId(tabId);
  }, [formatFileTabLabel]);

  const closePreviewTab = useCallback((tabId) => {
    setClosedPreviewIds((prev) => ({ ...prev, [tabId]: true }));
    setPreviewTabs((prev) => {
      const idx = prev.findIndex((t) => t.id === tabId);
      if (idx === -1) return prev;
      const next = prev.filter((t) => t.id !== tabId);
      setActivePreviewTabId((curActive) => {
        if (curActive !== tabId) return curActive;
        if (next.length === 0) return "";
        const fallback = next[Math.min(idx, next.length - 1)];
        return fallback?.id || "";
      });
      return next;
    });
  }, []);

  const reloadActivePreviewTab = useCallback(() => {
    setPreviewNonce((n) => n + 1);
    setPreviewTabs((prev) =>
      prev.map((tab) => (tab.id === activePreviewTabId ? { ...tab, nonce: (tab.nonce || 0) + 1 } : tab))
    );
  }, [activePreviewTabId]);

  const codeCandidate = useMemo(() => {
    if (isLiveOrInline(selectedItem)) return selectedItem;
    if (isLiveOrInline(artifact)) return artifact;
    if (files[0]) return files[0];
    const inlineArt = [...allArtifacts].reverse().find((a) => !a.path);
    return inlineArt || null;
  }, [selectedItem, artifact, files, allArtifacts, isLiveOrInline]);

  useEffect(() => {
    if (!isOpen) {
      prevOpenTabRef.current = { isOpen: false, activeTab };
      return;
    }
    const prev = prevOpenTabRef.current;
    const openedNow = !prev.isOpen && isOpen;
    const tabChanged = prev.activeTab !== activeTab;
    prevOpenTabRef.current = { isOpen, activeTab };
    if (!openedNow && !tabChanged) return;

    if (activeTab === "console" || activeTab === "terminal") setCanvasMode("console");
    else if (activeTab === "tasks") setCanvasMode("tasks");
    else if (activeTab === "skills") setCanvasMode("skills");
    else if (activeTab === "memory") setCanvasMode("memory");
    else if (activeTab === "files") setCanvasMode("code");
    else if (activeTab === "artifact") {
      setCanvasMode("preview");
    }
  }, [isOpen, activeTab]);

  useEffect(() => {
    if (!artifact) {
      lastHandledArtifactKeyRef.current = "";
      return;
    }
    if (!artifact.livePort && artifact.path && !liveFileMap.has(artifact.path)) return;
    const sig = `${artifact._openSeq || ""}|${artifact.livePort || ""}|${artifact.urlPath || ""}|${getItemKey(artifact)}|${artifact._openMode || ""}`;
    if (lastHandledArtifactKeyRef.current === sig) return;
    lastHandledArtifactKeyRef.current = sig;

    if (artifact.livePort) {
      openPortPreviewTab(artifact.livePort, artifact.urlPath || "/", true);
      setCanvasMode("preview");
      return;
    }
    setSelectedItem(artifact);
    if (artifact._openMode === "code") {
      setCanvasMode("code");
    } else if (artifact._openMode === "preview") {
      openFilePreviewTab(artifact, true);
      setCanvasMode("preview");
    }
    loadItemContent(artifact, false);
  }, [artifact, liveFileMap, loadItemContent, openPortPreviewTab, openFilePreviewTab]);

  useEffect(() => {
    setPreviewTabs((prev) => {
      let changed = false;
      const next = [];
      for (const tab of prev) {
        if (tab.kind !== "file" || !tab.item?.path) {
          next.push(tab);
          continue;
        }
        const live = liveFileMap.get(tab.item.path);
        if (!live) {
          changed = true;
          continue;
        }
        if (live.updatedAt !== tab.item.updatedAt || live.size !== tab.item.size) {
          changed = true;
          next.push({ ...tab, item: { ...tab.item, ...live }, nonce: (tab.nonce || 0) + 1 });
        } else {
          next.push(tab);
        }
      }
      return changed ? next : prev;
    });
  }, [liveFileMap]);

  useEffect(() => {
    if (canvasMode !== "preview") return;
    if (previewTabs.length > 0) return;
    if (detectedPorts.length > 0) {
      const avail = detectedPorts.find((dp) => !closedPreviewIds[`port:${dp.port}`]);
      if (avail) {
        openPortPreviewTab(avail.port, "/", true);
        return;
      }
    }
    if (previewCandidate) {
      const key = getItemKey(previewCandidate);
      if (key && !closedPreviewIds[`file:${key}`]) {
        openFilePreviewTab(previewCandidate, true);
      }
    }
  }, [canvasMode, previewTabs.length, detectedPorts, previewCandidate, closedPreviewIds, openPortPreviewTab, openFilePreviewTab]);

  const activePreviewTab = useMemo(
    () => previewTabs.find((tab) => tab.id === activePreviewTabId) || previewTabs[0] || null,
    [previewTabs, activePreviewTabId]
  );

  useEffect(() => {
    if (canvasMode === "preview" && activePreviewTab?.kind === "file" && activePreviewTab.item) {
      loadItemContent(activePreviewTab.item, false);
    } else if (canvasMode === "code" && codeCandidate) {
      loadItemContent(codeCandidate, false);
    }
  }, [canvasMode, activePreviewTab, codeCandidate, loadItemContent]);

  useEffect(() => {
    if (!resizing) return;
    const onMove = (e) => {
      const vw = window.innerWidth || 1280;
      const nextPct = Math.min(74, Math.max(38, Math.round(((vw - e.clientX) / vw) * 100)));
      setPanelWidthPct(nextPct);
    };
    const onUp = () => setResizing(false);
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
  }, [resizing]);

  const fetchBgProcesses = useCallback(async () => {
    if (!sessionId) return;
    try {
      const res = await fetch(`/api/dashboard/chat/processes?sessionId=${encodeURIComponent(sessionId)}&tail=1`, { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.processes)) setBgProcesses(data.processes);
        if (Array.isArray(data.detectedPorts)) {
          setDetectedPorts(data.detectedPorts);
          const livePortSet = new Set(data.detectedPorts.map((p) => p.port));
          setPreviewTabs((prev) => {
            let next = prev.filter((tab) => tab.kind !== "port" || livePortSet.has(tab.port));
            const existingIds = new Set(next.map((t) => t.id));
            for (const dp of data.detectedPorts) {
              const id = `port:${dp.port}`;
              if (!existingIds.has(id) && !closedPreviewIds[id]) {
                next = [...next, { id, kind: "port", port: dp.port, path: "/", label: `:${dp.port}`, nonce: 0 }];
              }
            }
            if (next.length === prev.length && next.every((t, i) => t.id === prev[i]?.id)) return prev;
            return next;
          });
          setActivePreviewTabId((cur) => {
            if (cur && (!cur.startsWith("port:") || livePortSet.has(Number(cur.slice(5))))) return cur;
            const preferred = data.detectedPorts.find((p) => !closedPreviewIds[`port:${p.port}`]);
            return preferred ? `port:${preferred.port}` : cur;
          });
        }
      }
    } catch {}
  }, [sessionId, closedPreviewIds]);

  useEffect(() => {
    if (!isOpen || (canvasMode !== "console" && canvasMode !== "preview")) return;
    fetchBgProcesses();
    const timer = setInterval(fetchBgProcesses, 8000);
    return () => clearInterval(timer);
  }, [isOpen, canvasMode, fetchBgProcesses]);

  useEffect(() => {
    termEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [termLogs.length]);

  const openFile = useCallback(
    (item, targetMode = "code") => {
      if (!item) return;
      setSelectedItem(item);
      onSelectArtifact?.(item);
      if (targetMode === "preview") openFilePreviewTab(item, true);
      setCanvasMode(targetMode);
      setMobileFilesDrawer(false);
      loadItemContent(item, false);
    },
    [loadItemContent, onSelectArtifact, openFilePreviewTab]
  );

  const handleSubmitPreviewAddress = (rawValue) => {
    const val = String(rawValue ?? addressDraft).trim();
    if (!val) return;
    const portMatch = /^(?:https?:\/\/)?(?:localhost|127\.0\.0\.1)?\s*:(\d{4,5})(\/.*)?$/i.exec(val) || /^(\d{4,5})(\/.*)?$/.exec(val);
    if (portMatch) {
      const port = Number.parseInt(portMatch[1], 10);
      if (port >= 1024 && port <= 65535) {
        const sub = portMatch[2] || "/";
        openPortPreviewTab(port, sub.startsWith("/") ? sub : `/${sub}`, true);
        setCanvasMode("preview");
        return;
      }
    }
    const cleanRel = val.replace(/^\/+/, "");
    const matched = files.find((f) => f.path === cleanRel || f.name === cleanRel);
    if (matched) {
      setSelectedItem(matched);
      onSelectArtifact?.(matched);
      openFilePreviewTab(matched, true);
      setCanvasMode("preview");
    }
  };

  const activeCodeItem = codeCandidate;
  const activeCodeKey = getItemKey(activeCodeItem);
  const activeCodeExt = String(activeCodeItem?.ext || "").toLowerCase();
  const codeIsBinary =
    activeCodeItem?.kind === "image" ||
    activeCodeItem?.kind === "audio" ||
    activeCodeItem?.kind === "video" ||
    ["png", "jpg", "jpeg", "webp", "gif", "avif", "mp3", "wav", "ogg", "mp4", "webm", "mov", "pdf"].includes(activeCodeExt);
  const canEditCode = Boolean(activeCodeItem?.path && sessionId && !codeIsBinary && (TEXT_EDITABLE_EXTS.has(activeCodeExt) || !activeCodeExt));
  const activeCodeText = draftContents[activeCodeKey] ?? fileContents[activeCodeKey] ?? activeCodeItem?.previewText ?? "";
  const activeCodeOrig = fileContents[activeCodeKey] ?? activeCodeItem?.previewText ?? "";
  const activeCodeDirty = Boolean(canEditCode && activeCodeKey && activeCodeText !== activeCodeOrig);

  const liveServer = activePreviewTab?.kind === "port"
    ? { port: activePreviewTab.port, path: activePreviewTab.path || "/" }
    : null;
  const activePrevItem = activePreviewTab?.kind === "file" ? activePreviewTab.item : null;
  const activePrevKey = getItemKey(activePrevItem);
  const activePrevExt = String(activePrevItem?.ext || "").toLowerCase();
  const activePrevText = draftContents[activePrevKey] ?? fileContents[activePrevKey] ?? activePrevItem?.previewText ?? "";
  const prevIsHtml = activePrevExt === "html" || activePrevExt === "htm";
  const liveProxyUrl = liveServer
    ? `/api/dashboard/chat/preview-proxy/${encodeURIComponent(sessionId || "default")}/${liveServer.port}${!liveServer.path || liveServer.path === "/" ? "" : liveServer.path}`
    : "";
  const workspaceSiteUrl = activePrevItem?.path && sessionId ? `/api/dashboard/chat/workspace/site/${encodeURIComponent(sessionId)}/${activePrevItem.path.split("/").map(encodeURIComponent).join("/")}` : "";
  const activePreviewLabel = liveServer
    ? `localhost:${liveServer.port}${liveServer.path === "/" ? "" : liveServer.path}`
    : activePrevItem
    ? `/${activePrevItem.path || activePrevItem.name}`
    : "";
  const activePreviewExternalUrl = liveServer ? liveProxyUrl : (prevIsHtml && workspaceSiteUrl ? workspaceSiteUrl : (activePrevItem?.url || ""));

  useEffect(() => {
    setAddressDraft(activePreviewLabel);
  }, [activePreviewLabel]);

  const filteredFiles = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return files;
    return files.filter((f) => f.name.toLowerCase().includes(q) || f.path.toLowerCase().includes(q));
  }, [files, search]);

  const filteredFolders = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return folders;
    return folders.filter((d) => d.toLowerCase().includes(q));
  }, [folders, search]);

  const fileTree = useMemo(() => buildNestedTree(filteredFiles, filteredFolders), [filteredFiles, filteredFolders]);
  const selectedPathList = useMemo(() => Object.keys(selectedPaths).filter((k) => selectedPaths[k]), [selectedPaths]);

  const filteredSkills = useMemo(() => {
    const q = search.trim().toLowerCase();
    return skills.filter((s) => {
      if (skillFilter === "chat" && Array.isArray(s.modes) && !s.modes.includes("chat")) return false;
      if (skillFilter === "agent" && (!Array.isArray(s.modes) || s.modes.includes("chat"))) return false;
      if (skillFilter === "custom" && s.builtin) return false;
      if (!q) return true;
      return s.slug.toLowerCase().includes(q) || s.name.toLowerCase().includes(q) || (s.description || "").toLowerCase().includes(q);
    });
  }, [skills, search, skillFilter]);

  const filteredMemories = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return memories;
    return memories.filter((m) => (m.key || "").toLowerCase().includes(q) || (m.content || "").toLowerCase().includes(q) || (m.tags || []).join(" ").toLowerCase().includes(q));
  }, [memories, search]);

  const runningBgCount = useMemo(() => bgProcesses.filter((p) => p.status === "running").length, [bgProcesses]);
  const doneTaskCount = useMemo(() => plan.filter((p) => p.status === "done").length, [plan]);

  const handleSaveCode = useCallback(async () => {
    if (!activeCodeItem?.path || !sessionId || !canEditCode || savingKey) return;
    const key = getItemKey(activeCodeItem);
    const content = draftContents[key] ?? fileContents[key] ?? "";
    setSavingKey(key);
    setError("");
    try {
      const res = await fetch("/api/dashboard/chat/workspace", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId, path: activeCodeItem.path, content }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to save file");
      setFileContents((prev) => ({ ...prev, [key]: content }));
      setDraftContents((prev) => ({ ...prev, [key]: content }));
      setSavedBadgeKey(key);
      setTimeout(() => setSavedBadgeKey((cur) => (cur === key ? "" : cur)), 1800);
      if (data.file) setSelectedItem((cur) => (cur && getItemKey(cur) === key ? { ...cur, ...data.file, previewText: content } : cur));
      onRefreshFiles?.();
    } catch (err) {
      setError(err?.message || "Save failed");
    } finally {
      setSavingKey("");
    }
  }, [activeCodeItem, sessionId, canEditCode, savingKey, draftContents, fileContents, onRefreshFiles]);

  const handleCopyCode = async () => {
    if (!activeCodeText) return;
    try {
      await navigator.clipboard.writeText(activeCodeText);
      setCopiedKey(activeCodeKey);
      setTimeout(() => setCopiedKey(""), 1500);
    } catch {}
  };

  const handleDownloadItem = (item, textOverride = null) => {
    if (!item) return;
    if (item.downloadUrl && textOverride === null) {
      window.open(item.downloadUrl, "_blank", "noopener,noreferrer");
      return;
    }
    if (item.dataUrl) {
      const a = document.createElement("a");
      a.href = item.dataUrl;
      a.download = item.name || "file";
      a.click();
      return;
    }
    const blob = new Blob([textOverride ?? ""], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = item.name || "file.txt";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const uploadFilesList = async (fileList, isFolderBatch = false) => {
    const rawItems = Array.from(fileList || []).map((item) => {
      if (item && item.file) return { file: item.file, relPath: item.relPath || item.file.name };
      const rel = item?.webkitRelativePath || item?.name || "";
      return { file: item, relPath: rel };
    });
    const skippedPattern = /(^|\/)(node_modules|\.git|\.DS_Store|__MACOSX)(\/|$)/i;
    const list = rawItems.filter((x) => x.file && x.relPath && !skippedPattern.test(x.relPath));
    if (!list.length) return;
    setBusy(true);
    setError("");
    try {
      let lastFile = null;
      let uploaded = 0;
      for (const item of list) {
        uploaded += 1;
        if (list.length > 1) setNotice(`Uploading ${uploaded}/${list.length}...`);
        const fd = new FormData();
        fd.append("sessionId", sessionId || "default");
        fd.append("file", item.file);
        if (item.relPath) fd.append("path", item.relPath);
        const res = await fetch("/api/dashboard/chat/workspace", { method: "POST", body: fd });
        const d = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(d.error || `Failed to upload ${item.relPath}`);
        if (d.file) lastFile = d.file;
      }
      onRefreshFiles?.();
      showTreeNotice(isFolderBatch || list.length > 1 ? `Uploaded ${uploaded} files` : `Uploaded ${lastFile?.name || "file"}`);
      if (lastFile && list.length === 1) openFile(lastFile, "code");
    } catch (err) {
      setError(err?.message || "Upload failed");
    } finally {
      setBusy(false);
    }
  };

  const handleDropOnTree = async (e) => {
    e.preventDefault();
    setDraggingFiles(false);
    const items = Array.from(e.dataTransfer?.items || []);
    const hasEntries = items.some((it) => typeof it.webkitGetAsEntry === "function");
    if (!hasEntries) {
      if (e.dataTransfer?.files?.length) uploadFilesList(e.dataTransfer.files, false);
      return;
    }
    const collected = [];
    const walkEntry = async (entry, prefix = "") => {
      if (!entry) return;
      if (entry.isFile) {
        const f = await new Promise((resolve) => entry.file(resolve, () => resolve(null)));
        if (f) collected.push({ file: f, relPath: prefix ? `${prefix}/${entry.name}` : entry.name });
      } else if (entry.isDirectory) {
        if (["node_modules", ".git", "__MACOSX"].includes(entry.name)) return;
        const reader = entry.createReader();
        const nextPrefix = prefix ? `${prefix}/${entry.name}` : entry.name;
        const readAll = async () => {
          const batch = await new Promise((resolve) => reader.readEntries(resolve, () => resolve([])));
          if (!batch || batch.length === 0) return;
          for (const child of batch) await walkEntry(child, nextPrefix);
          await readAll();
        };
        await readAll();
      }
    };
    for (const it of items) {
      const entry = it.webkitGetAsEntry?.();
      if (entry) await walkEntry(entry, "");
    }
    if (collected.length > 0) uploadFilesList(collected, true);
    else if (e.dataTransfer?.files?.length) uploadFilesList(e.dataTransfer.files, false);
  };

  const handleCreateFile = async (e) => {
    e.preventDefault();
    const trimmed = newPath.trim().replace(/^\/+/, "");
    if (!trimmed) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/dashboard/chat/workspace", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId: sessionId || "default", path: trimmed, content: newContent }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to create file");
      const created = data.file || { path: trimmed, name: trimmed.split("/").pop(), ext: trimmed.includes(".") ? trimmed.split(".").pop() : "" };
      setNewPath("");
      setNewContent("");
      setCreatingFile(false);
      onRefreshFiles?.();
      openFile({ ...created, previewText: newContent }, "code");
    } catch (err) {
      setError(err?.message || "Create failed");
    } finally {
      setBusy(false);
    }
  };

  const handleRenameFile = async (fromPath) => {
    const target = renameTarget.trim().replace(/^\/+/, "");
    if (!target || target === fromPath) {
      setRenamingPath("");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/dashboard/chat/workspace", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId: sessionId || "default", from: fromPath, to: target }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Rename failed");
      setRenamingPath("");
      setRenameTarget("");
      setMobileActionPath("");
      if (selectedItem?.path === fromPath && data.file) setSelectedItem(data.file);
      onRefreshFiles?.();
    } catch (err) {
      setError(err?.message || "Rename failed");
    } finally {
      setBusy(false);
    }
  };

  const showTreeNotice = (msg) => {
    setNotice(msg);
    setTimeout(() => setNotice((cur) => (cur === msg ? "" : cur)), 2600);
  };

  const handleCreateFolder = async (e) => {
    e.preventDefault();
    const rawList = newFolderInput.split(/[\n,]+/).map((s) => s.trim().replace(/^\/+|\/+$/g, "")).filter(Boolean);
    if (rawList.length === 0) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/dashboard/chat/workspace", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId: sessionId || "default", action: "mkdir", paths: rawList }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to create folder");
      setNewFolderInput("");
      setCreatingFolder(false);
      onRefreshFiles?.();
      showTreeNotice(rawList.length > 1 ? `Created ${rawList.length} folders` : `Created folder ${rawList[0]}`);
    } catch (err) {
      setError(err?.message || "Create folder failed");
    } finally {
      setBusy(false);
    }
  };

  const handleCopyPath = async (srcPath, isFolder = false) => {
    const destPath = makeCopyTargetPath(srcPath, isFolder);
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/dashboard/chat/workspace", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId: sessionId || "default", from: srcPath, to: destPath, copy: true }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Copy failed");
      setMobileActionPath("");
      onRefreshFiles?.();
      showTreeNotice(`Copied to ${destPath}`);
    } catch (err) {
      setError(err?.message || "Copy failed");
    } finally {
      setBusy(false);
    }
  };

  const handleArchivePaths = async (pathsList, baseLabel = "archive") => {
    setBusy(true);
    setError("");
    try {
      const cleanName = String(baseLabel || "archive").replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/^-|-$/g, "") || "archive";
      const res = await fetch("/api/dashboard/chat/workspace", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId: sessionId || "default",
          action: "archive",
          paths: Array.isArray(pathsList) && pathsList.length > 0 ? pathsList : null,
          filename: `${cleanName}.zip`,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Archive failed");
      setMobileActionPath("");
      setSelectedPaths({});
      setSelectMode(false);
      onRefreshFiles?.();
      showTreeNotice(`Created ${data.file?.name || `${cleanName}.zip`} (${data.count || 0} files)`);
    } catch (err) {
      setError(err?.message || "Archive failed");
    } finally {
      setBusy(false);
    }
  };

  const handleUnarchiveFile = async (file) => {
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/dashboard/chat/workspace", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId: sessionId || "default", action: "unarchive", path: file.path }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Unarchive failed");
      setMobileActionPath("");
      onRefreshFiles?.();
      showTreeNotice(`Extracted ${data.count || 0} files from ${file.name}`);
    } catch (err) {
      setError(err?.message || "Unarchive failed");
    } finally {
      setBusy(false);
    }
  };

  const handleDeletePath = async (targetPath) => {
    setBusy(true);
    setError("");
    try {
      const res = await fetch(
        `/api/dashboard/chat/workspace?sessionId=${encodeURIComponent(sessionId || "default")}&path=${encodeURIComponent(targetPath)}`,
        { method: "DELETE" }
      );
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.error || "Failed to delete");
      }
      if (selectedItem?.path === targetPath || selectedItem?.path?.startsWith(`${targetPath}/`)) {
        setSelectedItem(null);
      }
      setSelectedPaths((prev) => {
        const next = { ...prev };
        delete next[targetPath];
        return next;
      });
      setMobileActionPath("");
      onRefreshFiles?.();
      showTreeNotice(`Deleted ${targetPath}`);
    } catch (err) {
      setError(err?.message || "Delete failed");
    } finally {
      setBusy(false);
    }
  };

  const handleBulkDelete = async () => {
    if (!selectedPathList.length) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch(
        `/api/dashboard/chat/workspace?sessionId=${encodeURIComponent(sessionId || "default")}&paths=${encodeURIComponent(selectedPathList.join(","))}`,
        { method: "DELETE" }
      );
      if (!res.ok) throw new Error("Bulk delete failed");
      const count = selectedPathList.length;
      setSelectedPaths({});
      setSelectMode(false);
      onRefreshFiles?.();
      showTreeNotice(`Deleted ${count} items`);
    } catch (err) {
      setError(err?.message || "Bulk delete failed");
    } finally {
      setBusy(false);
    }
  };

  const runTerminalCommand = async (rawCommand) => {
    const command = String(rawCommand || termCmd).trim();
    if (!command || termRunning) return;
    setTermRunning(true);
    setTermCmd("");
    setCmdHistory((prev) => [command, ...prev.slice(0, 30)]);
    setHistIdx(-1);
    const id = `cmd_${Date.now()}`;
    setTermLogs((prev) => [...prev, { id, command, cwd: termCwd, running: true }]);
    try {
      const res = await fetch("/api/dashboard/chat/agent-tool", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "run_terminal",
          arguments: { command, cwd: termCwd === "workspace" ? undefined : termCwd },
          sessionId: sessionId || "default",
        }),
      });
      const data = await res.json().catch(() => ({}));
      const r = data.result || {};
      setTermLogs((prev) =>
        prev.map((item) =>
          item.id === id
            ? {
                ...item,
                running: false,
                exitCode: typeof r.exitCode === "number" ? r.exitCode : res.ok ? 0 : 1,
                stdout: r.stdout || "",
                stderr: r.stderr || data.error || "",
                durationMs: r.durationMs,
              }
            : item
        )
      );
      onRefreshFiles?.();
      fetchBgProcesses();
    } catch (err) {
      setTermLogs((prev) =>
        prev.map((item) =>
          item.id === id
            ? { ...item, running: false, exitCode: 1, stdout: "", stderr: err?.message || "Execution failed" }
            : item
        )
      );
    } finally {
      setTermRunning(false);
    }
  };

  const handleStopBgProcess = async (processId) => {
    try {
      await fetch(`/api/dashboard/chat/processes?sessionId=${encodeURIComponent(sessionId || "default")}&processId=${encodeURIComponent(processId)}`, {
        method: "DELETE",
      });
      fetchBgProcesses();
    } catch {}
  };

  const handleInstallOrUpdateSkill = async (e) => {
    e.preventDefault();
    if (!skillUrl.trim() && !skillBody.trim()) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/dashboard/chat/skills", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          slug: skillSlug.trim() || undefined,
          name: skillName.trim() || undefined,
          description: skillDesc.trim() || undefined,
          url: skillUrl.trim() || undefined,
          content: skillBody.trim() || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to save skill");
      setSkillSlug("");
      setSkillUrl("");
      setSkillName("");
      setSkillDesc("");
      setSkillBody("");
      setEditingSkill(false);
      onRefreshSkills?.();
    } catch (err) {
      setError(err?.message || "Skill save failed");
    } finally {
      setBusy(false);
    }
  };

  const handleStartEditSkill = async (skill) => {
    try {
      const res = await fetch(`/api/dashboard/chat/skills?slug=${encodeURIComponent(skill.slug)}`, { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      const full = data.skill || skill;
      setSkillSlug(full.slug || "");
      setSkillName(full.name || "");
      setSkillDesc(full.description || "");
      setSkillUrl("");
      setSkillBody(full.content || "");
      setEditingSkill(true);
    } catch {}
  };

  const handlePreviewSkill = async (skill) => {
    try {
      const res = await fetch(`/api/dashboard/chat/skills?slug=${encodeURIComponent(skill.slug)}`, { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (data.skill) {
        openFile(
          {
            id: `skill_${data.skill.slug}`,
            name: `${data.skill.slug}.md`,
            title: `${data.skill.slug}/SKILL.md`,
            ext: "md",
            kind: "document",
            previewText: data.skill.content || "",
          },
          "preview"
        );
      }
    } catch {}
  };

  const handleDeleteSkill = async (slug) => {
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/dashboard/chat/skills?slug=${encodeURIComponent(slug)}`, { method: "DELETE" });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.error || "Failed to delete skill");
      }
      onRefreshSkills?.();
    } catch (err) {
      setError(err?.message || "Delete skill failed");
    } finally {
      setBusy(false);
    }
  };

  const handleSaveMemory = async (e) => {
    e.preventDefault();
    if (!memContent.trim()) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/dashboard/chat/memory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key: memKey.trim(), content: memContent.trim(), tags: memTags }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.error || "Failed to save memory");
      }
      setMemKey("");
      setMemContent("");
      setMemTags("");
      setEditingMem(false);
      onRefreshMemories?.();
    } catch (err) {
      setError(err?.message || "Save memory failed");
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteMemory = async (id) => {
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/dashboard/chat/memory?id=${encodeURIComponent(id)}`, { method: "DELETE" });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.error || "Failed to delete memory");
      }
      onRefreshMemories?.();
    } catch (err) {
      setError(err?.message || "Delete memory failed");
    } finally {
      setBusy(false);
    }
  };

  if (!isOpen) return null;

  const surface = isDark
    ? "bg-[#11131a]/88 backdrop-blur-2xl backdrop-saturate-150 text-[#ededef]"
    : "bg-white/88 backdrop-blur-2xl backdrop-saturate-150 text-[#111113]";
  const barBg = isDark
    ? "bg-[#151822]/82 backdrop-blur-xl"
    : "bg-white/78 backdrop-blur-xl";
  const sideBg = isDark
    ? "bg-[#12151e]/80 backdrop-blur-xl"
    : "bg-white/74 backdrop-blur-xl";
  const stageBg = isDark
    ? "bg-[#0a0c12]/72"
    : "bg-slate-100/68";
  const borderCol = isDark ? "border-white/[0.11]" : "border-slate-900/[0.10]";
  const pillTrack = isDark
    ? "bg-white/[0.06] border border-white/[0.10] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
    : "bg-slate-900/[0.05] border border-slate-900/[0.08] shadow-[inset_0_1px_0_rgba(255,255,255,0.6)]";
  const pillActive = isDark
    ? "bg-white/[0.15] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.16),0_2px_8px_rgba(0,0,0,0.3)]"
    : "bg-white/95 text-[#111113] shadow-[0_2px_8px_rgba(15,23,42,0.10)]";
  const mutedTxt = isDark ? "text-[#9499a8]" : "text-[#5f6675]";
  const strongTxt = isDark ? "text-[#f4f5f8]" : "text-[#111318]";
  const hoverItem = isDark ? "hover:bg-white/[0.08]" : "hover:bg-slate-900/[0.06]";
  const inputStyle = "glass-input text-text-main";

  const allVisiblePaths = (() => {
    const out = [];
    const walk = (nodes) => {
      for (const n of nodes) {
        out.push(n.path);
        if (n.type === "folder" && n.children?.length) walk(n.children);
      }
    };
    walk(fileTree);
    return out;
  })();

  const allVisibleSelected = allVisiblePaths.length > 0 && allVisiblePaths.every((p) => Boolean(selectedPaths[p]));

  const toggleSelectAllVisible = () => {
    if (allVisibleSelected) {
      setSelectedPaths({});
      return;
    }
    const next = {};
    for (const p of allVisiblePaths) next[p] = true;
    setSelectedPaths(next);
  };

  const toggleSelectNode = (node) => {
    setSelectedPaths((prev) => {
      const next = { ...prev };
      const targetVal = !prev[node.path];
      const apply = (n) => {
        if (targetVal) next[n.path] = true;
        else delete next[n.path];
        if (n.type === "folder" && n.children?.length) {
          for (const ch of n.children) apply(ch);
        }
      };
      apply(node);
      return next;
    });
  };

  const renderTreeNodes = (nodes, depth = 0, touch = false) => {
    return nodes.map((node) => {
      if (node.type === "folder") {
        const collapsed = Boolean(collapsedDirs[node.path]);
        const checked = Boolean(selectedPaths[node.path]);
        const isRenaming = renamingPath === node.path;
        const menuKey = `dir:${node.path}`;
        const actionsOpen = mobileActionPath === menuKey;
        return (
          <div key={menuKey} className="relative">
            <div
              style={{ paddingLeft: `${depth * 14 + (selectMode ? 6 : 10)}px` }}
              className={`group flex items-center gap-1.5 pr-1.5 rounded-lg ${touch ? "h-10.5" : "h-8"} transition-colors ${strongTxt} ${hoverItem}`}
            >
              {selectMode && (
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggleSelectNode(node)}
                  className="ios-checkbox size-4 shrink-0 cursor-pointer"
                />
              )}

              {isRenaming ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleRenameFile(node.path);
                  }}
                  className="flex-1 flex items-center gap-1 min-w-0"
                >
                  <input
                    type="text"
                    value={renameTarget}
                    onChange={(e) => setRenameTarget(e.target.value)}
                    className={`flex-1 h-7 px-2 rounded-md text-xs font-mono focus:outline-none min-w-0 ${inputStyle}`}
                    autoFocus
                  />
                  <button type="submit" className="size-7 rounded-md bg-primary text-white inline-flex items-center justify-center shrink-0 cursor-pointer"><Check className="size-3.5" /></button>
                  <button type="button" onClick={() => setRenamingPath("")} className={`size-7 rounded-md inline-flex items-center justify-center shrink-0 cursor-pointer ${hoverItem}`}><X className="size-3.5" /></button>
                </form>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => setCollapsedDirs((p) => ({ ...p, [node.path]: !p[node.path] }))}
                    className="flex-1 flex items-center gap-1.5 min-w-0 h-full text-left cursor-pointer"
                  >
                    {collapsed ? <ChevronRight className={`size-3.5 shrink-0 ${mutedTxt}`} /> : <ChevronDown className={`size-3.5 shrink-0 ${mutedTxt}`} />}
                    {collapsed ? <Folder className="size-3.5 text-amber-400 shrink-0" /> : <FolderOpen className="size-3.5 text-amber-400 shrink-0" />}
                    <span data-i18n-skip="true" className={`truncate font-medium ${touch ? "text-[13.5px]" : "text-[12.5px]"}`}>{node.name}</span>
                  </button>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setMobileActionPath((cur) => (cur === menuKey ? "" : menuKey));
                    }}
                    className={`${touch ? "size-8" : "size-6.5 opacity-0 group-hover:opacity-100 focus:opacity-100"} ${actionsOpen ? "opacity-100 bg-primary/15 text-primary" : `${mutedTxt} ${hoverItem}`} rounded-lg inline-flex items-center justify-center shrink-0 transition-opacity cursor-pointer`}
                    aria-label={t("Folder actions")}
                  >
                    <MoreHorizontal className="size-4" />
                  </button>
                </>
              )}
            </div>

            {actionsOpen && !isRenaming && (
              <div className="mx-2 mb-2 mt-1 p-1.5 rounded-2xl glass-menu space-y-0.5 scale-in">
                <button
                  type="button"
                  onClick={() => { setCreatingFolder(false); setCreatingFile(true); setNewPath(`${node.path}/`); setMobileActionPath(""); }}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-left ${strongTxt} ${hoverItem} cursor-pointer`}
                >
                  <FilePlus2 className="size-3.5 text-primary shrink-0" /><span>New File in Folder</span>
                </button>
                <button
                  type="button"
                  onClick={() => { setCreatingFile(false); setCreatingFolder(true); setNewFolderInput(`${node.path}/`); setMobileActionPath(""); }}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-left ${strongTxt} ${hoverItem} cursor-pointer`}
                >
                  <FolderPlus className="size-3.5 text-amber-400 shrink-0" /><span>New Subfolder</span>
                </button>
                <button
                  type="button"
                  onClick={() => { setRenamingPath(node.path); setRenameTarget(node.path); setMobileActionPath(""); }}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-left ${strongTxt} ${hoverItem} cursor-pointer`}
                >
                  <Pencil className="size-3.5 text-sky-400 shrink-0" /><span>Rename / Move</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleCopyPath(node.path, true)}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-left ${strongTxt} ${hoverItem} cursor-pointer`}
                >
                  <Copy className="size-3.5 text-indigo-400 shrink-0" /><span>Duplicate Folder</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleArchivePaths([node.path], node.name)}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-left ${strongTxt} ${hoverItem} cursor-pointer`}
                >
                  <Archive className="size-3.5 text-violet-400 shrink-0" /><span>Archive to .zip</span>
                </button>
                <button
                  type="button"
                  onClick={() => { setSelectMode(true); toggleSelectNode(node); setMobileActionPath(""); }}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-left ${strongTxt} ${hoverItem} cursor-pointer`}
                >
                  <CheckSquare className="size-3.5 text-emerald-400 shrink-0" /><span>{checked ? "Unselect Folder" : "Select Folder"}</span>
                </button>
                <div className={`my-1 border-t ${borderCol}`} />
                <button
                  type="button"
                  onClick={() => {
                    setMobileActionPath("");
                    setConfirmAction({
                      title: t("Delete Folder?"),
                      message: `${node.path}\n\n${t("This folder and all files inside it will be permanently removed from the workspace.")}`,
                      confirmText: t("Delete Folder"),
                      onConfirm: () => handleDeletePath(node.path),
                    });
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-left text-rose-500 hover:bg-rose-500/12 cursor-pointer"
                >
                  <Trash2 className="size-3.5 shrink-0" /><span>Delete Folder</span>
                </button>
              </div>
            )}

            {!collapsed && renderTreeNodes(node.children, depth + 1, touch)}
          </div>
        );
      }

      const file = node.file;
      const { Icon, color } = getFileVisual(file);
      const isSelected = activeCodeKey === file.path;
      const checked = Boolean(selectedPaths[file.path]);
      const isRenaming = renamingPath === file.path;
      const isArchive = isArchiveFilename(file.name);
      const isDirty = Boolean(draftContents[file.path] !== undefined && fileContents[file.path] !== undefined && draftContents[file.path] !== fileContents[file.path]);
      const menuKey = `file:${file.path}`;
      const actionsOpen = mobileActionPath === menuKey;

      return (
        <div key={menuKey} className="relative">
          <div
            style={{ paddingLeft: `${depth * 14 + (selectMode ? 8 : 16)}px` }}
            className={`group flex items-center gap-2 pr-1.5 rounded-lg ${touch ? "h-11" : "h-8"} transition-colors ${
              isSelected
                ? isDark
                  ? "bg-white/[0.09] text-white font-medium"
                  : "bg-black/[0.07] text-[#111113] font-medium"
                : `${hoverItem} ${isDark ? "text-[#c8c9d0]" : "text-[#374151]"}`
            }`}
          >
            {selectMode && (
              <input
                type="checkbox"
                checked={checked}
                onChange={() => toggleSelectNode(node)}
                className="ios-checkbox size-4 shrink-0 cursor-pointer"
              />
            )}

            {isRenaming ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleRenameFile(file.path);
                }}
                className="flex-1 flex items-center gap-1 min-w-0"
              >
                <input
                  type="text"
                  value={renameTarget}
                  onChange={(e) => setRenameTarget(e.target.value)}
                  className={`flex-1 h-7 px-2 rounded-md text-xs font-mono focus:outline-none min-w-0 ${inputStyle}`}
                  autoFocus
                />
                <button type="submit" className="size-7 rounded-md bg-primary text-white inline-flex items-center justify-center shrink-0 cursor-pointer"><Check className="size-3.5" /></button>
                <button type="button" onClick={() => setRenamingPath("")} className={`size-7 rounded-md inline-flex items-center justify-center shrink-0 cursor-pointer ${hoverItem}`}><X className="size-3.5" /></button>
              </form>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => openFile(file, "code")}
                  className="flex-1 flex items-center gap-2 min-w-0 h-full text-left cursor-pointer"
                >
                  <Icon className={`size-3.5 shrink-0 ${color}`} />
                  <span data-i18n-skip="true" className={`truncate ${touch ? "text-[13.5px]" : "text-[12.5px]"}`}>{node.name}</span>
                  {isDirty && <span className="size-1.5 rounded-full bg-amber-400 shrink-0" />}
                </button>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setMobileActionPath((cur) => (cur === menuKey ? "" : menuKey));
                  }}
                  className={`${touch ? "size-8" : "size-6.5 opacity-0 group-hover:opacity-100 focus:opacity-100"} ${actionsOpen ? "opacity-100 bg-primary/15 text-primary" : `${mutedTxt} ${hoverItem}`} rounded-lg inline-flex items-center justify-center shrink-0 transition-opacity cursor-pointer`}
                  aria-label={t("File actions")}
                >
                  <MoreHorizontal className="size-4" />
                </button>
              </>
            )}
          </div>

          {actionsOpen && !isRenaming && (
            <div className="mx-2 mb-2 mt-1 p-1.5 rounded-2xl glass-menu space-y-0.5 scale-in">
              <button
                type="button"
                onClick={() => { setRenamingPath(file.path); setRenameTarget(file.path); setMobileActionPath(""); }}
                className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-left ${strongTxt} ${hoverItem} cursor-pointer`}
              >
                <Pencil className="size-3.5 text-sky-400 shrink-0" /><span>Rename / Move</span>
              </button>
              <button
                type="button"
                onClick={() => handleCopyPath(file.path, false)}
                className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-left ${strongTxt} ${hoverItem} cursor-pointer`}
              >
                <Copy className="size-3.5 text-indigo-400 shrink-0" /><span>Duplicate File</span>
              </button>
              {isArchive ? (
                <button
                  type="button"
                  onClick={() => handleUnarchiveFile(file)}
                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-left text-emerald-500 hover:bg-emerald-500/10 cursor-pointer"
                >
                  <FolderInput className="size-3.5 shrink-0" /><span>Unarchive / Extract</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => handleArchivePaths([file.path], file.name.replace(/\.[^.]+$/, ""))}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-left ${strongTxt} ${hoverItem} cursor-pointer`}
                >
                  <Archive className="size-3.5 text-violet-400 shrink-0" /><span>Archive to .zip</span>
                </button>
              )}
              {onAttachToChat && (
                <button
                  type="button"
                  onClick={() => { onAttachToChat(file); setMobileActionPath(""); if (isMobile) onClose?.(); }}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-left ${strongTxt} ${hoverItem} cursor-pointer`}
                >
                  <Paperclip className="size-3.5 text-primary shrink-0" /><span>Reference in Chat</span>
                </button>
              )}
              <a
                href={file.downloadUrl}
                target="_blank"
                rel="noreferrer"
                onClick={() => setMobileActionPath("")}
                className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-left ${strongTxt} ${hoverItem}`}
              >
                <Download className="size-3.5 text-emerald-400 shrink-0" /><span>Download</span>
              </a>
              <button
                type="button"
                onClick={() => { setSelectMode(true); toggleSelectNode(node); setMobileActionPath(""); }}
                className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-left ${strongTxt} ${hoverItem} cursor-pointer`}
              >
                <CheckSquare className="size-3.5 text-amber-400 shrink-0" /><span>{checked ? "Unselect File" : "Select File"}</span>
              </button>
              <div className={`my-1 border-t ${borderCol}`} />
              <button
                type="button"
                onClick={() => {
                  setMobileActionPath("");
                  setConfirmAction({
                    title: t("Delete File?"),
                    message: `${file.path}\n\n${t("This file will be permanently deleted from the workspace.")}`,
                    confirmText: t("Delete File"),
                    onConfirm: () => handleDeletePath(file.path),
                  });
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-left text-rose-500 hover:bg-rose-500/12 cursor-pointer"
              >
                <Trash2 className="size-3.5 shrink-0" /><span>Delete File</span>
              </button>
            </div>
          )}
        </div>
      );
    });
  };

  const renderFileTreePane = (touch = false) => (
    <div
      className={`flex-1 flex flex-col min-h-0 relative ${sideBg}`}
      onDragOver={(e) => { e.preventDefault(); setDraggingFiles(true); }}
      onDragLeave={(e) => { if (e.currentTarget === e.target) setDraggingFiles(false); }}
      onDrop={handleDropOnTree}
    >
      {draggingFiles && (
        <div className="pointer-events-none absolute inset-2 z-20 rounded-xl border-2 border-dashed border-primary bg-primary/10 flex items-center justify-center">
          <div className="text-center">
            <Upload className="size-5 text-primary mx-auto mb-1" />
            <p className={`text-xs font-medium ${strongTxt}`}>Drop files or folders here</p>
          </div>
        </div>
      )}

      <div className={`px-3 py-2.5 border-b ${borderCol} space-y-2.5 shrink-0`}>
        <div className="flex items-center justify-between gap-1.5">
          <span className={`text-xs font-semibold ${strongTxt}`}>Files</span>
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => {
                setCreatingFolder(false);
                setCreatingFile((v) => !v);
              }}
              className={`size-7 rounded-lg inline-flex items-center justify-center cursor-pointer ${creatingFile ? "bg-primary text-white" : `${mutedTxt} ${hoverItem}`}`}
              title={t("New File")}
            >
              <FilePlus2 className="size-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                setCreatingFile(false);
                setCreatingFolder((v) => !v);
              }}
              className={`size-7 rounded-lg inline-flex items-center justify-center cursor-pointer ${creatingFolder ? "bg-primary text-white" : `${mutedTxt} ${hoverItem}`}`}
              title={t("New Folder / Multi-Folder")}
            >
              <FolderPlus className="size-3.5" />
            </button>
            <button type="button" onClick={() => uploadInputRef.current?.click()} disabled={busy} className={`size-7 rounded-lg inline-flex items-center justify-center cursor-pointer ${mutedTxt} ${hoverItem}`} title={t("Upload Files")}>
              <Upload className="size-3.5" />
            </button>
            <input ref={uploadInputRef} type="file" multiple className="hidden" onChange={(e) => { uploadFilesList(e.target.files, false); e.target.value = ""; }} />
            <button type="button" onClick={() => uploadFolderInputRef.current?.click()} disabled={busy} className={`size-7 rounded-lg inline-flex items-center justify-center cursor-pointer ${mutedTxt} ${hoverItem}`} title={t("Upload Folder")}>
              <FolderUp className="size-3.5" />
            </button>
            <input ref={uploadFolderInputRef} type="file" webkitdirectory="" directory="" multiple className="hidden" onChange={(e) => { uploadFilesList(e.target.files, true); e.target.value = ""; }} />
            <button
              type="button"
              onClick={() => {
                setSelectMode((v) => !v);
                setSelectedPaths({});
              }}
              className={`size-7 rounded-lg inline-flex items-center justify-center cursor-pointer ${selectMode ? "bg-primary/18 text-primary" : `${mutedTxt} ${hoverItem}`}`}
              title={t("Select Multiple")}
            >
              <CheckSquare className="size-3.5" />
            </button>
            <button type="button" onClick={onRefreshFiles} disabled={loadingFiles || busy} className={`size-7 rounded-lg inline-flex items-center justify-center cursor-pointer ${mutedTxt} ${hoverItem}`} title={t("Refresh")}>
              <RefreshCw className={`size-3.5 ${loadingFiles ? "animate-spin" : ""}`} />
            </button>
          </div>
        </div>

        <div className="relative">
          <Search className={`size-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none ${mutedTxt}`} />
          <input type="text" value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t("Search files & folders...")} className={`w-full h-8 pl-8 pr-2.5 rounded-lg text-xs focus:outline-none focus:border-primary/50 ${inputStyle}`} />
        </div>

        {selectMode && (
          <div className="p-2.5 rounded-xl glass-subcard space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={allVisibleSelected}
                  onChange={toggleSelectAllVisible}
                  className="ios-checkbox size-4 cursor-pointer"
                />
                <span className={strongTxt}>{allVisibleSelected ? "Unselect All" : "Select All"}</span>
                <span className={`text-[10.5px] font-mono ${mutedTxt}`}>({selectedPathList.length}/{allVisiblePaths.length})</span>
              </label>
              <button
                type="button"
                onClick={() => { setSelectMode(false); setSelectedPaths({}); }}
                className={`text-[11px] font-medium ${mutedTxt} hover:text-text-main cursor-pointer`}
              >
                Done
              </button>
            </div>
            {selectedPathList.length > 0 && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleArchivePaths(selectedPathList, `selected-${Date.now()}`)}
                  disabled={busy}
                  className="flex-1 inline-flex items-center justify-center gap-1 h-7.5 px-2 rounded-lg bg-primary/15 text-primary text-[11px] font-semibold cursor-pointer"
                >
                  <Archive className="size-3" /><span>Archive</span>
                </button>
                <a
                  href={`/api/dashboard/chat/workspace/archive?sessionId=${encodeURIComponent(sessionId || "default")}&paths=${encodeURIComponent(selectedPathList.join(","))}`}
                  target="_blank"
                  rel="noreferrer"
                  className={`inline-flex items-center justify-center gap-1 h-7.5 px-2.5 rounded-lg border ${borderCol} text-[11px] font-medium ${strongTxt}`}
                  title={t("Download selected as ZIP")}
                >
                  <Download className="size-3" />
                </a>
                <button
                  type="button"
                  onClick={() =>
                    setConfirmAction({
                      title: t("Delete Selected Items?"),
                      message: `${selectedPathList.length} ${t("selected workspace item(s) will be permanently deleted.")}`,
                      confirmText: `${t("Delete")} (${selectedPathList.length})`,
                      onConfirm: handleBulkDelete,
                    })
                  }
                  disabled={busy}
                  className="flex-1 inline-flex items-center justify-center gap-1 h-7.5 px-2 rounded-lg bg-rose-500/15 text-rose-500 text-[11px] font-semibold cursor-pointer"
                >
                  <Trash2 className="size-3" /><span>{t("Delete")} ({selectedPathList.length})</span>
                </button>
              </div>
            )}
          </div>
        )}

        {creatingFolder && (
          <form onSubmit={handleCreateFolder} className={`p-2.5 rounded-xl border ${borderCol} ${barBg} space-y-2`}>
            <p className={`text-[10.5px] font-semibold uppercase tracking-wider ${mutedTxt}`}>Create Folder / Multi-Folder</p>
            <textarea
              value={newFolderInput}
              onChange={(e) => setNewFolderInput(e.target.value)}
              placeholder={"src/components, src/utils\npublic/assets"}
              rows={2}
              className={`w-full p-2 rounded-lg text-xs font-mono resize-none focus:outline-none ${inputStyle}`}
              autoFocus
              required
            />
            <div className="flex justify-end gap-1.5">
              <button type="button" onClick={() => setCreatingFolder(false)} className={`h-7 px-2.5 rounded-lg text-xs ${mutedTxt} ${hoverItem} cursor-pointer`}>Cancel</button>
              <button type="submit" disabled={busy || !newFolderInput.trim()} className="h-7 px-3 rounded-lg bg-primary text-white text-xs font-semibold cursor-pointer disabled:opacity-50">Create</button>
            </div>
          </form>
        )}

        {creatingFile && (
          <form onSubmit={handleCreateFile} className={`p-2.5 rounded-xl border ${borderCol} ${barBg} space-y-2`}>
            <p className={`text-[10.5px] font-semibold uppercase tracking-wider ${mutedTxt}`}>Create File</p>
            <input type="text" value={newPath} onChange={(e) => setNewPath(e.target.value)} placeholder={t("src/App.jsx or index.html")} className={`w-full h-8 px-2.5 rounded-lg text-xs font-mono focus:outline-none ${inputStyle}`} autoFocus required />
            <textarea value={newContent} onChange={(e) => setNewContent(e.target.value)} placeholder={t("File contents (optional)...")} rows={3} className={`w-full p-2 rounded-lg text-xs font-mono resize-none focus:outline-none ${inputStyle}`} />
            <div className="flex justify-end gap-1.5">
              <button type="button" onClick={() => setCreatingFile(false)} className={`h-7 px-2.5 rounded-lg text-xs ${mutedTxt} ${hoverItem} cursor-pointer`}>Cancel</button>
              <button type="submit" disabled={busy || !newPath.trim()} className="h-7 px-3 rounded-lg bg-primary text-white text-xs font-semibold cursor-pointer disabled:opacity-50">Create</button>
            </div>
          </form>
        )}

        {notice && <p className="text-[11px] text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 rounded-lg px-2.5 py-1.5">{notice}</p>}
        {error && <p className="text-[11px] text-rose-400 bg-rose-500/10 border border-rose-500/20 rounded-lg px-2.5 py-1.5">{error}</p>}
      </div>

      <div className="flex-1 overflow-y-auto p-2 space-y-0.5 custom-scrollbar">
        {fileTree.length === 0 ? (
          <div className="px-4 py-12 text-center space-y-2">
            <FolderOpen className={`size-7 mx-auto opacity-35 ${mutedTxt}`} />
            <p className={`text-xs font-medium ${strongTxt}`}>No files yet</p>
            <p className={`text-[11px] leading-relaxed ${mutedTxt}`}>Files generated by the agent or uploaded will appear here.</p>
          </div>
        ) : (
          renderTreeNodes(fileTree, 0, touch)
        )}
      </div>
    </div>
  );

  const renderSinglePreviewTab = (tab) => {
    if (tab.kind === "port") {
      const url = `/api/dashboard/chat/preview-proxy/${encodeURIComponent(sessionId || "default")}/${tab.port}${!tab.path || tab.path === "/" ? "" : tab.path}`;
      const src = tab.nonce ? `${url}${url.includes("?") ? "&" : "?"}_r=${tab.nonce}` : url;
      return (
        <iframe
          key={`${tab.id}-${tab.path}-${tab.nonce || 0}`}
          title={`Live preview localhost:${tab.port}`}
          src={src}
          className="w-full h-full border-0 bg-[#0c0e14]"
        />
      );
    }

    const item = tab.item;
    if (!item) return null;
    const itemKey = getItemKey(item);
    const ext = String(item.ext || "").toLowerCase();
    const text = draftContents[itemKey] ?? fileContents[itemKey] ?? item.previewText ?? "";
    const dirty = Boolean(itemKey && draftContents[itemKey] !== undefined && fileContents[itemKey] !== undefined && draftContents[itemKey] !== fileContents[itemKey]);
    const mediaSrc = item.dataUrl || item.url || "";
    const isImg = item.kind === "image" || ["png", "jpg", "jpeg", "webp", "gif", "avif"].includes(ext);
    const isAudio = item.kind === "audio" || ["mp3", "wav", "ogg", "m4a"].includes(ext);
    const isVideo = item.kind === "video" || ["mp4", "webm", "mov"].includes(ext);
    const isHtml = ext === "html" || ext === "htm";
    const isSvg = ext === "svg";
    const isMermaid = ext === "mermaid" || ext === "mmd";
    const isMarkdown = ext === "md" || ext === "markdown";
    const isCsv = ext === "csv" || ext === "tsv";
    const isPdf = ext === "pdf";
    const siteUrl = item.path && sessionId ? `/api/dashboard/chat/workspace/site/${encodeURIComponent(sessionId)}/${item.path.split("/").map(encodeURIComponent).join("/")}` : "";

    if (loadingKeys[itemKey] && !isHtml && !isImg && !isAudio && !isVideo && !isPdf) {
      return (
        <div className="h-full flex items-center justify-center gap-2 text-xs opacity-70">
          <Loader2 className="size-4 animate-spin text-primary" /><span>Loading preview...</span>
        </div>
      );
    }
    if (isHtml) {
      const useSiteServer = Boolean(siteUrl && !dirty);
      return (
        <iframe
          key={`${tab.id}-${tab.nonce || 0}`}
          title={item.title || item.name}
          sandbox="allow-scripts allow-forms allow-modals allow-same-origin"
          src={useSiteServer ? `${siteUrl}?_r=${tab.nonce || 0}` : undefined}
          srcDoc={useSiteServer ? undefined : (text || "")}
          className="w-full h-full border-0 bg-white"
        />
      );
    }
    if (isSvg) {
      return (
        <div className="h-full w-full flex items-center justify-center p-6 bg-white dark:bg-[#111114] overflow-auto">
          {text ? (
            <iframe
              key={`${tab.id}-${tab.nonce || 0}`}
              title={item.name}
              sandbox="allow-scripts"
              srcDoc={`<!doctype html><html><body style="margin:0;display:flex;align-items:center;justify-content:center;min-height:100vh">${text}</body></html>`}
              className="w-full h-full border-0"
            />
          ) : mediaSrc ? (
            <img src={mediaSrc} alt={item.name} className="max-h-full max-w-full object-contain" />
          ) : null}
        </div>
      );
    }
    if (isMermaid) {
      return (
        <iframe
          key={`${tab.id}-${tab.nonce || 0}`}
          title={item.name}
          sandbox="allow-scripts"
          srcDoc={`<!doctype html><html><head><script src="https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.min.js"></script><style>body{margin:0;padding:24px;display:flex;justify-content:center;align-items:center;min-height:100vh;background:#fff;font-family:system-ui,sans-serif}</style></head><body><div class="mermaid">${String(text || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")}</div><script>mermaid.initialize({startOnLoad:true,theme:'default',securityLevel:'strict'});</script></body></html>`}
          className="w-full h-full border-0 bg-white"
        />
      );
    }
    if (isMarkdown) {
      return (
        <div className={`h-full overflow-y-auto p-6 sm:p-8 custom-scrollbar ${surface}`} data-i18n-skip="true">
          <div className="max-w-2xl mx-auto">
            <MarkdownContent content={text || ""} />
          </div>
        </div>
      );
    }
    if (isCsv) {
      const rows = text ? parseCsvRows(text) : [];
      if (rows.length > 0) {
        return (
          <div className={`h-full overflow-auto p-5 custom-scrollbar ${surface}`}>
            <div className={`rounded-xl border ${borderCol} overflow-x-auto`}>
              <table className="w-full text-left text-xs border-collapse">
                <thead className={`${barBg} border-b ${borderCol}`}>
                  <tr>{rows[0].map((col, idx) => <th key={idx} className={`px-3.5 py-2.5 font-semibold whitespace-nowrap ${strongTxt}`}>{col}</th>)}</tr>
                </thead>
                <tbody className={`divide-y ${borderCol}`}>
                  {rows.slice(1).map((row, rIdx) => (
                    <tr key={rIdx} className={hoverItem}>{row.map((val, cIdx) => <td key={cIdx} className="px-3.5 py-2 whitespace-nowrap">{val}</td>)}</tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        );
      }
    }
    if (isImg && mediaSrc) {
      return (
        <div className="h-full overflow-auto p-6 flex items-center justify-center">
          <img src={mediaSrc} alt={item.name} className="max-h-full max-w-full rounded-xl object-contain shadow-lg" />
        </div>
      );
    }
    if (isVideo && mediaSrc) {
      return (
        <div className="h-full p-6 flex items-center justify-center bg-black">
          <video src={mediaSrc} controls playsInline className="max-h-full max-w-full rounded-xl" />
        </div>
      );
    }
    if (isAudio && mediaSrc) {
      return (
        <div className={`h-full p-6 flex flex-col items-center justify-center gap-4 ${surface}`}>
          <div className="size-16 rounded-2xl bg-primary/14 text-primary flex items-center justify-center"><Music className="size-8" /></div>
          <p className={`text-sm font-semibold ${strongTxt}`}>{item.name}</p>
          <audio src={mediaSrc} controls className="w-full max-w-md" />
        </div>
      );
    }
    if (isPdf && mediaSrc) {
      return <iframe key={`${tab.id}-${tab.nonce || 0}`} src={mediaSrc} title={item.name} className="w-full h-full border-0 bg-white" />;
    }
    return null;
  };

  const renderPreviewCanvas = () => {
    const openTabIdSet = new Set(previewTabs.map((tab) => tab.id));
    const unopenedPorts = detectedPorts.filter((dp) => !openTabIdSet.has(`port:${dp.port}`));
    const candidateKey = previewCandidate ? getItemKey(previewCandidate) : "";
    const candidateTabOpen = candidateKey ? openTabIdSet.has(`file:${candidateKey}`) : false;

    if (previewTabs.length === 0) {
      return (
        <div className={`flex-1 flex flex-col items-center justify-center p-6 sm:p-8 text-center ${stageBg}`}>
          <div className={`max-w-sm w-full space-y-4 p-6 rounded-2xl border ${borderCol} ${surface}`}>
            <Globe className="size-8 mx-auto opacity-55 text-primary" />
            <div className="space-y-1">
              <p className={`text-sm font-semibold ${strongTxt}`}>Live Web Preview</p>
              <p className={`text-xs leading-relaxed ${mutedTxt}`}>
                Start a web server in this session&apos;s Console (Next.js, Vite, Express, Fastify, Python) or open a previewable workspace file.
              </p>
            </div>
            {detectedPorts.length > 0 && (
              <div className="flex flex-wrap items-center justify-center gap-1.5">
                {detectedPorts.map((dp) => (
                  <button
                    key={dp.port}
                    type="button"
                    onClick={() => openPortPreviewTab(dp.port, "/", true)}
                    className="inline-flex items-center gap-1.5 px-3 h-8 rounded-xl border border-emerald-500/35 bg-emerald-500/12 text-xs font-mono font-semibold text-emerald-500 hover:bg-emerald-500/20 cursor-pointer"
                  >
                    <span className="size-1.5 rounded-full bg-emerald-500 animate-pulse" />
                    <span>localhost:{dp.port}</span>
                  </button>
                ))}
              </div>
            )}
            {previewCandidate && (
              <button
                type="button"
                onClick={() => openFilePreviewTab(previewCandidate, true)}
                className="w-full inline-flex items-center justify-center gap-1.5 h-9 rounded-xl bg-primary text-white text-xs font-semibold cursor-pointer"
              >
                <Eye className="size-3.5" />
                <span className="truncate">{t("Preview")} /{formatFileTabLabel(previewCandidate)}</span>
              </button>
            )}
            {detectedPorts.length === 0 && !previewCandidate && (
              <button
                type="button"
                onClick={() => setCanvasMode("console")}
                className="w-full inline-flex items-center justify-center gap-1.5 h-9 rounded-xl bg-primary text-white text-xs font-semibold cursor-pointer"
              >
                <Terminal className="size-3.5" /><span>Open Console</span>
              </button>
            )}
            {files.length > 0 && (
              <button
                type="button"
                onClick={() => setCanvasMode("code")}
                className={`w-full inline-flex items-center justify-center gap-1.5 h-9 rounded-xl border ${borderCol} text-xs font-semibold ${strongTxt} ${hoverItem} cursor-pointer`}
              >
                <Code2 className="size-3.5" /><span>{t("Browse Workspace Files")} ({files.length})</span>
              </button>
            )}
          </div>
        </div>
      );
    }

    const frameClass =
      isMobile || viewport === "desktop"
        ? "flex-1 w-full h-full min-h-0 flex flex-col"
        : viewport === "tablet"
        ? `w-[768px] max-w-[96%] h-[94%] rounded-2xl border ${borderCol} shadow-2xl overflow-hidden flex flex-col`
        : "w-[390px] max-w-[94%] h-[94%] rounded-[28px] border-[6px] border-zinc-800 dark:border-zinc-700 shadow-2xl overflow-hidden flex flex-col";

    return (
      <div className={`flex-1 flex flex-col min-h-0 overflow-hidden ${stageBg}`}>
        <div className={`px-2.5 py-1.5 border-b ${borderCol} ${barBg} flex items-center gap-2 shrink-0 flex-wrap`}>
          <div className="flex items-center gap-1.5 overflow-x-auto custom-scrollbar min-w-0 flex-1">
            {previewTabs.map((tab) => {
              const active = activePreviewTab?.id === tab.id;
              const isPort = tab.kind === "port";
              return (
                <div
                  key={tab.id}
                  className={`group/tab inline-flex items-center gap-1 h-7 pl-2.5 pr-1 rounded-lg text-[11px] font-mono shrink-0 transition-colors ${
                    active
                      ? isPort
                        ? "bg-emerald-500/18 text-emerald-500 border border-emerald-500/35 font-semibold"
                        : "bg-primary/15 text-primary border border-primary/35 font-semibold"
                      : `border ${borderCol} ${mutedTxt} ${hoverItem}`
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setActivePreviewTabId(tab.id)}
                    className="inline-flex items-center gap-1.5 cursor-pointer max-w-[160px]"
                    title={isPort ? `localhost:${tab.port}${tab.path || ""}` : (tab.item?.path || tab.label)}
                  >
                    {isPort ? (
                      <span className="size-1.5 rounded-full bg-emerald-500 animate-pulse shrink-0" />
                    ) : (
                      <Globe className="size-3 shrink-0 opacity-75" />
                    )}
                    <span className="truncate">{isPort ? tab.label : `/${tab.label}`}</span>
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      closePreviewTab(tab.id);
                    }}
                    className="size-5 rounded-md inline-flex items-center justify-center opacity-70 hover:opacity-100 hover:bg-black/10 dark:hover:bg-white/10 hover:text-rose-500 transition-colors cursor-pointer shrink-0"
                    title={t("Close tab")}
                    aria-label={t("Close tab")}
                  >
                    <X className="size-3" />
                  </button>
                </div>
              );
            })}

            {unopenedPorts.map((dp) => (
              <button
                key={`add-port-${dp.port}`}
                type="button"
                onClick={() => openPortPreviewTab(dp.port, "/", true)}
                className={`inline-flex items-center gap-1 h-7 px-2 rounded-lg border border-dashed ${borderCol} text-[11px] font-mono ${mutedTxt} hover:text-emerald-500 hover:border-emerald-500/40 cursor-pointer shrink-0`}
                title={`Open localhost:${dp.port}`}
              >
                <Plus className="size-3" />
                <span>:{dp.port}</span>
              </button>
            ))}

            {previewCandidate && !candidateTabOpen && (
              <button
                type="button"
                onClick={() => openFilePreviewTab(previewCandidate, true)}
                className={`inline-flex items-center gap-1 h-7 px-2 rounded-lg border border-dashed ${borderCol} text-[11px] font-mono ${mutedTxt} hover:text-primary hover:border-primary/40 cursor-pointer shrink-0`}
                title={`Open /${previewCandidate.path || previewCandidate.name}`}
              >
                <Plus className="size-3" />
                <span>/{formatFileTabLabel(previewCandidate)}</span>
              </button>
            )}
          </div>

          {isMobile && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSubmitPreviewAddress(addressDraft);
              }}
              className="flex items-center gap-1.5 min-w-0 w-full"
            >
              <div className={`flex items-center gap-1.5 h-8 px-2.5 rounded-xl border ${borderCol} ${surface} min-w-0 flex-1`}>
                {liveServer ? <span className="size-2 rounded-full bg-emerald-500 shrink-0" /> : <Globe className={`size-3.5 shrink-0 ${mutedTxt}`} />}
                <input
                  type="text"
                  value={addressDraft}
                  onChange={(e) => setAddressDraft(e.target.value)}
                  placeholder="localhost:3000 or /index.html"
                  className={`flex-1 min-w-0 bg-transparent text-xs font-mono focus:outline-none ${strongTxt}`}
                />
              </div>
              <button type="button" onClick={reloadActivePreviewTab} className={`size-8 rounded-xl border ${borderCol} inline-flex items-center justify-center ${mutedTxt} cursor-pointer shrink-0`} title="Reload">
                <RotateCw className="size-3.5" />
              </button>
              {activePreviewExternalUrl && (
                <a href={activePreviewExternalUrl} target="_blank" rel="noreferrer" className={`size-8 rounded-xl border ${borderCol} inline-flex items-center justify-center ${mutedTxt} shrink-0`} title={t("Open in new tab")}>
                  <ExternalLink className="size-3.5" />
                </a>
              )}
            </form>
          )}
        </div>

        <div className={`flex-1 flex flex-col items-center justify-center min-h-0 overflow-hidden relative ${!isMobile && viewport !== "desktop" ? "p-4" : ""}`}>
          {resizing && <div className="absolute inset-0 z-30" />}
          <div className={`transition-all duration-200 ${frameClass}`}>
            {previewTabs.map((tab) => {
              const isActive = activePreviewTab?.id === tab.id;
              return (
                <div key={tab.id} className={isActive ? "flex-1 w-full h-full min-h-0 flex flex-col" : "hidden"}>
                  {renderSinglePreviewTab(tab)}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  };

  const renderCodeCanvas = () => {
    const pathParts = String(activeCodeItem?.path || activeCodeItem?.title || activeCodeItem?.name || "").split("/").filter(Boolean);
    const activeVisual = getFileVisual(activeCodeItem);
    const ActiveIcon = activeVisual.Icon;

    return (
      <div className="flex-1 flex min-h-0 min-w-0 overflow-hidden">
        {!isMobile && treeOpen && (
          <div className={`w-56 border-r ${borderCol} flex flex-col min-h-0 shrink-0`}>
            {renderFileTreePane(false)}
          </div>
        )}

        <div className="flex-1 flex flex-col min-h-0 min-w-0 overflow-hidden">
          {isMobile ? (
            <div className={`h-11 px-3 border-b ${borderCol} ${barBg} flex items-center justify-between gap-2 shrink-0`}>
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <button
                  type="button"
                  onClick={() => setMobileFilesDrawer(true)}
                  className={`size-8.5 rounded-xl border ${borderCol} ${surface} inline-flex items-center justify-center shrink-0 cursor-pointer ${strongTxt}`}
                  aria-label={t("Open file explorer")}
                  title={t("File Explorer")}
                >
                  <PanelLeft className="size-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setMobileFilesDrawer(true)}
                  className="flex items-center gap-1.5 min-w-0 flex-1 text-left cursor-pointer"
                >
                  <ActiveIcon className={`size-3.5 shrink-0 ${activeVisual.color}`} />
                  <span data-i18n-skip="true" className={`text-xs font-mono truncate ${strongTxt}`}>
                    {activeCodeItem ? (activeCodeItem.path || activeCodeItem.name) : `${t("Files")} (${files.length})`}
                  </span>
                  {activeCodeDirty && <span className="size-1.5 rounded-full bg-amber-400 shrink-0" />}
                </button>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {activeCodeDirty && canEditCode && (
                  <button
                    type="button"
                    onClick={handleSaveCode}
                    disabled={savingKey === activeCodeKey}
                    className="inline-flex items-center gap-1 h-8.5 px-3 rounded-xl bg-primary text-white text-xs font-semibold cursor-pointer"
                  >
                    {savingKey === activeCodeKey ? <Loader2 className="size-3.5 animate-spin" /> : <Save className="size-3.5" />}
                    <span>Save</span>
                  </button>
                )}
                {activeCodeItem && !codeIsBinary && (
                  <button type="button" onClick={handleCopyCode} className={`size-8.5 rounded-xl border ${borderCol} inline-flex items-center justify-center ${mutedTxt} cursor-pointer`} title={t("Copy")}>
                    {copiedKey === activeCodeKey ? <Check className="size-3.5 text-emerald-500" /> : <Copy className="size-3.5" />}
                  </button>
                )}
                {activeCodeItem && (
                  <button type="button" onClick={() => handleDownloadItem(activeCodeItem, activeCodeDirty ? activeCodeText : null)} className={`size-8.5 rounded-xl border ${borderCol} inline-flex items-center justify-center ${mutedTxt} cursor-pointer`} title={t("Download")}>
                    <Download className="size-3.5" />
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className={`h-10 px-3.5 border-b ${borderCol} ${barBg} flex items-center justify-between gap-3 shrink-0`}>
              <div className="flex items-center gap-2 min-w-0">
                <button
                  type="button"
                  onClick={() => setTreeOpen((v) => !v)}
                  className={`size-7 rounded-lg inline-flex items-center justify-center cursor-pointer ${treeOpen ? `${strongTxt} bg-black/[0.06] dark:bg-white/[0.08]` : `${mutedTxt} ${hoverItem}`}`}
                  title={t("Toggle File Tree")}
                >
                  <PanelLeft className="size-3.5" />
                </button>
                {activeCodeItem ? (
                  <div data-i18n-skip="true" className="flex items-center gap-1 text-xs font-mono min-w-0 truncate">
                    {pathParts.map((part, idx) => (
                      <span key={idx} className="inline-flex items-center gap-1 min-w-0">
                        {idx > 0 && <ChevronRight className={`size-3 shrink-0 opacity-45 ${mutedTxt}`} />}
                        <span className={idx === pathParts.length - 1 ? `${strongTxt} font-semibold truncate` : `${mutedTxt} truncate`}>{part}</span>
                      </span>
                    ))}
                    {activeCodeDirty && <span className="ml-1.5 size-1.5 rounded-full bg-amber-400 shrink-0" />}
                  </div>
                ) : (
                  <span className={`text-xs ${mutedTxt}`}>Select a file</span>
                )}
              </div>

              {activeCodeItem && (
                <div className="flex items-center gap-1.5 shrink-0">
                  {canEditCode && (
                    <button
                      type="button"
                      onClick={handleSaveCode}
                      disabled={!activeCodeDirty || savingKey === activeCodeKey}
                      className={`inline-flex items-center gap-1 h-7 px-2.5 rounded-lg text-[11px] font-semibold transition-colors ${
                        activeCodeDirty
                          ? "bg-primary text-white cursor-pointer"
                          : savedBadgeKey === activeCodeKey
                          ? "bg-emerald-500/15 text-emerald-500"
                          : `${mutedTxt} opacity-45 cursor-default`
                      }`}
                      title={t("Save (Ctrl+S)")}
                    >
                      {savingKey === activeCodeKey ? <Loader2 className="size-3 animate-spin" /> : savedBadgeKey === activeCodeKey ? <Check className="size-3" /> : <Save className="size-3" />}
                      <span>{savedBadgeKey === activeCodeKey ? t("Saved") : t("Save")}</span>
                    </button>
                  )}
                  {!codeIsBinary && (
                    <>
                      <button type="button" onClick={() => setWordWrap((v) => !v)} className={`size-7 rounded-lg inline-flex items-center justify-center cursor-pointer ${wordWrap ? "text-primary bg-primary/12" : `${mutedTxt} ${hoverItem}`}`} title={t("Toggle Word Wrap")}>
                        <WrapText className="size-3.5" />
                      </button>
                      <button type="button" onClick={handleCopyCode} className={`size-7 rounded-lg inline-flex items-center justify-center cursor-pointer ${mutedTxt} ${hoverItem}`} title={t("Copy code")}>
                        {copiedKey === activeCodeKey ? <Check className="size-3.5 text-emerald-500" /> : <Copy className="size-3.5" />}
                      </button>
                    </>
                  )}
                  {activeCodeItem.path && onAttachToChat && (
                    <button type="button" onClick={() => onAttachToChat(activeCodeItem)} className={`size-7 rounded-lg inline-flex items-center justify-center cursor-pointer ${mutedTxt} ${hoverItem}`} title={t("Reference in Chat")}>
                      <Paperclip className="size-3.5" />
                    </button>
                  )}
                  <button type="button" onClick={() => handleDownloadItem(activeCodeItem, activeCodeDirty ? activeCodeText : null)} className={`size-7 rounded-lg inline-flex items-center justify-center cursor-pointer ${mutedTxt} ${hoverItem}`} title={t("Download")}>
                    <Download className="size-3.5" />
                  </button>
                </div>
              )}
            </div>
          )}

          <div className="flex-1 flex flex-col min-h-0 min-w-0 relative">
            {resizing && <div className="absolute inset-0 z-30" />}
            {!activeCodeItem ? (
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-3">
                <Code2 className={`size-8 opacity-35 ${mutedTxt}`} />
                <p className={`text-sm font-semibold ${strongTxt}`}>No file selected</p>
                <p className={`text-xs max-w-xs ${mutedTxt}`}>Choose a file from the tree or create a new one to start editing.</p>
                <div className="flex items-center gap-2 pt-1">
                  <button type="button" onClick={() => { setCreatingFile(true); if (isMobile) setMobileFilesDrawer(true); else setTreeOpen(true); }} className="inline-flex items-center gap-1.5 h-8.5 px-3.5 rounded-xl bg-primary text-white text-xs font-semibold cursor-pointer">
                    <FilePlus2 className="size-3.5" /><span>New File</span>
                  </button>
                  <button type="button" onClick={() => uploadInputRef.current?.click()} className={`inline-flex items-center gap-1.5 h-8.5 px-3.5 rounded-xl border ${borderCol} text-xs font-semibold ${strongTxt} ${hoverItem} cursor-pointer`}>
                    <Upload className="size-3.5" /><span>Upload</span>
                  </button>
                </div>
              </div>
            ) : loadingKeys[activeCodeKey] ? (
              <div className="flex-1 flex items-center justify-center gap-2 text-xs font-mono opacity-70">
                <Loader2 className="size-4 animate-spin text-primary" /><span>Loading file...</span>
              </div>
            ) : codeIsBinary ? (
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-3">
                <ActiveIcon className={`size-10 ${activeVisual.color}`} />
                <p className={`text-sm font-semibold ${strongTxt}`}>{activeCodeItem.name}</p>
                <p className={`text-xs font-mono ${mutedTxt}`}>{formatBytes(activeCodeItem.size)}</p>
                <button type="button" onClick={() => setCanvasMode("preview")} className="inline-flex items-center gap-1.5 h-8.5 px-3.5 rounded-xl bg-primary text-white text-xs font-semibold cursor-pointer">
                  <Eye className="size-3.5" /><span>Open in Preview</span>
                </button>
              </div>
            ) : (
              <CodeEditorSurface
                value={activeCodeText}
                ext={activeCodeExt}
                path={activeCodeItem.path || activeCodeItem.name}
                isDark={isDark}
                readOnly={!canEditCode}
                wordWrap={wordWrap}
                isMobile={isMobile}
                onChange={(next) => setDraftContents((prev) => ({ ...prev, [activeCodeKey]: next }))}
                onSave={handleSaveCode}
              />
            )}
          </div>
        </div>
      </div>
    );
  };

  const renderConsoleCanvas = () => (
    <div className="flex-1 flex flex-col min-h-0 bg-[#0b0b0e] text-zinc-200">
      <div className="px-3.5 py-2.5 border-b border-white/10 bg-[#111116] flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="inline-flex items-center rounded-xl bg-white/[0.06] p-0.5">
          <button type="button" onClick={() => setConsoleSub("shell")} className={`px-3 h-7 rounded-lg text-xs font-medium cursor-pointer ${consoleSub === "shell" ? "bg-white/15 text-white" : "text-zinc-400 hover:text-zinc-200"}`}>
            Shell
          </button>
          <button type="button" onClick={() => { setConsoleSub("jobs"); fetchBgProcesses(); }} className={`inline-flex items-center gap-1.5 px-3 h-7 rounded-lg text-xs font-medium cursor-pointer ${consoleSub === "jobs" ? "bg-white/15 text-white" : "text-zinc-400 hover:text-zinc-200"}`}>
            <span>Background Jobs</span>
            {bgProcesses.length > 0 && (
              <span className={`px-1.5 rounded-full text-[10px] font-mono ${runningBgCount > 0 ? "bg-emerald-500/20 text-emerald-400" : "bg-white/10 text-zinc-400"}`}>
                {runningBgCount || bgProcesses.length}
              </span>
            )}
          </button>
        </div>

        {consoleSub === "shell" && termLogs.length > 0 && (
          <button type="button" onClick={() => setTermLogs([])} className="text-xs text-zinc-400 hover:text-rose-400 px-2 py-1 cursor-pointer">Clear</button>
        )}
      </div>

      {consoleSub === "jobs" ? (
        <div className="flex-1 overflow-y-auto p-4 space-y-2.5 custom-scrollbar">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span className="inline-flex items-center gap-1.5"><ActivitySquare className="size-3.5 text-primary" />{runningBgCount} {t("running")} / {bgProcesses.length} {t("total")}</span>
            <button type="button" onClick={fetchBgProcesses} className="text-primary hover:underline cursor-pointer">Refresh</button>
          </div>
          {bgProcesses.length === 0 ? (
            <div className="py-12 text-center text-xs text-zinc-500">No background processes in this session.</div>
          ) : (
            bgProcesses.map((proc) => (
              <div key={proc.processId} className="rounded-xl border border-white/10 bg-white/[0.03] p-3 space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <button type="button" onClick={() => setOpenProcLogId((cur) => (cur === proc.processId ? "" : proc.processId))} className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer">
                    {proc.status === "running" ? <Loader2 className="size-3.5 text-emerald-400 animate-spin shrink-0" /> : proc.exitCode === 0 ? <CheckCircle2 className="size-3.5 text-emerald-400 shrink-0" /> : <XCircle className="size-3.5 text-rose-400 shrink-0" />}
                    <span className="font-mono text-zinc-100 truncate">{proc.command}</span>
                  </button>
                  <div className="flex items-center gap-2 shrink-0 font-mono text-[11px] text-zinc-400">
                    <span>{proc.elapsedSec}s</span>
                    {proc.status === "running" && (
                      <button type="button" onClick={() => handleStopBgProcess(proc.processId)} className="px-2 py-0.5 rounded-md bg-rose-500/20 text-rose-400 hover:bg-rose-500/30 inline-flex items-center gap-1 cursor-pointer">
                        <OctagonX className="size-3" /><span>Stop</span>
                      </button>
                    )}
                  </div>
                </div>
                {openProcLogId === proc.processId && proc.outputTail && (
                  <pre className="p-2.5 rounded-lg bg-black/50 text-zinc-200 font-mono text-[11px] whitespace-pre-wrap break-words max-h-48 overflow-y-auto custom-scrollbar">
                    {proc.outputTail}
                  </pre>
                )}
              </div>
            ))
          )}
        </div>
      ) : (
        <>
          <div className="px-3.5 py-2 border-b border-white/10 bg-[#0e0e13] flex items-center gap-2 shrink-0">
            <Server className="size-3.5 text-zinc-400 shrink-0" />
            <input type="text" value={termCwd} onChange={(e) => setTermCwd(e.target.value)} placeholder={t("workspace or subdirectory")} className="flex-1 min-w-0 h-7.5 px-2.5 rounded-lg bg-white/[0.05] border border-white/10 text-xs font-mono text-zinc-100 focus:outline-none focus:border-primary/60" />
            <button type="button" onClick={() => setTermCwd("workspace")} className={`hidden sm:inline-flex px-2.5 h-7.5 rounded-lg text-[11px] font-mono items-center cursor-pointer ${termCwd === "workspace" ? "bg-primary text-white font-semibold" : "bg-white/[0.06] text-zinc-400 hover:text-zinc-200"}`}>
              workspace
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-3 font-mono text-xs custom-scrollbar">
            {termLogs.length === 0 ? (
              <div className="py-12 text-center text-zinc-500 space-y-3">
                <p>{t("Console ready in")} <span data-i18n-skip="true" className="text-zinc-300">{termCwd}</span></p>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  {(termCwd === "workspace" ? ["ls -la", "node -v", "python3 --version"] : ["pm2 list", "df -h /", "free -m"]).map((preset) => (
                    <button key={preset} type="button" onClick={() => runTerminalCommand(preset)} className="px-3 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-[11px] text-zinc-300 cursor-pointer">
                      $ {preset}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              termLogs.map((entry) => (
                <div key={entry.id} data-i18n-skip="true" className="space-y-1.5 border-b border-white/10 pb-3 last:border-b-0">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-emerald-400 select-none">$</span>
                      <span className="text-zinc-100 break-all">{entry.command}</span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {entry.running ? <Loader2 className="size-3.5 animate-spin text-amber-400" /> : entry.exitCode === 0 ? <CheckCircle2 className="size-3.5 text-emerald-400" /> : <XCircle className="size-3.5 text-rose-400" />}
                      {typeof entry.durationMs === "number" && <span className="text-[10px] text-zinc-500">{entry.durationMs}ms</span>}
                      {!entry.running && (entry.stdout || entry.stderr) && (
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await navigator.clipboard.writeText(`${entry.stdout || ""}${entry.stderr ? `\n${entry.stderr}` : ""}`);
                              setCopiedCmdId(entry.id);
                              setTimeout(() => setCopiedCmdId(""), 1400);
                            } catch {}
                          }}
                          className="p-0.5 text-zinc-400 hover:text-white cursor-pointer"
                        >
                          {copiedCmdId === entry.id ? <Check className="size-3 text-emerald-400" /> : <Copy className="size-3" />}
                        </button>
                      )}
                    </div>
                  </div>
                  {entry.stdout && <pre className="whitespace-pre-wrap break-words text-zinc-200 leading-5 pl-3">{entry.stdout}</pre>}
                  {entry.stderr && <pre className="whitespace-pre-wrap break-words text-rose-400 leading-5 pl-3">{entry.stderr}</pre>}
                </div>
              ))
            )}
            <div ref={termEndRef} />
          </div>

          <form onSubmit={(e) => { e.preventDefault(); runTerminalCommand(termCmd); }} className="p-3 border-t border-white/10 bg-[#111116] flex items-center gap-2.5 shrink-0 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            <span className="font-mono text-xs text-emerald-400 font-bold">$</span>
            <input
              type="text"
              value={termCmd}
              onChange={(e) => setTermCmd(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "ArrowUp" && cmdHistory.length > 0) {
                  e.preventDefault();
                  const next = Math.min(cmdHistory.length - 1, histIdx + 1);
                  setHistIdx(next);
                  setTermCmd(cmdHistory[next]);
                } else if (e.key === "ArrowDown") {
                  e.preventDefault();
                  const next = histIdx - 1;
                  setHistIdx(next);
                  setTermCmd(next >= 0 ? cmdHistory[next] : "");
                }
              }}
              placeholder={t("Run command...")}
              className="flex-1 h-9 px-3 rounded-xl bg-white/[0.06] border border-white/10 text-xs font-mono text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-primary/60"
              disabled={termRunning}
            />
            <button type="submit" disabled={termRunning || !termCmd.trim()} className="size-9 rounded-xl bg-primary text-white inline-flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-45">
              {termRunning ? <Loader2 className="size-4 animate-spin" /> : <Play className="size-3.5" />}
            </button>
          </form>
        </>
      )}
    </div>
  );

  const renderTasksCanvas = () => (
    <div className="flex-1 overflow-y-auto p-5 space-y-4 custom-scrollbar">
      {plan.length === 0 ? (
        <div className={`py-16 px-4 text-center rounded-2xl border border-dashed ${borderCol}`}>
          <ListChecks className={`size-8 mx-auto mb-2 opacity-40 ${mutedTxt}`} />
          <p className={`text-sm font-semibold ${strongTxt}`}>No active tasks</p>
          <p className={`text-xs mt-1 ${mutedTxt}`}>Use <code className="font-mono text-primary">/task</code> in chat or let the agent create a plan.</p>
        </div>
      ) : (
        <>
          <div className={`rounded-2xl border ${borderCol} ${barBg} p-4 space-y-3`}>
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className={`text-xs font-semibold ${strongTxt}`}>Task Progress</p>
                <p className={`text-[11px] mt-0.5 ${mutedTxt}`}>{doneTaskCount} / {plan.length} {t("completed")}</p>
              </div>
              {!isRunning && onClearPlan && (
                <button type="button" onClick={onClearPlan} className={`h-7.5 px-3 rounded-lg border ${borderCol} text-xs ${mutedTxt} hover:text-rose-400 cursor-pointer`}>Clear</button>
              )}
            </div>
            <div className="w-full h-2 rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
              <div className="h-full rounded-full bg-primary transition-all duration-300" style={{ width: `${Math.round((doneTaskCount / plan.length) * 100)}%` }} />
            </div>
          </div>

          <div className="space-y-2.5">
            {plan.map((step, idx) => (
              <div key={step.id || idx} className={`rounded-2xl border ${borderCol} ${barBg} p-3.5 space-y-1.5`}>
                <div className="flex items-center gap-2.5 min-w-0">
                  {step.status === "done" ? <CheckCircle2 className="size-4 text-emerald-500 shrink-0" /> : step.status === "in_progress" ? <Loader2 className="size-4 text-primary animate-spin shrink-0" /> : step.status === "failed" ? <XCircle className="size-4 text-rose-500 shrink-0" /> : step.status === "skipped" ? <CircleDashed className={`size-4 shrink-0 ${mutedTxt}`} /> : <span className={`size-4 rounded-full border ${borderCol} shrink-0`} />}
                  <p className={`text-xs font-medium leading-snug min-w-0 flex-1 ${step.status === "done" || step.status === "skipped" ? `${mutedTxt} line-through` : strongTxt}`}>{step.title}</p>
                </div>
                {step.note && <p className={`text-[11px] leading-relaxed ${mutedTxt}`}>{step.note}</p>}
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );

  const renderSkillsCanvas = () => (
    <div className="flex-1 flex flex-col min-h-0">
      <div className={`p-4 border-b ${borderCol} space-y-3 shrink-0`}>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1 overflow-x-auto custom-scrollbar">
            {["all", "chat", "agent", "custom"].map((sf) => (
              <button key={sf} type="button" onClick={() => setSkillFilter(sf)} className={`px-2.5 py-1 rounded-lg text-xs font-medium capitalize cursor-pointer shrink-0 ${skillFilter === sf ? "bg-primary text-white" : `${mutedTxt} ${hoverItem}`}`}>
                {sf}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => { setSkillSlug(""); setSkillName(""); setSkillDesc(""); setSkillUrl(""); setSkillBody(""); setEditingSkill((v) => !v); }}
            className="inline-flex items-center gap-1 h-8 px-3 rounded-xl bg-primary text-white text-xs font-semibold shrink-0 cursor-pointer"
          >
            <Plus className="size-3.5" /><span>Install</span>
          </button>
        </div>

        {editingSkill && (
          <form onSubmit={handleInstallOrUpdateSkill} className={`rounded-2xl border ${borderCol} ${barBg} p-3.5 space-y-2.5`}>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input type="text" value={skillSlug} onChange={(e) => setSkillSlug(e.target.value)} placeholder={t("slug (e.g. sql-pro)")} className={`h-8.5 px-2.5 rounded-lg text-xs font-mono focus:outline-none ${inputStyle}`} />
              <input type="text" value={skillName} onChange={(e) => setSkillName(e.target.value)} placeholder={t("Display Name")} className={`h-8.5 px-2.5 rounded-lg text-xs focus:outline-none ${inputStyle}`} />
            </div>
            <input type="url" value={skillUrl} onChange={(e) => setSkillUrl(e.target.value)} placeholder={t("Or raw SKILL.md URL (optional)")} className={`w-full h-8.5 px-2.5 rounded-lg text-xs font-mono focus:outline-none ${inputStyle}`} />
            <input type="text" value={skillDesc} onChange={(e) => setSkillDesc(e.target.value)} placeholder={t("Short description")} className={`w-full h-8.5 px-2.5 rounded-lg text-xs focus:outline-none ${inputStyle}`} />
            <textarea value={skillBody} onChange={(e) => setSkillBody(e.target.value)} placeholder={t("SKILL.md instructions...")} rows={4} className={`w-full p-2.5 rounded-lg text-xs font-mono resize-none focus:outline-none ${inputStyle}`} />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEditingSkill(false)} className={`h-8 px-3 rounded-lg text-xs ${mutedTxt} ${hoverItem} cursor-pointer`}>Cancel</button>
              <button type="submit" disabled={busy || (!skillUrl.trim() && !skillBody.trim())} className="h-8 px-3.5 rounded-lg bg-primary text-white text-xs font-semibold cursor-pointer disabled:opacity-50">Save</button>
            </div>
          </form>
        )}

        <div className="relative">
          <Search className={`size-3.5 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none ${mutedTxt}`} />
          <input type="text" value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t("Search skills...")} className={`w-full h-9 pl-9 pr-3 rounded-xl text-xs focus:outline-none ${inputStyle}`} />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-2.5 custom-scrollbar">
        {filteredSkills.map((skill) => {
          const chatReady = !Array.isArray(skill.modes) || skill.modes.includes("chat");
          return (
            <div key={skill.slug} className={`rounded-2xl border ${borderCol} ${barBg} p-4 space-y-2.5`}>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <code className="text-xs font-mono font-bold text-primary">/{skill.slug}</code>
                  <span className={`text-xs font-semibold ${strongTxt}`}>{skill.name}</span>
                  <span className={`px-1.5 py-0.5 rounded-md text-[10px] font-semibold ${chatReady ? "bg-sky-500/15 text-sky-400" : "bg-amber-500/15 text-amber-400"}`}>
                    {chatReady ? "Chat + Agent" : "Agent"}
                  </span>
                </div>
                <p className={`text-xs mt-1 leading-relaxed ${mutedTxt}`}>{skill.description}</p>
              </div>
              <div className="flex items-center justify-end gap-2">
                <button type="button" onClick={() => handlePreviewSkill(skill)} className={`inline-flex items-center gap-1 h-7.5 px-2.5 rounded-lg border ${borderCol} text-xs ${mutedTxt} ${hoverItem} cursor-pointer`}>
                  <Eye className="size-3" /><span>Read</span>
                </button>
                {!skill.builtin && (
                  <button type="button" onClick={() => handleStartEditSkill(skill)} className={`inline-flex items-center gap-1 h-7.5 px-2.5 rounded-lg border ${borderCol} text-xs ${mutedTxt} ${hoverItem} cursor-pointer`}>
                    <Pencil className="size-3" /><span>Edit</span>
                  </button>
                )}
                <button type="button" onClick={() => { onInvokeSkill?.(skill); if (isMobile) onClose?.(); }} className="inline-flex items-center gap-1 h-7.5 px-3 rounded-lg bg-primary/15 text-primary hover:bg-primary/25 text-xs font-semibold cursor-pointer">
                  <span>{t("Use")} /{skill.slug}</span>
                </button>
                {!skill.builtin && (
                  <button
                    type="button"
                    onClick={() =>
                      setConfirmAction({
                        title: t("Delete Skill?"),
                        message: `/${skill.slug}\n\n${t("This custom skill will be permanently removed.")}`,
                        confirmText: t("Delete Skill"),
                        onConfirm: () => handleDeleteSkill(skill.slug),
                      })
                    }
                    disabled={busy}
                    title={t("Delete")}
                    className="size-7.5 rounded-lg bg-rose-500/10 text-rose-400 hover:bg-rose-500/20 inline-flex items-center justify-center cursor-pointer"
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );

  const renderMemoryCanvas = () => (
    <div className="flex-1 flex flex-col min-h-0">
      <div className={`p-4 border-b ${borderCol} space-y-3 shrink-0`}>
        <div className="flex items-center justify-between gap-2">
          <p className={`text-xs ${mutedTxt}`}>{t("Auto-injected")} ({Math.min(12, memories.length)}/{memories.length} {t("active")})</p>
          <button type="button" onClick={() => { setMemKey(""); setMemContent(""); setMemTags(""); setEditingMem((v) => !v); }} className="inline-flex items-center gap-1 h-8 px-3 rounded-xl bg-primary text-white text-xs font-semibold cursor-pointer">
            <Plus className="size-3.5" /><span>Add Memory</span>
          </button>
        </div>

        {editingMem && (
          <form onSubmit={handleSaveMemory} className={`rounded-2xl border ${borderCol} ${barBg} p-3.5 space-y-2.5`}>
            <input type="text" value={memKey} onChange={(e) => setMemKey(e.target.value)} placeholder={t("Key (e.g. coding_style)")} className={`w-full h-8.5 px-2.5 rounded-lg text-xs font-mono focus:outline-none ${inputStyle}`} />
            <textarea value={memContent} onChange={(e) => setMemContent(e.target.value)} placeholder={t("Fact or preference...")} rows={3} className={`w-full p-2.5 rounded-lg text-xs resize-none focus:outline-none ${inputStyle}`} required />
            <input type="text" value={memTags} onChange={(e) => setMemTags(e.target.value)} placeholder={t("Tags comma-separated (optional)")} className={`w-full h-8.5 px-2.5 rounded-lg text-xs focus:outline-none ${inputStyle}`} />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEditingMem(false)} className={`h-8 px-3 rounded-lg text-xs ${mutedTxt} ${hoverItem} cursor-pointer`}>Cancel</button>
              <button type="submit" disabled={busy || !memContent.trim()} className="h-8 px-3.5 rounded-lg bg-primary text-white text-xs font-semibold cursor-pointer disabled:opacity-50">Save</button>
            </div>
          </form>
        )}

        <div className="relative">
          <Search className={`size-3.5 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none ${mutedTxt}`} />
          <input type="text" value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t("Search memory...")} className={`w-full h-9 pl-9 pr-3 rounded-xl text-xs focus:outline-none ${inputStyle}`} />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-2.5 custom-scrollbar">
        {filteredMemories.length === 0 ? (
          <div className={`py-14 px-4 text-center rounded-2xl border border-dashed ${borderCol}`}>
            <Brain className={`size-8 mx-auto mb-2 opacity-40 ${mutedTxt}`} />
            <p className={`text-sm font-semibold ${strongTxt}`}>No saved memories</p>
            <p className={`text-xs mt-1 ${mutedTxt}`}>Store rules, preferences, or stack notes remembered across sessions.</p>
          </div>
        ) : (
          filteredMemories.map((m) => (
            <div key={m.id} className={`rounded-2xl border ${borderCol} ${barBg} p-4 space-y-2`}>
              <div className="flex items-start justify-between gap-2">
                <div data-i18n-skip="true" className="min-w-0 flex-1">
                  <p className="text-xs font-mono font-bold text-primary truncate">{m.key}</p>
                  <p className={`text-xs mt-1 leading-relaxed whitespace-pre-wrap break-words ${strongTxt}`}>{m.content}</p>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button type="button" onClick={() => { setMemKey(m.key || ""); setMemContent(m.content || ""); setMemTags((m.tags || []).join(", ")); setEditingMem(true); }} className={`size-7 rounded-lg inline-flex items-center justify-center ${mutedTxt} ${hoverItem} cursor-pointer`} title={t("Edit")}><Pencil className="size-3.5" /></button>
                  <button
                    type="button"
                    onClick={() =>
                      setConfirmAction({
                        title: t("Delete Memory?"),
                        message: `${m.key || m.content?.slice(0, 60)}\n\n${t("This saved memory will be permanently deleted.")}`,
                        confirmText: t("Delete Memory"),
                        onConfirm: () => handleDeleteMemory(m.id),
                      })
                    }
                    disabled={busy}
                    className="size-7 rounded-lg bg-rose-500/10 text-rose-400 hover:bg-rose-500/20 inline-flex items-center justify-center cursor-pointer"
                    title={t("Delete")}
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </div>
              </div>
              {m.tags?.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {m.tags.map((tag) => <span key={tag} className={`px-2 py-0.5 rounded-md border ${borderCol} text-[10px] font-mono ${mutedTxt}`}>#{tag}</span>)}
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );

  const handleToggleStudioMenu = () => {
    if (studioMenuOpen) {
      setStudioMenuOpen(false);
      return;
    }
    const rect = studioMenuRef.current?.getBoundingClientRect();
    if (rect) {
      const top = Math.min(window.innerHeight - 220, Math.max(8, Math.round(rect.bottom + 8)));
      const right = Math.max(8, Math.round(window.innerWidth - rect.right));
      setStudioMenuPos({ top, right });
    }
    setStudioMenuOpen(true);
  };

  const studioPopoverPortal = mounted && studioMenuOpen
    ? createPortal(
        <div
          ref={studioPopoverRef}
          style={{ top: `${studioMenuPos.top}px`, right: `${studioMenuPos.right}px` }}
          className="fixed z-[95] w-56 rounded-2xl glass-menu p-2 space-y-1 scale-in"
        >
          {[
            { id: "tasks", label: "Tasks", icon: ListChecks, meta: plan.length ? `${doneTaskCount}/${plan.length}` : "0" },
            { id: "skills", label: "Skills", icon: Wand2, meta: String(skills.length) },
            { id: "memory", label: "Memory", icon: Brain, meta: String(memories.length) },
          ].map((item) => {
            const Icon = item.icon;
            const active = canvasMode === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setCanvasMode(item.id);
                  setStudioMenuOpen(false);
                  setSearch("");
                  onTabChange?.(item.id);
                  if (item.id === "skills") onRefreshSkills?.();
                  if (item.id === "memory") onRefreshMemories?.();
                }}
                className={`w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-xl text-xs font-medium cursor-pointer ${
                  active ? "bg-primary/14 text-primary font-semibold" : `${strongTxt} ${hoverItem}`
                }`}
              >
                <span className="flex items-center gap-2.5"><Icon className="size-4" /><span>{item.label}</span></span>
                <span className={`text-[11px] font-mono ${mutedTxt}`}>{item.meta}</span>
              </button>
            );
          })}
          {files.length > 0 && (
            <>
              <div className={`my-1 border-t ${borderCol}`} />
              <a
                href={`/api/dashboard/chat/workspace/archive?sessionId=${encodeURIComponent(sessionId || "default")}`}
                target="_blank"
                rel="noreferrer"
                onClick={() => setStudioMenuOpen(false)}
                className={`w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-xl text-xs font-medium ${strongTxt} ${hoverItem}`}
              >
                <span className="flex items-center gap-2.5"><Archive className="size-4 text-primary" /><span>Download ZIP</span></span>
                <span className={`text-[11px] font-mono ${mutedTxt}`}>{files.length}</span>
              </a>
            </>
          )}
        </div>,
        document.body
      )
    : null;

  const renderStudioPopover = () => (
    <div className="relative" ref={studioMenuRef}>
      <button
        type="button"
        onClick={handleToggleStudioMenu}
        className={`relative size-8.5 rounded-xl inline-flex items-center justify-center cursor-pointer transition-colors ${
          ["tasks", "skills", "memory"].includes(canvasMode) || studioMenuOpen
            ? "bg-primary/15 text-primary"
            : `${mutedTxt} ${hoverItem}`
        }`}
        title={t("Tasks, Skills & Memory")}
        aria-label={t("Tasks, Skills & Memory")}
      >
        <SlidersHorizontal className="size-4" />
        {plan.length > 0 && <span className="absolute top-1.5 right-1.5 size-1.5 rounded-full bg-primary" />}
      </button>
    </div>
  );

  const confirmModalPortal = mounted && confirmAction
    ? createPortal(
        <ConfirmModal
          isOpen={Boolean(confirmAction)}
          onClose={() => !busy && setConfirmAction(null)}
          onConfirm={async () => {
            const action = confirmAction;
            if (!action?.onConfirm) return;
            await action.onConfirm();
            setConfirmAction(null);
          }}
          title={confirmAction.title}
          message={confirmAction.message}
          confirmText={confirmAction.confirmText || t("Delete")}
          cancelText={t("Cancel")}
          variant="danger"
          loading={busy}
          zIndexClass="z-[95]"
        />,
        document.body
      )
    : null;

  if (isMobile) {
    if (!mounted) return null;
    return (
      <>
        {createPortal(
          <div className={`fixed inset-0 z-[70] h-dvh w-screen flex flex-col overflow-hidden glass-stage ${surface}`}>
        <header className={`relative z-30 h-14 px-3.5 border-b ${borderCol} ${barBg} flex items-center justify-between gap-2.5 shrink-0`}>
          <div className={`inline-flex items-center rounded-xl p-1 ${pillTrack}`}>
            {[
              { id: "preview", label: "Preview", icon: Eye },
              { id: "code", label: "Code", icon: Code2 },
              { id: "console", label: "Console", icon: Terminal },
            ].map((tab) => {
              const Icon = tab.icon;
              const active = canvasMode === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setCanvasMode(tab.id);
                    onTabChange?.(tab.id === "code" ? "files" : tab.id === "preview" ? "artifact" : "console");
                    if (tab.id === "code") onRefreshFiles?.();
                    if (tab.id === "console") fetchBgProcesses();
                  }}
                  className={`inline-flex items-center gap-1.5 h-8 px-3 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                    active ? pillActive : mutedTxt
                  }`}
                >
                  <Icon className="size-3.5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {renderStudioPopover()}
            <button
              type="button"
              onClick={onClose}
              className={`size-8.5 rounded-xl inline-flex items-center justify-center ${mutedTxt} hover:text-rose-400 cursor-pointer`}
              aria-label={t("Close Workspace")}
            >
              <X className="size-4.5" />
            </button>
          </div>
        </header>

        <div className="relative flex-1 flex flex-col min-h-0 overflow-hidden">
          <div className={canvasMode === "preview" ? "flex-1 flex flex-col min-h-0 overflow-hidden" : "hidden"}>
            {renderPreviewCanvas()}
          </div>
          {canvasMode === "code" && renderCodeCanvas()}
          {canvasMode === "console" && renderConsoleCanvas()}
          {canvasMode === "tasks" && renderTasksCanvas()}
          {canvasMode === "skills" && renderSkillsCanvas()}
          {canvasMode === "memory" && renderMemoryCanvas()}

          {mobileFilesDrawer && (
            <div className="fixed inset-0 z-[80] flex justify-start bg-black/45 backdrop-blur-xs fade-in" onClick={() => setMobileFilesDrawer(false)}>
              <div className={`h-full w-[82vw] max-w-[310px] border-r ${borderCol} ${isDark ? "bg-[#12151f]/94" : "bg-white/94"} backdrop-blur-2xl flex flex-col overflow-hidden shadow-2xl`} onClick={(e) => e.stopPropagation()}>
                <div className={`h-13 px-4 border-b ${borderCol} flex items-center justify-between shrink-0`}>
                  <span className={`text-sm font-semibold ${strongTxt}`}>{t("Files")} ({files.length})</span>
                  <button type="button" onClick={() => setMobileFilesDrawer(false)} className={`size-8 rounded-xl inline-flex items-center justify-center ${mutedTxt} ${hoverItem} cursor-pointer`}>
                    <X className="size-4" />
                  </button>
                </div>
                {renderFileTreePane(true)}
              </div>
            </div>
          )}
        </div>
      </div>,
          document.body
        )}
        {studioPopoverPortal}
        {confirmModalPortal}
      </>
    );
  }

  const desktopCard = (
    <div className={`h-full w-full flex flex-col rounded-3xl glass-modal ${surface} overflow-hidden`}>
      <header className={`relative z-30 h-12 px-3 border-b ${borderCol} ${barBg} flex items-center justify-between gap-2 shrink-0 select-none`}>
        <div className={`inline-flex items-center rounded-xl p-1 shrink-0 ${pillTrack}`}>
          {[
            { id: "preview", label: "Preview", icon: Eye },
            { id: "code", label: "Code", icon: Code2 },
            { id: "console", label: "Console", icon: Terminal },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = canvasMode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setCanvasMode(tab.id);
                  onTabChange?.(tab.id === "code" ? "files" : tab.id === "preview" ? "artifact" : "console");
                  if (tab.id === "code") onRefreshFiles?.();
                  if (tab.id === "console") fetchBgProcesses();
                }}
                className={`inline-flex items-center gap-1.5 h-7.5 px-2.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                  active ? pillActive : `${mutedTxt} hover:text-text-main`
                }`}
              >
                <Icon className="size-3.5" />
                <span>{tab.label}</span>
                {tab.id === "console" && runningBgCount > 0 && <span className="size-1.5 rounded-full bg-emerald-400 animate-pulse" />}
              </button>
            );
          })}
        </div>

        {canvasMode === "preview" ? (
          <div className="flex items-center gap-2 min-w-0 flex-1 justify-center max-w-lg overflow-hidden">
            <div className={`hidden xl:inline-flex items-center rounded-xl p-0.5 shrink-0 ${pillTrack}`}>
              {[
                { id: "desktop", icon: Monitor, label: "Desktop" },
                { id: "tablet", icon: Tablet, label: "Tablet" },
                { id: "mobile", icon: Smartphone, label: "Mobile" },
              ].map((vp) => {
                const VpIcon = vp.icon;
                return (
                  <button
                    key={vp.id}
                    type="button"
                    onClick={() => setViewport(vp.id)}
                    className={`size-7 rounded-lg inline-flex items-center justify-center cursor-pointer transition-all ${viewport === vp.id ? pillActive : mutedTxt}`}
                    title={`${t(vp.label)} ${t("viewport")}`}
                  >
                    <VpIcon className="size-3.5" />
                  </button>
                );
              })}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSubmitPreviewAddress(addressDraft);
              }}
              className={`flex items-center gap-1.5 h-8 px-2.5 rounded-xl border ${borderCol} ${surface} min-w-0 flex-1 overflow-hidden`}
            >
              {liveServer ? (
                <span className="size-2 rounded-full bg-emerald-500 animate-pulse shrink-0" title={t("Connected to live web server")} />
              ) : (
                <Globe className={`size-3.5 shrink-0 ${mutedTxt}`} />
              )}
              <input
                type="text"
                value={addressDraft}
                onChange={(e) => setAddressDraft(e.target.value)}
                placeholder={t("localhost:3000 or /index.html")}
                className={`w-0 flex-1 min-w-0 bg-transparent text-xs font-mono focus:outline-none ${strongTxt}`}
              />
              <button type="button" onClick={reloadActivePreviewTab} className={`size-5 rounded inline-flex items-center justify-center shrink-0 ${mutedTxt} hover:text-primary cursor-pointer`} title={t("Reload")}>
                <RotateCw className="size-3" />
              </button>
              {activePreviewExternalUrl && (
                <a href={activePreviewExternalUrl} target="_blank" rel="noreferrer" className={`size-5 rounded inline-flex items-center justify-center shrink-0 ${mutedTxt} hover:text-primary`} title={t("Open in new tab")}>
                  <ExternalLink className="size-3" />
                </a>
              )}
            </form>
          </div>
        ) : (
          <div className="flex-1 min-w-0 flex items-center justify-center">
            {["tasks", "skills", "memory"].includes(canvasMode) && (
              <span className={`text-xs font-semibold capitalize ${strongTxt}`}>{canvasMode}</span>
            )}
          </div>
        )}

        <div className="relative z-10 flex items-center gap-1 shrink-0">
          {renderStudioPopover()}
          <button
            type="button"
            onClick={() => {
              setStudioMenuOpen(false);
              setExpandedFull((v) => !v);
            }}
            className={`size-8.5 rounded-xl inline-flex items-center justify-center cursor-pointer ${mutedTxt} ${hoverItem}`}
            title={expandedFull ? t("Dock side-by-side") : t("Expand fullscreen")}
            aria-label={expandedFull ? t("Dock side-by-side") : t("Expand fullscreen")}
          >
            {expandedFull ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}
          </button>
          <button
            type="button"
            onClick={() => {
              setStudioMenuOpen(false);
              setExpandedFull(false);
              onClose?.();
            }}
            className={`size-8.5 rounded-xl inline-flex items-center justify-center cursor-pointer ${mutedTxt} hover:text-rose-400`}
            title={t("Close Workspace")}
            aria-label={t("Close Workspace")}
          >
            <X className="size-4" />
          </button>
        </div>
      </header>

      <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
        <div className={canvasMode === "preview" ? "flex-1 flex flex-col min-h-0 overflow-hidden" : "hidden"}>
          {renderPreviewCanvas()}
        </div>
        {canvasMode === "code" && renderCodeCanvas()}
        {canvasMode === "console" && renderConsoleCanvas()}
        {canvasMode === "tasks" && renderTasksCanvas()}
        {canvasMode === "skills" && renderSkillsCanvas()}
        {canvasMode === "memory" && renderMemoryCanvas()}
      </div>
    </div>
  );

  if (expandedFull && mounted) {
    return (
      <>
        {createPortal(
          <div className="fixed inset-0 z-[85] p-3 sm:p-4 bg-black/55 backdrop-blur-xs fade-in">
            {desktopCard}
          </div>,
          document.body
        )}
        {studioPopoverPortal}
        {confirmModalPortal}
      </>
    );
  }

  return (
    <>
      <aside
        style={{ width: `${panelWidthPct}%` }}
        className="relative h-full min-w-[420px] shrink-0 p-2.5 pl-1.5 flex flex-col overflow-hidden"
      >
        <div
          onMouseDown={(e) => {
            e.preventDefault();
            setResizing(true);
          }}
          title={t("Drag to resize Workspace")}
          className="absolute inset-y-4 left-0 w-2 z-20 cursor-col-resize rounded-full hover:bg-primary/40 transition-colors"
        />
        {desktopCard}
      </aside>
      {studioPopoverPortal}
      {confirmModalPortal}
    </>
  );
}
