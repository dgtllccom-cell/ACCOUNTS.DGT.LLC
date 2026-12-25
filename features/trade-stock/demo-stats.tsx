"use client";

/**
 * Trade & Stock area wrapper over the DGT demo kit: a row of summary cards (DemoCards + DemoCard + DemoBigFigure)
 * for pages whose old KPI row was a plain list of label → figure tiles. Display only; the labels and figures are the
 * page's own (passed in unchanged). Colours follow DEMO_CARD_COLORS in page order.
 */

import React from "react";
import { DEMO_CARD_COLORS, DemoBigFigure, DemoCard, DemoCards } from "@/components/design/demo-kit";
import { cn } from "@/lib/utils";

export type DemoStat = {
  label: React.ReactNode;
  value: React.ReactNode;
  icon?: React.ReactNode;
  sub?: React.ReactNode;
  badge?: React.ReactNode;
  currency?: React.ReactNode;
  /** Small line under the figure (kept from the old tile). */
  note?: React.ReactNode;
  color?: string;
  testId?: string;
  onClick?: () => void;
  /** Highlight (e.g. the active filter tile). */
  on?: boolean;
  /** The value is text (a name), not a figure: shown smaller and wrapped, never cut. */
  text?: boolean;
};

const COLS: Record<number, string> = {
  1: "md:grid-cols-1",
  2: "md:grid-cols-2",
  3: "md:grid-cols-3",
  4: "sm:grid-cols-2 md:grid-cols-4",
  5: "sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-5",
  6: "sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-6",
  7: "sm:grid-cols-2 md:grid-cols-4",
  8: "sm:grid-cols-2 md:grid-cols-4",
};

export function DemoStatCards({ items, className, testId }: { items: DemoStat[]; className?: string; testId?: string }) {
  const cols = COLS[Math.min(items.length, 8)] ?? COLS[8];
  return (
    <div data-testid={testId} className={cn("rounded-[18px] border border-slate-200 bg-white p-3 shadow-[0_14px_34px_-18px_rgba(15,23,42,0.3)] dark:border-slate-800 dark:bg-slate-900 print:hidden", className)}>
      <DemoCards boxed={false} className={cols}>
        {items.map((it, i) => {
          const color = it.color ?? DEMO_CARD_COLORS[i % DEMO_CARD_COLORS.length];
          return (
            <DemoCard
              key={i}
              testId={it.testId}
              title={it.label}
              sub={it.sub}
              icon={it.icon}
              color={color}
              onClick={it.onClick}
              className={it.on ? "ring-2 ring-offset-1" : undefined}
            >
              {it.text ? (
                <b className="mb-2 block break-words text-sm font-extrabold text-slate-900 dark:text-slate-100">{it.value}</b>
              ) : (
                <DemoBigFigure currency={it.currency} value={it.value} badge={it.badge} />
              )}
              {it.note != null && it.note !== "" ? <small className="-mt-1 block break-words text-[11px] font-semibold text-slate-500">{it.note}</small> : null}
            </DemoCard>
          );
        })}
      </DemoCards>
    </div>
  );
}
