"use client";

import { withGroupSeal } from "@/lib/print-templates/group-seal";
import { printStore } from "@/lib/store/print-store";
import { localizeGoods } from "@/lib/i18n/transliteration";
import { useCallback, useEffect, useMemo, useState } from "react";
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
  Search,
  Settings2,
  X,
} from "lucide-react";
import { apiFetch, apiGet } from "@/lib/api/client";
import { warehouseAccountLabels, warehouseMobileContact, warehouseMovementDates, warehouseMovementDirection, warehouseStockDates } from "@/lib/stock/warehouse-account-display";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { formatWarehouseLotTotals, type WarehouseLotUnitTotal } from "@/lib/stock/warehouse-register-display";
import { WarehouseGoodsInReceipt } from "./warehouse-goods-in-receipt";
import { useHistoryLayer } from "@/lib/hooks/use-history-layer";
import { openWarehouseRegisterPrint } from "@/lib/reports/warehouse-print-open";
import {
  toLedgerMovement,
  useWarehouseBills,
  useWarehouseChoices,
  WarehouseAccountSearch,
  WarehouseBillsIcon,
  WarehouseBillsPanel,
  WarehouseBillPackets,
  WarehouseLotQtyPanel,
  WarehouseMovementFullDetail,
} from "./warehouse-ledger-window";
import { buildWarehouseLedger, buildWarehouseLotLedger, filterLedgerMoves, formatUnitQty, numberWarehouseBills, shortDay } from "@/lib/stock/warehouse-ledger";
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
    qty_direction?: "in" | "out" | null;
    date_in?: string | null;
    date_out?: string | null;
    billing_lot_ref?: string | null;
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
    gross_kg?: number | null;
    net_kg?: number | null;
    party_name?: string;
    /** supplier of the purchase the goods came from (goods in) */
    source_party?: string;
    /** sale invoice type (goods out) */
    invoice_type?: string;
    created_by_name: string;
    running_balance: number;
    created_at: string;
  }>;
  stockDates?: ReturnType<typeof warehouseStockDates>;
  chargesSummary?: WarehouseChargesSummary | null;
  traceability?: {
    receipts: Record<string, ReceiptTraceability>;
    loadings: Record<string, LoadingTraceability>;
  };
};

type SelectedMovementView =
  | { kind: "receipt"; id: string; openPrintMenu?: boolean; fallbackRow?: WarehouseDetailApiPayload["movements"][number] }
  | { kind: "loading"; id: string; openPrintMenu?: boolean; fallbackRow?: WarehouseDetailApiPayload["movements"][number] };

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

  const row = selected.fallbackRow?.id === selected.id
    ? selected.fallbackRow
    : detail.movements.find((movement) => movement.id === selected.id);
  if (selected.kind === "receipt") {
    return <WarehouseGoodsInReceipt key={selected.id} warehouse={w} receipt={receipts[selected.id]} movement={row}
      dir={dir} lang={s.lang} tr={tr} onSelectLoading={onSelectLoading} onClose={onClose} openPrintMenu={selected.openPrintMenu} />;
  }

  const ld = detail.traceability?.loadings?.[selected.id];
  return <WarehouseMovementFullDetail key={selected.id} detail={detail} row={row} serverLinks={ld?.receiptLinks}
    dir={dir} lang={s.lang} onSelectReceipt={onSelectReceipt} onClose={onClose} autoPrint={selected.openPrintMenu} />;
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
    printStore.openPrint(renderedHtml, "Warehouse Invoice", { lang, templateKey: "warehouse-invoice" });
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
            srcDoc={withGroupSeal(renderedHtml)}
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
 * Warehouse window = a ledger of goods (owner 27-Dec-2026), like the account Ledger statement:
 * one thin top bar (title · account search · From → To · Movements / Lot-wise · Print · ⋮ · ✕), the 3 warehouse cards, then the
 * statement: opening balance, every goods in / out with a running balance per unit, closing balance. The lot-wise view shows per
 * lot came in · went out · balance · billed. Warehouse bills sit behind the small 📎 icon after the OUT column (panel → full-size
 * A4 bill). Reused from the Warehouse Account Register and from the P/S Journal lot report.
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
  warehouseChoices,
  onSwitchWarehouse,
}: {
  open: boolean;
  warehouseId: string;
  /** Owner 27-Dec-2026: search box to jump to any other warehouse, like an account search */
  warehouseChoices?: { id: string; name: string; sub?: string }[];
  onSwitchWarehouse?: (warehouseId: string) => void;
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
  const [currentId, setCurrentId] = useState(warehouseId);
  useEffect(() => { setCurrentId(warehouseId); }, [warehouseId]);
  const [from, setFrom] = useState(dateFrom ?? "");
  const [to, setTo] = useState(dateTo ?? "");
  const [view, setView] = useState<"moves" | "lots">("moves");
  const [lotFilter, setLotFilter] = useState(lotKey);
  useEffect(() => { setLotFilter(lotKey); setTextFilter(""); setQtyPanel(null); }, [lotKey, currentId]);
  const [loading, setLoading] = useState(false);
  const [reload, setReload] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [detail, setDetail] = useState<WarehouseDetailApiPayload | null>(null);
  const [selectedMovement, setSelectedMovement] = useState<SelectedMovementView | null>(null);
  const [rowMenu, setRowMenu] = useState<{ id: string; top: number; left: number; above: boolean; trigger: HTMLButtonElement } | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const [chargesOpen, setChargesOpen] = useState(false);
  const [billsPanel, setBillsPanel] = useState<{ lotRef?: string } | null>(null);
  const [textFilter, setTextFilter] = useState("");
  const [qtyPanel, setQtyPanel] = useState<{ dir: "in" | "out"; lotRef: string; focusId: string } | null>(null);
  // Back steps back through what was opened: window → entry / goods-in panel / bills → (browser or on-screen Back) one level
  useHistoryLayer("wh", open, onClose, currentId);
  useHistoryLayer("entry", Boolean(selectedMovement), () => setSelectedMovement(null), selectedMovement?.id ?? "1");
  useHistoryLayer("panel", Boolean(qtyPanel), () => setQtyPanel(null), qtyPanel ? `${qtyPanel.dir}-${qtyPanel.lotRef || qtyPanel.focusId}` : "1");
  useHistoryLayer("bills", Boolean(billsPanel), () => setBillsPanel(null), billsPanel?.lotRef || "all");
  const wording = warehouseAccountLabels(lang);
  const choices = useWarehouseChoices(warehouseChoices);
  const bills = useWarehouseBills(currentId, reload);

  useEffect(() => {
    if (!rowMenu && !moreOpen) return;
    const close = () => { setRowMenu(null); setMoreOpen(false); };
    const dismissOutside = (event: PointerEvent) => {
      if (!(event.target instanceof Element) || !event.target.closest("[data-wh-row-actions],[data-wh-more]")) close();
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      rowMenu?.trigger.focus();
      close();
    };
    document.addEventListener("pointerdown", dismissOutside);
    document.addEventListener("keydown", handleEscape, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("pointerdown", dismissOutside);
      document.removeEventListener("keydown", handleEscape, true);
      window.removeEventListener("resize", close);
    };
  }, [rowMenu, moreOpen]);

  const toggleMenu = (id: string, trigger: HTMLButtonElement) => {
    const rect = trigger.getBoundingClientRect();
    const menuWidth = 192;
    const x = dir === "rtl" ? rect.left : rect.right - menuWidth;
    const left = Math.max(8, Math.min(window.innerWidth - menuWidth - 8, x));
    const above = rect.bottom > window.innerHeight - 166 && rect.top > 166;
    setRowMenu((previous) => previous?.id === id ? null : { id, left, top: above ? rect.top - 4 : rect.bottom + 4, above, trigger });
  };

  useEffect(() => {
    if (!open || !currentId) return;
    let active = true;
    setLoading(true);
    setError(null);
    setDetail(null);
    // The whole history is loaded (no date filter) so the ledger can show the opening balance before From.
    const sp = new URLSearchParams({ limit: "1000" });
    if (lotKey && currentId === warehouseId) sp.set("lotKey", lotKey);
    apiGet<WarehouseDetailApiPayload>(`/api/erp/stock/warehouse-account-register/${currentId}?${sp}`)
      .then((res) => { if (active) setDetail(res); })
      .catch((e: unknown) => { if (active) setError(e instanceof Error ? e.message : tr("err_load", "Failed to load warehouse detail")); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, currentId, reload]);

  const allMoves = useMemo(() => (detail?.movements ?? []).map(toLedgerMovement).reverse(), [detail]);
  const lotMoves = useMemo(() => {
    const k = lotFilter.trim().toLowerCase();
    if (!k) return allMoves;
    const hit = allMoves.filter((m) => m.lotRef.toLowerCase() === k || String(m.row.billing_lot_ref ?? "").toLowerCase() === k);
    return hit.length ? hit : allMoves;
  }, [allMoves, lotFilter]);
  const shownMoves = useMemo(() => filterLedgerMoves(lotMoves, textFilter), [lotMoves, textFilter]);
  const numberedBills = useMemo(() => numberWarehouseBills(bills), [bills]);
  const range = useMemo(() => ({ dateFrom: from || null, dateTo: to || null }), [from, to]);
  const ledger = useMemo(() => buildWarehouseLedger(shownMoves, range), [shownMoves, range]);
  const lotLines = useMemo(() => buildWarehouseLotLedger(filterLedgerMoves(allMoves, textFilter), bills, range), [allMoves, bills, range, textFilter]);

  if (!open) return null;

  const w = detail?.warehouse;
  const sum = detail?.summary;
  const moves = detail?.movements ?? [];
  const stockDates = detail?.stockDates ?? warehouseStockDates(moves, lotKey);
  const uniqueGoods = [...new Set(moves.map((m) => m.goods_name).filter(Boolean))].join(", ") || "—";
  const uniqueLots = [...new Set(moves.map((m) => m.lot_no).filter(Boolean))].join(", ") || lotKey || "—";
  const inCount = moves.filter((m) => warehouseMovementDirection(m) === "in").length;
  const outCount = moves.filter((m) => warehouseMovementDirection(m) === "out").length;
  const periodText = [from ? shortDay(from) : "", to ? shortDay(to) : ""].filter(Boolean).join(" → ");
  const movementName = (d: "in" | "out" | null, type: string) => (d === "in" ? tr("wh_goods_in", "GOODS IN") : d === "out" ? tr("wh_loaded_out", "LOADED OUT") : type);

  const switchTo = (id: string) => {
    setSelectedMovement(null); setRowMenu(null); setBillsPanel(null);
    setCurrentId(id);
    onSwitchWarehouse?.(id);
  };

  const handlePrintFullRegister = () => {
    if (!w || !sum) return;
    const isLots = view === "lots";
    openWarehouseRegisterPrint({
      moduleType: "inventory",
      reportType: "register",
      orientation: "landscape",
      lang: lang as any,
      title: `${w.warehouse_name} — ${isLots ? tr("wl_view_lots", "Lot-wise") : tr("wl_ledger_title", "Goods ledger")}`,
      subtitle: [w.account_no, w.main_branch_name, w.city_branch_name, periodText, lotFilter ? `${tr("col_lot_no", "LOT NO.")} ${lotFilter}` : ""].filter(Boolean).join(" · "),
      kpis: [
        { label: tr("wl_opening", "Opening balance"), value: formatUnitQty(ledger.opening, fmtQty), color: "blue" },
        { label: tr("wl_total_in", "Total in"), value: formatUnitQty(ledger.totalIn, fmtQty), color: "emerald" },
        { label: tr("wl_total_out", "Total out"), value: formatUnitQty(ledger.totalOut, fmtQty), color: "red" },
        { label: tr("wl_closing", "Closing balance"), value: formatUnitQty(ledger.closing, fmtQty), color: "blue" },
      ],
      columns: isLots ? [
        { key: "lot", label: tr("col_lot_no", "LOT NO.") },
        { key: "goods", label: tr("col_goods_name", "GOODS NAME") },
        { key: "dateIn", label: wording.dateIn },
        { key: "dateOut", label: wording.dateOut },
        { key: "opening", label: tr("wl_opening", "Opening balance"), align: "right" },
        { key: "inQty", label: tr("wh_in", "IN"), align: "right" },
        { key: "outQty", label: tr("wh_out", "OUT"), align: "right" },
        { key: "bal", label: tr("col_balance", "BALANCE"), align: "right" },
        { key: "billed", label: tr("wl_lot_billed", "Billed"), align: "right" },
      ] : [
        { key: "date", label: `${tr("col_lot_no", "LOT NO.")} · ${s.tGlobal("common.date", "Date")}` },
        { key: "movement", label: tr("col_movement", "MOVEMENT") },
        { key: "doc", label: tr("wh_doc_entry", "DOCUMENT / ENTRY") },
        { key: "vehicle", label: tr("wh_container_truck", "CONTAINER / TRUCK") },
        { key: "goods", label: tr("col_goods_name", "GOODS NAME") },
        { key: "brand", label: tr("wh_brand_size", "BRAND / SIZE") },
        { key: "inQty", label: tr("wl_in_qty", "IN qty"), align: "right" },
        { key: "outQty", label: tr("wl_out_qty", "OUT qty"), align: "right" },
        { key: "bal", label: tr("col_balance", "BALANCE"), align: "right" },
        { key: "bill", label: tr("wl_bill_col", "Bill") },
      ],
      rows: isLots ? lotLines.map((l) => ({
        lot: l.lotRef, goods: [localizeGoods(l.goodsName, s.lang), l.detail].filter(Boolean).join(" · "), dateIn: shortDay(l.firstIn), dateOut: shortDay(l.lastOut),
        opening: `${fmtQty(l.opening)} ${l.unit}`, inQty: fmtQty(l.qtyIn), outQty: fmtQty(l.qtyOut), bal: `${fmtQty(l.closing)} ${l.unit}`,
        billed: l.billedByCurrency.map((b) => `${b.currency} ${fmtNum(b.amount)}`).join(" · ") || "—",
      })) : [
        { date: tr("wl_opening", "Opening balance"), movement: "", doc: "", vehicle: "", goods: "", brand: "", inQty: "", outQty: "", bal: formatUnitQty(ledger.opening, fmtQty), bill: "" },
        ...ledger.rows.map((r) => ({
          date: `${r.movement.lotRef || "—"} · ${shortDay(r.movement.date)}`,
          movement: movementName(r.movement.direction, r.movement.row.movement_type),
          doc: r.movement.document || "—",
          vehicle: r.movement.containerOrTruck || "—",
          goods: localizeGoods(r.movement.row.goods_name, s.lang) || "—",
          brand: r.movement.row.variation_name || "—",
          bill: numberedBills.filter((b) => r.movement.lotRef && b.lotRefs.includes(r.movement.lotRef))
            .map((b) => `${tr("wl_bill_seq", "Bill")} ${b.seq} · ${b.serials?.global || b.billNo} · ${shortDay(b.billDate || b.dateTo)} · ${b.madeBy || "—"} · ${b.currency} ${fmtNum(b.totalAmount)} · ${b.roznamchaEntryId ? `${tr("wl_transferred", "Transferred to ledger")} ${shortDay(b.transferredOn)} ${b.transferredBy || ""} ${b.entryNo || ""}`.trim() : tr("wl_not_transferred", "Not transferred yet")}`)
            .join(" | ") || "—",
          inQty: r.inQty ? fmtQty(r.inQty) : "",
          outQty: r.outQty ? fmtQty(r.outQty) : "",
          bal: `${fmtQty(r.balance)} ${r.unit}`,
        })),
        { date: tr("wl_closing", "Closing balance"), movement: "", doc: "", vehicle: "", goods: "", brand: "", inQty: formatUnitQty(ledger.totalIn, fmtQty), outQty: formatUnitQty(ledger.totalOut, fmtQty), bal: formatUnitQty(ledger.closing, fmtQty), bill: "" },
      ],
    });
  };

  const c = "border border-slate-200 px-1.5 py-1.5 align-top dark:border-slate-700";
  const h = "border border-teal-800 px-1.5 py-1.5 text-start align-bottom dark:border-teal-900";
  const tbBtn = "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200";
  const makeBillHref = `/dashboard/roznamcha/warehouse-expenses-bill?warehouseId=${encodeURIComponent(currentId)}${from ? `&dateFrom=${encodeURIComponent(from)}` : ""}${to ? `&dateTo=${encodeURIComponent(to)}` : ""}`;

  return (
    <div dir={dir} data-testid="wh-detail-window-modal" className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/60" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={w?.warehouse_name || tr("wh_register_crumb", "Warehouse Register")}
        className="flex h-full w-full flex-col overflow-hidden bg-white shadow-2xl dark:bg-slate-900" onClick={(e) => e.stopPropagation()}>
        {/* One thin top bar */}
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-800 dark:bg-slate-800/70">
          <button type="button" onClick={onClose} className={tbBtn} aria-label={tr("wl_back", "Back")}>
            <ArrowLeft className={`h-3.5 w-3.5 ${s.isRtl ? "rotate-180" : ""}`} aria-hidden />
          </button>
          <div className="min-w-0">
            <div className="text-[10.5px] font-semibold text-slate-500">{tr("wh_register_crumb", "Warehouse Register")} › {tr("wl_ledger_title", "Goods ledger")}</div>
            <h2 className="m-0 text-sm font-black leading-tight text-slate-950 dark:text-white">
              {w?.warehouse_name || tr("lbl_loading", "Loading...")}{w?.account_no ? <> · <bdi dir="ltr" className="font-mono text-xs text-slate-600 dark:text-slate-300">{w.account_no}</bdi></> : null}
            </h2>
          </div>
          <WarehouseAccountSearch choices={choices} currentId={currentId} onPick={switchTo} lang={lang} />
          <label className="flex h-9 min-w-[12rem] flex-1 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2 text-xs sm:max-w-xs dark:border-slate-700 dark:bg-slate-950">
            <Search className="h-3.5 w-3.5 shrink-0 text-teal-700" aria-hidden />
            <span className="sr-only">{tr("wl_filter_in_account", "Filter this account: lot, goods, quality, brand…")}</span>
            <input data-testid="wh-ledger-filter" value={textFilter} onChange={(e) => setTextFilter(e.target.value)} placeholder={tr("wl_filter_in_account", "Filter this account: lot, goods, quality, brand…")}
              className="min-w-0 flex-1 bg-transparent font-semibold text-slate-900 outline-none dark:text-slate-100" />
          </label>
          <label className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2 text-xs font-bold dark:border-slate-700 dark:bg-slate-950">
            <span className="text-slate-500">{tr("wl_from", "From")}</span>
            <input type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} data-testid="wh-ledger-from" className="bg-transparent font-mono text-xs outline-none" />
          </label>
          <label className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2 text-xs font-bold dark:border-slate-700 dark:bg-slate-950">
            <span className="text-slate-500">{tr("wl_to", "To")}</span>
            <input type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} data-testid="wh-ledger-to" className="bg-transparent font-mono text-xs outline-none" />
          </label>
          {from || to ? <button type="button" className={tbBtn} onClick={() => { setFrom(""); setTo(""); }}>{tr("wl_all_dates", "All dates")}</button> : null}
          <div role="tablist" className="inline-flex h-9 items-center rounded-lg border border-slate-300 bg-white p-0.5 text-xs font-black dark:border-slate-700 dark:bg-slate-950">
            {(["moves", "lots"] as const).map((v) => (
              <button key={v} type="button" role="tab" aria-selected={view === v} data-testid={`wh-view-${v}`} onClick={() => setView(v)}
                className={`h-full rounded-md px-2.5 ${view === v ? "bg-teal-800 text-white" : "text-slate-600 dark:text-slate-300"}`}>
                {v === "moves" ? tr("wl_view_moves", "Movements") : tr("wl_view_lots", "Lot-wise")}
              </button>
            ))}
          </div>
          <span className="ms-auto flex items-center gap-2">
            <button type="button" onClick={handlePrintFullRegister} disabled={!detail} className={tbBtn}>
              <Printer className="h-3.5 w-3.5" aria-hidden /><span>{tr("btn_print", "Print")}</span>
            </button>
            <div className="relative" data-wh-more>
              <button type="button" onClick={() => setMoreOpen((v) => !v)} aria-expanded={moreOpen} aria-label={tr("wl_more", "More")} className={tbBtn}>
                <MoreVertical className="h-4 w-4" aria-hidden />
              </button>
              {moreOpen && (
                <div className="absolute end-0 top-full z-[72] mt-1 w-64 rounded-xl border border-slate-200 bg-white p-1.5 text-xs shadow-xl dark:border-slate-700 dark:bg-slate-900">
                  <button type="button" onClick={() => { setMoreOpen(false); setBillsPanel({}); }} className="flex min-h-10 w-full items-center gap-2 rounded-lg px-2.5 text-start font-semibold hover:bg-slate-100 dark:hover:bg-slate-800">
                    <FileText className="h-3.5 w-3.5 text-violet-700" aria-hidden />{tr("wl_bills", "Warehouse bills")} <bdi dir="ltr" className="ms-auto font-mono">{bills.length}</bdi>
                  </button>
                  <Link href={makeBillHref} className="flex min-h-10 w-full items-center gap-2 rounded-lg px-2.5 font-semibold hover:bg-slate-100 dark:hover:bg-slate-800">
                    <FileText className="h-3.5 w-3.5 text-emerald-700" aria-hidden />{tr("wl_make_bill", "Make bill")}
                  </Link>
                  <button type="button" disabled={!detail?.chargesSummary} onClick={() => { setMoreOpen(false); setChargesOpen(true); }} className="flex min-h-10 w-full items-center gap-2 rounded-lg px-2.5 text-start font-semibold hover:bg-slate-100 disabled:opacity-40 dark:hover:bg-slate-800">
                    <DollarSign className="h-3.5 w-3.5 text-blue-700" aria-hidden />{tr("wh_charges_and_invoice", "Charges and invoice")}
                  </button>
                  {w?.linked_ledger_id ? (
                    <Link href={`/dashboard/ledger/general-report?ledgerId=${encodeURIComponent(w.linked_ledger_id)}`} className="flex min-h-10 w-full items-center gap-2 rounded-lg px-2.5 font-semibold hover:bg-slate-100 dark:hover:bg-slate-800">
                      <FileText className="h-3.5 w-3.5" aria-hidden />{s.tGlobal("nav.ledger_general_report", "Ledger General Report")}
                    </Link>
                  ) : null}
                  {w ? (
                    <Link href={`/dashboard/stock/warehouse-account-register/${encodeURIComponent(w.warehouse_id)}`} className="flex min-h-10 w-full items-center gap-2 rounded-lg px-2.5 font-semibold hover:bg-slate-100 dark:hover:bg-slate-800">
                      <FileText className="h-3.5 w-3.5" aria-hidden />{s.tGlobal("gtj.lc_lots", "Goods, lots and quantities")}
                    </Link>
                  ) : null}
                  <Link href={`/dashboard/stock/warehouse-account-register?warehouseId=${encodeURIComponent(currentId)}`} onClick={onClose} className="flex min-h-10 w-full items-center gap-2 rounded-lg px-2.5 font-semibold hover:bg-slate-100 dark:hover:bg-slate-800">
                    <FileText className="h-3.5 w-3.5" aria-hidden />{tr("wh_open_full_register", "Open full Warehouse Register")}
                  </Link>
                </div>
              )}
            </div>
            <button type="button" onClick={onClose} className={tbBtn} aria-label={tr("btn_close", "Close")}><X className="h-4 w-4" aria-hidden /></button>
          </span>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-3">
          {error && <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-700">{error}</div>}
          {loading && !detail ? (
            <div className="p-12 text-center"><Loader2 className="mx-auto h-6 w-6 animate-spin text-slate-400" /></div>
          ) : w && sum ? (
            <>
              {/* 3 cards */}
              <div className="grid grid-cols-1 gap-2.5 md:grid-cols-3">
                <section className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 text-[11.5px] dark:border-slate-700 dark:bg-slate-800/50">
                  <div className="mb-1.5 text-[10px] font-black uppercase tracking-wider text-slate-400">1 · {tr("wh_card_account", "WAREHOUSE ACCOUNT")}</div>
                  <dl className="space-y-0.5">
                    <div className="flex justify-between gap-2"><dt className="text-slate-500">{tr("lbl_account_no", "Account no.")}</dt><dd className="font-mono font-bold" dir="ltr">{w.account_no || "—"}</dd></div>
                    <div className="flex justify-between gap-2"><dt className="text-slate-500">{tr("wh_account_name", "Account name")}</dt><dd className="text-end font-bold">{w.account_name || w.warehouse_name}</dd></div>
                    <div className="flex justify-between gap-2"><dt className="text-slate-500">{tr("wh_created_branch", "Created in branch")}</dt><dd className="font-bold">{w.city_branch_name || w.main_branch_name || "—"}</dd></div>
                    <div className="flex justify-between gap-2"><dt className="text-slate-500">{tr("f_country", "Country")}</dt><dd className="font-bold">{w.country_name || "—"}</dd></div>
                    <div className="flex justify-between gap-2"><dt className="text-slate-500">{tr("col_type", "Account type")}</dt><dd className="font-bold">{w.warehouse_type || "Warehouse"}</dd></div>
                    <div className="flex justify-between gap-2"><dt className="text-slate-500">{tr("col_status", "Status")}</dt><dd><span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-black text-emerald-800">{(w.status || "ACTIVE").toUpperCase()}</span></dd></div>
                  </dl>
                </section>
                <section className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 text-[11.5px] dark:border-slate-700 dark:bg-slate-800/50">
                  <div className="mb-1.5 text-[10px] font-black uppercase tracking-wider text-slate-400">2 · {tr("wh_card_detail", "WAREHOUSE DETAIL")}</div>
                  <dl className="space-y-0.5">
                    <div className="flex justify-between gap-2"><dt className="text-slate-500">{tr("lbl_name", "Name")}</dt><dd className="font-bold">{w.warehouse_name}</dd></div>
                    <div className="flex justify-between gap-2"><dt className="text-slate-500">{tr("wh_address", "Address")}</dt><dd className="text-end font-bold">{w.full_address || "—"}</dd></div>
                    <div className="flex justify-between gap-2"><dt className="text-slate-500">{tr("wh_manager", "Manager / keeper")}</dt><dd className="font-bold">{w.owner_name || "—"}</dd></div>
                    <div className="flex justify-between gap-2"><dt className="text-slate-500">{tr("wh_mobile", "Mobile")}</dt><dd className="font-mono font-bold" dir="ltr">{warehouseMobileContact(w.contact_number, wording.contract)}</dd></div>
                    <div className="flex justify-between gap-2"><dt className="text-slate-500">{tr("wh_capacity", "Capacity")}</dt><dd className="font-mono font-bold" dir="ltr">{w.capacity || "—"}</dd></div>
                    <div className="flex justify-between gap-2"><dt className="text-slate-500">{tr("wh_in_out_counts", "Entries in · Loadings out")}</dt><dd className="font-mono font-bold" dir="ltr">{inCount} · {outCount}</dd></div>
                  </dl>
                </section>
                <section className="rounded-xl border border-blue-200 bg-blue-50/40 p-2.5 text-[11.5px] dark:border-blue-900/50 dark:bg-blue-950/20">
                  <div className="mb-1.5 text-[10px] font-black uppercase tracking-wider text-blue-700 dark:text-blue-300">3 · {s.tGlobal("gtj.lc_lots", "Goods, lots and quantities")}</div>
                  <dl className="space-y-0.5">
                    <div className="flex justify-between gap-2"><dt className="text-slate-600">{tr("wh_total_in", "Total received (in)")}</dt><dd className="font-mono font-black text-emerald-700" dir="ltr">{formatWarehouseLotTotals(sum.lotTotalsByUnit ?? [], "received")}</dd></div>
                    <div className="flex justify-between gap-2"><dt className="text-slate-600">{tr("wh_total_out", "Total gone out (loaded)")}</dt><dd className="font-mono font-black text-rose-700" dir="ltr">{formatWarehouseLotTotals(sum.lotTotalsByUnit ?? [], "dispatched")}</dd></div>
                    <div className="flex justify-between gap-2"><dt className="text-slate-600">{tr("wh_balance", "Balance in warehouse")}</dt><dd className="font-mono font-black text-blue-800" dir="ltr">{formatWarehouseLotTotals(sum.lotTotalsByUnit ?? [], "remaining")}</dd></div>
                    <div className="flex justify-between gap-2"><dt className="text-slate-600">{tr("wh_gross_net_bal", "Gross / Net balance")}</dt><dd className="font-mono font-bold" dir="ltr">{sum.grossWeightKg == null ? "—" : `${fmtNum(sum.grossWeightKg)} kg`} / {sum.netWeightKg == null ? "—" : `${fmtNum(sum.netWeightKg)} kg`}</dd></div>
                    <div className="flex justify-between gap-2"><dt className="text-slate-600">{tr("col_goods_name", "Goods name")}</dt><dd className="text-end font-bold">{localizeGoods(uniqueGoods, s.lang)}</dd></div>
                    <div className="flex justify-between gap-2"><dt className="text-slate-600">{tr("col_lot_name", "Lot")}</dt><dd className="text-end font-mono font-bold" dir="ltr">{uniqueLots}</dd></div>
                    <div className="flex justify-between gap-2"><dt className="text-slate-600">{wording.dateIn} · {wording.dateOut}</dt><dd className="font-mono font-bold" dir="ltr">{stockDates.dateIn ?? "—"} · {stockDates.dateOut ?? "—"}</dd></div>
                  </dl>
                </section>
              </div>

              {lotFilter ? (
                <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-100 px-2.5 py-1 text-blue-900 dark:bg-blue-950 dark:text-blue-200">
                    {tr("col_lot_no", "LOT NO.")} <bdi dir="ltr" className="font-mono">{lotFilter}</bdi>
                    <button type="button" aria-label={tr("wl_clear_lot", "Show all lots")} onClick={() => setLotFilter("")}><X className="h-3.5 w-3.5" aria-hidden /></button>
                  </span>
                </div>
              ) : null}

              {view === "moves" ? (
                <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700">
                  <table className="w-full min-w-[1000px] border-collapse text-[11.5px]" data-testid="wh-ledger-table">
                    <thead className="bg-teal-900 text-[10px] font-black uppercase text-white dark:bg-teal-950">
                      <tr>
                        <th className={`${h} w-[1%] whitespace-nowrap`}>{tr("col_lot_no", "LOT NO.")}<span className="block font-semibold normal-case opacity-80">{s.tGlobal("common.date", "Date")}</span></th>
                        <th className={`${h} w-[1%] whitespace-nowrap`}>{tr("col_movement", "MOVEMENT")}</th>
                        <th className={`${h} w-[1%]`}>{tr("wh_doc_entry", "DOCUMENT / ENTRY")}</th>
                        <th className={`${h} w-[1%]`}>{tr("wh_container_truck", "CONTAINER / TRUCK")}</th>
                        <th className={`${h} w-[1%]`}>{tr("col_goods_name", "GOODS NAME")}</th>
                        <th className={`${h} w-[1%]`}>{tr("wh_brand_size", "BRAND / SIZE")}</th>
                        <th className={`${h} w-[1%] whitespace-nowrap`}>{tr("wl_in_date", "IN date")}</th>
                        <th className={`${h} w-[1%] whitespace-nowrap text-end`}>{tr("wl_in_qty", "IN qty")}</th>
                        <th className={`${h} w-[1%] whitespace-nowrap`}>{tr("wl_out_date", "OUT date")}</th>
                        <th className={`${h} w-[1%] whitespace-nowrap text-end`}>{tr("wl_out_qty", "OUT qty")}</th>
                        <th className={`${h} w-[1%] whitespace-nowrap text-end`}>{tr("col_balance", "BALANCE")}</th>
                        <th className={`${h} w-[1%] whitespace-nowrap`}>
                          <span className="inline-flex items-center gap-1">{tr("wl_bill_col", "Bill")}<WarehouseBillsIcon count={bills.length} onClick={() => setBillsPanel({})} lang={lang} /></span>
                        </th>
                        <th scope="col" className={`${h} w-[1%] text-center`}><span className="sr-only">{tr("col_actions", "Actions")}</span></th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr className="bg-slate-100 font-black dark:bg-slate-800">
                        <td colSpan={10} className={c}>{tr("wl_opening", "Opening balance")}{from ? <> · <bdi dir="ltr" className="font-mono">{shortDay(from)}</bdi></> : null}</td>
                        <td className={`${c} whitespace-nowrap text-end font-mono`} dir="ltr">{formatUnitQty(ledger.opening, fmtQty)}</td>
                        <td className={c} colSpan={2} />
                      </tr>
                      {ledger.rows.length === 0 ? (
                        <tr><td colSpan={13} className={`${c} p-6 text-center text-slate-400`}>{tr("wh_no_movements", "No movements recorded for this warehouse in the selected period.")}</td></tr>
                      ) : ledger.rows.map((r) => {
                        const m = r.movement.row;
                        const direction = r.movement.direction;
                        const isIn = direction === "in";
                        const isOut = direction === "out";
                        const kind: "receipt" | "loading" = isOut ? "loading" : "receipt";
                        const viewRow = { kind, id: m.id, fallbackRow: m };
                        const menu = rowMenu?.id === m.id ? rowMenu : null;
                        const menuId = `wh-actions-${currentId}-${m.id}`;
                        const doc = r.movement.document || "—";
                        const day = shortDay(m.movement_date);
                        const lotBills = r.movement.lotRef ? numberedBills.filter((b) => b.lotRefs.includes(r.movement.lotRef)) : [];
                        const qtyBtn = (dir: "in" | "out", qty: number) => (
                          <button type="button" data-testid={`wh-qty-${dir}`} onClick={(event) => { event.stopPropagation(); setQtyPanel({ dir, lotRef: r.movement.lotRef, focusId: m.id }); }}
                            className={`font-mono font-bold underline decoration-dotted ${dir === "in" ? "text-emerald-700" : "text-rose-700"}`}>{fmtQty(qty)}</button>
                        );
                        return (
                          <tr key={m.id} onClick={() => setSelectedMovement(viewRow)}
                            className={`cursor-pointer transition hover:bg-blue-50/50 dark:hover:bg-slate-800/50 ${highlightOutgoing && isOut ? "bg-amber-50/70 dark:bg-amber-950/20" : ""}`}>
                            <td className={`${c} whitespace-nowrap font-mono`} dir="ltr">
                              <button type="button" className="block font-black text-blue-700 underline decoration-dotted dark:text-blue-300" onClick={(event) => { event.stopPropagation(); setQtyPanel({ dir: isOut ? "out" : "in", lotRef: r.movement.lotRef, focusId: m.id }); }}>{r.movement.lotRef || "—"}</button>
                              <span className="block text-[10.5px] text-slate-500">{day}</span>
                            </td>
                            <td className={`${c} whitespace-nowrap`}>
                              <span className={`inline-block rounded-full px-1.5 py-0.5 text-[10px] font-black uppercase ${isIn ? "bg-emerald-100 text-emerald-800" : isOut ? "bg-amber-100 text-amber-800" : "bg-slate-100 text-slate-700"}`}>
                                {movementName(direction, m.movement_type)}
                              </span>
                            </td>
                            <td className={`${c} font-mono font-bold text-blue-700`} dir="ltr">
                              <button type="button" className="break-all text-start underline decoration-dotted" onClick={(event) => { event.stopPropagation(); setSelectedMovement(viewRow); }}>{doc}</button>
                            </td>
                            <td className={`${c} max-w-[8rem] break-all font-mono text-[10.5px] font-bold`} dir="ltr">{r.movement.containerOrTruck || "—"}</td>
                            <td className={`${c} max-w-[8rem] font-bold text-slate-900 dark:text-slate-100`}>{localizeGoods(m.goods_name, s.lang) || "—"}</td>
                            <td className={`${c} text-[10.5px] font-semibold text-slate-600 dark:text-slate-300`}>{m.variation_name || "—"}</td>
                            <td className={`${c} whitespace-nowrap font-mono text-emerald-800 dark:text-emerald-200`} dir="ltr">{isIn ? day : ""}</td>
                            <td className={`${c} whitespace-nowrap text-end`} dir="ltr">{r.inQty ? qtyBtn("in", r.inQty) : ""}</td>
                            <td className={`${c} whitespace-nowrap font-mono text-rose-800 dark:text-rose-200`} dir="ltr">{isOut ? day : ""}</td>
                            <td className={`${c} whitespace-nowrap text-end`} dir="ltr">{r.outQty ? qtyBtn("out", r.outQty) : ""}</td>
                            <td className={`${c} whitespace-nowrap text-end font-mono font-black text-slate-900 dark:text-white`} dir="ltr">{r.balance === 0 ? "NIL" : fmtQty(r.balance)} <span className="text-[10px] font-bold text-slate-500">{r.unit}</span></td>
                            <td className={`${c} min-w-[20rem] p-0.5`} data-testid="wh-row-bill" onClick={(event) => event.stopPropagation()}>
                              {lotBills.length ? (
                                <div className="grid gap-0.5">
                                  {lotBills.map((b) => <WarehouseBillPackets key={b.id} bill={b} lang={lang} onOpen={() => setBillsPanel({ lotRef: r.movement.lotRef || undefined })} />)}
                                </div>
                              ) : <span className="px-1 text-slate-400">—</span>}
                            </td>
                            <td data-wh-row-actions className={`${c} text-center`} onClick={(event) => event.stopPropagation()}>
                              <button type="button" aria-label={`${tr("col_actions", "Actions")}: ${doc}`} aria-expanded={Boolean(menu)} aria-controls={menu ? menuId : undefined}
                                onClick={(event) => toggleMenu(m.id, event.currentTarget)}
                                className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg bg-teal-900 text-white hover:bg-teal-800 sm:min-h-7 sm:min-w-7">
                                <MoreVertical className="h-3.5 w-3.5" aria-hidden />
                              </button>
                              {menu && (
                                <div role="group" aria-label={tr("col_actions", "Actions")} id={menuId}
                                  className="fixed z-[70] w-48 rounded-xl border border-slate-200 bg-white p-1.5 text-start text-xs shadow-xl dark:border-slate-700 dark:bg-slate-900"
                                  style={{ left: menu.left, top: menu.top, transform: menu.above ? "translateY(-100%)" : undefined }}>
                                  <button type="button" onClick={() => { setRowMenu(null); setSelectedMovement({ ...viewRow, openPrintMenu: true }); }} className="flex min-h-10 w-full items-center gap-2 rounded-lg px-2.5 font-semibold hover:bg-slate-100 dark:hover:bg-slate-800">
                                    <Printer className="h-3.5 w-3.5 text-slate-600" aria-hidden /><span>{wording.print}</span>
                                  </button>
                                  <button type="button" onClick={() => { setRowMenu(null); setBillsPanel({ lotRef: r.movement.lotRef || undefined }); }} className="flex min-h-10 w-full items-center gap-2 rounded-lg px-2.5 font-semibold hover:bg-slate-100 dark:hover:bg-slate-800">
                                    <FileText className="h-3.5 w-3.5 text-blue-600" aria-hidden /><span>{wording.bill}</span>
                                  </button>
                                  <button type="button" disabled className="flex min-h-10 w-full items-center gap-2 rounded-lg px-2.5 font-semibold opacity-50">
                                    <ArrowLeft className="h-3.5 w-3.5" aria-hidden /><span>{wording.transfer}</span>
                                  </button>
                                  {r.movement.lotRef ? (
                                    <button type="button" onClick={() => { setRowMenu(null); setLotFilter(r.movement.lotRef); }} className="flex min-h-10 w-full items-center gap-2 rounded-lg px-2.5 font-semibold hover:bg-slate-100 dark:hover:bg-slate-800">
                                      <Search className="h-3.5 w-3.5" aria-hidden /><span>{tr("wl_only_lot", "Only this lot")}</span>
                                    </button>
                                  ) : null}
                                </div>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                      <tr className="bg-slate-100 font-black dark:bg-slate-800">
                        <td colSpan={7} className={c}>{tr("wl_closing", "Closing balance")}{to ? <> · <bdi dir="ltr" className="font-mono">{shortDay(to)}</bdi></> : null}</td>
                        <td className={`${c} whitespace-nowrap text-end font-mono text-emerald-700`} dir="ltr">{formatUnitQty(ledger.totalIn, fmtQty)}</td>
                        <td className={c} />
                        <td className={`${c} whitespace-nowrap text-end font-mono text-rose-700`} dir="ltr">{formatUnitQty(ledger.totalOut, fmtQty)}</td>
                        <td className={`${c} whitespace-nowrap text-end font-mono`} dir="ltr">{formatUnitQty(ledger.closing, fmtQty)}</td>
                        <td className={c} colSpan={2} />
                      </tr>
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700">
                  <table className="w-full min-w-[860px] border-collapse text-[11.5px]">
                    <thead className="bg-teal-900 text-[10px] font-black uppercase text-white dark:bg-teal-950">
                      <tr>
                        <th className={h}>{tr("col_lot_no", "LOT NO.")}<span className="block font-semibold normal-case opacity-80">{tr("col_goods_name", "GOODS NAME")}</span></th>
                        <th className={`${h} w-[1%] whitespace-nowrap`}>{wording.dateIn}</th>
                        <th className={`${h} w-[1%] whitespace-nowrap`}>{wording.dateOut}</th>
                        <th className={`${h} w-[1%] whitespace-nowrap text-end`}>{tr("wl_opening", "Opening balance")}</th>
                        <th className={`${h} w-[1%] whitespace-nowrap text-end`}>{tr("wh_in", "IN")}</th>
                        <th className={`${h} w-[1%] whitespace-nowrap text-end`}>{tr("wh_out", "OUT")}</th>
                        <th className={`${h} w-[1%] whitespace-nowrap text-end`}>{tr("col_balance", "BALANCE")}</th>
                        <th className={h}>{tr("wl_lot_billed", "Billed")}</th>
                        <th scope="col" className={`${h} w-[1%] text-center`}><WarehouseBillsIcon count={bills.length} onClick={() => setBillsPanel({})} lang={lang} /></th>
                      </tr>
                    </thead>
                    <tbody>
                      {lotLines.length === 0 ? <tr><td colSpan={9} className={`${c} p-6 text-center text-slate-400`}>{tr("wh_no_movements", "No movements recorded for this warehouse in the selected period.")}</td></tr> : null}
                      {lotLines.map((l) => (
                        <tr key={`${l.lotRef}-${l.unit}`} className="cursor-pointer hover:bg-blue-50/50 dark:hover:bg-slate-800/50" onClick={() => { if (l.lotRef !== "—") setLotFilter(l.lotRef); setView("moves"); }}>
                          <td className={c}>
                            <span className="block font-mono font-black text-blue-700 dark:text-blue-300" dir="ltr">{l.lotRef}</span>
                            <span className="block font-bold">{localizeGoods(l.goodsName, s.lang) || "—"}{l.detail ? <span className="font-semibold text-slate-500"> · {l.detail}</span> : null}</span>
                          </td>
                          <td className={`${c} whitespace-nowrap font-mono text-emerald-800`} dir="ltr">{shortDay(l.firstIn)}</td>
                          <td className={`${c} whitespace-nowrap font-mono text-rose-800`} dir="ltr">{shortDay(l.lastOut)}</td>
                          <td className={`${c} whitespace-nowrap text-end font-mono`} dir="ltr">{fmtQty(l.opening)}</td>
                          <td className={`${c} whitespace-nowrap text-end font-mono font-bold text-emerald-700`} dir="ltr">{l.qtyIn ? fmtQty(l.qtyIn) : ""}</td>
                          <td className={`${c} whitespace-nowrap text-end font-mono font-bold text-rose-700`} dir="ltr">{l.qtyOut ? fmtQty(l.qtyOut) : ""}</td>
                          <td className={`${c} whitespace-nowrap text-end font-mono font-black`} dir="ltr">{l.closing === 0 ? "NIL" : fmtQty(l.closing)} <span className="text-[10px] text-slate-500">{l.unit}</span></td>
                          <td className={c} onClick={(e) => e.stopPropagation()}>
                            {l.bills.length === 0 ? <span className="text-slate-400">{tr("wl_not_billed", "Not billed")}</span> : (
                              <button type="button" onClick={() => setBillsPanel({ lotRef: l.lotRef })} className="text-start">
                                {l.billedByCurrency.map((b) => <span key={b.currency} className="block whitespace-nowrap font-mono font-black text-violet-700" dir="ltr">{b.currency} {fmtNum(b.amount)}</span>)}
                                <span className="block font-mono text-[10.5px] text-slate-500" dir="ltr">{l.bills.map((b) => b.billNo).join(", ")}</span>
                              </button>
                            )}
                          </td>
                          <td className={c} />
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          ) : null}
        </div>
      </div>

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

      {qtyPanel && detail && (
        <WarehouseLotQtyPanel detail={detail} dir={qtyPanel.dir} lotRef={qtyPanel.lotRef} focusId={qtyPanel.focusId} pageDir={dir} lang={lang}
          onOpenEntry={(id, k) => { setQtyPanel(null); setSelectedMovement({ kind: k, id }); }} onClose={() => setQtyPanel(null)} />
      )}

      {billsPanel && (
        <WarehouseBillsPanel warehouseId={currentId} warehouseName={w?.warehouse_name ?? ""} bills={bills} lotRef={billsPanel.lotRef}
          dateFrom={from || undefined} dateTo={to || undefined} lang={lang} dir={dir} onClose={() => setBillsPanel(null)} />
      )}

      {chargesOpen && (
        <WarehouseMonthlyChargesModal
          open={true}
          warehouseId={currentId}
          lotKey={lotFilter}
          dateFrom={from || undefined}
          dateTo={to || undefined}
          dir={dir}
          lang={lang}
          tr={tr}
          onClose={() => setChargesOpen(false)}
          onInvoiceChanged={() => setReload((n) => n + 1)}
        />
      )}
    </div>
  );
}
