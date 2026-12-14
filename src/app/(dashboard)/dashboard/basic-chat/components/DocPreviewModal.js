"use client";

import { useEffect, useMemo, useState } from "react";
import { X, Download, Copy, Check, FileText, Eye, Code2, Loader2, Film, Music } from "lucide-react";
import MarkdownContent, { CustomCodeBlock } from "./MarkdownContent";

function formatBytes(bytes = 0) {
  const n = Number(bytes || 0);
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

function parseCsvRows(text) {
  const lines = String(text || "").split(/\r?\n/).filter((l) => l.trim());
  return lines.slice(0, 200).map((line) => line.split(",").map((c) => c.trim().replace(/^"|"$/g, "")));
}

export default function DocPreviewModal({ doc, onClose }) {
  const [loadedText, setLoadedText] = useState(null);
  const [loading, setLoading] = useState(false);
  const [viewMode, setViewMode] = useState("rendered");
  const [copied, setCopied] = useState(false);

  const ext = String(doc?.ext || "").toLowerCase();
  const isImage = doc?.kind === "image" || ["png", "jpg", "jpeg", "webp", "gif"].includes(ext);
  const isAudio = doc?.kind === "audio" || ["mp3", "wav", "ogg", "m4a", "aac", "flac", "opus"].includes(ext);
  const isVideo = doc?.kind === "video" || ["mp4", "webm", "mov", "mkv"].includes(ext);
  const isSvg = ext === "svg";
  const isMarkdown = ext === "md" || ext === "markdown";
  const isHtml = ext === "html" || ext === "htm";
  const isCsv = ext === "csv" || ext === "tsv";
  const isPdf = ext === "pdf";

  useEffect(() => {
    setViewMode("rendered");
    setCopied(false);
    if (!doc) {
      setLoadedText(null);
      return;
    }
    const inlineText = doc.previewText ?? doc.extractedText ?? null;
    if (inlineText !== null && inlineText !== undefined) {
      setLoadedText(inlineText);
      return;
    }
    if (doc.url && !isImage && !isAudio && !isVideo && !isPdf) {
      let cancelled = false;
      setLoading(true);
      fetch(`${doc.url}&format=json`, { cache: "no-store" })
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
  }, [doc, isImage, isAudio, isVideo, isPdf]);

  const csvRows = useMemo(() => (isCsv && loadedText ? parseCsvRows(loadedText) : []), [isCsv, loadedText]);

  if (!doc) return null;

  const canToggleSource = isMarkdown || isHtml || isCsv || isSvg;
  const mediaSrc = doc.dataUrl || doc.url || "";

  const handleCopy = async () => {
    if (!loadedText) return;
    try {
      await navigator.clipboard.writeText(loadedText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {}
  };

  const handleDownload = () => {
    if (doc.downloadUrl) {
      window.open(doc.downloadUrl, "_blank", "noopener,noreferrer");
      return;
    }
    if (doc.dataUrl) {
      const a = document.createElement("a");
      a.href = doc.dataUrl;
      a.download = doc.name || "attachment";
      a.click();
      return;
    }
    if (loadedText !== null) {
      const blob = new Blob([loadedText], { type: "text/plain;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = doc.name || "document.txt";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  };

  const HeaderIcon = isVideo ? Film : isAudio ? Music : FileText;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-6 bg-black/55 backdrop-blur-md fade-in"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[88vh] flex flex-col overflow-hidden rounded-3xl glass-menu scale-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 px-4 sm:px-6 py-3.5 border-b border-border/60 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="size-8 rounded-xl bg-primary/12 text-primary flex items-center justify-center shrink-0">
              <HeaderIcon className="size-4" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-text-main truncate">{doc.name || "Preview"}</p>
              <p className="text-[11px] font-mono text-text-muted uppercase">
                {ext || doc.kind || "FILE"}
                {doc.size ? ` · ${formatBytes(doc.size)}` : ""}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {canToggleSource && (
              <div className="inline-flex items-center rounded-xl glass-pill p-0.5 mr-1">
                <button
                  type="button"
                  onClick={() => setViewMode("rendered")}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
                    viewMode === "rendered" ? "bg-primary text-white" : "text-text-muted hover:text-text-main"
                  }`}
                >
                  <Eye className="size-3" />
                  <span className="hidden sm:inline">Preview</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("source")}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
                    viewMode === "source" ? "bg-primary text-white" : "text-text-muted hover:text-text-main"
                  }`}
                >
                  <Code2 className="size-3" />
                  <span className="hidden sm:inline">Source</span>
                </button>
              </div>
            )}

            {loadedText && !isImage && !isAudio && !isVideo && (
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center justify-center size-8 rounded-xl glass-pill text-text-muted hover:text-text-main cursor-pointer"
                title="Copy content"
              >
                {copied ? <Check className="size-4 text-emerald-500" /> : <Copy className="size-4" />}
              </button>
            )}

            <button
              type="button"
              onClick={handleDownload}
              className="inline-flex items-center justify-center size-8 rounded-xl glass-pill text-text-muted hover:text-primary cursor-pointer"
              title="Download"
            >
              <Download className="size-4" />
            </button>

            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center justify-center size-8 rounded-xl glass-pill text-text-muted hover:text-text-main cursor-pointer"
              aria-label="Close preview"
            >
              <X className="size-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-6 custom-scrollbar">
          {loading ? (
            <div className="py-16 flex items-center justify-center gap-2 text-xs text-text-muted">
              <Loader2 className="size-4 animate-spin text-primary" />
              <span>Loading content...</span>
            </div>
          ) : isVideo && mediaSrc ? (
            <div className="flex items-center justify-center">
              <video
                src={mediaSrc}
                controls
                playsInline
                className="max-h-[70vh] w-full max-w-3xl rounded-2xl bg-black shadow-lg"
              />
            </div>
          ) : isAudio && mediaSrc ? (
            <div className="py-12 max-w-xl mx-auto flex flex-col items-center gap-4">
              <div className="size-16 rounded-2xl bg-primary/14 text-primary flex items-center justify-center">
                <Music className="size-8" />
              </div>
              <p className="text-sm font-semibold text-text-main">{doc.name}</p>
              <audio src={mediaSrc} controls className="w-full" />
            </div>
          ) : isSvg && viewMode === "rendered" ? (
            <div className="flex items-center justify-center min-h-[320px] rounded-2xl bg-white/95 dark:bg-zinc-900/90 p-4 border border-border/50">
              {mediaSrc ? (
                <img src={mediaSrc} alt={doc.name} className="max-h-[65vh] max-w-full object-contain" />
              ) : (
                <iframe
                  title={doc.name}
                  sandbox="allow-scripts"
                  srcDoc={`<!doctype html><html><body style="margin:0;display:flex;align-items:center;justify-content:center;min-height:100vh">${loadedText || ""}</body></html>`}
                  className="w-full h-[60vh] border-0"
                />
              )}
            </div>
          ) : isImage && mediaSrc ? (
            <div className="flex items-center justify-center">
              <img src={mediaSrc} alt={doc.name} className="max-h-[72vh] max-w-full rounded-2xl object-contain shadow-lg" />
            </div>
          ) : isPdf && doc.url ? (
            <iframe src={doc.url} title={doc.name} className="w-full h-[70vh] rounded-2xl border border-border/50 bg-white" />
          ) : isHtml && viewMode === "rendered" ? (
            <iframe
              title={doc.name}
              sandbox="allow-scripts"
              srcDoc={loadedText || ""}
              className="w-full h-[68vh] rounded-2xl border border-border/50 bg-white"
            />
          ) : isMarkdown && viewMode === "rendered" ? (
            <div className="max-w-3xl mx-auto">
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
            <CustomCodeBlock code={loadedText || doc.note || "No previewable text content available."} lang={ext || "text"} />
          )}
        </div>
      </div>
    </div>
  );
}
