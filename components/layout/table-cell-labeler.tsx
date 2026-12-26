"use client";

import { useEffect, useRef } from "react";

/**
 * Drop <TableCellLabeler /> as the FIRST child of a screen root that carries `data-responsive-tables`.
 * It gives every body cell of every table inside that root a data-label = its column header (in whatever
 * language the header is rendered). Registers with 7+ columns are marked data-cells-labelled, smaller summary
 * tables data-fit-table. The CSS block "Responsive tables inside [data-responsive-tables]" in app/globals.css shows
 * registers as label/value cards when the root is narrower than a wide desktop, shrinks summary tables to the
 * screen, and lets wide registers fit a desktop without sideways scrolling.
 * A table with data-no-cards (or inside one) is left alone and stays a scrolling table.
 * Pure presentation: rows, totals, actions, sorting and data are untouched; print keeps the real table.
 */
const CARD_MIN_COLUMNS = 7;
const SORT_GLYPHS = /[↕↑↓▲▼⇅]/g;

function labelTable(table: HTMLTableElement) {
  // a table that opts out of cards (data-no-cards, e.g. the grouped register designs) always stays a table
  if (table.closest("[data-no-cards]")) return;
  const head = table.tHead?.rows[table.tHead.rows.length - 1] ?? null;
  if (!head || head.cells.length < 2) return;
  const labels: string[] = [];
  for (const th of Array.from(head.cells)) {
    const text = (th.getAttribute("data-label-text") || th.textContent || "").replace(SORT_GLYPHS, "").replace(/\s+/g, " ").trim();
    const span = Math.max(1, Number(th.getAttribute("colspan") || 1));
    for (let i = 0; i < span; i++) labels.push(text);
  }
  for (const body of Array.from(table.tBodies)) {
    for (const row of Array.from(body.rows)) {
      let col = 0;
      for (const cell of Array.from(row.cells)) {
        const span = Math.max(1, Number(cell.getAttribute("colspan") || 1));
        const label = span > 1 && span >= labels.length - 1 ? "" : labels[col] ?? "";
        if (cell.getAttribute("data-label") !== label) cell.setAttribute("data-label", label);
        col += span;
      }
    }
  }
  // wide registers (7+ columns) become cards on narrow screens; small summary tables just shrink to fit
  const mark = labels.length >= CARD_MIN_COLUMNS ? "data-cells-labelled" : "data-fit-table";
  if (!table.hasAttribute(mark)) table.setAttribute(mark, "");
}

export function TableCellLabeler() {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const root = ref.current?.parentElement;
    if (!root) return;
    let timer: number | undefined;
    const run = () => root.querySelectorAll("table").forEach((t) => labelTable(t as HTMLTableElement));
    const schedule = () => { if (timer) window.clearTimeout(timer); timer = window.setTimeout(run, 80); };
    run();
    const mo = new MutationObserver((records) => {
      if (records.every((r) => r.type === "attributes")) return; // our own data-label writes
      schedule();
    });
    mo.observe(root, { childList: true, subtree: true, characterData: true });
    return () => { mo.disconnect(); if (timer) window.clearTimeout(timer); };
  }, []);
  return <span ref={ref} hidden aria-hidden="true" />;
}
