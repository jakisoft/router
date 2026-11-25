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
  Filter,
  X,
} from "lucide-react";
import { CONSOLE_LOG_CONFIG } from "@/shared/constants/config";

const LOG_LEVELS = ["ALL", "LOG", "INFO", "WARN", "ERROR", "DEBUG"];

const LOG_LEVEL_STYLES = {
  LOG: { text: "text-emerald-400", badge: "bg-emerald-500/10 text-emerald-400 border-emerald-500/20" },
  INFO: { text: "text-sky-400", badge: "bg-sky-500/10 text-sky-400 border-sky-500/20" },
  WARN: { text: "text-amber-400", badge: "bg-amber-500/10 text-amber-400 border-amber-500/20" },
  ERROR: { text: "text-rose-400", badge: "bg-rose-500/10 text-rose-400 border-rose-500/20" },
  DEBUG: { text: "text-purple-400", badge: "bg-purple-500/10 text-purple-400 border-purple-500/20" },
};

function parseLogLine(line) {
  const match = line.match(/^\[([^\]]+)\]/);
  if (match) {
    const tag = match[1].toUpperCase();
    const rest = line.slice(match[0].length).trim();
    return { level: tag, content: rest, raw: line };
  }
  return { level: "LOG", content: line, raw: line };
}

export default function ConsoleLogClient() {
  const [logs, setLogs] = useState([]);
  const [connected, setConnected] = useState(false);
  const [activeFilter, setActiveFilter] = useState("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [autoScroll, setAutoScroll] = useState(true);
  const [copied, setCopied] = useState(false);
  const logContainerRef = useRef(null);

  const handleClear = async () => {
    try {
      await fetch("/api/translator/console-logs", { method: "DELETE" });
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
          setLogs(msg.logs.slice(-CONSOLE_LOG_CONFIG.maxLines));
        } else if (msg.type === "line") {
          setLogs((prev) => {
            const next = [...prev, msg.line];
            return next.length > CONSOLE_LOG_CONFIG.maxLines
              ? next.slice(-CONSOLE_LOG_CONFIG.maxLines)
              : next;
          });
        } else if (msg.type === "lines") {
          setLogs((prev) => {
            const next = [...prev, ...msg.lines];
            return next.length > CONSOLE_LOG_CONFIG.maxLines
              ? next.slice(-CONSOLE_LOG_CONFIG.maxLines)
              : next;
          });
        } else if (msg.type === "clear") {
          setLogs([]);
        }
      } catch (err) {
        console.error("Error parsing console event:", err);
      }
    };

    es.onerror = () => setConnected(false);

    return () => es.close();
  }, []);

  const parsedLogs = useMemo(() => {
    return logs.map((line, idx) => ({ id: idx, ...parseLogLine(line) }));
  }, [logs]);

  const filteredLogs = useMemo(() => {
    return parsedLogs.filter((log) => {
      if (activeFilter !== "ALL" && log.level !== activeFilter) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return log.raw.toLowerCase().includes(q);
      }
      return true;
    });
  }, [parsedLogs, activeFilter, searchQuery]);

  useEffect(() => {
    if (!autoScroll || !logContainerRef.current) return;
    logContainerRef.current.scrollTop = logContainerRef.current.scrollHeight;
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
    <div className="flex flex-col gap-3 min-w-0">
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between p-3 rounded-2xl border border-border/80 bg-surface/80 backdrop-blur-md shadow-xs">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="size-8 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
            <Terminal className="size-4" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-semibold text-text-main">Developer Console</h2>
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium border ${
                  connected
                    ? "bg-emerald-500/10 text-emerald-500 border-emerald-500/20"
                    : "bg-rose-500/10 text-rose-500 border-rose-500/20"
                }`}
              >
                <Radio className={`size-2.5 ${connected ? "animate-pulse" : ""}`} />
                {connected ? "Live SSE" : "Disconnected"}
              </span>
            </div>
            <p className="text-[11px] text-text-muted">
              {filteredLogs.length} lines displayed ({logs.length} total)
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap sm:flex-nowrap">
          <div className="relative w-full sm:w-44">
            <Search className="size-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-text-muted pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search logs..."
              className="w-full h-8 pl-8 pr-7 rounded-lg border border-border/80 bg-surface text-xs text-text-main placeholder:text-text-muted/60 focus:outline-none focus:border-primary/50 transition-all"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery("")}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 p-0.5 text-text-muted hover:text-text-main rounded"
              >
                <X className="size-3" />
              </button>
            )}
          </div>

          <button
            onClick={() => setAutoScroll((prev) => !prev)}
            className={`flex items-center gap-1 px-2.5 h-8 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
              autoScroll
                ? "bg-primary/10 text-primary border-primary/30"
                : "bg-surface text-text-muted hover:text-text-main border-border/80"
            }`}
            title="Auto scroll to bottom on new messages"
          >
            <ArrowDownCircle className="size-3.5" />
            <span className="hidden sm:inline">Auto-scroll</span>
          </button>

          <button
            onClick={handleCopyLogs}
            disabled={filteredLogs.length === 0}
            className="flex items-center gap-1 px-2.5 h-8 rounded-lg border border-border/80 bg-surface hover:bg-surface-2 text-text-muted hover:text-text-main text-xs font-medium transition-colors cursor-pointer disabled:opacity-40"
            title="Copy logs to clipboard"
          >
            {copied ? <Check className="size-3.5 text-emerald-500" /> : <Copy className="size-3.5" />}
            <span className="hidden sm:inline">{copied ? "Copied" : "Copy"}</span>
          </button>

          <button
            onClick={handleDownloadLogs}
            disabled={filteredLogs.length === 0}
            className="flex items-center gap-1 px-2.5 h-8 rounded-lg border border-border/80 bg-surface hover:bg-surface-2 text-text-muted hover:text-text-main text-xs font-medium transition-colors cursor-pointer disabled:opacity-40"
            title="Download log file"
          >
            <Download className="size-3.5" />
            <span className="hidden sm:inline">Export</span>
          </button>

          <button
            onClick={handleClear}
            className="flex items-center gap-1 px-2.5 h-8 rounded-lg border border-rose-500/30 bg-rose-500/10 text-rose-500 hover:bg-rose-500/20 text-xs font-medium transition-colors cursor-pointer"
            title="Clear console output"
          >
            <Trash2 className="size-3.5" />
            <span className="hidden sm:inline">Clear</span>
          </button>
        </div>
      </div>

      <div className="flex items-center gap-1.5 overflow-x-auto custom-scrollbar pb-1 -mx-1 px-1">
        {LOG_LEVELS.map((level) => {
          const active = activeFilter === level;
          const style = LOG_LEVEL_STYLES[level];
          return (
            <button
              key={level}
              onClick={() => setActiveFilter(level)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-mono font-medium transition-all cursor-pointer whitespace-nowrap ${
                active
                  ? "bg-text-main text-surface shadow-xs font-semibold"
                  : "bg-surface text-text-muted hover:text-text-main border border-border/60 hover:bg-surface-2"
              }`}
            >
              {level}
            </button>
          );
        })}
      </div>

      <div className="relative rounded-2xl border border-[#27272a] bg-[#0c0d0e] shadow-xl overflow-hidden">
        <div className="flex items-center justify-between gap-2 px-4 py-2 border-b border-[#27272a] bg-[#121316] text-[11px] text-[#71717a] font-mono">
          <div className="flex items-center gap-2 min-w-0">
            <span className="size-2.5 shrink-0 rounded-full bg-[#ef4444]/80" />
            <span className="size-2.5 shrink-0 rounded-full bg-[#f59e0b]/80" />
            <span className="size-2.5 shrink-0 rounded-full bg-[#10b981]/80" />
            <span className="ml-2 font-medium truncate">terminal / runtime.log</span>
          </div>
          <span className="shrink-0">Max: {CONSOLE_LOG_CONFIG.maxLines} lines</span>
        </div>

        <div
          ref={logContainerRef}
          className="p-3 sm:p-4 text-xs font-mono h-[calc(100dvh-270px)] min-h-[350px] overflow-y-auto custom-scrollbar space-y-1 text-[#e4e4e7]"
        >
          {filteredLogs.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full text-center py-16 text-[#71717a]">
              <Terminal className="size-8 mb-2 opacity-40" />
              <p className="text-sm font-medium">No console logs available</p>
              <p className="text-xs text-[#52525b] mt-0.5">
                Incoming router requests and system events will stream here live.
              </p>
            </div>
          ) : (
            filteredLogs.map((log) => {
              const style = LOG_LEVEL_STYLES[log.level] || LOG_LEVEL_STYLES.LOG;
              return (
                <div
                  key={log.id}
                  className="flex items-start gap-2.5 py-0.5 hover:bg-white/[0.03] px-1.5 rounded transition-colors group"
                >
                  <span className="text-[10px] text-[#52525b] select-none shrink-0 w-8 text-right font-mono mt-0.5">
                    {log.id + 1}
                  </span>
                  <span
                    className={`text-[9px] px-1.5 py-0.2 rounded font-mono font-semibold shrink-0 uppercase border ${style.badge}`}
                  >
                    {log.level}
                  </span>
                  <span className={`flex-1 break-all whitespace-pre-wrap leading-relaxed ${style.text}`}>
                    {log.content}
                  </span>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
