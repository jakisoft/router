"use client";

import { useEffect, useState } from "react";

const listeners = new Set();
let timerId = null;
let visibilityBound = false;

function notifyAll() {
  if (typeof document !== "undefined" && document.hidden) return;
  const now = Date.now();
  listeners.forEach((fn) => fn(now));
}

function handleVisibilityChange() {
  if (typeof document !== "undefined" && !document.hidden && listeners.size > 0) {
    notifyAll();
  }
}

function ensureRunning() {
  if (timerId !== null) return;
  timerId = setInterval(notifyAll, 1000);
  if (!visibilityBound && typeof document !== "undefined") {
    visibilityBound = true;
    document.addEventListener("visibilitychange", handleVisibilityChange);
  }
}

function maybeStop() {
  if (listeners.size > 0) return;
  if (timerId !== null) {
    clearInterval(timerId);
    timerId = null;
  }
}

export function useSharedSecondTick(enabled = true) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!enabled) return;
    setNow(Date.now());
    listeners.add(setNow);
    ensureRunning();
    return () => {
      listeners.delete(setNow);
      maybeStop();
    };
  }, [enabled]);

  return now;
}
