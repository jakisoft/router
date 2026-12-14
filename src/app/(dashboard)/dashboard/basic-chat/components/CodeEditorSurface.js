"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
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
import { Loader2 } from "lucide-react";
import { MONACO_VS_PATH } from "@/shared/constants/monaco";

const MonacoEditor = dynamic(
  () =>
    import("@monaco-editor/react").then((mod) => {
      mod.loader.config({ paths: { vs: MONACO_VS_PATH } });
      return mod.default;
    }),
  { ssr: false }
);

const MONACO_LANG_MAP = {
  js: "javascript",
  mjs: "javascript",
  cjs: "javascript",
  jsx: "javascript",
  ts: "typescript",
  tsx: "typescript",
  py: "python",
  html: "html",
  htm: "html",
  svg: "xml",
  xml: "xml",
  css: "css",
  scss: "scss",
  json: "json",
  md: "markdown",
  markdown: "markdown",
  sh: "shell",
  bash: "shell",
  zsh: "shell",
  sql: "sql",
  yaml: "yaml",
  yml: "yaml",
  go: "go",
  rs: "rust",
  java: "java",
  c: "c",
  cpp: "cpp",
  h: "c",
  ini: "ini",
  toml: "ini",
  env: "ini",
  csv: "plaintext",
  tsv: "plaintext",
  txt: "plaintext",
  log: "plaintext",
};

const PRISM_LANG_MAP = {
  js: "javascript",
  mjs: "javascript",
  cjs: "javascript",
  jsx: "jsx",
  ts: "typescript",
  tsx: "tsx",
  py: "python",
  html: "markup",
  htm: "markup",
  svg: "markup",
  xml: "markup",
  css: "css",
  scss: "css",
  json: "json",
  md: "markdown",
  markdown: "markdown",
  sh: "bash",
  bash: "bash",
  zsh: "bash",
  sql: "sql",
  yaml: "yaml",
  yml: "yaml",
  go: "go",
  rs: "rust",
  diff: "diff",
};

export function getMonacoLanguage(ext = "") {
  return MONACO_LANG_MAP[String(ext || "").toLowerCase()] || "plaintext";
}

function highlightWithPrism(code, ext) {
  const safeText = String(code || "");
  const key = PRISM_LANG_MAP[String(ext || "").toLowerCase()];
  const grammar = key && Prism.languages[key] ? Prism.languages[key] : null;
  if (!grammar) {
    return safeText
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }
  try {
    return Prism.highlight(safeText, grammar, key);
  } catch {
    return safeText
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }
}

export default function CodeEditorSurface({
  value = "",
  ext = "",
  path = "",
  isDark = true,
  readOnly = false,
  wordWrap = false,
  isMobile = false,
  onChange,
  onSave,
  onCursorChange,
}) {
  const [monacoFailed, setMonacoFailed] = useState(false);
  const onSaveRef = useRef(onSave);
  const onCursorRef = useRef(onCursorChange);
  const textareaRef = useRef(null);

  useEffect(() => {
    onSaveRef.current = onSave;
  }, [onSave]);

  useEffect(() => {
    onCursorRef.current = onCursorChange;
  }, [onCursorChange]);

  const language = useMemo(() => getMonacoLanguage(ext), [ext]);
  const textValue = String(value || "");
  const lines = useMemo(() => textValue.split("\n"), [textValue]);
  const highlightedHtml = useMemo(
    () => (isMobile || monacoFailed ? `${highlightWithPrism(textValue, ext)}\n` : ""),
    [textValue, ext, isMobile, monacoFailed]
  );

  const handleTextareaKeyDown = (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
      e.preventDefault();
      onSaveRef.current?.();
      return;
    }
    if (e.key === "Tab" && !readOnly) {
      e.preventDefault();
      const el = e.currentTarget;
      const start = el.selectionStart;
      const end = el.selectionEnd;
      const next = `${textValue.slice(0, start)}  ${textValue.slice(end)}`;
      onChange?.(next);
      requestAnimationFrame(() => {
        if (textareaRef.current) {
          textareaRef.current.selectionStart = start + 2;
          textareaRef.current.selectionEnd = start + 2;
        }
      });
    }
  };

  const updateTextareaCursor = (el) => {
    if (!el || !onCursorRef.current) return;
    const before = textValue.slice(0, el.selectionStart || 0);
    const parts = before.split("\n");
    onCursorRef.current({ line: parts.length, col: (parts[parts.length - 1] || "").length + 1 });
  };

  if (isMobile || monacoFailed) {
    const surfaceBg = isDark ? "bg-[#0d0f15]/92 text-[#e4e4e7]" : "bg-white/92 text-[#1f2328]";
    const gutterBg = isDark ? "bg-[#0a0c12]/90 text-[#666b7a] border-white/[0.08]" : "bg-slate-50/90 text-[#8c959f] border-slate-900/[0.08]";
    const wrapClass = wordWrap ? "whitespace-pre-wrap break-words" : "whitespace-pre";

    return (
      <div data-i18n-skip="true" className={`relative flex-1 min-h-0 h-full w-full overflow-auto custom-scrollbar ${surfaceBg}`}>
        <div className="flex min-h-full min-w-full w-max">
          <div
            aria-hidden="true"
            className={`w-11 py-3.5 pr-2.5 text-right font-mono text-[12.5px] leading-[22px] select-none border-r shrink-0 sticky left-0 z-10 ${gutterBg}`}
          >
            {lines.map((_, idx) => (
              <div key={idx}>{idx + 1}</div>
            ))}
          </div>

          <div className={`relative flex-1 grid ${wordWrap ? "min-w-0 w-full" : "min-w-max"}`}>
            <pre
              aria-hidden="true"
              className={`prism-code col-start-1 row-start-1 m-0 p-3.5 font-mono text-[13px] leading-[22px] pointer-events-none select-none ${wrapClass}`}
              style={{ tabSize: 2 }}
              dangerouslySetInnerHTML={{ __html: highlightedHtml || "\n" }}
            />
            {!readOnly && (
              <textarea
                ref={textareaRef}
                value={textValue}
                onChange={(e) => {
                  onChange?.(e.target.value);
                  updateTextareaCursor(e.target);
                }}
                onClick={(e) => updateTextareaCursor(e.currentTarget)}
                onKeyUp={(e) => updateTextareaCursor(e.currentTarget)}
                onKeyDown={handleTextareaKeyDown}
                spellCheck={false}
                autoCapitalize="off"
                autoCorrect="off"
                autoComplete="off"
                wrap={wordWrap ? "soft" : "off"}
                style={{ tabSize: 2, WebkitTextFillColor: "transparent" }}
                className={`col-start-1 row-start-1 w-full h-full m-0 p-3.5 font-mono text-[13px] leading-[22px] bg-transparent text-transparent caret-[#e56a4a] selection:bg-primary/25 resize-none overflow-hidden focus:outline-none ${wrapClass}`}
              />
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div data-i18n-skip="true" className={`flex-1 min-h-0 h-full w-full overflow-hidden ${isDark ? "bg-[#0d0d10]" : "bg-[#ffffff]"}`}>
      <MonacoEditor
        path={path || "untitled.txt"}
        language={language}
        value={textValue}
        theme={isDark ? "vs-dark" : "vs"}
        loading={
          <div className={`h-full w-full flex items-center justify-center gap-2 text-xs font-mono ${isDark ? "bg-[#0d0d10] text-zinc-400" : "bg-white text-zinc-500"}`}>
            <Loader2 className="size-4 animate-spin text-primary" />
            <span>Loading editor...</span>
          </div>
        }
        onChange={(nextVal) => {
          if (!readOnly && typeof nextVal === "string") onChange?.(nextVal);
        }}
        onMount={(editor, monaco) => {
          try {
            editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => {
              onSaveRef.current?.();
            });
            editor.onDidChangeCursorPosition((ev) => {
              onCursorRef.current?.({
                line: ev.position.lineNumber,
                col: ev.position.column,
              });
            });
          } catch {
            setMonacoFailed(true);
          }
        }}
        options={{
          readOnly,
          minimap: { enabled: false },
          fontSize: 13,
          lineHeight: 22,
          fontFamily: "var(--font-mono), ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
          fontLigatures: true,
          lineNumbers: "on",
          lineNumbersMinChars: 3,
          glyphMargin: false,
          folding: true,
          bracketPairColorization: { enabled: true },
          smoothScrolling: true,
          cursorBlinking: "smooth",
          cursorSmoothCaretAnimation: "on",
          scrollBeyondLastLine: false,
          wordWrap: wordWrap ? "on" : "off",
          tabSize: 2,
          renderWhitespace: "selection",
          padding: { top: 12, bottom: 16 },
          overviewRulerLanes: 0,
          automaticLayout: true,
        }}
      />
    </div>
  );
}
