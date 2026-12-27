"use client";

import type React from "react";

import { FileText, Package, Ship, X } from "lucide-react";
import { SavedText } from "@/components/i18n/saved-text";
import type { SupportedLanguage } from "@/lib/i18n/languages";
import type { TradeDocType } from "@/lib/reports/trade-documents";
import {
  collectPurchaseArrivalLines,
  type PsArrivalLineStatus,
  type PsContainerItem,
  type PsLotFlowFigure,
  type PsLotQuantityFlow,
  type PsPurchasedDetailItem,
  type PsPurchasedSoldAllocation,
  type PsSaleItem,
} from "@/lib/stock/ps-journal-model";

const fmtNum = (v: number, digits = 2) =>
  v.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });

const fmtQtyPlain = (qty: number, unit: string, minus = false) => {
  const formatted = Math.abs(qty).toLocaleString("en-US", { maximumFractionDigits: 2 });
  const prefix = minus && qty !== 0 ? "− " : "";
  return !unit || unit === "UNIT" ? `${prefix}${formatted}` : `${prefix}${formatted} ${unit}`;
};

export type LotDocActionKind = "primary_doc" | "packing_list" | "bill_of_loading";

export function PsContainersSubTable({
  containers,
  isMinus,
  tr,
}: {
  containers: PsContainerItem[];
  isMinus: boolean;
  tr: (key: string, fallback: string) => string;
}) {
  if (!containers || containers.length === 0) {
    return (
      <div className="px-4 py-2.5 text-xs text-slate-400">
        {tr("no_containers_recorded", "No container records attached to this loading.")}
      </div>
    );
  }
  return (
    <div className="bg-slate-50/90 px-4 py-3 dark:bg-slate-950/50">
      <table className="w-full border-collapse rounded-lg border border-slate-200 bg-white text-[11px] dark:border-slate-800 dark:bg-slate-900">
        <thead className="bg-slate-100 text-[10px] font-black uppercase text-slate-600 dark:bg-slate-800 dark:text-slate-300">
          <tr>
            <th className="w-10 border-b border-slate-200 px-2.5 py-1.5 text-start dark:border-slate-700">#</th>
            <th className="border-b border-slate-200 px-2.5 py-1.5 text-start dark:border-slate-700">
              {tr("lss_col_container", "Container")}
            </th>
            <th className="border-b border-slate-200 px-2.5 py-1.5 text-start dark:border-slate-700">
              {tr("lss_col_seal", "Seal")}
            </th>
            <th className="border-b border-slate-200 px-2.5 py-1.5 text-start dark:border-slate-700">
              {tr("col_size", "Size")}
            </th>
            <th className="border-b border-slate-200 px-2.5 py-1.5 text-end dark:border-slate-700">
              {isMinus ? tr("col_qty_out", "Qty out") : tr("lbl_qty", "Qty")}
            </th>
            <th className="border-b border-slate-200 px-2.5 py-1.5 text-end dark:border-slate-700">
              {tr("col_gross_net_kg", "Gross / Net Kg")}
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
          {containers.map((c, idx) => (
            <tr key={`${c.containerNo}-${idx}`}>
              <td className="px-2.5 py-1.5 font-mono text-slate-500" dir="ltr">
                {c.no || idx + 1}
              </td>
              <td className="px-2.5 py-1.5 font-mono font-bold text-slate-900 dark:text-slate-100" dir="ltr">
                {c.containerNo || "—"}
              </td>
              <td className="px-2.5 py-1.5 font-mono text-slate-600 dark:text-slate-300" dir="ltr">
                {c.seal || "—"}
              </td>
              <td className="px-2.5 py-1.5 font-mono text-slate-600 dark:text-slate-300" dir="ltr">
                {c.size || "—"}
              </td>
              <td
                className={`px-2.5 py-1.5 text-end font-mono font-black ${
                  isMinus ? "text-rose-700 dark:text-rose-300" : "text-emerald-700 dark:text-emerald-300"
                }`}
                dir="ltr"
              >
                {fmtQtyPlain(c.qty, c.unit, isMinus)}
              </td>
              <td className="px-2.5 py-1.5 text-end font-mono text-slate-700 dark:text-slate-300" dir="ltr">
                {fmtNum(c.grossKg)} / {fmtNum(c.netKg)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const fmtUnitQty = (map: Record<string, number>, minus = false) => {
  const entries = Object.entries(map).filter(([, v]) => Math.abs(v) > 1e-6);
  if (entries.length === 0) return "0";
  return entries
    .map(([u, v]) => {
      const neg = v < 0 || (minus && v !== 0);
      return `${neg ? "− " : ""}${fmtQtyPlain(Math.abs(v), u)}`;
    })
    .join(" · ");
};

const isZeroFigure = (f: PsLotFlowFigure) => Object.values(f.qty).every((v) => Math.abs(v) < 1e-6);
const isNegFigure = (f: PsLotFlowFigure) => Object.values(f.qty).some((v) => v < -1e-6);

const cellBorder = "border border-slate-300 dark:border-slate-700";

/** One row, five steps: Booked → Loaded → Received → With customers → Remaining. Grid lines, no nested cards. */
export function PsLotQuantityFlowStrip({
  flow,
  tr,
}: {
  flow: PsLotQuantityFlow;
  tr: (key: string, fallback: string) => string;
}) {
  const sub = (label: string, f: PsLotFlowFigure, tone = "text-slate-700 dark:text-slate-300", minus = false) => (
    <div className="flex items-baseline justify-between gap-2 text-[11px]">
      <span className="text-slate-500 dark:text-slate-400">{label}</span>
      <span className={`whitespace-nowrap text-end font-mono font-bold ${tone}`} dir="ltr">
        {fmtUnitQty(f.qty, minus)}
      </span>
    </div>
  );
  const steps: Array<{
    key: string;
    label: string;
    figure: PsLotFlowFigure;
    tone: string;
    minus?: boolean;
    eq?: string;
    rows: React.ReactNode;
  }> = [
    {
      key: "booked",
      label: tr("lr_booked", "Booked (purchased)"),
      figure: flow.booked,
      tone: "text-slate-950 dark:text-white",
      eq: tr("lr_eq_booked", "= Loaded + Not loaded"),
      rows: sub(tr("lr_not_loaded", "Not loaded yet"), flow.notLoaded, "text-amber-700 dark:text-amber-400"),
    },
    {
      key: "loaded",
      label: tr("lr_loaded", "Loaded so far"),
      figure: flow.loaded,
      tone: "text-slate-950 dark:text-white",
      eq: tr("lr_eq_loaded", "= Received + On the way"),
      rows: sub(tr("lr_on_the_way", "On the way"), flow.inTransit, "text-amber-700 dark:text-amber-400"),
    },
    {
      key: "received",
      label: tr("lr_received", "Received"),
      figure: flow.received,
      tone: "text-emerald-700 dark:text-emerald-300",
      rows: isZeroFigure(flow.lossAndTransfer)
        ? null
        : sub(tr("lr_loss_transfer", "Loss / transfer out"), flow.lossAndTransfer, "text-rose-700 dark:text-rose-400", true),
    },
    {
      key: "sold",
      label: tr("lr_with_customers", "With customers (sold)"),
      figure: flow.sold,
      tone: "text-rose-700 dark:text-rose-300",
      minus: true,
      rows: (
        <>
          {sub(tr("lr_delivered", "Delivered"), flow.soldByCustomerStage.delivered)}
          {sub(tr("lr_on_way_customer", "On the way to customer"), flow.soldByCustomerStage.on_way_to_customer)}
          {sub(tr("lr_not_dispatched", "Not dispatched yet"), flow.soldByCustomerStage.not_dispatched)}
          {isZeroFigure(flow.soldByCustomerStage.unknown) ? null : sub("—", flow.soldByCustomerStage.unknown)}
        </>
      ),
    },
    {
      key: "balance",
      label: tr("lr_balance", "Remaining (balance)"),
      figure: flow.balance,
      tone: isNegFigure(flow.balance) ? "text-rose-600 dark:text-rose-400" : "text-blue-800 dark:text-blue-300",
      eq: tr("lr_eq_balance", "= Received + On the way − Sold"),
      rows: (
        <>
          {sub(tr("lr_in_hand", "In hand"), flow.balanceInHand, isNegFigure(flow.balanceInHand) ? "text-rose-600" : undefined)}
          {sub(tr("lr_on_way_to_us", "On the way to us"), flow.balanceOnWay, "text-amber-700 dark:text-amber-400")}
          {isZeroFigure(flow.notLoaded)
            ? null
            : sub(tr("lr_plus_not_loaded", "+ Not loaded yet (with supplier)"), flow.notLoaded, "text-slate-500")}
        </>
      ),
    },
  ];

  return (
    <section
      data-testid="psj-compare-strip"
      className="overflow-hidden rounded-2xl border border-slate-300 bg-white shadow-xs dark:border-slate-700 dark:bg-slate-900"
    >
      <div className="border-b border-slate-300 bg-slate-100 px-4 py-2 text-[11px] font-black uppercase tracking-wider text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
        {tr("lr_flow_title", "Quantity flow of this lot")}
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5">
        {steps.map((st, idx) => (
          <div
            key={st.key}
            data-testid={`psj-flow-${st.key}`}
            className="space-y-1 border-b border-slate-300 p-3 sm:border-e lg:border-b-0 dark:border-slate-700"
          >
            <div className="flex items-center gap-1.5 text-[10.5px] font-black uppercase text-slate-500 dark:text-slate-400">
              <span className="font-mono text-slate-400" dir="ltr">{idx + 1}</span>
              <span>{st.label}</span>
            </div>
            <div className={`text-end font-mono text-base font-black ${st.tone}`} dir="ltr">
              {fmtUnitQty(st.figure.qty, st.minus)}
            </div>
            <div className="flex justify-between gap-2 text-[10.5px] text-slate-500" dir="ltr">
              <span>
                {tr("lr_gross_kg", "Gross kg")}: <span className="font-mono font-semibold">{fmtNum(st.figure.grossKg)}</span>
              </span>
              <span>
                {tr("lr_net_kg", "Net kg")}: <span className="font-mono font-semibold">{fmtNum(st.figure.netKg)}</span>
              </span>
            </div>
            {st.eq ? <div className="text-[10px] font-bold text-slate-400">{st.eq}</div> : null}
            <div className="space-y-0.5 border-t border-slate-200 pt-1 dark:border-slate-800">{st.rows}</div>
          </div>
        ))}
      </div>
    </section>
  );
}

const ARRIVAL_STATUS_TONE: Record<PsArrivalLineStatus, string> = {
  received: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300",
  partly_received: "bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300",
  on_the_way: "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300",
  not_loaded: "bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
  planned: "bg-violet-100 text-violet-800 dark:bg-violet-950/60 dark:text-violet-300",
};

export function arrivalStatusLabel(
  status: PsArrivalLineStatus,
  tr: (key: string, fallback: string) => string,
): string {
  switch (status) {
    case "received":
      return tr("lr_st_received", "Received");
    case "partly_received":
      return tr("lr_st_partly", "Partly received");
    case "on_the_way":
      return tr("lr_st_on_way_us", "On the way");
    case "not_loaded":
      return tr("lr_st_not_loaded", "Not loaded yet");
    default:
      return tr("lr_st_planned", "Planned — not loaded");
  }
}

/**
 * "How did this come to me" — a wide panel (was a small popup) listing every loading of this purchase entry inside the lot,
 * one row per container: loading no. + date, B/L no., container no., quantity, gross / net, loading place / date, receiving
 * place, received date and status.
 */
export function PsPurchaseEntryDetailModal({
  item,
  purchasedItems,
  lang,
  tr,
  onClose,
  onOpenSale,
  onOpenDocument,
  docBusyKey,
}: {
  item: PsPurchasedDetailItem | null;
  /** all purchased items of the lot — a purchase bill loaded on several B/Ls is split over several of them */
  purchasedItems?: PsPurchasedDetailItem[];
  lang: SupportedLanguage;
  tr: (key: string, fallback: string) => string;
  onClose: () => void;
  onOpenSale: (salesBillNo: string, salesOrderId: string | null) => void;
  onOpenDocument: (
    item: PsPurchasedDetailItem,
    action: LotDocActionKind,
    docType?: TradeDocType,
  ) => void;
  docBusyKey: string | null;
}) {
  if (!item) return null;
  const canOpenDoc = Boolean(item.purchaseBillId && item.sourceKind !== "opening_stock");
  const lines = collectPurchaseArrivalLines(purchasedItems && purchasedItems.length > 0 ? purchasedItems : [item], item);
  const sameBill = (purchasedItems ?? [item]).filter((p) =>
    item.purchaseBillId ? p.purchaseBillId === item.purchaseBillId && p.sourceKind === item.sourceKind : p.chunkId === item.chunkId,
  );
  const billItems = sameBill.length > 0 ? sameBill : [item];
  const bookedQty = billItems.reduce((n, p) => n + p.qty, 0);
  const bookedGross = billItems.reduce((n, p) => n + p.grossKg, 0);
  const bookedNet = billItems.reduce((n, p) => n + p.netKg, 0);
  const remainingQty = billItems.reduce((n, p) => n + p.remainingQty, 0);
  const sold = new Map<string, PsPurchasedSoldAllocation>();
  for (const p of billItems) {
    for (const a of p.soldAllocations) {
      const k = a.salesOrderId || a.salesBillNo || a.saleId;
      const prev = sold.get(k);
      if (prev) sold.set(k, { ...prev, qty: prev.qty + a.qty });
      else sold.set(k, { ...a });
    }
  }
  const soldList = [...sold.values()];
  const containerCount = lines.reduce((n, l) => n + (l.status === "planned" || l.status === "not_loaded" ? 0 : l.containers.length), 0);
  const loadingCount = lines.filter((l) => l.status !== "not_loaded").length;
  const hasLoaded = lines.some((l) => l.status !== "not_loaded" && l.status !== "planned");
  const unit = item.unit;
  const th = `${cellBorder} px-2.5 py-2 font-black`;
  const td = `${cellBorder} px-2.5 py-1.5 align-top`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-stretch justify-center bg-slate-900/60 p-2 backdrop-blur-xs sm:items-center sm:p-4"
      data-testid="psj-purchase-detail-modal"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        className="flex max-h-full w-full max-w-[1400px] flex-col overflow-hidden rounded-2xl border border-slate-300 bg-white shadow-2xl sm:max-h-[94vh] dark:border-slate-700 dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-300 bg-emerald-50 px-4 py-3 dark:border-emerald-900/60 dark:bg-emerald-950/40">
          <div className="min-w-0">
            <div className="text-[10.5px] font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
              {tr("lr_panel_title", "How did this come to me")}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-base font-black text-emerald-900 dark:text-emerald-200" dir="ltr">
                {item.entryRef}
              </span>
              <span className="text-xs font-bold text-emerald-700 dark:text-emerald-300">· {item.entryType}</span>
              <span className="rounded-full bg-emerald-600 px-2.5 py-0.5 font-mono text-[11px] font-black text-white" dir="ltr">
                {fmtQtyPlain(bookedQty, unit)}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-[36px] cursor-pointer items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <X className="h-3.5 w-3.5" />
            <span>{tr("btn_close", "Close")}</span>
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
          {/* Entry facts — one flat grid, no nested cards */}
          <dl className="grid grid-cols-1 border-s border-t border-slate-300 text-xs sm:grid-cols-2 lg:grid-cols-4 dark:border-slate-700">
            {[
              [tr("modal_purchase_account", "Purchase Account"), (
                <span key="pa">
                  <span className="font-mono" dir="ltr">{item.purchaseAccountNo || "—"}</span>{" "}
                  <SavedText value={item.purchaseAccountName} lang={lang} kind="name" fallback="—" />
                </span>
              )],
              [tr("col_supplier_shipper", "Supplier (shipper)"), <SavedText key="sp" value={item.supplierName} lang={lang} kind="name" fallback="—" />],
              [tr("col_goods_name", "Goods"), (
                <span key="g">
                  {item.goodsName}
                  {[item.brand !== "—" ? item.brand : "", item.size !== "—" ? item.size : "", item.origin !== "—" ? item.origin : ""]
                    .filter(Boolean)
                    .map((x) => ` · ${x}`)
                    .join("")}
                </span>
              )],
              [tr("lr_booked", "Booked (purchased)"), (
                <span key="b" className="font-mono" dir="ltr">
                  {fmtQtyPlain(bookedQty, unit)} · {tr("lr_gross_kg", "Gross kg")} {fmtNum(bookedGross)} · {tr("lr_net_kg", "Net kg")} {fmtNum(bookedNet)}
                </span>
              )],
              [tr("col_date", "Date"), <span key="d" className="font-mono" dir="ltr">{item.date || "—"}</span>],
              [tr("lr_sum_loadings", "Loadings"), <span key="l" className="font-mono" dir="ltr">{loadingCount}</span>],
              [tr("lr_sum_containers", "Containers"), <span key="c" className="font-mono" dir="ltr">{containerCount}</span>],
              [tr("lbl_remaining", "Remaining"), <span key="r" className="font-mono font-black text-blue-800 dark:text-blue-300" dir="ltr">{fmtQtyPlain(remainingQty, unit)}</span>],
            ].map(([label, value], i) => (
              <div key={i} className="border-b border-e border-slate-300 px-3 py-2 dark:border-slate-700">
                <dt className="text-[10px] font-black uppercase tracking-wider text-slate-500">{label}</dt>
                <dd className="mt-0.5 font-semibold text-slate-900 dark:text-slate-100">{value}</dd>
              </div>
            ))}
          </dl>

          {!hasLoaded ? (
            <p data-testid="psj-arrival-why-zero" className="border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
              {tr(
                "lr_why_zero",
                "No quantity of this purchase entry has been loaded yet — its loading record is still pending, so no container or B/L is attached. Containers appear here as soon as the loading is saved with a loaded quantity.",
              )}
            </p>
          ) : null}

          {/* Arrivals — one row per container */}
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1180px] border-collapse text-xs" data-testid="psj-arrival-lines">
              <thead className="bg-emerald-50 text-[10.5px] uppercase text-emerald-950 dark:bg-emerald-950/30 dark:text-emerald-200">
                <tr>
                  <th className={`${th} text-start`}>{tr("lr_col_loading", "Loading no. / date")}</th>
                  <th className={`${th} text-start`}>{tr("lr_col_bl", "B/L no.")}</th>
                  <th className={`${th} text-start`}>{tr("lr_col_container", "Container no.")}</th>
                  <th className={`${th} text-end`}>{tr("lr_col_qty", "Quantity")}</th>
                  <th className={`${th} text-end`}>{tr("lr_gross_kg", "Gross kg")}</th>
                  <th className={`${th} text-end`}>{tr("lr_net_kg", "Net kg")}</th>
                  <th className={`${th} text-start`}>{tr("lr_col_loading_place", "Loading place / date")}</th>
                  <th className={`${th} text-start`}>{tr("lr_col_receiving_place", "Receiving place")}</th>
                  <th className={`${th} text-start`}>{tr("lr_col_received_date", "Date it reached us")}</th>
                  <th className={`${th} text-start`}>{tr("col_status", "Status")}</th>
                </tr>
              </thead>
              <tbody>
                {lines.length === 0 ? (
                  <tr>
                    <td colSpan={10} className={`${td} p-5 text-center text-slate-400`}>
                      {tr("lr_no_lines", "No loading recorded for this purchase entry yet.")}
                    </td>
                  </tr>
                ) : (
                  lines.flatMap((l) => {
                    const cRows = l.containers.length > 0 ? l.containers : [null];
                    const span = cRows.length;
                    return cRows.map((c, ci) => (
                      <tr key={`${l.key}:${ci}`} data-testid="psj-arrival-row" className="hover:bg-emerald-50/30 dark:hover:bg-slate-800/40">
                        {ci === 0 ? (
                          <>
                            <td rowSpan={span} className={td}>
                              <div className="whitespace-nowrap font-mono font-bold text-slate-900 dark:text-slate-100" dir="ltr">
                                {l.loadingNo || "—"}
                              </div>
                              <div className="whitespace-nowrap font-mono text-[10.5px] text-slate-500" dir="ltr">{l.loadingDate || "—"}</div>
                            </td>
                            <td rowSpan={span} className={`${td} whitespace-nowrap font-mono font-bold`} dir="ltr">
                              {l.blNo || "—"}
                            </td>
                          </>
                        ) : null}
                        <td className={`${td} whitespace-nowrap font-mono font-bold text-slate-900 dark:text-slate-100`} dir="ltr">
                          {c ? c.containerNo || "—" : "—"}
                          {c && c.seal && c.seal !== "—" ? <div className="text-[10px] font-normal text-slate-500">{c.seal}</div> : null}
                        </td>
                        <td className={`${td} whitespace-nowrap text-end font-mono font-black text-emerald-700 dark:text-emerald-300`} dir="ltr">
                          {l.status === "planned" ? "—" : fmtQtyPlain(c && span > 1 ? c.qty : l.qty, l.unit)}
                        </td>
                        <td className={`${td} whitespace-nowrap text-end font-mono`} dir="ltr">
                          {l.status === "planned" ? "—" : fmtNum(c && span > 1 ? c.grossKg : l.grossKg)}
                        </td>
                        <td className={`${td} whitespace-nowrap text-end font-mono`} dir="ltr">
                          {l.status === "planned" ? "—" : fmtNum(c && span > 1 ? c.netKg : l.netKg)}
                        </td>
                        {ci === 0 ? (
                          <>
                            <td rowSpan={span} className={td}>
                              <div className="font-semibold">{l.loadingPlace || "—"}</div>
                              <div className="whitespace-nowrap font-mono text-[10.5px] text-slate-500" dir="ltr">{l.loadingDate || "—"}</div>
                            </td>
                            <td rowSpan={span} className={`${td} font-semibold`}>
                              {l.receivingPlace || l.warehouseName || "—"}
                            </td>
                            <td rowSpan={span} className={`${td} whitespace-nowrap font-mono`} dir="ltr">
                              {l.receivedDate || "—"}
                            </td>
                            <td rowSpan={span} className={td}>
                              <span className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-[10.5px] font-black ${ARRIVAL_STATUS_TONE[l.status]}`}>
                                {arrivalStatusLabel(l.status, tr)}
                              </span>
                              {l.status === "partly_received" || l.status === "on_the_way" ? (
                                <div className="mt-1 space-y-0.5 text-[10.5px]">
                                  {l.status === "partly_received" ? (
                                    <div className="whitespace-nowrap text-emerald-700" dir="ltr">
                                      {fmtQtyPlain(l.receivedQty, l.unit)} {tr("lr_received_qty", "received")}
                                    </div>
                                  ) : null}
                                  <div className="whitespace-nowrap text-amber-700" dir="ltr">
                                    {fmtQtyPlain(l.inTransitQty, l.unit)} {tr("lr_in_transit_qty", "on the way")}
                                  </div>
                                  {l.expectedArrivalDate ? (
                                    <div className="whitespace-nowrap text-slate-500">
                                      {tr("lr_st_expected", "Expected")} <span className="font-mono" dir="ltr">{l.expectedArrivalDate}</span>
                                    </div>
                                  ) : null}
                                </div>
                              ) : null}
                            </td>
                          </>
                        ) : null}
                      </tr>
                    ));
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Sold from this purchase */}
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] border-collapse text-xs">
              <thead className="bg-rose-50 text-[10.5px] uppercase text-rose-950 dark:bg-rose-950/30 dark:text-rose-200">
                <tr>
                  <th className={`${th} text-start`}>
                    {tr("modal_sold_from_purchase", "Sold From This Purchase")} ({soldList.length})
                  </th>
                  <th className={`${th} text-start`}>{tr("col_customer", "Customer")}</th>
                  <th className={`${th} text-end`}>{tr("col_qty_out", "Qty out")}</th>
                </tr>
              </thead>
              <tbody>
                {soldList.length === 0 ? (
                  <tr>
                    <td colSpan={3} className={`${td} text-center text-slate-400`}>
                      {tr("no_sold_items", "No sales recorded against this lot yet.")}
                    </td>
                  </tr>
                ) : (
                  soldList.map((sa) => (
                    <tr key={sa.saleId}>
                      <td className={td}>
                        <button
                          type="button"
                          onClick={() => onOpenSale(sa.salesBillNo, sa.salesOrderId)}
                          className="cursor-pointer font-mono font-black text-rose-700 underline decoration-dotted hover:text-rose-900 dark:text-rose-300"
                          dir="ltr"
                        >
                          {sa.salesBillNo}
                        </button>
                      </td>
                      <td className={td}>
                        <SavedText value={sa.customerName} lang={lang} kind="name" fallback="—" />
                      </td>
                      <td className={`${td} text-end font-mono font-black text-rose-700 dark:text-rose-300`} dir="ltr">
                        {fmtQtyPlain(sa.qty, sa.unit, true)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Document buttons */}
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-300 bg-slate-50 px-4 py-3 dark:border-slate-700 dark:bg-slate-950/50">
          <button
            type="button"
            disabled={!canOpenDoc || Boolean(docBusyKey)}
            onClick={() => onOpenDocument(item, "primary_doc", "purchase_order")}
            className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-3 text-xs font-bold text-emerald-800 hover:bg-emerald-50 disabled:opacity-50 dark:border-emerald-800 dark:bg-slate-900 dark:text-emerald-200"
          >
            <FileText className="h-3.5 w-3.5" />
            <span>{tr("doc_purchase_booking", "Purchase Booking")}</span>
          </button>
          <button
            type="button"
            disabled={!canOpenDoc || Boolean(docBusyKey)}
            onClick={() => onOpenDocument(item, "packing_list", "packing_list")}
            className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <Package className="h-3.5 w-3.5" />
            <span>{tr("doc_packing_list", "Packing list")}</span>
          </button>
          <button
            type="button"
            disabled={!canOpenDoc || Boolean(docBusyKey)}
            onClick={() => onOpenDocument(item, "bill_of_loading")}
            className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-lg border border-blue-300 bg-white px-3 text-xs font-bold text-blue-800 hover:bg-blue-50 disabled:opacity-50 dark:border-blue-800 dark:bg-slate-900 dark:text-blue-200"
          >
            <Ship className="h-3.5 w-3.5" />
            <span>{tr("doc_bill_of_loading", "Bill of Loading")}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

export function PsSalesEntryDetailModal({
  item,
  lang,
  tr,
  onClose,
  onOpenPurchase,
  onOpenDocument,
  docBusyKey,
}: {
  item: PsSaleItem | null;
  lang: SupportedLanguage;
  tr: (key: string, fallback: string) => string;
  onClose: () => void;
  onOpenPurchase: (purchaseBillId: string | null | undefined, purchaseNo: string | undefined) => void;
  onOpenDocument: (item: PsSaleItem, action: LotDocActionKind) => void;
  docBusyKey: string | null;
}) {
  if (!item) return null;
  const containers = item.containers ?? [];
  const canOpenDoc = Boolean(item.salesOrderId);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs"
      data-testid="psj-sale-detail-modal"
      onClick={onClose}
    >
      <div
        className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between border-b border-rose-200 bg-rose-50/80 px-5 py-3.5 dark:border-rose-900/60 dark:bg-rose-950/40">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="font-mono text-base font-black text-rose-900 dark:text-rose-200" dir="ltr">
              {item.salesBillNo}
            </span>
            <span className="text-xs font-bold text-rose-700 dark:text-rose-300">· {item.saleType}</span>
            <span
              className="rounded-full bg-rose-600 px-2.5 py-0.5 font-mono text-[11px] font-black text-white"
              dir="ltr"
            >
              {fmtQtyPlain(item.qty, item.unit, true)} {tr("lbl_out", "out")}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <X className="h-3.5 w-3.5" />
            <span>{tr("btn_close", "Close")}</span>
          </button>
        </div>

        {/* 3-Column Info Grid */}
        <div className="grid grid-cols-1 gap-4 border-b border-slate-200 p-5 text-xs sm:grid-cols-3 dark:border-slate-800">
          <div className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/40">
            <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">
              {tr("modal_customer_account", "Customer Account")}
            </div>
            <div>
              <span className="text-slate-500">{tr("lbl_customer_no", "Customer no.")}: </span>
              <span className="font-mono font-bold text-slate-900 dark:text-white" dir="ltr">
                {item.accountNo || "—"}
              </span>
            </div>
            <div>
              <span className="text-slate-500">{tr("lbl_name", "Name")}: </span>
              <span className="font-bold text-slate-900 dark:text-white">
                <SavedText value={item.accountName} lang={lang} kind="name" fallback="—" />
              </span>
            </div>
            <div>
              <span className="text-slate-500">{tr("col_notify_party", "Notify party")}: </span>
              <span className="font-semibold text-slate-800 dark:text-slate-200">
                <SavedText value={item.notifyParty || "—"} lang={lang} kind="name" fallback="—" />
              </span>
            </div>
          </div>

          <div className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/40">
            <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">
              {tr("modal_purchase_source", "Purchase (Source)")}
            </div>
            <div>
              <span className="text-slate-500">{tr("col_purchase_entry", "Purchase entry")}: </span>
              {item.linkedPurchaseNo ? (
                <button
                  type="button"
                  onClick={() => onOpenPurchase(item.linkedPurchaseBillId, item.linkedPurchaseNo)}
                  className="cursor-pointer font-mono font-black text-emerald-700 underline decoration-dotted hover:text-emerald-900 dark:text-emerald-300"
                  dir="ltr"
                >
                  {item.linkedPurchaseNo}
                </button>
              ) : (
                <span>—</span>
              )}
            </div>
            <div>
              <span className="text-slate-500">{tr("modal_purchase_account", "Purchase account")}: </span>
              <span className="font-mono font-semibold" dir="ltr">
                {item.linkedPurchaseAccountNo || "—"}
              </span>
            </div>
            <div>
              <span className="text-slate-500">{tr("lbl_supplier", "Supplier")}: </span>
              <span className="font-semibold">
                <SavedText value={item.linkedSupplierName || "—"} lang={lang} kind="name" fallback="—" />
              </span>
            </div>
          </div>

          <div className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/40">
            <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">
              {tr("modal_entry_info", "Entry")}
            </div>
            <div>
              <span className="text-slate-500">{tr("col_date", "Date")}: </span>
              <span className="font-mono font-bold" dir="ltr">
                {item.date || "—"}
              </span>
            </div>
            <div>
              <span className="text-slate-500">{tr("lbl_loading", "Loading")}: </span>
              <span className="font-mono font-bold" dir="ltr">
                {item.loadingNo || "—"}
              </span>
            </div>
            <div>
              <span className="text-slate-500">B/L: </span>
              <span className="font-mono font-bold" dir="ltr">
                {item.blNo || "—"}
              </span>
            </div>
            <div>
              <span className="text-slate-500">{tr("col_invoice_type", "Invoice type")}: </span>
              <span className="font-bold text-blue-700 dark:text-blue-300">
                {item.invoiceTypeName || tr("doc_invoice", "Sales Invoice")}
              </span>
            </div>
          </div>
        </div>

        {/* Containers in this loading */}
        <div className="border-b border-slate-200 dark:border-slate-800">
          <div className="px-5 pt-3.5 text-[11px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-300">
            {tr("modal_containers_in_loading", "Containers In This Loading")} ({containers.length})
          </div>
          <PsContainersSubTable containers={containers} isMinus={true} tr={tr} />
        </div>

        {/* Bottom Document Buttons */}
        <div className="flex flex-wrap items-center justify-end gap-2 bg-slate-50 px-5 py-3 dark:bg-slate-950/50">
          <button
            type="button"
            disabled={!canOpenDoc || Boolean(docBusyKey)}
            onClick={() => onOpenDocument(item, "primary_doc")}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-rose-300 bg-white px-3 py-1.5 text-xs font-bold text-rose-800 hover:bg-rose-50 disabled:opacity-50 dark:border-rose-800 dark:bg-slate-900 dark:text-rose-200"
          >
            <FileText className="h-3.5 w-3.5" />
            <span>{item.invoiceTypeName || tr("doc_invoice", "Invoice")}</span>
          </button>
          <button
            type="button"
            disabled={!canOpenDoc || Boolean(docBusyKey)}
            onClick={() => onOpenDocument(item, "packing_list")}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <Package className="h-3.5 w-3.5" />
            <span>{tr("doc_packing_list", "Packing list")}</span>
          </button>
          <button
            type="button"
            disabled={!canOpenDoc || Boolean(docBusyKey)}
            onClick={() => onOpenDocument(item, "bill_of_loading")}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-blue-300 bg-white px-3 py-1.5 text-xs font-bold text-blue-800 hover:bg-blue-50 disabled:opacity-50 dark:border-blue-800 dark:bg-slate-900 dark:text-blue-200"
          >
            <Ship className="h-3.5 w-3.5" />
            <span>{tr("doc_bill_of_loading", "Bill of Loading")}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
