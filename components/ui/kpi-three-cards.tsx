"use client";
import React from "react";

/**
 * Owner-approved demo design (Dec 2026): a page's KPI tiles shown as THREE flat cards on one level.
 * The first tile of each group is the card's headline; the rest are label/value rows under it.
 * Presentation only — values come from the page's existing state.
 */
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export type KpiItem = { label: ReactNode; value: ReactNode; sub?: ReactNode };

import { DEMO_CARD_COLORS, DemoBigFigure, DemoCard, DemoRows } from "@/components/design/demo-kit";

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
    <div className={cn("grid grid-cols-1 gap-3.5 md:grid-cols-3", className)}>
      {groups.map((g, gi) => (
        <DemoCard key={gi} title={g[0].label} sub={g[0].sub} color={DEMO_CARD_COLORS[gi]}>
          <DemoBigFigure value={g[0].value} />
          {g.length > 1 ? <DemoRows rows={g.slice(1).map((it) => [<>{it.label}{it.sub ? <span className="ms-1 text-slate-400">· {it.sub}</span> : null}</>, it.value] as [React.ReactNode, React.ReactNode])} /> : null}
        </DemoCard>
      ))}
    </div>
  );
}
