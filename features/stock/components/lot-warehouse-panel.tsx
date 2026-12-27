"use client";

/**
 * Lot × Warehouse — the lot panel (owner 27-Dec-2026): a centred A4-size window (full screen on mobile, Esc / ✕ closes) instead of
 * ledgers under the table. Header (lot · purchase bills · goods), 3 cards (came in / sold / balance), where the lot is now, how it came
 * (loading / receiving / local purchase / confirm stock: entry no. + date, B/L, containers, from → to, qty, received date or on the
 * way) and how it was sold (customer, date, qty) with a running balance. Focused on one place when a place number was clicked.
 * READ-ONLY: lines come from lib/stock-journal/lot-cell-detail.ts and always add up to the matrix.
 */
import React, { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import type { ErpScreen } from "@/lib/i18n/use-erp-screen";
import { rgTd, rgNum, RgHead } from "@/components/design/register-cells";
import { fmtDay, type Lot, type Place } from "@/lib/stock-journal/lot-reports";
import { cellDetail, lotBills, lotRefs, type CellLine, type LineStatus } from "@/lib/stock-journal/lot-cell-detail";
import { Chip, lotTable, fmtQty } from "./lot-report-kit";

export function LotWarehousePanel({ s, lot, focus, places, pname, unit, onFocus, onClose }: {
  s: ErpScreen;
  lot: Lot;
  /** place key the panel is focused on, null = the whole lot */
  focus: string | null;
  places: Place[];
  pname: (p: Place | null | undefined) => string;
  unit: (u: string) => string;
  onFocus: (placeKey: string | null) => void;
  onClose: () => void;
}) {
  const closeRef = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKey);
    closeRef.current?.focus();
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", onKey); document.body.style.overflow = prev; };
  }, [onClose]);

  const focusPlace = focus ? places.find((p) => p.key === focus) ?? lot.places.get(focus)?.place ?? null : null;
  const came = focus ? cellDetail(lot, { kind: "place", placeKey: focus }) : cellDetail(lot, { kind: "in" });
  const out = focus ? came : cellDetail(lot, { kind: "sold" });
  const inLines = came.lines.filter((l) => l.inQty > 0);
  const outLines = out.lines.filter((l) => l.outQty > 0);
  const inTotal = inLines.reduce((a, l) => a + l.inQty, 0);
  const bills = lotBills(lot);
  const where = [...lot.places.values()].filter((x) => x.qty > 0);
  const onWay = lot.where.transit;
  const docText = { loading: s.t("doc_loading", "Loading"), local_purchase: s.t("doc_local_purchase", "Local purchase"), receiving: s.t("doc_receiving", "Receiving & customs"), confirm: s.t("doc_confirm", "Confirm stock"), sale: s.t("doc_sale", "Sale") };
  const typeText = (t: string) => (t === "local_purchase" ? s.t("local_purchase", "Local purchase") : s.t("purchase_booking", "Purchase booking"));
  const chip = (st: LineStatus, pending: number) => {
    if (st === "received") return <Chip tone="store">{s.t("st_received", "Received · confirmed")}</Chip>;
    if (st === "on_the_way") return <Chip tone="transit">{s.t("st_on_way", "Not yet arrived")}</Chip>;
    if (st === "part") return <Chip tone="port">{s.t("st_part", "Part arrived · {n} on the way").replace("{n}", fmtQty(pending))}</Chip>;
    return <Chip tone="sold">{s.t("sold", "Sold")}</Chip>;
  };
  const card = (color: string, label: string, value: number, note: React.ReactNode) => (
    <div className="min-w-0 border-t-[3px] bg-white px-3 py-2" style={{ borderTopColor: color }}>
      <small className="block text-[10.5px] font-extrabold uppercase text-slate-500">{label}</small>
      <b className="block text-[20px] tabular-nums" style={{ color }} dir="ltr">{fmtQty(value)}</b>
      <small className="block text-[11px] text-slate-600">{note}</small>
    </div>
  );
  const section = (title: string, count: string | null, children: React.ReactNode) => (
    <section className="grid gap-1.5">
      <h3 className="m-0 flex flex-wrap items-center gap-2 text-[13.5px] font-black text-indigo-800">
        {title}{count ? <span className="rounded-full bg-indigo-600 px-2 py-px text-[11px] font-extrabold text-white">{count}</span> : null}
      </h3>
      <div className="overflow-x-auto rounded-lg border border-slate-200">{children}</div>
    </section>
  );
  const emptyRow = (cols: number) => <tr><td colSpan={cols} className={cn(rgTd, "py-4 text-center text-slate-500")}>{s.t("empty", "No stock found.")}</td></tr>;
  const entryCell = (l: CellLine) => (
    <td className={cn(rgTd, "whitespace-nowrap")}>
      <b className="block font-mono text-violet-700" dir="ltr">{l.entryNo}</b>
      <small className="block text-[10.5px] text-slate-500" dir="ltr">{fmtDay(l.date)}</small>
    </td>
  );

  let runIn = 0;
  let runBal = inTotal;
  const body = (
    <div className="fixed inset-0 z-[200] flex items-stretch justify-center bg-slate-900/50 sm:items-center sm:p-4 print:static print:bg-white" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-labelledby="lwh-panel-title" dir={s.dir} data-testid="lwh-panel"
        className="flex h-full w-full flex-col overflow-hidden bg-slate-50 text-[12.5px] shadow-2xl sm:h-[min(94vh,1123px)] sm:max-w-[960px] sm:rounded-2xl">
        <header className="flex flex-wrap items-start gap-2 border-b-[3px] border-indigo-600 bg-white px-4 py-3">
          <div className="min-w-0 flex-1">
            <h2 id="lwh-panel-title" className="m-0 flex flex-wrap items-center gap-2 text-[16px] font-black text-slate-900">
              <span className="font-mono text-blue-700" dir="ltr">{lotRefs(lot).join(" · ")}</span>
              <span>{lot.goods || "—"}</span>
              {focusPlace ? <span className="rounded-full bg-indigo-100 px-2.5 py-0.5 text-[12px] font-extrabold text-indigo-700">{s.t("p_focus", "Place")}: {pname(focusPlace)}</span> : null}
            </h2>
            <p className="m-0 mt-0.5 text-[12px] text-slate-600">
              {[lot.size, lot.brand, lot.origin].filter(Boolean).join(" · ") || "—"} · {unit(lot.unit) || "—"}
            </p>
            <p className="m-0 mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[11.5px]">
              {bills.map((b) => (
                <span key={b.billNumber} className="whitespace-nowrap"><b className="font-mono" dir="ltr">{b.billNumber}</b> · <span dir="ltr">{fmtDay(b.date)}</span> · <span className="text-slate-500">{typeText(b.sourceType)}</span></span>
              ))}
            </p>
          </div>
          {focusPlace ? (
            <button type="button" onClick={() => onFocus(null)} className="h-8 rounded-full border border-slate-300 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-50">{s.t("p_all_places", "Show the whole lot")}</button>
          ) : null}
          <button ref={closeRef} type="button" onClick={onClose} aria-label={s.t("close", "Close")} className="grid h-8 w-8 place-items-center rounded-full border border-rose-200 bg-white text-rose-700 hover:bg-rose-50">
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </header>

        <div className="grid flex-1 content-start gap-3 overflow-y-auto p-3 sm:p-4">
          <div className="grid grid-cols-1 gap-px overflow-hidden rounded-xl border border-slate-200 bg-slate-200 sm:grid-cols-3" data-testid="lwh-panel-cards">
            {card("#047857", s.t("p_came", "Came in"), lot.inQty, s.t("p_came_sub", "received {a} · on the way {b}").replace("{a}", fmtQty(lot.inQty - onWay)).replace("{b}", fmtQty(onWay)))}
            {card("#b91c1c", s.t("sold", "Sold"), lot.outQty, `${cellDetail(lot, { kind: "sold" }).lines.length} ${s.t("entries", "entries")}`)}
            {card("#1d4ed8", s.t("balance", "Balance"), lot.balance, s.t("p_bal_sub", "in hand {a} · not yet arrived {b}").replace("{a}", fmtQty(lot.balance - onWay)).replace("{b}", fmtQty(onWay)))}
          </div>

          {section(s.t("p_where", "Where is this lot now"), null, (
            <table className={lotTable} data-no-cards>
              <thead><tr><RgHead label={s.t("col_place", "Place")} /><RgHead label={s.t("col_status", "Status")} /><RgHead numeric label={s.t("col_quantity", "Quantity")} /></tr></thead>
              <tbody>
                {where.length === 0 ? emptyRow(3) : where.map(({ place, qty }) => (
                  <tr key={place.key} className={place.key === focus ? "bg-indigo-100" : undefined}>
                    <td className={cn(rgTd, "whitespace-nowrap")}>
                      <button type="button" onClick={() => onFocus(place.key)} className="font-bold text-blue-700 hover:underline">{pname(place)}</button>
                    </td>
                    <td className={cn(rgTd, "whitespace-nowrap")}>{place.kind === "transit" ? chip("on_the_way", 0) : chip("received", 0)}</td>
                    <td className={cn(rgTd, rgNum)}><b dir="ltr">{fmtQty(qty)}</b></td>
                  </tr>
                ))}
              </tbody>
            </table>
          ))}

          {section(s.t("p_how_came", "How it came"), `${inLines.length}`, (
            <table className={lotTable} data-no-cards>
              <thead>
                <tr>
                  <RgHead label="#" /><RgHead label={s.t("col_entry_date", "Entry no. · date")} /><RgHead label={s.t("col_source", "Source document")} />
                  <RgHead label={s.t("col_bl", "B/L no.")} /><RgHead label={s.t("col_container_nos", "Container no.")} /><RgHead label={s.t("col_from_to", "From → to")} />
                  <RgHead numeric label={s.t("col_quantity", "Quantity")} /><RgHead label={s.t("col_received_or_way", "Received date / on the way")} /><RgHead numeric label={s.t("running_total", "Running total")} />
                </tr>
              </thead>
              <tbody>
                {inLines.length === 0 ? emptyRow(9) : inLines.map((l, i) => {
                  runIn += l.inQty;
                  return (
                    <tr key={l.id} className={l.status === "on_the_way" || l.status === "part" ? "bg-blue-50/60" : undefined}>
                      <td className={rgTd}>{i + 1}</td>
                      {entryCell(l)}
                      <td className={cn(rgTd, "whitespace-nowrap")}>{docText[l.doc]} · <span dir="ltr">{l.billNumber}</span></td>
                      <td className={cn(rgTd, "whitespace-nowrap font-mono")} dir="ltr">{l.blNumber || "—"}</td>
                      <td className={cn(rgTd, "whitespace-nowrap font-mono")} dir="ltr">{l.containers.length ? l.containers.map((c) => <span key={c} className="block">{c}</span>) : "—"}</td>
                      <td className={cn(rgTd, "whitespace-nowrap")}>{l.from ? pname(l.from) : l.party || "—"} <span className="inline-block rtl:rotate-180">→</span> {pname(l.to)}</td>
                      <td className={cn(rgTd, rgNum)}><b className="text-emerald-700" dir="ltr">+{fmtQty(l.inQty)}</b></td>
                      <td className={cn(rgTd, "whitespace-nowrap")}>{chip(l.status, l.pending)}{l.receivedDate ? <small className="ms-1.5 text-[10.5px] text-slate-600" dir="ltr">{fmtDay(l.receivedDate)}</small> : null}</td>
                      <td className={cn(rgTd, rgNum)}><b dir="ltr">{fmtQty(runIn)}</b></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ))}

          {section(focus ? s.t("p_how_out_place", "How it went out (moved on / sold)") : s.t("p_how_sold", "How it was sold"), `${outLines.length}`, (
            <table className={lotTable} data-no-cards>
              <thead>
                <tr>
                  <RgHead label="#" /><RgHead label={s.t("col_entry_date", "Entry no. · date")} /><RgHead label={s.t("col_source", "Source document")} />
                  <RgHead label={s.t("col_customer_where", "Supplier / customer / where")} /><RgHead label={s.t("col_from_to", "From → to")} />
                  <RgHead numeric label={s.t("col_quantity", "Quantity")} /><RgHead numeric label={s.t("balance", "Balance")} />
                </tr>
              </thead>
              <tbody>
                {outLines.length === 0 ? emptyRow(7) : outLines.map((l, i) => {
                  runBal -= l.outQty;
                  return (
                    <tr key={l.id}>
                      <td className={rgTd}>{i + 1}</td>
                      {entryCell(l)}
                      <td className={cn(rgTd, "whitespace-nowrap")}>{docText[l.doc]} · <span dir="ltr">{l.billNumber}</span></td>
                      <td className={cn(rgTd, "whitespace-nowrap")}>{l.kind === "sale" ? l.party || s.t("customer", "customer") : pname(l.to)}</td>
                      <td className={cn(rgTd, "whitespace-nowrap")}>{pname(l.from)} <span className="inline-block rtl:rotate-180">→</span> {l.to ? pname(l.to) : s.t("customer", "customer")}</td>
                      <td className={cn(rgTd, rgNum)}><b className="text-red-700" dir="ltr">−{fmtQty(l.outQty)}</b></td>
                      <td className={cn(rgTd, rgNum)}><b dir="ltr">{fmtQty(Math.round(runBal * 10000) / 10000)}</b></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ))}

          <p className="m-0 rounded-lg border border-slate-200 bg-white px-3 py-2 text-[12.5px] font-bold" data-testid="lwh-panel-sum">
            {s.t("p_sum", "IN {a} − OUT {b} = balance {c}").replace("{a}", fmtQty(inTotal)).replace("{b}", fmtQty(outLines.reduce((a, l) => a + l.outQty, 0))).replace("{c}", fmtQty(focus ? came.expected : lot.balance))}
            {came.fromRows ? <span className="ms-2 font-medium text-slate-500">· {s.t("det_rows_note", "shown from the stock rows behind this number")}</span> : null}
          </p>
        </div>
      </div>
    </div>
  );
  return typeof document === "undefined" ? body : createPortal(body, document.body);
}
