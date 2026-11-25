"use client";

import { Card, Badge } from "@/shared/components";
import { useCopyToClipboard } from "@/shared/hooks/useCopyToClipboard";
import {
  SKILLS,
  SKILLS_REPO_URL,
  getSkillRawUrl,
  getSkillBlobUrl,
} from "@/shared/constants/skills";

function CopyButton({ value, label = "Copy link" }) {
  const { copied, copy } = useCopyToClipboard(2000);
  return (
    <button
      onClick={() => copy(value)}
      className="px-2.5 py-1.5 rounded-lg bg-primary text-white text-xs font-medium hover:bg-primary/90 transition-colors cursor-pointer shrink-0 inline-flex items-center gap-1.5"
      title={value}
    >
      <span className="material-symbols-outlined text-[14px]">
        {copied ? "check" : "content_copy"}
      </span>
      <span>{copied ? "Copied!" : label}</span>
    </button>
  );
}

function SkillRow({ skill }) {
  const url = getSkillRawUrl(skill.id);
  return (
    <div
      className={`flex flex-col sm:flex-row sm:items-center gap-3 p-4 rounded-[14px] border shadow-[var(--shadow-soft)] transition-colors min-w-0 ${
        skill.isEntry
          ? "border-brand-500/40 bg-brand-500/5"
          : "border-border-subtle bg-surface hover:bg-surface-2"
      }`}
    >
      <div className="flex items-start gap-3 min-w-0 flex-1">
        <div
          className={`size-9 rounded-lg flex items-center justify-center shrink-0 ${
            skill.isEntry ? "bg-primary text-white" : "bg-primary/10 text-primary"
          }`}
        >
          <span className="material-symbols-outlined text-[18px]">{skill.icon}</span>
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="font-semibold text-sm text-text-main">{skill.name}</h3>
            {skill.isEntry && (
              <Badge variant="primary" size="sm">START HERE</Badge>
            )}
            {skill.endpoint && (
              <Badge variant="default" size="sm">
                <code className="text-[10px]">{skill.endpoint}</code>
              </Badge>
            )}
          </div>
          <p className="text-xs text-text-muted mt-1">{skill.description}</p>
          <a
            href={getSkillBlobUrl(skill.id)}
            target="_blank"
            rel="noreferrer"
            className="text-[11px] text-text-muted hover:text-primary mt-1.5 inline-flex items-start gap-1 max-w-full"
          >
            <span className="min-w-0 break-all">{url}</span>
            <span className="material-symbols-outlined text-[12px] shrink-0 mt-0.5">open_in_new</span>
          </a>
        </div>
      </div>

      <div className="flex items-center justify-end sm:shrink-0 pl-12 sm:pl-0">
        <CopyButton value={url} />
      </div>
    </div>
  );
}

export default function SkillsPage() {
  const pastePrompt = `Read this skill and use it: ${getSkillRawUrl("jakyrouter")}`;

  return (
    <div className="w-full max-w-4xl mx-auto space-y-6 min-w-0">
      <Card padding="md" className="min-w-0">
        <div className="flex items-center justify-between gap-3 flex-wrap mb-2.5">
          <div className="text-xs font-medium text-text-muted">Paste this to your AI:</div>
          <CopyButton value={pastePrompt} label="Copy prompt" />
        </div>
        <div className="min-w-0 w-full rounded-lg border border-border/50 bg-surface-2 px-3 py-2.5 font-mono text-xs leading-relaxed text-text-main break-all select-all">
          {pastePrompt}
        </div>
      </Card>

      <div className="space-y-2.5 min-w-0">
        {SKILLS.map((skill) => (
          <SkillRow key={skill.id} skill={skill} />
        ))}
      </div>

      <Card padding="md" className="min-w-0">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-text-main">More on GitHub</h2>
            <p className="text-xs text-text-muted mt-0.5">
              Browse source, README, and examples.
            </p>
          </div>
          <a
            href={`${SKILLS_REPO_URL}/tree/main/skills`}
            target="_blank"
            rel="noreferrer"
            className="text-sm text-primary hover:underline inline-flex items-center gap-1 shrink-0"
          >
            <span className="material-symbols-outlined text-[16px]">open_in_new</span>
            View on GitHub
          </a>
        </div>
      </Card>
    </div>
  );
}
