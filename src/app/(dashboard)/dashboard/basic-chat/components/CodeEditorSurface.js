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
import { Loader2, Eye, Pencil } from "lucide-react";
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
  const key = PRISM_LANG_MAP[String(ext || "").toLowerCase()];
  const grammar = key && Prism.languages[key] ? Prism.languages[key] : null;
  if (!grammar) {
    return String(code || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }
  try {
    return Prism.highlight(String(code || ""), grammar, key);
  } catch {
    return String(code || "")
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
  wordWrap = true,
  isMobile = false,
  onChange,
  onSave,
  onCursorChange,
}) {
  const [mobileEditMode, setMobileEditMode] = useState(false);
  const [monacoFailed, setMonacoFailed] = useState(false);
  const onSaveRef = useRef(onSave);
  const onCursorRef = useRef(onCursorChange);
  const textareaRef = useRef(null);
  const gutterRef = useRef(null);

  useEffect(() => {
    onSaveRef.current = onSave;
  }, [onSave]);

  useEffect(() => {
    onCursorRef.current = onCursorChange;
  }, [onCursorChange]);

  useEffect(() => {
    setMobileEditMode(false);
  }, [path]);

  const language = useMemo(() => getMonacoLanguage(ext), [ext]);
  const lines = useMemo(() => String(value || "").split("\n"), [value]);
  const highlightedHtml = useMemo(
    () => (isMobile || monacoFailed ? highlightWithPrism(value, ext) : ""),
    [value, ext, isMobile, monacoFailed]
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
      const next = `${value.slice(0, start)}  ${value.slice(end)}`;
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
    const before = String(value || "").slice(0, el.selectionStart || 0);
    const parts = before.split("\n");
    onCursorRef.current({ line: parts.length, col: (parts[parts.length - 1] || "").length + 1 });
  };

  if (isMobile || monacoFailed) {
    const surfaceBg = isDark ? "bg-[#1e1e1e] text-[#d4d4d4]" : "bg-[#ffffff] text-[#24292e]";
    const gutterBg = isDark ? "bg-[#18181b] text-[#6e7681] border-[#2b2b30]" : "bg-[#f6f8fa] text-[#8c959f] border-[#e1e4e8]";
    return (
      <div className={`relative flex-1 flex flex-col min-h-0 h-full w-full overflow-hidden ${surfaceBg}`}>
        {!readOnly && (
          <div className={`flex items-center justify-between px-3 py-1.5 border-b text-[11px] shrink-0 ${isDark ? "border-[#2b2b30] bg-[#252526]" : "border-[#e1e4e8] bg-[#f3f3f3]"}`}>
            <span className="font-mono opacity-75">{lines.length} lines · {language}</span>
            <button
              type="button"
              onClick={() => {
                setMobileEditMode((v) => !v);
                setTimeout(() => textareaRef.current?.focus(), 40);
              }}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                mobileEditMode
                  ? "bg-primary text-white"
                  : isDark
                  ? "bg-[#323236] text-zinc-200"
                  : "bg-black/8 text-zinc-800"
              }`}
            >
              {mobileEditMode ? <><Eye className="size-3" /><span>Highlight</span></> : <><Pencil className="size-3" /><span>Edit Code</span></>}
            </button>
          </div>
        )}

        {mobileEditMode && !readOnly ? (
          <div className="flex-1 flex min-h-0 overflow-hidden">
            <div
              ref={gutterRef}
              aria-hidden="true"
              className={`w-10 py-3 pr-2 text-right font-mono text-[12px] leading-6 select-none overflow-hidden border-r shrink-0 ${gutterBg}`}
            >
              {lines.map((_, idx) => (
                <div key={idx}>{idx + 1}</div>
              ))}
            </div>
            <textarea
              ref={textareaRef}
              value={value}
              onChange={(e) => {
                onChange?.(e.target.value);
                updateTextareaCursor(e.target);
              }}
              onClick={(e) => updateTextareaCursor(e.currentTarget)}
              onKeyUp={(e) => updateTextareaCursor(e.currentTarget)}
              onKeyDown={handleTextareaKeyDown}
              onScroll={(e) => {
                if (gutterRef.current) gutterRef.current.scrollTop = e.currentTarget.scrollTop;
              }}
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
              className={`flex-1 min-w-0 h-full p-3 font-mono text-[12.5px] leading-6 bg-transparent resize-none focus:outline-none custom-scrollbar ${
                wordWrap ? "whitespace-pre-wrap break-words" : "whitespace-pre overflow-x-auto"
              }`}
            />
          </div>
        ) : (
          <div
            className="flex-1 overflow-auto custom-scrollbar"
            onDoubleClick={() => {
              if (!readOnly) setMobileEditMode(true);
            }}
          >
            <div className="flex min-h-full min-w-max">
              <div
                aria-hidden="true"
                className={`w-10 py-3 pr-2 text-right font-mono text-[12px] leading-6 select-none border-r shrink-0 sticky left-0 ${gutterBg}`}
              >
                {lines.map((_, idx) => (
                  <div key={idx}>{idx + 1}</div>
                ))}
              </div>
              <pre className={`prism-code flex-1 p-3 m-0 font-mono text-[12.5px] leading-6 ${wordWrap ? "whitespace-pre-wrap break-words" : "whitespace-pre"}`}>
                <code dangerouslySetInnerHTML={{ __html: highlightedHtml || "&nbsp;" }} />
              </pre>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className={`flex-1 min-h-0 h-full w-full overflow-hidden ${isDark ? "bg-[#1e1e1e]" : "bg-[#ffffff]"}`}>
      <MonacoEditor
        path={path || "untitled.txt"}
        language={language}
        value={value}
        theme={isDark ? "vs-dark" : "vs"}
        loading={
          <div className={`h-full w-full flex items-center justify-center gap-2 text-xs font-mono ${isDark ? "bg-[#1e1e1e] text-zinc-400" : "bg-white text-zinc-500"}`}>
            <Loader2 className="size-4 animate-spin text-primary" />
            <span>Loading VS Code editor...</span>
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
          lineHeight: 21,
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
          padding: { top: 10, bottom: 16 },
          overviewRulerLanes: 0,
          automaticLayout: true,
        }}
      />
    </div>
  );
}
