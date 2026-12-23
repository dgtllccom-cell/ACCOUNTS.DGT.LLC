"use client";

import React from "react";

/**
 * Owner-approved demo design (Dec 2026): THREE flat cards on one level — a headline (title, small subtitle, big value)
 * and label/value rows under it. The 3rd card is usually the role card (Country-wise / Branch-wise / User-wise).
 * No nested boxes, no truncation. Presentation only — values come from the page's own state.
 */
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export type KpiCard3 = { title: ReactNode; sub?: ReactNode; value?: ReactNode; rows?: Array<[ReactNode, ReactNode]> };

const TONES = ["border-t-blue-600", "border-t-emerald-600", "border-t-violet-600"];

export function KpiCards3({ cards, className }: { cards: KpiCard3[]; className?: string }) {
  return (
    <div className={cn("grid grid-cols-1 gap-3 md:grid-cols-3", className)} data-testid="kpi-cards3">
      {cards.slice(0, 3).map((c, i) => (
        <section key={i} className={cn("rounded-xl border border-slate-200 border-t-4 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-slate-950", TONES[i])}>
          <header className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h3 className="text-[13px] font-extrabold text-slate-800 dark:text-slate-100">{c.title}</h3>
              {c.sub ? <p className="text-[11px] text-slate-500">{c.sub}</p> : null}
            </div>
            {c.value !== undefined && c.value !== null ? <b className="shrink-0 text-lg font-black text-slate-900 dark:text-slate-50">{c.value}</b> : null}
          </header>
          {(c.rows || []).map(([label, value], j) => (
            <div key={j} className="mt-2 flex items-start justify-between gap-3 border-t border-slate-100 pt-2 text-xs dark:border-slate-800">
              <span className="font-semibold text-slate-500">{label}</span>
              <b className="text-end font-bold text-slate-800 dark:text-slate-100">{value}</b>
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}
