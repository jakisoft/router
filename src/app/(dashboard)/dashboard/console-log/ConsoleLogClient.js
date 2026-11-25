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
} from "lucide-react";
import { Card } from "@/shared/components";
import { CONSOLE_LOG_CONFIG } from "@/shared/constants/config";

const LOG_LEVELS = ["ALL", "INFO", "WARN", "ERROR", "DEBUG", "LOG"];

const LOG_LEVEL_STYLES = {
  LOG: {
    text: "text-emerald-300",
    badge: "bg-emerald-500/15 text-emerald-400 border-emerald-500/30",
    row: "",
  },
  INFO: {
    text: "text-sky-300",
    badge: "bg-sky-500/15 text-sky-400 border-sky-500/30",
    row: "",
  },
  WARN: {
    text: "text-amber-300",
    badge: "bg-amber-500/15 text-amber-400 border-amber-500/30",
    row: "border-l-2 border-amber-500/70 bg-amber-500/[0.04]",
  },
  ERROR: {
    text: "text-rose-300",
    badge: "bg-rose-500/15 text-rose-400 border-rose-500/30",
    row: "border-l-2 border-rose-500/80 bg-rose-500/[0.06]",
  },
  DEBUG: {
    text: "text-purple-300",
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

export default function ConsoleLogClient() {
  const [logs, setLogs] = useState([]);
  const [connected, setConnected] = useState(false);
  const [paused, setPaused] = useState(false);
  const [activeFilter, setActiveFilter] = useState("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [autoScroll, setAutoScroll] = useState(true);
  const [wrapLines, setWrapLines] = useState(true);
  const [copied, setCopied] = useState(false);
  const logContainerRef = useRef(null);
  const pausedRef = useRef(false);
  const bufferedWhilePausedRef = useRef([]);

  useEffect(() => {
    pausedRef.current = paused;
    if (!paused && bufferedWhilePausedRef.current.length > 0) {
      const queued = bufferedWhilePausedRef.current.splice(0);
      setLogs((prev) => [...prev, ...queued].slice(-CONSOLE_LOG_CONFIG.maxLines));
    }
  }, [paused]);

  const handleClear = async () => {
    try {
      await fetch("/api/translator/console-logs", { method: "DELETE" });
      bufferedWhilePausedRef.current = [];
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
            return;
          }
          setLogs((prev) => [...prev, msg.line].slice(-CONSOLE_LOG_CONFIG.maxLines));
        } else if (msg.type === "lines") {
          if (pausedRef.current) {
            bufferedWhilePausedRef.current.push(...(msg.lines || []));
            return;
          }
          setLogs((prev) => [...prev, ...(msg.lines || [])].slice(-CONSOLE_LOG_CONFIG.maxLines));
        } else if (msg.type === "clear") {
          bufferedWhilePausedRef.current = [];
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

  const handleCopyLogs = async () => {
    const text = filteredLogs.map((l) => l.raw).join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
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
    <div className="flex flex-col gap-5 min-w-0">
      <Card padding="md" className="flex flex-col gap-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between pb-3 border-b border-border/60">
          <div className="flex items-center gap-3 min-w-0">
            <div className="size-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <Terminal className="size-4" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-semibold text-text-main uppercase tracking-wider">
                  Runtime Console
                </h2>
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium border ${
                    paused
                      ? "bg-amber-500/10 text-amber-500 border-amber-500/25"
                      : connected
                      ? "bg-emerald-500/10 text-emerald-500 border-emerald-500/25"
                      : "bg-rose-500/10 text-rose-500 border-rose-500/25"
                  }`}
                >
                  <Radio className={`size-2.5 ${connected && !paused ? "animate-pulse" : ""}`} />
                  {paused ? "Paused" : connected ? "Live SSE" : "Disconnected"}
                </span>
              </div>
              <p className="text-xs text-text-muted mt-0.5 font-mono">
                Showing {filteredLogs.length} of {logs.length} buffered lines (max {CONSOLE_LOG_CONFIG.maxLines})
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              onClick={() => setPaused((p) => !p)}
              className={`inline-flex items-center gap-1.5 px-3 h-8 rounded-xl border text-xs font-medium transition-colors cursor-pointer ${
                paused
                  ? "bg-amber-500/10 text-amber-500 border-amber-500/30"
                  : "bg-surface text-text-muted hover:text-text-main border-border/70 hover:bg-surface-2"
              }`}
              title={paused ? "Resume log stream" : "Pause log stream"}
            >
              {paused ? <Play className="size-3.5" /> : <Pause className="size-3.5" />}
              <span>{paused ? "Resume" : "Pause"}</span>
            </button>

            <button
              onClick={() => setAutoScroll((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 px-3 h-8 rounded-xl border text-xs font-medium transition-colors cursor-pointer ${
                autoScroll
                  ? "bg-primary/10 text-primary border-primary/30"
                  : "bg-surface text-text-muted hover:text-text-main border-border/70 hover:bg-surface-2"
              }`}
              title="Auto scroll to latest line"
            >
              <ArrowDownCircle className="size-3.5" />
              <span className="hidden sm:inline">Auto-scroll</span>
            </button>

            <button
              onClick={() => setWrapLines((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 px-3 h-8 rounded-xl border text-xs font-medium transition-colors cursor-pointer ${
                wrapLines
                  ? "bg-primary/10 text-primary border-primary/30"
                  : "bg-surface text-text-muted hover:text-text-main border-border/70 hover:bg-surface-2"
              }`}
              title="Toggle word wrap"
            >
              <WrapText className="size-3.5" />
              <span className="hidden sm:inline">Wrap</span>
            </button>

            <button
              onClick={handleCopyLogs}
              disabled={filteredLogs.length === 0}
              className="inline-flex items-center gap-1.5 px-3 h-8 rounded-xl border border-border/70 bg-surface hover:bg-surface-2 text-text-muted hover:text-text-main text-xs font-medium transition-colors cursor-pointer disabled:opacity-40"
              title="Copy visible logs"
            >
              {copied ? <Check className="size-3.5 text-emerald-500" /> : <Copy className="size-3.5" />}
              <span className="hidden sm:inline">{copied ? "Copied" : "Copy"}</span>
            </button>

            <button
              onClick={handleDownloadLogs}
              disabled={filteredLogs.length === 0}
              className="inline-flex items-center gap-1.5 px-3 h-8 rounded-xl border border-border/70 bg-surface hover:bg-surface-2 text-text-muted hover:text-text-main text-xs font-medium transition-colors cursor-pointer disabled:opacity-40"
              title="Download log file"
            >
              <Download className="size-3.5" />
              <span className="hidden sm:inline">Export</span>
            </button>

            <button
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
          <div className="flex items-center gap-1 rounded-xl border border-border/70 bg-surface-2 p-1 overflow-x-auto custom-scrollbar">
            {LOG_LEVELS.map((level) => {
              const active = activeFilter === level;
              const count = levelCounts[level] || 0;
              return (
                <button
                  key={level}
                  onClick={() => setActiveFilter(level)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-mono font-medium transition-all cursor-pointer whitespace-nowrap ${
                    active
                      ? "bg-surface text-text-main font-semibold shadow-xs"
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

          <div className="relative w-full sm:w-64">
            <Search className="size-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-text-muted pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter logs by keyword..."
              className="w-full h-9 pl-8 pr-8 rounded-xl border border-border/70 bg-surface-2/80 text-xs text-text-main placeholder:text-text-muted/60 focus:outline-none focus:ring-2 focus:ring-brand-500/30 focus:border-brand-500/50 transition-all"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery("")}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 text-text-muted hover:text-text-main rounded cursor-pointer"
                aria-label="Clear search"
              >
                <X className="size-3.5" />
              </button>
            )}
          </div>
        </div>
      </Card>

      <div className="relative rounded-2xl border border-border/70 bg-[#0d1017] shadow-2xs overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-4 py-2.5 border-b border-white/10 bg-[#131722] text-[11px] text-zinc-400 font-mono">
          <div className="flex items-center gap-2 min-w-0">
            <span className={`size-2 rounded-full shrink-0 ${connected && !paused ? "bg-emerald-400" : paused ? "bg-amber-400" : "bg-rose-400"}`} />
            <span className="font-semibold text-zinc-200 truncate">stream / runtime.log</span>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <span className="hidden sm:inline">{wrapLines ? "Wrap: ON" : "Wrap: OFF"}</span>
            <span>{filteredLogs.length} lines</span>
          </div>
        </div>

        <div
          ref={logContainerRef}
          className="p-2 sm:p-3 text-xs font-mono h-[calc(100dvh-310px)] min-h-[380px] overflow-auto custom-scrollbar divide-y divide-white/[0.04] text-zinc-200"
        >
          {filteredLogs.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full text-center py-16 text-zinc-500">
              <Terminal className="size-8 mb-2 opacity-40" />
              <p className="text-sm font-medium text-zinc-400">No console logs matching filter</p>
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
                  className={`flex items-start gap-2.5 py-1.5 px-2 hover:bg-white/[0.04] rounded-md transition-colors ${style.row}`}
                >
                  <span className="text-[10px] text-zinc-600 select-none shrink-0 w-8 text-right pt-0.5">
                    {log.id}
                  </span>
                  <span
                    className={`text-[9px] px-1.5 py-0.5 rounded font-semibold shrink-0 uppercase border ${style.badge}`}
                  >
                    {log.level}
                  </span>
                  {log.timestamp && (
                    <span className="text-[10px] text-zinc-500 shrink-0 pt-0.5 hidden md:inline">
                      {log.timestamp}
                    </span>
                  )}
                  {log.tag && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/[0.07] text-zinc-300 border border-white/10 shrink-0">
                      {log.tag}
                    </span>
                  )}
                  <span
                    className={`flex-1 min-w-0 leading-relaxed ${style.text} ${
                      wrapLines ? "break-all whitespace-pre-wrap" : "whitespace-pre"
                    }`}
                  >
                    {log.content}
                  </span>
                </div>
              );
            })
          )}
        </div>

        {!autoScroll && filteredLogs.length > 0 && (
          <button
            onClick={() => {
              setAutoScroll(true);
              scrollToBottom();
            }}
            className="absolute bottom-4 right-4 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-primary text-white text-xs font-medium shadow-lg hover:bg-primary/90 transition-colors cursor-pointer"
          >
            <ArrowDown className="size-3.5" />
            <span>Jump to latest</span>
          </button>
        )}
      </div>
    </div>
  );
}
