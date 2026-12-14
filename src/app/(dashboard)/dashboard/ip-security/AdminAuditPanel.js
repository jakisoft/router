"use client";

import { useCallback, useEffect, useState } from "react";
import { ShieldCheck, RefreshCw, Trash2, Search, Terminal, LogIn, Wrench, KeyRound, SlidersHorizontal } from "lucide-react";
import { Card } from "@/shared/components";

const CATEGORY_META = {
  all: { label: "All", icon: ShieldCheck, cls: "text-primary" },
  auth: { label: "Auth", icon: LogIn, cls: "text-emerald-500" },
  agent: { label: "VPS Agent", icon: Terminal, cls: "text-amber-500" },
  keys: { label: "API Keys", icon: KeyRound, cls: "text-sky-500" },
  settings: { label: "Settings", icon: SlidersHorizontal, cls: "text-violet-500" },
  maintenance: { label: "Maintenance", icon: Wrench, cls: "text-rose-500" },
};

export default function AdminAuditPanel({ embedded = false }) {
  const [entries, setEntries] = useState([]);
  const [category, setCategory] = useState("all");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ category, search, limit: "80" });
      const res = await fetch(`/api/admin/audit?${params}`, { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setEntries(Array.isArray(data.entries) ? data.entries : []);
      }
    } catch {
    } finally {
      setLoading(false);
    }
  }, [category, search]);

  useEffect(() => {
    load();
  }, [load]);

  const handleClear = async () => {
    try {
      await fetch("/api/admin/audit", { method: "DELETE" });
      setEntries([]);
    } catch {}
  };

  const inner = (
    <div className="space-y-4">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 overflow-x-auto custom-scrollbar pb-0.5">
          {Object.entries(CATEGORY_META).map(([key, meta]) => (
            <button
              key={key}
              type="button"
              onClick={() => setCategory(key)}
              className={`h-8 px-3 rounded-xl text-xs font-medium shrink-0 transition-colors cursor-pointer ${
                category === key
                  ? "bg-primary text-white shadow-xs"
                  : "glass-pill text-text-muted hover:text-text-main"
              }`}
            >
              {meta.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <div className="relative flex-1 sm:w-56">
            <Search className="size-3.5 text-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter audit events..."
              className="w-full h-8 pl-8 pr-3 rounded-xl glass-input text-xs text-text-main focus:outline-none"
            />
          </div>
          <button
            type="button"
            onClick={load}
            disabled={loading}
            className="inline-flex items-center justify-center size-8 rounded-xl glass-pill text-text-muted hover:text-text-main hover:border-primary/35 cursor-pointer shrink-0"
            title="Refresh audit log"
          >
            <RefreshCw className={`size-3.5 ${loading ? "animate-spin" : ""}`} />
          </button>
          {entries.length > 0 && (
            <button
              type="button"
              onClick={handleClear}
              className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-xl border border-rose-500/25 bg-rose-500/10 text-rose-500 hover:bg-rose-500/20 text-xs font-medium cursor-pointer shrink-0"
            >
              <Trash2 className="size-3.5" />
              <span className="hidden sm:inline">Clear</span>
            </button>
          )}
        </div>
      </div>

      {entries.length === 0 ? (
        <div className="py-12 text-center text-xs text-text-muted rounded-2xl border border-dashed border-border/60">
          No admin or VPS agent audit events recorded yet.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-[460px] overflow-y-auto pr-1 custom-scrollbar">
          {entries.map((entry) => {
            const meta = CATEGORY_META[entry.category] || CATEGORY_META.all;
            const Icon = meta.icon;
            return (
              <div key={entry.id} className="rounded-2xl glass-subcard p-3.5 flex items-start gap-3">
                <div className={`size-8 rounded-xl bg-black/[0.04] dark:bg-white/[0.06] flex items-center justify-center shrink-0 ${meta.cls}`}>
                  <Icon className="size-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold font-mono text-text-main truncate">{entry.action}</span>
                    <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold shrink-0 ${entry.status === "error" ? "bg-rose-500/15 text-rose-500" : "bg-emerald-500/12 text-emerald-500"}`}>
                      {entry.status}
                    </span>
                  </div>
                  {entry.detail && (
                    <p className="text-[11px] text-text-muted mt-1 break-words line-clamp-2 font-mono">{entry.detail}</p>
                  )}
                  <div className="mt-1.5 flex items-center gap-2 text-[10px] font-mono text-text-muted">
                    <span>{new Date(entry.timestamp).toLocaleString()}</span>
                    {entry.ip && (
                      <>
                        <span>·</span>
                        <span>{entry.ip}</span>
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );

  if (embedded) return inner;

  return (
    <Card>
      <div className="flex items-center gap-2.5 mb-4 pb-3 border-b border-border/60">
        <div className="size-9 rounded-2xl bg-amber-500/12 text-amber-500 ring-1 ring-amber-500/20 flex items-center justify-center shrink-0">
          <ShieldCheck className="size-4" />
        </div>
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-text-main tracking-tight">Admin &amp; Agent Audit Timeline</h2>
          <p className="text-xs text-text-muted">Tracks admin logins, VPS terminal runs, budget changes, and database snapshots</p>
        </div>
      </div>
      {inner}
    </Card>
  );
}
