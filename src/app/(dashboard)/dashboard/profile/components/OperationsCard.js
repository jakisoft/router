"use client";

import { useCallback, useEffect, useState } from "react";
import { Database, Download, Send, Trash2, Wallet, RefreshCw, CheckCircle2, AlertCircle } from "lucide-react";
import { Card, Button, Toggle, Input, Select } from "@/shared/components";

function fmtSize(bytes = 0) {
  const n = Number(bytes || 0);
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

export default function OperationsCard() {
  const [info, setInfo] = useState(null);
  const [loading, setLoading] = useState(true);
  const [retentionDays, setRetentionDays] = useState(30);
  const [budget, setBudget] = useState({
    enabled: false,
    dailyUsd: 0,
    monthlyUsd: 0,
    alertPercent: 80,
    hardCap: false,
    telegramAlerts: true,
  });
  const [busyAction, setBusyAction] = useState("");
  const [notice, setNotice] = useState({ type: "", text: "" });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/maintenance", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setInfo(data);
        setRetentionDays(Number(data.retentionDays || 30));
        if (data.globalBudget) setBudget(data.globalBudget);
      }
    } catch {
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleSaveBudget = async () => {
    setBusyAction("budget");
    setNotice({ type: "", text: "" });
    try {
      const res = await fetch("/api/admin/maintenance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "save_budget", globalBudget: budget }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to save budget");
      setNotice({ type: "success", text: "Global budget & alert policy saved." });
    } catch (err) {
      setNotice({ type: "error", text: err?.message || "Failed to save budget" });
    } finally {
      setBusyAction("");
    }
  };

  const handlePrune = async () => {
    setBusyAction("prune");
    setNotice({ type: "", text: "" });
    try {
      const res = await fetch("/api/admin/maintenance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "prune", days: Number(retentionDays), vacuum: true }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Prune failed");
      setInfo((prev) => ({ ...(prev || {}), dbSizeBytes: data.dbSizeBytes, counts: data.counts }));
      const totalDel = Object.values(data.deleted || {}).reduce((s, n) => s + Number(n || 0), 0);
      setNotice({ type: "success", text: `Pruned ${totalDel} old log rows (> ${retentionDays}d) and ran SQLite VACUUM.` });
    } catch (err) {
      setNotice({ type: "error", text: err?.message || "Prune failed" });
    } finally {
      setBusyAction("");
    }
  };

  const handleDownloadSnapshot = async () => {
    setBusyAction("snapshot");
    setNotice({ type: "", text: "" });
    try {
      const res = await fetch("/api/admin/maintenance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "snapshot" }),
      });
      if (!res.ok) throw new Error("Snapshot export failed");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `jakyrouter-snapshot-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setNotice({ type: "success", text: "Full snapshot downloaded (SQLite DB + Agent Skills + Memory)." });
    } catch (err) {
      setNotice({ type: "error", text: err?.message || "Snapshot failed" });
    } finally {
      setBusyAction("");
    }
  };

  const handleTelegramBackup = async () => {
    setBusyAction("telegram");
    setNotice({ type: "", text: "" });
    try {
      const res = await fetch("/api/admin/maintenance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "telegram_backup" }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) throw new Error(data.reason || data.error || "Failed to send Telegram backup");
      setNotice({ type: "success", text: "Snapshot backup dispatched to Telegram owner." });
    } catch (err) {
      setNotice({ type: "error", text: err?.message || "Telegram backup failed" });
    } finally {
      setBusyAction("");
    }
  };

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
      <Card className="flex flex-col gap-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="size-9 rounded-xl bg-amber-500/12 text-amber-500 flex items-center justify-center shrink-0">
              <Wallet className="size-4.5" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-text-main">Global Budget &amp; Alerts</h3>
              <p className="text-xs text-text-muted">Daily/monthly spend limits &amp; Telegram alerts</p>
            </div>
          </div>
          <Toggle
            checked={budget.enabled}
            onChange={(v) => setBudget((prev) => ({ ...prev, enabled: v }))}
            disabled={loading}
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Input
            label="Daily Cap (USD)"
            type="number"
            min="0"
            step="0.5"
            value={budget.dailyUsd}
            onChange={(e) => setBudget((prev) => ({ ...prev, dailyUsd: Number(e.target.value) }))}
            disabled={!budget.enabled}
          />
          <Input
            label="Monthly Cap (USD)"
            type="number"
            min="0"
            step="1"
            value={budget.monthlyUsd}
            onChange={(e) => setBudget((prev) => ({ ...prev, monthlyUsd: Number(e.target.value) }))}
            disabled={!budget.enabled}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          <div className="flex items-center justify-between gap-2 rounded-xl glass-subcard px-3 py-2.5">
            <div>
              <p className="text-xs font-medium text-text-main">Hard Cap Block</p>
              <p className="text-[10px] text-text-muted">Return 429 at 100%</p>
            </div>
            <Toggle
              size="sm"
              checked={budget.hardCap}
              onChange={(v) => setBudget((prev) => ({ ...prev, hardCap: v }))}
              disabled={!budget.enabled}
            />
          </div>
          <div className="flex items-center justify-between gap-2 rounded-xl glass-subcard px-3 py-2.5">
            <div>
              <p className="text-xs font-medium text-text-main">Telegram Warn</p>
              <p className="text-[10px] text-text-muted">Alert at {budget.alertPercent}%</p>
            </div>
            <Toggle
              size="sm"
              checked={budget.telegramAlerts}
              onChange={(v) => setBudget((prev) => ({ ...prev, telegramAlerts: v }))}
              disabled={!budget.enabled}
            />
          </div>
        </div>

        <Button
          size="sm"
          loading={busyAction === "budget"}
          onClick={handleSaveBudget}
          fullWidth
        >
          Save Budget Policy
        </Button>
      </Card>

      <Card className="flex flex-col gap-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="size-9 rounded-xl bg-sky-500/12 text-sky-500 flex items-center justify-center shrink-0">
              <Database className="size-4.5" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-text-main">Backup &amp; DB Retention</h3>
              <p className="text-xs text-text-muted">
                SQLite: <span className="font-mono font-semibold text-text-main">{fmtSize(info?.dbSizeBytes)}</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={load}
            disabled={loading}
            className="size-8 rounded-xl glass-pill text-text-muted hover:text-text-main flex items-center justify-center cursor-pointer"
            title="Refresh DB metrics"
          >
            <RefreshCw className={`size-3.5 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <div className="rounded-xl glass-subcard p-2.5 text-center">
            <p className="text-[10px] text-text-muted uppercase">Usage Logs</p>
            <p className="text-sm font-bold font-mono text-text-main mt-0.5">{info?.counts?.usageHistory ?? "-"}</p>
          </div>
          <div className="rounded-xl glass-subcard p-2.5 text-center">
            <p className="text-[10px] text-text-muted uppercase">IP Logs</p>
            <p className="text-sm font-bold font-mono text-text-main mt-0.5">{info?.counts?.ipRequestLogs ?? "-"}</p>
          </div>
          <div className="rounded-xl glass-subcard p-2.5 text-center">
            <p className="text-[10px] text-text-muted uppercase">Details</p>
            <p className="text-sm font-bold font-mono text-text-main mt-0.5">{info?.counts?.requestDetails ?? "-"}</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Select
            size="sm"
            searchable={false}
            value={retentionDays}
            onChange={(e) => setRetentionDays(Number(e.target.value))}
            options={[
              { value: 7, label: "Keep last 7 days" },
              { value: 14, label: "Keep last 14 days" },
              { value: 30, label: "Keep last 30 days" },
              { value: 60, label: "Keep last 60 days" },
              { value: 90, label: "Keep last 90 days" },
            ]}
            className="flex-1"
          />
          <Button
            size="sm"
            variant="secondary"
            loading={busyAction === "prune"}
            onClick={handlePrune}
          >
            <Trash2 className="size-3.5" />
            <span>Prune &amp; Vacuum</span>
          </Button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <Button
            size="sm"
            variant="secondary"
            loading={busyAction === "snapshot"}
            onClick={handleDownloadSnapshot}
            fullWidth
          >
            <Download className="size-3.5" />
            <span>Download Snapshot</span>
          </Button>
          <Button
            size="sm"
            variant="primary"
            loading={busyAction === "telegram"}
            disabled={!info?.telegramConfigured}
            onClick={handleTelegramBackup}
            fullWidth
          >
            <Send className="size-3.5" />
            <span>Send to Telegram</span>
          </Button>
        </div>
      </Card>

      {notice.text && (
        <div
          className={`md:col-span-2 rounded-2xl border px-4 py-2.5 text-xs flex items-center gap-2 ${
            notice.type === "error"
              ? "border-rose-500/30 bg-rose-500/10 text-rose-500"
              : "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
          }`}
        >
          {notice.type === "error" ? <AlertCircle className="size-4 shrink-0" /> : <CheckCircle2 className="size-4 shrink-0" />}
          <span>{notice.text}</span>
        </div>
      )}
    </div>
  );
}
