"use client";

import React, { useState } from "react";
import { ChevronDown, ChevronRight, Link2, Package } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { LoadingAmounts, LoadingDashboardRow } from "@/lib/purchases/loading-dashboard-model";

type Tt = (key: string, fallback: string) => string;

const money = (n: number) => n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const whole = (n: number) => Math.round(n).toLocaleString();
const rateText = (n: number) => n.toLocaleString(undefined, { maximumFractionDigits: 6 });
const cell = "px-3 py-2.5 align-top";

/** Purchase amount, final amount, advance and remaining of one slice: the purchase currency above, the final (AED) amount below. */
function AmountCells({ a, cur, fin }: { a: LoadingAmounts; cur: string; fin: string }) {
  const two = (p: number, f: number) => (
    <>
      <div className="font-black text-slate-800 dark:text-slate-100">{money(p)} {cur}</div>
      {cur !== fin && <div className="text-[11px] font-semibold text-slate-500">{money(f)} {fin}</div>}
    </>
  );
  return (
    <>
      <td className={`${cell} hidden md:table-cell text-right font-mono`}>{two(a.purchase, a.final)}</td>
      <td className={`${cell} hidden md:table-cell text-right font-mono text-emerald-600 dark:text-emerald-400`}>{a.advance > 0 ? two(a.advance, a.advanceFinal) : "-"}</td>
      <td className={`${cell} hidden md:table-cell text-right font-mono text-rose-600 dark:text-rose-400`}>{two(a.remaining, a.remainingFinal)}</td>
    </>
  );
}

/** Phone layout: the amounts of a row under it, so nothing is hidden to the right. */
function MobileSummary({ a, cur, fin, labels }: { a: LoadingAmounts; cur: string; fin: string; labels: [string, string, string] }) {
  const item = (label: string, p: number, f: number, tone: string) => (
    <div>
      <div className="text-[10px] font-bold uppercase text-slate-400">{label}</div>
      <div className={`font-mono font-black ${tone}`}>{money(p)} {cur}</div>
      {cur !== fin && <div className="font-mono text-[11px] text-slate-500">{money(f)} {fin}</div>}
    </div>
  );
  return (
    <div className="grid grid-cols-3 gap-2 text-xs">
      {item(labels[0], a.purchase, a.final, "text-slate-800")}
      {item(labels[1], a.advance, a.advanceFinal, "text-emerald-600")}
      {item(labels[2], a.remaining, a.remainingFinal, "text-rose-600")}
    </div>
  );
}

export function LoadingDashboardTable({ rows, loading, tt, onOpen, onTransfer }: {
  rows: LoadingDashboardRow[];
  loading: boolean;
  tt: Tt;
  onOpen: (order: any) => void;
  onTransfer: (row: LoadingDashboardRow) => void;
}) {
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const labels: [string, string, string] = [tt("cpb.purchase_amount", "Purchase Amount"), tt("plrf.col_advance_paid", "Advance Paid"), tt("cpb.remaining_balance", "Remaining Balance")];
  const statusLabel = (s: LoadingDashboardRow["status"]) =>
    s === "loaded" ? tt("plrf.st_loaded", "Fully loaded") : s === "partial" ? tt("plrf.st_partial", "Partly loaded") : tt("plrf.st_pending", "Not loaded");
  const statusTone = (s: LoadingDashboardRow["status"]) =>
    s === "loaded" ? "bg-emerald-50 text-emerald-700 ring-emerald-200" : s === "partial" ? "bg-amber-50 text-amber-700 ring-amber-200" : "bg-rose-50 text-rose-700 ring-rose-200";

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-xs whitespace-nowrap">
        <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:bg-slate-900/60 dark:border-slate-800">
          <tr>
            <th className={cell}></th>
            <th className={cell}>{tt("plrf.col_serial", "Serial / Loading Date / Loading No")}</th>
            <th className={cell}>{tt("plrf.col_booking", "Purchase Booking No / Date")}</th>
            <th className={cell}>{tt("plrf.col_accounts", "Purchase & Sales Account")}</th>
            <th className={cell}>{tt("plrf.col_goods_brand", "Goods & Brand")}</th>
            <th className={cell}>{tt("plrf.col_bl", "B/L No")}</th>
            <th className={cell}>{tt("plrf.col_line_vessel", "Shipping Line & Vessel")}</th>
            <th className={`${cell} text-right`}>{tt("plrf.col_quantity", "Quantity")}</th>
            <th className={`${cell} text-right`}>{tt("plrf.col_gross_net", "Gross Wt / Net Wt")}</th>
            <th className={`${cell} hidden md:table-cell text-right`}>{tt("plrf.col_amounts", "Purchase / Final Amount")}</th>
            <th className={`${cell} hidden md:table-cell text-right`}>{tt("plrf.col_advance_paid", "Advance Paid")}</th>
            <th className={`${cell} hidden md:table-cell text-right`}>{tt("cpb.remaining_balance", "Remaining Balance")}</th>
            <th className={cell}>{tt("plrf.col_route", "Loading & Receiving Details")}</th>
            <th className={cell}>{tt("plrf.col_status", "Status")}</th>
            <th className={`${cell} text-center`}>{tt("common.actions", "Actions")}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
          {rows.map((r) => {
            const expanded = !!open[r.bookingNo];
            return (
              <React.Fragment key={r.order.id}>
                <tr className="hover:bg-slate-50/80 transition-colors dark:hover:bg-slate-800/50">
                  <td className={cell}>
                    {r.containers.length > 0 && (
                      <button
                        type="button"
                        aria-label={tt("plrf.expand", "Show containers")}
                        title={tt("plrf.expand", "Show containers")}
                        onClick={() => setOpen((o) => ({ ...o, [r.bookingNo]: !o[r.bookingNo] }))}
                        className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
                      >
                        {expanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5 rtl:rotate-180" />}
                        <span className="sr-only">+</span>
                      </button>
                    )}
                  </td>
                  <td className={cell}>
                    <div className="font-mono font-black">#{r.serial}</div>
                    <div className="text-[11px] text-slate-500 font-mono">{r.loadingDate || "-"}</div>
                    <div className="text-[11px] text-slate-500 font-mono">{r.loadingNos.length ? (r.loadingNos.length > 1 ? `${r.loadingNos[0]} +${r.loadingNos.length - 1}` : r.loadingNos[0]) : "-"}</div>
                  </td>
                  <td className={cell}>
                    <div className="font-mono font-black text-blue-600 dark:text-blue-400">{r.bookingNo}</div>
                    <div className="text-[11px] text-slate-500 font-mono">{r.bookingDate || "-"}</div>
                  </td>
                  <td className={cell}>
                    <div className="font-semibold text-slate-800 dark:text-slate-200">{r.purchaseAccount || "-"}</div>
                    <div className="text-[11px] font-semibold text-slate-500">{r.salesAccount || "-"}</div>
                  </td>
                  <td className={cell}>
                    <div className="font-semibold">{[r.goodsName, r.brand].filter(Boolean).join(" · ") || "-"}</div>
                  </td>
                  <td className={`${cell} font-mono font-bold`}>{r.blNos || "-"}</td>
                  <td className={cell}>
                    <div className="font-semibold">{r.shippingLine || "-"}</div>
                    <div className="text-[11px] text-slate-500">{r.vessel || "-"}</div>
                  </td>
                  <td className={`${cell} text-right font-mono`}>
                    <div className="font-black">{whole(r.amounts.qty)}</div>
                    <div className="text-[11px] text-slate-500">{r.unit}</div>
                    {r.status === "partial" && <div className="text-[11px] text-slate-400">/ {whole(r.totalQty)}</div>}
                  </td>
                  <td className={`${cell} text-right font-mono text-[11px]`}>
                    <div><span className="text-slate-400">{tt("plrf.f_gross", "Gross:")}</span> {whole(r.gross)} kg</div>
                    <div><span className="text-slate-400">{tt("plrf.f_net", "Net:")}</span> {whole(r.net)} kg</div>
                  </td>
                  <AmountCells a={r.amounts} cur={r.purchaseCurrency} fin={r.finalCurrency} />
                  <td className={cell}>
                    <div className="font-semibold text-slate-700 dark:text-slate-300">{r.loadingRoute || "-"}</div>
                    <div className="text-[11px] text-slate-500">&rarr; {r.receivingRoute || "-"}</div>
                    <div className="text-[11px] text-slate-400 font-mono">@ {rateText(r.rate)}</div>
                  </td>
                  <td className={cell}>
                    <span className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-black ring-1 ${statusTone(r.status)}`}>{statusLabel(r.status)}</span>
                    {r.inTransit && <div className="mt-1 text-[11px] font-bold text-blue-600">{tt("plrf.st_transit", "In transit")}</div>}
                  </td>
                  <td className={`${cell} text-center`}>
                    <div className="inline-flex items-center gap-1.5">
                      {r.containers.length > 0 && (
                        <button
                          type="button"
                          onClick={() => onTransfer(r)}
                          className="inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-emerald-50 px-2 py-1 text-[11px] font-black uppercase text-emerald-700 hover:bg-emerald-100"
                          title={tt("plf.transfer_remaining_balance", "Transfer Remaining Balance to Journal")}
                        >
                          <Link2 className="h-3 w-3" />
                          {tt("plrf.transfer_remaining", "Transfer Remaining")}
                        </button>
                      )}
                      <Button onClick={() => onOpen(r.order)} size="sm" className="h-7 bg-blue-600 hover:bg-blue-700 text-[11px] font-bold uppercase tracking-wider px-2.5 rounded-md">
                        {tt("plrf.open_workflow", "Open Workflow")}
                      </Button>
                    </div>
                  </td>
                </tr>
                <tr className="md:hidden">
                  <td colSpan={15} className="px-3 pb-3">
                    <MobileSummary a={r.amounts} cur={r.purchaseCurrency} fin={r.finalCurrency} labels={labels} />
                    <div className="mt-1.5 text-[11px] text-slate-500">{r.loadingRoute || "-"} &rarr; {r.receivingRoute || "-"} · {statusLabel(r.status)}{r.inTransit ? ` · ${tt("plrf.st_transit", "In transit")}` : ""}</div>
                  </td>
                </tr>
                {expanded && r.containers.map((c) => (
                  <React.Fragment key={c.id}>
                  <tr className="bg-slate-50/70 dark:bg-slate-900/40">
                    <td className={cell}></td>
                    <td className={cell}>
                      <div className="text-[11px] text-slate-500 font-mono">{c.loadingDate || "-"}</div>
                      <div className="text-[11px] text-slate-500 font-mono">{c.loadingNo || "-"}</div>
                    </td>
                    <td className={cell} colSpan={3}>
                      <span className="text-[11px] text-slate-400">{tt("plrf.container_no", "Container No")}: </span>
                      <span className="font-mono font-black">{c.containerNo}</span>
                      <span className="ms-3 text-[11px] text-slate-400">{tt("plrf.seal_no", "Seal No")}: </span>
                      <span className="font-mono font-bold">{c.sealNo || "-"}</span>
                    </td>
                    <td className={`${cell} font-mono`}>{r.blNos || "-"}</td>
                    <td className={cell}></td>
                    <td className={`${cell} text-right font-mono`}>
                      <div className="font-black">{whole(c.amounts.qty)}</div>
                      <div className="text-[11px] text-slate-500">{r.unit}</div>
                    </td>
                    <td className={`${cell} text-right font-mono text-[11px]`}>
                      <div>{whole(c.gross)} kg</div>
                      <div>{whole(c.net)} kg</div>
                    </td>
                    <AmountCells a={c.amounts} cur={r.purchaseCurrency} fin={r.finalCurrency} />
                    <td className={cell}>{c.inTransit && <span className="text-[11px] font-bold text-blue-600">{tt("plrf.st_transit", "In transit")}</span>}</td>
                    <td className={cell}></td>
                    <td className={cell}></td>
                  </tr>
                  <tr className="md:hidden bg-slate-50/70 dark:bg-slate-900/40">
                    <td colSpan={15} className="px-3 pb-3">
                      <div className="mb-1 text-[11px] text-slate-500 font-mono">{c.containerNo} · {whole(c.amounts.qty)} {r.unit} · {whole(c.gross)} / {whole(c.net)} kg</div>
                      <MobileSummary a={c.amounts} cur={r.purchaseCurrency} fin={r.finalCurrency} labels={labels} />
                    </td>
                  </tr>
                  </React.Fragment>
                ))}
              </React.Fragment>
            );
          })}
          {rows.length === 0 && loading && (
            <tr>
              <td colSpan={15} className="px-6 py-12 text-center text-slate-500 font-semibold">{tt("common.loading", "Loading...")}</td>
            </tr>
          )}
          {rows.length === 0 && !loading && (
            <tr>
              <td colSpan={15} className="px-6 py-12 text-center text-muted-foreground">
                <Package className="h-10 w-10 mx-auto text-slate-300 mb-3" />
                <p className="font-bold text-slate-700">{tt("plrf.no_bills", "No Bills Found")}</p>
                <p className="text-xs">{tt("plrf.no_bills_desc", "No matching purchase order records available.")}</p>
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
