"use client";

/**
 * Stock pipeline — click a bill → a centered A4 (landscape) detail form, full screen on mobile (owner 27-Dec-2026).
 * 3 cards for the bill (Booked / Loaded / Received · Sold · In hand), the goods detail, every loading × container (how it was loaded
 * to us, B/L and container in their own boxes, where it is now) and the sold / out lines. READ-ONLY: built by `buildBillDetail` from the
 * SAME rows as the bill's table line, so every figure adds up to that line. No amounts, no writes.
 */
import React, { useEffect } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import type { ErpScreen } from "@/lib/i18n/use-erp-screen";
import { translateValue } from "@/lib/i18n/table-values";
import { rgTd, rgNum, RgHead, RgSub } from "@/components/design/register-cells";
import { fmtDay } from "@/lib/stock-journal/lot-reports";
import type { BillDetail, BillLoadingStatus } from "@/lib/stock-journal/bill-detail";
import { Chip, LotCards, LotCard, LotKpis, LotRows, LotPanel, lotTable, fmtQty, fmtKg } from "./lot-report-kit";

export function StockPipelineBillDetail({ s, detail, onClose }: { s: ErpScreen; detail: BillDetail; onClose: () => void }) {
  const p = detail.pipeline;
  const unit = (u: string) => (u ? translateValue(s.lang, u) : "");
  const u = unit(p.unit);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", onKey); document.body.style.overflow = prev; };
  }, [onClose]);

  const status = (st: BillLoadingStatus, pending: number) => {
    if (st === "received") return <Chip tone="store">{s.t("received", "Received")}</Chip>;
    if (st === "on_the_way") return <Chip tone="transit">{s.t("on_the_way", "On the way")}</Chip>;
    if (st === "part") return <Chip tone="port">{s.t("st_part", "Part arrived · {n} on the way").replace("{n}", fmtQty(pending))}</Chip>;
    return <Chip tone="sold">{s.t("stp_st_not_loaded", "Not loaded yet")}</Chip>;
  };
  const dash = (v: string) => v || "—";
  const t = detail.totals;

  if (typeof document === "undefined") return null;
  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-stretch justify-center bg-slate-900/60 p-0 backdrop-blur-xs sm:items-center sm:p-4 print:hidden" onClick={onClose} data-testid="stp-bill-detail">
      <div role="dialog" aria-modal="true" aria-label={`${s.t("stp_det_title", "Bill detail")} ${p.billNumber}`} dir={s.dir} onClick={(e) => e.stopPropagation()}
        className="flex h-full w-full flex-col overflow-hidden bg-slate-50 shadow-2xl sm:h-auto sm:max-h-[94vh] sm:min-h-[min(210mm,94vh)] sm:max-w-[297mm] sm:rounded-2xl sm:border sm:border-slate-300">
        {/* header — one thin bar */}
        <div className="flex flex-wrap items-center gap-2 bg-[linear-gradient(90deg,#312e81,#1d4ed8)] px-3 py-2 text-white">
          <h2 className="m-0 text-[14px] font-extrabold">{s.t("stp_det_title", "Bill detail")}</h2>
          <b className="rounded-full bg-white px-2.5 py-0.5 font-mono text-[13px] text-blue-800" dir="ltr">{p.billNumber}</b>
          <span className="text-[12px] font-bold opacity-90">
            <span dir="ltr">{fmtDay(p.date)}</span> · {p.sourceType === "local_purchase" ? s.t("local_purchase", "Local purchase") : s.t("purchase_booking", "Purchase booking")}
            {detail.supplier ? <> · {detail.supplier}</> : null}
            {detail.branchName || detail.countryName ? <> · {[detail.countryName, detail.branchName].filter(Boolean).join(" / ")}</> : null}
          </span>
          <button type="button" onClick={onClose} aria-label={s.t("close", "Close")}
            className="ms-auto inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg bg-white px-2.5 text-[12px] font-bold text-red-700 hover:bg-white/90">
            <X className="h-4 w-4" aria-hidden="true" />{s.t("close", "Close")}
          </button>
        </div>

        <div className="grid min-h-0 flex-1 content-start gap-3 overflow-y-auto p-2 sm:p-3">
          {/* 3 cards for this bill */}
          <LotCards>
            <LotCard testId="stp-det-booked" color="#0f172a" title={s.t("booked", "Booked")} sub={`${detail.goods.length} ${s.t("stp_goods_lines", "goods lines")} · ${u}`}>
              <LotKpis items={[
                { label: s.t("booked", "Booked"), value: fmtQty(t.booked), color: "#0f172a" },
                { label: s.t("gross", "Gross"), value: fmtKg(t.gross), color: "#475569" },
                { label: s.t("net", "Net"), value: fmtKg(t.net), color: "#475569" },
              ]} />
            </LotCard>
            <LotCard testId="stp-det-loaded" color="#1d4ed8" title={s.t("loaded", "Loaded")} sub={s.t("containers_qty", "containers · quantity")}>
              <LotRows rows={[
                { dot: "#1d4ed8", label: <b>{s.t("loaded", "Loaded")}</b>, value: <span dir="ltr">{p.loaded.containers} {s.t("cont", "cont.")} · {fmtQty(p.loaded.qty)}</span> },
                { dot: "#94a3b8", label: s.t("not_loaded", "Not loaded"), value: <span dir="ltr">{fmtQty(p.notLoaded)}</span> },
                { dot: "#2563eb", label: <>🚢 {s.t("on_the_way", "On the way")}</>, value: <span dir="ltr">{p.onTheWay.containers} {s.t("cont", "cont.")} · {fmtQty(p.onTheWay.qty)}</span> },
              ]} />
            </LotCard>
            <LotCard testId="stp-det-now" color="#059669" title={s.t("stp_det_c3", "Received · Sold · In hand")} sub={s.t("containers_qty", "containers · quantity")}>
              <LotRows rows={[
                { dot: "#047857", label: <>✅ {s.t("received", "Received")}</>, value: <span dir="ltr">{p.received.containers} · {fmtQty(p.received.qty)}</span> },
                { dot: "#b91c1c", label: <>🛒 {s.t("sold", "Sold")}</>, value: <span dir="ltr">{p.sold.containers} · {fmtQty(p.sold.qty)}</span> },
                { dot: "#065f46", label: <b>🏬 {s.t("in_hand", "In hand")}</b>, value: <b dir="ltr">{p.inHand.containers} · {fmtQty(p.inHand.qty)}</b> },
              ]} />
            </LotCard>
          </LotCards>

          {/* goods detail */}
          <LotPanel testId="stp-det-goods" title={s.t("stp_goods_detail", "Goods detail")} count={`${detail.goods.length}`}>
            <table className={lotTable} data-no-cards>
              <thead>
                <tr>
                  <RgHead label="#" />
                  <RgHead label={s.t("col_bill", "Bill no.")} sub={s.t("col_date_lot", "Date · Lot")} />
                  <RgHead label={s.t("stp_col_supplier", "Supplier")} />
                  <RgHead label={s.t("col_goods", "Goods name")} />
                  <RgHead label={s.t("stp_col_size", "Size")} />
                  <RgHead label={s.t("stp_col_brand", "Brand")} />
                  <RgHead label={s.t("stp_col_origin", "Origin")} />
                  <RgHead label={s.t("col_unit", "Qty unit")} />
                  <RgHead numeric label={s.t("stp_col_booked_qty", "Booked qty")} />
                  <RgHead numeric label={s.t("col_gross", "Gross weight")} />
                  <RgHead numeric label={s.t("col_net_kg", "Net weight (kg)")} />
                </tr>
              </thead>
              <tbody>
                {detail.goods.map((g, i) => (
                  <tr key={g.key}>
                    <td className={rgTd}>{i + 1}</td>
                    <td className={cn(rgTd, "whitespace-nowrap")}><b className="font-mono text-blue-700" dir="ltr">{p.billNumber}</b><RgSub><span dir="ltr">{fmtDay(p.date)}{g.lotNo ? ` · ${g.lotNo}` : ""}</span></RgSub></td>
                    <td className={cn(rgTd, "whitespace-nowrap")}>{dash(detail.supplier)}</td>
                    <td className={cn(rgTd, "whitespace-nowrap font-bold")}>{dash(g.goods)}</td>
                    <td className={cn(rgTd, "whitespace-nowrap")}>{dash(g.size)}</td>
                    <td className={cn(rgTd, "whitespace-nowrap")}>{dash(g.brand)}</td>
                    <td className={cn(rgTd, "whitespace-nowrap")}>{dash(g.origin)}</td>
                    <td className={cn(rgTd, "whitespace-nowrap")}>{dash(unit(g.unit))}</td>
                    <td className={cn(rgTd, rgNum)}><b dir="ltr">{fmtQty(g.booked)}</b></td>
                    <td className={cn(rgTd, rgNum)} dir="ltr">{fmtKg(g.gross)}</td>
                    <td className={cn(rgTd, rgNum)} dir="ltr">{fmtKg(g.net)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </LotPanel>

          {/* loadings — how it was loaded to us */}
          <LotPanel testId="stp-det-loadings" title={s.t("stp_loadings_detail", "Loadings — how it was loaded to us")}
            count={`${detail.loadings.length}`}
            hint={s.t("stp_det_adds", "Loaded {a} = on the way {b} + received {c}").replace("{a}", fmtQty(t.loaded)).replace("{b}", fmtQty(t.onTheWay)).replace("{c}", fmtQty(t.received))}>
            <table className={lotTable} data-no-cards>
              <thead>
                <tr>
                  <RgHead label="#" />
                  <RgHead label={s.t("stp_col_loading_no", "Loading no.")} sub={s.t("col_loading_date", "loading date")} />
                  <RgHead label={s.t("col_bl", "B/L no.")} />
                  <RgHead label={s.t("col_container", "Container / truck no.")} />
                  <RgHead label={s.t("col_transport", "Transport")} />
                  <RgHead label={s.t("col_goods", "Goods name")} />
                  <RgHead numeric label={s.t("col_quantity", "Quantity")} />
                  <RgHead numeric label={s.t("col_gross", "Gross weight")} />
                  <RgHead numeric label={s.t("col_net_kg", "Net weight (kg)")} />
                  <RgHead label={s.t("col_loading_place", "Loading place")} />
                  <RgHead label={s.t("col_receiving_place", "Receiving place")} />
                  <RgHead label={s.t("stp_col_reached", "Reached us")} sub={s.t("col_expected", "expected")} />
                  <RgHead label={s.t("col_status", "Status")} />
                </tr>
              </thead>
              <tbody>
                {detail.loadings.length === 0 ? (
                  <tr><td colSpan={13} className={cn(rgTd, "py-6 text-center text-slate-500")}>{s.t("empty", "No stock found.")}</td></tr>
                ) : detail.loadings.map((l, i) => (
                  <tr key={l.key} className={l.status === "on_the_way" || l.status === "part" ? "bg-blue-50/50" : l.status === "not_loaded" ? "bg-slate-50" : undefined}>
                    <td className={rgTd}>{i + 1}</td>
                    <td className={cn(rgTd, "whitespace-nowrap")}>
                      <b className="font-mono text-violet-700" dir="ltr">{l.localPurchase ? s.t("local_purchase", "Local purchase") : dash(l.loadingNo)}</b>
                      <RgSub><span dir="ltr">{fmtDay(l.loadingDate)}</span></RgSub>
                    </td>
                    <td className={cn(rgTd, "whitespace-nowrap font-mono")} dir="ltr">{dash(l.blNumber)}</td>
                    <td className={cn(rgTd, "whitespace-nowrap font-mono font-extrabold")} dir="ltr">{dash(l.container)}</td>
                    <td className={cn(rgTd, "whitespace-nowrap")}>{l.transportMode ? translateValue(s.lang, l.transportMode) : "—"}</td>
                    <td className={cn(rgTd, "whitespace-nowrap")}>{dash(l.goods)}</td>
                    <td className={cn(rgTd, rgNum)}><b dir="ltr">{fmtQty(l.qty)}</b><RgSub>{u}</RgSub></td>
                    <td className={cn(rgTd, rgNum)} dir="ltr">{l.status === "not_loaded" ? "—" : fmtKg(l.gross)}</td>
                    <td className={cn(rgTd, rgNum)} dir="ltr">{l.status === "not_loaded" ? "—" : fmtKg(l.net)}</td>
                    <td className={cn(rgTd, "whitespace-nowrap")}>{dash(l.loadingPlace)}</td>
                    <td className={cn(rgTd, "whitespace-nowrap")}>{dash(l.receivingPlace)}</td>
                    <td className={cn(rgTd, "whitespace-nowrap")}>
                      <span dir="ltr">{fmtDay(l.reachedAt)}</span>
                      {l.expected ? <RgSub>{s.t("eta", "ETA")} <span dir="ltr">{fmtDay(l.expected)}</span></RgSub> : null}
                    </td>
                    <td className={cn(rgTd, "whitespace-nowrap")}>{status(l.status, l.onTheWay)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </LotPanel>

          {/* sold / out */}
          <LotPanel testId="stp-det-sold" title={s.t("stp_sold_detail", "Sold / out")} count={`${detail.sold.length}`}>
            <table className={lotTable} data-no-cards>
              <thead>
                <tr>
                  <RgHead label="#" />
                  <RgHead label={s.t("col_entry", "Entry no.")} />
                  <RgHead label={s.t("col_date", "Date")} />
                  <RgHead label={s.t("stp_col_customer", "Customer")} />
                  <RgHead label={s.t("col_container", "Container / truck no.")} />
                  <RgHead label={s.t("col_goods", "Goods name")} />
                  <RgHead numeric label={s.t("col_quantity", "Quantity")} />
                </tr>
              </thead>
              <tbody>
                {detail.sold.length === 0 ? (
                  <tr><td colSpan={7} className={cn(rgTd, "py-6 text-center text-slate-500")}>{s.t("stp_no_sold", "Nothing sold yet.")}</td></tr>
                ) : detail.sold.map((x, i) => (
                  <tr key={x.key}>
                    <td className={rgTd}>{i + 1}</td>
                    <td className={cn(rgTd, "whitespace-nowrap font-mono font-bold text-red-700")} dir="ltr">{x.entryNo}</td>
                    <td className={cn(rgTd, "whitespace-nowrap")} dir="ltr">{fmtDay(x.date)}</td>
                    <td className={cn(rgTd, "whitespace-nowrap")}>{dash(x.customer)}</td>
                    <td className={cn(rgTd, "whitespace-nowrap font-mono")} dir="ltr">{dash(x.container)}</td>
                    <td className={cn(rgTd, "whitespace-nowrap")}>{dash(x.goods)}</td>
                    <td className={cn(rgTd, rgNum)}><b className="text-red-700" dir="ltr">{fmtQty(x.qty)}</b><RgSub>{u}</RgSub></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </LotPanel>
        </div>
      </div>
    </div>,
    document.body,
  );
}
