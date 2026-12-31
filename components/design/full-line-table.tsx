"use client";

/**
 * Report pages in the approved list design (owner, 31 Dec 2026): small cards and one full-line table that always fits the screen,
 * with its own Settings for columns, widths and text size. Presentation only: rows, figures and actions are the page's own.
 */
import type { ReactNode } from "react";
import { CheckTable, TableSettings, useCheckTable } from "@/components/bill-check/check-table";
import type { Cell, Column, Row, Tone } from "@/lib/bill-check/sections";
import { CHECK_CSS, CHECK_PHONE_CSS } from "@/lib/bill-check/style";
import { cn } from "@/lib/utils";

export type { Column, Row, Tone };
/** A table cell that is the page's own element (a button, a badge, a progress bar). */
export const own = (node: ReactNode): Cell => [{ t: "", node }];
export const strong = (t: ReactNode, ...under: ReactNode[]): Cell => [
  ...(typeof t === "string" ? [{ t: t || "—", bold: true }] : [{ t: "", node: t }]), ...under.filter((x) => x !== null && x !== undefined && x !== "" && x !== false).map((x) => (typeof x === "string" ? { t: x, muted: true } : { t: "", node: x })),
];
export const text = (t: string | number | null | undefined): Cell => [{ t: t === null || t === undefined || t === "" ? "—" : String(t) }];
export const badge = (t: string, tone: Tone): Cell => [{ t: t || "—", tone }];

export function FullLineTable({ storageKey, title, count, columns, rows, empty, tools, footer, actions, onOpen, testId, rowTestId, head = "#1f2f7a", notice }: {
  storageKey: string; title: string; count?: ReactNode; columns: Column[]; rows: Row[]; empty: ReactNode; tools?: ReactNode; footer?: ReactNode; notice?: ReactNode;
  actions?: (r: Row) => ReactNode; onOpen?: (r: Row) => void; testId?: string; rowTestId?: string; head?: string;
}) {
  const prefs = useCheckTable(storageKey, columns);
  return (
    <section className="jbc" aria-label={title}>
      <style dangerouslySetInnerHTML={{ __html: CHECK_CSS + CHECK_PHONE_CSS }} />
      <div className="mb-1.5 flex flex-wrap items-center gap-2"><h3 className="flex-1">{title}{count === undefined ? null : <em>{count}</em>}</h3>{tools}<TableSettings prefs={prefs} title={title} /></div>
      {notice}
      <CheckTable prefs={prefs} head={head} rows={rows} empty={empty} actions={actions} onOpen={onOpen} testId={testId} rowTestId={rowTestId} />
      {footer ? <div className="mt-2">{footer}</div> : null}
    </section>
  );
}

const TOP = ["#2563eb", "#d97706", "#7c3aed", "#059669"];
export function SmallCard({ title, sub, right, color = TOP[0], children, testId }: { title: ReactNode; sub?: ReactNode; right?: ReactNode; color?: string; icon?: ReactNode; children?: ReactNode; testId?: string }) {
  return (
    <section data-testid={testId} style={{ borderTopColor: color }} className="min-w-0 rounded-lg border border-t-[3px] border-[#c3cedd] bg-white px-3 pb-2 pt-2 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
      <div className="flex flex-wrap items-baseline gap-x-2"><h3 className="m-0 text-[12.5px] font-bold text-slate-900 dark:text-white">{title}</h3>{sub ? <span className="text-slate-600 dark:text-slate-300">{sub}</span> : null}{right ? <span className="ms-auto">{right}</span> : null}</div>
      {children}
    </section>
  );
}
/** Same input as KpiCards3, drawn small: the figure beside the title, the other figures on one line. */
export function SmallCards({ cards, className }: { cards: Array<{ title: ReactNode; sub?: ReactNode; value?: ReactNode; rows?: Array<[ReactNode, ReactNode]> }>; className?: string }) {
  return (
    <div className={cn("grid grid-cols-[repeat(auto-fit,minmax(min(100%,250px),1fr))] gap-2.5 print:hidden", className)} data-testid="small-cards">
      {cards.map((c, i) => (
        <SmallCard key={i} title={c.title} sub={c.sub} color={TOP[i % TOP.length]} right={c.value === undefined || c.value === null ? undefined : <strong className="text-[15px] font-bold leading-5 tabular-nums text-slate-900 dark:text-white">{c.value}</strong>}>
          {c.rows?.length ? <div className="flex flex-wrap gap-x-4">{c.rows.map(([k, v], j) => <span key={j} className="inline-flex min-h-6 items-center gap-1.5">{k} <b className="tabular-nums text-slate-900 dark:text-white">{v}</b></span>)}</div> : null}
        </SmallCard>
      ))}
    </div>
  );
}
