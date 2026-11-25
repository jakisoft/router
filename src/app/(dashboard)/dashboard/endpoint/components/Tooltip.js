"use client";

export default function Tooltip({ text }) {
  return (
    <span className="relative group inline-flex items-center">
      <span className="material-symbols-outlined text-[14px] text-text-muted cursor-help">help</span>
      <span className="pointer-events-none absolute left-1/2 -translate-x-1/2 bottom-full mb-1.5 sm:left-5 sm:translate-x-0 sm:bottom-auto sm:mb-0 sm:top-1/2 sm:-translate-y-1/2 z-50 w-56 sm:w-64 max-w-[calc(100vw-2rem)] rounded-lg bg-gray-900 dark:bg-gray-800 text-white text-xs px-2.5 py-1.5 opacity-0 group-hover:opacity-100 transition-opacity shadow-lg">
        {text}
      </span>
    </span>
  );
}
