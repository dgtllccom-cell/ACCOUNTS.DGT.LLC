"use client";

import React, { useState } from "react";
import { Eye, Printer, ArrowRightLeft, CheckCircle2, Circle, Download, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { t as tUi } from "@/lib/i18n/ui";
import { translateHeader } from "@/lib/i18n/table-headers";
import { printDomFragmentViaModal } from "@/lib/reports/print-dom-fragment";
import { InvoiceDocumentView } from "@/components/invoices/invoice-document-view";
import { SalesBookingDocumentView } from "./sales-booking-document-view";
import { SalesBookingGoodsReport } from "./sales-booking-goods-report";
import { salesPlanLabel, SalesPlanIdentity, SalesPlanReportNotes, SalesPlanSummaries, SalesPlanTransferEvidence } from "./sales-booking-plan-b";
import { salesBookingReadiness, salesBookingTotals } from "@/lib/sales/plan-b";
import { SalesBookingTransferReport, isHalfPostedSalesTransfer } from "./sales-booking-transfer-report";
import { SalesBookingContract } from "./sales-booking-contract";

export function SalesBookingStep5({
  form, goodsEntries = [], lang = "en", onBack, onSaveDraft, onPreviewPdf,
  onTransfer, onConfirmTransfer, transferConfirmation, useTransferReport = false, isTransferred = false, savingOrder = false,
  planB = false, savedSteps = [], order, onPrint, onDownloadPdf,
}) {
  const [invoiceOpen, setInvoiceOpen] = useState(false);
  const [documentOpen, setDocumentOpen] = useState(false);
  const [documentAction, setDocumentAction] = useState(null);
  const openDocument = (action = null) => {
    setDocumentAction(action);
    setDocumentOpen(true);
  };
  const [transferReview, setTransferReview] = useState(false);
  const [transferError, setTransferError] = useState("");
  const [viewOpen, setViewOpen] = useState(false);
  const [showConversion, setShowConversion] = useState(true);
  const tr = label => planB ? salesPlanLabel(lang, label) : translateHeader(lang, label);
  const title = tUi(lang, "sales.booking_order_title", "Sales Booking Order");
  const transfer = onTransfer || onConfirmTransfer;
  const status = isTransferred
    ? tUi(lang, "sales.transferred_status_word", "Transferred")
    : tUi(lang, "sales.pending_transfer_status_word", "Pending Transfer");
  const openTransferReview = () => {
    setTransferError("");
    setTransferReview(true);
  };
  const confirmTransfer = async () => {
    setTransferError("");
    try {
      await transfer();
    } catch (error) {
      setTransferError(error.message);
    }
  };
  const documentOrder = { ...order, sales_order_no: transferConfirmation?.salesOrderNo || form.salesOrderNo,
    form_data: { ...order?.form_data, form, goodsEntries } };
  const completeness = salesBookingReadiness(form, goodsEntries, savedSteps);
  const totals = salesBookingTotals(form, goodsEntries);
  const moneyText = map => Array.from(map, ([currency, value]) => `${currency} ${value.toLocaleString(lang, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`).join(" · ") || "—";
  const blocked = isHalfPostedSalesTransfer(documentOrder);
  const checklist = [
    ["Booking Details", completeness.booking], ["Customer Account (DR)", completeness.customer], ["Sales Account (CR)", completeness.sales],
    ["Goods Entry Details", completeness.goods], ["Shipping Information", completeness.shipping],
    ["Payment Information", completeness.payment], ["Final Review & Reports", completeness.review],
  ];
  const preview = () => {
    if (useTransferReport) openDocument();
    else setViewOpen(true);
    onPreviewPdf?.();
  };

  return (
    <div data-sales-plan-step={planB ? 5 : undefined} className="grid items-start gap-3 lg:grid-cols-[minmax(240px,310px)_minmax(0,1fr)]">
      {planB ? <aside className="min-w-0 space-y-3 rounded-2xl border border-blue-800 bg-[#092042] p-3 text-white shadow-sm print:hidden">
        <h3 className="flex gap-2 rounded-lg bg-blue-800 px-3 py-2 text-sm font-bold"><FileText className="size-4" aria-hidden="true" />{tr("Final Verification & Transfer")}</h3>
        <ul className="divide-y divide-blue-800 overflow-hidden rounded-lg border border-blue-800 text-xs">
          {checklist.map(([item, done]) => <li key={item} className="flex items-center gap-2 px-3 py-2">
            {done ? <CheckCircle2 className="size-4 shrink-0 text-emerald-300" aria-hidden="true" /> : <Circle className="size-4 shrink-0 text-slate-400" aria-hidden="true" />}
            <span>{tr(item)}</span><span className="ms-auto text-end text-blue-100">{tr(done ? "Complete" : "Pending")}</span>
          </li>)}
        </ul>
        <dl className="space-y-1 rounded-lg border border-blue-800 bg-blue-950 px-3 py-2 text-xs">
          <dt>{tr("Total Sales Amount")}</dt><dd className="font-semibold"><bdi>{moneyText(totals.original)}</bdi></dd>
          <dt>{tr("Final Amount")}</dt><dd className="text-sm font-bold text-emerald-200"><bdi>{moneyText(totals.settlement)}</bdi></dd>
        </dl>
        {!completeness.stockMixSupported && !isTransferred && <p role="status" className="rounded-lg border border-amber-500 p-2 text-xs text-amber-100">
          {tr("Separate managed and legacy stock into different bookings before transfer.")}
        </p>}
        <div className="grid gap-2">
          <Button type="button" className="min-h-11 whitespace-normal bg-emerald-700 px-2 text-white hover:bg-emerald-600"
            disabled={savingOrder || (!isTransferred && !blocked && (!transfer || !completeness.ready))}
            onClick={openTransferReview}>
            <ArrowRightLeft className="size-4 shrink-0" aria-hidden="true" />
            {isTransferred || blocked ? tr("Transfer Status") : tUi(lang, "sales.confirm_transfer_btn", "CONFIRM & TRANSFER")}
          </Button>
          <Button type="button" variant="outline" onClick={preview} className="min-h-11 text-foreground"><Eye className="size-4" aria-hidden="true" />{tUi(lang, "acct.print_preview", "Preview PDF")}</Button>
          <Button type="button" variant="outline" onClick={planB ? () => openDocument("print") : onPrint} className="min-h-11 text-foreground"><Printer className="size-4" aria-hidden="true" />{tUi(lang, "common.print", "Print")}</Button>
          <Button type="button" variant="outline" onClick={planB ? () => openDocument("pdf") : onDownloadPdf} className="min-h-11 text-foreground"><Download className="size-4" aria-hidden="true" />{tUi(lang, "pa.pdf_download", "Download PDF")}</Button>
          <div className="grid grid-cols-2 gap-2">
            <Button type="button" variant="outline" className="min-h-11 text-foreground" onClick={onBack}>{tr("Back")}</Button>
            <Button type="button" variant="outline" className="min-h-11 whitespace-normal text-foreground" disabled={!onSaveDraft || blocked} onClick={onSaveDraft}>{tr("Save Draft")}</Button>
          </div>
        </div>
      </aside> : <section aria-labelledby="sales-booking-step5-document" className="min-w-0 rounded-xl border bg-card">
        <h4 id="sales-booking-step5-document" className="rounded-t-xl bg-[#09274c] px-3 py-2 text-sm font-bold text-white">{title}</h4>
        <div className="space-y-3 p-3">
          <dl className="grid grid-cols-2 gap-2 text-xs">
            {[
              ["Booking No", form.salesOrderNo], ["Customer Account (DR)", form.customerAccountName],
              ["Payment Type", form.paymentType], ["Status", status],
            ].map(([label, value]) => (
              <div key={label} className="min-w-0 rounded-md border p-2">
                <dt className="text-muted-foreground">{tr(label)}</dt><dd className="break-words font-semibold"><bdi>{value || "—"}</bdi></dd>
              </div>
            ))}
          </dl>
          <div className="flex items-center justify-between gap-2 rounded-md border p-2 text-xs">
            <span>{tr("Sales Contract")}<br /><bdi>{form.salesContractNo || form.salesOrderNo || "—"}</bdi></span>
            <Button type="button" variant="outline" size="sm" onClick={preview}>
              <Eye className="h-4 w-4" aria-hidden="true" />{tUi(lang, "common.view", "View")}
            </Button>
          </div>
          <Button type="button" className="w-full" disabled={!transfer || savingOrder || isTransferred} onClick={useTransferReport ? openTransferReview : transfer}>
            <ArrowRightLeft className="h-4 w-4" aria-hidden="true" />
            {isTransferred ? status : tUi(lang, "nav.sales_transfer_payment", "Sales Transfer Payment")}
          </Button>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" onClick={onBack}>{tr("Back")}</Button>
            <Button type="button" variant="outline" size="sm" disabled={!onSaveDraft} onClick={onSaveDraft}>{tr("Save Draft")}</Button>
          </div>
        </div>
      </section>}
      {useTransferReport && <SalesBookingTransferReport
        open={transferReview} onClose={() => setTransferReview(false)} form={form} goods={goodsEntries}
        planB={planB} order={planB ? documentOrder : undefined}
        confirmation={transferConfirmation} busy={savingOrder} lang={lang} error={transferError}
        onPost={planB && (isTransferred || blocked || !completeness.ready) ? undefined : confirmTransfer}
        onDocument={() => { setTransferReview(false); setDocumentOpen(true); }}
      />}
      {useTransferReport && <SalesBookingDocumentView
        open={documentOpen} initialAction={planB ? documentAction : null} onClose={() => setDocumentOpen(false)} lang={lang}
        order={documentOrder}
        onInvoice={() => { setDocumentOpen(false); setInvoiceOpen(true); }}
      />}
      {invoiceOpen && <InvoiceDocumentView
        isOpen onClose={() => { setInvoiceOpen(false); setDocumentOpen(true); }} source="sales_order"
        record={documentOrder} title={tr("Sales Booking Invoice")} companyId={form.salesCompanyId || null}
        scope={{ countryBranchId: form.countryBranchId || null, cityBranchId: form.cityBranchId || null, countryName: form.countryName || null, branchName: form.branchName || null }}
      />}
      {planB ? <section id="sales-booking-voucher-root" className="min-w-0 space-y-3 rounded-xl border bg-card p-3">
        <div className="flex flex-wrap items-start justify-between gap-2 rounded-lg bg-blue-50 p-3 text-blue-950 dark:bg-blue-950 dark:text-blue-100">
          <div className="min-w-0">
            <p className="text-base font-bold">{form.branchCompanyName || form.salesCompanyName || "—"}</p>
            <p className="text-xs">{form.branchCompanyAddress || form.salesCompanyAddress}</p>
          </div>
          <div className="text-end">
            <h3 className="text-sm font-bold">{tr("Final Voucher")}</h3>
            <bdi className="text-xs">{form.salesOrderNo || "—"}</bdi>
          </div>
        </div>
        <SalesPlanIdentity form={form} lang={lang} />
        <SalesBookingGoodsReport form={form} goodsEntries={goodsEntries} lang={lang} showSummary={false} showPriceBasis showOrigin />
        <SalesPlanSummaries form={form} goodsEntries={goodsEntries} lang={lang} notes />
        <SalesPlanReportNotes form={form} lang={lang} fields={["notifyPartyReport"]} />
        <div className="min-w-0 rounded-lg border bg-card p-3 text-xs">
          <h4 className="font-bold">{tUi(lang, "pbrep.journal_narration", "Journal Report / Narration")}</h4>
          <p className="mt-1 whitespace-pre-wrap break-words">{form.salesReportRemarks || form.remarks || "—"}</p>
        </div>
        {isTransferred && <SalesPlanTransferEvidence lang={lang} isTransferred order={order} confirmation={transferConfirmation} />}
      </section> : <section className="min-w-0 rounded-xl border bg-card">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-t-xl bg-blue-50 p-3 dark:bg-slate-800">
          <h3 className="text-sm font-bold">{tr("Sales Contract")}</h3>
          {viewOpen && <Button type="button" variant="outline" size="sm"
            onClick={() => printDomFragmentViaModal("sales-booking-contract-print", tr("Sales Contract"), { lang, orientation: "portrait" })}>
            <Printer className="h-4 w-4" aria-hidden="true" />{tUi(lang, "common.print", "Print")} / PDF
          </Button>}
        </div>
        {viewOpen && <div className="space-y-3 bg-slate-100 p-3 dark:bg-slate-950">
          <label className="flex flex-wrap items-center gap-2 text-xs font-semibold">
            <input type="checkbox" checked={showConversion} onChange={event => setShowConversion(event.target.checked)} />
            {tr("Exchange Rate")} / {tr("Final Amount")}
          </label>
          <SalesBookingContract form={form} goodsEntries={goodsEntries} lang={lang} showConversion={showConversion} />
        </div>}
      </section>}
    </div>
  );
}
