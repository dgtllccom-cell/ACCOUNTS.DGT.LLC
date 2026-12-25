"use client";

import React, { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

/**
 * Owner (25 Dec 2026): "the Print and other buttons lower on the page — put them up into the white strip with the Back button."
 *
 * <PageStripActions> moves a page's own Print / Export / ⋮ buttons into the global page strip
 * (components/layout/erp-page-actions.tsx, slot #erp-page-actions-slot), just before the strip's View / Actions / ✕.
 *
 * Safe by design:
 *  - Layout only: the children are the page's own buttons with their own handlers — nothing is re-wired.
 *  - When the strip is not on screen (report pages / pages that draw their own chrome) the children render exactly where
 *    they are written, so nothing ever disappears.
 *  - The slot is tracked live: if the strip unmounts or re-mounts (route change, a page claiming its own chrome), the
 *    buttons follow it instead of staying inside a detached node.
 *  - Buttons styled for the blue demo bar (white ghost buttons) are re-coloured for the white strip by the strip's own CSS.
 */
export function PageStripActions({ children, testId, scopeClassName }: {
  children: ReactNode;
  testId?: string;
  /** A design-scope class the moved buttons need for their CSS variables (e.g. "dgt-pa"), applied only inside the strip. */
  scopeClassName?: string;
}) {
  const slot = usePageStripSlot();
  if (!slot) return <>{children}</>;
  return createPortal(
    <div data-strip-actions data-testid={testId} className={`flex flex-wrap items-center gap-1.5${scopeClassName ? ` ${scopeClassName}` : ""}`}>
      {children}
    </div>,
    slot
  );
}

const SLOT_ID = "erp-page-actions-slot";

/** The strip's actions slot while it is on screen, else null. */
export function usePageStripSlot(): HTMLElement | null {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  useEffect(() => {
    let raf = 0;
    const read = () => {
      raf = 0;
      const el = document.getElementById(SLOT_ID);
      setSlot((cur) => (cur === el && (!el || el.isConnected) ? cur : el && el.isConnected ? el : null));
    };
    read();
    const mo = new MutationObserver(() => { if (!raf) raf = requestAnimationFrame(read); });
    mo.observe(document.body, { childList: true, subtree: true });
    return () => { mo.disconnect(); if (raf) cancelAnimationFrame(raf); };
  }, []);
  return slot;
}
