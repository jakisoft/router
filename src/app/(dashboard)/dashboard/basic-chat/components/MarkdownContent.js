"use client";

import { useMemo, useState } from "react";
import { marked } from "marked";
import { Check, Copy, WrapText, Eye, Code2, ExternalLink } from "lucide-react";

marked.setOptions({ gfm: true, breaks: true });

function safeHref(url) {
  const raw = String(url || "").trim();
  if (/^(https?:|mailto:|\/api\/dashboard\/chat\/workspace\/file)/i.test(raw)) return raw;
  return "#";
}

function CustomCodeBlock({ code, lang }) {
  const [copied, setCopied] = useState(false);
  const [wrapped, setWrapped] = useState(false);
  const [showPreview, setShowPreview] = useState(false);

  const normalizedLang = String(lang || "").trim().toLowerCase();
  const canPreview = normalizedLang === "html" || normalizedLang === "svg";
  const lineCount = String(code || "").split("\n").length;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {}
  };

  return (
    <div className="my-3.5 rounded-2xl overflow-hidden border border-border/70 bg-black/[0.04] dark:bg-black/45 backdrop-blur-md">
      <div className="flex items-center justify-between gap-2 px-3.5 py-2 border-b border-border/50 bg-black/[0.03] dark:bg-white/[0.04]">
        <div className="flex items-center gap-2 min-w-0">
          <span className="size-2 rounded-full bg-primary/70 shrink-0" />
          <span className="text-[11px] font-mono font-semibold uppercase tracking-wider text-text-muted truncate">
            {normalizedLang || "code"}
          </span>
          <span className="text-[10px] font-mono text-text-muted/70">
            {lineCount} {lineCount === 1 ? "line" : "lines"}
          </span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {canPreview && (
            <button
              type="button"
              onClick={() => setShowPreview((v) => !v)}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
                showPreview
                  ? "bg-primary/15 text-primary"
                  : "text-text-muted hover:text-text-main hover:bg-black/[0.05] dark:hover:bg-white/[0.06]"
              }`}
              title={showPreview ? "View source" : "Preview output"}
            >
              {showPreview ? <Code2 className="size-3.5" /> : <Eye className="size-3.5" />}
              <span className="hidden sm:inline">{showPreview ? "Code" : "Preview"}</span>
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
            title="Toggle line wrap"
          >
            <WrapText className="size-3.5" />
          </button>
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium text-text-muted hover:text-text-main hover:bg-black/[0.05] dark:hover:bg-white/[0.06] transition-colors cursor-pointer"
            title="Copy code"
          >
            {copied ? <Check className="size-3.5 text-emerald-500" /> : <Copy className="size-3.5" />}
            <span>{copied ? "Copied" : "Copy"}</span>
          </button>
        </div>
      </div>

      {showPreview && canPreview ? (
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
      ) : (
        <pre
          className={`p-3.5 text-[12.5px] leading-6 font-mono text-text-main overflow-x-auto custom-scrollbar ${
            wrapped ? "whitespace-pre-wrap break-words" : "whitespace-pre"
          }`}
        >
          <code>{code}</code>
        </pre>
      )}
    </div>
  );
}

function renderInlineTokens(tokens, keyPrefix, onImageClick) {
  if (!Array.isArray(tokens)) return null;
  return tokens.map((token, idx) => {
    const key = `${keyPrefix}-${idx}`;
    switch (token.type) {
      case "text":
        return token.tokens
          ? <span key={key}>{renderInlineTokens(token.tokens, key, onImageClick)}</span>
          : <span key={key}>{token.text}</span>;
      case "strong":
        return <strong key={key} className="font-semibold text-text-main">{renderInlineTokens(token.tokens, key, onImageClick)}</strong>;
      case "em":
        return <em key={key} className="italic">{renderInlineTokens(token.tokens, key, onImageClick)}</em>;
      case "del":
        return <del key={key} className="line-through opacity-75">{renderInlineTokens(token.tokens, key, onImageClick)}</del>;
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
            <span>{token.tokens ? renderInlineTokens(token.tokens, key, onImageClick) : token.text}</span>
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
            <img
              src={src}
              alt={token.text || "Embedded image"}
              className="max-h-72 w-auto rounded-2xl object-contain"
              loading="lazy"
            />
          </button>
        );
      }
      case "escape":
        return <span key={key}>{token.text}</span>;
      case "html":
        return <span key={key} className="font-mono text-xs text-text-muted">{token.text}</span>;
      default:
        return <span key={key}>{token.raw || token.text || ""}</span>;
    }
  });
}

function renderBlockTokens(tokens, keyPrefix, onImageClick) {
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
            {renderInlineTokens(token.tokens, key, onImageClick)}
          </Tag>
        );
      }
      case "paragraph":
        return (
          <p key={key} className="my-2 leading-7 text-text-main break-words">
            {renderInlineTokens(token.tokens, key, onImageClick)}
          </p>
        );
      case "text":
        return (
          <p key={key} className="my-1.5 leading-7 text-text-main break-words">
            {token.tokens ? renderInlineTokens(token.tokens, key, onImageClick) : token.text}
          </p>
        );
      case "code":
        return <CustomCodeBlock key={key} code={token.text || ""} lang={token.lang || ""} />;
      case "blockquote":
        return (
          <blockquote
            key={key}
            className="my-3 pl-4 pr-2 py-1 border-l-2 border-primary/55 bg-primary/[0.04] rounded-r-xl text-text-muted italic"
          >
            {renderBlockTokens(token.tokens, key, onImageClick)}
          </blockquote>
        );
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
                  <input
                    type="checkbox"
                    checked={!!item.checked}
                    readOnly
                    className="mr-2 accent-primary align-middle"
                  />
                )}
                {item.tokens ? renderBlockTokens(item.tokens, `${key}-li-${itemIdx}`, onImageClick) : item.text}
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
                      {renderInlineTokens(cell.tokens, `${key}-th-${cIdx}`, onImageClick)}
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
                        {renderInlineTokens(cell.tokens, `${key}-td-${rIdx}-${cIdx}`, onImageClick)}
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
        return (
          <pre key={key} className="my-2 p-3 rounded-xl bg-black/[0.03] dark:bg-white/[0.04] text-xs font-mono text-text-muted overflow-x-auto">
            {token.text}
          </pre>
        );
      default:
        return token.raw ? (
          <p key={key} className="my-2 whitespace-pre-wrap break-words leading-7 text-text-main">
            {token.raw}
          </p>
        ) : null;
    }
  });
}

export default function MarkdownContent({ content = "", onImageClick }) {
  const tokens = useMemo(() => {
    try {
      return marked.lexer(String(content || ""));
    } catch {
      return [{ type: "paragraph", raw: String(content || ""), tokens: [{ type: "text", text: String(content || "") }] }];
    }
  }, [content]);

  return (
    <div className="text-sm sm:text-[15px] text-text-main min-w-0 [&>*:first-child]:mt-0 [&>*:last-child]:mb-0">
      {renderBlockTokens(tokens, "md", onImageClick)}
    </div>
  );
}
