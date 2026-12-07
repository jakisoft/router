"use client";

import { useState } from "react";
import PropTypes from "prop-types";
import { Plus, X } from "lucide-react";
import { Input, Button } from "@/shared/components";

function numInputVal(v) {
  return v === null || v === undefined ? "" : String(v);
}

function toDatetimeLocal(iso) {
  if (!iso) return "";
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    const pad = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  } catch {
    return "";
  }
}

export default function KeyLimitsEditor({ value = {}, onChange }) {
  const [ipDraft, setIpDraft] = useState("");
  const limits = value || {};
  const allowedIps = Array.isArray(limits.allowedIps) ? limits.allowedIps : [];

  const setField = (field, raw) => {
    const cleaned = raw === "" ? null : Number(raw);
    onChange({
      ...limits,
      [field]: cleaned && Number.isFinite(cleaned) && cleaned > 0 ? cleaned : null,
    });
  };

  const addAllowedIp = () => {
    const clean = ipDraft.trim().toLowerCase();
    if (!clean) return;
    if (!allowedIps.includes(clean)) {
      onChange({ ...limits, allowedIps: [...allowedIps, clean] });
    }
    setIpDraft("");
  };

  const removeAllowedIp = (ip) => {
    onChange({ ...limits, allowedIps: allowedIps.filter((i) => i !== ip) });
  };

  const resetAll = () => {
    onChange({
      rpm: null,
      rph: null,
      rpd: null,
      maxConcurrent: null,
      maxRequestsDay: null,
      maxRequestsMonth: null,
      maxRequestsTotal: null,
      maxTokensDay: null,
      maxTokensMonth: null,
      maxTokensTotal: null,
      maxCostDay: null,
      maxCostMonth: null,
      maxCostTotal: null,
      expiresAt: null,
      allowedIps: [],
    });
  };

  return (
    <div className="flex flex-col gap-3.5 rounded-xl border border-border/70 bg-bg/50 p-3.5">
      <div className="flex items-center justify-between gap-2 pb-2 border-b border-border/50">
        <div>
          <p className="text-xs font-semibold text-text-main uppercase tracking-wide">
            Usage Limits & Restrictions (Optional)
          </p>
          <p className="text-[11px] text-text-muted mt-0.5">
            Leave blank for unlimited usage. Configure rate limits, token/request quotas, expiry, or IP whitelist.
          </p>
        </div>
        <button
          type="button"
          onClick={resetAll}
          className="text-[11px] font-medium text-primary hover:underline cursor-pointer shrink-0"
        >
          Unlimited
        </button>
      </div>

      <div>
        <p className="text-[11px] font-semibold text-text-muted uppercase tracking-wide mb-2">Rate Limits</p>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <Input
            label="RPM (Req/min)"
            type="number"
            min="1"
            placeholder="Unlimited"
            value={numInputVal(limits.rpm)}
            onChange={(e) => setField("rpm", e.target.value)}
          />
          <Input
            label="RPH (Req/hour)"
            type="number"
            min="1"
            placeholder="Unlimited"
            value={numInputVal(limits.rph)}
            onChange={(e) => setField("rph", e.target.value)}
          />
          <Input
            label="RPD (Req/day)"
            type="number"
            min="1"
            placeholder="Unlimited"
            value={numInputVal(limits.rpd)}
            onChange={(e) => setField("rpd", e.target.value)}
          />
          <Input
            label="Max Concurrent"
            type="number"
            min="1"
            placeholder="Unlimited"
            value={numInputVal(limits.maxConcurrent)}
            onChange={(e) => setField("maxConcurrent", e.target.value)}
          />
        </div>
      </div>

      <div className="pt-2 border-t border-border/40">
        <p className="text-[11px] font-semibold text-text-muted uppercase tracking-wide mb-2">Request Quotas</p>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <Input
            label="Daily Requests"
            type="number"
            min="1"
            placeholder="Unlimited"
            value={numInputVal(limits.maxRequestsDay)}
            onChange={(e) => setField("maxRequestsDay", e.target.value)}
          />
          <Input
            label="Monthly Requests"
            type="number"
            min="1"
            placeholder="Unlimited"
            value={numInputVal(limits.maxRequestsMonth)}
            onChange={(e) => setField("maxRequestsMonth", e.target.value)}
          />
          <Input
            label="Total Requests"
            type="number"
            min="1"
            placeholder="Unlimited"
            value={numInputVal(limits.maxRequestsTotal)}
            onChange={(e) => setField("maxRequestsTotal", e.target.value)}
          />
        </div>
      </div>

      <div className="pt-2 border-t border-border/40">
        <p className="text-[11px] font-semibold text-text-muted uppercase tracking-wide mb-2">Token Quotas</p>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <Input
            label="Daily Tokens"
            type="number"
            min="1"
            placeholder="Unlimited"
            value={numInputVal(limits.maxTokensDay)}
            onChange={(e) => setField("maxTokensDay", e.target.value)}
          />
          <Input
            label="Monthly Tokens"
            type="number"
            min="1"
            placeholder="Unlimited"
            value={numInputVal(limits.maxTokensMonth)}
            onChange={(e) => setField("maxTokensMonth", e.target.value)}
          />
          <Input
            label="Total Tokens"
            type="number"
            min="1"
            placeholder="Unlimited"
            value={numInputVal(limits.maxTokensTotal)}
            onChange={(e) => setField("maxTokensTotal", e.target.value)}
          />
        </div>
      </div>

      <div className="pt-2 border-t border-border/40">
        <p className="text-[11px] font-semibold text-text-muted uppercase tracking-wide mb-2">Budget Limit (USD) & Expiry</p>
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
          <Input
            label="Daily Cost ($)"
            type="number"
            step="0.01"
            min="0"
            placeholder="Unlimited"
            value={numInputVal(limits.maxCostDay)}
            onChange={(e) => setField("maxCostDay", e.target.value)}
          />
          <Input
            label="Monthly Cost ($)"
            type="number"
            step="0.01"
            min="0"
            placeholder="Unlimited"
            value={numInputVal(limits.maxCostMonth)}
            onChange={(e) => setField("maxCostMonth", e.target.value)}
          />
          <Input
            label="Total Cost ($)"
            type="number"
            step="0.01"
            min="0"
            placeholder="Unlimited"
            value={numInputVal(limits.maxCostTotal)}
            onChange={(e) => setField("maxCostTotal", e.target.value)}
          />
          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-text-main">Expires At</label>
            <input
              type="datetime-local"
              value={toDatetimeLocal(limits.expiresAt)}
              onChange={(e) => {
                const v = e.target.value;
                onChange({ ...limits, expiresAt: v ? new Date(v).toISOString() : null });
              }}
              className="h-9 px-2.5 rounded-xl border border-border/70 bg-surface text-xs text-text-main outline-none focus:border-primary"
            />
          </div>
        </div>
      </div>

      <div className="pt-2 border-t border-border/40 flex flex-col gap-2">
        <div>
          <p className="text-[11px] font-semibold text-text-muted uppercase tracking-wide">IP Whitelist (Optional)</p>
          <p className="text-[11px] text-text-muted">If empty, any non-blocked IP can use this key. Add IPs or CIDRs to restrict usage.</p>
        </div>
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={ipDraft}
            onChange={(e) => setIpDraft(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addAllowedIp(); } }}
            placeholder="e.g. 203.0.113.10 or 10.0.0.0/8"
            className="flex-1 h-8 px-3 rounded-xl border border-border/70 bg-surface text-xs font-mono text-text-main outline-none focus:border-primary"
          />
          <Button type="button" size="xs" variant="secondary" onClick={addAllowedIp}>
            <Plus className="size-3 mr-1" />
            <span>Add IP</span>
          </Button>
        </div>
        {allowedIps.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            {allowedIps.map((ip) => (
              <span
                key={ip}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border border-primary/30 bg-primary/10 text-xs font-mono text-text-main"
              >
                <span data-i18n-skip="true">{ip}</span>
                <button
                  type="button"
                  onClick={() => removeAllowedIp(ip)}
                  className="text-text-muted hover:text-red-500 cursor-pointer"
                >
                  <X className="size-3" />
                </button>
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

KeyLimitsEditor.propTypes = {
  value: PropTypes.object,
  onChange: PropTypes.func.isRequired,
};
