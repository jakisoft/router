"use client";

import { useMemo, useState } from "react";
import { Checkbox } from "@/shared/components";
import { useTranslate } from "@/i18n/useTranslate";
import { marked } from "marked";
import katex from "katex";
import "katex/dist/katex.min.css";
import Prism from "prismjs";
import "prismjs/components/prism-markup";
import "prismjs/components/prism-css";
import "prismjs/components/prism-clike";
import "prismjs/components/prism-javascript";
import "prismjs/components/prism-typescript";
import "prismjs/components/prism-jsx";
import "prismjs/components/prism-tsx";
import "prismjs/components/prism-json";
import "prismjs/components/prism-bash";
import "prismjs/components/prism-python";
import "prismjs/components/prism-sql";
import "prismjs/components/prism-yaml";
import "prismjs/components/prism-markdown";
import "prismjs/components/prism-go";
import "prismjs/components/prism-rust";
import "prismjs/components/prism-diff";
import "prismjs/components/prism-latex";
import {
  Check,
  Copy,
  WrapText,
  Eye,
  Code2,
  ExternalLink,
  Info,
  Lightbulb,
  AlertCircle,
  AlertTriangle,
  ShieldAlert,
  PanelRightOpen,
} from "lucide-react";

marked.setOptions({ gfm: true, breaks: true });

const LANG_ALIASES = {
  js: "javascript",
  mjs: "javascript",
  cjs: "javascript",
  ts: "typescript",
  py: "python",
  sh: "bash",
  shell: "bash",
  zsh: "bash",
  yml: "yaml",
  md: "markdown",
  html: "markup",
  htm: "markup",
  xml: "markup",
  svg: "markup",
  rs: "rust",
  tex: "latex",
  math: "latex",
};

const KATEX_MACROS = {
  "\\R": "\\mathbb{R}",
  "\\N": "\\mathbb{N}",
  "\\Z": "\\mathbb{Z}",
  "\\Q": "\\mathbb{Q}",
  "\\C": "\\mathbb{C}",
  "\\E": "\\mathbb{E}",
  "\\dd": "\\mathrm{d}",
  "\\grad": "\\nabla",
  "\\curl": "\\nabla \\times",
  "\\divg": "\\nabla \\cdot",
  "\\ket": "|#1\\rangle",
  "\\bra": "\\langle#1|",
  "\\braket": "\\langle#1|#2\\rangle",
};

const ALERT_STYLES = {
  NOTE: {
    label: "Note",
    icon: Info,
    box: "border-sky-500/40 bg-sky-500/8 text-sky-600 dark:text-sky-400",
  },
  TIP: {
    label: "Tip",
    icon: Lightbulb,
    box: "border-emerald-500/40 bg-emerald-500/8 text-emerald-600 dark:text-emerald-400",
  },
  IMPORTANT: {
    label: "Important",
    icon: AlertCircle,
    box: "border-violet-500/40 bg-violet-500/8 text-violet-600 dark:text-violet-400",
  },
  WARNING: {
    label: "Warning",
    icon: AlertTriangle,
    box: "border-amber-500/40 bg-amber-500/8 text-amber-600 dark:text-amber-400",
  },
  CAUTION: {
    label: "Caution",
    icon: ShieldAlert,
    box: "border-rose-500/40 bg-rose-500/8 text-rose-600 dark:text-rose-400",
  },
};

function safeHref(url) {
  const raw = String(url || "").trim();
  if (/^(https?:|mailto:|\/api\/dashboard\/chat\/workspace\/file)/i.test(raw)) return raw;
  return "#";
}

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function renderKatex(expr, displayMode) {
  try {
    return katex.renderToString(String(expr || "").trim(), {
      displayMode,
      throwOnError: false,
      strict: false,
      trust: false,
      macros: KATEX_MACROS,
    });
  } catch {
    return escapeHtml(expr);
  }
}

function highlightWithPrism(code, lang) {
  const raw = String(code || "");
  const normalized = LANG_ALIASES[String(lang || "").trim().toLowerCase()] || String(lang || "").trim().toLowerCase();
  const grammar = normalized && Prism.languages[normalized] ? Prism.languages[normalized] : null;
  if (!grammar) return escapeHtml(raw);
  try {
    return Prism.highlight(raw, grammar, normalized);
  } catch {
    return escapeHtml(raw);
  }
}

function preprocessMarkdownMath(rawText) {
  const text = String(rawText || "");
  const mathStore = [];
  const codeSegments = [];

  let masked = text.replace(/```[\s\S]*?```|`[^`\n]+`/g, (match) => {
    const idx = codeSegments.length;
    codeSegments.push(match);
    return `@@CODESEG_${idx}@@`;
  });

  const stashMath = (expr, display) => {
    const idx = mathStore.length;
    mathStore.push({ expr: String(expr || "").trim(), display });
    return display ? `\n\n@@MATHBLOCK_${idx}@@\n\n` : `@@MATHINLINE_${idx}@@`;
  };

  masked = masked.replace(/\$\$([\s\S]+?)\$\$/g, (_, expr) => stashMath(expr, true));
  masked = masked.replace(/\\\[([\s\S]+?)\\\]/g, (_, expr) => stashMath(expr, true));
  masked = masked.replace(/\\\((.+?)\\\)/g, (_, expr) => stashMath(expr, false));
  masked = masked.replace(/(^|[^\\$])\$([^\s$](?:[^$\n]*?[^\s$])?)\$(?!\d)/g, (full, prefix, expr) => {
    if (/^\d+(?:[.,]\d+)?$/.test(expr.trim())) return full;
    return `${prefix}${stashMath(expr, false)}`;
  });

  masked = masked.replace(/@@CODESEG_(\d+)@@/g, (_, idx) => codeSegments[Number(idx)] ?? "");
  return { masked, mathStore };
}

function renderTextWithMathAndRichInline(text, keyPrefix, mathStore) {
  const str = String(text || "");
  const tokenRegex = /@@MATH(BLOCK|INLINE)_(\d+)@@|<kbd>([^<]+)<\/kbd>|(\^[^\s^]+\^)|(~[^\s~]+~)/g;
  const parts = [];
  let lastIdx = 0;
  let match;
  let partNo = 0;

  while ((match = tokenRegex.exec(str)) !== null) {
    if (match.index > lastIdx) {
      parts.push(<span key={`${keyPrefix}-t-${partNo++}`}>{str.slice(lastIdx, match.index)}</span>);
    }
    if (match[1] && match[2] !== undefined) {
      const item = mathStore[Number(match[2])];
      if (item) {
        const html = renderKatex(item.expr, item.display);
        if (item.display) {
          parts.push(
            <div
              key={`${keyPrefix}-mb-${partNo++}`}
              className="my-3 py-2.5 px-3 overflow-x-auto text-center rounded-2xl bg-black/[0.025] dark:bg-white/[0.03] border border-border/40 custom-scrollbar"
              dangerouslySetInnerHTML={{ __html: html }}
            />
          );
        } else {
          parts.push(
            <span
              key={`${keyPrefix}-mi-${partNo++}`}
              className="inline-block align-middle mx-0.5"
              dangerouslySetInnerHTML={{ __html: html }}
            />
          );
        }
      }
    } else if (match[3]) {
      parts.push(
        <kbd
          key={`${keyPrefix}-k-${partNo++}`}
          className="px-1.5 py-0.5 mx-0.5 rounded-md border border-border/80 bg-black/[0.04] dark:bg-white/[0.08] font-mono text-[11px] font-semibold text-text-main shadow-2xs"
        >
          {match[3]}
        </kbd>
      );
    } else if (match[4]) {
      parts.push(<sup key={`${keyPrefix}-sup-${partNo++}`} className="text-[0.78em]">{match[4].slice(1, -1)}</sup>);
    } else if (match[5]) {
      parts.push(<sub key={`${keyPrefix}-sub-${partNo++}`} className="text-[0.78em]">{match[5].slice(1, -1)}</sub>);
    }
    lastIdx = match.index + match[0].length;
  }

  if (lastIdx < str.length) {
    parts.push(<span key={`${keyPrefix}-tail`}>{str.slice(lastIdx)}</span>);
  }
  return parts.length > 0 ? parts : str;
}

export function CustomCodeBlock({ code = "", lang = "", compact = false, maxHeightClass = "", onOpenArtifact }) {
  const { t } = useTranslate();
  const [copied, setCopied] = useState(false);
  const [wrapped, setWrapped] = useState(false);
  const [showPreview, setShowPreview] = useState(false);

  const normalizedLang = String(lang || "").trim().toLowerCase();
  const canPreview = normalizedLang === "html" || normalizedLang === "svg" || normalizedLang === "mermaid" || normalizedLang === "latex" || normalizedLang === "math";
  const lineCount = String(code || "").split("\n").length;
  const canArtifact = Boolean(onOpenArtifact && !compact && (canPreview || lineCount >= 8));

  const highlightedHtml = useMemo(
    () => highlightWithPrism(code, normalizedLang),
    [code, normalizedLang]
  );

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {}
  };

  const renderPreviewPanel = () => {
    if (normalizedLang === "latex" || normalizedLang === "math") {
      return (
        <div
          className="p-5 overflow-x-auto text-center bg-bg/60 custom-scrollbar"
          dangerouslySetInnerHTML={{ __html: renderKatex(code, true) }}
        />
      );
    }
    if (normalizedLang === "mermaid") {
      const escaped = escapeHtml(code);
      const doc = `<!doctype html><html><head><script src="https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.min.js"></script><style>body{margin:0;padding:16px;display:flex;justify-content:center;align-items:center;min-height:240px;background:#ffffff;font-family:system-ui,sans-serif}</style></head><body><div class="mermaid">${escaped}</div><script>mermaid.initialize({startOnLoad:true,theme:'default',securityLevel:'strict'});</script></body></html>`;
      return (
        <div className="bg-white p-2">
          <iframe title="Mermaid diagram" sandbox="allow-scripts" srcDoc={doc} className="w-full h-80 rounded-xl border border-border/40 bg-white" />
        </div>
      );
    }
    return (
      <div className="bg-white dark:bg-zinc-950 p-2">
        <iframe
          title="Code preview"
          sandbox="allow-scripts"
          srcDoc={
            normalizedLang === "svg"
              ? `<!doctype html><html><body style="margin:0;display:flex;align-items:center;justify-content:center;min-height:100vh;background:transparent">${code}</body></html>`
              : code
          }
          className="w-full h-72 rounded-xl border border-border/40 bg-white"
        />
      </div>
    );
  };

  return (
    <div className={`${compact ? "my-1.5" : "my-3.5"} rounded-2xl overflow-hidden border border-border/70 bg-black/[0.035] dark:bg-[#0d0f14]/90 backdrop-blur-md`}>
      <div className={`flex items-center justify-between gap-2 ${compact ? "px-3 py-1.5" : "px-3.5 py-2"} border-b border-border/50 bg-black/[0.03] dark:bg-white/[0.04]`}>
        <div className="flex items-center gap-2 min-w-0">
          <span className="size-2 rounded-full bg-primary/80 shrink-0" />
          <span className="text-[11px] font-mono font-semibold uppercase tracking-wider text-text-muted truncate">
            {normalizedLang || "code"}
          </span>
          <span className="text-[10px] font-mono text-text-muted/70">
            {lineCount} {t(lineCount === 1 ? "line" : "lines")}
          </span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {canArtifact && (
            <button
              type="button"
              onClick={() => onOpenArtifact({
                id: `code_${normalizedLang}_${lineCount}_${code.length}`,
                name: `snippet.${normalizedLang || "txt"}`,
                title: `${(normalizedLang || "code").toUpperCase()} Artifact`,
                ext: normalizedLang || "txt",
                kind: "document",
                livePreview: normalizedLang === "html" || normalizedLang === "svg",
                previewText: code,
              })}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium text-text-muted hover:text-primary hover:bg-primary/10 transition-colors cursor-pointer"
              title={t("Open in Artifacts panel")}
            >
              <PanelRightOpen className="size-3.5" />
              <span className="hidden sm:inline">{t("Artifact")}</span>
            </button>
          )}
          {canPreview && (
            <button
              type="button"
              onClick={() => setShowPreview((v) => !v)}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
                showPreview
                  ? "bg-primary/15 text-primary"
                  : "text-text-muted hover:text-text-main hover:bg-black/[0.05] dark:hover:bg-white/[0.06]"
              }`}
              title={showPreview ? t("View source") : t("Preview output")}
            >
              {showPreview ? <Code2 className="size-3.5" /> : <Eye className="size-3.5" />}
              <span className="hidden sm:inline">{showPreview ? t("Code") : t("Preview")}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setWrapped((v) => !v)}
            className={`inline-flex items-center justify-center size-7 rounded-lg transition-colors cursor-pointer ${
              wrapped
                ? "bg-primary/15 text-primary"
                : "text-text-muted hover:text-text-main hover:bg-black/[0.05] dark:hover:bg-white/[0.06]"
            }`}
            title={t("Toggle line wrap")}
          >
            <WrapText className="size-3.5" />
          </button>
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium text-text-muted hover:text-text-main hover:bg-black/[0.05] dark:hover:bg-white/[0.06] transition-colors cursor-pointer"
            title={t("Copy code")}
          >
            {copied ? <Check className="size-3.5 text-emerald-500" /> : <Copy className="size-3.5" />}
            <span>{copied ? t("Copied") : t("Copy")}</span>
          </button>
        </div>
      </div>

      {showPreview && canPreview ? (
        renderPreviewPanel()
      ) : (
        <pre
          className={`prism-code ${compact ? "p-2.5 text-[11.5px] leading-5" : "p-3.5 text-[12.5px] leading-6"} font-mono text-text-main overflow-x-auto custom-scrollbar ${maxHeightClass} ${
            wrapped ? "whitespace-pre-wrap break-words" : "whitespace-pre"
          }`}
        >
          <code dangerouslySetInnerHTML={{ __html: highlightedHtml }} />
        </pre>
      )}
    </div>
  );
}

function renderInlineTokens(tokens, keyPrefix, onImageClick, mathStore) {
  if (!Array.isArray(tokens)) return null;
  return tokens.map((token, idx) => {
    const key = `${keyPrefix}-${idx}`;
    switch (token.type) {
      case "text":
        return token.tokens
          ? <span key={key}>{renderInlineTokens(token.tokens, key, onImageClick, mathStore)}</span>
          : <span key={key}>{renderTextWithMathAndRichInline(token.text, key, mathStore)}</span>;
      case "strong":
        return <strong key={key} className="font-semibold text-text-main">{renderInlineTokens(token.tokens, key, onImageClick, mathStore)}</strong>;
      case "em":
        return <em key={key} className="italic">{renderInlineTokens(token.tokens, key, onImageClick, mathStore)}</em>;
      case "del":
        return <del key={key} className="line-through opacity-75">{renderInlineTokens(token.tokens, key, onImageClick, mathStore)}</del>;
      case "codespan":
        return (
          <code
            key={key}
            className="px-1.5 py-0.5 mx-0.5 rounded-md bg-black/[0.06] dark:bg-white/[0.09] font-mono text-[0.86em] text-primary"
          >
            {token.text}
          </code>
        );
      case "br":
        return <br key={key} />;
      case "link":
        return (
          <a
            key={key}
            href={safeHref(token.href)}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-0.5 text-primary underline decoration-primary/40 underline-offset-2 hover:decoration-primary transition-colors break-words"
          >
            <span>{token.tokens ? renderInlineTokens(token.tokens, key, onImageClick, mathStore) : token.text}</span>
            <ExternalLink className="size-3 inline shrink-0 opacity-70" />
          </a>
        );
      case "image": {
        const src = safeHref(token.href);
        if (src === "#") return null;
        return (
          <button
            key={key}
            type="button"
            onClick={() => onImageClick?.(src)}
            className="block my-2.5 overflow-hidden rounded-2xl max-w-sm cursor-pointer"
          >
            <img src={src} alt={token.text || "Embedded image"} className="max-h-72 w-auto rounded-2xl object-contain" loading="lazy" />
          </button>
        );
      }
      case "escape":
        return <span key={key}>{token.text}</span>;
      case "html":
        return <span key={key}>{renderTextWithMathAndRichInline(token.text, key, mathStore)}</span>;
      default:
        return <span key={key}>{renderTextWithMathAndRichInline(token.raw || token.text || "", key, mathStore)}</span>;
    }
  });
}

function renderBlockTokens(tokens, keyPrefix, onImageClick, mathStore, onOpenArtifact) {
  if (!Array.isArray(tokens)) return null;
  return tokens.map((token, idx) => {
    const key = `${keyPrefix}-${idx}`;
    switch (token.type) {
      case "space":
        return null;
      case "heading": {
        const sizes = {
          1: "text-xl sm:text-2xl font-bold mt-5 mb-2.5 tracking-tight",
          2: "text-lg sm:text-xl font-bold mt-4 mb-2 tracking-tight",
          3: "text-base sm:text-lg font-semibold mt-3.5 mb-1.5",
          4: "text-sm sm:text-base font-semibold mt-3 mb-1",
          5: "text-sm font-semibold mt-2.5 mb-1",
          6: "text-xs font-semibold uppercase tracking-wider mt-2.5 mb-1 text-text-muted",
        };
        const Tag = `h${Math.min(6, Math.max(1, token.depth || 2))}`;
        return (
          <Tag key={key} className={`${sizes[token.depth] || sizes[3]} text-text-main`}>
            {renderInlineTokens(token.tokens, key, onImageClick, mathStore)}
          </Tag>
        );
      }
      case "paragraph": {
        const onlyMathBlock = /^\s*@@MATHBLOCK_(\d+)@@\s*$/.exec(token.text || "");
        if (onlyMathBlock) {
          const item = mathStore[Number(onlyMathBlock[1])];
          if (item) {
            return (
              <div
                key={key}
                className="my-3.5 py-3 px-4 overflow-x-auto text-center rounded-2xl bg-black/[0.025] dark:bg-white/[0.03] border border-border/40 custom-scrollbar"
                dangerouslySetInnerHTML={{ __html: renderKatex(item.expr, true) }}
              />
            );
          }
        }
        return (
          <p key={key} className="my-2 leading-7 text-text-main break-words">
            {renderInlineTokens(token.tokens, key, onImageClick, mathStore)}
          </p>
        );
      }
      case "text":
        return (
          <p key={key} className="my-1.5 leading-7 text-text-main break-words">
            {token.tokens ? renderInlineTokens(token.tokens, key, onImageClick, mathStore) : renderTextWithMathAndRichInline(token.text, key, mathStore)}
          </p>
        );
      case "code":
        return <CustomCodeBlock key={key} code={token.text || ""} lang={token.lang || ""} onOpenArtifact={onOpenArtifact} />;
      case "blockquote": {
        const firstText = token.tokens?.[0]?.text || "";
        const alertMatch = /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*\n?([\s\S]*)$/i.exec(firstText.trim());
        if (alertMatch) {
          const kind = alertMatch[1].toUpperCase();
          const style = ALERT_STYLES[kind] || ALERT_STYLES.NOTE;
          const AlertIcon = style.icon;
          const restFirst = alertMatch[2]?.trim() || "";
          const remainingTokens = token.tokens.slice(1);
          return (
            <div key={key} className={`my-3.5 rounded-2xl border p-3.5 ${style.box}`}>
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider mb-1.5">
                <AlertIcon className="size-4 shrink-0" />
                <span>{style.label}</span>
              </div>
              <div className="text-text-main text-sm leading-relaxed">
                {restFirst && (
                  <p className="my-1">{renderTextWithMathAndRichInline(restFirst, `${key}-af`, mathStore)}</p>
                )}
                {renderBlockTokens(remainingTokens, `${key}-ar`, onImageClick, mathStore, onOpenArtifact)}
              </div>
            </div>
          );
        }
        return (
          <blockquote
            key={key}
            className="my-3 pl-4 pr-2 py-1 border-l-2 border-primary/55 bg-primary/[0.04] rounded-r-xl text-text-muted italic"
          >
            {renderBlockTokens(token.tokens, key, onImageClick, mathStore, onOpenArtifact)}
          </blockquote>
        );
      }
      case "list": {
        const ListTag = token.ordered ? "ol" : "ul";
        return (
          <ListTag
            key={key}
            start={token.ordered && token.start !== 1 ? token.start : undefined}
            className={`my-2.5 pl-5 space-y-1.5 ${token.ordered ? "list-decimal" : "list-disc"} marker:text-primary/70`}
          >
            {(token.items || []).map((item, itemIdx) => (
              <li key={`${key}-li-${itemIdx}`} className="leading-7 text-text-main pl-1 break-words">
                {item.task && (
                  <Checkbox checked={!!item.checked} readOnly size="sm" className="mr-2" />
                )}
                {item.tokens ? renderBlockTokens(item.tokens, `${key}-li-${itemIdx}`, onImageClick, mathStore, onOpenArtifact) : item.text}
              </li>
            ))}
          </ListTag>
        );
      }
      case "table":
        return (
          <div key={key} className="my-3.5 overflow-x-auto rounded-2xl border border-border/60 bg-black/[0.02] dark:bg-white/[0.02] custom-scrollbar">
            <table className="w-full text-left text-xs sm:text-[13px] border-collapse">
              <thead className="bg-black/[0.04] dark:bg-white/[0.05] border-b border-border/60">
                <tr>
                  {(token.header || []).map((cell, cIdx) => (
                    <th
                      key={`${key}-th-${cIdx}`}
                      style={{ textAlign: token.align?.[cIdx] || "left" }}
                      className="px-3.5 py-2.5 font-semibold text-text-main whitespace-nowrap"
                    >
                      {renderInlineTokens(cell.tokens, `${key}-th-${cIdx}`, onImageClick, mathStore)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border/40">
                {(token.rows || []).map((row, rIdx) => (
                  <tr key={`${key}-tr-${rIdx}`} className="hover:bg-black/[0.02] dark:hover:bg-white/[0.02] transition-colors">
                    {row.map((cell, cIdx) => (
                      <td
                        key={`${key}-td-${rIdx}-${cIdx}`}
                        style={{ textAlign: token.align?.[cIdx] || "left" }}
                        className="px-3.5 py-2.5 text-text-main align-top"
                      >
                        {renderInlineTokens(cell.tokens, `${key}-td-${rIdx}-${cIdx}`, onImageClick, mathStore)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      case "hr":
        return <hr key={key} className="my-4 border-border/60" />;
      case "html":
        return <CustomCodeBlock key={key} code={token.text || ""} lang="html" compact />;
      default:
        return token.raw ? (
          <p key={key} className="my-2 whitespace-pre-wrap break-words leading-7 text-text-main">
            {renderTextWithMathAndRichInline(token.raw, key, mathStore)}
          </p>
        ) : null;
    }
  });
}

export default function MarkdownContent({ content = "", onImageClick, onOpenArtifact }) {
  const { tokens, mathStore } = useMemo(() => {
    const cleaned = String(content || "")
      .replace(/<previous_turn_context>[\s\S]*?<\/previous_turn_context>/gi, "")
      .replace(/<previous_turn_context>[\s\S]*$/gi, "")
      .replace(/<recent_tool_history>[\s\S]*?<\/recent_tool_history>/gi, "")
      .trim();
    const { masked, mathStore: store } = preprocessMarkdownMath(cleaned);
    try {
      return { tokens: marked.lexer(masked), mathStore: store };
    } catch {
      return {
        tokens: [{ type: "paragraph", raw: masked, text: masked, tokens: [{ type: "text", text: masked }] }],
        mathStore: store,
      };
    }
  }, [content]);

  return (
    <div className="text-sm sm:text-[15px] text-text-main min-w-0 [&>*:first-child]:mt-0 [&>*:last-child]:mb-0">
      {renderBlockTokens(tokens, "md", onImageClick, mathStore, onOpenArtifact)}
    </div>
  );
}
