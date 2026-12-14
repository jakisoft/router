"use client";

import { useState, useEffect, useRef, useMemo } from "react";
import {
  Terminal,
  Trash2,
  Copy,
  Check,
  Download,
  Search,
  Radio,
  ArrowDownCircle,
  Pause,
  Play,
  WrapText,
  X,
  ArrowDown,
  AlertTriangle,
  AlertCircle,
  Info,
  Activity,
} from "lucide-react";
import { Card } from "@/shared/components";
import { CONSOLE_LOG_CONFIG } from "@/shared/constants/config";

const LOG_LEVELS = ["ALL", "INFO", "WARN", "ERROR", "DEBUG", "LOG"];

const LOG_LEVEL_STYLES = {
  LOG: {
    text: "text-emerald-300/95",
    badge: "bg-emerald-500/15 text-emerald-400 border-emerald-500/30",
    row: "",
  },
  INFO: {
    text: "text-sky-300/95",
    badge: "bg-sky-500/15 text-sky-400 border-sky-500/30",
    row: "",
  },
  WARN: {
    text: "text-amber-300",
    badge: "bg-amber-500/15 text-amber-400 border-amber-500/30",
    row: "border-l-2 border-amber-500/75 bg-amber-500/[0.06]",
  },
  ERROR: {
    text: "text-rose-300",
    badge: "bg-rose-500/15 text-rose-400 border-rose-500/30",
    row: "border-l-2 border-rose-500/85 bg-rose-500/[0.08]",
  },
  DEBUG: {
    text: "text-purple-300/95",
    badge: "bg-purple-500/15 text-purple-400 border-purple-500/30",
    row: "",
  },
};

const KNOWN_LEVELS = new Set(["LOG", "INFO", "WARN", "WARNING", "ERROR", "ERR", "DEBUG"]);

function normalizeLevel(rawLevel) {
  const upper = rawLevel.toUpperCase();
  if (upper === "WARNING") return "WARN";
  if (upper === "ERR") return "ERROR";
  if (KNOWN_LEVELS.has(upper)) return upper;
  return null;
}

function parseLogLine(line) {
  let remaining = String(line || "");
  let timestamp = "";
  let level = null;
  let tag = "";

  const tsMatch = remaining.match(/^\[(\d{4}-\d{2}-\d{2}[T\s]\d{2}:\d{2}:\d{2}(?:\.\d+)?Z?)\]\s*/);
  if (tsMatch) {
    timestamp = tsMatch[1].replace("T", " ").replace("Z", "");
    remaining = remaining.slice(tsMatch[0].length);
  }

  for (let i = 0; i < 2; i++) {
    const bracketMatch = remaining.match(/^\[([^\]]+)\]\s*/);
    if (!bracketMatch) break;
    const token = bracketMatch[1].trim();
    const normalized = normalizeLevel(token);
    if (normalized && !level) {
      level = normalized;
    } else if (!tag) {
      tag = token;
    }
    remaining = remaining.slice(bracketMatch[0].length);
  }

  if (!level) {
    const lower = remaining.toLowerCase();
    if (lower.includes("error") || lower.includes("exception") || lower.includes("failed") || lower.includes("fatal")) {
      level = "ERROR";
    } else if (lower.includes("warn") || lower.includes("deprecated")) {
      level = "WARN";
    } else {
      level = "LOG";
    }
  }

  return {
    level,
    tag,
    timestamp,
    content: remaining || line,
    raw: line,
  };
}

function HighlightedText({ text, query }) {
  const q = query.trim();
  if (!q) return text;
  const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const parts = String(text).split(new RegExp(`(${escaped})`, "gi"));
  return parts.map((part, idx) =>
    part.toLowerCase() === q.toLowerCase() ? (
      <mark key={idx} className="rounded bg-amber-400/30 text-amber-100 px-0.5">
        {part}
      </mark>
    ) : (
      part
    )
  );
}

export default function ConsoleLogClient() {
  const [logs, setLogs] = useState([]);
  const [connected, setConnected] = useState(false);
  const [paused, setPaused] = useState(false);
  const [queuedCount, setQueuedCount] = useState(0);
  const [activeFilter, setActiveFilter] = useState("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [autoScroll, setAutoScroll] = useState(true);
  const [wrapLines, setWrapLines] = useState(true);
  const [copied, setCopied] = useState(false);
  const [copiedLineId, setCopiedLineId] = useState(null);
  const logContainerRef = useRef(null);
  const pausedRef = useRef(false);
  const bufferedWhilePausedRef = useRef([]);

  useEffect(() => {
    pausedRef.current = paused;
    if (!paused && bufferedWhilePausedRef.current.length > 0) {
      const queued = bufferedWhilePausedRef.current.splice(0);
      setQueuedCount(0);
      setLogs((prev) => [...prev, ...queued].slice(-CONSOLE_LOG_CONFIG.maxLines));
    }
  }, [paused]);

  const handleClear = async () => {
    try {
      await fetch("/api/translator/console-logs", { method: "DELETE" });
      bufferedWhilePausedRef.current = [];
      setQueuedCount(0);
      setLogs([]);
    } catch (err) {
      console.error("Failed to clear console logs:", err);
    }
  };

  useEffect(() => {
    const es = new EventSource("/api/translator/console-logs/stream");

    es.onopen = () => setConnected(true);

    es.onmessage = (e) => {
      try {
        const msg = JSON.parse(e.data);
        if (msg.type === "init") {
          setLogs((msg.logs || []).slice(-CONSOLE_LOG_CONFIG.maxLines));
        } else if (msg.type === "line") {
          if (pausedRef.current) {
            bufferedWhilePausedRef.current.push(msg.line);
            setQueuedCount(bufferedWhilePausedRef.current.length);
            return;
          }
          setLogs((prev) => [...prev, msg.line].slice(-CONSOLE_LOG_CONFIG.maxLines));
        } else if (msg.type === "lines") {
          if (pausedRef.current) {
            bufferedWhilePausedRef.current.push(...(msg.lines || []));
            setQueuedCount(bufferedWhilePausedRef.current.length);
            return;
          }
          setLogs((prev) => [...prev, ...(msg.lines || [])].slice(-CONSOLE_LOG_CONFIG.maxLines));
        } else if (msg.type === "clear") {
          bufferedWhilePausedRef.current = [];
          setQueuedCount(0);
          setLogs([]);
        }
      } catch (err) {
        console.error("Error parsing console event:", err);
      }
    };

    es.onerror = () => setConnected(false);

    return () => es.close();
  }, []);

  const parsedLogs = useMemo(
    () => logs.map((line, idx) => ({ id: idx + 1, ...parseLogLine(line) })),
    [logs]
  );

  const levelCounts = useMemo(() => {
    const counts = { ALL: parsedLogs.length, LOG: 0, INFO: 0, WARN: 0, ERROR: 0, DEBUG: 0 };
    for (const item of parsedLogs) {
      counts[item.level] = (counts[item.level] || 0) + 1;
    }
    return counts;
  }, [parsedLogs]);

  const filteredLogs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return parsedLogs.filter((log) => {
      if (activeFilter !== "ALL" && log.level !== activeFilter) return false;
      if (q && !log.raw.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [parsedLogs, activeFilter, searchQuery]);

  const scrollToBottom = () => {
    if (logContainerRef.current) {
      logContainerRef.current.scrollTop = logContainerRef.current.scrollHeight;
    }
  };

  useEffect(() => {
    if (autoScroll) scrollToBottom();
  }, [filteredLogs, autoScroll]);

  const handleContainerScroll = () => {
    const el = logContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    if (distanceFromBottom > 60 && autoScroll) {
      setAutoScroll(false);
    } else if (distanceFromBottom <= 20 && !autoScroll) {
      setAutoScroll(true);
    }
  };

  const handleCopyLogs = async () => {
    const text = filteredLogs.map((l) => l.raw).join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {}
  };

  const handleCopyLine = async (log) => {
    try {
      await navigator.clipboard.writeText(log.raw);
      setCopiedLineId(log.id);
      setTimeout(() => setCopiedLineId(null), 1500);
    } catch {}
  };

  const handleDownloadLogs = () => {
    const text = filteredLogs.map((l) => l.raw).join("\n");
    const blob = new Blob([text], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `jakyrouter-console-${new Date().toISOString().slice(0, 10)}.log`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex flex-col gap-4 min-w-0">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="glass-card rounded-2xl p-3.5 flex items-center justify-between gap-2">
          <div>
            <p className="text-[10px] uppercase tracking-wider text-text-muted font-semibold">Buffered Lines</p>
            <p className="text-xl font-bold font-mono text-text-main mt-0.5">{logs.length}</p>
          </div>
          <div className="size-8 rounded-xl bg-primary/12 text-primary flex items-center justify-center">
            <Activity className="size-4" />
          </div>
        </div>

        <div className="glass-card rounded-2xl p-3.5 flex items-center justify-between gap-2">
          <div>
            <p className="text-[10px] uppercase tracking-wider text-text-muted font-semibold">Info / Log</p>
            <p className="text-xl font-bold font-mono text-sky-500 mt-0.5">{levelCounts.INFO + levelCounts.LOG}</p>
          </div>
          <div className="size-8 rounded-xl bg-sky-500/12 text-sky-500 flex items-center justify-center">
            <Info className="size-4" />
          </div>
        </div>

        <div className="glass-card rounded-2xl p-3.5 flex items-center justify-between gap-2">
          <div>
            <p className="text-[10px] uppercase tracking-wider text-text-muted font-semibold">Warnings</p>
            <p className="text-xl font-bold font-mono text-amber-500 mt-0.5">{levelCounts.WARN}</p>
          </div>
          <div className="size-8 rounded-xl bg-amber-500/12 text-amber-500 flex items-center justify-center">
            <AlertTriangle className="size-4" />
          </div>
        </div>

        <div className="glass-card rounded-2xl p-3.5 flex items-center justify-between gap-2">
          <div>
            <p className="text-[10px] uppercase tracking-wider text-text-muted font-semibold">Errors</p>
            <p className="text-xl font-bold font-mono text-rose-500 mt-0.5">{levelCounts.ERROR}</p>
          </div>
          <div className="size-8 rounded-xl bg-rose-500/12 text-rose-500 flex items-center justify-center">
            <AlertCircle className="size-4" />
          </div>
        </div>
      </div>

      <Card padding="sm" className="flex flex-col gap-3.5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between pb-3 border-b border-border/60">
          <div className="flex items-center gap-3 min-w-0">
            <div className="size-9 rounded-2xl bg-primary/12 text-primary ring-1 ring-primary/20 flex items-center justify-center shrink-0">
              <Terminal className="size-4" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-semibold text-text-main tracking-tight">
                  Runtime Console
                </h2>
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-semibold border ${
                    paused
                      ? "bg-amber-500/12 text-amber-500 border-amber-500/25"
                      : connected
                      ? "bg-emerald-500/12 text-emerald-500 border-emerald-500/25"
                      : "bg-rose-500/12 text-rose-500 border-rose-500/25"
                  }`}
                >
                  <Radio className={`size-2.5 ${connected && !paused ? "animate-pulse" : ""}`} />
                  {paused ? `Paused${queuedCount > 0 ? ` (+${queuedCount})` : ""}` : connected ? "Live SSE" : "Disconnected"}
                </span>
              </div>
              <p className="text-[11px] text-text-muted mt-0.5 font-mono">
                Showing {filteredLogs.length} of {logs.length} lines · buffer max {CONSOLE_LOG_CONFIG.maxLines}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setPaused((p) => !p)}
              className={`inline-flex items-center gap-1.5 px-3 h-8 rounded-xl border text-xs font-medium transition-all cursor-pointer ${
                paused
                  ? "bg-amber-500/12 text-amber-500 border-amber-500/30"
                  : "glass-pill text-text-muted hover:text-text-main hover:border-primary/35"
              }`}
              title={paused ? "Resume log stream" : "Pause log stream"}
            >
              {paused ? <Play className="size-3.5" /> : <Pause className="size-3.5" />}
              <span>{paused ? "Resume" : "Pause"}</span>
            </button>

            <button
              type="button"
              onClick={() => setAutoScroll((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 px-3 h-8 rounded-xl border text-xs font-medium transition-all cursor-pointer ${
                autoScroll
                  ? "bg-primary/12 text-primary border-primary/30"
                  : "glass-pill text-text-muted hover:text-text-main hover:border-primary/35"
              }`}
              title="Auto scroll to latest line"
            >
              <ArrowDownCircle className="size-3.5" />
              <span className="hidden sm:inline">Auto-scroll</span>
            </button>

            <button
              type="button"
              onClick={() => setWrapLines((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 px-3 h-8 rounded-xl border text-xs font-medium transition-all cursor-pointer ${
                wrapLines
                  ? "bg-primary/12 text-primary border-primary/30"
                  : "glass-pill text-text-muted hover:text-text-main hover:border-primary/35"
              }`}
              title="Toggle word wrap"
            >
              <WrapText className="size-3.5" />
              <span className="hidden sm:inline">Wrap</span>
            </button>

            <button
              type="button"
              onClick={handleCopyLogs}
              disabled={filteredLogs.length === 0}
              className="inline-flex items-center gap-1.5 px-3 h-8 rounded-xl glass-pill hover:border-primary/35 text-text-muted hover:text-text-main text-xs font-medium transition-all cursor-pointer disabled:opacity-40"
              title="Copy visible logs"
            >
              {copied ? <Check className="size-3.5 text-emerald-500" /> : <Copy className="size-3.5" />}
              <span className="hidden sm:inline">{copied ? "Copied" : "Copy"}</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadLogs}
              disabled={filteredLogs.length === 0}
              className="inline-flex items-center gap-1.5 px-3 h-8 rounded-xl glass-pill hover:border-primary/35 text-text-muted hover:text-text-main text-xs font-medium transition-all cursor-pointer disabled:opacity-40"
              title="Download log file"
            >
              <Download className="size-3.5" />
              <span className="hidden sm:inline">Export</span>
            </button>

            <button
              type="button"
              onClick={handleClear}
              className="inline-flex items-center gap-1.5 px-3 h-8 rounded-xl border border-rose-500/25 bg-rose-500/10 text-rose-500 hover:bg-rose-500/20 text-xs font-medium transition-colors cursor-pointer"
              title="Clear console buffer"
            >
              <Trash2 className="size-3.5" />
              <span className="hidden sm:inline">Clear</span>
            </button>
          </div>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-1 rounded-2xl glass-pill p-1 overflow-x-auto custom-scrollbar">
            {LOG_LEVELS.map((level) => {
              const active = activeFilter === level;
              const count = levelCounts[level] || 0;
              return (
                <button
                  key={level}
                  type="button"
                  onClick={() => setActiveFilter(level)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[11px] font-mono font-medium transition-all cursor-pointer whitespace-nowrap ${
                    active
                      ? "bg-white/90 dark:bg-white/15 text-text-main font-semibold shadow-2xs"
                      : "text-text-muted hover:text-text-main"
                  }`}
                >
                  <span>{level}</span>
                  <span
                    className={`px-1.5 py-0.2 rounded-full text-[10px] ${
                      level === "ERROR" && count > 0
                        ? "bg-rose-500/15 text-rose-500"
                        : level === "WARN" && count > 0
                        ? "bg-amber-500/15 text-amber-500"
                        : "bg-black/5 dark:bg-white/10 text-text-muted"
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="size-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-text-muted pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search keyword or module..."
              className="w-full h-9 pl-8 pr-8 rounded-xl glass-input text-xs text-text-main placeholder:text-text-muted/65 focus:outline-none transition-all"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 text-text-muted hover:text-text-main rounded-full cursor-pointer"
                aria-label="Clear search"
              >
                <X className="size-3.5" />
              </button>
            )}
          </div>
        </div>
      </Card>

      <div className="relative rounded-3xl border border-white/12 bg-[#0b0e14]/92 backdrop-blur-2xl shadow-[0_24px_60px_-14px_rgba(0,0,0,0.6)] overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-4 py-2.5 border-b border-white/10 bg-white/[0.03] text-[11px] text-zinc-400 font-mono">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex items-center gap-1.5 shrink-0">
              <span className="size-2.5 rounded-full bg-[#FF5F56]/90" />
              <span className="size-2.5 rounded-full bg-[#FFBD2E]/90" />
              <span className="size-2.5 rounded-full bg-[#27C93F]/90" />
            </div>
            <div className="flex items-center gap-2 min-w-0">
              <span className={`size-2 rounded-full shrink-0 ${connected && !paused ? "bg-emerald-400 animate-pulse" : paused ? "bg-amber-400" : "bg-rose-400"}`} />
              <span className="font-semibold text-zinc-200 truncate">jakyrouter / runtime.log</span>
            </div>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <span className="hidden sm:inline text-zinc-500">{wrapLines ? "Wrap: ON" : "Wrap: OFF"}</span>
            <span className="px-2 py-0.5 rounded-full bg-white/[0.06] text-zinc-300">{filteredLogs.length} lines</span>
          </div>
        </div>

        <div
          ref={logContainerRef}
          onScroll={handleContainerScroll}
          className="p-2.5 sm:p-3 text-xs font-mono h-[calc(100dvh-370px)] min-h-[380px] overflow-auto custom-scrollbar divide-y divide-white/[0.035] text-zinc-200"
        >
          {filteredLogs.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full text-center py-16 text-zinc-500">
              <Terminal className="size-8 mb-2.5 opacity-40" />
              <p className="text-sm font-medium text-zinc-300">No console logs matching filter</p>
              <p className="text-xs text-zinc-500 mt-1">
                Incoming router requests and system events stream here in real time.
              </p>
            </div>
          ) : (
            filteredLogs.map((log) => {
              const style = LOG_LEVEL_STYLES[log.level] || LOG_LEVEL_STYLES.LOG;
              return (
                <div
                  key={log.id}
                  className={`group flex items-start gap-2.5 py-1.5 px-2.5 hover:bg-white/[0.045] rounded-lg transition-colors ${style.row}`}
                >
                  <span className="text-[10px] text-zinc-600 select-none shrink-0 w-8 text-right pt-0.5">
                    {log.id}
                  </span>
                  <span
                    className={`text-[9px] px-1.5 py-0.5 rounded-md font-semibold shrink-0 uppercase border ${style.badge}`}
                  >
                    {log.level}
                  </span>
                  {log.timestamp && (
                    <span className="text-[10px] text-zinc-500 shrink-0 pt-0.5 hidden md:inline">
                      {log.timestamp}
                    </span>
                  )}
                  {log.tag && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-white/[0.07] text-zinc-300 border border-white/10 shrink-0">
                      {log.tag}
                    </span>
                  )}
                  <span
                    className={`flex-1 min-w-0 leading-relaxed ${style.text} ${
                      wrapLines ? "break-all whitespace-pre-wrap" : "whitespace-pre"
                    }`}
                  >
                    <HighlightedText text={log.content} query={searchQuery} />
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopyLine(log)}
                    className="opacity-0 group-hover:opacity-100 inline-flex items-center justify-center size-6 rounded-md bg-white/10 hover:bg-white/15 text-zinc-300 transition-all shrink-0 cursor-pointer"
                    title="Copy line"
                  >
                    {copiedLineId === log.id ? <Check className="size-3 text-emerald-400" /> : <Copy className="size-3" />}
                  </button>
                </div>
              );
            })
          )}
        </div>

        {!autoScroll && filteredLogs.length > 0 && (
          <button
            type="button"
            onClick={() => {
              setAutoScroll(true);
              scrollToBottom();
            }}
            className="absolute bottom-4 right-4 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-primary/90 backdrop-blur-xl text-white text-xs font-semibold shadow-xl ring-1 ring-white/20 hover:bg-primary transition-all cursor-pointer"
          >
            <ArrowDown className="size-3.5" />
            <span>Jump to latest</span>
          </button>
        )}
      </div>
    </div>
  );
}
