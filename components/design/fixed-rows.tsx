"use client";

import React, { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

/** Room for the rows on a screen: what is left under the cards, or a good part of the screen when the table starts low. */
export function rowsHeight(viewport: number, top: number, after: number): number {
  const left = Math.floor(viewport - top - after);
  return left >= 240 ? left : Math.round(viewport * 0.7);
}

/**
 * Owner (28 Dec 2026): scrolling moves only what is written inside the table; the bar, the cards and the table's heading stay where they are.
 * Wraps a table in place of `<div className="overflow-x-auto">`. Computers only: on a phone the page scrolls as a whole. Prints are not cut
 * (the print window and @media print take the limit off).
 */
export function FixedRows({ children, className, ...rest }: React.HTMLAttributes<HTMLDivElement>) {
  const box = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const fit = () => {
      if (window.innerWidth < 1024) { el.style.removeProperty("--rows-h"); return; }
      const r = el.getBoundingClientRect(), panel = el.parentElement?.getBoundingClientRect();
      const after = Math.max(0, (panel?.bottom ?? r.bottom) - r.bottom) + 28; // the pager under the table and the page's own margin
      el.style.setProperty("--rows-h", `${rowsHeight(window.innerHeight, r.top + window.scrollY, after)}px`);
    };
    fit();
    window.addEventListener("resize", fit);
    // cards that load later push the table down
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(fit);
    let up: HTMLElement | null = el.parentElement;
    for (let i = 0; ro && up && i < 3; i++, up = up.parentElement) ro.observe(up);
    return () => { window.removeEventListener("resize", fit); ro?.disconnect(); };
  }, []);
  return <div ref={box} data-fixed-rows {...rest} className={cn("relative overflow-x-auto", className)}>{children}</div>;
}
