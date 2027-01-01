"use client";

/**
 * P/S General Transfer Journal — the "+" panel (every loading entry of a bill, one block each) and the
 * "where did it go" summary (destination + expenses total with Customs / Truck / Shipping Line … breakdown).
 * Read-only views over the lane rows; Purchase and Sales expenses are never mixed (each bill goes to its own module).
 */
import type { ReactNode } from "react";
import Link from "next/link";
import { expenseDestinationOf, isSalesLane, laneBillsOf, type Tf } from "./transfer-journal-parts";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- lane rows are the API's loose JSON, same as the journal view
type Row = Record<string, any>;

const num = (v: unknown) => Number(v) || 0;
const fmt = (v: number, d = 2) => v.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
const day = (v: unknown) => (v ? String(v).slice(0, 10) : "—");

export type KindLabel = (kind: string) => string;
export type ExpenseBreakdown = {
  count: number;
  /** per currency */
  totals: { currency: string; total: number }[];
  /** per kind and currency, e.g. Customs 1,200.00 USD */
  parts: { kind: string; label: string; currency: string; total: number }[];
};

/** Expenses saved on a set of loads, summed per currency and per kind (Customs, Truck, Shipping Line …). */
export function expenseBreakdown(rows: Row[], kindLabel: KindLabel): ExpenseBreakdown {
  const seen = new Set<string>();
  const tot = new Map<string, number>();
  const parts = new Map<string, { kind: string; label: string; currency: string; total: number }>();
  let count = 0;
  for (const r of rows) {
    for (const b of laneBillsOf(r)) {
      if (seen.has(b.id)) continue; // a bill shared by the containers of one entry counts once
      seen.add(b.id);
      count += 1;
      if (b.pending) continue; // its name is known, its amount is not
      const cur = String(b.currency ?? "");
      const amount = num(b.total);
      tot.set(cur, (tot.get(cur) ?? 0) + amount);
      const kind = b.kind || "other";
      const k = `${kind}|${cur}`;
      const p = parts.get(k) ?? { kind, label: kindLabel(kind), currency: cur, total: 0 };
      p.total += amount;
      parts.set(k, p);
    }
  }
  return { count, totals: [...tot].map(([currency, total]) => ({ currency, total })), parts: [...parts.values()] };
}

/** Group the lane rows of ONE bill into its loading entries (same B/L + loading date), oldest first. */
export function billEntryGroups(billRows: Row[], keyOf: (r: Row) => string): Row[][] {
  const m = new Map<string, Row[]>();
  for (const r of billRows) { const k = keyOf(r); m.set(k, [...(m.get(k) ?? []), r]); }
  return [...m.values()].sort((a, b) =>
    String(a[0].loading_date || a[0].created_at || "").localeCompare(String(b[0].loading_date || b[0].created_at || ""))
    || String(a[0].loading_record_no || "").localeCompare(String(b[0].loading_record_no || "")));
}

const chip = "inline-flex items-center rounded-md border px-1.5 py-px text-[10.5px] font-bold";

/** After a Transfer: where it went, and the expenses total with its breakdown. Shown in the table and on the mobile card. */
export function SentToSummary({ T, row, destLabel, kindLabel, breakdown }: {
  T: Tf; row: Row; destLabel?: string; kindLabel: KindLabel; breakdown?: ExpenseBreakdown;
}) {
  const sales = isSalesLane(row);
  const b = breakdown ?? expenseBreakdown([row], kindLabel);
  const expDest = expenseDestinationOf(row);
  const module = sales ? T("dest_sales_expenses", "Sales Expenses") : T("dest_purchase_expenses", "Purchase Expenses");
  const href = `/dashboard/expenses/${sales ? "sales" : "purchase"}`;
  if (!destLabel && !expDest && b.count === 0) {
    return <span className="text-[11px] text-slate-400" data-testid="sent-none">{T("sent_none", "Not transferred yet")}</span>;
  }
  return (
    <div className="space-y-1" data-testid="sent-to-summary">
      {destLabel && (
        <div className="flex flex-wrap items-center gap-1">
          <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">{T("sent_to", "Sent to")}</span>
          <span className={`${chip} border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200`} data-testid="sent-dest"><bdi>{destLabel}</bdi></span>
        </div>
      )}
      {(b.count > 0 || expDest) && (
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-1.5 dark:border-slate-700 dark:bg-slate-800/50" data-testid="sent-expenses">
          <div className="flex flex-wrap items-center justify-between gap-1">
            <Link href={href} className="text-[10.5px] font-bold text-blue-700 underline-offset-2 hover:underline dark:text-blue-300"><bdi>{module}</bdi></Link>
            {b.totals.length > 0 && (
              <b className="font-mono text-[11px] text-slate-900 dark:text-white" dir="ltr" data-testid="sent-total">
                {b.totals.map((x) => `${fmt(x.total)} ${x.currency}`.trim()).join(" + ")}
              </b>
            )}
          </div>
          {b.parts.length > 0 && (
            <ul className="mt-1 space-y-0.5 text-[10.5px] text-slate-600 dark:text-slate-300" data-testid="sent-breakdown">
              {b.parts.map((p) => (
                <li key={`${p.kind}|${p.currency}`} className="flex items-center justify-between gap-2">
                  <span><bdi>{p.label}</bdi></span>
                  <span className="font-mono" dir="ltr">{fmt(p.total)} {p.currency}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

function Field({ label, children, wide }: { label: string; children: ReactNode; wide?: boolean }) {
  return (
    <div className={wide ? "col-span-2 sm:col-span-3" : undefined}>
      <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">{label}</div>
      <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">{children}</div>
    </div>
  );
}

/** The "+" panel: EVERY loading entry of the bill, one separate block each (2 entries -> 2 blocks, 3 -> 3). */
export function BillEntryBlocks({ T, groups, statusLabel, destName, kindLabel, amountOf, currency }: {
  T: Tf; groups: Row[][]; statusLabel: (st: string) => string;
  destName: (r: Row) => string | undefined; kindLabel: KindLabel;
  /** loaded value of one container row when the payment calculation has it */
  amountOf: (r: Row) => number | undefined; currency: string;
}) {
  return (
    <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3" data-testid="lane-entry-blocks">
      {groups.map((list, i) => {
        const h = list[0];
        const qty = list.reduce((a, x) => a + num(x.loaded_quantity), 0);
        const gross = list.reduce((a, x) => a + num(x.gross_weight), 0);
        const net = list.reduce((a, x) => a + num(x.net_weight), 0);
        const amounts = list.map(amountOf).filter((v): v is number => v != null);
        const amount = amounts.length ? amounts.reduce((a, v) => a + v, 0) : undefined;
        const dest = destName(h);
        const b = expenseBreakdown(list, kindLabel);
        return (
          <section key={list.map((x) => x.id).join("|")} className="rounded-xl border border-blue-200 bg-white p-3 shadow-sm dark:border-slate-700 dark:bg-slate-900" data-testid="lane-entry-block">
            <header className="mb-2 flex flex-wrap items-center justify-between gap-1 border-b border-slate-100 pb-1.5 dark:border-slate-800">
              <span className="rounded bg-blue-600 px-2 py-0.5 text-[11px] font-black text-white">
                {T("entry_block", "Loading entry {n} of {total}").replace("{n}", String(i + 1)).replace("{total}", String(groups.length))}
              </span>
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-black uppercase text-slate-700 dark:bg-slate-800 dark:text-slate-200">{statusLabel(h.lane_status)}</span>
            </header>
            <div className="grid grid-cols-2 gap-x-3 gap-y-2 sm:grid-cols-3">
              <Field label={T("col_loading_date", "Loading Date")}><span dir="ltr" className="font-mono">{day(h.loading_date || h.created_at)}</span></Field>
              <Field label={T("lbl_bl", "B/L No.")}><bdi dir="ltr" className="font-mono">{h.bl_number || "—"}</bdi></Field>
              <Field label={T("col_qty", "Loaded Qty")}><span dir="ltr" className="font-mono">{fmt(qty, 0)} <bdi className="font-normal text-slate-500">{h.unit || ""}</bdi></span></Field>
              <Field label={T("col_weights", "Gross / Net (KG)")}><span dir="ltr" className="font-mono">{fmt(gross)} / {fmt(net)}</span></Field>
              <Field label={T("lbl_amount", "Amount")}><span dir="ltr" className="font-mono">{amount != null ? `${fmt(amount)} ${currency}`.trim() : "—"}</span></Field>
              <Field label={T("col_route", "Route")}><bdi>{h.origin_text || "—"} → {h.destination_text || "—"}</bdi></Field>
              <Field wide label={`${T("lbl_container", "Container")} / ${T("col_truck_no", "Truck No.")} (${list.length})`}>
                <ul className="space-y-0.5">
                  {list.map((x) => (
                    <li key={x.id} className="flex flex-wrap items-center justify-between gap-2">
                      <span><span aria-hidden="true">🚛 </span><bdi dir="ltr" className="font-mono">{[x.container_number, x.truck_number || x.vehicle_no].filter(Boolean).join(" · ") || "—"}</bdi>
                        {x.driver_name ? <> · <bdi>{x.driver_name}</bdi></> : null}</span>
                      <span className="font-mono text-slate-600 dark:text-slate-300" dir="ltr">{fmt(num(x.loaded_quantity), 0)} {x.unit || ""}</span>
                    </li>
                  ))}
                </ul>
              </Field>
            </div>
            {(dest || b.count > 0) && (
              <div className="mt-2 border-t border-slate-100 pt-2 dark:border-slate-800">
                <SentToSummary T={T} row={h} destLabel={dest} kindLabel={kindLabel} breakdown={b} />
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}
