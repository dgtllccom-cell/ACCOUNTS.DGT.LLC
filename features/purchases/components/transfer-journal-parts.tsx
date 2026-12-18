"use client";

/**
 * P/S General Transfer Journal — owner design 18-Dec-2026. Display only: nothing here writes, posts or moves stock.
 *  - TxCurtain: the "Transfer Expenses" curtain above the cards. Every load already sent to Expenses (⋮ → Transfer to …)
 *    gets the next TX number (TX-1, TX-2 … in transfer order); clicking a TX shows where it went.
 *  - JournalCards: summary · movement status · country-wise (branch-wise for a country viewer).
 *  - TxChip: the small TX button in the table; hover / click shows where that load went.
 */

import React, { useMemo, useState } from "react";
import { ChevronDown, ChevronLeft, ExternalLink, Receipt } from "lucide-react";
import { cn } from "@/lib/utils";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- lane rows are the API's loose JSON, same as the journal view
type Row = Record<string, any>;
export type Tf = (key: string, fallback: string) => string;

export type TxEntry = {
  no: number;
  row: Row;
  form: string;
  href: string | null;
  at: string | null;
  by: string | null;
};

const num = (v: unknown) => Number(v) || 0;
const fmt = (v: number, d = 0) => v.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
export const day = (v: unknown) => (v ? String(v).slice(0, 10) : "—");

/** Where a load went in Expenses, or null when it has not gone yet (same rule as the row's Expense Status). */
export function expenseDestinationOf(r: Row): "bill_expenses" | "general_expenses" | null {
  if (r.expense_transfer_destination === "bill_expenses") return "bill_expenses";
  if (r.expense_transfer_destination === "general_expenses" || ["general_purchase_expenses", "general_sales_expenses"].includes(r.transfer_destination)) return "general_expenses";
  return null;
}

/** TX-1, TX-2 … numbered by the time each load was sent to Expenses. */
export function buildTxEntries(rows: Row[], labels: { bill: string; general: string; generalHref: (r: Row) => string }): TxEntry[] {
  const sent = rows.filter((r) => expenseDestinationOf(r) !== null);
  sent.sort((a, b) => String(a.expense_routed_at ?? a.updated_at ?? "").localeCompare(String(b.expense_routed_at ?? b.updated_at ?? "")));
  return sent.map((row, i) => {
    const dest = expenseDestinationOf(row);
    const isSales = row.source_type === "sales_booking" || row.source_type === "local_sales";
    const href = dest === "bill_expenses"
      ? (row.expense_bill_id ? `/dashboard/expenses/${isSales ? "sales" : "purchase"}?open=${encodeURIComponent(row.expense_bill_id)}` : `/dashboard/expenses/${isSales ? "sales" : "purchase"}`)
      : labels.generalHref(row);
    return {
      no: i + 1,
      row,
      form: dest === "bill_expenses" ? labels.bill : labels.general,
      href,
      at: row.expense_routed_at ?? null,
      by: row.expense_routed_by ?? null,
    };
  });
}

/* ---------------------------------------------------------------- curtain */

export function TxCurtain({ T, entries, notYet, open, onOpen, pick, onPick }: {
  T: Tf; entries: TxEntry[]; notYet: Row[]; open: boolean; onOpen: (v: boolean) => void; pick: number | null; onPick: (n: number | null) => void;
}) {
  const picked = entries.find((e) => e.no === pick) ?? null;
  return (
    <section data-testid="tx-curtain" className="overflow-hidden rounded-2xl border border-violet-200 bg-white shadow-sm dark:border-violet-900 dark:bg-slate-900">
      <button
        type="button"
        data-testid="tx-curtain-toggle"
        aria-expanded={open}
        onClick={() => onOpen(!open)}
        className="flex w-full flex-wrap items-center gap-3 px-4 py-2.5 text-start text-white"
        style={{ backgroundImage: "linear-gradient(90deg,#4c1d95,#7c3aed)" }}
      >
        <Receipt className="h-4 w-4" aria-hidden="true" />
        <span className="text-sm font-extrabold uppercase tracking-wide">{T("tx_title", "Transfer Expenses")}</span>
        <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-extrabold text-violet-700" data-testid="tx-count">
          {entries.length ? `TX-1 … TX-${entries.length}` : "0"}
        </span>
        {notYet.length > 0 && (
          <span className="rounded-full bg-rose-500/90 px-2.5 py-0.5 text-[11px] font-extrabold">
            {T("tx_not_yet", "Not transferred yet")}: {notYet.length}
          </span>
        )}
        <span className="ms-auto hidden text-[11.5px] text-white/80 lg:inline">{T("tx_hint", "Every transfer from ⋮ adds the next TX here. Click a TX to see where it went.")}</span>
        <span className="inline-flex items-center gap-1 rounded-lg border border-white/35 bg-white/15 px-2.5 py-1 text-xs font-bold">
          {open ? T("tx_hide", "Hide") : T("tx_view", "View")}
          <ChevronDown className={cn("h-3.5 w-3.5 transition", open && "rotate-180")} aria-hidden="true" />
        </span>
      </button>

      {open && (
        <div className="p-3" data-testid="tx-curtain-body">
          {entries.length === 0 && notYet.length === 0 ? (
            <p className="py-4 text-center text-xs text-slate-500">{T("tx_empty", "No load has been transferred to Expenses yet.")}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full border-collapse text-xs">
                <thead>
                  <tr>
                    <th className="w-32 bg-violet-50 px-2 py-2" />
                    {entries.map((e) => (
                      <th key={e.no} scope="col" className={cn("min-w-[170px] border-s border-violet-100 px-2 py-2 text-center", pick === e.no ? "bg-violet-700 text-white" : "bg-violet-50 text-violet-900")}>
                        <button type="button" data-testid={`tx-col-${e.no}`} onClick={() => onPick(pick === e.no ? null : e.no)} className="w-full font-extrabold">
                          TX-{e.no}
                        </button>
                      </th>
                    ))}
                    {notYet.length > 0 && <th scope="col" className="min-w-[170px] border-s border-violet-100 bg-rose-50 px-2 py-2 text-center font-extrabold text-rose-700">{T("tx_not_yet", "Not transferred yet")}</th>}
                  </tr>
                </thead>
                <tbody>
                  {([
                    ["tx_form", "Expenses form", (e: TxEntry) => <b>{e.form}</b>],
                    ["tx_bill", "Bill", (e: TxEntry) => (
                      <button type="button" onClick={() => onPick(e.no)} className={cn("rounded-lg border px-2 py-1 font-bold", pick === e.no ? "border-violet-700 bg-violet-700 text-white" : "border-violet-200 bg-violet-50 text-violet-700")}>
                        <bdi>{e.row.purchase_ref_no || "—"}</bdi>{e.row.cr_name || e.row.supplier_name ? <> · <bdi>{e.row.cr_name || e.row.supplier_name}</bdi></> : null}
                      </button>
                    )],
                    ["tx_loading", "Loading S.No.", (e: TxEntry) => <bdi className="font-mono">{e.row.loading_record_no || e.row.container_number || "—"}</bdi>],
                    ["tx_date", "Date", (e: TxEntry) => <bdi dir="ltr">{day(e.at ?? e.row.updated_at)}</bdi>],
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
  return (
    <div data-testid="tx-detail" className="mt-3 rounded-xl border-2 border-violet-600 p-3">
      <p className="text-sm font-bold">TX-{e.no} · {e.form} · <bdi>{r.purchase_ref_no || "—"}</bdi></p>
      <div className="mt-2 overflow-x-auto">
        <table className="min-w-full text-xs">
          <thead className="bg-slate-50 text-[10.5px] uppercase text-slate-600">
            <tr>
              <th className="px-2 py-1.5 text-start">TX</th>
              <th className="px-2 py-1.5 text-start">{T("tx_date", "Date")}</th>
              <th className="px-2 py-1.5 text-start">{T("col_loading_sno", "Loading S.No.")}</th>
              <th className="px-2 py-1.5 text-start">{T("col_dr", "Purchase Account")}</th>
              <th className="px-2 py-1.5 text-start">{T("col_cr", "Sales Account")}</th>
              <th className="px-2 py-1.5 text-start">{T("col_goods2", "Goods Name")}</th>
              <th className="px-2 py-1.5 text-end">{T("col_qty2", "Qty")}</th>
              <th className="px-2 py-1.5 text-end">{T("col_weight2", "Gross Wt")}<span className="block font-normal normal-case">{T("col_weight_sub", "Net Wt (kg)")}</span></th>
              <th className="px-2 py-1.5 text-start">{T("tx_by", "By")}</th>
              <th className="px-2 py-1.5" />
            </tr>
          </thead>
          <tbody>
            <tr className="border-t border-slate-100">
              <td className="px-2 py-1.5 font-bold">TX-{e.no}</td>
              <td className="px-2 py-1.5" dir="ltr">{day(e.at ?? r.updated_at)}</td>
              <td className="px-2 py-1.5 font-mono"><bdi>{r.loading_record_no || r.container_number || "—"}</bdi></td>
              <td className="px-2 py-1.5"><bdi>{r.dr_name || "—"}</bdi></td>
              <td className="px-2 py-1.5"><bdi>{r.cr_name || r.supplier_name || "—"}</bdi></td>
              <td className="px-2 py-1.5"><bdi>{r.goods_name || "—"}</bdi></td>
              <td className="px-2 py-1.5 text-end tabular-nums" dir="ltr">{fmt(num(r.loaded_quantity))} {r.unit || ""}</td>
              <td className="px-2 py-1.5 text-end tabular-nums" dir="ltr">{fmt(num(r.gross_weight), 2)}<span className="block text-slate-500">{fmt(num(r.net_weight), 2)}</span></td>
              <td className="px-2 py-1.5"><bdi>{e.by || "—"}</bdi></td>
              <td className="px-2 py-1.5">
                {e.href && (
                  <a href={e.href} className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2 py-1 font-bold text-slate-700 hover:bg-slate-50">
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />{T("tx_open_bill", "Open bill")}
                  </a>
                )}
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
  const r = e.row;
  return (
    <span className="relative inline-block" onMouseEnter={() => setShow(true)} onMouseLeave={() => setShow(false)}>
      <button
        type="button"
        data-testid={`tx-chip-${e.no}`}
        onClick={() => onOpen(e.no)}
        onFocus={() => setShow(true)}
        onBlur={() => setShow(false)}
        className="rounded-md border border-violet-600 bg-violet-600 px-2 py-0.5 text-[11px] font-extrabold text-white"
      >
        TX-{e.no}
      </button>
      {show && (
        <span role="tooltip" data-testid="tx-tip" className="absolute end-0 top-full z-40 mt-1.5 block w-72 rounded-xl border border-violet-200 bg-white p-3 text-start text-xs shadow-xl dark:bg-slate-900">
          <b className="block">TX-{e.no} → {e.form}</b>
          <span className="mt-1.5 grid grid-cols-[42%_1fr] gap-y-1">
            <span className="text-slate-500">{T("tx_bill", "Bill")}</span><b><bdi>{r.purchase_ref_no || "—"}</bdi></b>
            <span className="text-slate-500">{T("col_cr", "Sales Account")}</span><b><bdi>{r.cr_name || r.supplier_name || "—"}</bdi></b>
            <span className="text-slate-500">{T("tx_date", "Date")}</span><b dir="ltr">{day(e.at ?? r.updated_at)}</b>
            <span className="text-slate-500">{T("tx_by", "By")}</span><b><bdi>{e.by || "—"}</bdi></b>
            <span className="text-slate-500">{T("col_qty2", "Qty")}</span><b dir="ltr">{fmt(num(r.loaded_quantity))} {r.unit || ""} · {fmt(num(r.net_weight), 2)} kg</b>
          </span>
          <span className="mt-1.5 block font-bold text-violet-700">{T("tx_click_hint", "Click to see it in Transfer Expenses")}</span>
        </span>
      )}
    </span>
  );
}

/* ---------------------------------------------------------------- 3 cards */

const cardCls = "min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900";
function Head({ children, right }: { children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <header className="flex items-center gap-2 border-b border-slate-100 bg-blue-50/70 px-4 py-2.5 dark:border-slate-800 dark:bg-slate-800/50">
      <span className="h-2 w-2 rounded-full bg-blue-700" />
      <h3 className="min-w-0 flex-1 truncate text-xs font-extrabold uppercase tracking-wide text-slate-800 dark:text-slate-100">{children}</h3>
      {right}
    </header>
  );
}

export function JournalCards({ T, rows, allRows, byBranch, pick, onPick, onBack, backLabel, statusLabel }: {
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
    <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-[1fr_1fr_1.5fr]" data-testid="lane-cards-summary">
      <section className={cardCls} data-testid="lane-card-total">
        <Head>{T("sum_title", "Transfer Journal Summary")}</Head>
        <div className="space-y-2 px-4 py-3">
          <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
            <small className="block text-[10.5px] font-bold uppercase text-slate-500">{T("sum_total", "Total Loads")}</small>
            <b className="text-xl tabular-nums" dir="ltr">{sum.total}</b>
            <small className="block text-[11.5px] text-slate-500" dir="auto">{T("qty", "Quantity")} {fmt(sum.qty)} · {T("gross", "Gross")} {fmt(sum.gross)} kg · {T("net", "Net")} {fmt(sum.net)} kg</small>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2" data-testid="lane-card-onward">
              <small className="block text-[10.5px] font-bold uppercase text-slate-500">{T("sum_transferred", "Transferred to Expenses")}</small>
              <b className="text-lg tabular-nums text-emerald-700" dir="ltr">{sum.sent}</b>
              <small className="block text-[11px] text-slate-500" dir="ltr">{T("net", "Net")} {fmt(sum.sentNet)} kg</small>
            </div>
            <div className="rounded-xl border border-orange-200 bg-orange-50 px-3 py-2" data-testid="lane-card-awaiting">
              <small className="block text-[10.5px] font-bold uppercase text-slate-500">{T("tx_not_yet", "Not transferred yet")}</small>
              <b className="text-lg tabular-nums text-orange-700" dir="ltr">{sum.notYet}</b>
              <small className="block text-[11px] text-slate-500" dir="ltr">{T("net", "Net")} {fmt(sum.notYetNet)} kg</small>
            </div>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-slate-200"><div className="h-full bg-emerald-600" style={{ width: `${pct}%` }} /></div>
          <p className="text-[11.5px] font-semibold text-slate-500">{T("sum_pct", "{pct}% of loads transferred").replace("{pct}", String(pct))}</p>
        </div>
      </section>

      <section className={cardCls} data-testid="lane-card-movement">
        <Head>{T("mv_title", "Movement Status (Loads)")}</Head>
        <div className="px-4 py-1.5">
          {statuses.map(([k, n]) => (
            <div key={k} className="grid grid-cols-[34px_1fr_auto_44px] items-center gap-3 border-b border-dashed border-slate-200 py-2 last:border-0">
              <span className="grid h-8 w-8 place-items-center rounded-lg bg-slate-50" aria-hidden="true">{ICON[k] ?? "•"}</span>
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">{statusLabel(k)}</span>
              <b className="text-lg tabular-nums" dir="ltr">{n}</b>
              <span className="text-end text-xs font-bold text-slate-500" dir="ltr">{sum.total ? Math.round((n / sum.total) * 100) : 0}%</span>
            </div>
          ))}
        </div>
      </section>

      <section className={cardCls} data-testid="lane-card-groups">
        <Head right={onBack ? (
          <button type="button" onClick={onBack} data-testid="lane-groups-back" className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-white px-2.5 py-0.5 text-[11px] font-bold text-slate-700">
            <ChevronLeft className="h-3 w-3 rtl:rotate-180" aria-hidden="true" />{backLabel}
          </button>
        ) : null}>{byBranch ? T("bw_title", "Branch wise Transfer Journal") : T("cw_title", "Country wise Transfer Journal")}</Head>
        <div className="max-h-64 overflow-auto px-3 py-2">
          <table className="w-full whitespace-nowrap text-xs">
            <thead className="bg-slate-50 text-[10px] font-extrabold uppercase text-slate-500">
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
                    <b><bdi>{g.key}</bdi></b>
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
