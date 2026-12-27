"use client";

import { useEffect, useState } from "react";

export type TopBarSlots = { title: HTMLElement | null; actions: HTMLElement | null };

/**
 * The ERP bar (components/layout/erp-page-actions.tsx) exposes two slots: #erp-page-title-slot (replaces the bar's default title) and
 * #erp-page-actions-slot (buttons before View / Actions). A page portals its own heading and buttons there instead of drawing a second
 * header strip. Both are null while the bar is not on screen: render a fallback. They are followed live when the bar comes later.
 */
export function useTopBarSlots(): TopBarSlots {
  const [slots, setSlots] = useState<TopBarSlots>({ title: null, actions: null });
  useEffect(() => {
    let raf = 0;
    const read = () => {
      raf = 0;
      const title = document.getElementById("erp-page-title-slot"), actions = document.getElementById("erp-page-actions-slot");
      setSlots((now) => (now.title === title && now.actions === actions ? now : { title, actions }));
    };
    read();
    const mo = new MutationObserver(() => { if (!raf) raf = requestAnimationFrame(read); });
    mo.observe(document.body, { childList: true, subtree: true });
    return () => { mo.disconnect(); if (raf) cancelAnimationFrame(raf); };
  }, []);
  return slots;
}
