"use client";

import { useState, useRef, useEffect, useMemo } from "react";
import PropTypes from "prop-types";
import { ChevronDown, Search, Check, X, Plus } from "lucide-react";

export default function TagMultiSelect({
  label,
  description,
  mode,
  onModeChange,
  allLabel = "All",
  customLabel = "Custom",
  selected = [],
  onChange,
  options = [],
  placeholder = "Select or type...",
  emptyMessage = "No matching options",
  allowManual = true,
  disabled = false,
  loading = false,
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const containerRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    const handleKey = (e) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKey);
    };
  }, []);

  const selectedLower = useMemo(
    () => new Set((selected || []).map((v) => String(v).toLowerCase())),
    [selected]
  );

  const filteredOptions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter((opt) => {
      const val = String(opt.value || "").toLowerCase();
      const lbl = String(opt.label || "").toLowerCase();
      const sub = String(opt.sublabel || "").toLowerCase();
      return val.includes(q) || lbl.includes(q) || sub.includes(q);
    });
  }, [options, query]);

  const toggleValue = (value) => {
    const clean = String(value || "").trim();
    if (!clean) return;
    const key = clean.toLowerCase();
    if (selectedLower.has(key)) {
      onChange((selected || []).filter((v) => String(v).toLowerCase() !== key));
    } else {
      onChange([...(selected || []), clean]);
    }
  };

  const addManualValue = () => {
    const clean = query.trim();
    if (!clean) return;
    const key = clean.toLowerCase();
    if (!selectedLower.has(key)) {
      onChange([...(selected || []), clean]);
    }
    setQuery("");
  };

  const removeValue = (value) => {
    const key = String(value).toLowerCase();
    onChange((selected || []).filter((v) => String(v).toLowerCase() !== key));
  };

  const handleSelectAllFiltered = () => {
    const next = [...(selected || [])];
    const seen = new Set(next.map((v) => String(v).toLowerCase()));
    for (const opt of filteredOptions) {
      const k = String(opt.value).toLowerCase();
      if (!seen.has(k)) {
        seen.add(k);
        next.push(opt.value);
      }
    }
    onChange(next);
  };

  const trimmedQuery = query.trim();
  const canAddManual =
    allowManual &&
    trimmedQuery.length > 0 &&
    !selectedLower.has(trimmedQuery.toLowerCase()) &&
    !options.some((o) => String(o.value).toLowerCase() === trimmedQuery.toLowerCase());

  return (
    <div className="flex flex-col gap-2" ref={containerRef}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          {label && <p className="text-xs font-semibold text-text-main">{label}</p>}
          {description && <p className="text-[11px] text-text-muted mt-0.5">{description}</p>}
        </div>
        <div className="inline-flex items-center rounded-xl border border-border/70 bg-bg/70 p-0.5 shrink-0">
          <button
            type="button"
            disabled={disabled}
            onClick={() => {
              onModeChange("all");
              setOpen(false);
            }}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
              mode === "all"
                ? "bg-primary text-white shadow-2xs"
                : "text-text-muted hover:text-text-main"
            }`}
          >
            {allLabel}
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => {
              onModeChange("custom");
              setOpen(true);
            }}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
              mode === "custom"
                ? "bg-primary text-white shadow-2xs"
                : "text-text-muted hover:text-text-main"
            }`}
          >
            {customLabel}
          </button>
        </div>
      </div>

      {mode === "custom" && (
        <div className="relative">
          <div
            onClick={() => {
              if (!disabled) {
                setOpen(true);
                setTimeout(() => inputRef.current?.focus(), 0);
              }
            }}
            className={`min-h-10 w-full rounded-xl border bg-surface px-2.5 py-1.5 flex flex-wrap items-center gap-1.5 transition-colors cursor-text ${
              open ? "border-primary ring-2 ring-primary/15" : "border-border/70 hover:border-border"
            }`}
          >
            {(selected || []).map((tag) => (
              <span
                key={tag}
                className="inline-flex items-center gap-1 max-w-full rounded-lg border border-primary/30 bg-primary/10 px-2 py-0.5 text-xs font-mono text-text-main"
              >
                <span className="truncate max-w-[220px]" data-i18n-skip="true">{tag}</span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    removeValue(tag);
                  }}
                  className="text-text-muted hover:text-red-500 transition-colors cursor-pointer shrink-0"
                  aria-label={`Remove ${tag}`}
                >
                  <X className="size-3" />
                </button>
              </span>
            ))}

            <div className="flex-1 min-w-[120px] flex items-center gap-1.5">
              <input
                ref={inputRef}
                type="text"
                value={query}
                disabled={disabled}
                onFocus={() => setOpen(true)}
                onChange={(e) => {
                  setQuery(e.target.value);
                  if (!open) setOpen(true);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && trimmedQuery) {
                    e.preventDefault();
                    const exact = filteredOptions.find(
                      (o) => String(o.value).toLowerCase() === trimmedQuery.toLowerCase()
                    );
                    if (exact) {
                      toggleValue(exact.value);
                      setQuery("");
                    } else if (allowManual) {
                      addManualValue();
                    }
                  } else if (e.key === "Backspace" && !query && selected.length > 0) {
                    removeValue(selected[selected.length - 1]);
                  }
                }}
                placeholder={selected.length === 0 ? placeholder : ""}
                className="w-full bg-transparent text-xs text-text-main placeholder:text-text-muted/70 outline-none py-0.5"
              />
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setOpen((v) => !v);
                }}
                className="text-text-muted hover:text-text-main p-0.5 cursor-pointer shrink-0"
                aria-label="Toggle dropdown"
              >
                <ChevronDown className={`size-3.5 transition-transform ${open ? "rotate-180" : ""}`} />
              </button>
            </div>
          </div>

          {open && (
            <div className="mt-1.5 w-full rounded-xl border border-border/80 bg-surface shadow-lg overflow-hidden z-30">
              <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-border/60 bg-bg/60">
                <div className="flex items-center gap-1.5 text-[11px] text-text-muted">
                  <Search className="size-3" />
                  <span>{loading ? "Loading..." : `${filteredOptions.length} available`}</span>
                </div>
                <div className="flex items-center gap-2">
                  {filteredOptions.length > 0 && (
                    <button
                      type="button"
                      onClick={handleSelectAllFiltered}
                      className="text-[11px] font-medium text-primary hover:underline cursor-pointer"
                    >
                      Select All
                    </button>
                  )}
                  {selected.length > 0 && (
                    <button
                      type="button"
                      onClick={() => onChange([])}
                      className="text-[11px] font-medium text-red-500 hover:underline cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>

              <div className="max-h-52 overflow-y-auto custom-scrollbar divide-y divide-border/40">
                {canAddManual && (
                  <button
                    type="button"
                    onClick={addManualValue}
                    className="w-full flex items-center gap-2 px-3 py-2 text-left text-xs text-primary hover:bg-primary/10 transition-colors cursor-pointer"
                  >
                    <Plus className="size-3.5 shrink-0" />
                    <span>Add custom tag:</span>
                    <code className="font-mono font-semibold truncate" data-i18n-skip="true">{trimmedQuery}</code>
                  </button>
                )}

                {filteredOptions.length === 0 ? (
                  <div className="px-3 py-4 text-center text-xs text-text-muted">
                    {emptyMessage}
                  </div>
                ) : (
                  filteredOptions.map((opt) => {
                    const isSelected = selectedLower.has(String(opt.value).toLowerCase());
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => toggleValue(opt.value)}
                        className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-left transition-colors cursor-pointer ${
                          isSelected ? "bg-primary/10" : "hover:bg-surface-2/70"
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0 flex-1">
                          <span
                            className={`size-4 rounded border flex items-center justify-center shrink-0 transition-colors ${
                              isSelected
                                ? "bg-primary border-primary text-white"
                                : "border-border/80 bg-bg"
                            }`}
                          >
                            {isSelected && <Check className="size-3" />}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <code className="text-xs font-mono font-medium text-text-main truncate" data-i18n-skip="true">
                                {opt.value}
                              </code>
                              {opt.badge && (
                                <span className="px-1.5 py-0.5 rounded bg-surface-2 text-[10px] font-medium text-text-muted shrink-0" data-i18n-skip="true">
                                  {opt.badge}
                                </span>
                              )}
                            </div>
                            {opt.sublabel && opt.sublabel !== opt.value && (
                              <p className="text-[11px] text-text-muted truncate" data-i18n-skip="true">
                                {opt.sublabel}
                              </p>
                            )}
                          </div>
                        </div>
                        {opt.meta && (
                          <span className="text-[10px] text-text-muted shrink-0 font-mono" data-i18n-skip="true">
                            {opt.meta}
                          </span>
                        )}
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

TagMultiSelect.propTypes = {
  label: PropTypes.string,
  description: PropTypes.string,
  mode: PropTypes.oneOf(["all", "custom"]).isRequired,
  onModeChange: PropTypes.func.isRequired,
  allLabel: PropTypes.string,
  customLabel: PropTypes.string,
  selected: PropTypes.arrayOf(PropTypes.string),
  onChange: PropTypes.func.isRequired,
  options: PropTypes.arrayOf(
    PropTypes.shape({
      value: PropTypes.string.isRequired,
      label: PropTypes.string,
      sublabel: PropTypes.string,
      badge: PropTypes.string,
      meta: PropTypes.string,
    })
  ),
  placeholder: PropTypes.string,
  emptyMessage: PropTypes.string,
  allowManual: PropTypes.bool,
  disabled: PropTypes.bool,
  loading: PropTypes.bool,
};
