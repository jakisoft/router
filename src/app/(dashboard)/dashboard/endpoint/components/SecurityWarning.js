"use client";

export default function SecurityWarning({ message, action }) {
  return (
    <div className="flex flex-wrap items-start gap-2.5 px-3.5 py-2.5 rounded-2xl bg-amber-500/10 border border-amber-500/25 text-amber-700 dark:text-amber-300">
      <span className="material-symbols-outlined text-[16px] shrink-0 mt-0.5">warning</span>
      <p className="text-xs min-w-0 flex-1 break-words leading-relaxed">{message}</p>
      {action && (
        <a
          href={action.href}
          className="text-xs font-semibold underline underline-offset-2 shrink-0 hover:opacity-80"
          onClick={action.href.startsWith("#") ? (e) => {
            e.preventDefault();
            document.getElementById(action.href.slice(1))?.scrollIntoView({ behavior: "smooth" });
          } : undefined}
        >
          {action.label}
        </a>
      )}
    </div>
  );
}
