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
import Link from "next/link";
import type { Route } from "next";
import { DEMO_CARD_COLORS, DemoBigFigure, DemoCard, DemoCards, DemoChip, DemoListBar, DemoRows, DemoTablePanel, DemoTile, DemoTileRow, DemoTopBar, demoGhostBtn, demoNewBtn, demoTabClass, demoWhiteBtn, type DemoLevel } from "@/components/design/demo-kit";
import { GmailPagination } from "@/components/ui/gmail-pagination";
import type { ListBarChip } from "@/components/ui/list-bar";

export type DemoPager = { page: number; pageSize: number; onPageChange: (p: number) => void; onPageSizeChange: (n: number) => void };

/** White search box for a DemoListBar / DemoTopBar. */
export function DemoBarSearch({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <label className="relative block w-full sm:w-auto">
      <span className="sr-only">{placeholder}</span>
      <Search className="pointer-events-none absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" aria-hidden="true" />
      <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder}
        className="h-8 w-full rounded-[9px] border-0 bg-white ps-8 pe-3 text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-white/60 sm:w-56" />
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
      {/* Tables scroll sideways on small screens instead of being clipped by the panel. */}
      <div className="overflow-x-auto">{children}</div>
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

export type DemoBarLink = { href: string; label: ReactNode; icon?: ReactNode; kind?: "ghost" | "white" | "new"; testId?: string };
export type DemoBarTab = { href: string; label: ReactNode; on: boolean; testId?: string };

/**
 * DemoTopBar for SERVER pages: the kit's button classes and tab class cannot be read from a server component,
 * so links and tabs are passed as plain data and styled here. `children` (server-rendered controls) go after the links.
 */
export function DemoServerTopBar({ title, icon, chips, level, links, tabs, below, children, testId }: {
  title: ReactNode;
  icon?: ReactNode;
  chips?: ReactNode[];
  level?: DemoLevel;
  links?: DemoBarLink[];
  tabs?: DemoBarTab[];
  below?: ReactNode;
  children?: ReactNode;
  testId?: string;
}) {
  const cls = { ghost: demoGhostBtn, white: demoWhiteBtn, new: demoNewBtn };
  const hasBelow = (tabs && tabs.length > 0) || below;
  return (
    <DemoTopBar title={title} icon={icon} chips={chips} level={level} testId={testId}
      below={hasBelow ? (
        <>
          {tabs?.map((tb, i) => (
            <Link key={i} href={tb.href as Route} data-testid={tb.testId} className={demoTabClass(tb.on)}>{tb.label}</Link>
          ))}
          {below}
        </>
      ) : undefined}>
      {children}
      {links?.map((l, i) => (
        <Link key={i} href={l.href as Route} data-testid={l.testId} className={cls[l.kind ?? "ghost"]}>
          {l.icon}<span>{l.label}</span>
        </Link>
      ))}
    </DemoTopBar>
  );
}

export type DemoLinkKpi = {
  id: string;
  label: ReactNode;
  value: ReactNode;
  icon?: ReactNode;
  badge?: ReactNode;
  /** Tailwind text colour class for the badge. */
  badgeClass?: string;
  /** Tailwind text colour class for the value. */
  valueClass?: string;
  link?: string;
  linkLabel?: ReactNode;
  sub?: ReactNode;
};

/**
 * KPI items grouped into the 3 demo cards: the first item of a group is the card's title + big figure (+ badge, + link),
 * the others are flush DemoTiles under it (label · value · badge / link note). One level, no boxes inside cards.
 */
export function DemoGroupedKpiCards({ groups, className }: { groups: DemoLinkKpi[][]; className?: string }) {
  const gs = groups.filter((g) => g.length > 0);
  if (gs.length === 0) return null;
  const linkEl = (it: DemoLinkKpi) =>
    it.link && it.linkLabel ? (
      <a href={it.link} className="inline-flex items-center gap-1 font-sans text-[11px] font-bold text-blue-600 hover:text-blue-700 dark:text-blue-400">
        <span>{it.linkLabel}</span><span className="rtl:rotate-180">→</span>
      </a>
    ) : null;
  return (
    <DemoCards className={className}>
      {gs.map((g, gi) => {
        const [head, ...rest] = g;
        const color = DEMO_CARD_COLORS[gi % DEMO_CARD_COLORS.length];
        return (
          <DemoCard key={head.id} testId={`kpi-${head.id}`} title={head.label} sub={head.sub} icon={head.icon} color={color} right={linkEl(head)}>
            <DemoBigFigure value={<span className={head.valueClass}>{head.value}</span>}
              badge={head.badge != null && head.badge !== "" ? <span className={head.badgeClass}>{head.badge}</span> : undefined} />
            {rest.length > 0 ? (
              <DemoTileRow cols={rest.length >= 3 ? 3 : 2}>
                {rest.map((it, i) => (
                  <DemoTile key={it.id} testId={`kpi-${it.id}`} color={DEMO_CARD_COLORS[(gi + i + 1) % DEMO_CARD_COLORS.length]} label={it.label}
                    value={<span className={it.valueClass}>{it.value}</span>}
                    note={(it.badge != null && it.badge !== "") || it.link ? (
                      <span className="flex flex-wrap items-center gap-2">
                        {it.badge != null && it.badge !== "" ? <span className={it.badgeClass}>{it.badge}</span> : null}
                        {it.sub ? <span>{it.sub}</span> : null}
                        {linkEl(it)}
                      </span>
                    ) : it.sub} />
                ))}
              </DemoTileRow>
            ) : null}
          </DemoCard>
        );
      })}
    </DemoCards>
  );
}

/** Drop-in for components/ui/list-bar.tsx `<ListBar>` where the bar sits inside an existing panel: the demo gradient bar
 *  with the same chips / search, and the Gmail pager on a white pill at the end of the bar. */
export function DemoListBarLB({ title, count, countLabel, chips, search, onSearch, searchPlaceholder, pager, level }: {
  title: ReactNode; count: number; countLabel?: ReactNode; chips?: ListBarChip[]; search?: string; onSearch?: (v: string) => void;
  searchPlaceholder?: string; pager?: DemoPager; level?: DemoLevel;
}) {
  return (
    <DemoListBar title={title} count={count} countLabel={countLabel} level={level}>
      {chips?.map((c) => (
        <DemoChip key={c.key} on={c.on} onClick={c.onClick}>
          {c.dot ? <i className={`h-1.5 w-1.5 rounded-full ${c.dot}`} /> : null}
          {c.label}{c.count !== undefined ? <span className="opacity-70">{c.count}</span> : null}
        </DemoChip>
      ))}
      {onSearch ? <DemoBarSearch value={search ?? ""} onChange={onSearch} placeholder={searchPlaceholder} /> : null}
      {pager ? (
        <span className="rounded-[9px] bg-white px-2 py-0.5">
          <GmailPagination total={count} page={pager.page} pageSize={pager.pageSize} onPageChange={pager.onPageChange} onPageSizeChange={pager.onPageSizeChange} />
        </span>
      ) : null}
    </DemoListBar>
  );
}
