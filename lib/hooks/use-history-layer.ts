"use client";

/**
 * One history step per opened panel / window (owner 27-Dec-2026: "Back must step back through what I opened").
 * While `open`, the layer owns one browser-history entry (URL param `name=value`), so the browser Back and an on-screen Back
 * both unwind exactly one level: register → warehouse window → goods-in panel → Back closes the panel → Back closes the
 * window → Back returns to the previous page.
 *  - Browser Back (popstate) → the layer is gone from history.state → `close()` is called.
 *  - The UI closes the layer (✕ / Back button / Escape) → we step history back once so no dead entry stays behind.
 * Uses the native History API (Next.js 15 keeps its router in sync with pushState / replaceState).
 */
import { useEffect, useRef } from "react";

type LayerState = { __layers?: string[] } & Record<string, unknown>;

function layersOf(state: unknown): string[] {
  const l = (state as LayerState | null)?.__layers;
  return Array.isArray(l) ? l : [];
}

export function useHistoryLayer(name: string, open: boolean, close: () => void, value: string = "1") {
  const pushed = useRef(false);
  const closeRef = useRef(close);
  closeRef.current = close;
  const valueRef = useRef(value);
  valueRef.current = value;

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!open) {
      if (pushed.current) {
        pushed.current = false;
        // closed from the UI: drop our history entry (only if it is still the top one)
        if (layersOf(window.history.state).at(-1) === name) window.history.back();
      }
      return;
    }
    if (!pushed.current) {
      const url = new URL(window.location.href);
      url.searchParams.set(name, valueRef.current);
      const prev = (window.history.state ?? {}) as LayerState;
      window.history.pushState({ ...prev, __layers: [...layersOf(prev), name] }, "", url.toString());
      pushed.current = true;
    }
    const onPop = () => {
      if (pushed.current && !layersOf(window.history.state).includes(name)) {
        pushed.current = false;
        closeRef.current();
      }
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [open, name]);

  // unmounted while open (the parent removed the panel): drop our step too
  useEffect(() => () => {
    if (typeof window === "undefined" || !pushed.current) return;
    pushed.current = false;
    if (layersOf(window.history.state).at(-1) === name) window.history.back();
  }, [name]);

  // keep the URL param current (e.g. switching to another warehouse) without adding a step
  useEffect(() => {
    if (typeof window === "undefined" || !open || !pushed.current) return;
    if (layersOf(window.history.state).at(-1) !== name) return;
    const url = new URL(window.location.href);
    if (url.searchParams.get(name) === value) return;
    url.searchParams.set(name, value);
    window.history.replaceState(window.history.state, "", url.toString());
  }, [open, name, value]);
}

/** On-screen Back: close the top layer if one is open (one step), else leave the page (history back, or the fallback). */
export function stepBack(fallback: () => void) {
  if (typeof window === "undefined") return fallback();
  if (window.history.length > 1) window.history.back();
  else fallback();
}
