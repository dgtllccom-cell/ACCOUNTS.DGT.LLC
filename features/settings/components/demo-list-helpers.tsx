"use client";

/**
 * Settings / admin area helpers on top of the demo kit (components/design/demo-kit.tsx):
 *   <DemoListPanel>  DemoTablePanel + DemoListBar (title · count · chips · search) with the Gmail pager at the bottom of the table.
 * Same props as components/ui/list-bar.tsx so a page can swap one for the other without changing state or handlers.
 * Display only.
 */

import React from "react";
import type { ReactNode } from "react";
import { Search } from "lucide-react";
import { DEMO_CARD_COLORS, DemoBigFigure, DemoCard, DemoCards, DemoChip, DemoListBar, DemoRows, DemoTablePanel, type DemoLevel } from "@/components/design/demo-kit";
import { GmailPagination } from "@/components/ui/gmail-pagination";
import type { ListBarChip } from "@/components/ui/list-bar";

export type DemoPager = { page: number; pageSize: number; onPageChange: (p: number) => void; onPageSizeChange: (n: number) => void };

/** White search box for a DemoListBar / DemoTopBar. */
export function DemoBarSearch({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <label className="relative block">
      <span className="sr-only">{placeholder}</span>
      <Search className="pointer-events-none absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" aria-hidden="true" />
      <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder}
        className="h-8 w-48 rounded-[9px] border-0 bg-white ps-8 pe-3 text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-white/60 sm:w-56" />
    </label>
  );
}

export function DemoListPanel({ title, suffix, count, countLabel, chips, search, onSearch, searchPlaceholder, pager, actions, level, className, testId, children }: {
  title: ReactNode;
  suffix?: ReactNode;
  count?: number;
  countLabel?: ReactNode;
  chips?: ListBarChip[];
  search?: string;
  onSearch?: (v: string) => void;
  searchPlaceholder?: string;
  pager?: DemoPager;
  /** Extra controls on the list bar (buttons etc.). */
  actions?: ReactNode;
  level?: DemoLevel;
  className?: string;
  testId?: string;
  children: ReactNode;
}) {
  const hasRight = (chips && chips.length > 0) || onSearch || actions;
  return (
    <DemoTablePanel className={className}>
      <DemoListBar title={title} suffix={suffix} count={count} countLabel={countLabel} level={level} testId={testId}>
        {hasRight ? (
          <>
            {chips?.map((c) => (
              <DemoChip key={c.key} on={c.on} onClick={c.onClick}>
                {c.dot ? <i className={`h-1.5 w-1.5 rounded-full ${c.dot}`} /> : null}
                {c.label}{c.count !== undefined ? <span className="opacity-70">{c.count}</span> : null}
              </DemoChip>
            ))}
            {onSearch ? <DemoBarSearch value={search ?? ""} onChange={onSearch} placeholder={searchPlaceholder} /> : null}
            {actions}
          </>
        ) : null}
      </DemoListBar>
      {children}
      {pager && count !== undefined ? (
        <div className="flex justify-end border-t border-slate-100 px-3 py-2 dark:border-slate-800">
          <GmailPagination total={count} page={pager.page} pageSize={pager.pageSize} onPageChange={pager.onPageChange} onPageSizeChange={pager.onPageSizeChange} />
        </div>
      ) : null}
    </DemoTablePanel>
  );
}

export type DemoKpiItem = { label: ReactNode; value: ReactNode; sub?: ReactNode; icon?: ReactNode; testId?: string };

/**
 * A page's KPI tiles as the 3 demo cards (DemoCards + DemoCard), in DEMO_CARD_COLORS order. Up to 3 items → one card each;
 * more items are spread over the 3 cards: the first item of a card is its big figure, the others are label · value rows.
 * Every label and value is the page's own; nothing is added or dropped.
 */
export function DemoKpiCards({ items, className, cols = 3 }: { items: DemoKpiItem[]; className?: string; cols?: 3 }) {
  const n = items.length;
  const k = Math.min(cols, n);
  const base = Math.floor(n / Math.max(1, k));
  const extra = n % Math.max(1, k);
  const groups: DemoKpiItem[][] = [];
  let at = 0;
  for (let g = 0; g < k; g++) {
    const c = base + (g < extra ? 1 : 0);
    groups.push(items.slice(at, at + c));
    at += c;
  }
  if (n === 0) return null;
  return (
    <DemoCards className={className}>
      {groups.map((g, gi) => (
        <DemoCard key={gi} title={g[0].label} sub={g[0].sub} icon={g[0].icon} color={DEMO_CARD_COLORS[gi]} testId={g[0].testId}>
          <DemoBigFigure value={g[0].value} />
          {g.length > 1 ? (
            <DemoRows rows={g.slice(1).map((it) => [<>{it.label}{it.sub ? <span className="ms-1 text-slate-400">· {it.sub}</span> : null}</>, it.testId ? <span data-testid={it.testId}>{it.value}</span> : it.value] as [ReactNode, ReactNode])} />
          ) : null}
        </DemoCard>
      ))}
    </DemoCards>
  );
}
