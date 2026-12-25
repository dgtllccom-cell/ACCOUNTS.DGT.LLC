"use client";

/**
 * Small local wrappers over the demo kit (components/design/demo-kit.tsx) for the reports / office area pages.
 * Display only: they take the page's existing texts, values and handlers and only change the look.
 *
 *   <DemoPageStrip>  replaces the old PageStrip: thin demo top bar with the same Back (router.back) + title + controls;
 *                    the old subtitle stays, on the bar's second line.
 *   <DemoKpiCards>   a page's KPI tiles as the 3 demo cards (same grouping as components/ui/kpi-three-cards.tsx:
 *                    the first tile of each group is the card's big figure, the rest are label/value rows under it).
 *   demoInput / demoSelect  classes for inputs that now sit on the coloured top bar.
 */

import React from "react";
import { useRouter } from "next/navigation";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { t } from "@/lib/i18n/ui";
import { DEMO_CARD_COLORS, DemoBigFigure, DemoCard, DemoCards, DemoRows, DemoTopBar } from "@/components/design/demo-kit";

export const demoInput =
  "h-8 rounded-[9px] border-0 bg-white px-2.5 text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-white/60";
export const demoSelect =
  "h-8 rounded-[9px] border-0 bg-white px-2 text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-white/60";

export function DemoPageStrip({ title, subtitle, icon, children, below, testId }: {
  title: React.ReactNode; subtitle?: React.ReactNode; icon?: React.ReactNode; children?: React.ReactNode; below?: React.ReactNode; testId?: string;
}) {
  const router = useRouter();
  const lang = useActiveLanguage();
  return (
    <div data-page-chrome className="no-print">
      <DemoTopBar
        testId={testId}
        title={title}
        icon={icon}
        onBack={() => router.back()}
        backLabel={t(lang, "common.back", "Back")}
        below={subtitle || below ? (
          <>
            {subtitle ? <p className="m-0 break-words text-xs font-medium text-indigo-100">{subtitle}</p> : null}
            {below}
          </>
        ) : undefined}
      >
        {children}
      </DemoTopBar>
    </div>
  );
}

export type DemoKpiItem = { label: React.ReactNode; value: React.ReactNode; sub?: React.ReactNode; icon?: React.ReactNode; testId?: string };

/** N KPI tiles → up to 3 demo cards (card colours in DEMO_CARD_COLORS order). */
export function DemoKpiCards({ items = [], groups: given, className, boxed = true }: {
  items?: DemoKpiItem[]; /** Explicit grouping (one array per card) instead of the even split. */ groups?: DemoKpiItem[][]; className?: string; boxed?: boolean;
}) {
  const n = items.length;
  const groupCount = Math.min(3, n);
  const base = groupCount > 0 ? Math.floor(n / groupCount) : 0;
  const extra = groupCount > 0 ? n % groupCount : 0;
  const groups: DemoKpiItem[][] = [];
  let at = 0;
  for (let g = 0; g < groupCount; g++) {
    const c = base + (g < extra ? 1 : 0);
    if (c > 0) groups.push(items.slice(at, at + c));
    at += c;
  }
  const cards = (given ?? groups).filter((g) => g.length > 0).slice(0, 3);
  if (cards.length === 0) return null;
  return (
    <DemoCards className={className} boxed={boxed}>
      {cards.map((g, gi) => (
        <DemoCard key={gi} testId={g[0].testId} title={g[0].label} sub={g[0].sub} icon={g[0].icon} color={DEMO_CARD_COLORS[gi]}>
          <DemoBigFigure value={g[0].value} />
          {g.length > 1 ? (
            <DemoRows rows={g.slice(1).map((it) => [
              <span key="l" data-testid={it.testId}>{it.label}{it.sub ? <span className="ms-1 text-slate-400">· {it.sub}</span> : null}</span>,
              it.value,
            ] as [React.ReactNode, React.ReactNode])} />
          ) : null}
        </DemoCard>
      ))}
    </DemoCards>
  );
}

/** The DemoCards white box for pages that show 4 cards (e.g. an extra Super Admin card): same look, 4 in a row on wide screens. */
export function DemoCardsBox({ children, four }: { children: React.ReactNode; four?: boolean }) {
  return (
    <div className="rounded-[18px] border border-slate-200 bg-white p-3 shadow-[0_14px_34px_-18px_rgba(15,23,42,0.3)] dark:border-slate-800 dark:bg-slate-900 print:hidden">
      <div className={four ? "grid grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-4" : "grid grid-cols-1 gap-3.5 md:grid-cols-3"}>{children}</div>
    </div>
  );
}
