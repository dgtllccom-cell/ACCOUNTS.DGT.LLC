"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

/**
 * Mounted ONCE in the dashboard frame — the shared safety net that keeps every page inside the screen.
 *
 * <main data-erp-content> hides sideways overflow (so the page itself never scrolls sideways), which means anything wider
 * than the screen used to be silently CUT OFF: a header row of badges, a button bar, a fixed-width block on a phone.
 * This guard does nothing while the page fits (one cheap scrollWidth check). Only when the content area really overflows
 * does it find the outermost culprit and fix just that element, with a data attribute styled in globals.css:
 *   data-fit-wrap   — a one-line flex row lets its items wrap onto the next line,
 *   data-fit-cap    — a box that is itself wider than the screen is capped to the available width and scrolls inside,
 *   data-fit-scroll — a grid whose columns do not fit keeps its layout but scrolls inside its own box,
 *   data-fit-break  — a long unbroken text (an e-mail, a reference) breaks instead of running off the edge.
 * Every check starts from scratch (old marks are removed first, in the same frame), so a mark never outlives the reason for it
 * (another width, rotated phone, data finished loading). Nothing is changed while the page fits, data is never touched, print is unaffected (screen-only CSS). Fixing a page's own
 * markup is still better: the attributes this guard sets show which elements to fix (see scripts/dev/responsive-all-screens-crawl.mjs).
 */
const MAX_PASSES = 8;
const MARKS = ["data-fit-wrap", "data-fit-cap", "data-fit-scroll", "data-fit-break"] as const;
const MARK_SELECTOR = MARKS.map((m) => `[${m}]`).join(",");

function overflowsX(el: HTMLElement) {
  return el.scrollWidth > el.clientWidth + 1;
}

function isScroller(cs: CSSStyleDeclaration) {
  return cs.overflowX === "auto" || cs.overflowX === "scroll";
}

function fit(main: HTMLElement) {
  for (let pass = 0; pass < MAX_PASSES; pass++) {
    if (!overflowsX(main)) return;
    const mr = main.getBoundingClientRect();
    let changed = false;
    const queue: Element[] = Array.from(main.children);
    while (queue.length) {
      const el = queue.shift();
      if (!(el instanceof HTMLElement)) continue;
      if (el.closest("[data-fit-ignore], [role=dialog], [data-radix-popper-content-wrapper]")) continue;
      // the body of a closed <details> (filter / menu popovers) is not shown
      if (el.parentElement instanceof HTMLDetailsElement && !el.parentElement.open && el.tagName !== "SUMMARY") continue;
      const cs = getComputedStyle(el);
      if (cs.display === "none" || cs.position === "fixed" || cs.position === "absolute") continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) continue;
      const tooWide = r.right > mr.right + 1 || r.left < mr.left - 1;
      if (isScroller(cs)) {
        // an existing inner scroller is fine as long as its own box stays inside the screen
        if (tooWide && !el.hasAttribute("data-fit-cap")) { el.setAttribute("data-fit-cap", ""); changed = true; }
        continue;
      }
      const inner = overflowsX(el);
      if (!tooWide && !inner) continue;
      if (tooWide) {
        // the box itself is wider than the screen (fixed width / min-width / w-max): first let a row wrap, then cap the box
        if (isRowFlex(cs) && !el.hasAttribute("data-fit-wrap")) { el.setAttribute("data-fit-wrap", ""); changed = true; continue; }
        if (!el.hasAttribute("data-fit-cap")) { el.setAttribute("data-fit-cap", ""); changed = true; continue; }
      }
      if (inner) {
        if (isRowFlex(cs) && !el.hasAttribute("data-fit-wrap")) { el.setAttribute("data-fit-wrap", ""); changed = true; continue; }
        if (cs.display.includes("grid") && !el.hasAttribute("data-fit-scroll")) { el.setAttribute("data-fit-scroll", ""); changed = true; continue; }
        if (el.children.length === 0 && !el.hasAttribute("data-fit-break")) { el.setAttribute("data-fit-break", ""); changed = true; continue; }
      }
      queue.push(...Array.from(el.children));
    }
    if (!changed) return;
  }
}

function isRowFlex(cs: CSSStyleDeclaration) {
  return cs.display.includes("flex") && cs.flexDirection.startsWith("row") && cs.flexWrap === "nowrap";
}

export function FitToScreenGuard() {
  const pathname = usePathname();
  useEffect(() => {
    const main = document.querySelector<HTMLElement>("main[data-erp-content]");
    if (!main) return;
    let timer: number | undefined;
    let raf = 0;
    let running = false;
    // set when a check could not make the page fit; only a real change (DOM / size) clears it, so the poll below never loops
    let stuck = false;
    const run = () => {
      raf = 0;
      running = true;
      try {
        const marked = main.querySelectorAll(MARK_SELECTOR);
        marked.forEach((el) => MARKS.forEach((m) => el.removeAttribute(m)));
        fit(main);
        stuck = overflowsX(main);
      } finally {
        // our own attribute writes must not trigger another round
        window.setTimeout(() => { running = false; }, 0);
      }
    };
    const schedule = () => {
      // throttle, not debounce: a page that re-renders all the time (live clock, polling) must still get checked
      if (running || timer) return;
      timer = window.setTimeout(() => { timer = undefined; if (!raf) raf = requestAnimationFrame(run); }, 250);
    };
    schedule();
    const mo = new MutationObserver((records) => {
      if (records.every((r) => r.type === "attributes" && /^data-fit-/.test(r.attributeName || ""))) return;
      stuck = false;
      schedule();
    });
    mo.observe(main, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["class", "style"] });
    const onResize = () => { stuck = false; schedule(); };
    window.addEventListener("resize", onResize);
    // fonts, images and charts can widen a page without any DOM change: a cheap overflow check catches those too
    const poll = window.setInterval(() => { if (!stuck && overflowsX(main)) schedule(); }, 1500);
    return () => {
      window.clearInterval(poll);
      mo.disconnect();
      window.removeEventListener("resize", onResize);
      if (timer) window.clearTimeout(timer);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [pathname]);
  return null;
}
