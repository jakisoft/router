"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
  LayoutGrid,
  List,
  ListChecks,
  Layers,
  OctagonX,
  ActivitySquare,
} from "lucide-react";
import MarkdownContent, { CustomCodeBlock } from "./MarkdownContent";

const CODE_EXTS = new Set(["js", "mjs", "cjs", "ts", "tsx", "jsx", "py", "go", "rs", "java", "c", "cpp", "h", "sh", "sql", "json", "xml", "yaml", "yml", "html", "htm", "css", "toml", "ini", "env", "svg"]);
const TEXT_EDITABLE_EXTS = new Set(["md", "markdown", "txt", "csv", "tsv", "json", "html", "htm", "css", "js", "mjs", "cjs", "ts", "tsx", "jsx", "py", "go", "rs", "java", "c", "cpp", "h", "sh", "sql", "yaml", "yml", "xml", "log", "ini", "toml", "env", "svg"]);

function formatBytes(bytes = 0) {
  const n = Number(bytes || 0);
  if (!n) return "0 B";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

function getFileIcon(file) {
  if (file?.kind === "image") return ImageIcon;
  if (file?.kind === "audio") return Music;
  if (file?.kind === "video") return Film;
  const ext = String(file?.ext || "").toLowerCase();
  if (ext === "zip") return Archive;
  if (["csv", "tsv", "xlsx"].includes(ext)) return FileSpreadsheet;
  if (CODE_EXTS.has(ext)) return FileCode;
  return FileText;
}

function parseCsvRows(text) {
  const lines = String(text || "").split(/\r?\n/).filter((l) => l.trim());
  return lines.slice(0, 250).map((line) => line.split(",").map((c) => c.trim().replace(/^"|"$/g, "")));
}

function buildFolderGroups(files = []) {
  const groups = new Map();
  for (const f of files) {
    const parts = String(f.path || f.name || "").split("/");
    const folder = parts.length > 1 ? parts.slice(0, -1).join("/") : "/";
    if (!groups.has(folder)) groups.set(folder, []);
    groups.get(folder).push(f);
  }
  return Array.from(groups.entries()).sort((a, b) => {
    if (a[0] === "/") return -1;
    if (b[0] === "/") return 1;
    return a[0].localeCompare(b[0]);
  });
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
  const [expandedFull, setExpandedFull] = useState(false);

  const [artText, setArtText] = useState(null);
  const [artLoading, setArtLoading] = useState(false);
  const [artView, setArtView] = useState("rendered");
  const [artDraft, setArtDraft] = useState("");
  const [artSaving, setArtSaving] = useState(false);
  const [artCopied, setArtCopied] = useState(false);
  const [artSwitcherOpen, setArtSwitcherOpen] = useState(false);

  const [search, setSearch] = useState("");
  const [fileTypeFilter, setFileTypeFilter] = useState("all");
  const [fileLayout, setFileLayout] = useState("list");
  const [collapsedFolders, setCollapsedFolders] = useState({});
  const [selectedPaths, setSelectedPaths] = useState({});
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

  const activeArt = artifact || allArtifacts[allArtifacts.length - 1] || null;
  const artExt = String(activeArt?.ext || "").toLowerCase();
  const isImage = activeArt?.kind === "image" || ["png", "jpg", "jpeg", "webp", "gif", "avif"].includes(artExt);
  const isAudio = activeArt?.kind === "audio" || ["mp3", "wav", "ogg", "m4a", "aac", "flac", "opus"].includes(artExt);
  const isVideo = activeArt?.kind === "video" || ["mp4", "webm", "mov", "mkv"].includes(artExt);
  const isSvg = artExt === "svg";
  const isMarkdown = artExt === "md" || artExt === "markdown";
  const isHtml = artExt === "html" || artExt === "htm";
  const isMermaid = artExt === "mermaid" || artExt === "mmd";
  const isCsv = artExt === "csv" || artExt === "tsv";
  const isPdf = artExt === "pdf";
  const canEditArtifact = Boolean(activeArt?.path && sessionId && TEXT_EDITABLE_EXTS.has(artExt));
  const canPreviewArtifact = isMarkdown || isHtml || isCsv || isSvg || isMermaid;

  useEffect(() => {
    setArtView(canPreviewArtifact ? "rendered" : "source");
    setArtCopied(false);
    setArtSwitcherOpen(false);
    if (!activeArt) {
      setArtText(null);
      setArtDraft("");
      return;
    }
    const inlineText = activeArt.previewText ?? activeArt.extractedText ?? null;
    if (inlineText !== null && inlineText !== undefined) {
      setArtText(inlineText);
      setArtDraft(inlineText);
      return;
    }
    if (activeArt.url && !isImage && !isAudio && !isVideo && !isPdf) {
      let cancelled = false;
      setArtLoading(true);
      fetch(`${activeArt.url}&format=json`, { cache: "no-store" })
        .then((r) => r.json())
        .then((d) => {
          if (!cancelled) {
            const t = d?.text ?? "";
            setArtText(t);
            setArtDraft(t);
          }
        })
        .catch(() => {
          if (!cancelled) {
            setArtText("");
            setArtDraft("");
          }
        })
        .finally(() => {
          if (!cancelled) setArtLoading(false);
        });
      return () => { cancelled = true; };
    }
    setArtText("");
    setArtDraft("");
  }, [activeArt, canPreviewArtifact, isImage, isAudio, isVideo, isPdf]);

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
    if (!isOpen || activeTab !== "terminal") return;
    fetchBgProcesses();
    const timer = setInterval(fetchBgProcesses, 4000);
    return () => clearInterval(timer);
  }, [isOpen, activeTab, fetchBgProcesses]);

  useEffect(() => {
    termEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [termLogs.length]);

  const csvRows = useMemo(() => (isCsv && artText ? parseCsvRows(artText) : []), [isCsv, artText]);

  const filteredFiles = useMemo(() => {
    const q = search.trim().toLowerCase();
    return files.filter((f) => {
      if (fileTypeFilter === "code" && !CODE_EXTS.has(String(f.ext || "").toLowerCase())) return false;
      if (fileTypeFilter === "media" && !["image", "audio", "video"].includes(f.kind)) return false;
      if (fileTypeFilter === "docs" && (CODE_EXTS.has(String(f.ext || "").toLowerCase()) || ["image", "audio", "video"].includes(f.kind))) return false;
      if (!q) return true;
      return f.name.toLowerCase().includes(q) || f.path.toLowerCase().includes(q);
    });
  }, [files, search, fileTypeFilter]);

  const folderGroups = useMemo(() => buildFolderGroups(filteredFiles), [filteredFiles]);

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

  if (!isOpen) return null;

  const handleSaveArtifactEdit = async () => {
    if (!activeArt?.path || !sessionId || artSaving) return;
    setArtSaving(true);
    setError("");
    try {
      const res = await fetch("/api/dashboard/chat/workspace", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId, path: activeArt.path, content: artDraft }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to save file");
      setArtText(artDraft);
      onSelectArtifact?.({ ...activeArt, ...(data.file || {}), previewText: artDraft });
      onRefreshFiles?.();
      setArtView(canPreviewArtifact ? "rendered" : "source");
    } catch (err) {
      setError(err?.message || "Save failed");
    } finally {
      setArtSaving(false);
    }
  };

  const handleCopyArtifact = async () => {
    if (!artText) return;
    try {
      await navigator.clipboard.writeText(artText);
      setArtCopied(true);
      setTimeout(() => setArtCopied(false), 1500);
    } catch {}
  };

  const handleDownloadArtifact = () => {
    if (!activeArt) return;
    if (activeArt.downloadUrl) {
      window.open(activeArt.downloadUrl, "_blank", "noopener,noreferrer");
      return;
    }
    if (activeArt.dataUrl) {
      const a = document.createElement("a");
      a.href = activeArt.dataUrl;
      a.download = activeArt.name || "artifact";
      a.click();
      return;
    }
    if (artText !== null) {
      const blob = new Blob([artText], { type: "text/plain;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = activeArt.name || `artifact.${artExt || "txt"}`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  };

  const uploadFilesList = async (fileList) => {
    const list = Array.from(fileList || []);
    if (!list.length) return;
    setBusy(true);
    setError("");
    try {
      for (const file of list) {
        const fd = new FormData();
        fd.append("sessionId", sessionId || "default");
        fd.append("file", file);
        const res = await fetch("/api/dashboard/chat/workspace", { method: "POST", body: fd });
        if (!res.ok) {
          const d = await res.json().catch(() => ({}));
          throw new Error(d.error || `Failed to upload ${file.name}`);
        }
      }
      onRefreshFiles?.();
    } catch (err) {
      setError(err?.message || "Upload failed");
    } finally {
      setBusy(false);
    }
  };

  const handleCreateFile = async (e) => {
    e.preventDefault();
    const trimmed = newPath.trim();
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
      setNewPath("");
      setNewContent("");
      setCreatingFile(false);
      onRefreshFiles?.();
      if (data.file) {
        onSelectArtifact?.({ ...data.file, previewText: newContent });
        onTabChange?.("artifact");
      }
    } catch (err) {
      setError(err?.message || "Create failed");
    } finally {
      setBusy(false);
    }
  };

  const handleRenameFile = async (fromPath) => {
    const target = renameTarget.trim();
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
      setSelectedPaths({});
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
        onSelectArtifact?.({
          id: `skill_${data.skill.slug}`,
          name: `${data.skill.slug}/SKILL.md`,
          title: data.skill.name || data.skill.slug,
          ext: "md",
          kind: "document",
          previewText: data.skill.content || "",
        });
        onTabChange?.("artifact");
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

  const mediaSrc = activeArt?.dataUrl || activeArt?.url || "";
  const tabs = [
    ...(activeArt || allArtifacts.length > 0 ? [{ id: "artifact", label: "Artifact", icon: Eye, count: allArtifacts.length }] : []),
    { id: "files", label: "Files", icon: FolderOpen, count: files.length },
    ...(plan.length > 0 ? [{ id: "tasks", label: "Tasks", icon: ListChecks, count: `${plan.filter((p) => p.status === "done").length}/${plan.length}` }] : []),
    { id: "terminal", label: "Terminal", icon: Terminal, count: runningBgCount || null },
    { id: "skills", label: "Skills", icon: Wand2, count: skills.length },
    { id: "memory", label: "Memory", icon: Brain, count: memories.length },
  ];

  const shellClass = expandedFull
    ? "fixed inset-2 sm:inset-4 z-50 rounded-3xl border border-border/70 shadow-2xl flex flex-col bg-bg/96 backdrop-blur-2xl overflow-hidden scale-in"
    : "fixed inset-0 z-40 lg:static lg:z-10 lg:w-[48%] xl:w-[45%] h-full flex flex-col bg-bg/95 lg:bg-bg/72 backdrop-blur-2xl border-l border-border/50 min-w-0 shrink-0 fade-in";

  return (
    <aside className={shellClass}>
      <div className="h-14 sm:h-15 px-3 sm:px-4 border-b border-border/45 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1 overflow-x-auto custom-scrollbar min-w-0 py-1">
          {tabs.map((t) => {
            const Icon = t.icon;
            const isActive = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  onTabChange?.(t.id);
                  setSearch("");
                  setError("");
                  if (t.id === "files") onRefreshFiles?.();
                  if (t.id === "skills") onRefreshSkills?.();
                  if (t.id === "memory") onRefreshMemories?.();
                }}
                className={`inline-flex items-center gap-1.5 h-8 px-2.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all cursor-pointer shrink-0 ${
                  isActive
                    ? "bg-primary/14 text-primary border border-primary/30"
                    : "text-text-muted hover:text-text-main hover:bg-black/[0.04] dark:hover:bg-white/[0.05] border border-transparent"
                }`}
              >
                <Icon className="size-3.5 shrink-0" />
                <span>{t.label}</span>
                {t.count !== null && t.count !== undefined && t.count !== 0 && (
                  <span className={`text-[10px] font-mono px-1 rounded-md ${isActive ? "bg-primary/15 text-primary" : "text-text-muted/80"}`}>
                    {t.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setExpandedFull((v) => !v)}
            className="hidden lg:inline-flex size-8 rounded-xl glass-pill text-text-muted hover:text-text-main items-center justify-center cursor-pointer"
            title={expandedFull ? "Dock side panel" : "Expand fullscreen"}
          >
            {expandedFull ? <Minimize2 className="size-3.5" /> : <Maximize2 className="size-3.5" />}
          </button>
          <button
            type="button"
            onClick={() => { setExpandedFull(false); onClose?.(); }}
            className="size-8 rounded-xl glass-pill text-text-muted hover:text-text-main inline-flex items-center justify-center cursor-pointer"
            aria-label="Close workspace"
          >
            <X className="size-4" />
          </button>
        </div>
      </div>

      {activeTab === "artifact" && (
        <div className="flex-1 flex flex-col min-h-0">
          {!activeArt ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
              <Layers className="size-8 text-text-muted/45 mb-2" />
              <p className="text-xs font-semibold text-text-main">No artifact selected</p>
              <p className="text-[11px] text-text-muted mt-1 max-w-xs">Click any file, preview, or code block to inspect or edit it here.</p>
            </div>
          ) : (
            <>
              <div className="px-3.5 py-2.5 border-b border-border/45 flex items-center justify-between gap-2 shrink-0 bg-black/[0.015] dark:bg-white/[0.015]">
                <div className="relative flex items-center gap-2 min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => allArtifacts.length > 1 && setArtSwitcherOpen((v) => !v)}
                    className={`min-w-0 text-left ${allArtifacts.length > 1 ? "cursor-pointer" : "cursor-default"}`}
                  >
                    <div className="flex items-center gap-1 min-w-0">
                      <p className="text-xs font-semibold text-text-main truncate">{activeArt.title || activeArt.name}</p>
                      {allArtifacts.length > 1 && <ChevronDown className="size-3.5 text-text-muted shrink-0" />}
                    </div>
                    <p className="text-[10px] font-mono text-text-muted uppercase truncate">
                      {artExt || activeArt.kind || "FILE"}{activeArt.size ? ` · ${formatBytes(activeArt.size)}` : ""}
                    </p>
                  </button>

                  {artSwitcherOpen && allArtifacts.length > 1 && (
                    <div className="absolute left-0 top-[calc(100%+8px)] z-30 w-72 max-h-60 overflow-y-auto rounded-2xl glass-menu p-1.5 space-y-1 custom-scrollbar scale-in">
                      {allArtifacts.map((item) => {
                        const isCur = (item.path || item.id || item.name) === (activeArt.path || activeArt.id || activeArt.name);
                        return (
                          <button
                            key={item.path || item.id || item.name}
                            type="button"
                            onClick={() => { onSelectArtifact?.(item); setArtSwitcherOpen(false); }}
                            className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-left text-xs transition-colors cursor-pointer ${
                              isCur ? "bg-primary/12 text-primary font-semibold" : "text-text-main hover:bg-black/[0.05] dark:hover:bg-white/[0.07]"
                            }`}
                          >
                            <span className="truncate">{item.title || item.name}</span>
                            <span className="text-[10px] font-mono text-text-muted uppercase shrink-0">{item.ext || item.kind}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {(canPreviewArtifact || canEditArtifact) && (
                    <div className="inline-flex items-center rounded-xl glass-pill p-0.5 mr-0.5">
                      {canPreviewArtifact && (
                        <button
                          type="button"
                          onClick={() => setArtView("rendered")}
                          className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium cursor-pointer ${artView === "rendered" ? "bg-primary text-white" : "text-text-muted hover:text-text-main"}`}
                        >
                          <Eye className="size-3" /><span className="hidden sm:inline">Preview</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setArtView("source")}
                        className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium cursor-pointer ${artView === "source" ? "bg-primary text-white" : "text-text-muted hover:text-text-main"}`}
                      >
                        <Code2 className="size-3" /><span className="hidden sm:inline">Code</span>
                      </button>
                      {canEditArtifact && (
                        <button
                          type="button"
                          onClick={() => { setArtDraft(artText || ""); setArtView("edit"); }}
                          className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium cursor-pointer ${artView === "edit" ? "bg-primary text-white" : "text-text-muted hover:text-text-main"}`}
                        >
                          <Pencil className="size-3" /><span className="hidden sm:inline">Edit</span>
                        </button>
                      )}
                    </div>
                  )}

                  {artText && !isImage && !isAudio && !isVideo && (
                    <button type="button" onClick={handleCopyArtifact} className="size-7.5 rounded-lg glass-pill text-text-muted hover:text-text-main inline-flex items-center justify-center cursor-pointer" title="Copy">
                      {artCopied ? <Check className="size-3.5 text-emerald-500" /> : <Copy className="size-3.5" />}
                    </button>
                  )}
                  <button type="button" onClick={handleDownloadArtifact} className="size-7.5 rounded-lg glass-pill text-text-muted hover:text-primary inline-flex items-center justify-center cursor-pointer" title="Download">
                    <Download className="size-3.5" />
                  </button>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-4 custom-scrollbar min-h-0">
                {error && <p className="mb-3 text-xs text-rose-500 bg-rose-500/10 border border-rose-500/20 rounded-xl px-3 py-2">{error}</p>}
                {artLoading ? (
                  <div className="py-16 flex items-center justify-center gap-2 text-xs text-text-muted">
                    <Loader2 className="size-4 animate-spin text-primary" /><span>Loading...</span>
                  </div>
                ) : artView === "edit" && canEditArtifact ? (
                  <div className="h-full flex flex-col gap-2.5 min-h-[55vh]">
                    <textarea
                      value={artDraft}
                      onChange={(e) => setArtDraft(e.target.value)}
                      className="flex-1 w-full min-h-[52vh] p-3.5 rounded-2xl glass-input font-mono text-xs leading-6 text-text-main resize-none focus:outline-none custom-scrollbar"
                      spellCheck={false}
                    />
                    <div className="flex items-center justify-end gap-2 shrink-0">
                      <button type="button" onClick={() => setArtView(canPreviewArtifact ? "rendered" : "source")} className="h-8.5 px-3 rounded-xl glass-pill text-xs text-text-muted cursor-pointer">
                        Cancel
                      </button>
                      <button type="button" onClick={handleSaveArtifactEdit} disabled={artSaving} className="inline-flex items-center gap-1.5 h-8.5 px-4 rounded-xl bg-primary text-white text-xs font-semibold cursor-pointer disabled:opacity-50">
                        {artSaving ? <Loader2 className="size-3.5 animate-spin" /> : <Save className="size-3.5" />}
                        <span>Save File</span>
                      </button>
                    </div>
                  </div>
                ) : isVideo && mediaSrc ? (
                  <div className="flex flex-col items-center gap-3">
                    <video src={mediaSrc} controls playsInline className="max-h-[70vh] w-full rounded-2xl bg-black shadow-lg" />
                    {activeArt.caption && <p className="text-xs text-text-muted text-center">{activeArt.caption}</p>}
                  </div>
                ) : isAudio && mediaSrc ? (
                  <div className="py-12 max-w-md mx-auto flex flex-col items-center gap-4">
                    <div className="size-16 rounded-2xl bg-primary/14 text-primary flex items-center justify-center"><Music className="size-8" /></div>
                    <p className="text-sm font-semibold text-text-main text-center">{activeArt.name}</p>
                    <audio src={mediaSrc} controls className="w-full" />
                  </div>
                ) : isSvg && artView === "rendered" ? (
                  <div className="flex items-center justify-center min-h-[320px] rounded-2xl bg-white/95 dark:bg-zinc-900/90 p-4 border border-border/50">
                    {mediaSrc ? (
                      <img src={mediaSrc} alt={activeArt.name} className="max-h-[68vh] max-w-full object-contain" />
                    ) : (
                      <iframe title={activeArt.name} sandbox="allow-scripts" srcDoc={`<!doctype html><html><body style="margin:0;display:flex;align-items:center;justify-content:center;min-height:100vh">${artText || ""}</body></html>`} className="w-full h-[64vh] border-0" />
                    )}
                  </div>
                ) : isImage && mediaSrc ? (
                  <div className="flex flex-col items-center gap-3">
                    <img src={mediaSrc} alt={activeArt.name} className="max-h-[74vh] max-w-full rounded-2xl object-contain shadow-lg" />
                    {activeArt.caption && <p className="text-xs text-text-muted text-center">{activeArt.caption}</p>}
                  </div>
                ) : isPdf && mediaSrc ? (
                  <iframe src={mediaSrc} title={activeArt.name} className="w-full h-[74vh] rounded-2xl border border-border/50 bg-white" />
                ) : isMermaid && artView === "rendered" ? (
                  <iframe
                    title={activeArt.name}
                    sandbox="allow-scripts"
                    srcDoc={`<!doctype html><html><head><script src="https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.min.js"></script><style>body{margin:0;padding:18px;display:flex;justify-content:center;align-items:center;min-height:300px;background:#fff;font-family:system-ui,sans-serif}</style></head><body><div class="mermaid">${String(artText || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")}</div><script>mermaid.initialize({startOnLoad:true,theme:'default',securityLevel:'strict'});</script></body></html>`}
                    className="w-full h-[72vh] rounded-2xl border border-border/50 bg-white"
                  />
                ) : isHtml && artView === "rendered" ? (
                  <iframe title={activeArt.title || activeArt.name} sandbox="allow-scripts" srcDoc={artText || ""} src={!artText && activeArt.url ? activeArt.url : undefined} className="w-full h-[74vh] rounded-2xl border border-border/50 bg-white" />
                ) : isMarkdown && artView === "rendered" ? (
                  <div className="rounded-2xl glass-subcard p-4 sm:p-5">
                    <MarkdownContent content={artText || ""} />
                  </div>
                ) : isCsv && artView === "rendered" && csvRows.length > 0 ? (
                  <div className="overflow-x-auto rounded-2xl border border-border/60 custom-scrollbar">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead className="bg-black/[0.04] dark:bg-white/[0.05] border-b border-border/60">
                        <tr>{csvRows[0].map((col, idx) => <th key={idx} className="px-3 py-2 font-semibold text-text-main whitespace-nowrap">{col}</th>)}</tr>
                      </thead>
                      <tbody className="divide-y divide-border/40">
                        {csvRows.slice(1).map((row, rIdx) => (
                          <tr key={rIdx} className="hover:bg-black/[0.02] dark:hover:bg-white/[0.02]">
                            {row.map((val, cIdx) => <td key={cIdx} className="px-3 py-2 text-text-main whitespace-nowrap">{val}</td>)}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <CustomCodeBlock code={artText || activeArt.note || "No previewable content."} lang={artExt || "text"} />
                )}
              </div>
            </>
          )}
        </div>
      )}

      {activeTab === "files" && (
        <div
          className="flex-1 flex flex-col min-h-0 relative"
          onDragOver={(e) => { e.preventDefault(); setDraggingFiles(true); }}
          onDragLeave={(e) => { if (e.currentTarget === e.target) setDraggingFiles(false); }}
          onDrop={(e) => { e.preventDefault(); setDraggingFiles(false); if (e.dataTransfer?.files?.length) uploadFilesList(e.dataTransfer.files); }}
        >
          {draggingFiles && (
            <div className="pointer-events-none absolute inset-3 z-20 rounded-2xl border-2 border-dashed border-primary bg-primary/10 backdrop-blur-xs flex items-center justify-center">
              <div className="text-center">
                <Upload className="size-7 text-primary mx-auto mb-1.5" />
                <p className="text-xs font-semibold text-text-main">Drop files into session workspace</p>
              </div>
            </div>
          )}

          <div className="p-3.5 border-b border-border/45 space-y-2.5 shrink-0">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[11px] font-mono text-text-muted">
                <span>{files.length} files · {formatBytes(totalSize)}</span>
              </div>
              <div className="flex items-center gap-1">
                <button type="button" onClick={onRefreshFiles} disabled={loadingFiles || busy} className="size-7.5 rounded-lg glass-pill text-text-muted hover:text-text-main inline-flex items-center justify-center cursor-pointer" title="Refresh">
                  <RefreshCw className={`size-3.5 ${loadingFiles ? "animate-spin" : ""}`} />
                </button>
                <button type="button" onClick={() => setFileLayout((v) => (v === "list" ? "grid" : "list"))} className="size-7.5 rounded-lg glass-pill text-text-muted hover:text-text-main inline-flex items-center justify-center cursor-pointer" title="Switch list/grid">
                  {fileLayout === "list" ? <LayoutGrid className="size-3.5" /> : <List className="size-3.5" />}
                </button>
                {files.length > 0 && (
                  <a
                    href={`/api/dashboard/chat/workspace/archive?sessionId=${encodeURIComponent(sessionId || "default")}${selectedPathList.length ? `&paths=${encodeURIComponent(selectedPathList.join(","))}` : ""}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 h-7.5 px-2.5 rounded-lg glass-pill text-[11px] font-semibold text-primary hover:border-primary/40"
                    title={selectedPathList.length ? "Download selected as ZIP" : "Download all as ZIP"}
                  >
                    <Archive className="size-3" /><span>{selectedPathList.length ? `ZIP (${selectedPathList.length})` : "ZIP"}</span>
                  </a>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button type="button" onClick={() => uploadInputRef.current?.click()} disabled={busy} className="flex-1 inline-flex items-center justify-center gap-1.5 h-8.5 px-3 rounded-xl bg-primary/12 border border-primary/25 text-primary hover:bg-primary/20 text-xs font-semibold cursor-pointer">
                <Upload className="size-3.5" /><span>Upload</span>
              </button>
              <input ref={uploadInputRef} type="file" multiple className="hidden" onChange={(e) => { uploadFilesList(e.target.files); e.target.value = ""; }} />
              <button type="button" onClick={() => setCreatingFile((v) => !v)} className={`flex-1 inline-flex items-center justify-center gap-1.5 h-8.5 px-3 rounded-xl border text-xs font-semibold cursor-pointer ${creatingFile ? "border-primary/40 bg-primary text-white" : "glass-pill text-text-main hover:border-primary/35"}`}>
                <FilePlus2 className="size-3.5" /><span>New File</span>
              </button>
              {selectedPathList.length > 0 && (
                <button type="button" onClick={handleBulkDelete} disabled={busy} className="inline-flex items-center gap-1 h-8.5 px-2.5 rounded-xl bg-rose-500/12 border border-rose-500/25 text-rose-500 text-xs font-semibold cursor-pointer">
                  <Trash2 className="size-3.5" /><span>{selectedPathList.length}</span>
                </button>
              )}
            </div>

            {creatingFile && (
              <form onSubmit={handleCreateFile} className="rounded-2xl glass-subcard p-3 space-y-2">
                <input type="text" value={newPath} onChange={(e) => setNewPath(e.target.value)} placeholder="src/app.js, index.html, or notes.md" className="w-full h-9 px-3 rounded-xl glass-input text-xs font-mono text-text-main focus:outline-none" required />
                <textarea value={newContent} onChange={(e) => setNewContent(e.target.value)} placeholder="File contents..." rows={4} className="w-full p-2.5 rounded-xl glass-input text-xs font-mono text-text-main resize-none focus:outline-none" />
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={() => setCreatingFile(false)} className="h-8 px-3 rounded-xl glass-pill text-xs text-text-muted cursor-pointer">Cancel</button>
                  <button type="submit" disabled={busy || !newPath.trim()} className="h-8 px-3.5 rounded-xl bg-primary text-white text-xs font-semibold cursor-pointer disabled:opacity-50">Create</button>
                </div>
              </form>
            )}

            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="size-3.5 text-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input type="text" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Filter files..." className="w-full h-8.5 pl-8.5 pr-3 rounded-xl glass-input text-xs text-text-main focus:outline-none" />
              </div>
              <div className="inline-flex items-center rounded-xl glass-pill p-0.5 shrink-0">
                {["all", "code", "docs", "media"].map((ft) => (
                  <button
                    key={ft}
                    type="button"
                    onClick={() => setFileTypeFilter(ft)}
                    className={`px-2 py-1 rounded-lg text-[10.5px] font-semibold capitalize cursor-pointer ${fileTypeFilter === ft ? "bg-primary text-white" : "text-text-muted hover:text-text-main"}`}
                  >
                    {ft}
                  </button>
                ))}
              </div>
            </div>

            {error && <p className="text-xs text-rose-500 bg-rose-500/10 border border-rose-500/20 rounded-xl px-3 py-2">{error}</p>}
          </div>

          <div className="flex-1 overflow-y-auto p-3.5 custom-scrollbar">
            {filteredFiles.length === 0 ? (
              <div className="py-14 px-4 text-center rounded-2xl border border-dashed border-border/60">
                <FolderOpen className="size-8 text-text-muted/45 mx-auto mb-2" />
                <p className="text-xs font-semibold text-text-main">Workspace is empty</p>
                <p className="text-[11px] text-text-muted mt-1">Drop files here or ask the AI to generate code, reports, or interactive previews.</p>
              </div>
            ) : fileLayout === "grid" ? (
              <div className="grid grid-cols-2 gap-2.5">
                {filteredFiles.map((file) => {
                  const Icon = getFileIcon(file);
                  const checked = Boolean(selectedPaths[file.path]);
                  return (
                    <div key={file.path} className={`group rounded-2xl border p-2.5 flex flex-col gap-2 transition-colors ${checked ? "border-primary/50 bg-primary/8" : "glass-subcard hover:border-primary/35"}`}>
                      <div className="relative h-24 rounded-xl overflow-hidden bg-black/[0.04] dark:bg-white/[0.05] flex items-center justify-center">
                        <button type="button" onClick={() => { onSelectArtifact?.(file); onTabChange?.("artifact"); }} className="size-full flex items-center justify-center cursor-pointer">
                          {file.kind === "image" ? <img src={file.url} alt={file.name} className="size-full object-cover" loading="lazy" /> : <Icon className="size-7 text-primary/80" />}
                        </button>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => setSelectedPaths((p) => ({ ...p, [file.path]: !p[file.path] }))}
                          className="absolute top-2 left-2 size-3.5 accent-primary cursor-pointer"
                        />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-text-main truncate">{file.name}</p>
                        <p className="text-[10px] font-mono text-text-muted truncate">{file.ext || file.kind} · {formatBytes(file.size)}</p>
                      </div>
                      <div className="flex items-center justify-end gap-1">
                        {onAttachToChat && (
                          <button type="button" onClick={() => onAttachToChat(file)} className="size-6.5 rounded-lg glass-pill text-text-muted hover:text-primary inline-flex items-center justify-center cursor-pointer" title="Reference in chat"><Paperclip className="size-3" /></button>
                        )}
                        <a href={file.downloadUrl} target="_blank" rel="noreferrer" className="size-6.5 rounded-lg glass-pill text-text-muted hover:text-primary inline-flex items-center justify-center"><Download className="size-3" /></a>
                        <button type="button" onClick={() => handleDeleteFile(file)} className="size-6.5 rounded-lg bg-rose-500/10 text-rose-500 hover:bg-rose-500/20 inline-flex items-center justify-center cursor-pointer"><Trash2 className="size-3" /></button>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="space-y-3">
                {folderGroups.map(([folder, items]) => {
                  const collapsed = Boolean(collapsedFolders[folder]);
                  return (
                    <div key={folder} className="space-y-1.5">
                      {folderGroups.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setCollapsedFolders((p) => ({ ...p, [folder]: !p[folder] }))}
                          className="w-full flex items-center gap-1.5 px-1.5 py-1 text-[11px] font-semibold text-text-muted hover:text-text-main cursor-pointer"
                        >
                          {collapsed ? <ChevronRight className="size-3.5" /> : <ChevronDown className="size-3.5" />}
                          <Folder className="size-3.5 text-primary/80" />
                          <span className="font-mono truncate">{folder === "/" ? "Root" : folder}</span>
                          <span className="text-[10px] font-mono opacity-70 ml-auto">{items.length}</span>
                        </button>
                      )}
                      {!collapsed && items.map((file) => {
                        const Icon = getFileIcon(file);
                        const checked = Boolean(selectedPaths[file.path]);
                        const isRenaming = renamingPath === file.path;
                        return (
                          <div key={file.path} className={`flex items-center gap-2.5 rounded-2xl border p-2 transition-colors ${checked ? "border-primary/45 bg-primary/8" : "glass-subcard hover:border-primary/35"}`}>
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => setSelectedPaths((p) => ({ ...p, [file.path]: !p[file.path] }))}
                              className="size-3.5 accent-primary shrink-0 cursor-pointer ml-1"
                            />
                            <button
                              type="button"
                              onClick={() => { onSelectArtifact?.(file); onTabChange?.("artifact"); }}
                              className="size-9 rounded-xl overflow-hidden bg-primary/10 text-primary flex items-center justify-center shrink-0 cursor-pointer"
                            >
                              {file.kind === "image" ? <img src={file.url} alt={file.name} className="size-full object-cover" loading="lazy" /> : <Icon className="size-4" />}
                            </button>

                            {isRenaming ? (
                              <form onSubmit={(e) => { e.preventDefault(); handleRenameFile(file.path); }} className="flex-1 flex items-center gap-1 min-w-0">
                                <input type="text" value={renameTarget} onChange={(e) => setRenameTarget(e.target.value)} className="flex-1 h-7.5 px-2 rounded-lg glass-input text-xs font-mono text-text-main focus:outline-none min-w-0" autoFocus />
                                <button type="submit" className="size-7 rounded-lg bg-primary text-white inline-flex items-center justify-center cursor-pointer"><Check className="size-3.5" /></button>
                                <button type="button" onClick={() => setRenamingPath("")} className="size-7 rounded-lg glass-pill text-text-muted inline-flex items-center justify-center cursor-pointer"><X className="size-3.5" /></button>
                              </form>
                            ) : (
                              <>
                                <button type="button" onClick={() => { onSelectArtifact?.(file); onTabChange?.("artifact"); }} className="min-w-0 flex-1 text-left cursor-pointer">
                                  <p className="text-xs font-semibold text-text-main truncate">{file.name}</p>
                                  <p className="text-[10px] font-mono text-text-muted uppercase">{(file.ext || file.kind)} · {formatBytes(file.size)}</p>
                                </button>
                                <div className="flex items-center gap-0.5 shrink-0">
                                  <button type="button" onClick={() => { setRenamingPath(file.path); setRenameTarget(file.path); }} className="size-7 rounded-lg text-text-muted hover:text-text-main hover:bg-black/[0.05] dark:hover:bg-white/[0.06] inline-flex items-center justify-center cursor-pointer" title="Rename / Move"><Pencil className="size-3" /></button>
                                  {onAttachToChat && (
                                    <button type="button" onClick={() => onAttachToChat(file)} className="size-7 rounded-lg text-text-muted hover:text-primary hover:bg-black/[0.05] dark:hover:bg-white/[0.06] inline-flex items-center justify-center cursor-pointer" title="Reference in chat"><Paperclip className="size-3" /></button>
                                  )}
                                  <a href={file.downloadUrl} target="_blank" rel="noreferrer" className="size-7 rounded-lg text-text-muted hover:text-primary hover:bg-black/[0.05] dark:hover:bg-white/[0.06] inline-flex items-center justify-center" title="Download"><Download className="size-3" /></a>
                                  <button type="button" onClick={() => handleDeleteFile(file)} disabled={busy} className="size-7 rounded-lg text-rose-500 hover:bg-rose-500/12 inline-flex items-center justify-center cursor-pointer" title="Delete"><Trash2 className="size-3" /></button>
                                </div>
                              </>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === "tasks" && (
        <div className="flex-1 flex flex-col min-h-0 p-4 space-y-4 overflow-y-auto custom-scrollbar">
          {plan.length === 0 ? (
            <div className="py-16 text-center rounded-2xl border border-dashed border-border/60">
              <ListChecks className="size-8 text-text-muted/45 mx-auto mb-2" />
              <p className="text-xs font-semibold text-text-main">No active task plan</p>
              <p className="text-[11px] text-text-muted mt-1">When the agent builds a multi-step plan, live progress appears here.</p>
            </div>
          ) : (
            <>
              <div className="rounded-2xl glass-subcard p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold text-text-main">Execution Progress</p>
                    <p className="text-[11px] text-text-muted">
                      {plan.filter((s) => s.status === "done").length} of {plan.length} steps completed
                    </p>
                  </div>
                  {!isRunning && onClearPlan && (
                    <button type="button" onClick={onClearPlan} className="h-7.5 px-2.5 rounded-lg glass-pill text-[11px] text-text-muted hover:text-rose-500 cursor-pointer">
                      Clear
                    </button>
                  )}
                </div>
                <div className="w-full h-2 rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-primary transition-all duration-300"
                    style={{ width: `${Math.round((plan.filter((s) => s.status === "done").length / plan.length) * 100)}%` }}
                  />
                </div>
              </div>

              <div className="space-y-2">
                {plan.map((step, idx) => (
                  <div key={step.id || idx} className="rounded-2xl glass-subcard p-3 flex items-start gap-2.5">
                    {step.status === "done" ? (
                      <CheckCircle2 className="size-4 text-emerald-500 shrink-0 mt-0.5" />
                    ) : step.status === "in_progress" ? (
                      <Loader2 className="size-4 text-primary animate-spin shrink-0 mt-0.5" />
                    ) : step.status === "failed" ? (
                      <XCircle className="size-4 text-rose-500 shrink-0 mt-0.5" />
                    ) : step.status === "skipped" ? (
                      <CircleDashed className="size-4 text-text-muted/60 shrink-0 mt-0.5" />
                    ) : (
                      <span className="size-4 rounded-full border border-border/80 shrink-0 mt-0.5" />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className={`text-xs font-medium leading-snug ${step.status === "done" || step.status === "skipped" ? "text-text-muted line-through" : "text-text-main"}`}>
                        {step.title}
                      </p>
                      {step.note && <p className="text-[11px] text-text-muted mt-1 leading-relaxed">{step.note}</p>}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {activeTab === "terminal" && (
        <div className="flex-1 flex flex-col min-h-0">
          {bgProcesses.length > 0 && (
            <div className="px-3.5 py-2.5 border-b border-border/50 bg-black/[0.025] dark:bg-white/[0.025] space-y-1.5 shrink-0">
              <div className="flex items-center justify-between text-[11px] font-semibold text-text-muted">
                <span className="inline-flex items-center gap-1.5">
                  <ActivitySquare className="size-3.5 text-primary" />
                  Background Jobs ({runningBgCount} running / {bgProcesses.length} total)
                </span>
                <button type="button" onClick={fetchBgProcesses} className="text-primary hover:underline cursor-pointer">Refresh</button>
              </div>
              <div className="space-y-1 max-h-36 overflow-y-auto custom-scrollbar">
                {bgProcesses.map((proc) => (
                  <div key={proc.processId} className="rounded-xl glass-subcard px-2.5 py-1.5 space-y-1">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <button
                        type="button"
                        onClick={() => setOpenProcLogId((cur) => (cur === proc.processId ? "" : proc.processId))}
                        className="flex items-center gap-1.5 min-w-0 flex-1 text-left cursor-pointer"
                      >
                        {proc.status === "running" ? <Loader2 className="size-3 text-emerald-500 animate-spin shrink-0" /> : proc.exitCode === 0 ? <CheckCircle2 className="size-3 text-emerald-500 shrink-0" /> : <XCircle className="size-3 text-rose-500 shrink-0" />}
                        <span className="font-mono text-text-main truncate">{proc.command}</span>
                      </button>
                      <div className="flex items-center gap-1.5 shrink-0 font-mono text-[10px] text-text-muted">
                        <span>{proc.elapsedSec}s</span>
                        {proc.status === "running" && (
                          <button type="button" onClick={() => handleStopBgProcess(proc.processId)} className="px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-500 hover:bg-rose-500/25 inline-flex items-center gap-0.5 cursor-pointer">
                            <OctagonX className="size-3" />Stop
                          </button>
                        )}
                      </div>
                    </div>
                    {openProcLogId === proc.processId && proc.outputTail && (
                      <pre className="p-2 rounded-lg bg-[#0c0e13] text-zinc-200 font-mono text-[10.5px] whitespace-pre-wrap break-words max-h-28 overflow-y-auto custom-scrollbar">
                        {proc.outputTail}
                      </pre>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="px-3.5 py-2.5 border-b border-border/50 space-y-2 shrink-0">
            <div className="flex items-center gap-1.5">
              <Server className="size-3.5 text-primary shrink-0" />
              <input
                type="text"
                value={termCwd}
                onChange={(e) => setTermCwd(e.target.value)}
                placeholder="workspace or /root/router"
                className="flex-1 h-7.5 px-2.5 rounded-lg glass-input text-[11px] font-mono text-text-main focus:outline-none"
              />
              {["workspace", "/root", "/root/router"].map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setTermCwd(opt)}
                  className={`hidden sm:inline-flex px-2 h-7 rounded-lg text-[10.5px] font-mono items-center cursor-pointer ${termCwd === opt ? "bg-primary text-white font-semibold" : "glass-pill text-text-muted hover:text-text-main"}`}
                >
                  {opt === "workspace" ? "WS" : opt}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {(termCwd === "workspace" ? ["ls -la", "node --test", "python3 --version"] : ["pm2 list", "df -h /", "free -m"]).map((preset) => (
                <button key={preset} type="button" onClick={() => runTerminalCommand(preset)} disabled={termRunning} className="px-2 py-0.5 rounded-lg glass-pill text-[10.5px] font-mono text-text-muted hover:text-primary cursor-pointer">
                  $ {preset}
                </button>
              ))}
              {termLogs.length > 0 && (
                <button type="button" onClick={() => setTermLogs([])} className="ml-auto px-2 py-0.5 rounded-lg text-[11px] text-text-muted hover:text-rose-500 cursor-pointer">Clear</button>
              )}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-3.5 space-y-3 bg-[#0c0e13] text-zinc-100 font-mono text-xs custom-scrollbar">
            {termLogs.length === 0 ? (
              <div className="py-12 text-center text-zinc-500">
                <Terminal className="size-7 mx-auto mb-2 opacity-60" />
                <p>Shell ready in <span className="text-zinc-300">{termCwd}</span></p>
              </div>
            ) : termLogs.map((entry) => (
              <div key={entry.id} className="space-y-1.5 border-b border-white/10 pb-3 last:border-b-0">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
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
            ))}
            <div ref={termEndRef} />
          </div>

          <form onSubmit={(e) => { e.preventDefault(); runTerminalCommand(termCmd); }} className="p-3 border-t border-border/50 flex items-center gap-2 shrink-0 bg-bg/80">
            <span className="font-mono text-xs text-primary font-bold pl-1">$</span>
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
              placeholder="Run command..."
              className="flex-1 h-9 px-3 rounded-xl glass-input text-xs font-mono text-text-main focus:outline-none"
              disabled={termRunning}
            />
            <button type="submit" disabled={termRunning || !termCmd.trim()} className="size-9 rounded-xl bg-primary text-white inline-flex items-center justify-center cursor-pointer disabled:opacity-45">
              {termRunning ? <Loader2 className="size-4 animate-spin" /> : <Play className="size-4" />}
            </button>
          </form>
        </div>
      )}

      {activeTab === "skills" && (
        <div className="flex-1 flex flex-col min-h-0">
          <div className="p-3.5 border-b border-border/45 space-y-2.5 shrink-0">
            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex items-center rounded-xl glass-pill p-0.5">
                {["all", "chat", "agent", "custom"].map((sf) => (
                  <button
                    key={sf}
                    type="button"
                    onClick={() => setSkillFilter(sf)}
                    className={`px-2.5 py-1 rounded-lg text-[10.5px] font-semibold capitalize cursor-pointer ${skillFilter === sf ? "bg-primary text-white" : "text-text-muted hover:text-text-main"}`}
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
                className={`inline-flex items-center gap-1 h-8 px-3 rounded-xl text-xs font-semibold cursor-pointer ${editingSkill ? "bg-primary text-white" : "bg-primary/12 text-primary border border-primary/25"}`}
              >
                <Plus className="size-3.5" /><span>Install</span>
              </button>
            </div>

            {editingSkill && (
              <form onSubmit={handleInstallOrUpdateSkill} className="rounded-2xl glass-subcard p-3 space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <input type="text" value={skillSlug} onChange={(e) => setSkillSlug(e.target.value)} placeholder="slug (e.g. sql-pro)" className="h-8.5 px-2.5 rounded-xl glass-input text-xs font-mono text-text-main focus:outline-none" />
                  <input type="text" value={skillName} onChange={(e) => setSkillName(e.target.value)} placeholder="Display Name" className="h-8.5 px-2.5 rounded-xl glass-input text-xs text-text-main focus:outline-none" />
                </div>
                <input type="url" value={skillUrl} onChange={(e) => setSkillUrl(e.target.value)} placeholder="Or raw SKILL.md URL (optional)" className="w-full h-8.5 px-2.5 rounded-xl glass-input text-xs font-mono text-text-main focus:outline-none" />
                <input type="text" value={skillDesc} onChange={(e) => setSkillDesc(e.target.value)} placeholder="Short description" className="w-full h-8.5 px-2.5 rounded-xl glass-input text-xs text-text-main focus:outline-none" />
                <textarea value={skillBody} onChange={(e) => setSkillBody(e.target.value)} placeholder="SKILL.md instructions..." rows={4} className="w-full p-2.5 rounded-xl glass-input text-xs font-mono text-text-main resize-none focus:outline-none" />
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={() => setEditingSkill(false)} className="h-8 px-3 rounded-xl glass-pill text-xs text-text-muted cursor-pointer">Cancel</button>
                  <button type="submit" disabled={busy || (!skillUrl.trim() && !skillBody.trim())} className="h-8 px-3.5 rounded-xl bg-primary text-white text-xs font-semibold cursor-pointer disabled:opacity-50">Save Skill</button>
                </div>
              </form>
            )}

            <div className="relative">
              <Search className="size-3.5 text-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input type="text" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search skills..." className="w-full h-8.5 pl-8.5 pr-3 rounded-xl glass-input text-xs text-text-main focus:outline-none" />
            </div>
            {error && <p className="text-xs text-rose-500 bg-rose-500/10 border border-rose-500/20 rounded-xl px-3 py-2">{error}</p>}
          </div>

          <div className="flex-1 overflow-y-auto p-3.5 space-y-2 custom-scrollbar">
            {filteredSkills.map((skill) => {
              const chatReady = !Array.isArray(skill.modes) || skill.modes.includes("chat");
              return (
                <div key={skill.slug} className="rounded-2xl glass-subcard p-3 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <code className="text-xs font-mono font-bold text-primary">/{skill.slug}</code>
                        <span className="text-xs font-semibold text-text-main truncate">{skill.name}</span>
                        <span className={`px-1.5 py-0.5 rounded-md text-[9.5px] font-semibold ${chatReady ? "bg-sky-500/12 text-sky-600 dark:text-sky-400" : "bg-amber-500/12 text-amber-600 dark:text-amber-400"}`}>
                          {chatReady ? "Chat + Agent" : "Agent"}
                        </span>
                        {!skill.builtin && <span className="px-1.5 py-0.5 rounded-md bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 text-[9.5px] font-semibold">Custom</span>}
                      </div>
                      <p className="text-[11px] text-text-muted mt-1 leading-relaxed">{skill.description}</p>
                    </div>
                  </div>
                  <div className="flex items-center justify-end gap-1.5">
                    <button type="button" onClick={() => handlePreviewSkill(skill)} className="inline-flex items-center gap-1 h-7 px-2 rounded-lg glass-pill text-[11px] text-text-muted hover:text-text-main cursor-pointer">
                      <Eye className="size-3" /><span>Read</span>
                    </button>
                    {!skill.builtin && (
                      <button type="button" onClick={() => handleStartEditSkill(skill)} className="inline-flex items-center gap-1 h-7 px-2 rounded-lg glass-pill text-[11px] text-text-muted hover:text-text-main cursor-pointer">
                        <Pencil className="size-3" /><span>Edit</span>
                      </button>
                    )}
                    <button type="button" onClick={() => { onInvokeSkill?.(skill); }} className="inline-flex items-center gap-1 h-7 px-2.5 rounded-lg bg-primary/12 text-primary hover:bg-primary/20 text-[11px] font-semibold cursor-pointer">
                      <span>Use /{skill.slug}</span>
                    </button>
                    {!skill.builtin && (
                      <button type="button" onClick={() => handleDeleteSkill(skill.slug)} disabled={busy} className="size-7 rounded-lg bg-rose-500/10 text-rose-500 hover:bg-rose-500/20 inline-flex items-center justify-center cursor-pointer"><Trash2 className="size-3" /></button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {activeTab === "memory" && (
        <div className="flex-1 flex flex-col min-h-0">
          <div className="p-3.5 border-b border-border/45 space-y-2.5 shrink-0">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] text-text-muted">Auto-injected across sessions ({Math.min(12, memories.length)}/{memories.length} active)</p>
              <button
                type="button"
                onClick={() => {
                  setMemKey("");
                  setMemContent("");
                  setMemTags("");
                  setEditingMem((v) => !v);
                }}
                className={`inline-flex items-center gap-1 h-8 px-3 rounded-xl text-xs font-semibold cursor-pointer ${editingMem ? "bg-primary text-white" : "bg-primary/12 text-primary border border-primary/25"}`}
              >
                <Plus className="size-3.5" /><span>Add</span>
              </button>
            </div>

            {editingMem && (
              <form onSubmit={handleSaveMemory} className="rounded-2xl glass-subcard p-3 space-y-2">
                <input type="text" value={memKey} onChange={(e) => setMemKey(e.target.value)} placeholder="Key (e.g. coding-style, server-note)" className="w-full h-8.5 px-2.5 rounded-xl glass-input text-xs font-mono text-text-main focus:outline-none" />
                <textarea value={memContent} onChange={(e) => setMemContent(e.target.value)} placeholder="Fact or preference to remember..." rows={3} className="w-full p-2.5 rounded-xl glass-input text-xs text-text-main resize-none focus:outline-none" required />
                <input type="text" value={memTags} onChange={(e) => setMemTags(e.target.value)} placeholder="Tags (comma separated)" className="w-full h-8.5 px-2.5 rounded-xl glass-input text-xs text-text-main focus:outline-none" />
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={() => setEditingMem(false)} className="h-8 px-3 rounded-xl glass-pill text-xs text-text-muted cursor-pointer">Cancel</button>
                  <button type="submit" disabled={busy || !memContent.trim()} className="h-8 px-3.5 rounded-xl bg-primary text-white text-xs font-semibold cursor-pointer disabled:opacity-50">Save</button>
                </div>
              </form>
            )}

            <div className="relative">
              <Search className="size-3.5 text-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input type="text" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search memories..." className="w-full h-8.5 pl-8.5 pr-3 rounded-xl glass-input text-xs text-text-main focus:outline-none" />
            </div>
            {error && <p className="text-xs text-rose-500 bg-rose-500/10 border border-rose-500/20 rounded-xl px-3 py-2">{error}</p>}
          </div>

          <div className="flex-1 overflow-y-auto p-3.5 space-y-2 custom-scrollbar">
            {filteredMemories.length === 0 ? (
              <div className="py-14 px-4 text-center rounded-2xl border border-dashed border-border/60">
                <Brain className="size-8 text-text-muted/45 mx-auto mb-2" />
                <p className="text-xs font-semibold text-text-main">No saved memories yet</p>
                <p className="text-[11px] text-text-muted mt-1">Preferences and durable notes saved here carry into future chats.</p>
              </div>
            ) : filteredMemories.map((mem) => (
              <div key={mem.id} className="rounded-2xl glass-subcard p-3 space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <code className="text-xs font-mono font-bold text-primary truncate">{mem.key}</code>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setMemKey(mem.key || "");
                        setMemContent(mem.content || "");
                        setMemTags(Array.isArray(mem.tags) ? mem.tags.join(", ") : "");
                        setEditingMem(true);
                      }}
                      className="size-6 rounded-lg glass-pill text-text-muted hover:text-text-main inline-flex items-center justify-center cursor-pointer"
                      title="Edit memory"
                    >
                      <Pencil className="size-3" />
                    </button>
                    <button type="button" onClick={() => handleDeleteMemory(mem.id)} disabled={busy} className="size-6 rounded-lg bg-rose-500/10 text-rose-500 hover:bg-rose-500/20 inline-flex items-center justify-center cursor-pointer" title="Delete memory">
                      <Trash2 className="size-3" />
                    </button>
                  </div>
                </div>
                <p className="text-xs text-text-main whitespace-pre-wrap break-words leading-relaxed">{mem.content}</p>
                {mem.tags?.length > 0 && (
                  <div className="flex flex-wrap gap-1 pt-0.5">
                    {mem.tags.map((tag) => <span key={tag} className="px-1.5 py-0.5 rounded-md bg-black/[0.05] dark:bg-white/[0.08] text-[10px] font-mono text-text-muted">#{tag}</span>)}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </aside>
  );
}
