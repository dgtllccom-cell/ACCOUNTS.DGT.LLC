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

import { DEMO_CARD_COLORS, DemoBigFigure, DemoCard, DemoRows } from "@/components/design/demo-kit";

/** Same look as the register cards (demo kit): coloured top line + icon tile, big figure, flat label/value rows. */
export function KpiCards3({ cards, className }: { cards: KpiCard3[]; className?: string }) {
  return (
    <div className={cn("grid grid-cols-1 gap-3.5 md:grid-cols-3", className)} data-testid="kpi-cards3">
      {cards.slice(0, 3).map((c, i) => (
        <DemoCard key={i} title={c.title} sub={c.sub} color={DEMO_CARD_COLORS[i]}>
          {c.value !== undefined && c.value !== null ? <DemoBigFigure value={c.value} /> : null}
          {c.rows && c.rows.length > 0 ? <DemoRows rows={c.rows} /> : null}
        </DemoCard>
      ))}
    </div>
  );
}
