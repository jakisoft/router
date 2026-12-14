"use client";

import { useRef, useState } from "react";
import {
  X,
  FolderOpen,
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
  Search,
  Paperclip,
} from "lucide-react";

function formatBytes(bytes = 0) {
  const n = Number(bytes || 0);
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

function getIcon(file) {
  if (file.kind === "image") return ImageIcon;
  const ext = String(file.ext || "").toLowerCase();
  if (["csv", "tsv"].includes(ext)) return FileSpreadsheet;
  if (["js", "ts", "tsx", "jsx", "py", "json", "html", "css", "sql", "sh", "yaml", "yml"].includes(ext)) return FileCode;
  return FileText;
}

export default function WorkspaceDrawer({
  isOpen,
  sessionId,
  files = [],
  loading = false,
  onClose,
  onRefresh,
  onPreview,
  onAttachToChat,
}) {
  const [search, setSearch] = useState("");
  const [creating, setCreating] = useState(false);
  const [newPath, setNewPath] = useState("");
  const [newContent, setNewContent] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const uploadInputRef = useRef(null);

  if (!isOpen) return null;

  const filtered = files.filter((f) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return f.name.toLowerCase().includes(q) || f.path.toLowerCase().includes(q);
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

  const handleDelete = async (file) => {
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

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/35 backdrop-blur-xs fade-in"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md h-full flex flex-col glass-modal border-l border-border/60 rounded-none sm:rounded-l-3xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3.5 border-b border-border/60 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="size-8 rounded-xl bg-primary/12 text-primary flex items-center justify-center shrink-0">
              <FolderOpen className="size-4" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-text-main truncate">Agent Workspace</p>
              <p className="text-[11px] font-mono text-text-muted">
                {files.length} {files.length === 1 ? "file" : "files"} · {formatBytes(totalSize)}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onRefresh}
              disabled={loading || busy}
              className="size-8 rounded-xl glass-pill text-text-muted hover:text-text-main flex items-center justify-center cursor-pointer"
              title="Refresh files"
            >
              <RefreshCw className={`size-3.5 ${loading ? "animate-spin" : ""}`} />
            </button>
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

        <div className="p-3.5 border-b border-border/50 space-y-2.5 shrink-0">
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
                placeholder="notes.md or report.json"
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
                <button
                  type="button"
                  onClick={() => setCreating(false)}
                  className="h-8 px-3 rounded-xl glass-pill text-xs text-text-muted hover:text-text-main cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy || !newPath.trim()}
                  className="h-8 px-3.5 rounded-xl bg-primary text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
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

          {error && (
            <p className="text-xs text-rose-500 bg-rose-500/10 border border-rose-500/20 rounded-xl px-3 py-2">{error}</p>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-3.5 space-y-2 custom-scrollbar">
          {filtered.length === 0 ? (
            <div className="py-14 px-4 text-center rounded-2xl border border-dashed border-border/60">
              <FolderOpen className="size-8 text-text-muted/50 mx-auto mb-2" />
              <p className="text-xs font-semibold text-text-main">Workspace is empty</p>
              <p className="text-[11px] text-text-muted mt-1 leading-relaxed">
                Upload files here or ask the Agent to create reports, CSVs, code, or SVG visuals.
              </p>
            </div>
          ) : (
            filtered.map((file) => {
              const Icon = getIcon(file);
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
                  <button
                    type="button"
                    onClick={() => onPreview?.(file)}
                    className="min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <p className="text-xs font-semibold text-text-main truncate">{file.name}</p>
                    <p className="text-[10px] font-mono text-text-muted uppercase mt-0.5">
                      {(file.ext || "FILE")} · {formatBytes(file.size)}
                    </p>
                  </button>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => onPreview?.(file)}
                      className="size-7 rounded-lg glass-pill text-text-muted hover:text-text-main flex items-center justify-center cursor-pointer"
                      title="Preview"
                    >
                      <Eye className="size-3.5" />
                    </button>
                    {onAttachToChat && (
                      <button
                        type="button"
                        onClick={() => onAttachToChat(file)}
                        className="size-7 rounded-lg glass-pill text-text-muted hover:text-primary flex items-center justify-center cursor-pointer"
                        title="Reference in prompt"
                      >
                        <Paperclip className="size-3.5" />
                      </button>
                    )}
                    <a
                      href={file.downloadUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="size-7 rounded-lg glass-pill text-text-muted hover:text-primary flex items-center justify-center"
                      title="Download"
                    >
                      <Download className="size-3.5" />
                    </a>
                    <button
                      type="button"
                      onClick={() => handleDelete(file)}
                      disabled={busy}
                      className="size-7 rounded-lg bg-rose-500/10 text-rose-500 hover:bg-rose-500/20 flex items-center justify-center cursor-pointer"
                      title="Delete"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
