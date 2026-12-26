"use client";
/* eslint-disable @typescript-eslint/no-explicit-any -- loading records come from a loose JSON API */

/**
 * Bill Cost, Expenses & Profit — owner demo 26-Dec-2026.
 * One line per bill (date · type · bill no. · loading entries · supplier · goods · total goods · total purchase / final ·
 * total expenses · total cost). "+" opens, inside the table, every loading entry of the bill (B/L and each container in its
 * own box, quantity, this loading's purchase) and every expense bill of the bill step by step, then the totals.
 * Display only: it reads the bill register row and the existing loading-records API; nothing is posted or changed.
 */

import { Fragment, useState } from "react";
import { Minus, Plus } from "lucide-react";
import { groupLoadingEntries } from "@/lib/purchases/loading-bill-detail";
import type { useErpScreen } from "@/lib/i18n/use-erp-screen";

type Screen = ReturnType<typeof useErpScreen>;

export type CostRow = {
  id: string;
  sourceModule: string;
  sourceId?: string;
  billNo: string | null;
  manualBillNo: string | null;
  transactionDate: string | null;
  partyName: string | null;
  partyAccountNo: string | null;
  currency: string | null;
  functionalCurrency: string;
  originalCurrencyTotal: number;
  billTotal: number | null;
  finalTotal: number | null;
  expenseTotal: number;
  loadingCount?: number;
  goodsName?: string | null;
  goodsQty?: number | null;
  goodsUnit?: string | null;
  linkedBills?: { id: string; kind: string | null; serialNo: string | null; total: number | null; posted: boolean }[];
};

const money = (n: number | null | undefined) => Number(n || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const qty = (n: number | null | undefined) => Number(n || 0).toLocaleString("en-US", { maximumFractionDigits: 3 });
const TH = "border border-slate-300 bg-slate-50 px-2.5 py-2 text-start text-[11.5px] font-bold text-slate-600 dark:border-slate-700 dark:bg-slate-900";
const TD = "border border-slate-200 px-2.5 py-2 align-top dark:border-slate-700";

type Loading = { key: string; no: string; date: string; bl: string; vessel: string; containers: string[]; qty: number; amount: number; currency: string };

function readLoadings(records: any[]): Loading[] {
  return groupLoadingEntries(records).map((g) => {
    const first: any = g.rows[0] || {};
    const p: any = first.report_payload || {};
    return {
      key: g.key,
      no: String(p.loadingNo || first.loading_record_no || "—"),
      date: String(p.loadingDate || first.loaded_at || "").slice(0, 10),
      bl: String(first.bl_number || p.blNumber || ""),
      vessel: String(first.vessel_name || p.vesselName || ""),
      containers: g.rows.map((r: any) => String(r.container_number || r.report_payload?.containerNumber || "")).filter(Boolean),
      qty: g.rows.reduce((s: number, r: any) => s + Number(r.loaded_quantity || 0), 0),
      amount: g.rows.reduce((s: number, r: any) => s + Number(r.loaded_purchase_amount || 0), 0),
      currency: String(first.purchase_currency || ""),
    };
  });
}

export function BillCostTable({ rows, s, moduleLabel, loading, emptyText, onOpenBill, menu }: {
  rows: CostRow[];
  s: Screen;
  moduleLabel: (m: any) => string;
  loading: boolean;
  emptyText: string;
  onOpenBill: (r: CostRow) => void;
  menu: (r: CostRow) => React.ReactNode;
}) {
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [loads, setLoads] = useState<Record<string, Loading[] | "loading" | "error">>({});

  const toggle = (r: CostRow) => {
    const next = !open[r.id];
    setOpen((o) => ({ ...o, [r.id]: next }));
    if (next && r.sourceModule === "purchase_booking" && r.sourceId && !loads[r.id]) {
      setLoads((l) => ({ ...l, [r.id]: "loading" }));
      fetch(`/api/erp/purchases/loading-records?purchaseOrderId=${encodeURIComponent(r.sourceId)}`)
        .then((res) => res.json())
        .then((json) => setLoads((l) => ({ ...l, [r.id]: readLoadings(json?.data?.records ?? json?.records ?? []) })))
        .catch(() => setLoads((l) => ({ ...l, [r.id]: "error" })));
    }
  };

  const cols = 12;
  return (
    <table data-no-cards className="w-full border-collapse text-sm" data-testid="bill-cost-table">
      <thead>
        <tr>
          <th className={TH} />
          <th className={TH}>{s.t("col_date", "Date")}</th>
          <th className={TH}>{s.t("bc_type", "Type")}</th>
          <th className={TH}>{s.t("col_bill_no", "Bill No.")}</th>
          <th className={`${TH} text-end`}>{s.t("bc_loadings", "Loading entries")}</th>
          <th className={TH}>{s.t("col_supplier", "Supplier")}</th>
          <th className={TH}>{s.t("bc_goods", "Goods name")}</th>
          <th className={`${TH} text-end`}>{s.t("bc_total_goods", "Total goods")}</th>
          <th className={`${TH} text-end`}>{s.t("bc_total_purchase", "Total purchase")}<small className="block font-semibold text-slate-500">{s.t("bc_final", "Final")}</small></th>
          <th className={`${TH} text-end`}>{s.t("bc_total_expenses", "Total expenses")}<small className="block font-semibold text-slate-500">{s.t("bc_expense_bills", "expense bills")}</small></th>
          <th className={`${TH} text-end`}>{s.t("bc_total_cost", "Total cost")}<small className="block font-semibold text-slate-500">{s.t("bc_cost_hint", "purchase + expenses")}</small></th>
          <th className={TH} />
        </tr>
      </thead>
      <tbody>
        {loading || rows.length === 0 ? (
          <tr><td colSpan={cols} className={`${TD} py-10 text-center text-slate-500`}>{loading ? s.tGlobal("common.loading", "Loading…") : emptyText}</td></tr>
        ) : rows.map((r) => {
          const isOpen = !!open[r.id];
          const bills = r.linkedBills ?? [];
          const fin = Number(r.billTotal ?? 0);
          const exp = Number(r.expenseTotal || 0);
          const cost = r.finalTotal ?? fin + exp;
          const lds = loads[r.id];
          const tip = [`${s.t("col_bill_no", "Bill No.")}: ${r.billNo ?? "—"}`, r.manualBillNo ? `${s.t("bc_manual", "Manual bill")}: ${r.manualBillNo}` : "", `${s.t("col_supplier", "Supplier")}: ${r.partyName ?? "—"}`, `${s.t("bc_goods", "Goods name")}: ${r.goodsName ?? "—"} · ${qty(r.goodsQty)} ${r.goodsUnit ?? ""}`].filter(Boolean).join("\n");
          return (
            <Fragment key={r.id}>
              <tr className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                <td className={`${TD} text-center`}>
                  <button type="button" onClick={() => toggle(r)} aria-expanded={isOpen} data-testid="bill-cost-toggle"
                    aria-label={isOpen ? s.t("bc_close", "Close details") : s.t("bc_open", "Open details")}
                    className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-300 text-blue-700 hover:bg-blue-50 dark:border-slate-600">
                    {isOpen ? <Minus className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
                  </button>
                </td>
                <td className={`${TD} whitespace-nowrap font-semibold`}><bdi dir="ltr">{r.transactionDate ? new Date(r.transactionDate).toLocaleDateString("en-GB") : "—"}</bdi></td>
                <td className={TD}><span className="whitespace-nowrap rounded bg-blue-50 px-1.5 py-0.5 text-[11px] font-bold text-blue-700 dark:bg-blue-950 dark:text-blue-300">{moduleLabel(r.sourceModule)}</span></td>
                <td className={`${TD} whitespace-nowrap`}>
                  <button type="button" title={tip} onClick={() => onOpenBill(r)} className="cursor-help border-b border-dotted border-blue-400 font-mono font-bold text-blue-700 dark:text-blue-300" dir="ltr">{r.billNo ?? "—"}</button>
                </td>
                <td className={`${TD} text-end font-bold tabular-nums`}>{r.loadingCount ?? "—"}</td>
                <td className={TD}><b className="font-semibold">{r.partyName ?? "—"}</b>{r.partyAccountNo ? <small className="block font-mono text-[10.5px] text-slate-500">{r.partyAccountNo}</small> : null}</td>
                <td className={`${TD} font-semibold`}>{r.goodsName ?? "—"}</td>
                <td className={`${TD} text-end`}><b className="tabular-nums">{qty(r.goodsQty)}</b><small className="block text-[10.5px] text-slate-500">{r.goodsUnit ?? ""}</small></td>
                <td className={`${TD} whitespace-nowrap text-end`}><b className="tabular-nums">{money(r.originalCurrencyTotal)}</b> <span className="text-[10.5px] font-bold text-slate-500">{r.currency ?? ""}</span><small className="block tabular-nums text-[10.5px] text-slate-500">{money(fin)} {r.functionalCurrency}</small></td>
                <td className={`${TD} whitespace-nowrap text-end`}><b className="tabular-nums text-rose-700 dark:text-rose-400">{money(exp)}</b> <span className="text-[10.5px] font-bold text-slate-500">{r.functionalCurrency}</span><small className="block text-[10.5px] text-slate-500">{bills.length} {s.t("bc_expense_bills", "expense bills")}</small></td>
                <td className={`${TD} whitespace-nowrap text-end`}><b className="tabular-nums text-emerald-800 dark:text-emerald-300">{money(cost)}</b> <span className="text-[10.5px] font-bold text-slate-500">{r.functionalCurrency}</span></td>
                <td className={`${TD} text-center`}>{menu(r)}</td>
              </tr>
              {isOpen && (
                <tr data-testid="bill-cost-detail">
                  <td className={`${TD} bg-slate-50 dark:bg-slate-900/40`} />
                  <td colSpan={cols - 1} className={`${TD} bg-slate-50 p-3 dark:bg-slate-900/40`}>
                    <div className="grid gap-3">
                      {r.sourceModule === "purchase_booking" && (
                        lds === "loading" ? <p className="text-xs text-slate-500">{s.tGlobal("common.loading", "Loading…")}</p>
                          : lds === "error" ? <p className="text-xs text-rose-600">{s.t("bc_load_error", "Loading entries could not be loaded.")}</p>
                            : Array.isArray(lds) && lds.length === 0 ? <p className="text-xs text-slate-500">{s.t("bc_no_loadings", "No loading entries yet.")}</p>
                              : Array.isArray(lds) ? lds.map((l, k) => (
                                <div key={l.key} className="overflow-hidden rounded-lg border border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-900">
                                  <div className="flex flex-wrap items-center gap-2 bg-indigo-50 px-3 py-1.5 text-[12.5px] font-bold text-indigo-900 dark:bg-indigo-950/40 dark:text-indigo-200">
                                    <span>{s.t("bc_loading", "Loading")} {k + 1} / {lds.length} · <bdi dir="ltr" className="font-mono">{l.no}</bdi></span>
                                    <span className="font-semibold text-slate-600 dark:text-slate-400"><bdi dir="ltr">{l.date}</bdi> · {qty(l.qty)} {r.goodsUnit ?? ""}</span>
                                  </div>
                                  <div className="flex flex-wrap gap-1.5 border-b border-slate-200 px-3 py-2 dark:border-slate-700">
                                    <span className="rounded-md border border-slate-300 px-2 py-1 text-[12px] dark:border-slate-600"><small className="font-bold text-slate-500">B/L</small> <b className="font-mono" dir="ltr">{l.bl || "—"}</b>{l.vessel ? <small className="text-slate-500"> · {l.vessel}</small> : null}</span>
                                    {l.containers.map((c, q) => (
                                      <span key={c + q} className="rounded-md border border-slate-300 px-2 py-1 text-[12px] dark:border-slate-600"><small className="font-bold text-slate-500">{q + 1}.</small> 📦 <b className="font-mono" dir="ltr">{c}</b></span>
                                    ))}
                                    <span className="self-center text-[11.5px] text-slate-500">{l.containers.length} {s.t("bc_containers", "containers")}</span>
                                  </div>
                                  <div className="flex justify-between px-3 py-1.5 text-[12.5px]"><span>{s.t("bc_purchase_loading", "Purchase — this loading")}</span><b className="tabular-nums">{money(l.amount)} {l.currency}</b></div>
                                </div>
                              )) : null
                      )}
                      <div className="overflow-x-auto rounded-lg border border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-900">
                        <table className="w-full border-collapse text-[12.5px]">
                          <thead><tr>
                            <th className={TH}>#</th><th className={TH}>{s.t("bc_step", "Step")}</th><th className={TH}>{s.t("bc_bill_party", "Bill")}</th><th className={`${TH} text-end`}>{s.t("bc_amount", "Amount")} ({r.functionalCurrency})</th>
                          </tr></thead>
                          <tbody>
                            <tr><td className={TD}>1</td><td className={`${TD} font-bold`}>{s.t("bc_purchase_bill", "Purchase — whole bill")}</td><td className={TD}>{qty(r.goodsQty)} {r.goodsUnit ?? ""} · {money(r.originalCurrencyTotal)} {r.currency ?? ""}</td><td className={`${TD} text-end font-bold tabular-nums`}>{money(fin)}</td></tr>
                            {bills.map((b, j) => (
                              <tr key={b.id}><td className={TD}>{j + 2}</td><td className={`${TD} font-bold`}>{s.tGlobal(`ebl.kind_${b.kind || "other"}`, (b.kind || "other").replace(/_/g, " "))}</td><td className={TD}><bdi dir="ltr" className="font-mono text-violet-700 dark:text-violet-300">{b.serialNo || "—"}</bdi> · {b.posted ? s.t("tx_posted", "Posted ✓") : s.t("tx_saved", "Saved")}</td><td className={`${TD} text-end font-bold tabular-nums text-rose-700 dark:text-rose-400`}>{b.total == null ? "—" : money(Number(b.total))}</td></tr>
                            ))}
                            <tr className="bg-amber-50 font-bold dark:bg-amber-950/30"><td colSpan={3} className={TD}>{s.t("bc_expenses_total", "Expenses of this bill")}</td><td className={`${TD} text-end tabular-nums`}>{money(exp)}</td></tr>
                            <tr className="bg-emerald-50 font-black text-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200"><td colSpan={3} className={TD}>{s.t("bc_cost_total", "Total cost of this bill (purchase + expenses)")}</td><td className={`${TD} text-end tabular-nums`}>{money(cost)}</td></tr>
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </td>
                </tr>
              )}
            </Fragment>
          );
        })}
      </tbody>
    </table>
  );
}
