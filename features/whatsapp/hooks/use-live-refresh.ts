"use client";

import { useEffect, useRef } from "react";

/** Runs `refresh` every few seconds while the page is being looked at, and at once when the person comes back to it. */
export function useLiveRefresh(refresh: () => void, everyMs = 8000) {
  const latest = useRef(refresh);
  latest.current = refresh;

  useEffect(() => {
    const run = () => { if (!document.hidden) latest.current(); };
    const timer = setInterval(run, everyMs);
    document.addEventListener("visibilitychange", run);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", run);
    };
  }, [everyMs]);
}
