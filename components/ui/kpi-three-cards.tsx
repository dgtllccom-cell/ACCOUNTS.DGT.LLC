"use client";

/**
 * Owner-approved demo design (Dec 2026): a page's KPI tiles shown as THREE flat cards on one level.
 * The first tile of each group is the card's headline; the rest are label/value rows under it.
 * Presentation only — values come from the page's existing state.
 */
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export type KpiItem = { label: ReactNode; value: ReactNode; sub?: ReactNode };

const TONES = ["border-t-blue-600", "border-t-emerald-600", "border-t-amber-500"];

export function KpiThreeCards({ items, className }: { items: KpiItem[]; className?: string }) {
  const n = items.length;
  const base = Math.floor(n / 3);
  const extra = n % 3;
  const groups: KpiItem[][] = [];
  let at = 0;
  for (let g = 0; g < 3; g++) {
    const c = base + (g < extra ? 1 : 0);
    if (c > 0) groups.push(items.slice(at, at + c));
    at += c;
  }
  return (
    <div className={cn("grid grid-cols-1 gap-3 md:grid-cols-3", className)}>
      {groups.map((g, gi) => (
        <section key={gi} className={cn("rounded-xl border border-slate-200 border-t-4 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-slate-950", TONES[gi])}>
          <header className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h3 className="text-[13px] font-extrabold text-slate-800 dark:text-slate-100">{g[0].label}</h3>
              {g[0].sub ? <p className="text-[11px] text-slate-500">{g[0].sub}</p> : null}
            </div>
            <b className="shrink-0 text-lg font-black text-slate-900 dark:text-slate-50">{g[0].value}</b>
          </header>
          {g.slice(1).map((it, i) => (
            <div key={i} className="mt-2 flex items-center justify-between gap-3 border-t border-slate-100 pt-2 text-xs dark:border-slate-800">
              <span className="font-semibold text-slate-500">{it.label}{it.sub ? <span className="ms-1 text-slate-400">· {it.sub}</span> : null}</span>
              <b className="font-bold text-slate-800 dark:text-slate-100">{it.value}</b>
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}
