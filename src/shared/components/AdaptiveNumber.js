"use client";

import { useLayoutEffect, useRef, useState } from "react";
import PropTypes from "prop-types";

export function formatFullNumber(value) {
  return new Intl.NumberFormat("en-US").format(Math.round(Number(value || 0)));
}

export function formatCompactNumber(value) {
  const n = Math.round(Number(value || 0));
  const abs = Math.abs(n);
  const trim = (x) => x.toFixed(2).replace(/\.?0+$/, "");
  if (abs >= 1_000_000_000_000) return `${trim(n / 1_000_000_000_000)}T`;
  if (abs >= 1_000_000_000) return `${trim(n / 1_000_000_000)}B`;
  if (abs >= 1_000_000) return `${trim(n / 1_000_000)}M`;
  if (abs >= 10_000) return `${trim(n / 1_000)}K`;
  return formatFullNumber(n);
}

export default function AdaptiveNumber({
  value,
  fullText,
  compactText,
  title,
  as: Tag = "p",
  className = "",
  ...rest
}) {
  const containerRef = useRef(null);
  const measureRef = useRef(null);
  const [useCompact, setUseCompact] = useState(false);

  const resolvedFull = fullText ?? formatFullNumber(value);
  const resolvedCompact = compactText ?? formatCompactNumber(value);
  const resolvedTitle = title ?? resolvedFull;

  useLayoutEffect(() => {
    const container = containerRef.current;
    const measure = measureRef.current;
    if (!container || !measure) return;

    const checkOverflow = () => {
      const available = container.clientWidth;
      if (available <= 0) return;
      const needed = measure.scrollWidth;
      setUseCompact(needed > available + 1 && resolvedCompact !== resolvedFull);
    };

    checkOverflow();

    let ro;
    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(checkOverflow);
      ro.observe(container);
    }

    let cancelled = false;
    if (typeof document !== "undefined" && document.fonts?.ready) {
      document.fonts.ready.then(() => {
        if (!cancelled) checkOverflow();
      });
    }

    return () => {
      cancelled = true;
      if (ro) ro.disconnect();
    };
  }, [resolvedFull, resolvedCompact]);

  return (
    <Tag
      ref={containerRef}
      title={resolvedTitle}
      className={`relative block w-full overflow-hidden whitespace-nowrap ${className}`}
      {...rest}
    >
      <span
        ref={measureRef}
        aria-hidden="true"
        className="invisible pointer-events-none absolute left-0 top-0 whitespace-nowrap select-none"
      >
        {resolvedFull}
      </span>
      <span className="block truncate">
        {useCompact ? resolvedCompact : resolvedFull}
      </span>
    </Tag>
  );
}

AdaptiveNumber.propTypes = {
  value: PropTypes.oneOfType([PropTypes.number, PropTypes.string]),
  fullText: PropTypes.string,
  compactText: PropTypes.string,
  title: PropTypes.string,
  as: PropTypes.elementType,
  className: PropTypes.string,
};
