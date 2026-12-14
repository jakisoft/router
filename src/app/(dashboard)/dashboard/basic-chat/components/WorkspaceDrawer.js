"use client";

import { useEffect, useRef, useState } from "react";
import {
  X,
  FolderOpen,
  Terminal,
  Wand2,
  Upload,
  FilePlus2,
  RefreshCw,
  Eye,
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
  Brain,
  Server,
} from "lucide-react";

function formatBytes(bytes = 0) {
  const n = Number(bytes || 0);
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

function getIcon(file) {
  if (file.kind === "image") return ImageIcon;
  if (file.kind === "audio") return Music;
  if (file.kind === "video") return Film;
  const ext = String(file.ext || "").toLowerCase();
  if (["csv", "tsv"].includes(ext)) return FileSpreadsheet;
  if (["js", "ts", "tsx", "jsx", "py", "json", "html", "css", "sql", "sh", "yaml", "yml"].includes(ext)) return FileCode;
  return FileText;
}

export default function WorkspaceDrawer({
  isOpen,
  initialTab = "files",
  sessionId,
  files = [],
  skills = [],
  memories = [],
  loading = false,
  onClose,
  onRefresh,
  onRefreshSkills,
  onRefreshMemories,
  onPreview,
  onAttachToChat,
  onInvokeSkill,
}) {
  const [tab, setTab] = useState(initialTab);
  const [search, setSearch] = useState("");
  const [creating, setCreating] = useState(false);
  const [newPath, setNewPath] = useState("");
  const [newContent, setNewContent] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const uploadInputRef = useRef(null);

  const [termCmd, setTermCmd] = useState("");
  const [termCwd, setTermCwd] = useState("workspace");
  const [termRunning, setTermRunning] = useState(false);
  const [termLogs, setTermLogs] = useState([]);
  const [cmdHistory, setCmdHistory] = useState([]);
  const [histIdx, setHistIdx] = useState(-1);
  const termEndRef = useRef(null);

  const [installingSkill, setInstallingSkill] = useState(false);
  const [skillSlug, setSkillSlug] = useState("");
  const [skillUrl, setSkillUrl] = useState("");
  const [skillName, setSkillName] = useState("");
  const [skillDesc, setSkillDesc] = useState("");
  const [skillBody, setSkillBody] = useState("");

  const [addingMem, setAddingMem] = useState(false);
  const [memKey, setMemKey] = useState("");
  const [memContent, setMemContent] = useState("");
  const [memTags, setMemTags] = useState("");

  useEffect(() => {
    if (isOpen && initialTab) setTab(initialTab);
  }, [isOpen, initialTab]);

  useEffect(() => {
    termEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [termLogs.length]);

  if (!isOpen) return null;

  const filteredFiles = files.filter((f) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return f.name.toLowerCase().includes(q) || f.path.toLowerCase().includes(q);
  });

  const filteredSkills = skills.filter((s) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return s.slug.toLowerCase().includes(q) || s.name.toLowerCase().includes(q) || (s.description || "").toLowerCase().includes(q);
  });

  const filteredMemories = memories.filter((m) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (m.key || "").toLowerCase().includes(q) || (m.content || "").toLowerCase().includes(q) || (m.tags || []).join(" ").toLowerCase().includes(q);
  });

  const totalSize = files.reduce((sum, f) => sum + Number(f.size || 0), 0);

  const handleUpload = async (event) => {
    const list = Array.from(event.target.files || []);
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
      onRefresh?.();
    } catch (err) {
      setError(err?.message || "Upload failed");
    } finally {
      setBusy(false);
      event.target.value = "";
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
        body: JSON.stringify({
          sessionId: sessionId || "default",
          path: trimmed,
          content: newContent,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to create file");
      setNewPath("");
      setNewContent("");
      setCreating(false);
      onRefresh?.();
    } catch (err) {
      setError(err?.message || "Create failed");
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
      onRefresh?.();
    } catch (err) {
      setError(err?.message || "Delete failed");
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
    setTermLogs((prev) => [...prev, { id, command, running: true }]);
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
      onRefresh?.();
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

  const handleInstallSkill = async (e) => {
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
      if (!res.ok) throw new Error(data.error || "Failed to install skill");
      setSkillSlug("");
      setSkillUrl("");
      setSkillName("");
      setSkillDesc("");
      setSkillBody("");
      setInstallingSkill(false);
      onRefreshSkills?.();
    } catch (err) {
      setError(err?.message || "Skill install failed");
    } finally {
      setBusy(false);
    }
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

  const handlePreviewSkill = async (skill) => {
    try {
      const res = await fetch(`/api/dashboard/chat/skills?slug=${encodeURIComponent(skill.slug)}`, { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (data.skill) {
        onPreview?.({
          name: `${data.skill.slug}/SKILL.md`,
          ext: "md",
          kind: "document",
          previewText: data.skill.content || "",
        });
      }
    } catch {}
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
      setAddingMem(false);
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

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-xs fade-in"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg h-full flex flex-col glass-menu border-l border-border/60 rounded-none sm:rounded-l-3xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3 border-b border-border/60 flex items-center justify-between gap-2 shrink-0">
          <div className="inline-flex items-center rounded-xl glass-pill p-1 gap-0.5">
            <button
              type="button"
              onClick={() => { setTab("files"); setSearch(""); setError(""); }}
              className={`inline-flex items-center gap-1.5 h-8 px-3 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                tab === "files" ? "bg-primary text-white shadow-xs" : "text-text-muted hover:text-text-main"
              }`}
            >
              <FolderOpen className="size-3.5" />
              <span>Files</span>
              <span className="text-[10px] font-mono opacity-80">{files.length}</span>
            </button>
            <button
              type="button"
              onClick={() => { setTab("terminal"); setError(""); }}
              className={`inline-flex items-center gap-1.5 h-8 px-3 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                tab === "terminal" ? "bg-primary text-white shadow-xs" : "text-text-muted hover:text-text-main"
              }`}
            >
              <Terminal className="size-3.5" />
              <span>Terminal</span>
            </button>
            <button
              type="button"
              onClick={() => { setTab("skills"); setSearch(""); setError(""); onRefreshSkills?.(); }}
              className={`inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                tab === "skills" ? "bg-primary text-white shadow-xs" : "text-text-muted hover:text-text-main"
              }`}
            >
              <Wand2 className="size-3.5" />
              <span className="hidden sm:inline">Skills</span>
              <span className="text-[10px] font-mono opacity-80">{skills.length}</span>
            </button>
            <button
              type="button"
              onClick={() => { setTab("memory"); setSearch(""); setError(""); onRefreshMemories?.(); }}
              className={`inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                tab === "memory" ? "bg-primary text-white shadow-xs" : "text-text-muted hover:text-text-main"
              }`}
            >
              <Brain className="size-3.5" />
              <span className="hidden sm:inline">Memory</span>
              <span className="text-[10px] font-mono opacity-80">{memories.length}</span>
            </button>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {tab === "files" && (
              <button
                type="button"
                onClick={onRefresh}
                disabled={loading || busy}
                className="size-8 rounded-xl glass-pill text-text-muted hover:text-text-main flex items-center justify-center cursor-pointer"
                title="Refresh files"
              >
                <RefreshCw className={`size-3.5 ${loading ? "animate-spin" : ""}`} />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="size-8 rounded-xl glass-pill text-text-muted hover:text-text-main flex items-center justify-center cursor-pointer"
              aria-label="Close workspace"
            >
              <X className="size-4" />
            </button>
          </div>
        </div>

        {tab === "files" && (
          <>
            <div className="p-3.5 border-b border-border/50 space-y-2.5 shrink-0">
              <div className="flex items-center justify-between text-[11px] font-mono text-text-muted px-0.5">
                <span>Workspace · {files.length} files</span>
                <span>{formatBytes(totalSize)}</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => uploadInputRef.current?.click()}
                  disabled={busy}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-xl bg-primary/12 border border-primary/25 text-primary hover:bg-primary/20 text-xs font-semibold transition-colors cursor-pointer"
                >
                  <Upload className="size-3.5" />
                  <span>Upload</span>
                </button>
                <input ref={uploadInputRef} type="file" multiple className="hidden" onChange={handleUpload} />
                <button
                  type="button"
                  onClick={() => setCreating((v) => !v)}
                  className={`flex-1 inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                    creating
                      ? "border-primary/40 bg-primary text-white"
                      : "glass-pill text-text-main hover:border-primary/35"
                  }`}
                >
                  <FilePlus2 className="size-3.5" />
                  <span>New File</span>
                </button>
              </div>

              {creating && (
                <form onSubmit={handleCreateFile} className="rounded-2xl glass-subcard p-3 space-y-2.5">
                  <input
                    type="text"
                    value={newPath}
                    onChange={(e) => setNewPath(e.target.value)}
                    placeholder="app.js, index.html, or notes.md"
                    className="w-full h-9 px-3 rounded-xl glass-input text-xs font-mono text-text-main focus:outline-none"
                    required
                  />
                  <textarea
                    value={newContent}
                    onChange={(e) => setNewContent(e.target.value)}
                    placeholder="File contents..."
                    rows={4}
                    className="w-full p-2.5 rounded-xl glass-input text-xs font-mono text-text-main resize-none focus:outline-none"
                  />
                  <div className="flex items-center justify-end gap-2">
                    <button type="button" onClick={() => setCreating(false)} className="h-8 px-3 rounded-xl glass-pill text-xs text-text-muted cursor-pointer">
                      Cancel
                    </button>
                    <button type="submit" disabled={busy || !newPath.trim()} className="h-8 px-3.5 rounded-xl bg-primary text-white text-xs font-semibold cursor-pointer disabled:opacity-50">
                      Save
                    </button>
                  </div>
                </form>
              )}

              <div className="relative">
                <Search className="size-3.5 text-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Filter workspace files..."
                  className="w-full h-9 pl-9 pr-3 rounded-xl glass-input text-xs text-text-main placeholder:text-text-muted/65 focus:outline-none"
                />
              </div>

              {error && <p className="text-xs text-rose-500 bg-rose-500/10 border border-rose-500/20 rounded-xl px-3 py-2">{error}</p>}
            </div>

            <div className="flex-1 overflow-y-auto p-3.5 space-y-2 custom-scrollbar">
              {filteredFiles.length === 0 ? (
                <div className="py-14 px-4 text-center rounded-2xl border border-dashed border-border/60">
                  <FolderOpen className="size-8 text-text-muted/50 mx-auto mb-2" />
                  <p className="text-xs font-semibold text-text-main">Workspace is empty</p>
                  <p className="text-[11px] text-text-muted mt-1 leading-relaxed">
                    Upload files or ask the Agent to build code, run tests, or create docs, SVG, audio & video.
                  </p>
                </div>
              ) : filteredFiles.map((file) => {
                const Icon = getIcon(file);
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
      setAddingMem(false);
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

  return (
                  <div
                    key={file.path}
                    className="flex items-center gap-3 rounded-2xl glass-subcard p-2.5 hover:border-primary/35 transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => onPreview?.(file)}
                      className="size-11 rounded-xl overflow-hidden bg-primary/10 text-primary flex items-center justify-center shrink-0 cursor-pointer"
                      title="Preview"
                    >
                      {file.kind === "image" ? (
                        <img src={file.url} alt={file.name} className="size-full object-cover" loading="lazy" />
                      ) : (
                        <Icon className="size-5" />
                      )}
                    </button>
                    <button type="button" onClick={() => onPreview?.(file)} className="min-w-0 flex-1 text-left cursor-pointer">
                      <p className="text-xs font-semibold text-text-main truncate">{file.name}</p>
                      <p className="text-[10px] font-mono text-text-muted uppercase mt-0.5">
                        {(file.ext || file.kind)} · {formatBytes(file.size)}
                      </p>
                    </button>
                    <div className="flex items-center gap-1 shrink-0">
                      <button type="button" onClick={() => onPreview?.(file)} className="size-7 rounded-lg glass-pill text-text-muted hover:text-text-main flex items-center justify-center cursor-pointer" title="Preview">
                        <Eye className="size-3.5" />
                      </button>
                      {onAttachToChat && (
                        <button type="button" onClick={() => onAttachToChat(file)} className="size-7 rounded-lg glass-pill text-text-muted hover:text-primary flex items-center justify-center cursor-pointer" title="Reference in prompt">
                          <Paperclip className="size-3.5" />
                        </button>
                      )}
                      <a href={file.downloadUrl} target="_blank" rel="noreferrer" className="size-7 rounded-lg glass-pill text-text-muted hover:text-primary flex items-center justify-center" title="Download">
                        <Download className="size-3.5" />
                      </a>
                      <button type="button" onClick={() => handleDeleteFile(file)} disabled={busy} className="size-7 rounded-lg bg-rose-500/10 text-rose-500 hover:bg-rose-500/20 flex items-center justify-center cursor-pointer" title="Delete">
                        <Trash2 className="size-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}

        {tab === "terminal" && (
          <div className="flex-1 flex flex-col min-h-0">
            <div className="px-3.5 py-2.5 border-b border-border/50 space-y-2 shrink-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-text-muted">
                  <Server className="size-3 text-primary" />
                  CWD:
                </span>
                {[
                  { label: "Workspace", value: "workspace" },
                  { label: "VPS /root", value: "/root" },
                  { label: "/root/router", value: "/root/router" },
                ].map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setTermCwd(opt.value)}
                    className={`px-2 py-0.5 rounded-lg text-[11px] font-mono transition-colors cursor-pointer ${
                      termCwd === opt.value
                        ? "bg-primary text-white font-semibold"
                        : "glass-pill text-text-muted hover:text-text-main"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {(termCwd === "workspace"
                  ? ["ls -la", "node --test", "python3 --version"]
                  : ["pm2 list", "df -h /", "free -m", "ls -la"]
                ).map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => runTerminalCommand(preset)}
                    disabled={termRunning}
                    className="px-2.5 py-1 rounded-lg glass-pill text-[11px] font-mono text-text-muted hover:text-primary hover:border-primary/35 transition-colors cursor-pointer"
                  >
                    $ {preset}
                  </button>
                ))}
                {termLogs.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setTermLogs([])}
                    className="ml-auto px-2 py-1 rounded-lg text-[11px] text-text-muted hover:text-rose-500 cursor-pointer"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-3.5 space-y-3 bg-[#0c0e13] text-zinc-100 font-mono text-xs custom-scrollbar">
              {termLogs.length === 0 ? (
                <div className="py-12 text-center text-zinc-500">
                  <Terminal className="size-7 mx-auto mb-2 opacity-60" />
                  <p>Workspace shell ready.</p>
                  <p className="text-[11px] mt-1">Run node, python3, npm test, ffmpeg, or inspect files.</p>
                </div>
              ) : termLogs.map((entry) => (
                <div key={entry.id} className="space-y-1.5 border-b border-white/10 pb-3 last:border-b-0">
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
                      {typeof entry.durationMs === "number" && (
                        <span className="text-[10px] text-zinc-500">{entry.durationMs}ms</span>
                      )}
                    </div>
                  </div>
                  {entry.stdout && (
                    <pre className="whitespace-pre-wrap break-words text-zinc-200 leading-5 pl-3">{entry.stdout}</pre>
                  )}
                  {entry.stderr && (
                    <pre className="whitespace-pre-wrap break-words text-rose-400 leading-5 pl-3">{entry.stderr}</pre>
                  )}
                </div>
              ))}
              <div ref={termEndRef} />
            </div>

            <form
              onSubmit={(e) => { e.preventDefault(); runTerminalCommand(termCmd); }}
              className="p-3 border-t border-border/50 flex items-center gap-2 shrink-0 bg-bg/80"
            >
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
                placeholder="Enter shell command..."
                className="flex-1 h-9 px-3 rounded-xl glass-input text-xs font-mono text-text-main focus:outline-none"
                disabled={termRunning}
              />
              <button
                type="submit"
                disabled={termRunning || !termCmd.trim()}
                className="size-9 rounded-xl bg-primary text-white inline-flex items-center justify-center cursor-pointer disabled:opacity-45"
                title="Run command"
              >
                {termRunning ? <Loader2 className="size-4 animate-spin" /> : <Play className="size-4" />}
              </button>
            </form>
          </div>
        )}

        {tab === "skills" && (
          <>
            <div className="p-3.5 border-b border-border/50 space-y-2.5 shrink-0">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs text-text-muted">Invoke any skill in chat via <code className="font-mono text-primary">/slug</code></p>
                <button
                  type="button"
                  onClick={() => setInstallingSkill((v) => !v)}
                  className={`inline-flex items-center gap-1.5 h-8 px-3 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                    installingSkill ? "bg-primary text-white" : "bg-primary/12 text-primary border border-primary/25 hover:bg-primary/20"
                  }`}
                >
                  <Plus className="size-3.5" />
                  <span>Install Skill</span>
                </button>
              </div>

              {installingSkill && (
                <form onSubmit={handleInstallSkill} className="rounded-2xl glass-subcard p-3 space-y-2">
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={skillSlug}
                      onChange={(e) => setSkillSlug(e.target.value)}
                      placeholder="slug (e.g. sql-pro)"
                      className="h-9 px-3 rounded-xl glass-input text-xs font-mono text-text-main focus:outline-none"
                    />
                    <input
                      type="text"
                      value={skillName}
                      onChange={(e) => setSkillName(e.target.value)}
                      placeholder="Display Name"
                      className="h-9 px-3 rounded-xl glass-input text-xs text-text-main focus:outline-none"
                    />
                  </div>
                  <input
                    type="url"
                    value={skillUrl}
                    onChange={(e) => setSkillUrl(e.target.value)}
                    placeholder="Install from raw SKILL.md URL (optional)"
                    className="w-full h-9 px-3 rounded-xl glass-input text-xs font-mono text-text-main focus:outline-none"
                  />
                  <input
                    type="text"
                    value={skillDesc}
                    onChange={(e) => setSkillDesc(e.target.value)}
                    placeholder="Short description"
                    className="w-full h-9 px-3 rounded-xl glass-input text-xs text-text-main focus:outline-none"
                  />
                  <textarea
                    value={skillBody}
                    onChange={(e) => setSkillBody(e.target.value)}
                    placeholder="Or write custom SKILL.md instructions here..."
                    rows={4}
                    className="w-full p-2.5 rounded-xl glass-input text-xs font-mono text-text-main resize-none focus:outline-none"
                  />
                  <div className="flex justify-end gap-2">
                    <button type="button" onClick={() => setInstallingSkill(false)} className="h-8 px-3 rounded-xl glass-pill text-xs text-text-muted cursor-pointer">
                      Cancel
                    </button>
                    <button type="submit" disabled={busy || (!skillUrl.trim() && !skillBody.trim())} className="h-8 px-3.5 rounded-xl bg-primary text-white text-xs font-semibold cursor-pointer disabled:opacity-50">
                      Install
                    </button>
                  </div>
                </form>
              )}

              <div className="relative">
                <Search className="size-3.5 text-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search installed skills..."
                  className="w-full h-9 pl-9 pr-3 rounded-xl glass-input text-xs text-text-main placeholder:text-text-muted/65 focus:outline-none"
                />
              </div>

              {error && <p className="text-xs text-rose-500 bg-rose-500/10 border border-rose-500/20 rounded-xl px-3 py-2">{error}</p>}
            </div>

            <div className="flex-1 overflow-y-auto p-3.5 space-y-2 custom-scrollbar">
              {filteredSkills.map((skill) => (
                <div key={skill.slug} className="rounded-2xl glass-subcard p-3 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <code className="text-xs font-mono font-bold text-primary">/{skill.slug}</code>
                        <span className="text-xs font-semibold text-text-main truncate">{skill.name}</span>
                        {!skill.builtin && (
                          <span className="px-1.5 py-0.5 rounded-md bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 text-[10px] font-semibold">
                            Custom
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-text-muted mt-1 leading-relaxed">{skill.description}</p>
                    </div>
                  </div>
                  <div className="flex items-center justify-end gap-1.5 pt-1">
                    <button
                      type="button"
                      onClick={() => handlePreviewSkill(skill)}
                      className="inline-flex items-center gap-1 h-7 px-2.5 rounded-lg glass-pill text-[11px] text-text-muted hover:text-text-main cursor-pointer"
                    >
                      <Eye className="size-3" />
                      <span>Read</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onInvokeSkill?.(skill);
                        onClose?.();
                      }}
                      className="inline-flex items-center gap-1 h-7 px-2.5 rounded-lg bg-primary/12 text-primary hover:bg-primary/20 text-[11px] font-semibold cursor-pointer"
                    >
                      <span>Use /{skill.slug}</span>
                    </button>
                    {!skill.builtin && (
                      <button
                        type="button"
                        onClick={() => handleDeleteSkill(skill.slug)}
                        disabled={busy}
                        className="size-7 rounded-lg bg-rose-500/10 text-rose-500 hover:bg-rose-500/20 flex items-center justify-center cursor-pointer"
                        title="Uninstall skill"
                      >
                        <Trash2 className="size-3" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </>
        )}

        {tab === "memory" && (
          <>
            <div className="p-3.5 border-b border-border/50 space-y-2.5 shrink-0">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs text-text-muted">Persistent memory shared across agent sessions</p>
                <button
                  type="button"
                  onClick={() => setAddingMem((v) => !v)}
                  className={`inline-flex items-center gap-1.5 h-8 px-3 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                    addingMem ? "bg-primary text-white" : "bg-primary/12 text-primary border border-primary/25 hover:bg-primary/20"
                  }`}
                >
                  <Plus className="size-3.5" />
                  <span>Add Memory</span>
                </button>
              </div>

              {addingMem && (
                <form onSubmit={handleSaveMemory} className="rounded-2xl glass-subcard p-3 space-y-2">
                  <input
                    type="text"
                    value={memKey}
                    onChange={(e) => setMemKey(e.target.value)}
                    placeholder="Key (e.g. vps-setup, coding-style)"
                    className="w-full h-9 px-3 rounded-xl glass-input text-xs font-mono text-text-main focus:outline-none"
                  />
                  <textarea
                    value={memContent}
                    onChange={(e) => setMemContent(e.target.value)}
                    placeholder="Fact, preference, or server note the Agent should remember..."
                    rows={3}
                    className="w-full p-2.5 rounded-xl glass-input text-xs text-text-main resize-none focus:outline-none"
                    required
                  />
                  <input
                    type="text"
                    value={memTags}
                    onChange={(e) => setMemTags(e.target.value)}
                    placeholder="Tags (comma separated, optional)"
                    className="w-full h-9 px-3 rounded-xl glass-input text-xs text-text-main focus:outline-none"
                  />
                  <div className="flex justify-end gap-2">
                    <button type="button" onClick={() => setAddingMem(false)} className="h-8 px-3 rounded-xl glass-pill text-xs text-text-muted cursor-pointer">
                      Cancel
                    </button>
                    <button type="submit" disabled={busy || !memContent.trim()} className="h-8 px-3.5 rounded-xl bg-primary text-white text-xs font-semibold cursor-pointer disabled:opacity-50">
                      Save
                    </button>
                  </div>
                </form>
              )}

              <div className="relative">
                <Search className="size-3.5 text-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search memories..."
                  className="w-full h-9 pl-9 pr-3 rounded-xl glass-input text-xs text-text-main placeholder:text-text-muted/65 focus:outline-none"
                />
              </div>

              {error && <p className="text-xs text-rose-500 bg-rose-500/10 border border-rose-500/20 rounded-xl px-3 py-2">{error}</p>}
            </div>

            <div className="flex-1 overflow-y-auto p-3.5 space-y-2 custom-scrollbar">
              {filteredMemories.length === 0 ? (
                <div className="py-14 px-4 text-center rounded-2xl border border-dashed border-border/60">
                  <Brain className="size-8 text-text-muted/50 mx-auto mb-2" />
                  <p className="text-xs font-semibold text-text-main">No saved memories yet</p>
                  <p className="text-[11px] text-text-muted mt-1 leading-relaxed">
                    Add server facts or ask the Agent to remember preferences across sessions.
                  </p>
                </div>
              ) : filteredMemories.map((mem) => (
                <div key={mem.id} className="rounded-2xl glass-subcard p-3 space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <code className="text-xs font-mono font-bold text-primary truncate">{mem.key}</code>
                    <button
                      type="button"
                      onClick={() => handleDeleteMemory(mem.id)}
                      disabled={busy}
                      className="size-6 rounded-lg bg-rose-500/10 text-rose-500 hover:bg-rose-500/20 flex items-center justify-center shrink-0 cursor-pointer"
                      title="Delete memory"
                    >
                      <Trash2 className="size-3" />
                    </button>
                  </div>
                  <p className="text-xs text-text-main whitespace-pre-wrap break-words leading-relaxed">{mem.content}</p>
                  {mem.tags?.length > 0 && (
                    <div className="flex flex-wrap gap-1 pt-1">
                      {mem.tags.map((tag) => (
                        <span key={tag} className="px-1.5 py-0.5 rounded-md bg-black/[0.05] dark:bg-white/[0.08] text-[10px] font-mono text-text-muted">
                          #{tag}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
