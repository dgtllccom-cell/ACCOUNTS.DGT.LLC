"use client";

/**
 * Small local helpers on top of the DGT demo kit (components/design/demo-kit.tsx) for the Shipping / Clearing / Ledger /
 * Roznamcha / Accounts pages. Display only — no labels, data or logic of their own.
 *
 *   <DemoCardsGrid cols={4}>  the same white box as <DemoCards>, for pages whose real summary has 2, 4, 5 or 6 cards
 *   <DemoStatCard>            one summary figure as a <DemoCard>: label as title, note as sub, the figure as a big number
 */

import React from "react";
import { cn } from "@/lib/utils";
import { DemoBigFigure, DemoCard, DEMO_CARD_COLORS } from "@/components/design/demo-kit";

const GRID: Record<number, string> = {
  1: "grid-cols-1",
  2: "grid-cols-1 sm:grid-cols-2",
  3: "grid-cols-1 md:grid-cols-3",
  4: "grid-cols-1 sm:grid-cols-2 lg:grid-cols-4",
  5: "grid-cols-1 sm:grid-cols-2 lg:grid-cols-5",
  6: "grid-cols-1 sm:grid-cols-3 xl:grid-cols-6",
};

export function DemoCardsGrid({ cols = 3, children, className }: { cols?: 1 | 2 | 3 | 4 | 5 | 6; children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("rounded-[18px] border border-slate-200 bg-white p-3 shadow-[0_14px_34px_-18px_rgba(15,23,42,0.3)] dark:border-slate-800 dark:bg-slate-900 print:hidden", className)}>
      <div className={cn("grid gap-3.5", GRID[cols] ?? GRID[3])}>{children}</div>
    </div>
  );
}

/** Small outline button for actions on a <DemoListBar> (same shape as <DemoChip>). */
export const demoListBtn =
  "inline-flex h-[30px] items-center gap-1.5 whitespace-nowrap rounded-full border border-white/35 bg-white/[0.08] px-3 text-xs font-bold text-white hover:bg-white/20 cursor-pointer disabled:opacity-50";

/** Colour for card number `i` (0-based) in page order. */
export const demoColor = (i: number) => DEMO_CARD_COLORS[i % DEMO_CARD_COLORS.length];

export function DemoStatCard({ index = 0, color, icon, label, sub, value, currency, badge, testId, onClick, children }: {
  index?: number; color?: string; icon?: React.ReactNode; label: React.ReactNode; sub?: React.ReactNode; value: React.ReactNode;
  currency?: React.ReactNode; badge?: React.ReactNode; testId?: string; onClick?: () => void; children?: React.ReactNode;
}) {
  return (
    <DemoCard title={label} sub={sub} icon={icon} color={color ?? demoColor(index)} testId={testId} onClick={onClick}>
      <DemoBigFigure currency={currency} value={value} badge={badge} />
      {children}
    </DemoCard>
  );
}
