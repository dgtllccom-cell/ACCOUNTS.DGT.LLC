"use client";

import { useEffect, useState } from "react";

export type TopBarSlots = { title: HTMLElement | null; actions: HTMLElement | null };

/**
 * The ERP top bar (components/layout/erp-page-actions.tsx) exposes two slots: #erp-page-title-slot (replaces the bar's
 * default title) and #erp-page-actions-slot (buttons before View / Actions / ✕). A page portals its own heading and
 * buttons there instead of drawing a second header strip. Both are null when the bar is not on screen — render a fallback.
 */
export function useTopBarSlots(): TopBarSlots {
  const [slots, setSlots] = useState<TopBarSlots>({ title: null, actions: null });
  useEffect(() => {
    setSlots({ title: document.getElementById("erp-page-title-slot"), actions: document.getElementById("erp-page-actions-slot") });
  }, []);
  return slots;
}
