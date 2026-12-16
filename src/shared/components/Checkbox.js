"use client";

import { useEffect, useRef } from "react";
import { Check, Minus } from "lucide-react";
import { cn } from "@/shared/utils/cn";

export default function Checkbox({
  checked = false,
  indeterminate = false,
  onChange,
  onClick,
  disabled = false,
  readOnly = false,
  size = "md",
  className,
  "aria-label": ariaLabel,
  title,
  id,
  name,
}) {
  const inputRef = useRef(null);

  useEffect(() => {
    if (inputRef.current) {
      inputRef.current.indeterminate = Boolean(indeterminate);
    }
  }, [indeterminate]);

  const isMarked = Boolean(checked) || Boolean(indeterminate);
  const boxSize = size === "sm" ? "size-3.5" : "size-4";
  const iconSize = size === "sm" ? "size-2.5" : "size-3";

  return (
    <span
      title={title}
      onClick={onClick}
      className={cn(
        "relative inline-flex items-center justify-center shrink-0 align-middle select-none",
        boxSize,
        disabled ? "opacity-50 cursor-not-allowed" : readOnly ? "cursor-default" : "cursor-pointer",
        className
      )}
    >
      <input
        ref={inputRef}
        id={id}
        name={name}
        type="checkbox"
        checked={Boolean(checked)}
        onChange={readOnly ? undefined : onChange}
        disabled={disabled}
        readOnly={readOnly}
        aria-label={ariaLabel}
        className={cn(
          "peer absolute inset-0 m-0 size-full opacity-0",
          disabled ? "cursor-not-allowed" : readOnly ? "cursor-default" : "cursor-pointer"
        )}
      />
      <span
        aria-hidden="true"
        className={cn(
          "size-full rounded-[5px] border flex items-center justify-center transition-all duration-150 pointer-events-none",
          "peer-focus-visible:ring-2 peer-focus-visible:ring-primary/35 peer-focus-visible:border-primary",
          isMarked
            ? "bg-primary border-primary text-white shadow-[0_2px_8px_-2px_rgba(229,106,74,0.5)]"
            : "border-border/80 bg-bg peer-hover:border-primary/60"
        )}
      >
        {indeterminate ? (
          <Minus className={cn(iconSize, "stroke-[2.75]")} />
        ) : checked ? (
          <Check className={cn(iconSize, "stroke-[2.75]")} />
        ) : null}
      </span>
    </span>
  );
}
