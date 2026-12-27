"use client";

import PropTypes from "prop-types";
import { useSharedSecondTick } from "@/shared/hooks/useSharedTick";

export default function CooldownTimer({ until }) {
  const targetMs = until ? new Date(until).getTime() : 0;
  const now = useSharedSecondTick(targetMs > Date.now());
  const diff = targetMs - now;

  if (!targetMs || diff <= 0) return null;

  const secs = Math.floor(diff / 1000);
  let remaining = "";
  if (secs < 60) {
    remaining = `${secs}s`;
  } else if (secs < 3600) {
    remaining = `${Math.floor(secs / 60)}m ${secs % 60}s`;
  } else {
    const hrs = Math.floor(secs / 3600);
    const mins = Math.floor((secs % 3600) / 60);
    remaining = `${hrs}h ${mins}m`;
  }

  return (
    <span className="inline-flex items-center gap-1 text-xs text-orange-500 font-mono">
      <span className="material-symbols-outlined text-[13px]">timer</span>
      {remaining}
    </span>
  );
}

CooldownTimer.propTypes = {
  until: PropTypes.string.isRequired,
};
