"use client";

import { FileText, Package, Ship, X } from "lucide-react";
import { SavedText } from "@/components/i18n/saved-text";
import type { SupportedLanguage } from "@/lib/i18n/languages";
import type { TradeDocType } from "@/lib/reports/trade-documents";
import type {
  PsContainerItem,
  PsPurchasedDetailItem,
  PsSaleItem,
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

export function PsPurchaseEntryDetailModal({
  item,
  lang,
  tr,
  onClose,
  onOpenSale,
  onOpenDocument,
  docBusyKey,
}: {
  item: PsPurchasedDetailItem | null;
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

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs"
      data-testid="psj-purchase-detail-modal"
      onClick={onClose}
    >
      <div
        className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between border-b border-emerald-200 bg-emerald-50/80 px-5 py-3.5 dark:border-emerald-900/60 dark:bg-emerald-950/40">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="font-mono text-base font-black text-emerald-900 dark:text-emerald-200" dir="ltr">
              {item.entryRef}
            </span>
            <span className="text-xs font-bold text-emerald-700 dark:text-emerald-300">· {item.entryType}</span>
            <span
              className="rounded-full bg-emerald-600 px-2.5 py-0.5 font-mono text-[11px] font-black text-white"
              dir="ltr"
            >
              {fmtQtyPlain(item.qty, item.unit, false)}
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
              {tr("modal_purchase_account", "Purchase Account")}
            </div>
            <div>
              <span className="text-slate-500">{tr("lbl_account_no", "Account no.")}: </span>
              <span className="font-mono font-bold text-slate-900 dark:text-white" dir="ltr">
                {item.purchaseAccountNo || "—"}
              </span>
            </div>
            <div>
              <span className="text-slate-500">{tr("lbl_name", "Name")}: </span>
              <span className="font-bold text-slate-900 dark:text-white">
                <SavedText value={item.purchaseAccountName} lang={lang} kind="name" fallback="—" />
              </span>
            </div>
            <div>
              <span className="text-slate-500">{tr("col_supplier_shipper", "Supplier (shipper)")}: </span>
              <span className="font-bold text-slate-900 dark:text-white">
                <SavedText value={item.supplierName} lang={lang} kind="name" fallback="—" />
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
          </div>

          <div className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/40">
            <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">
              {tr("col_goods_name", "Goods")}
            </div>
            <div className="font-bold text-slate-900 dark:text-white">{item.goodsName}</div>
            <div>
              <span className="text-slate-500">
                {tr("col_brand", "Brand")} / {tr("col_size", "Size")}:{" "}
              </span>
              <span className="font-semibold">
                {[item.brand !== "—" ? item.brand : "", item.size !== "—" ? item.size : ""]
                  .filter(Boolean)
                  .join(" · ") || "—"}
              </span>
            </div>
            <div>
              <span className="text-slate-500">{tr("lbl_qty", "Qty")}: </span>
              <span className="font-mono font-black text-emerald-700 dark:text-emerald-300" dir="ltr">
                {fmtQtyPlain(item.qty, item.unit, false)}
              </span>
            </div>
          </div>
        </div>

        {/* Containers Loaded */}
        <div className="border-b border-slate-200 dark:border-slate-800">
          <div className="px-5 pt-3.5 text-[11px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-300">
            {tr("modal_containers_loaded", "Containers Loaded")} ({item.containers.length})
          </div>
          <PsContainersSubTable containers={item.containers} isMinus={false} tr={tr} />
        </div>

        {/* Sold From This Purchase */}
        <div className="border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[11px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-300">
              {tr("modal_sold_from_purchase", "Sold From This Purchase")} ({item.soldAllocations.length})
            </span>
            <span className="font-mono text-xs font-black text-blue-700 dark:text-blue-300" dir="ltr">
              {tr("lbl_remaining", "Remaining")}: {fmtQtyPlain(item.remainingQty, item.unit, false)}
            </span>
          </div>
          {item.soldAllocations.length === 0 ? (
            <div className="rounded-lg border border-slate-100 bg-slate-50 px-3 py-2 text-xs text-slate-400 dark:border-slate-800 dark:bg-slate-950/30">
              {tr("no_sold_items", "No sales recorded against this lot yet.")}
            </div>
          ) : (
            <div className="space-y-1.5">
              {item.soldAllocations.map((sa) => (
                <div
                  key={sa.saleId}
                  className="flex items-center justify-between rounded-lg border border-rose-100 bg-rose-50/50 px-3 py-1.5 text-xs dark:border-rose-900/40 dark:bg-rose-950/20"
                >
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onOpenSale(sa.salesBillNo, sa.salesOrderId)}
                      className="cursor-pointer font-mono font-black text-rose-700 underline decoration-dotted hover:text-rose-900 dark:text-rose-300"
                      dir="ltr"
                    >
                      {sa.salesBillNo}
                    </button>
                    <span className="text-slate-600 dark:text-slate-300">
                      · <SavedText value={sa.customerName} lang={lang} kind="name" fallback="—" />
                    </span>
                  </div>
                  <span className="font-mono font-black text-rose-700 dark:text-rose-300" dir="ltr">
                    {fmtQtyPlain(sa.qty, sa.unit, true)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Bottom Document Buttons */}
        <div className="flex flex-wrap items-center justify-end gap-2 bg-slate-50 px-5 py-3 dark:bg-slate-950/50">
          <button
            type="button"
            disabled={!canOpenDoc || Boolean(docBusyKey)}
            onClick={() => onOpenDocument(item, "primary_doc", "purchase_order")}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-3 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-50 disabled:opacity-50 dark:border-emerald-800 dark:bg-slate-900 dark:text-emerald-200"
          >
            <FileText className="h-3.5 w-3.5" />
            <span>{tr("doc_purchase_booking", "Purchase Booking")}</span>
          </button>
          <button
            type="button"
            disabled={!canOpenDoc || Boolean(docBusyKey)}
            onClick={() => onOpenDocument(item, "packing_list", "packing_list")}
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
