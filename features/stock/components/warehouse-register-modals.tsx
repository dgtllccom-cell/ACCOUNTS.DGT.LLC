"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  DollarSign,
  FileCode2,
  FileText,
  Loader2,
  MoreVertical,
  Printer,
  RotateCcw,
  Save,
  Settings2,
  X,
} from "lucide-react";
import { apiFetch, apiGet } from "@/lib/api/client";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { formatWarehouseLotTotals, type WarehouseLotUnitTotal } from "@/lib/stock/warehouse-register-display";
import { openUniversalPrintReport } from "@/lib/reports/universal-print-engine";
import {
  DEFAULT_WAREHOUSE_INVOICE_TEMPLATE,
  WAREHOUSE_INVOICE_PLACEHOLDERS,
  formatMonthLabel,
  renderWarehouseInvoiceHtml,
  type LoadingTraceability,
  type MonthlyChargeBreakdown,
  type ReceiptTraceability,
  type WarehouseChargesSummary,
  type WarehouseInvoiceTemplateData,
  type WarehousePaymentInput,
  type WarehouseRateConfig,
} from "@/lib/stock/warehouse-charges";

const fmtNum = (n: number, digits = 2) =>
  (Number.isFinite(n) ? n : 0).toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });

const fmtQty = (n: number) =>
  (Number.isFinite(n) ? n : 0).toLocaleString("en-US", { maximumFractionDigits: 3 });

export type WarehouseDetailApiPayload = {
  role: string;
  warehouse: {
    warehouse_id: string;
    account_id?: string | null;
    linked_ledger_id?: string | null;
    account_name?: string;
    account_no: string;
    warehouse_name: string;
    warehouse_type: string;
    full_address: string | null;
    contact_number: string | null;
    status: string;
    owner_name: string | null;
    warehouse_code: string | null;
    country_name: string;
    main_branch_name: string;
    city_branch_name: string;
    capacity?: string;
    currency?: string;
  };
  summary: {
    totalIn: number;
    totalOut: number;
    remaining: number;
    reserved: number;
    available: number;
    productCount: number;
    lastMovement: string | null;
    lotTotalsByUnit?: WarehouseLotUnitTotal[];
    grossWeightKg?: number | null;
    netWeightKg?: number | null;
  };
  movements: Array<{
    id: string;
    movement_type: string;
    movement_date: string;
    quantity: number;
    reference_no: string | null;
    purchase_bill_no: string | null;
    unit: string | null;
    notes: string | null;
    goods_name: string;
    variation_name: string;
    lot_no?: string;
    container_or_truck?: string;
    seal_no?: string;
    gross_kg?: number;
    net_kg?: number;
    party_name?: string;
    created_by_name: string;
    warehouse_direction?: "in" | "out" | "none" | null;
    created_at: string;
  }>;
  chargesSummary?: WarehouseChargesSummary | null;
  traceability?: {
    receipts: Record<string, ReceiptTraceability>;
    loadings: Record<string, LoadingTraceability>;
  };
};

type SelectedMovementView =
  | { kind: "receipt"; id: string; fallbackRow?: WarehouseDetailApiPayload["movements"][number] }
  | { kind: "loading"; id: string; fallbackRow?: WarehouseDetailApiPayload["movements"][number] };

export function printSlipDocument(title: string, htmlBody: string, dir: "ltr" | "rtl") {
  const win = window.open("", "_blank", "width=900,height=720");
  if (!win) {
    window.print();
    return;
  }
  win.document.write(`<!DOCTYPE html><html dir="${dir}"><head><meta charset="utf-8" /><title>${title}</title>
  <style>
    @page { size: A4 portrait; margin: 12mm; }
    body { font-family: system-ui, -apple-system, 'Segoe UI', sans-serif; color: #0f172a; margin: 0; padding: 18px; font-size: 11px; }
    h1 { margin: 0 0 6px; font-size: 16px; }
    .meta { color: #475569; margin-bottom: 12px; font-size: 10.5px; }
    table { width: 100%; border-collapse: collapse; margin: 10px 0; }
    th { background: #0f172a; color: #fff; text-align: start; padding: 6px 8px; border: 1px solid #0f172a; font-size: 10px; }
    td { padding: 6px 8px; border: 1px solid #cbd5e1; }
    .num { text-align: end; font-family: ui-monospace, monospace; }
    .sigs { display: grid; grid-template-columns: repeat(3, 1fr); gap: 24px; margin-top: 34px; }
    .sig { border-top: 1px solid #94a3b8; padding-top: 5px; text-align: center; font-size: 10px; color: #475569; }
    @media print { body { padding: 0; } }
  </style></head><body>${htmlBody}</body></html>`);
  win.document.close();
  win.focus();
  setTimeout(() => win.print(), 180);
}

/**
 * Second modal rendered on top of WarehouseDetailWindowModal (Part B §3 & Row 3-dot menu).
 * Shows Goods Receipt detail (with loadings out & "Left of this receipt") OR Loading Out detail (with link back to receipt).
 */
export function WarehouseMovementDetailModal({
  selected,
  detail,
  dir,
  lang,
  onSelectReceipt,
  onSelectLoading,
  onClose,
}: {
  selected: SelectedMovementView | null;
  detail: WarehouseDetailApiPayload;
  dir: "ltr" | "rtl";
  lang?: string;
  tr?: (key: string, fallback: string) => string;
  onSelectReceipt: (receiptId: string) => void;
  onSelectLoading: (loadingId: string) => void;
  onClose: () => void;
}) {
  const s = useErpScreen("war", lang);
  const tr = s.t;
  if (!selected) return null;

  const w = detail.warehouse;
  const receipts = detail.traceability?.receipts ?? {};
  const loadings = detail.traceability?.loadings ?? {};

  const printCurrentSlip = () => {
    if (selected.kind === "receipt") {
      const rec = receipts[selected.id];
      const cameIn = rec?.cameIn ?? Number(selected.fallbackRow?.quantity ?? 0);
      const wentOut = rec?.wentOut ?? 0;
      const balance = rec?.balance ?? cameIn;
      const doc = rec?.entryRef ?? selected.fallbackRow?.purchase_bill_no ?? "—";
      const truck = rec?.containerOrTruck ?? selected.fallbackRow?.container_or_truck ?? "—";
      const goods = rec?.goodsName ?? selected.fallbackRow?.goods_name ?? "—";
      const dt = rec?.date ?? String(selected.fallbackRow?.movement_date ?? "").slice(0, 16);
      const rowsHtml = (rec?.allocations ?? [])
        .map(
          (a) =>
            `<tr><td>${a.date}</td><td dir="ltr">${a.wentOutIn}</td><td>${a.soldTo}</td><td dir="ltr">${a.document}</td><td class="num">${fmtQty(a.qtyOut)}</td><td class="num">${fmtQty(a.leftAfter)}</td></tr>`
        )
        .join("");

      printSlipDocument(
        `GOODS RECEIPT - ${w.warehouse_name}`,
        `<h1>${tr("wh_goods_receipt", "GOODS RECEIPT")}</h1>
         <div class="meta">${w.warehouse_name} (${w.account_no}) · ${goods} · ${doc}</div>
         <table>
           <thead><tr><th>${tr("col_date", "DATE · TIME")}</th><th>${tr("wh_container_truck", "CONTAINER / TRUCK")}</th><th>${tr("wh_doc_entry", "DOCUMENT / ENTRY")}</th><th class="num">${tr("wh_came_in", "CAME IN")}</th><th class="num">${tr("wh_went_out", "WENT OUT")}</th><th class="num">${tr("wh_balance_receipt", "BALANCE OF THIS RECEIPT")}</th></tr></thead>
           <tbody><tr><td dir="ltr">${dt}</td><td dir="ltr">${truck}</td><td dir="ltr">${doc}</td><td class="num">${fmtQty(cameIn)}</td><td class="num">${fmtQty(wentOut)}</td><td class="num"><strong>${fmtQty(balance)}</strong></td></tr></tbody>
         </table>
         ${rowsHtml ? `<table><thead><tr><th>${tr("col_date", "DATE · TIME")}</th><th>${tr("wh_went_out_in", "WENT OUT IN")}</th><th>${tr("wh_sold_to", "SOLD TO")}</th><th>${tr("wh_document", "DOCUMENT")}</th><th class="num">${tr("wh_out", "OUT")}</th><th class="num">${tr("wh_left_receipt", "LEFT OF THIS RECEIPT")}</th></tr></thead><tbody>${rowsHtml}</tbody></table>` : ""}
         <div class="sigs">
           <div class="sig">${tr("sig_prepared", "Prepared by")}</div>
           <div class="sig">${tr("sig_checked", "Checked by")}</div>
           <div class="sig">${tr("sig_keeper", "Warehouse keeper")}</div>
         </div>`,
        dir
      );
      return;
    }

    const ld = loadings[selected.id];
    const qtyOut = ld?.qtyOut ?? Number(selected.fallbackRow?.quantity ?? 0);
    const truck = ld?.containerOrTruck ?? selected.fallbackRow?.container_or_truck ?? "—";
    const doc = ld?.document ?? selected.fallbackRow?.purchase_bill_no ?? "—";
    const soldTo = ld?.soldTo ?? selected.fallbackRow?.party_name ?? "—";
    const goods = selected.fallbackRow?.goods_name ?? "—";
    const dt = ld?.date ?? String(selected.fallbackRow?.movement_date ?? "").slice(0, 16);

    printSlipDocument(
      `GOODS LOADING SLIP - ${w.warehouse_name}`,
      `<h1>${tr("wh_loading_slip", "GOODS LOADING SLIP")}</h1>
       <div class="meta">${w.warehouse_name} (${w.account_no}) · ${goods} · ${doc}</div>
       <table>
         <thead><tr><th>${tr("col_date", "DATE · TIME")}</th><th>${tr("wh_container_truck", "CONTAINER / TRUCK")}</th><th>${tr("wh_document", "DOCUMENT")}</th><th>${tr("wh_sold_to", "SOLD TO")}</th><th class="num">${tr("wh_out", "OUT")}</th></tr></thead>
         <tbody><tr><td dir="ltr">${dt}</td><td dir="ltr">${truck}</td><td dir="ltr">${doc}</td><td>${soldTo}</td><td class="num"><strong>${fmtQty(qtyOut)}</strong></td></tr></tbody>
       </table>
       <div class="sigs">
         <div class="sig">${tr("sig_prepared", "Prepared by")}</div>
         <div class="sig">${tr("sig_checked", "Checked by")}</div>
         <div class="sig">${tr("sig_keeper", "Warehouse keeper")}</div>
       </div>`,
      dir
    );
  };

  const rec = selected.kind === "receipt" ? receipts[selected.id] : undefined;
  const ld = selected.kind === "loading" ? loadings[selected.id] : undefined;
  const row = selected.fallbackRow;
  const cameIn = rec?.cameIn ?? Number(row?.quantity ?? 0);
  const wentOut = rec?.wentOut ?? 0;
  const balance = rec?.balance ?? cameIn;
  const outPct = cameIn > 0 ? Math.min(100, Math.round((wentOut / cameIn) * 100)) : 0;

  return (
    <div
      dir={dir}
      data-testid="wh-movement-detail-modal"
      className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/60 sm:p-4"
      onClick={onClose}
    >
      <div
        className="flex h-full w-full flex-col overflow-hidden bg-white shadow-2xl sm:h-auto sm:max-h-[90vh] sm:max-w-4xl sm:rounded-2xl sm:border sm:border-slate-200 dark:bg-slate-900 dark:sm:border-slate-700"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-5 py-3.5 dark:border-slate-800 dark:bg-slate-800/70">
          <div>
            <div className="text-[11px] font-semibold text-slate-500">
              {w.warehouse_name} · {selected.kind === "receipt" ? tr("wh_receipt_detail", "Receipt detail") : tr("wh_loading_detail", "Loading detail")}
            </div>
            <h3 className="font-mono text-base font-black text-slate-950 dark:text-white" dir="ltr">
              {selected.kind === "receipt"
                ? `${tr("wh_goods_in", "Goods in")} · ${rec?.date ?? String(row?.movement_date ?? "").slice(0, 16)}`
                : `${tr("wh_loaded_out", "Loaded out")} · ${ld?.date ?? String(row?.movement_date ?? "").slice(0, 16)}`}
            </h3>
            <div className="mt-0.5 text-[11px] text-slate-500" dir="ltr">
              {selected.kind === "receipt"
                ? `${rec?.containerOrTruck ?? row?.container_or_truck ?? "—"} · ${row?.seal_no ? `seal ${row.seal_no} · ` : ""}${rec?.entryRef ?? row?.purchase_bill_no ?? "—"}`
                : `${ld?.containerOrTruck ?? row?.container_or_truck ?? "—"} · ${ld?.document ?? row?.purchase_bill_no ?? "—"}`}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={printCurrentSlip}
              className="inline-flex min-h-[44px] sm:min-h-[34px] cursor-pointer items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <Printer className="h-3.5 w-3.5" aria-hidden />
              <span>{tr("btn_print", "Print")}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="inline-flex min-h-[44px] sm:min-h-[34px] cursor-pointer items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <X className="h-3.5 w-3.5" aria-hidden />
              <span>{tr("btn_close", "Close")}</span>
            </button>
          </div>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {selected.kind === "receipt" ? (
            <>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 dark:border-emerald-900/50 dark:bg-emerald-950/30">
                  <div className="text-[10px] font-black uppercase text-emerald-800 dark:text-emerald-300">
                    {tr("wh_came_in", "CAME IN")}
                  </div>
                  <div className="mt-1 font-mono text-xl font-black text-emerald-900 dark:text-emerald-200" dir="ltr">
                    {fmtQty(cameIn)} {row?.unit || ""}
                  </div>
                </div>
                <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-3 dark:border-rose-900/50 dark:bg-rose-950/30">
                  <div className="text-[10px] font-black uppercase text-rose-800 dark:text-rose-300">
                    {tr("wh_went_out", "WENT OUT")}
                  </div>
                  <div className="mt-1 font-mono text-xl font-black text-rose-800 dark:text-rose-200" dir="ltr">
                    {fmtQty(wentOut)} {row?.unit || ""}
                  </div>
                </div>
                <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-3 dark:border-blue-900/50 dark:bg-blue-950/30">
                  <div className="text-[10px] font-black uppercase text-blue-800 dark:text-blue-300">
                    {tr("wh_balance_receipt", "BALANCE OF THIS RECEIPT")}
                  </div>
                  <div className="mt-1 font-mono text-xl font-black text-blue-900 dark:text-blue-200" dir="ltr">
                    {balance === 0 ? "NIL" : `${fmtQty(balance)} ${row?.unit || ""}`}
                  </div>
                </div>
              </div>

              <div>
                <div className="mb-1.5 text-[11px] font-black uppercase tracking-wider text-slate-500">
                  {tr("wh_when_went_out", "WHEN IT WENT OUT")} ({rec?.allocations.length ?? 0} {tr("lbl_loadings", "loadings")})
                </div>
                <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700">
                  <table className="w-full min-w-[680px] border-collapse text-xs">
                    <thead className="bg-slate-100 text-[10px] font-black uppercase text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                      <tr>
                        <th className="border-b px-3 py-2 text-start">{tr("col_date", "DATE · TIME")}</th>
                        <th className="border-b px-3 py-2 text-start">{tr("wh_went_out_in", "WENT OUT IN")}</th>
                        <th className="border-b px-3 py-2 text-start">{tr("wh_sold_to", "SOLD TO")}</th>
                        <th className="border-b px-3 py-2 text-start">{tr("wh_document", "DOCUMENT")}</th>
                        <th className="border-b px-3 py-2 text-start">{tr("col_status", "STATUS")}</th>
                        <th className="border-b px-3 py-2 text-end">{tr("wh_out", "OUT")}</th>
                        <th className="border-b px-3 py-2 text-end">{tr("wh_left_receipt", "LEFT OF THIS RECEIPT")}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      <tr className="bg-emerald-50/40 dark:bg-emerald-950/20">
                        <td className="px-3 py-2 font-mono" dir="ltr">{rec?.date ?? String(row?.movement_date ?? "").slice(0, 16)}</td>
                        <td className="px-3 py-2 font-mono" dir="ltr">{rec?.containerOrTruck ?? row?.container_or_truck ?? "—"}</td>
                        <td className="px-3 py-2">{tr("wh_received_supplier", "Received from supplier")}</td>
                        <td className="px-3 py-2 font-mono font-bold text-blue-700" dir="ltr">{rec?.entryRef ?? row?.purchase_bill_no ?? "—"}</td>
                        <td className="px-3 py-2">
                          <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-black text-emerald-800">
                            {tr("st_received", "RECEIVED")}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-end font-mono font-bold text-emerald-700" dir="ltr">
                          IN {fmtQty(cameIn)}
                        </td>
                        <td className="px-3 py-2 text-end font-mono font-bold" dir="ltr">
                          {fmtQty(cameIn)}
                        </td>
                      </tr>
                      {(rec?.allocations ?? []).map((a) => (
                        <tr
                          key={a.loadingId}
                          onClick={() => onSelectLoading(a.loadingId)}
                          className="cursor-pointer hover:bg-blue-50/40 dark:hover:bg-slate-800/60"
                        >
                          <td className="px-3 py-2 font-mono" dir="ltr">{a.date}</td>
                          <td className="px-3 py-2 font-mono font-bold text-slate-900 dark:text-slate-100" dir="ltr">{a.wentOutIn}</td>
                          <td className="px-3 py-2">{a.soldTo}</td>
                          <td className="px-3 py-2 font-mono font-bold text-blue-700 underline decoration-dotted" dir="ltr">{a.document}</td>
                          <td className="px-3 py-2">
                            <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-black text-blue-800">{a.status}</span>
                          </td>
                          <td className="px-3 py-2 text-end font-mono font-bold text-rose-700" dir="ltr">− {fmtQty(a.qtyOut)}</td>
                          <td className="px-3 py-2 text-end font-mono font-bold" dir="ltr">{fmtQty(a.leftAfter)}</td>
                        </tr>
                      ))}
                      {(rec?.allocations ?? []).length === 0 && (
                        <tr>
                          <td colSpan={7} className="px-3 py-3 text-center text-slate-400">
                            {tr("wh_nothing_out", "Nothing has gone out of this receipt yet.")}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/50">
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-emerald-500/20">
                  <div className="h-full bg-amber-500 transition-all" style={{ width: `${outPct}%` }} />
                </div>
                <div className="text-end font-mono text-xs font-bold text-slate-700 dark:text-slate-300" dir="ltr">
                  Out {fmtQty(wentOut)} · Still in warehouse {balance === 0 ? "NIL" : fmtQty(balance)}
                </div>
              </div>
            </>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-3 dark:border-rose-900/50 dark:bg-rose-950/30">
                  <div className="text-[10px] font-black uppercase text-rose-800">{tr("wh_qty_loaded_out", "QUANTITY LOADED OUT")}</div>
                  <div className="mt-1 font-mono text-xl font-black text-rose-900" dir="ltr">
                    {fmtQty(ld?.qtyOut ?? Number(row?.quantity ?? 0))} {row?.unit || ""}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-800/50">
                  <div className="text-[10px] font-black uppercase text-slate-500">{tr("wh_sold_to", "SOLD TO")}</div>
                  <div className="mt-1 text-sm font-black text-slate-900 dark:text-white">{ld?.soldTo ?? row?.party_name ?? "—"}</div>
                </div>
                <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-3 dark:border-blue-900/50 dark:bg-blue-950/30">
                  <div className="text-[10px] font-black uppercase text-blue-800">{tr("wh_container_truck", "TRUCK / CONTAINER")}</div>
                  <div className="mt-1 font-mono text-base font-black text-blue-900 dark:text-blue-200" dir="ltr">
                    {ld?.containerOrTruck ?? row?.container_or_truck ?? "—"}
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-700">
                <div className="mb-2 text-[11px] font-black uppercase text-slate-500">
                  {tr("wh_taken_from_receipt", "TAKEN FROM RECEIPT")}
                </div>
                {(ld?.receiptLinks ?? []).length === 0 ? (
                  <p className="text-xs text-slate-500">{tr("wh_no_linked_receipt", "No linked incoming receipt found on this movement.")}</p>
                ) : (
                  <div className="space-y-2">
                    {ld!.receiptLinks.map((lnk) => (
                      <div
                        key={lnk.receiptId}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-700 dark:bg-slate-800/50"
                      >
                        <div>
                          <div className="font-mono font-black text-slate-900 dark:text-white" dir="ltr">
                            {lnk.entryRef} · {lnk.containerOrTruck}
                          </div>
                          <div className="text-slate-500" dir="ltr">
                            {lnk.date} · {tr("wh_taken", "Taken")}: {fmtQty(lnk.takenQty)} · {tr("wh_left_receipt", "Left")}: {fmtQty(lnk.leftOfReceipt)}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => onSelectReceipt(lnk.receiptId)}
                          className="inline-flex min-h-[44px] sm:min-h-[32px] cursor-pointer items-center gap-1.5 rounded-lg bg-blue-700 px-3 text-xs font-black text-white hover:bg-blue-800"
                        >
                          <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
                          <span>{tr("wh_back_to_receipt", "Back to receipt")}</span>
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * Editable HTML Template + Invoice A4 Preview/Print Modal (Part C & Part D).
 */
export function WarehouseInvoicePreviewModal({
  open,
  invoice,
  warehouse,
  lang,
  onClose,
}: {
  open: boolean;
  invoice: {
    invoice_no: string;
    billing_month: string;
    created_at?: string;
    currency: string;
    goods_name?: string | null;
    lot_no?: string | null;
    closing_qty: number;
    unit?: string | null;
    bill_to_name?: string | null;
    bill_to_account?: string | null;
    total_amount: number;
    paid_amount: number;
    due_amount: number;
    lines_json?: WarehouseInvoiceTemplateData["lines"];
    movements_json?: WarehouseInvoiceTemplateData["movements"];
  } | null;
  warehouse: {
    warehouse_name: string;
    warehouse_full_name?: string;
    warehouse_account_no?: string;
    warehouse_branch?: string;
    logo_url?: string;
  };
  lang: string;
  tr?: (key: string, fallback: string) => string;
  onClose: () => void;
}) {
  const s = useErpScreen("war", lang);
  const tr = s.t;
  const [templateHtml, setTemplateHtml] = useState(DEFAULT_WAREHOUSE_INVOICE_TEMPLATE);
  const [editorOpen, setEditorOpen] = useState(false);
  const [draftHtml, setDraftHtml] = useState(DEFAULT_WAREHOUSE_INVOICE_TEMPLATE);
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState("");

  useEffect(() => {
    if (!open) return;
    apiGet<{ htmlTemplate: string }>("/api/erp/stock/warehouse-invoice-template")
      .then((res) => {
        if (res?.htmlTemplate) {
          setTemplateHtml(res.htmlTemplate);
          setDraftHtml(res.htmlTemplate);
        }
      })
      .catch(() => {});
  }, [open]);

  const renderedHtml = useMemo(() => {
    if (!invoice) return "";
    const data: WarehouseInvoiceTemplateData = {
      logo: warehouse.logo_url || "LOGO",
      warehouse_name: warehouse.warehouse_name,
      warehouse_full_name: warehouse.warehouse_full_name || warehouse.warehouse_name,
      warehouse_account_no: warehouse.warehouse_account_no || "—",
      warehouse_branch: warehouse.warehouse_branch || "—",
      invoice_no: invoice.invoice_no,
      invoice_date: invoice.created_at ? String(invoice.created_at).slice(0, 10) : new Date().toISOString().slice(0, 10),
      invoice_month: formatMonthLabel(invoice.billing_month),
      bill_to_name: invoice.bill_to_name || "DAMAAN GENERAL TRADING L.L.C",
      bill_to_account: invoice.bill_to_account || warehouse.warehouse_account_no || "—",
      goods_name: invoice.goods_name || "—",
      lot_no: invoice.lot_no || "—",
      closing_qty: fmtQty(Number(invoice.closing_qty || 0)),
      unit: invoice.unit || "BOX",
      currency: invoice.currency || "AED",
      total: fmtNum(Number(invoice.total_amount || 0)),
      paid: fmtNum(Number(invoice.paid_amount || 0)),
      amount_due: fmtNum(Number(invoice.due_amount || 0)),
      prepared_by: "",
      checked_by: "",
      keeper: "",
      lines: Array.isArray(invoice.lines_json) ? invoice.lines_json : [],
      movements: Array.isArray(invoice.movements_json) ? invoice.movements_json : [],
    };
    return renderWarehouseInvoiceHtml(templateHtml, data, lang);
  }, [invoice, warehouse, templateHtml, lang]);

  if (!open || !invoice) return null;

  const handlePrint = () => {
    const win = window.open("", "_blank", "width=900,height=720");
    if (!win) return;
    win.document.write(renderedHtml);
    win.document.close();
    win.focus();
    setTimeout(() => win.print(), 200);
  };

  const handleSaveTemplate = async (resetDefault = false) => {
    setSaving(true);
    setSaveMsg("");
    try {
      const res = await apiFetch<{ htmlTemplate: string }>("/api/erp/stock/warehouse-invoice-template", {
        method: "PUT",
        body: JSON.stringify({ htmlTemplate: draftHtml, resetDefault }),
      });
      setTemplateHtml(res.htmlTemplate);
      setDraftHtml(res.htmlTemplate);
      setSaveMsg(resetDefault ? tr("tpl_reset_ok", "Reset to default template.") : tr("tpl_saved", "Template saved."));
      setEditorOpen(false);
    } catch (e: unknown) {
      setSaveMsg(e instanceof Error ? e.message : tr("err_save", "Save failed"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      data-testid="wh-invoice-preview-modal"
      className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/70 sm:p-4"
      onClick={onClose}
    >
      <div
        className="flex h-full w-full flex-col overflow-hidden bg-white shadow-2xl sm:h-[92vh] sm:max-w-5xl sm:rounded-2xl sm:border sm:border-slate-200 dark:bg-slate-900 dark:sm:border-slate-700"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-5 py-3 dark:border-slate-800 dark:bg-slate-800/70">
          <div className="flex items-center gap-2">
            <span className="font-mono text-sm font-black text-slate-900 dark:text-white" dir="ltr">
              {tr("wh_invoice_lbl", "Invoice")} {invoice.invoice_no} · {formatMonthLabel(invoice.billing_month)}
            </span>
            <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-black text-emerald-800">
              {tr("wh_generated", "GENERATED")}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setEditorOpen((v) => !v)}
              className="inline-flex min-h-[44px] sm:min-h-[34px] cursor-pointer items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <FileCode2 className="h-3.5 w-3.5" aria-hidden />
              <span>{tr("wh_edit_template", "Edit HTML Template")}</span>
            </button>
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex min-h-[44px] sm:min-h-[34px] cursor-pointer items-center gap-1.5 rounded-xl bg-blue-900 px-3.5 text-xs font-black text-white hover:bg-blue-950"
            >
              <Printer className="h-3.5 w-3.5" aria-hidden />
              <span>{tr("wh_print_pdf", "Print / Save PDF")}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="inline-flex min-h-[44px] sm:min-h-[34px] cursor-pointer items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <X className="h-3.5 w-3.5" aria-hidden />
              <span>{tr("btn_close", "Close")}</span>
            </button>
          </div>
        </div>

        {saveMsg && (
          <div className="border-b border-blue-200 bg-blue-50 px-5 py-2 text-xs font-bold text-blue-800">
            {saveMsg}
          </div>
        )}

        {editorOpen ? (
          <div className="flex flex-1 flex-col gap-3 overflow-y-auto p-5">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-[11px] text-slate-600 dark:border-slate-700 dark:bg-slate-800/50 dark:text-slate-300">
              <div className="font-black text-slate-900 dark:text-white">
                {tr("wh_tpl_placeholders", "Supported Template Placeholders (Part D)")}
              </div>
              <div className="mt-1 font-mono text-[10px]" dir="ltr">
                {WAREHOUSE_INVOICE_PLACEHOLDERS.join(" · ")}
              </div>
            </div>
            <textarea
              value={draftHtml}
              onChange={(e) => setDraftHtml(e.target.value)}
              dir="ltr"
              className="min-h-[340px] flex-1 rounded-xl border border-slate-300 bg-white p-3 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSaveTemplate(true)}
                className="inline-flex min-h-[44px] sm:min-h-[34px] cursor-pointer items-center gap-1.5 rounded-xl border border-slate-300 px-3 text-xs font-bold text-slate-700 hover:bg-slate-100"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden />
                <span>{tr("btn_reset_default", "Reset Default")}</span>
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSaveTemplate(false)}
                className="inline-flex min-h-[44px] sm:min-h-[34px] cursor-pointer items-center gap-1.5 rounded-xl bg-teal-800 px-4 text-xs font-black text-white hover:bg-teal-900 disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" aria-hidden />
                <span>{saving ? tr("lbl_saving", "Saving...") : tr("btn_save_template", "Save Template")}</span>
              </button>
            </div>
          </div>
        ) : (
          <iframe
            title={`Invoice ${invoice.invoice_no}`}
            srcDoc={renderedHtml}
            className="h-full min-h-[520px] w-full flex-1 bg-slate-100"
          />
        )}
      </div>
    </div>
  );
}

/**
 * Warehouse Monthly Charges & Invoice Modal (Part C).
 */
export function WarehouseMonthlyChargesModal({
  open,
  warehouseId,
  lotKey = "",
  dateFrom,
  dateTo,
  dir,
  lang,
  initialAction,
  onClose,
  onInvoiceChanged,
}: {
  open: boolean;
  warehouseId: string;
  lotKey?: string;
  dateFrom?: string;
  dateTo?: string;
  dir: "ltr" | "rtl";
  lang: string;
  tr?: (key: string, fallback: string) => string;
  initialAction?: "generate_current" | "print_current" | null;
  onClose: () => void;
  onInvoiceChanged?: () => void;
}) {
  const s = useErpScreen("war", lang);
  const tr = s.t;
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [bundle, setBundle] = useState<{
    warehouse: any;
    rates: WarehouseRateConfig & { capacity: string };
    summary: WarehouseChargesSummary;
    payments: WarehousePaymentInput[];
    invoices: any[];
  } | null>(null);
  const [rateEditorOpen, setRateEditorOpen] = useState(false);
  const [rateDraft, setRateDraft] = useState({
    currency: "AED",
    storageRatePerUnitMonth: "0",
    goodsInRate: "0",
    goodsOutRate: "0",
    freeDays: "0",
    capacity: "",
  });
  const [savingRates, setSavingRates] = useState(false);
  const [generatingMonth, setGeneratingMonth] = useState<string | null>(null);
  const [previewInvoice, setPreviewInvoice] = useState<any | null>(null);

  const load = useCallback(async () => {
    if (!open || !warehouseId) return;
    setLoading(true);
    setError(null);
    try {
      const sp = new URLSearchParams({ warehouseId });
      if (lotKey) sp.set("lotKey", lotKey);
      if (dateFrom) sp.set("dateFrom", dateFrom);
      if (dateTo) sp.set("dateTo", dateTo);
      const res = await apiGet<any>(`/api/erp/stock/warehouse-charges?${sp}`);
      setBundle(res);
      setRateDraft({
        currency: String(res.rates?.currency || "AED"),
        storageRatePerUnitMonth: String(res.rates?.storageRatePerUnitMonth ?? 0),
        goodsInRate: String(res.rates?.goodsInRate ?? 0),
        goodsOutRate: String(res.rates?.goodsOutRate ?? 0),
        freeDays: String(res.rates?.freeDays ?? 0),
        capacity: String(res.rates?.capacity ?? ""),
      });
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : tr("err_load", "Failed to load charges"));
    } finally {
      setLoading(false);
    }
  }, [open, warehouseId, lotKey, dateFrom, dateTo]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleGenerateOrOpen = useCallback(
    async (m: MonthlyChargeBreakdown) => {
      if (!bundle) return;
      const existing = (bundle.invoices || []).find(
        (inv) => inv.billing_month === m.month && (inv.lot_key || "") === (lotKey || "")
      );
      if (existing) {
        setPreviewInvoice(existing);
        return;
      }
      setGeneratingMonth(m.month);
      setError(null);
      try {
        const res = await apiFetch<{ invoice: any }>("/api/erp/stock/warehouse-charges", {
          method: "POST",
          body: JSON.stringify({
            action: "generate_invoice",
            warehouseId,
            billingMonth: m.month,
            lotKey: lotKey || "",
          }),
        });
        await load();
        onInvoiceChanged?.();
        if (res?.invoice) setPreviewInvoice(res.invoice);
      } catch (e: unknown) {
        setError(e instanceof Error ? e.message : tr("err_generate_invoice", "Could not generate invoice"));
      } finally {
        setGeneratingMonth(null);
      }
    },
    [bundle, lotKey, warehouseId, load, onInvoiceChanged]
  );

  useEffect(() => {
    if (!open || !bundle || !initialAction) return;
    if (bundle.summary?.thisMonth?.billable && !previewInvoice) {
      if (initialAction === "print_current") {
        const existing = (bundle.invoices || []).find((i) => i.billing_month === bundle.summary.thisMonth.month);
        if (existing) setPreviewInvoice(existing);
        else void handleGenerateOrOpen(bundle.summary.thisMonth);
      } else if (initialAction === "generate_current") {
        void handleGenerateOrOpen(bundle.summary.thisMonth);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialAction, Boolean(bundle)]);

  if (!open) return null;

  const saveRates = async () => {
    setSavingRates(true);
    setError(null);
    try {
      await apiFetch("/api/erp/stock/warehouse-charges", {
        method: "POST",
        body: JSON.stringify({
          action: "save_rates",
          warehouseId,
          currency: rateDraft.currency || "AED",
          storageRatePerUnitMonth: Number(rateDraft.storageRatePerUnitMonth || 0),
          goodsInRate: Number(rateDraft.goodsInRate || 0),
          goodsOutRate: Number(rateDraft.goodsOutRate || 0),
          freeDays: Number(rateDraft.freeDays || 0),
          capacity: rateDraft.capacity || "",
        }),
      });
      setRateEditorOpen(false);
      await load();
      onInvoiceChanged?.();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : tr("err_save", "Failed to save rates"));
    } finally {
      setSavingRates(false);
    }
  };

  const sum = bundle?.summary;
  const w = bundle?.warehouse;

  return (
    <div
      dir={dir}
      data-testid="wh-monthly-charges-modal"
      className="fixed inset-0 z-[75] flex items-center justify-center bg-slate-950/65 sm:p-4"
      onClick={onClose}
    >
      <div
        className="flex h-full w-full flex-col overflow-hidden bg-white shadow-2xl sm:h-auto sm:max-h-[90vh] sm:max-w-5xl sm:rounded-2xl sm:border sm:border-slate-200 dark:bg-slate-900 dark:sm:border-slate-700"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-5 py-3.5 dark:border-slate-800 dark:bg-slate-800/70">
          <div>
            <div className="text-[11px] font-semibold text-slate-500">
              {tr("wh_stock_journal", "Stock Journal")} › {tr("wh_register_crumb", "Warehouse Register")} › {w?.warehouse_name || "—"}
            </div>
            <h3 className="text-base font-black text-slate-950 dark:text-white">
              {tr("wh_charges_month_by_month", "Warehouse charges · month by month")}
            </h3>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setRateEditorOpen((v) => !v)}
              className="inline-flex min-h-[44px] sm:min-h-[34px] cursor-pointer items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <Settings2 className="h-3.5 w-3.5" aria-hidden />
              <span>{tr("wh_rate_master", "Rate Master")}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="inline-flex min-h-[44px] sm:min-h-[34px] cursor-pointer items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <X className="h-3.5 w-3.5" aria-hidden />
              <span>{tr("btn_close", "Close")}</span>
            </button>
          </div>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-700">
              {error}
            </div>
          )}

          {rateEditorOpen && (
            <div className="grid grid-cols-2 gap-3 rounded-xl border border-teal-200 bg-teal-50/50 p-4 text-xs sm:grid-cols-6 dark:border-teal-900 dark:bg-teal-950/20">
              <label className="grid gap-1 font-bold">
                <span>{tr("wh_currency", "Currency")}</span>
                <input
                  value={rateDraft.currency}
                  onChange={(e) => setRateDraft((d) => ({ ...d, currency: e.target.value.toUpperCase() }))}
                  className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 font-mono"
                />
              </label>
              <label className="grid gap-1 font-bold">
                <span>{tr("wh_storage_rate", "Storage / mo")}</span>
                <input
                  type="number"
                  step="0.01"
                  value={rateDraft.storageRatePerUnitMonth}
                  onChange={(e) => setRateDraft((d) => ({ ...d, storageRatePerUnitMonth: e.target.value }))}
                  className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 font-mono"
                />
              </label>
              <label className="grid gap-1 font-bold">
                <span>{tr("wh_in_rate", "Goods in rate")}</span>
                <input
                  type="number"
                  step="0.01"
                  value={rateDraft.goodsInRate}
                  onChange={(e) => setRateDraft((d) => ({ ...d, goodsInRate: e.target.value }))}
                  className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 font-mono"
                />
              </label>
              <label className="grid gap-1 font-bold">
                <span>{tr("wh_out_rate", "Goods out rate")}</span>
                <input
                  type="number"
                  step="0.01"
                  value={rateDraft.goodsOutRate}
                  onChange={(e) => setRateDraft((d) => ({ ...d, goodsOutRate: e.target.value }))}
                  className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 font-mono"
                />
              </label>
              <label className="grid gap-1 font-bold">
                <span>{tr("wh_free_days", "Free days")}</span>
                <input
                  type="number"
                  value={rateDraft.freeDays}
                  onChange={(e) => setRateDraft((d) => ({ ...d, freeDays: e.target.value }))}
                  className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 font-mono"
                />
              </label>
              <div className="flex items-end">
                <button
                  type="button"
                  disabled={savingRates}
                  onClick={() => void saveRates()}
                  className="min-h-[44px] sm:min-h-[36px] w-full cursor-pointer rounded-lg bg-teal-800 px-3 text-xs font-black text-white hover:bg-teal-900 disabled:opacity-50"
                >
                  {savingRates ? tr("lbl_saving", "Saving...") : tr("btn_save_rates", "Save Rates")}
                </button>
              </div>
            </div>
          )}

          {loading && !bundle ? (
            <div className="p-10 text-center">
              <Loader2 className="mx-auto h-6 w-6 animate-spin text-slate-400" />
            </div>
          ) : sum ? (
            <>
              {/* 3 Summary Cards */}
              <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs dark:border-slate-800 dark:bg-slate-950/40">
                  <div className="text-[10px] font-black uppercase text-slate-400">
                    {tr("wh_this_month", "THIS MONTH")} · {sum.thisMonth.monthLabel.toUpperCase()}
                  </div>
                  <div className="mt-1 font-mono text-2xl font-black text-slate-950 dark:text-white" dir="ltr">
                    {fmtNum(sum.thisMonth.totalAmount)} <span className="text-xs font-bold text-slate-500">{sum.currency}</span>
                  </div>
                  <div className="mt-2 space-y-0.5 text-xs">
                    <div className="flex justify-between">
                      <span className="text-slate-500">{tr("wh_paid", "Paid")}</span>
                      <span className="font-mono font-bold text-emerald-700" dir="ltr">{fmtNum(sum.thisMonth.paidAmount)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">{tr("wh_due", "Due")}</span>
                      <span className="font-mono font-black text-rose-600" dir="ltr">{fmtNum(sum.thisMonth.dueAmount)}</span>
                    </div>
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs dark:border-slate-800 dark:bg-slate-950/40">
                  <div className="text-[10px] font-black uppercase text-slate-400">
                    {tr("wh_earlier_months", "EARLIER MONTHS")}
                  </div>
                  <div className="mt-1 font-mono text-2xl font-black text-slate-950 dark:text-white" dir="ltr">
                    {fmtNum(sum.earlierMonthsTotalDue)} <span className="text-xs font-bold text-slate-500">{sum.currency}</span>
                  </div>
                  <div className="mt-2 text-xs font-semibold text-slate-500">
                    {sum.earlierMonthsLabel || "—"}
                  </div>
                </div>

                <div className="rounded-xl border border-rose-200 bg-rose-50/40 p-3.5 shadow-xs dark:border-rose-900/60 dark:bg-rose-950/20">
                  <div className="text-[10px] font-black uppercase text-rose-700 dark:text-rose-300">
                    {tr("wh_all_months_due", "ALL MONTHS · TOTAL DUE")}
                  </div>
                  <div className="mt-1 font-mono text-2xl font-black text-rose-700 dark:text-rose-200" dir="ltr">
                    {fmtNum(sum.allMonthsTotalDue)} <span className="text-xs font-bold">{sum.currency}</span>
                  </div>
                  <div className="mt-2 space-y-0.5 text-xs">
                    <div className="flex justify-between">
                      <span className="text-slate-500">{tr("wh_charged", "Charged")}</span>
                      <span className="font-mono font-bold" dir="ltr">{fmtNum(sum.allMonthsTotalCharged)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">{tr("wh_paid", "Paid")}</span>
                      <span className="font-mono font-bold text-emerald-700" dir="ltr">{fmtNum(sum.allMonthsTotalPaid)}</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Month-by-Month Breakdown Table */}
              <div>
                <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold text-slate-500">
                  <span className="uppercase">{tr("wh_month_by_month", "MONTH BY MONTH")}</span>
                  <span dir="ltr">
                    storage {bundle?.rates.storageRatePerUnitMonth.toFixed(2)} {sum.currency}/unit/mo · in {bundle?.rates.goodsInRate.toFixed(2)} · out {bundle?.rates.goodsOutRate.toFixed(2)}
                  </span>
                </div>
                <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700">
                  <table className="w-full min-w-[780px] border-collapse text-xs">
                    <thead className="bg-slate-100 text-[10px] font-black uppercase text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                      <tr>
                        <th className="border-b px-3 py-2 text-start">{tr("wh_month", "MONTH")}</th>
                        <th className="border-b px-3 py-2 text-end">{tr("wh_box_days", "STORAGE BOX-DAYS")}</th>
                        <th className="border-b px-3 py-2 text-end">{tr("wh_storage", "STORAGE")} ({sum.currency})</th>
                        <th className="border-b px-3 py-2 text-end">{tr("wh_goods_in", "GOODS IN")} ({sum.currency})</th>
                        <th className="border-b px-3 py-2 text-end">{tr("wh_goods_out", "GOODS OUT")} ({sum.currency})</th>
                        <th className="border-b px-3 py-2 text-end">{tr("wh_total", "TOTAL")} ({sum.currency})</th>
                        <th className="border-b px-3 py-2 text-end">{tr("wh_paid", "PAID")} ({sum.currency})</th>
                        <th className="border-b px-3 py-2 text-end">{tr("wh_due", "DUE")} ({sum.currency})</th>
                        <th className="border-b px-3 py-2 text-end">{tr("wh_invoice", "INVOICE")}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {sum.months.map((m) => {
                        const existing = (bundle?.invoices || []).find(
                          (inv) => inv.billing_month === m.month && (inv.lot_key || "") === (lotKey || "")
                        );
                        return (
                          <tr key={m.month} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                            <td className="px-3 py-2 font-bold text-slate-900 dark:text-white">{m.monthLabel}</td>
                            <td className="px-3 py-2 text-end font-mono" dir="ltr">{m.billable ? fmtQty(m.storageBoxDays) : "—"}</td>
                            <td className="px-3 py-2 text-end font-mono" dir="ltr">{m.billable ? fmtNum(m.storageAmount) : "—"}</td>
                            <td className="px-3 py-2 text-end font-mono" dir="ltr">{m.billable ? fmtNum(m.goodsInAmount) : "—"}</td>
                            <td className="px-3 py-2 text-end font-mono" dir="ltr">{m.billable ? fmtNum(m.goodsOutAmount) : "—"}</td>
                            <td className="px-3 py-2 text-end font-mono font-black" dir="ltr">{m.billable ? fmtNum(m.totalAmount) : "—"}</td>
                            <td className="px-3 py-2 text-end font-mono text-emerald-700" dir="ltr">{m.paidAmount > 0 ? fmtNum(m.paidAmount) : "—"}</td>
                            <td className="px-3 py-2 text-end font-mono font-black text-rose-600" dir="ltr">{m.billable ? fmtNum(m.dueAmount) : "—"}</td>
                            <td className="px-3 py-2 text-end">
                              {!m.billable ? (
                                <span className="text-[11px] italic text-slate-400">{tr("wh_nothing_to_bill", "nothing to bill")}</span>
                              ) : (
                                <button
                                  type="button"
                                  disabled={generatingMonth === m.month}
                                  onClick={() => void handleGenerateOrOpen(m)}
                                  className="min-h-[36px] sm:min-h-[28px] cursor-pointer rounded-lg border border-blue-300 bg-blue-50 px-2.5 text-[11px] font-black text-blue-800 hover:bg-blue-100 disabled:opacity-50"
                                >
                                  {generatingMonth === m.month
                                    ? "..."
                                    : existing
                                      ? `${tr("wh_open_inv", "Open")} ${existing.invoice_no}`
                                      : tr("wh_generate_invoice", "Generate invoice")}
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Payments Table */}
              <div>
                <div className="mb-1.5 text-[11px] font-black uppercase text-slate-500">
                  {tr("wh_payments_made", "PAYMENTS MADE TO THIS WAREHOUSE")}
                </div>
                <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700">
                  <table className="w-full min-w-[520px] border-collapse text-xs">
                    <thead className="bg-slate-100 text-[10px] font-black uppercase text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                      <tr>
                        <th className="border-b px-3 py-2 text-start">{tr("col_date", "DATE")}</th>
                        <th className="border-b px-3 py-2 text-start">{tr("wh_reference", "REFERENCE")}</th>
                        <th className="border-b px-3 py-2 text-start">{tr("wh_for_month", "FOR MONTH")}</th>
                        <th className="border-b px-3 py-2 text-end">{tr("wh_paid", "PAID")} ({sum.currency})</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {(bundle?.payments ?? []).length === 0 ? (
                        <tr>
                          <td colSpan={4} className="px-3 py-3 text-center text-slate-400">
                            {tr("wh_no_payments", "No payments recorded against this warehouse account yet.")}
                          </td>
                        </tr>
                      ) : (
                        bundle!.payments.map((p) => (
                          <tr key={p.id}>
                            <td className="px-3 py-2 font-mono" dir="ltr">{p.date}</td>
                            <td className="px-3 py-2 font-mono font-bold" dir="ltr">{p.reference}</td>
                            <td className="px-3 py-2">{formatMonthLabel(p.billingMonth || p.date.slice(0, 7))}</td>
                            <td className="px-3 py-2 text-end font-mono font-bold text-emerald-700" dir="ltr">
                              {fmtNum(p.amount)}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          ) : null}
        </div>
      </div>

      {previewInvoice && w && (
        <WarehouseInvoicePreviewModal
          open={true}
          invoice={previewInvoice}
          warehouse={{
            warehouse_name: w.warehouse_name,
            warehouse_full_name: w.full_address || w.warehouse_name,
            warehouse_account_no: w.account_no,
            warehouse_branch: [w.main_branch_name, w.city_branch_name].filter(Boolean).join(" · "),
            logo_url: w.company_logo || "",
          }}
          lang={lang}
          tr={tr}
          onClose={() => setPreviewInvoice(null)}
        />
      )}
    </div>
  );
}

/**
 * Warehouse Detail Window Modal (Part A & Part B — exact 3 cards + Day-by-Day Register + Row 3-dot Menu + Print).
 * Reused both when clicking a Warehouse link from P/S Journal Lot Stock Report AND from Warehouse Register.
 */
export function WarehouseDetailWindowModal({
  open,
  warehouseId,
  lotKey = "",
  dateFrom,
  dateTo,
  highlightOutgoing = false,
  dir,
  lang,
  onClose,
}: {
  open: boolean;
  warehouseId: string;
  lotKey?: string;
  dateFrom?: string;
  dateTo?: string;
  highlightOutgoing?: boolean;
  dir: "ltr" | "rtl";
  lang: string;
  tr?: (key: string, fallback: string) => string;
  onClose: () => void;
}) {
  const s = useErpScreen("war", lang);
  const tr = s.t;
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [detail, setDetail] = useState<WarehouseDetailApiPayload | null>(null);
  const [selectedMovement, setSelectedMovement] = useState<SelectedMovementView | null>(null);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [chargesOpen, setChargesOpen] = useState(false);
  const requestSeq = useRef(0);

  const load = useCallback(async () => {
    if (!open || !warehouseId) return;
    const requestId = ++requestSeq.current;
    setLoading(true);
    setError(null);
    setDetail(null);
    try {
      const sp = new URLSearchParams({ limit: "200" });
      if (dateFrom) sp.set("dateFrom", dateFrom);
      if (dateTo) sp.set("dateTo", dateTo);
      const res = await apiGet<WarehouseDetailApiPayload>(
        `/api/erp/stock/warehouse-account-register/${warehouseId}?${sp}`
      );
      if (requestId === requestSeq.current) setDetail(res);
    } catch (e: unknown) {
      if (requestId === requestSeq.current) setError(e instanceof Error ? e.message : tr("err_load", "Failed to load warehouse detail"));
    } finally {
      if (requestId === requestSeq.current) setLoading(false);
    }
  }, [open, warehouseId, dateFrom, dateTo]);

  useEffect(() => {
    void load();
    return () => { requestSeq.current++; };
  }, [load]);

  if (!open) return null;

  const w = detail?.warehouse;
  const sum = detail?.summary;
  const moves = detail?.movements ?? [];
  const receipts = detail?.traceability?.receipts ?? {};
  const loadings = detail?.traceability?.loadings ?? {};
  const uniqueGoods = [...new Set(moves.map((m) => m.goods_name).filter(Boolean))].join(", ") || "—";
  const uniqueLots = [...new Set(moves.map((m) => m.lot_no).filter(Boolean))].join(", ") || lotKey || "—";
  const direction = (m: WarehouseDetailApiPayload["movements"][number]) =>
    m.warehouse_direction !== undefined ? m.warehouse_direction
      : m.movement_type === "STOCK_IN" ? "in" : m.movement_type === "STOCK_OUT" ? "out" : null;
  const qtyText = (m: WarehouseDetailApiPayload["movements"][number]) =>
    [fmtQty(Number(m.quantity)), m.unit].filter(Boolean).join(" ");
  const inCount = moves.filter((m) => direction(m) === "in").length;
  const outCount = moves.filter((m) => direction(m) === "out").length;

  const handlePrintFullRegister = () => {
    if (!w || !sum) return;
    openUniversalPrintReport({
      moduleType: "inventory",
      reportType: "register",
      orientation: "landscape",
      lang: lang as any,
      title: `${w.warehouse_name} — ${tr("wh_day_by_day", "Day-by-Day Register")}`,
      subtitle: [w.account_no, w.main_branch_name, w.city_branch_name, [dateFrom, dateTo].filter(Boolean).join(" → ")].filter(Boolean).join(" · "),
      kpis: [
        { label: tr("wh_total_in", "Total received (in)"), value: formatWarehouseLotTotals(sum.lotTotalsByUnit ?? [], "received"), color: "emerald" },
        { label: tr("wh_total_out", "Total gone out"), value: formatWarehouseLotTotals(sum.lotTotalsByUnit ?? [], "dispatched"), color: "red" },
        { label: tr("wh_balance", "Balance in warehouse"), value: formatWarehouseLotTotals(sum.lotTotalsByUnit ?? [], "remaining"), color: "blue" },
        { label: tr("col_available", "Available"), value: formatWarehouseLotTotals(sum.lotTotalsByUnit ?? [], "available"), color: "blue" },
        { label: s.tGlobal("gtj.state_in_transit", "In Transit"), value: formatWarehouseLotTotals(sum.lotTotalsByUnit ?? [], "transit"), color: "blue" },
      ],
      columns: [
        { key: "date", label: s.tGlobal("common.date", "Date") },
        { key: "movement", label: tr("col_movement", "MOVEMENT") },
        { key: "doc", label: tr("wh_doc_entry", "DOCUMENT / ENTRY") },
        { key: "vehicle", label: tr("wh_container_truck", "CONTAINER / TRUCK") },
        { key: "goods", label: tr("col_goods_name", "GOODS NAME") },
        { key: "party", label: tr("wh_party", "PARTY") },
        { key: "inQty", label: tr("wh_in", "IN"), align: "right" },
        { key: "outQty", label: tr("wh_out", "OUT"), align: "right" },
        { key: "qty", label: s.tGlobal("common.quantity", "Quantity"), align: "right" },
      ],
      rows: moves.map((m) => ({
        date: String(m.movement_date || "").slice(0, 10),
        movement: m.movement_type === "STOCK_IN" ? "GOODS IN" : m.movement_type === "STOCK_OUT" ? "LOADED OUT" : m.movement_type,
        doc: [...new Set([m.purchase_bill_no, m.reference_no].filter(Boolean))].join(" · ") || "—",
        vehicle: m.container_or_truck || m.reference_no || "—",
        goods: m.goods_name || "—",
        party: m.party_name || m.created_by_name || "—",
        inQty: direction(m) === "in" ? qtyText(m) : "",
        outQty: direction(m) === "out" ? qtyText(m) : "",
        qty: qtyText(m),
      })),
    });
  };

  return (
    <div
      dir={dir}
      data-testid="wh-detail-window-modal"
      className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/60 sm:p-4"
      onClick={onClose}
    >
      <div
        className="flex h-full w-full flex-col overflow-hidden bg-white shadow-2xl sm:h-auto sm:max-h-[92vh] sm:max-w-6xl sm:rounded-2xl sm:border sm:border-slate-200 dark:bg-slate-900 dark:sm:border-slate-700"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-5 py-3.5 dark:border-slate-800 dark:bg-slate-800/70">
          <div>
            <div className="text-[11px] font-semibold text-slate-500">
              {tr("wh_stock_journal", "Stock Journal")} › {tr("wh_register_crumb", "Warehouse Register")} › {tr("wh_warehouse_name", "Warehouse name")}
            </div>
            <h2 className="text-lg font-black text-slate-950 dark:text-white">
              {w?.warehouse_name || tr("lbl_loading", "Loading...")}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {w ? (
              <Link
                href={`/dashboard/stock/warehouse-account-register/${encodeURIComponent(w.warehouse_id)}`}
                className="inline-flex min-h-[44px] items-center rounded-xl border px-3 text-xs font-bold"
              >{s.tGlobal("gtj.lc_lots", "Goods, lots and quantities")}</Link>
            ) : null}
            {w?.linked_ledger_id ? (
              <Link
                href={`/dashboard/ledger/general-report?ledgerId=${encodeURIComponent(w.linked_ledger_id)}`}
                className="inline-flex min-h-[44px] items-center rounded-xl border px-3 text-xs font-bold"
              >{s.tGlobal("nav.ledger_general_report", "Ledger General Report")}</Link>
            ) : null}
            <button
              type="button"
              onClick={handlePrintFullRegister}
              disabled={!detail}
              className="inline-flex min-h-[44px] sm:min-h-[34px] cursor-pointer items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <Printer className="h-3.5 w-3.5" aria-hidden />
              <span>{tr("wh_print_register", "Print register")}</span>
            </button>
            <button
              type="button"
              onClick={() => setChargesOpen(true)}
              disabled={!detail?.chargesSummary}
              className="inline-flex min-h-[44px] sm:min-h-[34px] cursor-pointer items-center gap-1.5 rounded-xl border border-blue-300 bg-blue-50 px-3 text-xs font-black text-blue-800 hover:bg-blue-100 disabled:opacity-40"
            >
              <DollarSign className="h-3.5 w-3.5" aria-hidden />
              <span>{tr("wh_charges_and_invoice", "Charges and invoice")}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="inline-flex min-h-[44px] sm:min-h-[34px] cursor-pointer items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <X className="h-3.5 w-3.5" aria-hidden />
              <span>{tr("btn_close", "Close")}</span>
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-700">
              {error}
            </div>
          )}

          {loading && !detail ? (
            <div className="p-12 text-center">
              <Loader2 className="mx-auto h-6 w-6 animate-spin text-slate-400" />
            </div>
          ) : w && sum ? (
            <>
              {/* 3 Cards */}
              <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                {/* Card 1: Warehouse Account */}
                <section className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-xs dark:border-slate-700 dark:bg-slate-800/50">
                  <div className="mb-2 text-[10px] font-black uppercase tracking-wider text-slate-400">
                    1 · {tr("wh_card_account", "WAREHOUSE ACCOUNT")}
                  </div>
                  <dl className="space-y-1">
                    <div className="flex justify-between gap-2"><dt className="text-slate-500">{tr("lbl_account_no", "Account no.")}</dt><dd className="font-mono font-bold" dir="ltr">{w.account_no || "—"}</dd></div>
                    <div className="flex justify-between gap-2"><dt className="text-slate-500">{tr("wh_account_name", "Account name")}</dt><dd className="font-bold text-end">{w.account_name || w.warehouse_name}</dd></div>
                    <div className="flex justify-between gap-2"><dt className="text-slate-500">{tr("wh_created_branch", "Created in branch")}</dt><dd className="font-bold">{w.city_branch_name || w.main_branch_name || "—"}</dd></div>
                    <div className="flex justify-between gap-2"><dt className="text-slate-500">{tr("f_country", "Country")}</dt><dd className="font-bold">{w.country_name || "—"}</dd></div>
                    <div className="flex justify-between gap-2"><dt className="text-slate-500">{tr("col_type", "Account type")}</dt><dd className="font-bold">{w.warehouse_type || "Warehouse"}</dd></div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-slate-500">{tr("col_status", "Status")}</dt>
                      <dd><span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-black text-emerald-800">{(w.status || "ACTIVE").toUpperCase()}</span></dd>
                    </div>
                  </dl>
                </section>

                {/* Card 2: Warehouse Detail */}
                <section className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-xs dark:border-slate-700 dark:bg-slate-800/50">
                  <div className="mb-2 text-[10px] font-black uppercase tracking-wider text-slate-400">
                    2 · {tr("wh_card_detail", "WAREHOUSE DETAIL")}
                  </div>
                  <dl className="space-y-1">
                    <div className="flex justify-between gap-2"><dt className="text-slate-500">{tr("lbl_name", "Name")}</dt><dd className="font-bold">{w.warehouse_name}</dd></div>
                    <div className="flex justify-between gap-2"><dt className="text-slate-500">{tr("wh_full_name", "Full name")}</dt><dd className="font-bold text-end">{w.warehouse_name}</dd></div>
                    <div className="flex justify-between gap-2"><dt className="text-slate-500">{tr("wh_address", "Address")}</dt><dd className="font-bold text-end">{w.full_address || "—"}</dd></div>
                    <div className="flex justify-between gap-2"><dt className="text-slate-500">{tr("wh_manager", "Manager / keeper")}</dt><dd className="font-bold">{w.owner_name || "—"}</dd></div>
                    <div className="flex justify-between gap-2"><dt className="text-slate-500">{tr("wh_mobile", "Mobile")}</dt><dd className="font-mono font-bold" dir="ltr">{w.contact_number || "—"}</dd></div>
                    <div className="flex justify-between gap-2"><dt className="text-slate-500">{tr("wh_capacity", "Capacity")}</dt><dd className="font-mono font-bold" dir="ltr">{w.capacity || "—"}</dd></div>
                  </dl>
                </section>

                {/* Card 3: Stock of this warehouse / lot */}
                <section className="rounded-xl border border-blue-200 bg-blue-50/40 p-3.5 text-xs dark:border-blue-900/50 dark:bg-blue-950/20">
                  <div className="mb-2 text-[10px] font-black uppercase tracking-wider text-blue-700 dark:text-blue-300">
                    3 · {s.tGlobal("gtj.lc_lots", "Goods, lots and quantities")}
                  </div>
                  <dl className="space-y-1">
                    <div className="flex justify-between gap-2"><dt className="text-slate-600">{tr("wh_total_in", "Total received (in)")}</dt><dd className="font-mono font-black text-emerald-700" dir="ltr">{formatWarehouseLotTotals(sum.lotTotalsByUnit ?? [], "received")}</dd></div>
                    <div className="flex justify-between gap-2"><dt className="text-slate-600">{tr("wh_total_out", "Total gone out (loaded)")}</dt><dd className="font-mono font-black text-rose-700" dir="ltr">{formatWarehouseLotTotals(sum.lotTotalsByUnit ?? [], "dispatched")}</dd></div>
                    <div className="flex justify-between gap-2"><dt className="text-slate-600">{tr("wh_balance", "Balance in warehouse")}</dt><dd className="font-mono font-black text-blue-800" dir="ltr">{formatWarehouseLotTotals(sum.lotTotalsByUnit ?? [], "remaining")}</dd></div>
                    <div className="flex justify-between gap-2"><dt className="text-slate-600">{tr("col_available", "Available")}</dt><dd className="font-mono font-bold" dir="ltr">{formatWarehouseLotTotals(sum.lotTotalsByUnit ?? [], "available")}</dd></div>
                    <div className="flex justify-between gap-2"><dt className="text-slate-600">{s.tGlobal("gtj.state_in_transit", "In Transit")}</dt><dd className="font-mono font-bold" dir="ltr">{formatWarehouseLotTotals(sum.lotTotalsByUnit ?? [], "transit")}</dd></div>
                    <div className="flex justify-between gap-2"><dt className="text-slate-600">{tr("wh_gross_net_bal", "Gross / Net balance")}</dt><dd className="font-mono font-bold" dir="ltr">{sum.grossWeightKg == null ? "—" : `${fmtNum(sum.grossWeightKg)} kg`} / {sum.netWeightKg == null ? "—" : `${fmtNum(sum.netWeightKg)} kg`}</dd></div>
                    <div className="flex justify-between gap-2"><dt className="text-slate-600">{tr("col_goods_name", "Goods name")}</dt><dd className="font-bold text-end">{uniqueGoods}</dd></div>
                    <div className="flex justify-between gap-2"><dt className="text-slate-600">{tr("col_lot_name", "Lot")}</dt><dd className="font-mono font-bold" dir="ltr">{uniqueLots}</dd></div>
                    <div className="flex justify-between gap-2"><dt className="text-slate-600">{tr("wh_in_out_counts", "Entries in · Loadings out")}</dt><dd className="font-mono font-bold" dir="ltr">{inCount} · {outCount}</dd></div>
                  </dl>
                </section>
              </div>

              {/* Day-by-Day Register */}
              <div>
                <div className="mb-1.5 text-[10px] font-black uppercase tracking-wider text-slate-400">
                  {s.tGlobal("gtj.show_history", "Movement history")}
                </div>
                <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700">
                  <table className="w-full min-w-[920px] border-collapse text-xs">
                    <thead className="bg-slate-100 text-[10px] font-black uppercase text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                      <tr className="divide-x divide-slate-200 dark:divide-slate-700">
                        <th className="px-3 py-2 text-start">{s.tGlobal("common.date", "Date")}</th>
                        <th className="px-3 py-2 text-start">{tr("col_movement", "MOVEMENT")}</th>
                        <th className="px-3 py-2 text-start">{tr("wh_doc_entry", "DOCUMENT / ENTRY")}</th>
                        <th className="px-3 py-2 text-start">{tr("wh_container_truck", "CONTAINER / TRUCK")}</th>
                        <th className="px-3 py-2 text-start">{tr("col_goods_name", "GOODS NAME")}</th>
                        <th className="px-3 py-2 text-start">{tr("wh_party", "PARTY")}</th>
                        <th className="px-3 py-2 text-end">{tr("wh_in", "IN")}</th>
                        <th className="px-3 py-2 text-end">{tr("wh_out", "OUT")}</th>
                        <th className="px-3 py-2 text-end">{s.tGlobal("common.quantity", "Quantity")}</th>
                        <th className="w-10 px-2 py-2 text-center"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {moves.length === 0 ? (
                        <tr>
                          <td colSpan={10} className="p-6 text-center text-slate-400">
                            {tr("wh_no_movements", "No movements recorded for this warehouse in the selected period.")}
                          </td>
                        </tr>
                      ) : (
                        moves.map((m) => {
                          const isIn = direction(m) === "in";
                          const isOut = direction(m) === "out";
                          const hasSlip = m.movement_type === "STOCK_IN" || m.movement_type === "STOCK_OUT";
                          const kind: "receipt" | "loading" = isOut ? "loading" : "receipt";
                          const linkedRec = isOut ? loadings[m.id]?.receiptLinks?.[0] : undefined;
                          const recHasOuts = isIn && (receipts[m.id]?.allocations?.length ?? 0) > 0;
                          return (
                            <tr
                              key={m.id}
                              onClick={hasSlip ? () => setSelectedMovement({ kind, id: m.id, fallbackRow: m }) : undefined}
                              className={`${hasSlip ? "cursor-pointer " : ""}divide-x divide-slate-100 transition hover:bg-blue-50/40 dark:divide-slate-800 dark:hover:bg-slate-800/50 ${
                                highlightOutgoing && isOut ? "bg-amber-50/70 dark:bg-amber-950/20" : ""
                              }`}
                            >
                              <td className="whitespace-nowrap px-3 py-2 font-mono text-[11px]" dir="ltr">
                                {String(m.movement_date || "").slice(0, 10) || "—"}
                              </td>
                              <td className="px-3 py-2">
                                <span
                                  className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-black uppercase ${
                                    isIn
                                      ? "bg-emerald-100 text-emerald-800"
                                      : isOut
                                        ? "bg-amber-100 text-amber-800"
                                        : "bg-slate-100 text-slate-700"
                                  }`}
                                >
                                  {m.movement_type === "STOCK_IN" ? tr("wh_goods_in", "GOODS IN") : m.movement_type === "STOCK_OUT" ? tr("wh_loaded_out", "LOADED OUT") : m.movement_type}
                                </span>
                              </td>
                              <td className="px-3 py-2 font-mono font-bold text-blue-700 underline decoration-dotted" dir="ltr">
                                {[...new Set([m.purchase_bill_no, m.reference_no].filter(Boolean))].join(" · ") || "—"}
                              </td>
                              <td className="px-3 py-2 font-mono font-bold" dir="ltr">
                                {m.container_or_truck || m.reference_no || "—"}
                              </td>
                              <td className="px-3 py-2 font-bold text-slate-900 dark:text-slate-100">
                                {m.goods_name || "—"}
                              </td>
                              <td className="px-3 py-2 text-slate-600 dark:text-slate-300">
                                {m.party_name || m.created_by_name || "—"}
                              </td>
                              <td className="px-3 py-2 text-end font-mono font-bold text-emerald-700" dir="ltr">
                                {isIn ? qtyText(m) : ""}
                              </td>
                              <td className="px-3 py-2 text-end font-mono font-bold text-rose-700" dir="ltr">
                                {isOut ? qtyText(m) : ""}
                              </td>
                              <td className="px-3 py-2 text-end font-mono font-black text-slate-900 dark:text-white" dir="ltr">
                                {qtyText(m)}
                              </td>
                              <td
                                className="relative px-2 py-2 text-center"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <button
                                  type="button"
                                  aria-label={tr("col_actions", "Actions")}
                                  onClick={() => setOpenMenuId((prev) => (prev === m.id ? null : m.id))}
                                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                                >
                                  <MoreVertical className="h-3.5 w-3.5" aria-hidden />
                                </button>
                                {openMenuId === m.id && (
                                  <div className="absolute end-2 top-10 z-30 w-56 rounded-xl border border-slate-200 bg-white p-1.5 text-start text-xs shadow-xl dark:border-slate-700 dark:bg-slate-900">
                                    {hasSlip && <button
                                      type="button"
                                      onClick={() => {
                                        setOpenMenuId(null);
                                        setSelectedMovement({ kind, id: m.id, fallbackRow: m });
                                      }}
                                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
                                    >
                                      <FileText className="h-3.5 w-3.5 text-blue-600" aria-hidden />
                                      <span>{tr("wh_open_detail", "Open detail")}</span>
                                    </button>}
                                    {(isIn && recHasOuts) || (isOut && linkedRec) ? (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setOpenMenuId(null);
                                          if (isOut && linkedRec) {
                                            setSelectedMovement({ kind: "receipt", id: linkedRec.receiptId });
                                          } else {
                                            setSelectedMovement({ kind: "receipt", id: m.id, fallbackRow: m });
                                          }
                                        }}
                                        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
                                      >
                                        <ArrowLeft className="h-3.5 w-3.5 text-amber-600" aria-hidden />
                                        <span>
                                          {isOut
                                            ? tr("wh_open_source_receipt", "Open the receipt it came from")
                                            : tr("wh_open_receipt_loadings", "Open loadings out of this receipt")}
                                        </span>
                                      </button>
                                    ) : null}
                                    {hasSlip && <button
                                      type="button"
                                      onClick={() => {
                                        setOpenMenuId(null);
                                        setSelectedMovement({ kind, id: m.id, fallbackRow: m });
                                      }}
                                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
                                    >
                                      <Printer className="h-3.5 w-3.5 text-slate-600" aria-hidden />
                                      <span>
                                        {isOut
                                          ? tr("wh_print_this_loading", "Print this loading")
                                          : tr("wh_print_this_receipt", "Print this receipt")}
                                      </span>
                                    </button>}
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setOpenMenuId(null);
                                        handlePrintFullRegister();
                                      }}
                                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
                                    >
                                      <Printer className="h-3.5 w-3.5 text-slate-600" aria-hidden />
                                      <span>{tr("wh_print_full_register", "Print full register")}</span>
                                    </button>
                                  </div>
                                )}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          ) : null}
        </div>

        {/* Footer link */}
        <div className="flex items-center justify-end border-t border-slate-200 bg-slate-50 px-5 py-2.5 dark:border-slate-800 dark:bg-slate-800/70">
          <Link
            href={`/dashboard/stock/warehouse-account-register?warehouseId=${encodeURIComponent(warehouseId)}`}
            onClick={onClose}
            className="inline-flex min-h-[44px] sm:min-h-[34px] items-center gap-1.5 rounded-xl bg-teal-800 px-4 text-xs font-black text-white hover:bg-teal-900"
          >
            <span>{tr("wh_open_full_register", "Open full Warehouse Register")} ›</span>
          </Link>
        </div>
      </div>

      {/* Second Modal on Top: Receipt / Loading Detail */}
      {detail && (
        <WarehouseMovementDetailModal
          selected={selectedMovement}
          detail={detail}
          dir={dir}
          lang={lang}
          onSelectReceipt={(id) => setSelectedMovement({ kind: "receipt", id })}
          onSelectLoading={(id) => setSelectedMovement({ kind: "loading", id })}
          onClose={() => setSelectedMovement(null)}
        />
      )}

      {/* Monthly Charges Modal */}
      <WarehouseMonthlyChargesModal
        open={chargesOpen}
        warehouseId={warehouseId}
        lotKey={lotKey}
        dateFrom={dateFrom}
        dateTo={dateTo}
        dir={dir}
        lang={lang}
        tr={tr}
        onClose={() => setChargesOpen(false)}
        onInvoiceChanged={() => void load()}
      />
    </div>
  );
}
