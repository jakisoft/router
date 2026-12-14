"use client";

import { useState } from "react";
import {
  HelpCircle,
  Check,
  Sparkles,
  ClipboardCheck,
  ListChecks,
  CheckCircle2,
  Loader2,
  XCircle,
  CircleDashed,
  ChevronDown,
  ChevronUp,
  Send,
  X,
} from "lucide-react";

export function AskUserCard({ questionData, onSubmit, onSkip }) {
  const questions = Array.isArray(questionData?.questions) ? questionData.questions : [];
  const [selected, setSelected] = useState(() => {
    const init = {};
    for (const q of questions) {
      const rec = (q.options || []).find((o) => o.recommended);
      init[q.id] = q.multiSelect ? (rec ? [rec.label] : []) : (rec ? rec.label : "");
    }
    return init;
  });
  const [customText, setCustomText] = useState({});
  const [useOther, setUseOther] = useState({});
  const [submitting, setSubmitting] = useState(false);

  if (questions.length === 0) return null;

  const toggleOption = (q, label) => {
    setUseOther((prev) => ({ ...prev, [q.id]: false }));
    setSelected((prev) => {
      if (q.multiSelect) {
        const cur = Array.isArray(prev[q.id]) ? prev[q.id] : [];
        return { ...prev, [q.id]: cur.includes(label) ? cur.filter((x) => x !== label) : [...cur, label] };
      }
      return { ...prev, [q.id]: label };
    });
  };

  const canSubmit = questions.every((q) => {
    if (useOther[q.id]) return Boolean((customText[q.id] || "").trim());
    const val = selected[q.id];
    return q.multiSelect ? Array.isArray(val) && val.length > 0 : Boolean(val);
  });

  const handleConfirm = async () => {
    if (submitting) return;
    setSubmitting(true);
    const answers = {};
    for (const q of questions) {
      if (useOther[q.id] && (customText[q.id] || "").trim()) {
        answers[q.id] = { question: q.question, answer: customText[q.id].trim() };
      } else {
        answers[q.id] = { question: q.question, answer: selected[q.id] };
      }
    }
    try {
      await onSubmit?.(answers);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mt-3.5 rounded-3xl glass-menu border border-primary/40 p-4 sm:p-5 space-y-4 scale-in shadow-[var(--shadow-warm)]">
      <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-border/45">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="size-8 rounded-xl bg-primary/14 text-primary flex items-center justify-center shrink-0">
            <HelpCircle className="size-4.5" />
          </div>
          <div className="min-w-0">
            <p className="text-xs sm:text-sm font-semibold text-text-main truncate">{questionData.title || "Clarifying Question"}</p>
            <p className="text-[11px] text-text-muted">Choose an option below so the agent can continue</p>
          </div>
        </div>
        <span className="px-2 py-0.5 rounded-full bg-primary/12 text-primary text-[10px] font-semibold shrink-0">
          {questions.length} {questions.length === 1 ? "question" : "questions"}
        </span>
      </div>

      <div className="space-y-4">
        {questions.map((q, qIdx) => {
          const val = selected[q.id];
          const isOtherActive = Boolean(useOther[q.id]);
          return (
            <div key={q.id || qIdx} className="space-y-2.5">
              <div className="flex items-baseline justify-between gap-2">
                <p className="text-xs sm:text-[13.5px] font-semibold text-text-main leading-snug">
                  {questions.length > 1 ? `${qIdx + 1}. ` : ""}{q.question}
                </p>
                {q.multiSelect && (
                  <span className="text-[10px] font-mono text-text-muted shrink-0">Select multiple</span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {(q.options || []).map((opt, optIdx) => {
                  const isPicked = !isOtherActive && (q.multiSelect
                    ? Array.isArray(val) && val.includes(opt.label)
                    : val === opt.label);
                  return (
                    <button
                      key={`${q.id}-${optIdx}`}
                      type="button"
                      onClick={() => toggleOption(q, opt.label)}
                      className={`group flex items-start gap-2.5 rounded-2xl border p-3 text-left transition-all cursor-pointer ${
                        isPicked
                          ? "border-primary/60 bg-primary/12 shadow-xs"
                          : "border-border/55 bg-black/[0.025] dark:bg-white/[0.03] hover:border-primary/35 hover:bg-black/[0.045] dark:hover:bg-white/[0.06]"
                      }`}
                    >
                      <span className={`mt-0.5 size-4 ${q.multiSelect ? "rounded-md" : "rounded-full"} border flex items-center justify-center shrink-0 transition-colors ${
                        isPicked ? "bg-primary border-primary text-white" : "border-border/80"
                      }`}>
                        {isPicked && <Check className="size-2.5" />}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-xs font-semibold text-text-main leading-snug">{opt.label}</span>
                          {opt.recommended && (
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-emerald-500/14 text-emerald-600 dark:text-emerald-400 text-[9.5px] font-semibold">
                              <Sparkles className="size-2.5" />Recommended
                            </span>
                          )}
                        </div>
                        {opt.description && (
                          <p className="text-[11px] text-text-muted mt-0.5 leading-relaxed">{opt.description}</p>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>

              {q.allowOther !== false && (
                <div className="space-y-1.5">
                  <button
                    type="button"
                    onClick={() => setUseOther((prev) => ({ ...prev, [q.id]: !prev[q.id] }))}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[11px] font-medium transition-colors cursor-pointer ${
                      isOtherActive ? "bg-primary/14 text-primary border border-primary/35" : "glass-pill text-text-muted hover:text-text-main"
                    }`}
                  >
                    <span>Other (type custom answer)</span>
                  </button>
                  {isOtherActive && (
                    <input
                      type="text"
                      value={customText[q.id] || ""}
                      onChange={(e) => setCustomText((prev) => ({ ...prev, [q.id]: e.target.value }))}
                      onKeyDown={(e) => { if (e.key === "Enter" && canSubmit) handleConfirm(); }}
                      placeholder="Write your own answer..."
                      className="w-full h-9 px-3 rounded-xl glass-input text-xs text-text-main focus:outline-none"
                      autoFocus
                    />
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="flex items-center justify-end gap-2 pt-2 border-t border-border/45">
        <button
          type="button"
          onClick={() => onSkip?.()}
          disabled={submitting}
          className="h-8.5 px-3 rounded-xl glass-pill text-xs font-medium text-text-muted hover:text-text-main cursor-pointer"
        >
          Skip
        </button>
        <button
          type="button"
          onClick={handleConfirm}
          disabled={!canSubmit || submitting}
          className="inline-flex items-center gap-1.5 h-8.5 px-4 rounded-xl bg-primary text-white text-xs font-semibold hover:brightness-105 cursor-pointer disabled:opacity-45"
        >
          {submitting ? <Loader2 className="size-3.5 animate-spin" /> : <Send className="size-3.5" />}
          <span>Continue</span>
        </button>
      </div>
    </div>
  );
}

export function PlanApprovalCard({ planData, onApprove, onRevise }) {
  const [revising, setRevising] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [busy, setBusy] = useState(false);

  if (!planData) return null;
  const steps = Array.isArray(planData.steps) ? planData.steps : [];

  const handleAction = async (decision) => {
    if (busy) return;
    setBusy(true);
    try {
      if (decision === "approve") await onApprove?.();
      else await onRevise?.(feedback.trim());
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-3.5 rounded-3xl glass-menu border border-primary/45 p-4 sm:p-5 space-y-3.5 scale-in shadow-[var(--shadow-warm)]">
      <div className="flex items-start justify-between gap-2.5 pb-2.5 border-b border-border/45">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="size-8 rounded-xl bg-primary/14 text-primary flex items-center justify-center shrink-0">
            <ClipboardCheck className="size-4.5" />
          </div>
          <div className="min-w-0">
            <p className="text-xs sm:text-sm font-semibold text-text-main truncate">{planData.title || "Proposed Execution Plan"}</p>
            <p className="text-[11px] text-text-muted">Review plan before agent starts making changes</p>
          </div>
        </div>
        <span className="px-2 py-0.5 rounded-full bg-amber-500/14 text-amber-600 dark:text-amber-400 text-[10px] font-semibold shrink-0">
          Plan Mode
        </span>
      </div>

      {planData.summary && (
        <p className="text-xs leading-relaxed text-text-muted">{planData.summary}</p>
      )}

      <div className="space-y-1.5">
        {steps.map((step, idx) => (
          <div key={step.id || idx} className="flex items-start gap-2.5 rounded-xl bg-black/[0.025] dark:bg-white/[0.03] px-3 py-2">
            <span className="size-5 rounded-full bg-primary/14 text-primary text-[10px] font-mono font-bold flex items-center justify-center shrink-0 mt-0.5">
              {idx + 1}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium text-text-main">{step.title}</p>
              {step.note && <p className="text-[11px] text-text-muted mt-0.5">{step.note}</p>}
            </div>
          </div>
        ))}
      </div>

      {revising && (
        <div className="space-y-2 pt-1">
          <textarea
            value={feedback}
            onChange={(e) => setFeedback(e.target.value)}
            placeholder="Describe what you want changed in this plan..."
            rows={2}
            className="w-full p-2.5 rounded-xl glass-input text-xs text-text-main resize-none focus:outline-none"
            autoFocus
          />
        </div>
      )}

      <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-border/45">
        {revising ? (
          <>
            <button type="button" onClick={() => setRevising(false)} className="h-8.5 px-3 rounded-xl glass-pill text-xs text-text-muted cursor-pointer">
              Cancel
            </button>
            <button
              type="button"
              onClick={() => handleAction("revise")}
              disabled={busy || !feedback.trim()}
              className="h-8.5 px-3.5 rounded-xl bg-amber-500 text-white text-xs font-semibold hover:brightness-105 cursor-pointer disabled:opacity-45"
            >
              Send Revisions
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={() => setRevising(true)}
              disabled={busy}
              className="h-8.5 px-3 rounded-xl glass-pill text-xs font-medium text-text-muted hover:text-text-main cursor-pointer"
            >
              Request Changes
            </button>
            <button
              type="button"
              onClick={() => handleAction("approve")}
              disabled={busy}
              className="inline-flex items-center gap-1.5 h-8.5 px-4 rounded-xl bg-primary text-white text-xs font-semibold hover:brightness-105 cursor-pointer disabled:opacity-45"
            >
              {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Check className="size-3.5" />}
              <span>Approve &amp; Execute</span>
            </button>
          </>
        )}
      </div>
    </div>
  );
}

export function LiveTaskTracker({ plan = [], isRunning = false, onClear }) {
  const [expanded, setExpanded] = useState(false);
  if (!Array.isArray(plan) || plan.length === 0) return null;

  const doneCount = plan.filter((s) => s.status === "done").length;
  const activeStep = plan.find((s) => s.status === "in_progress") || plan.find((s) => s.status === "pending");
  const pct = Math.round((doneCount / plan.length) * 100);

  return (
    <div className="mx-auto mb-2 w-full max-w-3xl">
      <div className="rounded-2xl glass-subcard border border-border/55 overflow-hidden">
        <div className="px-3.5 py-2 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
          >
            {isRunning && activeStep ? (
              <Loader2 className="size-3.5 text-primary animate-spin shrink-0" />
            ) : doneCount === plan.length ? (
              <CheckCircle2 className="size-3.5 text-emerald-500 shrink-0" />
            ) : (
              <ListChecks className="size-3.5 text-primary shrink-0" />
            )}
            <span className="text-xs font-semibold text-text-main shrink-0">
              Tasks {doneCount}/{plan.length}
            </span>
            {activeStep && doneCount < plan.length && (
              <span className="text-[11px] text-text-muted truncate">· {activeStep.title}</span>
            )}
            {doneCount === plan.length && (
              <span className="text-[11px] text-emerald-500 font-medium truncate">· All steps completed</span>
            )}
          </button>

          <div className="flex items-center gap-2 shrink-0">
            <div className="hidden sm:block w-20 h-1.5 rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
              <div className="h-full rounded-full bg-primary transition-all duration-300" style={{ width: `${pct}%` }} />
            </div>
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              className="p-1 rounded-lg text-text-muted hover:text-text-main cursor-pointer"
              aria-label="Toggle task checklist"
            >
              {expanded ? <ChevronDown className="size-3.5" /> : <ChevronUp className="size-3.5" />}
            </button>
            {!isRunning && onClear && (
              <button
                type="button"
                onClick={onClear}
                className="p-1 rounded-lg text-text-muted hover:text-rose-500 cursor-pointer"
                title="Dismiss completed tasks"
              >
                <X className="size-3.5" />
              </button>
            )}
          </div>
        </div>

        {expanded && (
          <div className="px-3.5 pb-3 pt-1.5 border-t border-border/40 space-y-1.5 max-h-52 overflow-y-auto custom-scrollbar">
            {plan.map((step, idx) => (
              <div key={step.id || idx} className="flex items-start gap-2 text-xs">
                {step.status === "done" ? (
                  <CheckCircle2 className="size-3.5 text-emerald-500 shrink-0 mt-0.5" />
                ) : step.status === "in_progress" ? (
                  <Loader2 className="size-3.5 text-primary animate-spin shrink-0 mt-0.5" />
                ) : step.status === "failed" ? (
                  <XCircle className="size-3.5 text-rose-500 shrink-0 mt-0.5" />
                ) : step.status === "skipped" ? (
                  <CircleDashed className="size-3.5 text-text-muted/60 shrink-0 mt-0.5" />
                ) : (
                  <span className="size-3.5 rounded-full border border-border/80 shrink-0 mt-0.5" />
                )}
                <div className="min-w-0 flex-1">
                  <span className={step.status === "done" || step.status === "skipped" ? "text-text-muted line-through" : "text-text-main font-medium"}>
                    {step.title}
                  </span>
                  {step.note && <p className="text-[10.5px] text-text-muted mt-0.5">{step.note}</p>}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
