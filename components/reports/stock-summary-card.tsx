"use client";

import React, { type ComponentType, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * One summary card for the top of the Stock pages (P/S Journal, Journal Booking Stock, Purchase General Stock,
 * Warehouse Stock Register). Quantities are shown as one chip per unit that WRAP inside the card — never a sideways
 * scroll — and every line is "Label: value", so the ERP-wide hover bubble shows it in full. All text comes from the
 * caller already translated (5 languages); numbers and unit codes are data.
 */

export type StockCardTone = "emerald" | "rose" | "blue" | "indigo" | "amber" | "slate";

const TONES: Record<StockCardTone, { card: string; head: string; badge: string; value: string; icon: string }> = {
  emerald: {
    card: "border-slate-200 border-t-[3px] border-t-emerald-500 bg-white dark:border-emerald-900/60 dark:bg-slate-900",
    head: "text-emerald-800 dark:text-emerald-300",
    badge: "bg-emerald-100 text-emerald-900 dark:bg-emerald-900/60 dark:text-emerald-200",
    value: "text-emerald-700 dark:text-emerald-300",
    icon: "bg-emerald-600 text-white",
  },
  rose: {
    card: "border-slate-200 border-t-[3px] border-t-rose-500 bg-white dark:border-rose-900/60 dark:bg-slate-900",
    head: "text-rose-700 dark:text-rose-300",
    badge: "bg-rose-100 text-rose-900 dark:bg-rose-900/60 dark:text-rose-200",
    value: "text-rose-700 dark:text-rose-300",
    icon: "bg-rose-600 text-white",
  },
  blue: {
    card: "border-slate-200 border-t-[3px] border-t-blue-600 bg-white dark:border-blue-900/60 dark:bg-slate-900",
    head: "text-blue-800 dark:text-blue-300",
    badge: "bg-blue-100 text-blue-900 dark:bg-blue-900/60 dark:text-blue-200",
    value: "text-blue-800 dark:text-blue-300",
    icon: "bg-blue-600 text-white",
  },
  indigo: {
    card: "border-slate-200 border-t-[3px] border-t-indigo-600 bg-white dark:border-indigo-900/60 dark:bg-slate-900",
    head: "text-indigo-900 dark:text-indigo-300",
    badge: "bg-indigo-100 text-indigo-900 dark:bg-indigo-900/60 dark:text-indigo-200",
    value: "text-indigo-800 dark:text-indigo-300",
    icon: "bg-indigo-600 text-white",
  },
  amber: {
    card: "border-slate-200 border-t-[3px] border-t-amber-500 bg-white dark:border-amber-900/60 dark:bg-slate-900",
    head: "text-amber-800 dark:text-amber-300",
    badge: "bg-amber-100 text-amber-900 dark:bg-amber-900/60 dark:text-amber-200",
    value: "text-amber-800 dark:text-amber-300",
    icon: "bg-amber-500 text-white",
  },
  slate: {
    card: "border-slate-200 border-t-[3px] border-t-slate-400 bg-white dark:border-slate-700 dark:bg-slate-900",
    head: "text-slate-800 dark:text-slate-200",
    badge: "bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-200",
    value: "text-slate-900 dark:text-slate-100",
    icon: "bg-slate-600 text-white",
  },
};

export function stockToneClasses(tone: StockCardTone) {
  return TONES[tone];
}

/** Quantity per unit as wrapping chips ("1,300 BAG", "3,450 BOX" …); negative quantities in red. */
export function UnitQtyChips({
  qtyByUnit,
  tone,
  unitLabel = (u) => u,
  zero = "0",
}: {
  qtyByUnit: Record<string, number> | undefined;
  tone: StockCardTone;
  unitLabel?: (unit: string) => string;
  zero?: string;
}) {
  const entries = Object.entries(qtyByUnit ?? {}).filter(([, v]) => Math.abs(v) > 1e-9);
  if (entries.length === 0) {
    return <span className={cn("font-mono text-sm font-black", TONES[tone].value)}>{zero}</span>;
  }
  return (
    <span className="flex flex-wrap gap-1" dir="ltr">
      {entries.map(([unit, v]) => (
        <span
          key={unit}
          className={cn(
            "inline-flex items-baseline gap-1 rounded-md border px-1.5 py-0.5 font-mono text-[11px] font-black leading-4",
            v < 0
              ? "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300"
              : "border-slate-200 bg-slate-50 text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          )}
        >
          {v.toLocaleString("en-US", { maximumFractionDigits: 2 })}
          {unit !== "UNIT" ? <span className="text-[9.5px] font-bold text-slate-500 dark:text-slate-400">{unitLabel(unit)}</span> : null}
        </span>
      ))}
    </span>
  );
}

export type StockCardLine = { label: string; value: ReactNode; negative?: boolean };

export function StockSummaryCard({
  tone,
  icon: Icon,
  title,
  badge,
  qtyLabel,
  qty,
  lines = [],
  testId,
  children,
  className,
}: {
  tone: StockCardTone;
  icon: ComponentType<{ className?: string }>;
  title: string;
  /** e.g. "Bills: 8", "Lots: 8" */
  badge?: string;
  qtyLabel?: string;
  /** usually <UnitQtyChips/> */
  qty?: ReactNode;
  /** "Gross Wt (Kg)", "Net Wt (Kg)" … shown as "Label: value" lines */
  lines?: StockCardLine[];
  testId?: string;
  children?: ReactNode;
  className?: string;
}) {
  const t = TONES[tone];
  return (
    <section
      data-testid={testId}
      className={cn("flex min-w-0 flex-col rounded-2xl border p-3.5 shadow-2xs", t.card, className)}
    >
      <div className="flex items-start justify-between gap-2">
        <div className={cn("flex min-w-0 items-center gap-2", t.head)}>
          <span className={cn("flex h-7 w-7 shrink-0 items-center justify-center rounded-lg", t.icon)}>
            <Icon className="h-3.5 w-3.5" />
          </span>
          <h2 className="min-w-0 text-sm font-black leading-tight text-slate-900 [overflow-wrap:anywhere] dark:text-slate-100">{title}</h2>
        </div>
        {badge ? (
          <span className={cn("shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-black", t.badge)}>{badge}</span>
        ) : null}
      </div>

      {qty !== undefined ? (
        <div className="mt-2.5 min-w-0">
          {qtyLabel ? (
            <span className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">{qtyLabel}:</span>
          ) : null}
          {qty}
        </div>
      ) : null}

      {lines.length > 0 ? (
        <div className="mt-2.5 grid grid-cols-2 gap-2 border-t border-slate-100 pt-2 dark:border-slate-800">
          {lines.map((line) => (
            <div key={line.label} className="flex min-w-0 flex-col">
              <span className="text-[10px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">{line.label}:</span>
              <span
                className={cn("font-mono text-sm font-black [overflow-wrap:anywhere]", line.negative ? "text-rose-600 dark:text-rose-400" : t.value)}
                dir="ltr"
              >
                {line.value}
              </span>
            </div>
          ))}
        </div>
      ) : null}

      {children}
    </section>
  );
}
