"use client";

import { useState, useRef, useEffect, useMemo, useId, useCallback } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, Check, Search } from "lucide-react";
import { cn } from "@/shared/utils/cn";

function normalizeOptions(options = []) {
  return (Array.isArray(options) ? options : []).map((opt) => {
    if (opt && typeof opt === "object") {
      return {
        value: opt.value !== undefined && opt.value !== null ? String(opt.value) : "",
        rawValue: opt.value,
        label: opt.label !== undefined && opt.label !== null ? String(opt.label) : String(opt.value ?? ""),
        sublabel: opt.sublabel ? String(opt.sublabel) : "",
        group: opt.group ? String(opt.group) : "",
        disabled: Boolean(opt.disabled),
      };
    }
    const str = opt !== undefined && opt !== null ? String(opt) : "";
    return {
      value: str,
      rawValue: opt,
      label: str,
      sublabel: "",
      group: "",
      disabled: false,
    };
  });
}

export default function Select({
  label,
  options = [],
  value,
  onChange,
  placeholder = "Select an option",
  error,
  hint,
  disabled = false,
  required = false,
  searchable,
  searchPlaceholder = "Search...",
  emptyMessage = "No matching options",
  size = "md",
  menuClassName,
  className,
  selectClassName,
  name,
  id,
  "aria-label": ariaLabel,
  title,
}) {
  const autoId = useId();
  const selectId = id || autoId;
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(-1);
  const [menuPos, setMenuPos] = useState(null);
  const triggerRef = useRef(null);
  const menuRef = useRef(null);
  const searchInputRef = useRef(null);

  const normalized = useMemo(() => normalizeOptions(options), [options]);
  const stringValue = value !== undefined && value !== null ? String(value) : "";
  const selectedOption = useMemo(
    () => normalized.find((opt) => opt.value === stringValue) || null,
    [normalized, stringValue]
  );

  const showSearch = searchable === true || (searchable !== false && normalized.length >= 8);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return normalized;
    return normalized.filter(
      (opt) =>
        opt.label.toLowerCase().includes(q) ||
        opt.value.toLowerCase().includes(q) ||
        opt.sublabel.toLowerCase().includes(q) ||
        opt.group.toLowerCase().includes(q)
    );
  }, [normalized, query]);

  const updateMenuPosition = useCallback(() => {
    if (!triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    const viewportH = window.innerHeight;
    const viewportW = window.innerWidth;
    const maxMenuH = 300;
    const spaceBelow = viewportH - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    const openUpward = spaceBelow < 180 && spaceAbove > spaceBelow;
    const width = Math.max(rect.width, 168);
    const maxWidth = Math.min(Math.max(width, 220), viewportW - 16);
    const left = Math.max(8, Math.min(rect.left, viewportW - width - 8));

    setMenuPos({
      top: openUpward ? undefined : rect.bottom + 6,
      bottom: openUpward ? viewportH - rect.top + 6 : undefined,
      left,
      minWidth: width,
      maxWidth,
      maxHeight: Math.min(maxMenuH, openUpward ? spaceAbove : spaceBelow),
    });
  }, []);

  useEffect(() => {
    if (!open) {
      setQuery("");
      setActiveIndex(-1);
      return;
    }
    updateMenuPosition();
    const currentIdx = filtered.findIndex((opt) => opt.value === stringValue);
    setActiveIndex(currentIdx >= 0 ? currentIdx : 0);
    if (showSearch) {
      setTimeout(() => searchInputRef.current?.focus(), 0);
    }

    const handleScrollOrResize = () => updateMenuPosition();
    const handleOutside = (e) => {
      if (
        triggerRef.current &&
        !triggerRef.current.contains(e.target) &&
        menuRef.current &&
        !menuRef.current.contains(e.target)
      ) {
        setOpen(false);
      }
    };
    const handleKey = (e) => {
      if (e.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    window.addEventListener("resize", handleScrollOrResize);
    window.addEventListener("scroll", handleScrollOrResize, true);
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleKey);
    return () => {
      window.removeEventListener("resize", handleScrollOrResize);
      window.removeEventListener("scroll", handleScrollOrResize, true);
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleKey);
    };
  }, [open, updateMenuPosition, showSearch]);

  const commitSelect = (opt) => {
    if (!opt || opt.disabled) return;
    setOpen(false);
    if (onChange) {
      const nextVal = opt.rawValue !== undefined ? opt.rawValue : opt.value;
      onChange({
        target: { value: nextVal, name: name || "" },
        currentTarget: { value: nextVal, name: name || "" },
      });
    }
  };

  const handleKeyDown = (e) => {
    if (disabled) return;
    if (!open) {
      if (e.key === "Enter" || e.key === " " || e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        setOpen(true);
      }
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((prev) => {
        if (filtered.length === 0) return -1;
        let next = (prev + 1) % filtered.length;
        let guard = 0;
        while (filtered[next]?.disabled && guard < filtered.length) {
          next = (next + 1) % filtered.length;
          guard += 1;
        }
        return next;
      });
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((prev) => {
        if (filtered.length === 0) return -1;
        let next = prev <= 0 ? filtered.length - 1 : prev - 1;
        let guard = 0;
        while (filtered[next]?.disabled && guard < filtered.length) {
          next = next <= 0 ? filtered.length - 1 : next - 1;
          guard += 1;
        }
        return next;
      });
    } else if (e.key === "Enter" && activeIndex >= 0 && filtered[activeIndex]) {
      e.preventDefault();
      commitSelect(filtered[activeIndex]);
    }
  };

  const sizeClasses = {
    xs: "h-7 px-2.5 pr-7 text-[11px] rounded-lg",
    sm: "h-8 sm:h-9 px-3 pr-8 text-xs rounded-xl",
    md: "min-h-[40px] py-2 px-3.5 pr-9 text-sm rounded-xl",
  };

  const hasGroups = useMemo(() => filtered.some((o) => Boolean(o.group)), [filtered]);

  return (
    <div className={cn("flex flex-col gap-1.5 min-w-0", className)}>
      {label && (
        <label htmlFor={selectId} className="text-xs font-medium text-text-main tracking-tight">
          {label}
          {required && <span className="text-rose-500 ml-1">*</span>}
        </label>
      )}
      <div className="relative min-w-0">
        <button
          ref={triggerRef}
          id={selectId}
          type="button"
          role="combobox"
          aria-expanded={open}
          aria-haspopup="listbox"
          aria-label={ariaLabel || label || placeholder}
          title={title}
          disabled={disabled}
          onClick={() => !disabled && setOpen((v) => !v)}
          onKeyDown={handleKeyDown}
          className={cn(
            "w-full text-left text-text-main glass-input flex items-center justify-between gap-2 transition-all cursor-pointer",
            "focus:outline-none disabled:opacity-50 disabled:cursor-not-allowed",
            sizeClasses[size] || sizeClasses.md,
            open && "border-primary ring-2 ring-primary/15",
            error && "ring-1 ring-rose-500/70 focus:ring-2 focus:ring-rose-500/35 border-rose-500/50",
            selectClassName
          )}
        >
          <span className={cn("truncate", !selectedOption && "text-text-muted")}>
            {selectedOption ? selectedOption.label : placeholder}
          </span>
          <ChevronDown
            className={cn(
              "size-3.5 text-text-muted shrink-0 transition-transform duration-150 absolute right-2.5 pointer-events-none",
              open && "rotate-180 text-primary"
            )}
          />
        </button>
      </div>

      {open && menuPos && typeof document !== "undefined" && createPortal(
        <div
          ref={menuRef}
          role="listbox"
          onKeyDown={handleKeyDown}
          style={{
            position: "fixed",
            top: menuPos.top,
            bottom: menuPos.bottom,
            left: menuPos.left,
            minWidth: menuPos.minWidth,
            maxWidth: menuPos.maxWidth,
          }}
          className={cn(
            "z-[9999] glass-menu rounded-2xl border border-border/80 shadow-2xl overflow-hidden flex flex-col",
            menuClassName
          )}
        >
          {showSearch && (
            <div className="p-2 border-b border-border/50">
              <div className="relative flex items-center">
                <Search className="size-3.5 text-text-muted absolute left-2.5 pointer-events-none" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setActiveIndex(0);
                  }}
                  placeholder={searchPlaceholder}
                  className="w-full h-8 pl-8 pr-2.5 text-xs rounded-xl glass-input text-text-main placeholder:text-text-muted/70 focus:outline-none"
                />
              </div>
            </div>
          )}

          <div
            className="overflow-y-auto custom-scrollbar p-1.5 space-y-0.5"
            style={{ maxHeight: Math.max(120, (menuPos.maxHeight || 280) - (showSearch ? 52 : 8)) }}
          >
            {filtered.length === 0 ? (
              <div className="px-3 py-4 text-center text-xs text-text-muted">
                {emptyMessage}
              </div>
            ) : (
              filtered.map((opt, idx) => {
                const isSelected = opt.value === stringValue;
                const isActive = idx === activeIndex;
                const prevGroup = idx > 0 ? filtered[idx - 1].group : "";
                const showGroupHeader = hasGroups && opt.group && opt.group !== prevGroup;

                return (
                  <div key={`${opt.group}-${opt.value}-${idx}`}>
                    {showGroupHeader && (
                      <div className="px-2.5 pt-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-text-muted/75">
                        {opt.group}
                      </div>
                    )}
                    <button
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      disabled={opt.disabled}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => commitSelect(opt)}
                      className={cn(
                        "w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-xl text-left text-xs transition-colors cursor-pointer",
                        opt.disabled && "opacity-45 cursor-not-allowed",
                        isSelected
                          ? "bg-primary/12 text-primary font-semibold"
                          : isActive
                            ? "bg-black/[0.05] dark:bg-white/[0.07] text-text-main"
                            : "text-text-main hover:bg-black/[0.045] dark:hover:bg-white/[0.06]"
                      )}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="truncate">{opt.label}</div>
                        {opt.sublabel && (
                          <div className="text-[10px] text-text-muted font-mono truncate mt-0.5">
                            {opt.sublabel}
                          </div>
                        )}
                      </div>
                      {isSelected && <Check className="size-3.5 text-primary shrink-0" />}
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>,
        document.body
      )}

      {error && (
        <p className="text-xs text-rose-500 flex items-center gap-1">
          <span className="material-symbols-outlined text-[14px]">error</span>
          {error}
        </p>
      )}
      {hint && !error && (
        <p className="text-xs text-text-muted">{hint}</p>
      )}
    </div>
  );
}
