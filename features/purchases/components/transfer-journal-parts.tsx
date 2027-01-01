"use client";

/**
 * P/S General Transfer Journal — owner design 18/19-Dec-2026. Display only: nothing here writes, posts or moves stock.
 *  - A TX is one EXPENSE BILL added to a load (⋮ → Add Expense Bill): TX-1 · Truck, TX-2 · Customs … per load, numbered in
 *    the order they were saved. Each bill stands in Purchase Expenses (purchase bill) or Sales Expenses (sales bill);
 *    a Clearing Agent bill stands in the agent branch's Expenses.
 *  - TxCurtain: the "Expense Bills" curtain above the cards; clicking a TX shows the bill and where it stands.
 *  - JournalCards: summary · movement status · country-wise (branch-wise for a country viewer).
 *  - TxChip: the small TX button in the table; hover / click shows that bill.
 */

import React, { useMemo, useState } from "react";
import { BarChart3, ChevronDown, ChevronLeft, ExternalLink, Globe2, Receipt, Truck, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- lane rows are the API's loose JSON, same as the journal view
type Row = Record<string, any>;
export type Tf = (key: string, fallback: string) => string;

export type LaneExpenseBill = { id: string; serialNo: string; kind: string | null; billDate: string | null; createdAt: string | null; posted: boolean; total?: number; currency?: string; /** a type named in Settings */ label?: string; /** saved without an amount yet */ pending?: boolean };

export type TxEntry = {
  /** running number across the screen (curtain column) */
  no: number;
  /** TX number inside its load: TX-1, TX-2 … */
  rowNo: number;
  row: Row;
  bill: LaneExpenseBill;
  kind: string;
  dest: string;
  href: string;
  at: string | null;
};

const num = (v: unknown) => Number(v) || 0;
const fmt = (v: number, d = 0) => v.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
export const day = (v: unknown) => (v ? String(v).slice(0, 10) : "—");
export const isSalesLane = (r: Row) => r.source_type === "sales_booking" || r.source_type === "local_sales";

/** The expense bills saved on a load (read-only list from the server). */
export function laneBillsOf(r: Row): LaneExpenseBill[] {
  return Array.isArray(r.expense_bills) ? (r.expense_bills as LaneExpenseBill[]) : [];
}

/** Where a load went in Expenses, or null when nothing has gone yet (same rule as the row's Expense Status). */
export function expenseDestinationOf(r: Row): "bill_expenses" | "general_expenses" | null {
  if (r.expense_transfer_destination === "bill_expenses" || laneBillsOf(r).length > 0) return "bill_expenses";
  if (r.expense_transfer_destination === "general_expenses" || ["general_purchase_expenses", "general_sales_expenses"].includes(r.transfer_destination)) return "general_expenses";
  return null;
}

/** A purchase bill that is not fully paid: expense bills open only after full payment (server rule, kept). */
export function laneUnpaid(r: Row): { total: number; paid: number; unpaid: number; currency: string } | null {
  if (isSalesLane(r) || r.payment_details_visible === false || r.pay_total == null) return null;
  const unpaid = num(r.pay_outstanding);
  return unpaid > 0.005 ? { total: num(r.pay_total), paid: num(r.pay_paid), unpaid, currency: String(r.pay_currency ?? "") } : null;
}

/** Every expense bill of every load, as TX entries (per load: TX-1, TX-2 … in save order). */
export function buildTxEntries(rows: Row[], labels: { kind: (k: string) => string; purchase: string; sales: string }): TxEntry[] {
  const out: TxEntry[] = [];
  for (const row of rows) {
    const sales = isSalesLane(row);
    laneBillsOf(row).forEach((bill, i) => {
      out.push({
        no: 0, rowNo: i + 1, row, bill,
        kind: bill.label || labels.kind(bill.kind || "other"),
        dest: sales ? labels.sales : labels.purchase,
        href: `/dashboard/expenses/${sales ? "sales" : "purchase"}?open=${encodeURIComponent(String(row.expense_bill_id ?? ""))}`,
        at: bill.createdAt ?? bill.billDate ?? null,
      });
    });
  }
  out.sort((a, b) => String(a.at ?? "").localeCompare(String(b.at ?? "")));
  out.forEach((e, i) => { e.no = i + 1; });
  return out;
}

const money = (b: LaneExpenseBill) => (b.total != null ? `${b.currency ?? ""} ${fmt(num(b.total), 2)}`.trim() : "—");

/* ---------------------------------------------------------------- curtain */

export function TxCurtain({ T, entries, notYet, open, onOpen, pick, onPick }: {
  T: Tf; entries: TxEntry[]; notYet: Row[]; open: boolean; onOpen: (v: boolean) => void; pick: number | null; onPick: (n: number | null) => void;
}) {
  const picked = entries.find((e) => e.no === pick) ?? null;
  return (
    <section data-testid="tx-curtain" className="overflow-hidden rounded-xl border border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-900">
      <button
        type="button"
        data-testid="tx-curtain-toggle"
        aria-expanded={open}
        onClick={() => onOpen(!open)}
        className="flex w-full flex-wrap items-center gap-3 px-4 py-1.5 text-start text-slate-800 dark:text-slate-100"
      >
        <Receipt className="h-4 w-4" aria-hidden="true" />
        <span className="text-[13px] font-bold">{T("tx_title2", "Expense Bills")}</span>
        <span className="text-xs font-semibold" data-testid="tx-count">
          {T("tx_bills_n", "{n} bills").replace("{n}", String(entries.length))}
        </span>
        {notYet.length > 0 && (
          <span className="text-xs font-semibold text-rose-700 dark:text-rose-300">
            {T("tx_no_bill_yet", "No expense bill yet")}: {notYet.length}
          </span>
        )}
        <span className="ms-auto hidden text-xs text-slate-600 dark:text-slate-300 lg:inline">{T("tx_hint2", "Each bill added from ⋮ → Add Expense Bill is one TX. Click a TX to see the bill.")}</span>
        <span className="inline-flex items-center gap-1 min-h-8 rounded-lg border border-slate-400 bg-white px-3 py-1 text-xs font-semibold text-slate-900">
          {open ? T("tx_hide", "Hide") : T("tx_view", "View")}
          <ChevronDown className={cn("h-3.5 w-3.5 transition", open && "rotate-180")} aria-hidden="true" />
        </span>
      </button>

      {open && (
        <div className="p-3" data-testid="tx-curtain-body">
          {entries.length === 0 && notYet.length === 0 ? (
            <p className="py-4 text-center text-xs text-slate-500">{T("tx_empty2", "No expense bill has been added yet.")}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full border-collapse text-xs">
                <thead>
                  <tr>
                    <th className="w-32 bg-violet-50 px-2 py-2" />
                    {entries.map((e) => (
                      <th key={e.no} scope="col" className={cn("min-w-[170px] border-s border-violet-100 px-2 py-2 text-center", pick === e.no ? "bg-violet-700 text-white" : "bg-violet-50 text-violet-900")}>
                        <button type="button" data-testid={`tx-col-${e.no}`} onClick={() => onPick(pick === e.no ? null : e.no)} className="w-full font-extrabold">
                          TX-{e.rowNo} · <bdi>{e.kind}</bdi>
                        </button>
                      </th>
                    ))}
                    {notYet.length > 0 && <th scope="col" className="min-w-[170px] border-s border-violet-100 bg-rose-50 px-2 py-2 text-center font-extrabold text-rose-700">{T("tx_no_bill_yet", "No expense bill yet")}</th>}
                  </tr>
                </thead>
                <tbody>
                  {([
                    ["tx_form", "Expenses form", (e: TxEntry) => <b><bdi>{e.dest}</bdi></b>],
                    ["tx_serial", "Bill serial", (e: TxEntry) => <bdi className="font-mono font-bold text-violet-700">{e.bill.serialNo || "—"}</bdi>],
                    ["tx_bill", "Bill", (e: TxEntry) => (
                      <button type="button" onClick={() => onPick(e.no)} className={cn("rounded-lg border px-2 py-1 font-bold", pick === e.no ? "border-violet-700 bg-violet-700 text-white" : "border-violet-200 bg-violet-50 text-violet-700")}>
                        <bdi>{e.row.purchase_ref_no || "—"}</bdi>
                      </button>
                    )],
                    ["tx_date", "Date", (e: TxEntry) => <bdi dir="ltr">{day(e.bill.billDate ?? e.at)}</bdi>],
                  ] as const).map(([key, fb, cell], ri) => (
                    <tr key={key} className="border-t border-slate-100">
                      <th scope="row" className="px-2 py-1.5 text-start text-[10.5px] font-extrabold uppercase text-slate-500">{T(key, fb)}</th>
                      {entries.map((e) => <td key={e.no} className={cn("border-s border-slate-100 px-2 py-1.5 text-center", pick === e.no && "bg-violet-50")}>{cell(e)}</td>)}
                      {notYet.length > 0 && ri === 0 && (
                        <td rowSpan={4} className="border-s border-slate-100 px-2 py-1.5 text-center align-middle">
                          {notYet.slice(0, 6).map((r) => (
                            <span key={r.id} className="mb-1 block rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 font-bold text-rose-700">
                              <bdi>{r.purchase_ref_no || "—"}</bdi> · <bdi>{r.goods_name || "—"}</bdi>
                            </span>
                          ))}
                          {notYet.length > 6 && <span className="text-[11px] text-slate-500">+{notYet.length - 6}</span>}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {picked && <TxDetail T={T} e={picked} />}
        </div>
      )}
    </section>
  );
}

function TxDetail({ T, e }: { T: Tf; e: TxEntry }) {
  const r = e.row;
  const sales = isSalesLane(r);
  return (
    <div data-testid="tx-detail" className="mt-3 rounded-xl border-2 border-violet-600 p-3">
      <p className="text-sm font-bold">TX-{e.rowNo} · <bdi>{e.kind}</bdi> → <bdi>{e.dest}</bdi> · <bdi>{r.purchase_ref_no || "—"}</bdi></p>
      <div className="mt-2 overflow-x-auto">
        <table className="min-w-full text-xs">
          <thead className="bg-slate-50 text-[10.5px] uppercase text-slate-600">
            <tr>
              <th className="px-2 py-1.5 text-start">TX</th>
              <th className="px-2 py-1.5 text-start">{T("tx_serial", "Bill serial")}</th>
              <th className="px-2 py-1.5 text-start">{T("tx_date", "Date")}</th>
              <th className="px-2 py-1.5 text-start">{T("col_loading_sno", "Loading S.No.")}</th>
              <th className="px-2 py-1.5 text-start">{sales ? T("col_cr", "Sales Account") : T("col_dr", "Purchase Account")}</th>
              <th className="px-2 py-1.5 text-start">{T("col_goods2", "Goods Name")}</th>
              <th className="px-2 py-1.5 text-end">{T("tx_amount", "Amount")}</th>
              <th className="px-2 py-1.5 text-start">{T("tx_state", "State")}</th>
              <th className="px-2 py-1.5" />
            </tr>
          </thead>
          <tbody>
            <tr className="border-t border-slate-100">
              <td className="px-2 py-1.5 font-bold">TX-{e.rowNo}</td>
              <td className="px-2 py-1.5 font-mono"><bdi>{e.bill.serialNo || "—"}</bdi></td>
              <td className="px-2 py-1.5" dir="ltr">{day(e.bill.billDate ?? e.at)}</td>
              <td className="px-2 py-1.5 font-mono"><bdi>{r.loading_record_no || r.container_number || "—"}</bdi></td>
              <td className="px-2 py-1.5"><bdi>{(sales ? r.cr_name : r.dr_name) || "—"}</bdi></td>
              <td className="px-2 py-1.5"><bdi>{r.goods_name || "—"}</bdi></td>
              <td className="px-2 py-1.5 text-end tabular-nums" dir="ltr">{money(e.bill)}</td>
              <td className="px-2 py-1.5">{e.bill.posted ? T("tx_posted", "Posted to Roznamcha") : T("tx_saved", "Saved")}</td>
              <td className="px-2 py-1.5">
                <a href={e.href} className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2 py-1 font-bold text-slate-700 hover:bg-slate-50">
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />{T("tx_open_bill", "Open bill")}
                </a>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- TX chip in the table */

export function TxChip({ T, e, onOpen }: { T: Tf; e: TxEntry; onOpen: (n: number) => void }) {
  const [show, setShow] = useState(false);
  return (
    <span className="relative inline-block" onMouseEnter={() => setShow(true)} onMouseLeave={() => setShow(false)}>
      <button
        type="button"
        data-testid={`tx-chip-${e.no}`}
        onClick={() => onOpen(e.no)}
        onFocus={() => setShow(true)}
        onBlur={() => setShow(false)}
        className="whitespace-nowrap rounded-md border border-violet-600 bg-violet-600 px-2 py-0.5 text-[11px] font-extrabold text-white"
      >
        TX-{e.rowNo} · <bdi>{e.kind}</bdi>
      </button>
      {show && (
        <span role="tooltip" data-testid="tx-tip" className="absolute end-0 top-full z-40 mt-1.5 block w-72 rounded-xl border border-violet-200 bg-white p-3 text-start text-xs shadow-xl dark:bg-slate-900">
          <b className="block">TX-{e.rowNo} · <bdi>{e.kind}</bdi> → <bdi>{e.dest}</bdi></b>
          <span className="mt-1.5 grid grid-cols-[42%_1fr] gap-y-1">
            <span className="text-slate-500">{T("tx_serial", "Bill serial")}</span><b className="font-mono"><bdi>{e.bill.serialNo || "—"}</bdi></b>
            <span className="text-slate-500">{T("tx_bill", "Bill")}</span><b><bdi>{e.row.purchase_ref_no || "—"}</bdi></b>
            <span className="text-slate-500">{T("tx_date", "Date")}</span><b dir="ltr">{day(e.bill.billDate ?? e.at)}</b>
            <span className="text-slate-500">{T("tx_amount", "Amount")}</span><b dir="ltr">{money(e.bill)}</b>
          </span>
          <span className="mt-1.5 block font-bold text-violet-700">{T("tx_click_hint2", "Click to see it in Expense Bills")}</span>
        </span>
      )}
    </span>
  );
}

/* ---------------------------------------------------------------- 3 cards */

const cardCls = "flex min-w-0 flex-col overflow-hidden rounded-2xl border border-slate-300 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-900";
const TONE = {
  blue: ["bg-blue-100 text-blue-900 dark:bg-blue-950 dark:text-blue-100", "bg-blue-700"],
  teal: ["bg-cyan-100 text-cyan-950 dark:bg-cyan-950 dark:text-cyan-100", "bg-cyan-700"],
  violet: ["bg-violet-100 text-violet-950 dark:bg-violet-950 dark:text-violet-100", "bg-violet-700"],
} as const;
/** Heading of a card, coloured like the report headings of the bills (owner, 1 Jan 2027). */
function Head({ tone, icon: Icon, children, right }: { tone: keyof typeof TONE; icon: LucideIcon; children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <header className={cn("flex min-h-[44px] flex-wrap items-center gap-2.5 px-3.5 py-2", TONE[tone][0])}>
      <span className={cn("grid h-7 w-7 flex-none place-items-center rounded-lg text-white", TONE[tone][1])}><Icon className="h-4 w-4" aria-hidden="true" /></span>
      <h3 className="min-w-0 flex-1 text-[14px] font-bold leading-5">{children}</h3>
      {right}
    </header>
  );
}

export function JournalCards({ T, rows, allRows, byBranch, pick, onPick, onBack, backLabel, statusLabel, placeName }: {
  /** a country in the viewer's language */ placeName?: (x: string) => string;
  T: Tf; rows: Row[]; allRows: Row[]; byBranch: boolean; pick: string; onPick: (key: string) => void; onBack: (() => void) | null; backLabel: string;
  statusLabel: (st: string) => string;
}) {
  const sum = useMemo(() => {
    const sent = rows.filter((r) => expenseDestinationOf(r) !== null);
    const notYet = rows.filter((r) => expenseDestinationOf(r) === null);
    const tot = (list: Row[], k: string) => list.reduce((a, r) => a + num(r[k]), 0);
    return {
      total: rows.length, qty: tot(rows, "loaded_quantity"), gross: tot(rows, "gross_weight"), net: tot(rows, "net_weight"),
      sent: sent.length, sentNet: tot(sent, "net_weight"), notYet: notYet.length, notYetNet: tot(notYet, "net_weight"),
    };
  }, [rows]);
  const pct = sum.total ? Math.round((sum.sent / sum.total) * 100) : 0;
  const statuses = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of rows) m.set(r.lane_status, (m.get(r.lane_status) ?? 0) + 1);
    const order = ["loaded", "in_transit", "arrived", "customs_pending", "under_clearance", "customs_cleared", "completed"];
    return order.filter((k) => k === "loaded" || k === "in_transit" || k === "arrived" || (m.get(k) ?? 0) > 0).map((k) => [k, m.get(k) ?? 0] as const);
  }, [rows]);
  const groups = useMemo(() => {
    const m = new Map<string, { key: string; loads: number; qty: number; net: number; sent: number }>();
    for (const r of allRows) {
      const key = String((byBranch ? r.branch_name || r.owner_country_branch_name : r.country_name) || "—");
      const g = m.get(key) ?? { key, loads: 0, qty: 0, net: 0, sent: 0 };
      g.loads++; g.qty += num(r.loaded_quantity); g.net += num(r.net_weight); if (expenseDestinationOf(r)) g.sent++;
      m.set(key, g);
    }
    return [...m.values()].sort((a, b) => b.loads - a.loads || a.key.localeCompare(b.key));
  }, [allRows, byBranch]);
  const ICON: Record<string, string> = { loaded: "🚚", in_transit: "🛣️", arrived: "📍", customs_pending: "🛃", under_clearance: "🛃", customs_cleared: "✅", completed: "🏁" };

  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3" data-testid="lane-cards-summary">
      <section className={cardCls} data-testid="lane-card-total">
        <Head tone="blue" icon={BarChart3}>{T("sum_title", "Transfer Journal Summary")}</Head>
        <div className="grid grid-cols-3 divide-x divide-slate-200 py-3 text-center rtl:divide-x-reverse dark:divide-slate-700">
          <div className="px-2">
            <b className="block text-2xl tabular-nums" dir="ltr">{sum.total}</b>
            <span className="block text-[12px] font-semibold text-slate-700 dark:text-slate-200">{T("sum_total", "Total Loads")}</span>
          </div>
          <div className="px-2" data-testid="lane-card-onward">
            <b className="block text-2xl tabular-nums text-emerald-700" dir="ltr">{sum.sent}</b>
            <span className="block text-[12px] font-semibold text-slate-700 dark:text-slate-200">{T("sum_transferred", "Transferred to Expenses")}</span>
            <small className="block text-[11.5px] text-slate-600 dark:text-slate-300">{T("net", "Net")} <bdi dir="ltr">{fmt(sum.sentNet)} kg</bdi></small>
          </div>
          <div className="px-2" data-testid="lane-card-awaiting">
            <b className="block text-2xl tabular-nums text-orange-700" dir="ltr">{sum.notYet}</b>
            <span className="block text-[12px] font-semibold text-slate-700 dark:text-slate-200">{T("tx_not_yet", "Not transferred yet")}</span>
            <small className="block text-[11.5px] text-slate-600 dark:text-slate-300">{T("net", "Net")} <bdi dir="ltr">{fmt(sum.notYetNet)} kg</bdi></small>
          </div>
        </div>
        <div className="mt-auto px-4 pb-3.5">
          <div className="h-2 overflow-hidden rounded-full bg-orange-200"><div className="h-full bg-emerald-600" style={{ width: `${pct}%` }} /></div>
          <p className="mt-1.5 text-[12px] font-semibold text-slate-700 dark:text-slate-200">{T("sum_pct", "{pct}% of loads transferred").replace("{pct}", String(pct))}</p>
          <p className="text-[12px] text-slate-600 dark:text-slate-300" dir="auto">{T("qty", "Quantity")} {fmt(sum.qty)} · {T("gross", "Gross")} {fmt(sum.gross)} kg · {T("net", "Net")} {fmt(sum.net)} kg</p>
        </div>
      </section>

      <section className={cardCls} data-testid="lane-card-movement">
        <Head tone="teal" icon={Truck}>{T("mv_title", "Movement Status (Loads)")}</Head>
        <div className="flex flex-1 flex-col justify-around gap-2 px-4 py-3">
          {statuses.map(([k, n]) => (
            <div key={k}>
              <div className="flex items-baseline gap-2 text-[13px] text-slate-800 dark:text-slate-100">
                <span className="min-w-0 flex-1 font-semibold"><span aria-hidden="true">{ICON[k] ?? "•"}</span> {statusLabel(k)}</span>
                <b className="text-base tabular-nums" dir="ltr">{n}</b>
                <span className="w-10 text-end text-[12px] font-semibold text-slate-600 dark:text-slate-300" dir="ltr">{sum.total ? Math.round((n / sum.total) * 100) : 0}%</span>
              </div>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700"><div className="h-full bg-cyan-700" style={{ width: `${sum.total ? (n / sum.total) * 100 : 0}%` }} /></div>
            </div>
          ))}
        </div>
      </section>

      <section className={cardCls} data-testid="lane-card-groups">
        <Head tone="violet" icon={Globe2} right={onBack ? (
          <button type="button" onClick={onBack} data-testid="lane-groups-back" className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-white px-2.5 py-0.5 text-[11px] font-bold text-slate-700">
            <ChevronLeft className="h-3 w-3 rtl:rotate-180" aria-hidden="true" />{backLabel}
          </button>
        ) : null}>{byBranch ? T("bw_title", "Branch wise Transfer Journal") : T("cw_title", "Country wise Transfer Journal")}</Head>
        <div className="max-h-64 overflow-auto px-3 py-2">
          <table className="w-full text-[11.5px] sm:whitespace-nowrap sm:text-[12.5px]">
            <thead className="bg-slate-100 text-[11.5px] font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
              <tr>
                <th className="px-2 py-1.5 text-start">{byBranch ? T("col_branch", "Branch") : T("col_country", "Country")}</th>
                <th className="px-2 py-1.5 text-center">{T("loads", "Loads")}</th>
                <th className="px-2 py-1.5 text-end">{T("qty", "Quantity")}</th>
                <th className="px-2 py-1.5 text-end">{T("net", "Net")} (kg)</th>
                <th className="px-2 py-1.5 text-center">{T("transferred", "Transferred")}</th>
                <th className="px-2 py-1.5 text-center">{T("tx_not_yet_short", "Not yet")}</th>
              </tr>
            </thead>
            <tbody>
              {groups.map((g) => (
                <tr key={g.key} data-testid="lane-group-row" onClick={() => onPick(g.key)}
                  className={cn("cursor-pointer border-t border-slate-100 hover:bg-slate-50", pick === g.key && "bg-blue-50")}>
                  <td className="px-2 py-1.5">
                    <b><bdi>{!byBranch && placeName ? placeName(g.key) : g.key}</bdi></b>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-200"><div className="h-full bg-emerald-600" style={{ width: `${g.loads ? (g.sent / g.loads) * 100 : 0}%` }} /></div>
                  </td>
                  <td className="px-2 py-1.5 text-center tabular-nums">{g.loads}</td>
                  <td className="px-2 py-1.5 text-end tabular-nums" dir="ltr">{fmt(g.qty)}</td>
                  <td className="px-2 py-1.5 text-end tabular-nums" dir="ltr">{fmt(g.net)}</td>
                  <td className="px-2 py-1.5 text-center font-bold tabular-nums text-emerald-700">{g.sent}</td>
                  <td className="px-2 py-1.5 text-center font-bold tabular-nums text-orange-700">{g.loads - g.sent}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-1.5 text-[11px] font-semibold text-slate-500">{byBranch ? T("bw_hint", "Click a branch to open its journal") : T("cw_hint", "Click a country to open its journal")}</p>
        </div>
      </section>
    </div>
  );
}
