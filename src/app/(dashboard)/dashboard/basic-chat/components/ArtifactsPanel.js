"use client";

import { useEffect, useMemo, useState } from "react";
import {
  X,
  Download,
  Copy,
  Check,
  Eye,
  Code2,
  Maximize2,
  FileText,
  Film,
  Music,
  Image as ImageIcon,
  Layers,
  Loader2,
  Archive,
  ChevronDown,
} from "lucide-react";
import MarkdownContent, { CustomCodeBlock } from "./MarkdownContent";

function formatBytes(bytes = 0) {
  const n = Number(bytes || 0);
  if (!n) return "";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

function parseCsvRows(text) {
  const lines = String(text || "").split(/\r?\n/).filter((l) => l.trim());
  return lines.slice(0, 250).map((line) => line.split(",").map((c) => c.trim().replace(/^"|"$/g, "")));
}

export default function ArtifactsPanel({
  artifact,
  allArtifacts = [],
  sessionId = "",
  onSelectArtifact,
  onExpandModal,
  onClose,
}) {
  const [loadedText, setLoadedText] = useState(null);
  const [loading, setLoading] = useState(false);
  const [viewMode, setViewMode] = useState("rendered");
  const [copied, setCopied] = useState(false);
  const [switcherOpen, setSwitcherOpen] = useState(false);

  const ext = String(artifact?.ext || "").toLowerCase();
  const isImage = artifact?.kind === "image" || ["png", "jpg", "jpeg", "webp", "gif", "avif"].includes(ext);
  const isAudio = artifact?.kind === "audio" || ["mp3", "wav", "ogg", "m4a", "aac", "flac", "opus"].includes(ext);
  const isVideo = artifact?.kind === "video" || ["mp4", "webm", "mov", "mkv"].includes(ext);
  const isSvg = ext === "svg";
  const isMarkdown = ext === "md" || ext === "markdown";
  const isHtml = ext === "html" || ext === "htm";
  const isMermaid = ext === "mermaid" || ext === "mmd";
  const isCsv = ext === "csv" || ext === "tsv";
  const isPdf = ext === "pdf";

  useEffect(() => {
    setViewMode("rendered");
    setCopied(false);
    setSwitcherOpen(false);
    if (!artifact) {
      setLoadedText(null);
      return;
    }
    const inlineText = artifact.previewText ?? artifact.extractedText ?? null;
    if (inlineText !== null && inlineText !== undefined) {
      setLoadedText(inlineText);
      return;
    }
    if (artifact.url && !isImage && !isAudio && !isVideo && !isPdf) {
      let cancelled = false;
      setLoading(true);
      fetch(`${artifact.url}&format=json`, { cache: "no-store" })
        .then((r) => r.json())
        .then((d) => {
          if (!cancelled) setLoadedText(d?.text ?? "");
        })
        .catch(() => {
          if (!cancelled) setLoadedText("");
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
      return () => { cancelled = true; };
    }
    setLoadedText("");
  }, [artifact, isImage, isAudio, isVideo, isPdf]);

  const csvRows = useMemo(() => (isCsv && loadedText ? parseCsvRows(loadedText) : []), [isCsv, loadedText]);

  if (!artifact) return null;

  const canToggleSource = isMarkdown || isHtml || isCsv || isSvg || isMermaid;
  const mediaSrc = artifact.dataUrl || artifact.url || "";

  const handleCopy = async () => {
    if (!loadedText) return;
    try {
      await navigator.clipboard.writeText(loadedText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {}
  };

  const handleDownload = () => {
    if (artifact.downloadUrl) {
      window.open(artifact.downloadUrl, "_blank", "noopener,noreferrer");
      return;
    }
    if (artifact.dataUrl) {
      const a = document.createElement("a");
      a.href = artifact.dataUrl;
      a.download = artifact.name || "artifact";
      a.click();
      return;
    }
    if (loadedText !== null) {
      const blob = new Blob([loadedText], { type: "text/plain;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = artifact.name || `artifact.${ext || "txt"}`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  };

  const HeaderIcon = isVideo ? Film : isAudio ? Music : isImage ? ImageIcon : FileText;

  return (
    <aside className="fixed inset-0 z-40 lg:static lg:z-10 lg:w-[46%] xl:w-[44%] h-full flex flex-col bg-bg/95 lg:bg-bg/75 backdrop-blur-2xl border-l border-border/50 min-w-0 shrink-0 fade-in">
      <div className="h-14 sm:h-15 px-3.5 sm:px-4 border-b border-border/45 flex items-center justify-between gap-2 shrink-0">
        <div className="relative flex items-center gap-2 min-w-0 flex-1">
          <div className="size-8 rounded-xl bg-primary/14 text-primary flex items-center justify-center shrink-0">
            <HeaderIcon className="size-4" />
          </div>
          <button
            type="button"
            onClick={() => allArtifacts.length > 1 && setSwitcherOpen((v) => !v)}
            className={`min-w-0 flex-1 text-left ${allArtifacts.length > 1 ? "cursor-pointer" : "cursor-default"}`}
          >
            <div className="flex items-center gap-1 min-w-0">
              <p className="text-xs sm:text-sm font-semibold text-text-main truncate">{artifact.title || artifact.name || "Artifact"}</p>
              {allArtifacts.length > 1 && <ChevronDown className="size-3.5 text-text-muted shrink-0" />}
            </div>
            <p className="text-[10px] font-mono text-text-muted uppercase truncate">
              {ext || artifact.kind || "FILE"}
              {artifact.size ? ` · ${formatBytes(artifact.size)}` : ""}
              {allArtifacts.length > 1 ? ` · ${allArtifacts.length} artifacts` : ""}
            </p>
          </button>

          {switcherOpen && allArtifacts.length > 1 && (
            <div className="absolute left-0 top-[calc(100%+8px)] z-30 w-72 max-h-64 overflow-y-auto rounded-2xl glass-menu p-1.5 space-y-1 custom-scrollbar scale-in">
              {allArtifacts.map((item) => {
                const active = (item.path || item.id || item.name) === (artifact.path || artifact.id || artifact.name);
                return (
                  <button
                    key={item.path || item.id || item.name}
                    type="button"
                    onClick={() => { onSelectArtifact?.(item); setSwitcherOpen(false); }}
                    className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-left text-xs transition-colors cursor-pointer ${
                      active ? "bg-primary/12 text-primary font-semibold" : "text-text-main hover:bg-black/[0.05] dark:hover:bg-white/[0.07]"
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
          {canToggleSource && (
            <div className="inline-flex items-center rounded-xl glass-pill p-0.5 mr-0.5">
              <button
                type="button"
                onClick={() => setViewMode("rendered")}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
                  viewMode === "rendered" ? "bg-primary text-white" : "text-text-muted hover:text-text-main"
                }`}
              >
                <Eye className="size-3" />
                <span className="hidden sm:inline">Preview</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode("source")}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
                  viewMode === "source" ? "bg-primary text-white" : "text-text-muted hover:text-text-main"
                }`}
              >
                <Code2 className="size-3" />
                <span className="hidden sm:inline">Code</span>
              </button>
            </div>
          )}

          {loadedText && !isImage && !isAudio && !isVideo && (
            <button
              type="button"
              onClick={handleCopy}
              className="size-8 rounded-xl glass-pill text-text-muted hover:text-text-main inline-flex items-center justify-center cursor-pointer"
              title="Copy content"
            >
              {copied ? <Check className="size-3.5 text-emerald-500" /> : <Copy className="size-3.5" />}
            </button>
          )}

          <button
            type="button"
            onClick={handleDownload}
            className="size-8 rounded-xl glass-pill text-text-muted hover:text-primary inline-flex items-center justify-center cursor-pointer"
            title="Download file"
          >
            <Download className="size-3.5" />
          </button>

          {sessionId && allArtifacts.length > 1 && (
            <a
              href={`/api/dashboard/chat/workspace/archive?sessionId=${encodeURIComponent(sessionId)}`}
              target="_blank"
              rel="noreferrer"
              className="size-8 rounded-xl glass-pill text-text-muted hover:text-primary inline-flex items-center justify-center"
              title="Download all workspace files (.zip)"
            >
              <Archive className="size-3.5" />
            </a>
          )}

          {onExpandModal && (
            <button
              type="button"
              onClick={() => onExpandModal(artifact)}
              className="hidden lg:inline-flex size-8 rounded-xl glass-pill text-text-muted hover:text-text-main items-center justify-center cursor-pointer"
              title="Expand fullscreen"
            >
              <Maximize2 className="size-3.5" />
            </button>
          )}

          <button
            type="button"
            onClick={onClose}
            className="size-8 rounded-xl glass-pill text-text-muted hover:text-text-main inline-flex items-center justify-center cursor-pointer"
            aria-label="Close artifacts panel"
          >
            <X className="size-4" />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4 custom-scrollbar min-h-0">
        {loading ? (
          <div className="py-16 flex items-center justify-center gap-2 text-xs text-text-muted">
            <Loader2 className="size-4 animate-spin text-primary" />
            <span>Loading artifact...</span>
          </div>
        ) : isVideo && mediaSrc ? (
          <div className="flex flex-col items-center gap-3">
            <video src={mediaSrc} controls playsInline className="max-h-[70vh] w-full rounded-2xl bg-black shadow-lg" />
            {artifact.caption && <p className="text-xs text-text-muted text-center">{artifact.caption}</p>}
          </div>
        ) : isAudio && mediaSrc ? (
          <div className="py-12 max-w-md mx-auto flex flex-col items-center gap-4">
            <div className="size-16 rounded-2xl bg-primary/14 text-primary flex items-center justify-center">
              <Music className="size-8" />
            </div>
            <p className="text-sm font-semibold text-text-main text-center">{artifact.name}</p>
            <audio src={mediaSrc} controls className="w-full" />
            {artifact.caption && <p className="text-xs text-text-muted text-center">{artifact.caption}</p>}
          </div>
        ) : isSvg && viewMode === "rendered" ? (
          <div className="flex items-center justify-center min-h-[340px] rounded-2xl bg-white/95 dark:bg-zinc-900/90 p-4 border border-border/50">
            {mediaSrc ? (
              <img src={mediaSrc} alt={artifact.name} className="max-h-[68vh] max-w-full object-contain" />
            ) : (
              <iframe
                title={artifact.name}
                sandbox="allow-scripts"
                srcDoc={`<!doctype html><html><body style="margin:0;display:flex;align-items:center;justify-content:center;min-height:100vh">${loadedText || ""}</body></html>`}
                className="w-full h-[64vh] border-0"
              />
            )}
          </div>
        ) : isImage && mediaSrc ? (
          <div className="flex flex-col items-center gap-3">
            <img src={mediaSrc} alt={artifact.name} className="max-h-[74vh] max-w-full rounded-2xl object-contain shadow-lg" />
            {artifact.caption && <p className="text-xs text-text-muted text-center">{artifact.caption}</p>}
          </div>
        ) : isPdf && mediaSrc ? (
          <iframe src={mediaSrc} title={artifact.name} className="w-full h-[76vh] rounded-2xl border border-border/50 bg-white" />
        ) : isMermaid && viewMode === "rendered" ? (
          <iframe
            title={artifact.name}
            sandbox="allow-scripts"
            srcDoc={`<!doctype html><html><head><script src="https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.min.js"></script><style>body{margin:0;padding:18px;display:flex;justify-content:center;align-items:center;min-height:300px;background:#fff;font-family:system-ui,sans-serif}</style></head><body><div class="mermaid">${String(loadedText || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")}</div><script>mermaid.initialize({startOnLoad:true,theme:'default',securityLevel:'strict'});</script></body></html>`}
            className="w-full h-[72vh] rounded-2xl border border-border/50 bg-white"
          />
        ) : isHtml && viewMode === "rendered" ? (
          <iframe
            title={artifact.title || artifact.name}
            sandbox="allow-scripts"
            srcDoc={loadedText || ""}
            src={!loadedText && artifact.url ? artifact.url : undefined}
            className="w-full h-[76vh] rounded-2xl border border-border/50 bg-white shadow-xs"
          />
        ) : isMarkdown && viewMode === "rendered" ? (
          <div className="rounded-2xl glass-subcard p-4 sm:p-5">
            <MarkdownContent content={loadedText || ""} />
          </div>
        ) : isCsv && viewMode === "rendered" && csvRows.length > 0 ? (
          <div className="overflow-x-auto rounded-2xl border border-border/60 custom-scrollbar">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-black/[0.04] dark:bg-white/[0.05] border-b border-border/60">
                <tr>
                  {csvRows[0].map((col, idx) => (
                    <th key={idx} className="px-3 py-2 font-semibold text-text-main whitespace-nowrap">{col}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border/40">
                {csvRows.slice(1).map((row, rIdx) => (
                  <tr key={rIdx} className="hover:bg-black/[0.02] dark:hover:bg-white/[0.02]">
                    {row.map((val, cIdx) => (
                      <td key={cIdx} className="px-3 py-2 text-text-main whitespace-nowrap">{val}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <CustomCodeBlock code={loadedText || artifact.note || "No previewable content."} lang={ext || "text"} />
        )}
      </div>

      {allArtifacts.length > 1 && (
        <div className="px-3.5 py-2 border-t border-border/45 flex items-center gap-1.5 overflow-x-auto custom-scrollbar shrink-0">
          <Layers className="size-3.5 text-text-muted shrink-0 mr-1" />
          {allArtifacts.map((item) => {
            const active = (item.path || item.id || item.name) === (artifact.path || artifact.id || artifact.name);
            return (
              <button
                key={item.path || item.id || item.name}
                type="button"
                onClick={() => onSelectArtifact?.(item)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                  active ? "bg-primary text-white" : "glass-pill text-text-muted hover:text-text-main"
                }`}
              >
                {item.title || item.name}
              </button>
            );
          })}
        </div>
      )}
    </aside>
  );
}
