"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  X,
  FolderOpen,
  Folder,
  FolderTree,
  ChevronRight,
  ChevronDown,
  Terminal,
  TerminalSquare,
  Wand2,
  Upload,
  FilePlus2,
  RefreshCw,
  Eye,
  Code2,
  Columns2,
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
  CheckSquare,
  RotateCw,
} from "lucide-react";
import { useTheme } from "@/shared/hooks/useTheme";
import MarkdownContent from "./MarkdownContent";
import CodeEditorSurface, { getMonacoLanguage } from "./CodeEditorSurface";

const CODE_EXTS = new Set(["js", "mjs", "cjs", "ts", "tsx", "jsx", "py", "go", "rs", "java", "c", "cpp", "h", "sh", "bash", "zsh", "sql", "json", "xml", "yaml", "yml", "html", "htm", "css", "scss", "toml", "ini", "env", "svg"]);
const TEXT_EDITABLE_EXTS = new Set(["md", "markdown", "txt", "csv", "tsv", "json", "html", "htm", "css", "scss", "js", "mjs", "cjs", "ts", "tsx", "jsx", "py", "go", "rs", "java", "c", "cpp", "h", "sh", "bash", "zsh", "sql", "yaml", "yml", "xml", "log", "ini", "toml", "env", "svg", "mermaid", "mmd"]);

function formatBytes(bytes = 0) {
  const n = Number(bytes || 0);
  if (!n) return "0 B";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

function getFileVisual(file) {
  const ext = String(file?.ext || "").toLowerCase();
  if (file?.kind === "image" || ["png", "jpg", "jpeg", "webp", "gif", "avif"].includes(ext)) {
    return { Icon: ImageIcon, color: "text-pink-400" };
  }
  if (file?.kind === "audio" || ["mp3", "wav", "ogg", "m4a"].includes(ext)) {
    return { Icon: Music, color: "text-violet-400" };
  }
  if (file?.kind === "video" || ["mp4", "webm", "mov"].includes(ext)) {
    return { Icon: Film, color: "text-fuchsia-400" };
  }
  if (ext === "zip") return { Icon: Archive, color: "text-amber-400" };
  if (["csv", "tsv", "xlsx"].includes(ext)) return { Icon: FileSpreadsheet, color: "text-emerald-400" };
  if (["js", "mjs", "cjs"].includes(ext)) return { Icon: FileCode, color: "text-yellow-400" };
  if (["ts", "tsx"].includes(ext)) return { Icon: FileCode, color: "text-sky-400" };
  if (ext === "jsx") return { Icon: FileCode, color: "text-cyan-400" };
  if (ext === "py") return { Icon: FileCode, color: "text-emerald-400" };
  if (["html", "htm"].includes(ext)) return { Icon: FileCode, color: "text-orange-400" };
  if (["css", "scss"].includes(ext)) return { Icon: FileCode, color: "text-blue-400" };
  if (["json", "yaml", "yml", "toml"].includes(ext)) return { Icon: FileCode, color: "text-amber-300" };
  if (["sh", "bash", "zsh"].includes(ext)) return { Icon: Terminal, color: "text-lime-400" };
  if (["md", "markdown"].includes(ext)) return { Icon: FileText, color: "text-indigo-400" };
  if (ext === "svg") return { Icon: ImageIcon, color: "text-orange-300" };
  if (CODE_EXTS.has(ext)) return { Icon: FileCode, color: "text-sky-300" };
  return { Icon: FileText, color: "text-zinc-400" };
}

function getArtifactKey(item) {
  if (!item) return "";
  return String(item.path || item.id || item.name || "");
}

function parseCsvRows(text) {
  const lines = String(text || "").split(/\r?\n/).filter((l) => l.trim());
  return lines.slice(0, 250).map((line) => line.split(",").map((c) => c.trim().replace(/^"|"$/g, "")));
}

function buildNestedTree(files = []) {
  const root = { name: "", path: "", type: "folder", children: [], childMap: new Map() };
  for (const file of files) {
    const rawPath = String(file.path || file.name || "").replace(/^\/+/, "");
    const parts = rawPath.split("/").filter(Boolean);
    if (!parts.length) continue;
    let cur = root;
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      const isLast = i === parts.length - 1;
      const curPath = parts.slice(0, i + 1).join("/");
      if (isLast) {
        cur.children.push({ name: part, path: curPath, type: "file", file });
      } else {
        if (!cur.childMap.has(part)) {
          const folderNode = { name: part, path: curPath, type: "folder", children: [], childMap: new Map() };
          cur.childMap.set(part, folderNode);
          cur.children.push(folderNode);
        }
        cur = cur.childMap.get(part);
      }
    }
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
  const [mounted, setMounted] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const [expandedFull, setExpandedFull] = useState(false);
  const [panelWidthPct, setPanelWidthPct] = useState(54);
  const [resizing, setResizing] = useState(false);

  const [activityView, setActivityView] = useState("explorer");
  const [explorerOpen, setExplorerOpen] = useState(true);
  const [mobileExplorerDrawer, setMobileExplorerDrawer] = useState(false);
  const [mobileSection, setMobileSection] = useState("editor");
  const [mobileMoreSub, setMobileMoreSub] = useState("skills");
  const [terminalOpen, setTerminalOpen] = useState(false);
  const [terminalTab, setTerminalTab] = useState("shell");
  const [terminalHeight, setTerminalHeight] = useState(230);

  const [openTabs, setOpenTabs] = useState([]);
  const [activeKey, setActiveKey] = useState("");
  const [fileContents, setFileContents] = useState({});
  const [draftContents, setDraftContents] = useState({});
  const [loadingKeys, setLoadingKeys] = useState({});
  const [savingKey, setSavingKey] = useState("");
  const [savedBadgeKey, setSavedBadgeKey] = useState("");
  const [editorMode, setEditorMode] = useState("code");
  const [wordWrap, setWordWrap] = useState(true);
  const [cursorPos, setCursorPos] = useState({ line: 1, col: 1 });
  const [previewNonce, setPreviewNonce] = useState(0);
  const [copiedKey, setCopiedKey] = useState("");

  const [search, setSearch] = useState("");
  const [fileTypeFilter, setFileTypeFilter] = useState("all");
  const [collapsedDirs, setCollapsedDirs] = useState({});
  const [selectMode, setSelectMode] = useState(false);
  const [selectedPaths, setSelectedPaths] = useState({});
  const [mobileActionPath, setMobileActionPath] = useState("");
  const [draggingFiles, setDraggingFiles] = useState(false);
  const [creatingFile, setCreatingFile] = useState(false);
  const [newPath, setNewPath] = useState("");
  const [newContent, setNewContent] = useState("");
  const [renamingPath, setRenamingPath] = useState("");
  const [renameTarget, setRenameTarget] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const uploadInputRef = useRef(null);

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
    if (!isOpen) return;
    if (activeTab === "terminal") {
      setTerminalOpen(true);
      setMobileSection("terminal");
    } else if (activeTab === "tasks") {
      setActivityView("tasks");
      setMobileSection("tasks");
    } else if (activeTab === "skills") {
      setActivityView("skills");
      setMobileSection("more");
      setMobileMoreSub("skills");
    } else if (activeTab === "memory") {
      setActivityView("memory");
      setMobileSection("more");
      setMobileMoreSub("memory");
    } else if (activeTab === "artifact") {
      setActivityView("explorer");
      setMobileSection("editor");
    } else {
      setActivityView("explorer");
      setExplorerOpen(true);
      if (openTabs.length === 0 && !artifact) {
        setMobileSection("files");
      }
    }
  }, [isOpen, activeTab, artifact, openTabs.length]);

  const loadItemContent = useCallback(async (item, forceReload = false) => {
    const key = getArtifactKey(item);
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

  const openItemInEditor = useCallback(
    (item, opts = {}) => {
      if (!item) return;
      const key = getArtifactKey(item);
      if (!key) return;
      setOpenTabs((prev) => {
        const exists = prev.some((t) => getArtifactKey(t) === key);
        if (exists) {
          return prev.map((t) => (getArtifactKey(t) === key ? { ...t, ...item } : t));
        }
        return [...prev.slice(-11), item];
      });
      setActiveKey(key);
      setActivityView("explorer");
      setMobileSection("editor");
      setMobileExplorerDrawer(false);
      onSelectArtifact?.(item);
      const ext = String(item.ext || "").toLowerCase();
      const previewPreferred =
        opts.preferPreview ||
        ["html", "htm", "svg", "mermaid", "mmd", "pdf", "png", "jpg", "jpeg", "webp", "gif", "mp4", "webm", "mp3", "wav"].includes(ext) ||
        ["image", "audio", "video"].includes(item.kind);
      setEditorMode(previewPreferred ? "preview" : "code");
      loadItemContent(item, Boolean(opts.forceReload));
    },
    [loadItemContent, onSelectArtifact]
  );

  useEffect(() => {
    if (!artifact) return;
    const key = getArtifactKey(artifact);
    if (!key) return;
    setOpenTabs((prev) => {
      const exists = prev.some((t) => getArtifactKey(t) === key);
      if (exists) return prev.map((t) => (getArtifactKey(t) === key ? { ...t, ...artifact } : t));
      return [...prev.slice(-11), artifact];
    });
    setActiveKey(key);
    const ext = String(artifact.ext || "").toLowerCase();
    const isVisualPreview =
      ["html", "htm", "svg", "mermaid", "mmd", "pdf", "png", "jpg", "jpeg", "webp", "gif"].includes(ext) ||
      ["image", "audio", "video"].includes(artifact.kind);
    setEditorMode(isVisualPreview ? "preview" : "code");
    loadItemContent(artifact, false);
  }, [artifact, loadItemContent]);

  useEffect(() => {
    if (!resizing) return;
    const onMove = (e) => {
      const vw = window.innerWidth || 1280;
      const nextPct = Math.min(76, Math.max(36, Math.round(((vw - e.clientX) / vw) * 100)));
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
      }
    } catch {}
  }, [sessionId]);

  useEffect(() => {
    if (!isOpen) return;
    if (!terminalOpen && mobileSection !== "terminal") return;
    fetchBgProcesses();
    const timer = setInterval(fetchBgProcesses, 4000);
    return () => clearInterval(timer);
  }, [isOpen, terminalOpen, mobileSection, fetchBgProcesses]);

  useEffect(() => {
    termEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [termLogs.length]);

  const activeItem = useMemo(() => {
    const found = openTabs.find((t) => getArtifactKey(t) === activeKey);
    if (found) return found;
    if (openTabs.length > 0) return openTabs[openTabs.length - 1];
    return artifact || allArtifacts[allArtifacts.length - 1] || null;
  }, [openTabs, activeKey, artifact, allArtifacts]);

  const activeItemKey = getArtifactKey(activeItem);
  const activeExt = String(activeItem?.ext || "").toLowerCase();
  const isImage = activeItem?.kind === "image" || ["png", "jpg", "jpeg", "webp", "gif", "avif"].includes(activeExt);
  const isAudio = activeItem?.kind === "audio" || ["mp3", "wav", "ogg", "m4a", "aac", "flac", "opus"].includes(activeExt);
  const isVideo = activeItem?.kind === "video" || ["mp4", "webm", "mov", "mkv"].includes(activeExt);
  const isSvg = activeExt === "svg";
  const isMarkdown = activeExt === "md" || activeExt === "markdown";
  const isHtml = activeExt === "html" || activeExt === "htm";
  const isMermaid = activeExt === "mermaid" || activeExt === "mmd";
  const isCsv = activeExt === "csv" || activeExt === "tsv";
  const isPdf = activeExt === "pdf";
  const isBinaryMedia = isImage || isAudio || isVideo || isPdf;
  const canEditActive = Boolean(activeItem?.path && sessionId && !isBinaryMedia && (TEXT_EDITABLE_EXTS.has(activeExt) || !activeExt));
  const canPreviewActive = isHtml || isMarkdown || isSvg || isMermaid || isCsv || isBinaryMedia;

  const activeText = draftContents[activeItemKey] ?? fileContents[activeItemKey] ?? activeItem?.previewText ?? "";
  const activeOriginal = fileContents[activeItemKey] ?? activeItem?.previewText ?? "";
  const activeIsDirty = Boolean(canEditActive && activeItemKey && activeText !== activeOriginal);
  const activeLoading = Boolean(loadingKeys[activeItemKey]);
  const activeLineCount = useMemo(() => (activeText ? String(activeText).split("\n").length : 0), [activeText]);
  const csvRows = useMemo(() => (isCsv && activeText ? parseCsvRows(activeText) : []), [isCsv, activeText]);

  const filteredFiles = useMemo(() => {
    const q = search.trim().toLowerCase();
    return files.filter((f) => {
      const ext = String(f.ext || "").toLowerCase();
      if (fileTypeFilter === "code" && !CODE_EXTS.has(ext)) return false;
      if (fileTypeFilter === "media" && !["image", "audio", "video"].includes(f.kind)) return false;
      if (fileTypeFilter === "docs" && (CODE_EXTS.has(ext) || ["image", "audio", "video"].includes(f.kind))) return false;
      if (!q) return true;
      return f.name.toLowerCase().includes(q) || f.path.toLowerCase().includes(q);
    });
  }, [files, search, fileTypeFilter]);

  const fileTree = useMemo(() => buildNestedTree(filteredFiles), [filteredFiles]);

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

  const selectedPathList = useMemo(() => Object.keys(selectedPaths).filter((k) => selectedPaths[k]), [selectedPaths]);
  const totalSize = useMemo(() => files.reduce((sum, f) => sum + Number(f.size || 0), 0), [files]);
  const runningBgCount = useMemo(() => bgProcesses.filter((p) => p.status === "running").length, [bgProcesses]);
  const doneTaskCount = useMemo(() => plan.filter((p) => p.status === "done").length, [plan]);

  const handleSaveActiveFile = useCallback(async () => {
    if (!activeItem?.path || !sessionId || !canEditActive || savingKey) return;
    const key = getArtifactKey(activeItem);
    const content = draftContents[key] ?? fileContents[key] ?? "";
    setSavingKey(key);
    setError("");
    try {
      const res = await fetch("/api/dashboard/chat/workspace", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId, path: activeItem.path, content }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to save file");
      setFileContents((prev) => ({ ...prev, [key]: content }));
      setDraftContents((prev) => ({ ...prev, [key]: content }));
      setSavedBadgeKey(key);
      setTimeout(() => setSavedBadgeKey((cur) => (cur === key ? "" : cur)), 1800);
      if (data.file) {
        setOpenTabs((prev) => prev.map((t) => (getArtifactKey(t) === key ? { ...t, ...data.file, previewText: content } : t)));
      }
      onRefreshFiles?.();
    } catch (err) {
      setError(err?.message || "Save failed");
    } finally {
      setSavingKey("");
    }
  }, [activeItem, sessionId, canEditActive, savingKey, draftContents, fileContents, onRefreshFiles]);

  const handleCloseTab = (key, e) => {
    e?.stopPropagation();
    setOpenTabs((prev) => {
      const idx = prev.findIndex((t) => getArtifactKey(t) === key);
      const next = prev.filter((t) => getArtifactKey(t) !== key);
      if (activeKey === key) {
        const fallback = next[Math.min(idx, next.length - 1)] || null;
        setActiveKey(fallback ? getArtifactKey(fallback) : "");
      }
      return next;
    });
  };

  const handleCopyActive = async () => {
    if (!activeText) return;
    try {
      await navigator.clipboard.writeText(activeText);
      setCopiedKey(activeItemKey);
      setTimeout(() => setCopiedKey(""), 1500);
    } catch {}
  };

  const handleDownloadActive = () => {
    if (!activeItem) return;
    if (activeItem.downloadUrl && !activeIsDirty) {
      window.open(activeItem.downloadUrl, "_blank", "noopener,noreferrer");
      return;
    }
    if (activeItem.dataUrl) {
      const a = document.createElement("a");
      a.href = activeItem.dataUrl;
      a.download = activeItem.name || "artifact";
      a.click();
      return;
    }
    const blob = new Blob([activeText || ""], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = activeItem.name || `file.${activeExt || "txt"}`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const uploadFilesList = async (fileList) => {
    const list = Array.from(fileList || []);
    if (!list.length) return;
    setBusy(true);
    setError("");
    try {
      let lastFile = null;
      for (const file of list) {
        const fd = new FormData();
        fd.append("sessionId", sessionId || "default");
        fd.append("file", file);
        const res = await fetch("/api/dashboard/chat/workspace", { method: "POST", body: fd });
        const d = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(d.error || `Failed to upload ${file.name}`);
        if (d.file) lastFile = d.file;
      }
      onRefreshFiles?.();
      if (lastFile) openItemInEditor(lastFile, { forceReload: true });
    } catch (err) {
      setError(err?.message || "Upload failed");
    } finally {
      setBusy(false);
    }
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
      openItemInEditor({ ...created, previewText: newContent }, { forceReload: false });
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
      setOpenTabs((prev) =>
        prev.map((t) => (t.path === fromPath && data.file ? { ...t, ...data.file } : t))
      );
      if (activeKey === fromPath && data.file?.path) setActiveKey(data.file.path);
      onRefreshFiles?.();
    } catch (err) {
      setError(err?.message || "Rename failed");
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteFile = async (file) => {
    setBusy(true);
    setError("");
    try {
      const res = await fetch(
        `/api/dashboard/chat/workspace?sessionId=${encodeURIComponent(sessionId || "default")}&path=${encodeURIComponent(file.path)}`,
        { method: "DELETE" }
      );
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.error || "Failed to delete");
      }
      setSelectedPaths((prev) => {
        const next = { ...prev };
        delete next[file.path];
        return next;
      });
      setMobileActionPath("");
      handleCloseTab(file.path);
      onRefreshFiles?.();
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
      setOpenTabs((prev) => prev.filter((t) => !selectedPathList.includes(t.path)));
      setSelectedPaths({});
      setSelectMode(false);
      onRefreshFiles?.();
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
        openItemInEditor({
          id: `skill_${data.skill.slug}`,
          name: `${data.skill.slug}.md`,
          title: `${data.skill.slug}/SKILL.md`,
          ext: "md",
          kind: "document",
          previewText: data.skill.content || "",
        });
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

  const ideBg = isDark ? "bg-[#1e1e1e] text-[#cccccc]" : "bg-[#ffffff] text-[#24292e]";
  const chromeBg = isDark ? "bg-[#18181b]" : "bg-[#f3f4f6]";
  const sidebarBg = isDark ? "bg-[#18181b]" : "bg-[#f8f9fa]";
  const tabBarBg = isDark ? "bg-[#1b1b1f]" : "bg-[#eceef1]";
  const borderCol = isDark ? "border-[#2c2c32]" : "border-[#e2e5ea]";
  const hoverRow = isDark ? "hover:bg-white/[0.06]" : "hover:bg-black/[0.05]";
  const mutedTxt = isDark ? "text-[#8e9299]" : "text-[#636c76]";
  const strongTxt = isDark ? "text-[#f0f1f4]" : "text-[#1f2328]";
  const inputBg = isDark
    ? "bg-[#111114] border border-[#32323a] text-[#e6e7eb] placeholder:text-[#6e727a]"
    : "bg-white border border-[#d0d7de] text-[#1f2328] placeholder:text-[#8c959f]";

  const mediaSrc = activeItem?.dataUrl || activeItem?.url || "";

  const renderTreeNodes = (nodes, depth = 0, touchFriendly = false) => {
    return nodes.map((node) => {
      if (node.type === "folder") {
        const isCollapsed = Boolean(collapsedDirs[node.path]);
        return (
          <div key={`dir:${node.path}`}>
            <button
              type="button"
              onClick={() => setCollapsedDirs((p) => ({ ...p, [node.path]: !p[node.path] }))}
              style={{ paddingLeft: `${depth * 14 + 10}px` }}
              className={`w-full flex items-center gap-1.5 pr-2.5 ${touchFriendly ? "h-10 text-[13px]" : "h-7.5 text-[12px]"} font-medium ${strongTxt} ${hoverRow} transition-colors cursor-pointer`}
            >
              {isCollapsed ? <ChevronRight className="size-3.5 shrink-0 opacity-70" /> : <ChevronDown className="size-3.5 shrink-0 opacity-70" />}
              {isCollapsed ? <Folder className="size-3.5 text-amber-400 shrink-0" /> : <FolderOpen className="size-3.5 text-amber-400 shrink-0" />}
              <span className="truncate font-mono">{node.name}</span>
            </button>
            {!isCollapsed && renderTreeNodes(node.children, depth + 1, touchFriendly)}
          </div>
        );
      }

      const file = node.file;
      const { Icon, color } = getFileVisual(file);
      const isSelected = activeItemKey === file.path;
      const checked = Boolean(selectedPaths[file.path]);
      const isRenaming = renamingPath === file.path;
      const isDirty = Boolean(draftContents[file.path] !== undefined && fileContents[file.path] !== undefined && draftContents[file.path] !== fileContents[file.path]);
      const actionsOpen = touchFriendly && mobileActionPath === file.path;

      return (
        <div key={`file:${file.path}`}>
          <div
            style={{ paddingLeft: `${depth * 14 + (selectMode ? 8 : 14)}px` }}
            className={`group flex items-center gap-2 pr-2 ${touchFriendly ? "h-11" : "h-7.5"} transition-colors ${
              isSelected
                ? isDark
                  ? "bg-primary/18 text-white border-l-2 border-primary"
                  : "bg-primary/12 text-primary border-l-2 border-primary"
                : `${hoverRow} border-l-2 border-transparent`
            }`}
          >
            {selectMode && (
              <input
                type="checkbox"
                checked={checked}
                onChange={() => setSelectedPaths((p) => ({ ...p, [file.path]: !p[file.path] }))}
                className="size-3.5 accent-primary shrink-0 cursor-pointer"
              />
            )}

            {isRenaming ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleRenameFile(file.path);
                }}
                className="flex-1 flex items-center gap-1 min-w-0 py-0.5"
              >
                <input
                  type="text"
                  value={renameTarget}
                  onChange={(e) => setRenameTarget(e.target.value)}
                  className={`flex-1 h-7 px-2 rounded text-xs font-mono focus:outline-none min-w-0 ${inputBg}`}
                  autoFocus
                />
                <button type="submit" className="size-7 rounded bg-primary text-white inline-flex items-center justify-center shrink-0 cursor-pointer">
                  <Check className="size-3.5" />
                </button>
                <button type="button" onClick={() => setRenamingPath("")} className={`size-7 rounded inline-flex items-center justify-center shrink-0 cursor-pointer ${hoverRow}`}>
                  <X className="size-3.5" />
                </button>
              </form>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => openItemInEditor(file)}
                  className="flex-1 flex items-center gap-2 min-w-0 h-full text-left cursor-pointer"
                >
                  <Icon className={`size-3.5 shrink-0 ${color}`} />
                  <span className={`truncate font-mono ${touchFriendly ? "text-[13px]" : "text-[12px]"} ${isSelected ? "font-semibold" : ""}`}>
                    {node.name}
                  </span>
                  {isDirty && <span className="size-1.5 rounded-full bg-amber-400 shrink-0" />}
                </button>

                {touchFriendly ? (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className={`text-[10px] font-mono ${mutedTxt}`}>{formatBytes(file.size)}</span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setMobileActionPath((cur) => (cur === file.path ? "" : file.path));
                      }}
                      className={`size-8 rounded-lg inline-flex items-center justify-center ${mutedTxt} ${hoverRow} cursor-pointer`}
                      aria-label="File actions"
                    >
                      <MoreHorizontal className="size-4" />
                    </button>
                  </div>
                ) : (
                  <div className="hidden group-hover:flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setRenamingPath(file.path);
                        setRenameTarget(file.path);
                      }}
                      className={`size-6 rounded inline-flex items-center justify-center ${mutedTxt} hover:text-primary cursor-pointer`}
                      title="Rename / Move"
                    >
                      <Pencil className="size-3" />
                    </button>
                    {onAttachToChat && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onAttachToChat(file);
                        }}
                        className={`size-6 rounded inline-flex items-center justify-center ${mutedTxt} hover:text-primary cursor-pointer`}
                        title="Reference in chat"
                      >
                        <Paperclip className="size-3" />
                      </button>
                    )}
                    <a
                      href={file.downloadUrl}
                      target="_blank"
                      rel="noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      className={`size-6 rounded inline-flex items-center justify-center ${mutedTxt} hover:text-primary`}
                      title="Download"
                    >
                      <Download className="size-3" />
                    </a>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteFile(file);
                      }}
                      className="size-6 rounded inline-flex items-center justify-center text-rose-400 hover:bg-rose-500/15 cursor-pointer"
                      title="Delete"
                    >
                      <Trash2 className="size-3" />
                    </button>
                  </div>
                )}
              </>
            )}
          </div>

          {actionsOpen && !isRenaming && (
            <div className={`mx-3 mb-2 mt-1 p-1.5 rounded-xl border ${borderCol} ${isDark ? "bg-[#24242a]" : "bg-[#f1f3f5]"} grid grid-cols-4 gap-1.5`}>
              <button
                type="button"
                onClick={() => {
                  setRenamingPath(file.path);
                  setRenameTarget(file.path);
                }}
                className={`h-8 rounded-lg text-[11px] font-medium inline-flex items-center justify-center gap-1 ${hoverRow} cursor-pointer`}
              >
                <Pencil className="size-3" /><span>Rename</span>
              </button>
              {onAttachToChat ? (
                <button
                  type="button"
                  onClick={() => {
                    onAttachToChat(file);
                    setMobileActionPath("");
                    onClose?.();
                  }}
                  className={`h-8 rounded-lg text-[11px] font-medium inline-flex items-center justify-center gap-1 ${hoverRow} cursor-pointer`}
                >
                  <Paperclip className="size-3" /><span>Chat</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => openItemInEditor(file)}
                  className={`h-8 rounded-lg text-[11px] font-medium inline-flex items-center justify-center gap-1 ${hoverRow} cursor-pointer`}
                >
                  <Eye className="size-3" /><span>Open</span>
                </button>
              )}
              <a
                href={file.downloadUrl}
                target="_blank"
                rel="noreferrer"
                className={`h-8 rounded-lg text-[11px] font-medium inline-flex items-center justify-center gap-1 ${hoverRow}`}
              >
                <Download className="size-3" /><span>Save</span>
              </a>
              <button
                type="button"
                onClick={() => handleDeleteFile(file)}
                className="h-8 rounded-lg text-[11px] font-medium text-rose-400 bg-rose-500/10 inline-flex items-center justify-center gap-1 cursor-pointer"
              >
                <Trash2 className="size-3" /><span>Delete</span>
              </button>
            </div>
          )}
        </div>
      );
    });
  };

  const renderExplorerContent = (touchFriendly = false) => (
    <div
      className={`flex-1 flex flex-col min-h-0 relative ${sidebarBg}`}
      onDragOver={(e) => {
        e.preventDefault();
        setDraggingFiles(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDraggingFiles(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDraggingFiles(false);
        if (e.dataTransfer?.files?.length) uploadFilesList(e.dataTransfer.files);
      }}
    >
      {draggingFiles && (
        <div className="pointer-events-none absolute inset-2 z-20 rounded-xl border-2 border-dashed border-primary bg-primary/15 flex items-center justify-center">
          <div className="text-center px-4">
            <Upload className="size-6 text-primary mx-auto mb-1" />
            <p className={`text-xs font-semibold ${strongTxt}`}>Drop files to upload</p>
          </div>
        </div>
      )}

      <div className={`px-3 py-2.5 border-b ${borderCol} space-y-2.5 shrink-0`}>
        <div className="flex items-center justify-between gap-2">
          <span className={`text-[11px] font-bold tracking-wider uppercase ${mutedTxt}`}>
            Explorer ({files.length})
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setCreatingFile((v) => !v)}
              className={`size-7 rounded-md inline-flex items-center justify-center cursor-pointer ${creatingFile ? "bg-primary text-white" : `${mutedTxt} ${hoverRow}`}`}
              title="New File"
            >
              <FilePlus2 className="size-3.5" />
            </button>
            <button
              type="button"
              onClick={() => uploadInputRef.current?.click()}
              disabled={busy}
              className={`size-7 rounded-md inline-flex items-center justify-center cursor-pointer ${mutedTxt} ${hoverRow}`}
              title="Upload Files"
            >
              <Upload className="size-3.5" />
            </button>
            <input
              ref={uploadInputRef}
              type="file"
              multiple
              className="hidden"
              onChange={(e) => {
                uploadFilesList(e.target.files);
                e.target.value = "";
              }}
            />
            <button
              type="button"
              onClick={() => {
                setSelectMode((v) => !v);
                setSelectedPaths({});
              }}
              className={`size-7 rounded-md inline-flex items-center justify-center cursor-pointer ${selectMode ? "bg-primary/20 text-primary" : `${mutedTxt} ${hoverRow}`}`}
              title="Multi-select"
            >
              <CheckSquare className="size-3.5" />
            </button>
            {files.length > 0 && (
              <a
                href={`/api/dashboard/chat/workspace/archive?sessionId=${encodeURIComponent(sessionId || "default")}${selectedPathList.length ? `&paths=${encodeURIComponent(selectedPathList.join(","))}` : ""}`}
                target="_blank"
                rel="noreferrer"
                className={`size-7 rounded-md inline-flex items-center justify-center ${mutedTxt} ${hoverRow}`}
                title={selectedPathList.length ? `Download ${selectedPathList.length} selected as ZIP` : "Download workspace ZIP"}
              >
                <Archive className="size-3.5" />
              </a>
            )}
            <button
              type="button"
              onClick={onRefreshFiles}
              disabled={loadingFiles || busy}
              className={`size-7 rounded-md inline-flex items-center justify-center cursor-pointer ${mutedTxt} ${hoverRow}`}
              title="Refresh Explorer"
            >
              <RefreshCw className={`size-3.5 ${loadingFiles ? "animate-spin" : ""}`} />
            </button>
          </div>
        </div>

        <div className="relative">
          <Search className={`size-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none ${mutedTxt}`} />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter files..."
            className={`w-full h-8 pl-8 pr-3 rounded-lg text-xs focus:outline-none focus:border-primary/60 ${inputBg}`}
          />
        </div>

        <div className="flex items-center gap-1 overflow-x-auto custom-scrollbar">
          {["all", "code", "docs", "media"].map((ft) => (
            <button
              key={ft}
              type="button"
              onClick={() => setFileTypeFilter(ft)}
              className={`px-2.5 py-1 rounded-md text-[11px] font-medium capitalize cursor-pointer shrink-0 ${
                fileTypeFilter === ft ? "bg-primary text-white" : `${mutedTxt} ${hoverRow}`
              }`}
            >
              {ft}
            </button>
          ))}
        </div>

        {selectMode && selectedPathList.length > 0 && (
          <div className="flex items-center justify-between gap-2 pt-1">
            <span className="text-[11px] font-mono text-primary">{selectedPathList.length} selected</span>
            <button
              type="button"
              onClick={handleBulkDelete}
              disabled={busy}
              className="inline-flex items-center gap-1 px-2.5 h-7 rounded-md bg-rose-500/15 text-rose-400 text-[11px] font-semibold cursor-pointer"
            >
              <Trash2 className="size-3" /><span>Delete</span>
            </button>
          </div>
        )}

        {creatingFile && (
          <form onSubmit={handleCreateFile} className={`p-2.5 rounded-xl border ${borderCol} ${isDark ? "bg-[#141418]" : "bg-white"} space-y-2`}>
            <input
              type="text"
              value={newPath}
              onChange={(e) => setNewPath(e.target.value)}
              placeholder="src/index.js or notes.md"
              className={`w-full h-8 px-2.5 rounded-lg text-xs font-mono focus:outline-none ${inputBg}`}
              autoFocus
              required
            />
            <textarea
              value={newContent}
              onChange={(e) => setNewContent(e.target.value)}
              placeholder="Initial content (optional)..."
              rows={3}
              className={`w-full p-2 rounded-lg text-xs font-mono resize-none focus:outline-none ${inputBg}`}
            />
            <div className="flex items-center justify-end gap-1.5">
              <button type="button" onClick={() => setCreatingFile(false)} className={`h-7 px-2.5 rounded-md text-xs ${mutedTxt} ${hoverRow} cursor-pointer`}>
                Cancel
              </button>
              <button type="submit" disabled={busy || !newPath.trim()} className="h-7 px-3 rounded-md bg-primary text-white text-xs font-semibold cursor-pointer disabled:opacity-50">
                Create
              </button>
            </div>
          </form>
        )}

        {error && <p className="text-[11px] text-rose-400 bg-rose-500/10 border border-rose-500/20 rounded-lg px-2.5 py-1.5">{error}</p>}
      </div>

      <div className="flex-1 overflow-y-auto py-1.5 custom-scrollbar">
        {fileTree.length === 0 ? (
          <div className="px-4 py-10 text-center space-y-2">
            <FolderOpen className={`size-8 mx-auto opacity-35 ${mutedTxt}`} />
            <p className={`text-xs font-semibold ${strongTxt}`}>No files in workspace</p>
            <p className={`text-[11px] leading-relaxed ${mutedTxt}`}>
              Create a file, drag &amp; drop uploads, or ask the AI to build code.
            </p>
          </div>
        ) : (
          renderTreeNodes(fileTree, 0, touchFriendly)
        )}
      </div>
    </div>
  );

  const renderPreviewSurface = () => {
    if (!activeItem) return null;
    if (isVideo && mediaSrc) {
      return (
        <div className="h-full overflow-auto p-4 flex flex-col items-center justify-center gap-3">
          <video src={mediaSrc} controls playsInline className="max-h-full max-w-full rounded-xl bg-black shadow-lg" />
          {activeItem.caption && <p className={`text-xs ${mutedTxt}`}>{activeItem.caption}</p>}
        </div>
      );
    }
    if (isAudio && mediaSrc) {
      return (
        <div className="h-full p-6 flex flex-col items-center justify-center gap-4">
          <div className="size-16 rounded-2xl bg-primary/15 text-primary flex items-center justify-center">
            <Music className="size-8" />
          </div>
          <p className={`text-sm font-semibold ${strongTxt}`}>{activeItem.name}</p>
          <audio src={mediaSrc} controls className="w-full max-w-md" />
        </div>
      );
    }
    if (isImage && mediaSrc) {
      return (
        <div className="h-full overflow-auto p-4 flex flex-col items-center justify-center gap-3">
          <img src={mediaSrc} alt={activeItem.name} className="max-h-full max-w-full rounded-xl object-contain shadow-lg" />
          {activeItem.caption && <p className={`text-xs ${mutedTxt}`}>{activeItem.caption}</p>}
        </div>
      );
    }
    if (isPdf && mediaSrc) {
      return <iframe key={previewNonce} src={mediaSrc} title={activeItem.name} className="w-full h-full border-0 bg-white" />;
    }
    if (isHtml) {
      return (
        <div className="h-full flex flex-col bg-white">
          <div className={`h-8 px-3 border-b ${borderCol} ${chromeBg} flex items-center justify-between gap-2 shrink-0`}>
            <span className={`text-[11px] font-mono truncate ${mutedTxt}`}>Live Preview · {activeItem.name}</span>
            <div className="flex items-center gap-1.5">
              <button type="button" onClick={() => setPreviewNonce((n) => n + 1)} className={`size-6 rounded inline-flex items-center justify-center ${mutedTxt} ${hoverRow} cursor-pointer`} title="Reload Preview">
                <RotateCw className="size-3" />
              </button>
              {activeItem.url && (
                <a href={activeItem.url} target="_blank" rel="noreferrer" className={`size-6 rounded inline-flex items-center justify-center ${mutedTxt} ${hoverRow}`} title="Open in new tab">
                  <ExternalLink className="size-3" />
                </a>
              )}
            </div>
          </div>
          <iframe
            key={previewNonce}
            title={activeItem.title || activeItem.name}
            sandbox="allow-scripts allow-forms allow-modals"
            srcDoc={activeText || ""}
            src={!activeText && activeItem.url ? activeItem.url : undefined}
            className="flex-1 w-full border-0 bg-white"
          />
        </div>
      );
    }
    if (isSvg) {
      return (
        <div className="h-full overflow-auto p-6 flex items-center justify-center bg-white dark:bg-[#141418]">
          {activeText ? (
            <iframe
              key={previewNonce}
              title={activeItem.name}
              sandbox="allow-scripts"
              srcDoc={`<!doctype html><html><body style="margin:0;display:flex;align-items:center;justify-content:center;min-height:100vh;background:transparent">${activeText}</body></html>`}
              className="w-full h-full border-0"
            />
          ) : mediaSrc ? (
            <img src={mediaSrc} alt={activeItem.name} className="max-h-full max-w-full object-contain" />
          ) : null}
        </div>
      );
    }
    if (isMermaid) {
      return (
        <iframe
          key={previewNonce}
          title={activeItem.name}
          sandbox="allow-scripts"
          srcDoc={`<!doctype html><html><head><script src="https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.min.js"></script><style>body{margin:0;padding:24px;display:flex;justify-content:center;align-items:center;min-height:100vh;background:#ffffff;font-family:system-ui,sans-serif}</style></head><body><div class="mermaid">${String(activeText || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")}</div><script>mermaid.initialize({startOnLoad:true,theme:'default',securityLevel:'strict'});</script></body></html>`}
          className="w-full h-full border-0 bg-white"
        />
      );
    }
    if (isMarkdown) {
      return (
        <div className="h-full overflow-y-auto p-5 sm:p-6 custom-scrollbar">
          <MarkdownContent content={activeText || ""} />
        </div>
      );
    }
    if (isCsv && csvRows.length > 0) {
      return (
        <div className="h-full overflow-auto p-4 custom-scrollbar">
          <div className={`rounded-xl border ${borderCol} overflow-x-auto`}>
            <table className="w-full text-left text-xs border-collapse">
              <thead className={`${chromeBg} border-b ${borderCol}`}>
                <tr>
                  {csvRows[0].map((col, idx) => (
                    <th key={idx} className={`px-3 py-2 font-semibold whitespace-nowrap ${strongTxt}`}>{col}</th>
                  ))}
                </tr>
              </thead>
              <tbody className={`divide-y ${borderCol}`}>
                {csvRows.slice(1).map((row, rIdx) => (
                  <tr key={rIdx} className={hoverRow}>
                    {row.map((val, cIdx) => (
                      <td key={cIdx} className="px-3 py-2 whitespace-nowrap">{val}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      );
    }
    return (
      <div className="h-full flex items-center justify-center p-6 text-xs opacity-60">
        No live preview for this file type. Switch to Code view.
      </div>
    );
  };

  const renderEditorMain = (mobileMode = false) => {
    if (!activeItem) {
      return (
        <div className="flex-1 flex flex-col items-center justify-center p-6 sm:p-10 text-center overflow-y-auto custom-scrollbar">
          <div className="max-w-sm w-full space-y-5">
            <div className="space-y-2">
              <div className="size-12 rounded-2xl bg-primary/14 text-primary flex items-center justify-center mx-auto">
                <Code2 className="size-6" />
              </div>
              <h3 className={`text-sm font-semibold ${strongTxt}`}>Workspace Editor</h3>
              <p className={`text-xs leading-relaxed ${mutedTxt}`}>
                Select any file from the Explorer to inspect, edit with syntax highlighting, or live preview.
              </p>
            </div>
            <div className="flex items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setCreatingFile(true);
                  if (mobileMode) setMobileSection("files");
                  else setExplorerOpen(true);
                }}
                className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl bg-primary text-white text-xs font-semibold cursor-pointer"
              >
                <FilePlus2 className="size-3.5" /><span>New File</span>
              </button>
              <button
                type="button"
                onClick={() => uploadInputRef.current?.click()}
                className={`inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl border ${borderCol} text-xs font-semibold ${strongTxt} ${hoverRow} cursor-pointer`}
              >
                <Upload className="size-3.5" /><span>Upload</span>
              </button>
            </div>
            {files.length > 0 && (
              <div className="pt-2 space-y-1.5 text-left">
                <p className={`text-[10.5px] font-bold uppercase tracking-wider ${mutedTxt}`}>Recent Workspace Files</p>
                {files.slice(0, 6).map((f) => {
                  const { Icon, color } = getFileVisual(f);
                  return (
                    <button
                      key={f.path}
                      type="button"
                      onClick={() => openItemInEditor(f)}
                      className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl border ${borderCol} ${hoverRow} text-left cursor-pointer`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <Icon className={`size-3.5 shrink-0 ${color}`} />
                        <span className={`text-xs font-mono truncate ${strongTxt}`}>{f.path}</span>
                      </span>
                      <span className={`text-[10px] font-mono shrink-0 ${mutedTxt}`}>{formatBytes(f.size)}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      );
    }

    const breadcrumbParts = String(activeItem.path || activeItem.title || activeItem.name || "").split("/").filter(Boolean);

    return (
      <div className="flex-1 flex flex-col min-h-0 min-w-0">
        {openTabs.length > 0 && (
          <div className={`flex items-center justify-between border-b ${borderCol} ${tabBarBg} shrink-0 min-w-0`}>
            <div className="flex items-center overflow-x-auto custom-scrollbar min-w-0 flex-1">
              {openTabs.map((tab) => {
                const key = getArtifactKey(tab);
                const isCur = key === activeItemKey;
                const { Icon, color } = getFileVisual(tab);
                const dirty = Boolean(draftContents[key] !== undefined && fileContents[key] !== undefined && draftContents[key] !== fileContents[key]);
                return (
                  <div
                    key={key}
                    onClick={() => openItemInEditor(tab)}
                    className={`group flex items-center gap-1.5 ${mobileMode ? "h-9 px-3" : "h-9.5 px-3"} border-r ${borderCol} text-xs font-mono whitespace-nowrap cursor-pointer shrink-0 select-none ${
                      isCur
                        ? `${ideBg} ${strongTxt} border-t-2 border-t-primary`
                        : `${mutedTxt} ${hoverRow} border-t-2 border-t-transparent`
                    }`}
                  >
                    <Icon className={`size-3.5 shrink-0 ${color}`} />
                    <span className="max-w-[130px] truncate">{tab.name || tab.title}</span>
                    {dirty && <span className="size-1.5 rounded-full bg-amber-400 shrink-0" />}
                    <button
                      type="button"
                      onClick={(e) => handleCloseTab(key, e)}
                      className={`size-4 rounded inline-flex items-center justify-center opacity-70 hover:opacity-100 ${hoverRow} cursor-pointer ml-0.5`}
                      aria-label="Close tab"
                    >
                      <X className="size-3" />
                    </button>
                  </div>
                );
              })}
            </div>

            {!mobileMode && (
              <div className="flex items-center gap-1.5 px-2.5 shrink-0">
                {canPreviewActive && !isBinaryMedia && (
                  <div className={`inline-flex items-center rounded-lg border ${borderCol} p-0.5 ${chromeBg}`}>
                    <button
                      type="button"
                      onClick={() => setEditorMode("code")}
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium cursor-pointer ${editorMode === "code" ? "bg-primary text-white" : mutedTxt}`}
                      title="Code View"
                    >
                      <Code2 className="size-3" /><span>Code</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditorMode("split")}
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium cursor-pointer ${editorMode === "split" ? "bg-primary text-white" : mutedTxt}`}
                      title="Split Code + Live Preview"
                    >
                      <Columns2 className="size-3" /><span>Split</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditorMode("preview")}
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium cursor-pointer ${editorMode === "preview" ? "bg-primary text-white" : mutedTxt}`}
                      title="Live Preview"
                    >
                      <Eye className="size-3" /><span>Preview</span>
                    </button>
                  </div>
                )}

                {canEditActive && (
                  <button
                    type="button"
                    onClick={handleSaveActiveFile}
                    disabled={!activeIsDirty || savingKey === activeItemKey}
                    className={`inline-flex items-center gap-1 h-7 px-2.5 rounded-lg text-[11px] font-semibold transition-all ${
                      activeIsDirty
                        ? "bg-primary text-white cursor-pointer"
                        : savedBadgeKey === activeItemKey
                        ? "bg-emerald-500/15 text-emerald-400"
                        : `${mutedTxt} opacity-50 cursor-default`
                    }`}
                    title="Save File (Ctrl+S)"
                  >
                    {savingKey === activeItemKey ? (
                      <Loader2 className="size-3 animate-spin" />
                    ) : savedBadgeKey === activeItemKey ? (
                      <Check className="size-3" />
                    ) : (
                      <Save className="size-3" />
                    )}
                    <span>{savedBadgeKey === activeItemKey ? "Saved" : "Save"}</span>
                  </button>
                )}

                {!isBinaryMedia && (
                  <>
                    <button
                      type="button"
                      onClick={() => setWordWrap((v) => !v)}
                      className={`size-7 rounded-md inline-flex items-center justify-center cursor-pointer ${wordWrap ? "text-primary bg-primary/12" : `${mutedTxt} ${hoverRow}`}`}
                      title="Toggle Word Wrap"
                    >
                      <WrapText className="size-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={handleCopyActive}
                      className={`size-7 rounded-md inline-flex items-center justify-center cursor-pointer ${mutedTxt} ${hoverRow}`}
                      title="Copy file content"
                    >
                      {copiedKey === activeItemKey ? <Check className="size-3.5 text-emerald-400" /> : <Copy className="size-3.5" />}
                    </button>
                  </>
                )}

                {activeItem.path && onAttachToChat && (
                  <button
                    type="button"
                    onClick={() => onAttachToChat(activeItem)}
                    className={`size-7 rounded-md inline-flex items-center justify-center cursor-pointer ${mutedTxt} ${hoverRow}`}
                    title="Reference in chat"
                  >
                    <Paperclip className="size-3.5" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleDownloadActive}
                  className={`size-7 rounded-md inline-flex items-center justify-center cursor-pointer ${mutedTxt} ${hoverRow}`}
                  title="Download"
                >
                  <Download className="size-3.5" />
                </button>
              </div>
            )}
          </div>
        )}

        <div className={`h-7.5 px-3 border-b ${borderCol} flex items-center justify-between gap-2 shrink-0 text-[11px] font-mono ${mutedTxt}`}>
          <div className="flex items-center gap-1 min-w-0 truncate">
            <span className="opacity-70">workspace</span>
            {breadcrumbParts.map((part, idx) => (
              <span key={idx} className="inline-flex items-center gap-1 min-w-0">
                <ChevronRight className="size-3 opacity-50 shrink-0" />
                <span className={idx === breadcrumbParts.length - 1 ? `${strongTxt} font-semibold truncate` : "truncate"}>{part}</span>
              </span>
            ))}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {activeIsDirty && <span className="text-amber-400 font-semibold">Modified</span>}
            {activeItem.size ? <span>{formatBytes(activeItem.size)}</span> : null}
          </div>
        </div>

        <div className="flex-1 flex min-h-0 min-w-0 overflow-hidden relative">
          {resizing && <div className="absolute inset-0 z-30" />}
          {activeLoading ? (
            <div className="flex-1 flex items-center justify-center gap-2 text-xs font-mono opacity-75">
              <Loader2 className="size-4 animate-spin text-primary" /><span>Loading file...</span>
            </div>
          ) : isBinaryMedia || editorMode === "preview" ? (
            <div className="flex-1 min-w-0 min-h-0">{renderPreviewSurface()}</div>
          ) : editorMode === "split" && !mobileMode && canPreviewActive ? (
            <div className="flex-1 grid grid-cols-2 min-w-0 min-h-0 divide-x divide-[#2c2c32]">
              <div className="min-w-0 min-h-0 flex flex-col">
                <CodeEditorSurface
                  value={activeText}
                  ext={activeExt}
                  path={activeItem.path || activeItem.name}
                  isDark={isDark}
                  readOnly={!canEditActive}
                  wordWrap={wordWrap}
                  isMobile={false}
                  onChange={(next) => setDraftContents((prev) => ({ ...prev, [activeItemKey]: next }))}
                  onSave={handleSaveActiveFile}
                  onCursorChange={setCursorPos}
                />
              </div>
              <div className="min-w-0 min-h-0 flex flex-col">{renderPreviewSurface()}</div>
            </div>
          ) : (
            <CodeEditorSurface
              value={activeText}
              ext={activeExt}
              path={activeItem.path || activeItem.name}
              isDark={isDark}
              readOnly={!canEditActive}
              wordWrap={wordWrap}
              isMobile={mobileMode}
              onChange={(next) => setDraftContents((prev) => ({ ...prev, [activeItemKey]: next }))}
              onSave={handleSaveActiveFile}
              onCursorChange={setCursorPos}
            />
          )}
        </div>

        {mobileMode && !isBinaryMedia && (
          <div className={`h-10 px-3 border-t ${borderCol} ${chromeBg} flex items-center justify-between gap-2 shrink-0`}>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setWordWrap((v) => !v)}
                className={`h-7.5 px-2.5 rounded-lg text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer ${wordWrap ? "bg-primary/15 text-primary" : mutedTxt}`}
              >
                <WrapText className="size-3.5" /><span>Wrap</span>
              </button>
              <button
                type="button"
                onClick={handleCopyActive}
                className={`h-7.5 px-2.5 rounded-lg text-[11px] font-medium inline-flex items-center gap-1 ${mutedTxt} cursor-pointer`}
              >
                {copiedKey === activeItemKey ? <Check className="size-3.5 text-emerald-400" /> : <Copy className="size-3.5" />}
                <span>Copy</span>
              </button>
              {activeItem.path && onAttachToChat && (
                <button
                  type="button"
                  onClick={() => {
                    onAttachToChat(activeItem);
                    onClose?.();
                  }}
                  className={`h-7.5 px-2.5 rounded-lg text-[11px] font-medium inline-flex items-center gap-1 ${mutedTxt} cursor-pointer`}
                >
                  <Paperclip className="size-3.5" /><span>Chat</span>
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={handleDownloadActive}
              className={`h-7.5 px-2.5 rounded-lg text-[11px] font-medium inline-flex items-center gap-1 ${mutedTxt} cursor-pointer`}
            >
              <Download className="size-3.5" /><span>Download</span>
            </button>
          </div>
        )}
      </div>
    );
  };

  const renderTerminalBody = (fullHeight = false) => (
    <div className={`flex flex-col min-h-0 ${fullHeight ? "flex-1" : ""} bg-[#121318] text-zinc-200`} style={fullHeight ? undefined : { height: `${terminalHeight}px` }}>
      <div className={`h-9 px-3 border-b border-white/10 bg-[#181920] flex items-center justify-between gap-2 shrink-0`}>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setTerminalTab("shell")}
            className={`px-2.5 h-7 rounded-md text-[11px] font-semibold cursor-pointer ${terminalTab === "shell" ? "bg-primary/20 text-primary" : "text-zinc-400 hover:text-zinc-200"}`}
          >
            Terminal
          </button>
          <button
            type="button"
            onClick={() => {
              setTerminalTab("jobs");
              fetchBgProcesses();
            }}
            className={`inline-flex items-center gap-1.5 px-2.5 h-7 rounded-md text-[11px] font-semibold cursor-pointer ${terminalTab === "jobs" ? "bg-primary/20 text-primary" : "text-zinc-400 hover:text-zinc-200"}`}
          >
            <span>Jobs</span>
            {bgProcesses.length > 0 && (
              <span className={`px-1.5 rounded text-[10px] font-mono ${runningBgCount > 0 ? "bg-emerald-500/20 text-emerald-400" : "bg-white/10 text-zinc-400"}`}>
                {runningBgCount || bgProcesses.length}
              </span>
            )}
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          {terminalTab === "shell" && termLogs.length > 0 && (
            <button type="button" onClick={() => setTermLogs([])} className="text-[11px] text-zinc-400 hover:text-rose-400 px-1.5 cursor-pointer">
              Clear
            </button>
          )}
          {!fullHeight && (
            <>
              <button
                type="button"
                onClick={() => setTerminalHeight((h) => (h > 300 ? 220 : 380))}
                className="size-6 rounded text-zinc-400 hover:text-white inline-flex items-center justify-center cursor-pointer"
                title="Toggle Terminal Height"
              >
                {terminalHeight > 300 ? <Minimize2 className="size-3.5" /> : <Maximize2 className="size-3.5" />}
              </button>
              <button
                type="button"
                onClick={() => setTerminalOpen(false)}
                className="size-6 rounded text-zinc-400 hover:text-white inline-flex items-center justify-center cursor-pointer"
                title="Hide Terminal"
              >
                <X className="size-3.5" />
              </button>
            </>
          )}
        </div>
      </div>

      {terminalTab === "jobs" ? (
        <div className="flex-1 overflow-y-auto p-3 space-y-2 custom-scrollbar">
          <div className="flex items-center justify-between text-[11px] text-zinc-400">
            <span className="inline-flex items-center gap-1.5">
              <ActivitySquare className="size-3.5 text-primary" />
              Background processes ({runningBgCount} running)
            </span>
            <button type="button" onClick={fetchBgProcesses} className="text-primary hover:underline cursor-pointer">
              Refresh
            </button>
          </div>
          {bgProcesses.length === 0 ? (
            <div className="py-10 text-center text-xs text-zinc-500">No background processes in this session.</div>
          ) : (
            bgProcesses.map((proc) => (
              <div key={proc.processId} className="rounded-xl border border-white/10 bg-white/[0.03] p-2.5 space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => setOpenProcLogId((cur) => (cur === proc.processId ? "" : proc.processId))}
                    className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
                  >
                    {proc.status === "running" ? (
                      <Loader2 className="size-3.5 text-emerald-400 animate-spin shrink-0" />
                    ) : proc.exitCode === 0 ? (
                      <CheckCircle2 className="size-3.5 text-emerald-400 shrink-0" />
                    ) : (
                      <XCircle className="size-3.5 text-rose-400 shrink-0" />
                    )}
                    <span className="font-mono text-zinc-100 truncate">{proc.command}</span>
                  </button>
                  <div className="flex items-center gap-2 shrink-0 font-mono text-[10.5px] text-zinc-400">
                    <span>{proc.elapsedSec}s</span>
                    {proc.status === "running" && (
                      <button
                        type="button"
                        onClick={() => handleStopBgProcess(proc.processId)}
                        className="px-2 py-0.5 rounded bg-rose-500/20 text-rose-400 hover:bg-rose-500/30 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <OctagonX className="size-3" /><span>Stop</span>
                      </button>
                    )}
                  </div>
                </div>
                {openProcLogId === proc.processId && proc.outputTail && (
                  <pre className="p-2.5 rounded-lg bg-black/50 text-zinc-200 font-mono text-[11px] whitespace-pre-wrap break-words max-h-40 overflow-y-auto custom-scrollbar">
                    {proc.outputTail}
                  </pre>
                )}
              </div>
            ))
          )}
        </div>
      ) : (
        <>
          <div className="px-3 py-2 border-b border-white/10 flex flex-wrap items-center gap-1.5 shrink-0 bg-[#15161c]">
            <Server className="size-3.5 text-primary shrink-0" />
            <input
              type="text"
              value={termCwd}
              onChange={(e) => setTermCwd(e.target.value)}
              placeholder="workspace or /root/router"
              className="flex-1 min-w-[120px] h-7 px-2.5 rounded-md bg-black/40 border border-white/10 text-[11px] font-mono text-zinc-100 focus:outline-none focus:border-primary/60"
            />
            {["workspace", "/root", "/root/router"].map((opt) => (
              <button
                key={opt}
                type="button"
                onClick={() => setTermCwd(opt)}
                className={`px-2 h-7 rounded-md text-[10.5px] font-mono cursor-pointer ${termCwd === opt ? "bg-primary text-white font-semibold" : "bg-white/[0.06] text-zinc-400 hover:text-zinc-200"}`}
              >
                {opt === "workspace" ? "WS" : opt}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-2.5 font-mono text-xs custom-scrollbar">
            {termLogs.length === 0 ? (
              <div className="py-6 text-center text-zinc-500 space-y-2">
                <p>Shell ready in <span className="text-zinc-300">{termCwd}</span></p>
                <div className="flex flex-wrap items-center justify-center gap-1.5">
                  {(termCwd === "workspace" ? ["ls -la", "node -v", "python3 --version"] : ["pm2 list", "df -h /", "free -m"]).map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => runTerminalCommand(preset)}
                      className="px-2.5 py-1 rounded-md bg-white/[0.06] hover:bg-white/[0.12] text-[11px] text-zinc-300 cursor-pointer"
                    >
                      $ {preset}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              termLogs.map((entry) => (
                <div key={entry.id} className="space-y-1 border-b border-white/10 pb-2.5 last:border-b-0">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="text-emerald-400 select-none">$</span>
                      <span className="text-zinc-100 break-all">{entry.command}</span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {entry.running ? (
                        <Loader2 className="size-3.5 animate-spin text-amber-400" />
                      ) : entry.exitCode === 0 ? (
                        <CheckCircle2 className="size-3.5 text-emerald-400" />
                      ) : (
                        <XCircle className="size-3.5 text-rose-400" />
                      )}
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

          <form
            onSubmit={(e) => {
              e.preventDefault();
              runTerminalCommand(termCmd);
            }}
            className="px-3 py-2.5 border-t border-white/10 bg-[#181920] flex items-center gap-2 shrink-0"
          >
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
              placeholder="Run shell command..."
              className="flex-1 h-8.5 px-3 rounded-lg bg-black/45 border border-white/10 text-xs font-mono text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-primary/60"
              disabled={termRunning}
            />
            <button
              type="submit"
              disabled={termRunning || !termCmd.trim()}
              className="size-8.5 rounded-lg bg-primary text-white inline-flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-45"
            >
              {termRunning ? <Loader2 className="size-4 animate-spin" /> : <Play className="size-3.5" />}
            </button>
          </form>
        </>
      )}
    </div>
  );

  const renderTasksView = () => (
    <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 custom-scrollbar">
      {plan.length === 0 ? (
        <div className={`py-16 px-4 text-center rounded-2xl border border-dashed ${borderCol}`}>
          <ListChecks className={`size-8 mx-auto mb-2 opacity-40 ${mutedTxt}`} />
          <p className={`text-xs font-semibold ${strongTxt}`}>No active task plan</p>
          <p className={`text-[11px] mt-1 ${mutedTxt}`}>Live execution steps appear here when the agent plans multi-step work.</p>
        </div>
      ) : (
        <>
          <div className={`rounded-2xl border ${borderCol} ${chromeBg} p-4 space-y-3`}>
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className={`text-xs font-semibold ${strongTxt}`}>Execution Progress</p>
                <p className={`text-[11px] mt-0.5 ${mutedTxt}`}>{doneTaskCount} of {plan.length} steps completed</p>
              </div>
              {!isRunning && onClearPlan && (
                <button type="button" onClick={onClearPlan} className={`h-7.5 px-3 rounded-lg border ${borderCol} text-[11px] ${mutedTxt} hover:text-rose-400 cursor-pointer`}>
                  Clear
                </button>
              )}
            </div>
            <div className="w-full h-2 rounded-full bg-black/15 dark:bg-white/10 overflow-hidden">
              <div className="h-full rounded-full bg-primary transition-all duration-300" style={{ width: `${Math.round((doneTaskCount / plan.length) * 100)}%` }} />
            </div>
          </div>

          <div className="space-y-2.5">
            {plan.map((step, idx) => (
              <div key={step.id || idx} className={`rounded-2xl border ${borderCol} ${chromeBg} p-3.5 flex items-start gap-3`}>
                {step.status === "done" ? (
                  <CheckCircle2 className="size-4 text-emerald-500 shrink-0 mt-0.5" />
                ) : step.status === "in_progress" ? (
                  <Loader2 className="size-4 text-primary animate-spin shrink-0 mt-0.5" />
                ) : step.status === "failed" ? (
                  <XCircle className="size-4 text-rose-500 shrink-0 mt-0.5" />
                ) : step.status === "skipped" ? (
                  <CircleDashed className={`size-4 shrink-0 mt-0.5 ${mutedTxt}`} />
                ) : (
                  <span className={`size-4 rounded-full border ${borderCol} shrink-0 mt-0.5`} />
                )}
                <div className="min-w-0 flex-1">
                  <p className={`text-xs font-medium leading-snug ${step.status === "done" || step.status === "skipped" ? `${mutedTxt} line-through` : strongTxt}`}>
                    {step.title}
                  </p>
                  {step.note && <p className={`text-[11px] mt-1 leading-relaxed ${mutedTxt}`}>{step.note}</p>}
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );

  const renderSkillsView = () => (
    <div className="flex-1 flex flex-col min-h-0">
      <div className={`p-4 border-b ${borderCol} space-y-3 shrink-0`}>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1 overflow-x-auto custom-scrollbar">
            {["all", "chat", "agent", "custom"].map((sf) => (
              <button
                key={sf}
                type="button"
                onClick={() => setSkillFilter(sf)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold capitalize cursor-pointer shrink-0 ${skillFilter === sf ? "bg-primary text-white" : `${mutedTxt} ${hoverRow}`}`}
              >
                {sf}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => {
              setSkillSlug("");
              setSkillName("");
              setSkillDesc("");
              setSkillUrl("");
              setSkillBody("");
              setEditingSkill((v) => !v);
            }}
            className="inline-flex items-center gap-1 h-8 px-3 rounded-lg bg-primary text-white text-xs font-semibold shrink-0 cursor-pointer"
          >
            <Plus className="size-3.5" /><span>Install</span>
          </button>
        </div>

        {editingSkill && (
          <form onSubmit={handleInstallOrUpdateSkill} className={`rounded-2xl border ${borderCol} ${chromeBg} p-3.5 space-y-2.5`}>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input type="text" value={skillSlug} onChange={(e) => setSkillSlug(e.target.value)} placeholder="slug (e.g. sql-pro)" className={`h-8.5 px-2.5 rounded-lg text-xs font-mono focus:outline-none ${inputBg}`} />
              <input type="text" value={skillName} onChange={(e) => setSkillName(e.target.value)} placeholder="Display Name" className={`h-8.5 px-2.5 rounded-lg text-xs focus:outline-none ${inputBg}`} />
            </div>
            <input type="url" value={skillUrl} onChange={(e) => setSkillUrl(e.target.value)} placeholder="Or raw SKILL.md URL (optional)" className={`w-full h-8.5 px-2.5 rounded-lg text-xs font-mono focus:outline-none ${inputBg}`} />
            <input type="text" value={skillDesc} onChange={(e) => setSkillDesc(e.target.value)} placeholder="Short description" className={`w-full h-8.5 px-2.5 rounded-lg text-xs focus:outline-none ${inputBg}`} />
            <textarea value={skillBody} onChange={(e) => setSkillBody(e.target.value)} placeholder="SKILL.md instructions..." rows={4} className={`w-full p-2.5 rounded-lg text-xs font-mono resize-none focus:outline-none ${inputBg}`} />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEditingSkill(false)} className={`h-8 px-3 rounded-lg text-xs ${mutedTxt} ${hoverRow} cursor-pointer`}>Cancel</button>
              <button type="submit" disabled={busy || (!skillUrl.trim() && !skillBody.trim())} className="h-8 px-3.5 rounded-lg bg-primary text-white text-xs font-semibold cursor-pointer disabled:opacity-50">Save Skill</button>
            </div>
          </form>
        )}

        <div className="relative">
          <Search className={`size-3.5 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none ${mutedTxt}`} />
          <input type="text" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search skills..." className={`w-full h-9 pl-9 pr-3 rounded-lg text-xs focus:outline-none ${inputBg}`} />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-2.5 custom-scrollbar">
        {filteredSkills.map((skill) => {
          const chatReady = !Array.isArray(skill.modes) || skill.modes.includes("chat");
          return (
            <div key={skill.slug} className={`rounded-2xl border ${borderCol} ${chromeBg} p-3.5 space-y-2.5`}>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <code className="text-xs font-mono font-bold text-primary">/{skill.slug}</code>
                  <span className={`text-xs font-semibold ${strongTxt}`}>{skill.name}</span>
                  <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${chatReady ? "bg-sky-500/15 text-sky-400" : "bg-amber-500/15 text-amber-400"}`}>
                    {chatReady ? "Chat + Agent" : "Agent"}
                  </span>
                </div>
                <p className={`text-[11.5px] mt-1 leading-relaxed ${mutedTxt}`}>{skill.description}</p>
              </div>
              <div className="flex items-center justify-end gap-2">
                <button type="button" onClick={() => handlePreviewSkill(skill)} className={`inline-flex items-center gap-1 h-7.5 px-2.5 rounded-lg border ${borderCol} text-[11px] ${mutedTxt} ${hoverRow} cursor-pointer`}>
                  <Eye className="size-3" /><span>Read</span>
                </button>
                {!skill.builtin && (
                  <button type="button" onClick={() => handleStartEditSkill(skill)} className={`inline-flex items-center gap-1 h-7.5 px-2.5 rounded-lg border ${borderCol} text-[11px] ${mutedTxt} ${hoverRow} cursor-pointer`}>
                    <Pencil className="size-3" /><span>Edit</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    onInvokeSkill?.(skill);
                    if (isMobile) onClose?.();
                  }}
                  className="inline-flex items-center gap-1 h-7.5 px-3 rounded-lg bg-primary/15 text-primary hover:bg-primary/25 text-[11px] font-semibold cursor-pointer"
                >
                  <span>Use /{skill.slug}</span>
                </button>
                {!skill.builtin && (
                  <button type="button" onClick={() => handleDeleteSkill(skill.slug)} disabled={busy} className="size-7.5 rounded-lg bg-rose-500/10 text-rose-400 hover:bg-rose-500/20 inline-flex items-center justify-center cursor-pointer">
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

  const renderMemoryView = () => (
    <div className="flex-1 flex flex-col min-h-0">
      <div className={`p-4 border-b ${borderCol} space-y-3 shrink-0`}>
        <div className="flex items-center justify-between gap-2">
          <p className={`text-xs ${mutedTxt}`}>Auto-injected ({Math.min(12, memories.length)}/{memories.length} active)</p>
          <button
            type="button"
            onClick={() => {
              setMemKey("");
              setMemContent("");
              setMemTags("");
              setEditingMem((v) => !v);
            }}
            className="inline-flex items-center gap-1 h-8 px-3 rounded-lg bg-primary text-white text-xs font-semibold cursor-pointer"
          >
            <Plus className="size-3.5" /><span>Add Memory</span>
          </button>
        </div>

        {editingMem && (
          <form onSubmit={handleSaveMemory} className={`rounded-2xl border ${borderCol} ${chromeBg} p-3.5 space-y-2.5`}>
            <input type="text" value={memKey} onChange={(e) => setMemKey(e.target.value)} placeholder="Key (e.g. coding_style)" className={`w-full h-8.5 px-2.5 rounded-lg text-xs font-mono focus:outline-none ${inputBg}`} />
            <textarea value={memContent} onChange={(e) => setMemContent(e.target.value)} placeholder="Fact or preference to remember..." rows={3} className={`w-full p-2.5 rounded-lg text-xs resize-none focus:outline-none ${inputBg}`} required />
            <input type="text" value={memTags} onChange={(e) => setMemTags(e.target.value)} placeholder="Tags comma-separated (optional)" className={`w-full h-8.5 px-2.5 rounded-lg text-xs focus:outline-none ${inputBg}`} />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEditingMem(false)} className={`h-8 px-3 rounded-lg text-xs ${mutedTxt} ${hoverRow} cursor-pointer`}>Cancel</button>
              <button type="submit" disabled={busy || !memContent.trim()} className="h-8 px-3.5 rounded-lg bg-primary text-white text-xs font-semibold cursor-pointer disabled:opacity-50">Save</button>
            </div>
          </form>
        )}

        <div className="relative">
          <Search className={`size-3.5 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none ${mutedTxt}`} />
          <input type="text" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search memory..." className={`w-full h-9 pl-9 pr-3 rounded-lg text-xs focus:outline-none ${inputBg}`} />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-2.5 custom-scrollbar">
        {filteredMemories.length === 0 ? (
          <div className={`py-14 px-4 text-center rounded-2xl border border-dashed ${borderCol}`}>
            <Brain className={`size-8 mx-auto mb-2 opacity-40 ${mutedTxt}`} />
            <p className={`text-xs font-semibold ${strongTxt}`}>No saved memories</p>
            <p className={`text-[11px] mt-1 ${mutedTxt}`}>Save coding rules, stack preferences, or VPS notes for future sessions.</p>
          </div>
        ) : (
          filteredMemories.map((m) => (
            <div key={m.id} className={`rounded-2xl border ${borderCol} ${chromeBg} p-3.5 space-y-2`}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-mono font-bold text-primary truncate">{m.key}</p>
                  <p className={`text-xs mt-1 leading-relaxed whitespace-pre-wrap break-words ${strongTxt}`}>{m.content}</p>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setMemKey(m.key || "");
                      setMemContent(m.content || "");
                      setMemTags((m.tags || []).join(", "));
                      setEditingMem(true);
                    }}
                    className={`size-7 rounded-lg inline-flex items-center justify-center ${mutedTxt} ${hoverRow} cursor-pointer`}
                    title="Edit memory"
                  >
                    <Pencil className="size-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteMemory(m.id)}
                    disabled={busy}
                    className="size-7 rounded-lg bg-rose-500/10 text-rose-400 hover:bg-rose-500/20 inline-flex items-center justify-center cursor-pointer"
                    title="Delete memory"
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </div>
              </div>
              {m.tags?.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {m.tags.map((tag) => (
                    <span key={tag} className={`px-2 py-0.5 rounded-md border ${borderCol} text-[10px] font-mono ${mutedTxt}`}>
                      #{tag}
                    </span>
                  ))}
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );

  if (isMobile) {
    if (!mounted) return null;
    const mobileHeaderTitle =
      mobileSection === "files"
        ? `Explorer (${files.length})`
        : mobileSection === "terminal"
        ? "Terminal"
        : mobileSection === "tasks"
        ? `Tasks (${doneTaskCount}/${plan.length})`
        : mobileSection === "more"
        ? mobileMoreSub === "skills"
          ? `Skills (${skills.length})`
          : `Memory (${memories.length})`
        : activeItem?.name || activeItem?.title || "Editor";

    return createPortal(
      <div className={`fixed inset-0 z-[70] h-dvh w-screen flex flex-col overflow-hidden ${ideBg}`}>
        <header className={`h-13 px-3 border-b ${borderCol} ${chromeBg} flex items-center justify-between gap-2 shrink-0`}>
          <div className="flex items-center gap-2 min-w-0 flex-1">
            {mobileSection === "editor" && (
              <button
                type="button"
                onClick={() => setMobileExplorerDrawer((v) => !v)}
                className={`size-9 rounded-xl border ${borderCol} inline-flex items-center justify-center shrink-0 cursor-pointer ${mobileExplorerDrawer ? "bg-primary/15 text-primary border-primary/40" : strongTxt}`}
                aria-label="Toggle file explorer"
              >
                <FolderTree className="size-4" />
              </button>
            )}
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 min-w-0">
                <p className={`text-sm font-semibold truncate ${strongTxt}`}>{mobileHeaderTitle}</p>
                {mobileSection === "editor" && activeIsDirty && <span className="size-2 rounded-full bg-amber-400 shrink-0" />}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {mobileSection === "editor" && activeIsDirty && canEditActive && (
              <button
                type="button"
                onClick={handleSaveActiveFile}
                disabled={savingKey === activeItemKey}
                className="inline-flex items-center gap-1 h-9 px-3 rounded-xl bg-primary text-white text-xs font-semibold cursor-pointer"
              >
                {savingKey === activeItemKey ? <Loader2 className="size-3.5 animate-spin" /> : <Save className="size-3.5" />}
                <span>Save</span>
              </button>
            )}

            {mobileSection === "editor" && activeItem && canPreviewActive && !isBinaryMedia && (
              <button
                type="button"
                onClick={() => setEditorMode((m) => (m === "preview" ? "code" : "preview"))}
                className={`inline-flex items-center gap-1 h-9 px-2.5 rounded-xl border ${borderCol} text-xs font-semibold cursor-pointer ${editorMode === "preview" ? "bg-primary text-white border-primary" : strongTxt}`}
              >
                {editorMode === "preview" ? <Code2 className="size-3.5" /> : <Eye className="size-3.5" />}
                <span>{editorMode === "preview" ? "Code" : "Preview"}</span>
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className={`size-9 rounded-xl border ${borderCol} inline-flex items-center justify-center ${mutedTxt} hover:text-rose-400 cursor-pointer`}
              aria-label="Close workspace"
            >
              <X className="size-4.5" />
            </button>
          </div>
        </header>

        <div className="relative flex-1 flex flex-col min-h-0 overflow-hidden">
          {mobileSection === "files" && renderExplorerContent(true)}
          {mobileSection === "editor" && renderEditorMain(true)}
          {mobileSection === "terminal" && renderTerminalBody(true)}
          {mobileSection === "tasks" && renderTasksView()}
          {mobileSection === "more" && (
            <div className="flex-1 flex flex-col min-h-0">
              <div className={`px-4 pt-3 pb-2 border-b ${borderCol} flex items-center gap-2 shrink-0`}>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMoreSub("skills");
                    setSearch("");
                    onRefreshSkills?.();
                  }}
                  className={`flex-1 h-9 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                    mobileMoreSub === "skills" ? "bg-primary text-white" : `border ${borderCol} ${mutedTxt}`
                  }`}
                >
                  <Wand2 className="size-3.5" /><span>Skills ({skills.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMoreSub("memory");
                    setSearch("");
                    onRefreshMemories?.();
                  }}
                  className={`flex-1 h-9 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                    mobileMoreSub === "memory" ? "bg-primary text-white" : `border ${borderCol} ${mutedTxt}`
                  }`}
                >
                  <Brain className="size-3.5" /><span>Memory ({memories.length})</span>
                </button>
              </div>
              {mobileMoreSub === "skills" ? renderSkillsView() : renderMemoryView()}
            </div>
          )}

          {mobileExplorerDrawer && mobileSection === "editor" && (
            <div className="absolute inset-0 z-30 flex bg-black/55" onClick={() => setMobileExplorerDrawer(false)}>
              <div className={`w-[82vw] max-w-[320px] h-full flex flex-col border-r ${borderCol} shadow-2xl`} onClick={(e) => e.stopPropagation()}>
                {renderExplorerContent(true)}
              </div>
            </div>
          )}
        </div>

        <nav className={`grid grid-cols-5 border-t ${borderCol} ${chromeBg} shrink-0 pb-[env(safe-area-inset-bottom)]`}>
          {[
            { id: "files", label: "Files", icon: FolderTree, badge: files.length || null },
            { id: "editor", label: "Editor", icon: Code2, badge: openTabs.length || null },
            { id: "terminal", label: "Terminal", icon: Terminal, badge: runningBgCount || null },
            { id: "tasks", label: "Tasks", icon: ListChecks, badge: plan.length ? `${doneTaskCount}/${plan.length}` : null },
            { id: "more", label: "Skills", icon: Wand2, badge: null },
          ].map((item) => {
            const Icon = item.icon;
            const active = mobileSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setMobileSection(item.id);
                  setMobileExplorerDrawer(false);
                  if (item.id === "files") onRefreshFiles?.();
                  if (item.id === "terminal") fetchBgProcesses();
                  if (item.id === "more") {
                    onRefreshSkills?.();
                    onRefreshMemories?.();
                  }
                }}
                className={`relative h-14 flex flex-col items-center justify-center gap-1 cursor-pointer ${active ? "text-primary" : mutedTxt}`}
              >
                {active && <span className="absolute top-0 inset-x-4 h-0.5 rounded-full bg-primary" />}
                <div className="relative">
                  <Icon className="size-4.5" />
                  {item.badge && (
                    <span className="absolute -top-1.5 -right-3 px-1 min-w-[16px] h-4 rounded-full bg-primary text-white text-[9px] font-mono font-bold inline-flex items-center justify-center">
                      {item.badge}
                    </span>
                  )}
                </div>
                <span className="text-[10.5px] font-semibold">{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>,
      document.body
    );
  }

  const desktopContent = (
    <aside
      style={expandedFull ? undefined : { width: `${panelWidthPct}%` }}
      className={
        expandedFull
          ? `fixed inset-3 z-[65] rounded-2xl border ${borderCol} shadow-2xl flex flex-col overflow-hidden ${ideBg} scale-in`
          : `relative h-full flex flex-col border-l ${borderCol} min-w-[400px] shrink-0 overflow-hidden ${ideBg}`
      }
    >
      {!expandedFull && (
        <div
          onMouseDown={(e) => {
            e.preventDefault();
            setResizing(true);
          }}
          title="Drag to resize Workspace"
          className="absolute inset-y-0 -left-1 w-2.5 z-20 cursor-col-resize hover:bg-primary/35 transition-colors"
        />
      )}

      <div className={`h-11 px-3 border-b ${borderCol} ${chromeBg} flex items-center justify-between gap-2 shrink-0 select-none`}>
        <div className="flex items-center gap-2 min-w-0">
          {activityView === "explorer" && (
            <button
              type="button"
              onClick={() => setExplorerOpen((v) => !v)}
              className={`size-7.5 rounded-lg inline-flex items-center justify-center cursor-pointer ${explorerOpen ? "bg-primary/15 text-primary" : `${mutedTxt} ${hoverRow}`}`}
              title="Toggle File Explorer"
            >
              <PanelLeft className="size-4" />
            </button>
          )}
          <div className="flex items-center gap-2 min-w-0">
            <span className={`text-xs font-semibold tracking-tight truncate ${strongTxt}`}>Workspace IDE</span>
            <span className={`text-[10.5px] font-mono px-1.5 py-0.5 rounded-md border ${borderCol} ${mutedTxt}`}>
              {files.length} files
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              setTerminalOpen((v) => !v);
              fetchBgProcesses();
            }}
            className={`inline-flex items-center gap-1.5 h-7.5 px-2.5 rounded-lg text-[11px] font-semibold cursor-pointer ${
              terminalOpen ? "bg-primary/15 text-primary" : `${mutedTxt} ${hoverRow}`
            }`}
            title="Toggle Integrated Terminal"
          >
            <TerminalSquare className="size-3.5" />
            <span>Terminal</span>
            {runningBgCount > 0 && <span className="size-1.5 rounded-full bg-emerald-400 animate-pulse" />}
          </button>
          <button
            type="button"
            onClick={() => setExpandedFull((v) => !v)}
            className={`size-7.5 rounded-lg inline-flex items-center justify-center cursor-pointer ${mutedTxt} ${hoverRow}`}
            title={expandedFull ? "Dock side-by-side" : "Expand fullscreen"}
          >
            {expandedFull ? <Minimize2 className="size-3.5" /> : <Maximize2 className="size-3.5" />}
          </button>
          <button
            type="button"
            onClick={() => {
              setExpandedFull(false);
              onClose?.();
            }}
            className={`size-7.5 rounded-lg inline-flex items-center justify-center cursor-pointer ${mutedTxt} hover:text-rose-400`}
            title="Close Workspace"
          >
            <X className="size-4" />
          </button>
        </div>
      </div>

      <div className="flex-1 flex min-h-0 min-w-0 overflow-hidden">
        <div className={`w-12 py-2.5 border-r ${borderCol} ${chromeBg} flex flex-col items-center gap-2 shrink-0`}>
          {[
            { id: "explorer", label: "Explorer & Editor", icon: FolderTree, badge: null },
            { id: "tasks", label: "Agent Tasks", icon: ListChecks, badge: plan.length ? `${doneTaskCount}/${plan.length}` : null },
            { id: "skills", label: "Skills", icon: Wand2, badge: null },
            { id: "memory", label: "Memory", icon: Brain, badge: memories.length || null },
          ].map((act) => {
            const Icon = act.icon;
            const isAct = activityView === act.id;
            return (
              <button
                key={act.id}
                type="button"
                onClick={() => {
                  if (act.id === "explorer" && activityView === "explorer") {
                    setExplorerOpen((v) => !v);
                  } else {
                    setActivityView(act.id);
                    setSearch("");
                    if (act.id === "explorer") onRefreshFiles?.();
                    if (act.id === "skills") onRefreshSkills?.();
                    if (act.id === "memory") onRefreshMemories?.();
                  }
                }}
                className={`relative size-9 rounded-xl inline-flex items-center justify-center transition-colors cursor-pointer ${
                  isAct ? "bg-primary/18 text-primary" : `${mutedTxt} ${hoverRow}`
                }`}
                title={act.label}
              >
                {isAct && <span className="absolute -left-1.5 inset-y-2 w-0.5 rounded-full bg-primary" />}
                <Icon className="size-4.5" />
                {act.badge && (
                  <span className="absolute -top-1 -right-1 px-1 min-w-[16px] h-4 rounded-full bg-primary text-white text-[9px] font-mono font-bold inline-flex items-center justify-center">
                    {act.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {activityView === "explorer" ? (
          <div className="flex-1 flex min-h-0 min-w-0 overflow-hidden">
            {explorerOpen && (
              <div className={`w-56 xl:w-60 border-r ${borderCol} flex flex-col min-h-0 shrink-0`}>
                {renderExplorerContent(false)}
              </div>
            )}
            <div className="flex-1 flex flex-col min-h-0 min-w-0 overflow-hidden">
              {renderEditorMain(false)}
              {terminalOpen && (
                <div className={`border-t ${borderCol} shrink-0`}>
                  {renderTerminalBody(false)}
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="flex-1 flex flex-col min-h-0 min-w-0 overflow-hidden">
            {activityView === "tasks" && renderTasksView()}
            {activityView === "skills" && renderSkillsView()}
            {activityView === "memory" && renderMemoryView()}
            {terminalOpen && (
              <div className={`border-t ${borderCol} shrink-0`}>
                {renderTerminalBody(false)}
              </div>
            )}
          </div>
        )}
      </div>

      <footer className={`h-7 px-3 border-t ${borderCol} ${chromeBg} flex items-center justify-between gap-3 text-[11px] font-mono shrink-0 select-none ${mutedTxt}`}>
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => {
              setTerminalOpen((v) => !v);
              fetchBgProcesses();
            }}
            className="inline-flex items-center gap-1.5 hover:text-primary cursor-pointer"
          >
            <Terminal className="size-3" />
            <span>{runningBgCount > 0 ? `${runningBgCount} bg running` : "Shell"}</span>
          </button>
          <span className="truncate">{files.length} files · {formatBytes(totalSize)}</span>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {activeItem && !isBinaryMedia && (
            <>
              <span>Ln {cursorPos.line}, Col {cursorPos.col}</span>
              <span>{activeLineCount} lines</span>
              <span className="uppercase">{getMonacoLanguage(activeExt)}</span>
              <span>UTF-8</span>
            </>
          )}
        </div>
      </footer>
    </aside>
  );

  if (expandedFull && mounted) {
    return createPortal(
      <div className="fixed inset-0 z-[60] bg-black/55 backdrop-blur-xs">
        {desktopContent}
      </div>,
      document.body
    );
  }

  return desktopContent;
}
