"use client";

import type React from "react";

import { FileText, Package, Ship, X } from "lucide-react";
import { SavedText } from "@/components/i18n/saved-text";
import type { SupportedLanguage } from "@/lib/i18n/languages";
import type { TradeDocType } from "@/lib/reports/trade-documents";
import {
  collectPurchaseArrivalLines,
  localPurchaseLines,
  purchasesForSale,
  salesFromPurchase,
  sameBillItems,
  type PsArrivalLine,
  type PsArrivalLineStatus,
  type PsContainerItem,
  type PsLotFlowFigure,
  type PsLotQuantityFlow,
  type PsPurchasedDetailItem,
  type PsSaleCustomerStage,
  type PsSaleItem,
  type PsSaleSourceStage,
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

// ── shared labels (used by the lot report table and both panels) ──
export const SALE_SOURCE_TONE: Record<PsSaleSourceStage, string> = {
  available: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300",
  in_transit: "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300",
  booking: "bg-violet-100 text-violet-800 dark:bg-violet-950/60 dark:text-violet-300",
  unknown: "bg-slate-100 text-slate-600",
};
export const SALE_CUSTOMER_TONE: Record<PsSaleCustomerStage, string> = {
  delivered: "bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300",
  on_way_to_customer: "bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300",
  not_dispatched: "bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
  unknown: "bg-slate-100 text-slate-600",
};

type Tr = (key: string, fallback: string) => string;

export function saleSourceLabel(stage: PsSaleSourceStage, tr: Tr): string {
  if (stage === "available") return tr("lr_src_available", "Sold from available (warehouse / shop)");
  if (stage === "in_transit") return tr("lr_src_in_transit", "Sold while on the way (in transit)");
  if (stage === "booking") return tr("lr_src_booking", "Sold before loading (from booking)");
  return "—";
}

export function saleCustomerLabel(stage: PsSaleCustomerStage, tr: Tr): string {
  if (stage === "delivered") return tr("lr_st_delivered", "Delivered to customer");
  if (stage === "on_way_to_customer") return tr("lr_st_on_way_customer", "Sold — on the way to customer");
  if (stage === "not_dispatched") return tr("lr_st_not_dispatched", "Sold — not dispatched yet");
  return "—";
}

function deliveryTypeLabel(v: string | undefined, tr: Tr): string {
  const k = (v ?? "").trim().toLowerCase();
  if (!k) return "";
  if (k === "warehouse_transfer") return tr("lp_dt_warehouse_transfer", "Warehouse transfer");
  if (k === "customer_wh") return tr("lp_dt_customer_wh", "Customer's warehouse");
  if (k === "pickup" || k === "self_pickup") return tr("lp_dt_pickup", "Customer pick-up");
  if (k === "truck" || k === "by_truck") return tr("lp_dt_truck", "By truck");
  return v ?? "";
}

function lpStatusLabel(v: string, tr: Tr): string {
  const k = v.trim().toLowerCase();
  if (!k) return "—";
  if (k === "completed" || k === "confirmed") return tr("lr_st_in_warehouse", "In warehouse (confirmed)");
  if (k === "in_transit") return tr("lr_st_on_way_us", "On the way");
  if (k === "posted") return tr("lr_st_posted", "Posted");
  if (k === "pending") return tr("lr_st_pending", "Pending");
  return v;
}

/** The warehouse a sale went out from: its own chunk warehouse, else where its local purchase was confirmed into. */
export function saleFromWarehouse(sale: PsSaleItem, purchasedItems: PsPurchasedDetailItem[]): string {
  const own = (sale.warehouseName ?? "").trim();
  if (own && own !== "—") return own;
  for (const p of purchasesForSale(purchasedItems, sale)) {
    const wh = p.localPurchase?.intoWarehouses.find((m) => m.warehouseName)?.warehouseName;
    if (wh) return wh;
    if (p.warehouseName && p.warehouseName !== "—") return p.warehouseName;
  }
  return "";
}

const saleHasLoading = (si: PsSaleItem) => Boolean(si.loadingId) || (si.containers?.length ?? 0) > 0;

function noLoadingText(si: PsSaleItem, warehouse: string, tr: Tr): string {
  const wh = warehouse || "—";
  return si.customerStage === "delivered"
    ? `${tr("lr_delivered_from", "Delivered from")} ${wh} — ${tr("lr_no_loading", "no loading")}`
    : `${tr("lr_to_deliver_from", "To be delivered from")} ${wh} — ${tr("lr_no_loading", "no loading")}`;
}

const th = `${cellBorder} px-2.5 py-2 font-black`;
const td = `${cellBorder} px-2.5 py-1.5 align-top`;

/** One flat grid of facts (no nested cards). */
function FactsGrid({ items }: { items: Array<[string, React.ReactNode]> }) {
  return (
    <dl className="grid grid-cols-1 border-s border-t border-slate-300 text-xs sm:grid-cols-2 lg:grid-cols-4 dark:border-slate-700">
      {items.map(([label, value], i) => (
        <div key={i} className="border-b border-e border-slate-300 px-3 py-2 dark:border-slate-700">
          <dt className="text-[10px] font-black uppercase tracking-wider text-slate-500">{label}</dt>
          <dd className="mt-0.5 break-words font-semibold text-slate-900 dark:text-slate-100">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function SectionTitle({ children, tone = "text-slate-700 dark:text-slate-200" }: { children: React.ReactNode; tone?: string }) {
  return <h3 className={`text-[11px] font-black uppercase tracking-wider ${tone}`}>{children}</h3>;
}

function ShippedArrivalTable({ lines, tr }: { lines: PsArrivalLine[]; tr: Tr }) {
  return (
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
                <tr key={`${l.key}:${ci}`} data-testid="psj-arrival-row">
                  {ci === 0 ? (
                    <>
                      <td rowSpan={span} className={td}>
                        <div className="whitespace-nowrap font-mono font-bold" dir="ltr">{l.loadingNo || "—"}</div>
                        <div className="whitespace-nowrap font-mono text-[10.5px] text-slate-500" dir="ltr">{l.loadingDate || "—"}</div>
                      </td>
                      <td rowSpan={span} className={`${td} whitespace-nowrap font-mono font-bold`} dir="ltr">{l.blNo || "—"}</td>
                    </>
                  ) : null}
                  <td className={`${td} whitespace-nowrap font-mono font-bold`} dir="ltr">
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
                      <td rowSpan={span} className={`${td} font-semibold`}>{l.receivingPlace || l.warehouseName || "—"}</td>
                      <td rowSpan={span} className={`${td} whitespace-nowrap font-mono`} dir="ltr">{l.receivedDate || "—"}</td>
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
  );
}

function LocalPurchaseArrivalTable({ billItems, tr, lang }: { billItems: PsPurchasedDetailItem[]; tr: Tr; lang: SupportedLanguage }) {
  const lines = localPurchaseLines(billItems);
  const lp = billItems.find((p) => p.localPurchase)?.localPurchase;
  const first = billItems[0];
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[1080px] border-collapse text-xs" data-testid="psj-lp-arrival-lines">
        <thead className="bg-emerald-50 text-[10.5px] uppercase text-emerald-950 dark:bg-emerald-950/30 dark:text-emerald-200">
          <tr>
            <th className={`${th} text-start`}>{tr("lp_col_bill", "Bill no. / date")}</th>
            <th className={`${th} text-start`}>{tr("lp_col_seller", "Seller account")}</th>
            <th className={`${th} text-start`}>{tr("lp_col_transport", "Truck / transport")}</th>
            <th className={`${th} text-start`}>{tr("lp_col_into_wh", "Went into warehouse")}</th>
            <th className={`${th} text-start`}>{tr("lp_col_received", "Received / confirmed date")}</th>
            <th className={`${th} text-end`}>{tr("lr_col_qty", "Quantity")}</th>
            <th className={`${th} text-end`}>{tr("lr_gross_kg", "Gross kg")}</th>
            <th className={`${th} text-end`}>{tr("lr_net_kg", "Net kg")}</th>
            <th className={`${th} text-start`}>{tr("col_status", "Status")}</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((l, i) => (
            <tr key={l.key} data-testid="psj-arrival-row">
              {i === 0 ? (
                <>
                  <td rowSpan={lines.length} className={td}>
                    <div className="whitespace-nowrap font-mono font-bold" dir="ltr">{lp?.billNo || first.entryRef}</div>
                    {lp?.manualBillNo ? <div className="font-mono text-[10.5px] text-slate-500" dir="ltr">{lp.manualBillNo}</div> : null}
                    <div className="whitespace-nowrap font-mono text-[10.5px] text-slate-500" dir="ltr">{lp?.billDate || first.date || "—"}</div>
                  </td>
                  <td rowSpan={lines.length} className={td}>
                    {lp?.sellerAccountNo ? <div className="font-mono text-[11px] font-bold" dir="ltr">{lp.sellerAccountNo}</div> : null}
                    <div className="font-semibold">
                      <SavedText value={lp?.sellerAccountName || first.supplierName} lang={lang} kind="name" fallback="—" />
                    </div>
                  </td>
                </>
              ) : null}
              <td className={td}>
                <div className="whitespace-nowrap font-mono font-bold" dir="ltr">{l.truckNo || "—"}</div>
                {i === 0 && (lp?.shipmentType || lp?.driverName) ? (
                  <div className="text-[10.5px] text-slate-500">{[lp?.shipmentType, lp?.driverName].filter(Boolean).join(" · ")}</div>
                ) : null}
                {i === 0 && lp?.loadingDate ? (
                  <div className="whitespace-nowrap font-mono text-[10.5px] text-slate-500" dir="ltr">{lp.loadingDate}</div>
                ) : null}
              </td>
              <td className={td}>
                <div className="font-semibold">{l.warehouseName || "—"}</div>
                {l.transferNo ? <div className="font-mono text-[10.5px] text-slate-500" dir="ltr">{l.transferNo}</div> : null}
              </td>
              <td className={`${td} whitespace-nowrap font-mono`} dir="ltr">{l.date || "—"}</td>
              <td className={`${td} whitespace-nowrap text-end font-mono font-black text-emerald-700 dark:text-emerald-300`} dir="ltr">
                {fmtQtyPlain(l.qty, l.unit)}
              </td>
              <td className={`${td} whitespace-nowrap text-end font-mono`} dir="ltr">{fmtNum(l.grossKg)}</td>
              <td className={`${td} whitespace-nowrap text-end font-mono`} dir="ltr">{fmtNum(l.netKg)}</td>
              <td className={td}>
                <span className="inline-block whitespace-nowrap rounded-full bg-emerald-100 px-2 py-0.5 text-[10.5px] font-black text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                  {lpStatusLabel(l.status, tr)}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** "How did this come to me" lines for one purchase bill: Local Purchase facts, or loading / B/L / container lines. */
export function PsPurchaseArrivalSection({
  item,
  purchasedItems,
  tr,
  lang,
}: {
  item: PsPurchasedDetailItem;
  purchasedItems: PsPurchasedDetailItem[];
  tr: Tr;
  lang: SupportedLanguage;
}) {
  const billItems = sameBillItems(purchasedItems.length > 0 ? purchasedItems : [item], item);
  if (item.sourceKind === "local_purchase" || item.sourceKind === "opening_stock") {
    return <LocalPurchaseArrivalTable billItems={billItems} tr={tr} lang={lang} />;
  }
  const lines = collectPurchaseArrivalLines(purchasedItems.length > 0 ? purchasedItems : [item], item);
  const hasLoaded = lines.some((l) => l.status !== "not_loaded" && l.status !== "planned");
  return (
    <div className="space-y-2">
      {!hasLoaded ? (
        <p data-testid="psj-arrival-why-zero" className="border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
          {tr(
            "lr_why_zero",
            "No quantity of this purchase entry has been loaded yet — its loading record is still pending, so no container or B/L is attached. Containers appear here as soon as the loading is saved with a loaded quantity.",
          )}
        </p>
      ) : null}
      <ShippedArrivalTable lines={lines} tr={tr} />
    </div>
  );
}

function DocButtons({
  disabled,
  invoiceLabel,
  onDoc,
  tr,
  compact = false,
}: {
  disabled: boolean;
  invoiceLabel: string;
  onDoc: (action: LotDocActionKind) => void;
  tr: Tr;
  compact?: boolean;
}) {
  const base = compact
    ? "inline-flex min-h-[30px] cursor-pointer items-center gap-1 rounded-md border bg-white px-2 text-[11px] font-bold disabled:opacity-50 dark:bg-slate-900"
    : "inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-lg border bg-white px-3 text-xs font-bold disabled:opacity-50 dark:bg-slate-900";
  return (
    <div className="flex flex-wrap gap-1.5">
      <button type="button" disabled={disabled} onClick={() => onDoc("primary_doc")} className={`${base} border-rose-300 text-rose-800 hover:bg-rose-50 dark:border-rose-800 dark:text-rose-200`}>
        <FileText className="h-3.5 w-3.5" />
        <span>{invoiceLabel}</span>
      </button>
      <button type="button" disabled={disabled} onClick={() => onDoc("packing_list")} className={`${base} border-slate-300 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200`}>
        <Package className="h-3.5 w-3.5" />
        <span>{tr("doc_packing_list", "Packing list")}</span>
      </button>
      <button type="button" disabled={disabled} onClick={() => onDoc("bill_of_loading")} className={`${base} border-blue-300 text-blue-800 hover:bg-blue-50 dark:border-blue-800 dark:text-blue-200`}>
        <Ship className="h-3.5 w-3.5" />
        <span>{tr("doc_bill_of_loading", "Bill of Loading")}</span>
      </button>
    </div>
  );
}

/** Full "Sold from this purchase" table. */
function SoldLinesTable({
  sales,
  purchasedItems,
  tr,
  lang,
  onOpenSale,
  onOpenSaleDocument,
  docBusyKey,
}: {
  sales: PsSaleItem[];
  purchasedItems: PsPurchasedDetailItem[];
  tr: Tr;
  lang: SupportedLanguage;
  onOpenSale: (salesBillNo: string, salesOrderId: string | null) => void;
  onOpenSaleDocument?: (item: PsSaleItem, action: LotDocActionKind) => void;
  docBusyKey: string | null;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[1500px] border-collapse text-xs" data-testid="psj-sold-from-purchase">
        <thead className="bg-rose-50 text-[10.5px] uppercase text-rose-950 dark:bg-rose-950/30 dark:text-rose-200">
          <tr>
            <th className={`${th} text-start`}>{tr("lp_col_sale_entry", "Sale entry / date")}</th>
            <th className={`${th} text-start`}>{tr("lr_col_taken_from", "Taken from (stock)")}</th>
            <th className={`${th} text-start`}>{tr("lr_col_sold_by", "Sold by (branch / shop)")}</th>
            <th className={`${th} text-start`}>{tr("col_customer", "Customer")}</th>
            <th className={`${th} text-start`}>{tr("col_notify_party", "Notify party")}</th>
            <th className={`${th} text-start`}>{tr("lp_col_loading_delivery", "Loading / B/L or delivery")}</th>
            <th className={`${th} text-end`}>{tr("col_qty_out", "Qty out")}</th>
            <th className={`${th} text-end`}>{tr("lr_gross_kg", "Gross kg")}</th>
            <th className={`${th} text-end`}>{tr("lr_net_kg", "Net kg")}</th>
            <th className={`${th} text-start`}>{tr("col_invoice_type", "Invoice type")}</th>
            <th className={`${th} text-start`}>{tr("col_status", "Status")}</th>
            <th className={`${th} text-start`}>{tr("col_documents", "Documents")}</th>
          </tr>
        </thead>
        <tbody>
          {sales.length === 0 ? (
            <tr>
              <td colSpan={12} className={`${td} text-center text-slate-400`}>
                {tr("no_sold_items", "No sales recorded against this lot yet.")}
              </td>
            </tr>
          ) : (
            sales.map((si) => {
              const wh = saleFromWarehouse(si, purchasedItems);
              return (
                <tr key={si.id} data-testid="psj-sold-from-purchase-row">
                  <td className={td}>
                    <button
                      type="button"
                      onClick={() => onOpenSale(si.salesBillNo, si.salesOrderId)}
                      className="cursor-pointer whitespace-nowrap font-mono font-black text-rose-700 underline decoration-dotted hover:text-rose-900 dark:text-rose-300"
                      dir="ltr"
                    >
                      {si.salesBillNo}
                    </button>
                    <div className="whitespace-nowrap font-mono text-[10.5px] text-slate-500" dir="ltr">{si.date || "—"}</div>
                  </td>
                  <td className={td}>
                    {si.sourceStage && si.sourceStage !== "unknown" ? (
                      <span className={`inline-block rounded-full px-2 py-0.5 text-[10.5px] font-black ${SALE_SOURCE_TONE[si.sourceStage]}`}>
                        {saleSourceLabel(si.sourceStage, tr)}
                      </span>
                    ) : (
                      "—"
                    )}
                    {si.sourceStage === "available" && wh ? <div className="mt-0.5 text-[10.5px] font-semibold">{wh}</div> : null}
                  </td>
                  <td className={`${td} font-semibold`}>{si.soldByBranch || "—"}</td>
                  <td className={td}>
                    {si.accountNo && si.accountNo !== "—" ? <div className="font-mono text-[11px] font-bold" dir="ltr">{si.accountNo}</div> : null}
                    <div className="font-semibold"><SavedText value={si.accountName} lang={lang} kind="name" fallback="—" /></div>
                  </td>
                  <td className={td}><SavedText value={si.notifyParty || "—"} lang={lang} kind="name" fallback="—" /></td>
                  <td className={td}>
                    {saleHasLoading(si) ? (
                      <>
                        <div className="whitespace-nowrap font-mono font-bold" dir="ltr">{si.loadingNo || "—"}</div>
                        {si.blNo ? <div className="whitespace-nowrap font-mono text-[10.5px]" dir="ltr">{si.blNo}</div> : null}
                        {(si.containers?.length ?? 0) > 0 ? (
                          <div className="text-[10.5px] text-slate-500">
                            <span dir="ltr">{si.containers!.length}</span> {tr("lss_containers", "containers")}
                          </div>
                        ) : null}
                      </>
                    ) : (
                      <span className="font-semibold">{noLoadingText(si, wh, tr)}</span>
                    )}
                  </td>
                  <td className={`${td} whitespace-nowrap text-end font-mono font-black text-rose-700 dark:text-rose-300`} dir="ltr">
                    {fmtQtyPlain(si.qty, si.unit, true)}
                  </td>
                  <td className={`${td} whitespace-nowrap text-end font-mono`} dir="ltr">{fmtNum(si.grossKg)}</td>
                  <td className={`${td} whitespace-nowrap text-end font-mono`} dir="ltr">{fmtNum(si.netKg)}</td>
                  <td className={`${td} font-semibold`}>{si.invoiceTypeName || tr("doc_invoice", "Sales Invoice")}</td>
                  <td className={td}>
                    {si.customerStage && si.customerStage !== "unknown" ? (
                      <span className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-black ${SALE_CUSTOMER_TONE[si.customerStage]}`}>
                        {saleCustomerLabel(si.customerStage, tr)}
                      </span>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className={td}>
                    <DocButtons
                      compact
                      disabled={!si.salesOrderId || !onOpenSaleDocument || Boolean(docBusyKey)}
                      invoiceLabel={si.invoiceTypeName || tr("doc_invoice", "Invoice")}
                      onDoc={(a) => onOpenSaleDocument?.(si, a)}
                      tr={tr}
                    />
                  </td>
                </tr>
              );
            })
          )}
        </tbody>
      </table>
    </div>
  );
}

function PanelShell({
  testId,
  tone,
  kicker,
  title,
  sub,
  badge,
  onClose,
  tr,
  children,
  footer,
}: {
  testId: string;
  tone: "emerald" | "rose";
  kicker: string;
  title: string;
  sub: string;
  badge: string;
  onClose: () => void;
  tr: Tr;
  children: React.ReactNode;
  footer: React.ReactNode;
}) {
  const head =
    tone === "emerald"
      ? "border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200"
      : "border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200";
  return (
    <div
      className="fixed inset-0 z-50 flex items-stretch justify-center bg-slate-900/60 p-2 backdrop-blur-xs sm:items-center sm:p-4"
      data-testid={testId}
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        className="flex max-h-full w-full max-w-[1500px] flex-col overflow-hidden rounded-2xl border border-slate-300 bg-white shadow-2xl sm:max-h-[94vh] dark:border-slate-700 dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className={`flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3 ${head}`}>
          <div className="min-w-0">
            <div className="text-[10.5px] font-black uppercase tracking-wider opacity-80">{kicker}</div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-base font-black" dir="ltr">{title}</span>
              <span className="text-xs font-bold opacity-80">· {sub}</span>
              <span className={`rounded-full px-2.5 py-0.5 font-mono text-[11px] font-black text-white ${tone === "emerald" ? "bg-emerald-600" : "bg-rose-600"}`} dir="ltr">
                {badge}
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
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">{children}</div>
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-300 bg-slate-50 px-4 py-3 dark:border-slate-700 dark:bg-slate-950/50">
          {footer}
        </div>
      </div>
    </div>
  );
}

/**
 * "How did this come to me" — wide panel: entry facts, how the goods arrived (Local Purchase facts, or one row per container
 * with loading / B/L) and the full "Sold from this purchase" table.
 */
export function PsPurchaseEntryDetailModal({
  item,
  purchasedItems,
  soldItems,
  lang,
  tr,
  onClose,
  onOpenSale,
  onOpenDocument,
  onOpenSaleDocument,
  docBusyKey,
}: {
  item: PsPurchasedDetailItem | null;
  purchasedItems?: PsPurchasedDetailItem[];
  soldItems?: PsSaleItem[];
  lang: SupportedLanguage;
  tr: Tr;
  onClose: () => void;
  onOpenSale: (salesBillNo: string, salesOrderId: string | null) => void;
  onOpenDocument: (item: PsPurchasedDetailItem, action: LotDocActionKind, docType?: TradeDocType) => void;
  onOpenSaleDocument?: (item: PsSaleItem, action: LotDocActionKind) => void;
  docBusyKey: string | null;
}) {
  if (!item) return null;
  const all = purchasedItems && purchasedItems.length > 0 ? purchasedItems : [item];
  const billItems = sameBillItems(all, item);
  const isLocal = item.sourceKind === "local_purchase" || item.sourceKind === "opening_stock";
  const lp = billItems.find((p) => p.localPurchase)?.localPurchase;
  const canOpenDoc = Boolean(item.purchaseBillId && item.sourceKind !== "opening_stock");
  const bookedQty = billItems.reduce((n, p) => n + p.qty, 0);
  const bookedGross = billItems.reduce((n, p) => n + p.grossKg, 0);
  const bookedNet = billItems.reduce((n, p) => n + p.netKg, 0);
  const remainingQty = billItems.reduce((n, p) => n + p.remainingQty, 0);
  const unit = item.unit;

  // full sale rows when the lot carries them, else the bare allocations
  let sales = salesFromPurchase(soldItems ?? [], billItems);
  if (sales.length === 0) {
    const seen = new Set<string>();
    const bare: PsSaleItem[] = [];
    for (const p of billItems) {
      for (const a of p.soldAllocations) {
        const k = a.salesOrderId || a.salesBillNo || a.saleId;
        if (seen.has(k)) continue;
        seen.add(k);
        bare.push({
          id: a.saleId, salesOrderId: a.salesOrderId, salesBillNo: a.salesBillNo, manualBillNo: "", saleType: "", date: null,
          accountNo: a.customerNo ?? "", accountName: a.customerName, blNo: "", containerNo: "", goodsName: item.goodsName,
          brand: "", size: "", origin: "", unit: a.unit, qty: a.qty, grossKg: 0, netKg: 0,
        });
      }
    }
    sales = bare;
  }

  const lines = isLocal ? [] : collectPurchaseArrivalLines(all, item);
  const containerCount = lines.reduce((n, l) => n + (l.status === "planned" || l.status === "not_loaded" ? 0 : l.containers.length), 0);
  const loadingCount = lines.filter((l) => l.status !== "not_loaded").length;

  const facts: Array<[string, React.ReactNode]> = isLocal
    ? [
        [tr("lp_col_bill", "Bill no. / date"), (
          <span key="b" className="font-mono" dir="ltr">{[lp?.billNo || item.entryRef, lp?.manualBillNo, lp?.billDate || item.date].filter(Boolean).join(" · ")}</span>
        )],
        [tr("lp_col_seller", "Seller account"), (
          <span key="s">
            {lp?.sellerAccountNo ? <span className="font-mono" dir="ltr">{lp.sellerAccountNo} </span> : null}
            <SavedText value={lp?.sellerAccountName || item.supplierName} lang={lang} kind="name" fallback="—" />
          </span>
        )],
        [tr("modal_purchase_account", "Purchase Account"), (
          <span key="pa">
            <span className="font-mono" dir="ltr">{lp?.purchaseAccountNo || item.purchaseAccountNo || "—"}</span>{" "}
            <SavedText value={lp?.purchaseAccountName || item.purchaseAccountName} lang={lang} kind="name" fallback="—" />
          </span>
        )],
        [tr("lp_col_into_wh", "Went into warehouse"), (
          <span key="w">{[...new Set((lp?.intoWarehouses ?? []).map((m) => m.warehouseName).filter(Boolean))].join(" · ") || (item.warehouseName && item.warehouseName !== "—" ? item.warehouseName : "—")}</span>
        )],
        [tr("lp_col_received", "Received / confirmed date"), <span key="r" className="font-mono" dir="ltr">{lp?.receivedDate || "—"}</span>],
        [tr("lp_col_transport", "Truck / transport"), (
          <span key="t">{[lp?.truckNo, lp?.shipmentType, lp?.driverName].filter(Boolean).join(" · ") || "—"}</span>
        )],
        [tr("lr_booked", "Booked (purchased)"), (
          <span key="q" className="font-mono" dir="ltr">
            {fmtQtyPlain(bookedQty, unit)} · {tr("lr_gross_kg", "Gross kg")} {fmtNum(bookedGross)} · {tr("lr_net_kg", "Net kg")} {fmtNum(bookedNet)}
          </span>
        )],
        [tr("lbl_remaining", "Remaining"), <span key="rem" className="font-mono font-black text-blue-800 dark:text-blue-300" dir="ltr">{fmtQtyPlain(remainingQty, unit)}</span>],
      ]
    : [
        [tr("modal_purchase_account", "Purchase Account"), (
          <span key="pa">
            <span className="font-mono" dir="ltr">{item.purchaseAccountNo || "—"}</span>{" "}
            <SavedText value={item.purchaseAccountName} lang={lang} kind="name" fallback="—" />
          </span>
        )],
        [tr("col_supplier_shipper", "Supplier (shipper)"), <SavedText key="sp" value={item.supplierName} lang={lang} kind="name" fallback="—" />],
        [tr("col_goods_name", "Goods"), <span key="g">{[item.goodsName, item.brand, item.size, item.origin].filter((x) => x && x !== "—").join(" · ")}</span>],
        [tr("lr_booked", "Booked (purchased)"), (
          <span key="q" className="font-mono" dir="ltr">
            {fmtQtyPlain(bookedQty, unit)} · {tr("lr_gross_kg", "Gross kg")} {fmtNum(bookedGross)} · {tr("lr_net_kg", "Net kg")} {fmtNum(bookedNet)}
          </span>
        )],
        [tr("col_date", "Date"), <span key="d" className="font-mono" dir="ltr">{item.date || "—"}</span>],
        [tr("lr_sum_loadings", "Loadings"), <span key="l" className="font-mono" dir="ltr">{loadingCount}</span>],
        [tr("lr_sum_containers", "Containers"), <span key="c" className="font-mono" dir="ltr">{containerCount}</span>],
        [tr("lbl_remaining", "Remaining"), <span key="rem" className="font-mono font-black text-blue-800 dark:text-blue-300" dir="ltr">{fmtQtyPlain(remainingQty, unit)}</span>],
      ];
  if (isLocal) facts.splice(3, 0, [tr("col_goods_name", "Goods"), <span key="g">{[item.goodsName, item.brand, item.size, item.origin].filter((x) => x && x !== "—").join(" · ")}</span>]);

  return (
    <PanelShell
      testId="psj-purchase-detail-modal"
      tone="emerald"
      kicker={tr("lr_panel_title", "How did this come to me")}
      title={item.entryRef}
      sub={item.entryType}
      badge={fmtQtyPlain(bookedQty, unit)}
      onClose={onClose}
      tr={tr}
      footer={
        <>
          <button
            type="button"
            disabled={!canOpenDoc || Boolean(docBusyKey)}
            onClick={() => onOpenDocument(item, "primary_doc", "purchase_order")}
            className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-3 text-xs font-bold text-emerald-800 hover:bg-emerald-50 disabled:opacity-50 dark:border-emerald-800 dark:bg-slate-900 dark:text-emerald-200"
          >
            <FileText className="h-3.5 w-3.5" />
            <span>{isLocal ? tr("doc_local_purchase", "Local Purchase bill") : tr("doc_purchase_booking", "Purchase Booking")}</span>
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
        </>
      }
    >
      <FactsGrid items={facts} />
      <SectionTitle tone="text-emerald-800 dark:text-emerald-300">
        {isLocal ? tr("lp_how_bought", "How it was bought (local purchase)") : tr("lp_how_arrived", "How it arrived (loadings)")}
      </SectionTitle>
      <PsPurchaseArrivalSection item={item} purchasedItems={all} tr={tr} lang={lang} />
      <SectionTitle tone="text-rose-800 dark:text-rose-300">
        {tr("modal_sold_from_purchase", "Sold From This Purchase")} (<span dir="ltr">{sales.length}</span>)
      </SectionTitle>
      <SoldLinesTable
        sales={sales}
        purchasedItems={all}
        tr={tr}
        lang={lang}
        onOpenSale={onOpenSale}
        onOpenSaleDocument={onOpenSaleDocument}
        docBusyKey={docBusyKey}
      />
    </PanelShell>
  );
}

/**
 * "How was this sold" — wide panel: full sale facts, its loading / delivery, and "Where this stock came from" (the purchase
 * entries it was taken from, with the same arrival lines as the purchase panel).
 */
export function PsSalesEntryDetailModal({
  item,
  purchasedItems,
  lang,
  tr,
  onClose,
  onOpenPurchase,
  onOpenDocument,
  docBusyKey,
}: {
  item: PsSaleItem | null;
  purchasedItems?: PsPurchasedDetailItem[];
  lang: SupportedLanguage;
  tr: Tr;
  onClose: () => void;
  onOpenPurchase: (purchaseBillId: string | null | undefined, purchaseNo: string | undefined) => void;
  onOpenDocument: (item: PsSaleItem, action: LotDocActionKind) => void;
  docBusyKey: string | null;
}) {
  if (!item) return null;
  const all = purchasedItems ?? [];
  const wh = saleFromWarehouse(item, all);
  const sources = purchasesForSale(all, item);
  const containers = item.containers ?? [];
  const hasLoading = saleHasLoading(item);
  const facts: Array<[string, React.ReactNode]> = [
    [tr("col_sales_entry", "Sale entry"), (
      <span key="e" className="font-mono" dir="ltr">{[item.salesBillNo, item.manualBillNo].filter(Boolean).join(" · ")}</span>
    )],
    [tr("col_date", "Date"), <span key="d" className="font-mono" dir="ltr">{item.date || "—"}</span>],
    [tr("col_invoice_type", "Invoice type"), <span key="i">{item.invoiceTypeName || tr("doc_invoice", "Sales Invoice")}</span>],
    [tr("col_customer", "Customer"), (
      <span key="c">
        {item.accountNo && item.accountNo !== "—" ? <span className="font-mono" dir="ltr">{item.accountNo} </span> : null}
        <SavedText value={item.accountName} lang={lang} kind="name" fallback="—" />
        {item.customerAddress ? <span className="block text-[10.5px] font-normal text-slate-500">{item.customerAddress}</span> : null}
      </span>
    )],
    [tr("col_notify_party", "Notify party"), <SavedText key="n" value={item.notifyParty || "—"} lang={lang} kind="name" fallback="—" />],
    [tr("lr_col_sold_by", "Sold by (branch / shop)"), <span key="b">{item.soldByBranch || "—"}</span>],
    [tr("lr_col_taken_from", "Taken from (stock)"), (
      <span key="t">
        {item.sourceStage && item.sourceStage !== "unknown" ? saleSourceLabel(item.sourceStage, tr) : "—"}
        {wh ? <span className="block text-[10.5px] text-slate-600 dark:text-slate-300">{wh}</span> : null}
      </span>
    )],
    [tr("col_status", "Status"), (
      <span key="s">
        {item.customerStage && item.customerStage !== "unknown" ? (
          <span className={`inline-block rounded-full px-2 py-0.5 text-[10.5px] font-black ${SALE_CUSTOMER_TONE[item.customerStage]}`}>
            {saleCustomerLabel(item.customerStage, tr)}
          </span>
        ) : (
          "—"
        )}
      </span>
    )],
    [tr("lp_delivery", "Delivery"), (
      <span key="dl">
        {[deliveryTypeLabel(item.deliveryType, tr), deliveryTypeLabel(item.deliverTo, tr)].filter(Boolean).join(" · ") || "—"}
        {item.deliveryDate ? <span className="block font-mono text-[10.5px] text-slate-500" dir="ltr">{item.deliveryDate}</span> : null}
      </span>
    )],
    [tr("col_qty_out", "Qty out"), <span key="q" className="font-mono font-black text-rose-700 dark:text-rose-300" dir="ltr">{fmtQtyPlain(item.qty, item.unit, true)}</span>],
    [tr("lr_gross_kg", "Gross kg"), <span key="g" className="font-mono" dir="ltr">{fmtNum(item.grossKg)}</span>],
    [tr("lr_net_kg", "Net kg"), <span key="nt" className="font-mono" dir="ltr">{fmtNum(item.netKg)}</span>],
  ];

  return (
    <PanelShell
      testId="psj-sale-detail-modal"
      tone="rose"
      kicker={tr("lp_sale_panel_title", "How was this sold")}
      title={item.salesBillNo}
      sub={item.saleType}
      badge={fmtQtyPlain(item.qty, item.unit, true)}
      onClose={onClose}
      tr={tr}
      footer={
        <DocButtons
          disabled={!item.salesOrderId || Boolean(docBusyKey)}
          invoiceLabel={item.invoiceTypeName || tr("doc_invoice", "Sales Invoice")}
          onDoc={(a) => onOpenDocument(item, a)}
          tr={tr}
        />
      }
    >
      <FactsGrid items={facts} />

      <SectionTitle tone="text-rose-800 dark:text-rose-300">{tr("lp_sale_loading", "Loading / delivery")}</SectionTitle>
      {hasLoading ? (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[860px] border-collapse text-xs" data-testid="psj-sale-loading-lines">
            <thead className="bg-rose-50 text-[10.5px] uppercase text-rose-950 dark:bg-rose-950/30 dark:text-rose-200">
              <tr>
                <th className={`${th} text-start`}>{tr("lr_col_loading", "Loading no. / date")}</th>
                <th className={`${th} text-start`}>{tr("lr_col_bl", "B/L no.")}</th>
                <th className={`${th} text-start`}>{tr("lp_col_container_truck", "Container / truck no.")}</th>
                <th className={`${th} text-end`}>{tr("col_qty_out", "Qty out")}</th>
                <th className={`${th} text-end`}>{tr("lr_gross_kg", "Gross kg")}</th>
                <th className={`${th} text-end`}>{tr("lr_net_kg", "Net kg")}</th>
                <th className={`${th} text-start`}>{tr("psj_loaded_from_wh", "Loaded from warehouse")}</th>
              </tr>
            </thead>
            <tbody>
              {(containers.length > 0 ? containers : [null]).map((c, ci, arr) => (
                <tr key={ci}>
                  {ci === 0 ? (
                    <>
                      <td rowSpan={arr.length} className={td}>
                        <div className="whitespace-nowrap font-mono font-bold" dir="ltr">{item.loadingNo || "—"}</div>
                        <div className="whitespace-nowrap font-mono text-[10.5px] text-slate-500" dir="ltr">{item.date || "—"}</div>
                      </td>
                      <td rowSpan={arr.length} className={`${td} whitespace-nowrap font-mono`} dir="ltr">{item.blNo || "—"}</td>
                    </>
                  ) : null}
                  <td className={`${td} whitespace-nowrap font-mono font-bold`} dir="ltr">{c ? c.containerNo : item.containerNo || "—"}</td>
                  <td className={`${td} whitespace-nowrap text-end font-mono font-black text-rose-700`} dir="ltr">{fmtQtyPlain(c ? c.qty : item.qty, c ? c.unit : item.unit, true)}</td>
                  <td className={`${td} whitespace-nowrap text-end font-mono`} dir="ltr">{fmtNum(c ? c.grossKg : item.grossKg)}</td>
                  <td className={`${td} whitespace-nowrap text-end font-mono`} dir="ltr">{fmtNum(c ? c.netKg : item.netKg)}</td>
                  {ci === 0 ? <td rowSpan={arr.length} className={`${td} font-semibold`}>{wh || "—"}</td> : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p data-testid="psj-sale-no-loading" className="border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800 dark:border-slate-700 dark:bg-slate-950/40 dark:text-slate-200">
          {noLoadingText(item, wh, tr)}
        </p>
      )}

      <SectionTitle tone="text-emerald-800 dark:text-emerald-300">{tr("lp_where_came_from", "Where this stock came from")}</SectionTitle>
      {sources.length === 0 ? (
        <p className="border border-slate-300 px-3 py-2 text-xs text-slate-500 dark:border-slate-700">
          {tr("lp_no_source", "This sale is not linked to a purchase entry of this lot.")}
        </p>
      ) : (
        sources.map((p) => (
          <div key={p.chunkId} className="space-y-1.5" data-testid="psj-sale-source-purchase">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <button
                type="button"
                onClick={() => onOpenPurchase(p.purchaseBillId, p.purchaseBillNo)}
                className="cursor-pointer font-mono font-black text-emerald-700 underline decoration-dotted hover:text-emerald-950 dark:text-emerald-300"
                dir="ltr"
              >
                {p.entryRef}
              </button>
              <span className="font-semibold text-slate-600 dark:text-slate-300">· {p.entryType}</span>
            </div>
            <PsPurchaseArrivalSection item={p} purchasedItems={all} tr={tr} lang={lang} />
          </div>
        ))
      )}
    </PanelShell>
  );
}
