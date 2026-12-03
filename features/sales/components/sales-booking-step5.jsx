"use client";

import React, { useEffect, useMemo, useState } from "react";
import { ArrowLeftRight, CheckSquare, ChevronLeft, Download, Eye, FileCheck2, Printer, RotateCcw, Search, Trash2, XCircle } from "lucide-react";
import { getBookingCurrencies } from "@/lib/sales/booking-currencies";
import { printDomFragmentViaModal } from "@/lib/reports/print-dom-fragment";
import { InvoiceDocumentView } from "@/components/invoices/invoice-document-view";
import { cn } from "@/lib/utils";
import { SalesBookingDocumentView } from "./sales-booking-document-view";
import {
  SbkCard, SbkField, SbkFrame, SbkPanelTitle, SbkReportBox, SbkRightSide, SbkRows, SbkSection, optionLabel, sbkInput, sbkMoney, sbkTotals, useAccountScopeIssues, useSbk,
} from "./sales-booking-shell";
import { salesBookingStep3Missing } from "./sales-booking-step3";

const CHECKS = [
  ["accounts", "sbk.chk_accounts"], ["goods", "sbk.chk_goods"], ["currency", "sbk.chk_currency"],
  ["shipping", "sbk.chk_shipping"], ["reports", "sbk.chk_reports"],
];

/** Which "Check before transfer" items the saved data actually satisfies (an item that is not ready cannot be ticked). */
export function salesBookingTransferReadiness(form, goodsEntries = [], savedSteps = [], isLocalSale = false) {
  const { sales, final, rate } = getBookingCurrencies(form);
  return {
    accounts: Boolean(form.customerAccountNo && form.salesAccountNo && form.customerAccountNo !== form.salesAccountNo),
    goods: goodsEntries.length > 0 && goodsEntries.every((g) => Number(g.qtyNo ?? g.quantity) > 0 && Number(g.totalAmount) > 0),
    currency: Boolean(sales && final && rate.ok),
    shipping: Boolean(form.paymentType) && salesBookingStep3Missing(form, isLocalSale).length === 0,
    reports: savedSteps.includes(4),
  };
}

function usePostingHistory(orderId, refreshKey, lang) {
  const [state, setState] = useState({ status: "idle", data: null });
  useEffect(() => {
    if (!orderId) { setState({ status: "idle", data: null }); return; }
    let cancelled = false;
    setState((p) => ({ ...p, status: "loading" }));
    fetch(`/api/erp/sales/orders/${encodeURIComponent(orderId)}/posting-history?lang=${encodeURIComponent(lang)}`, { credentials: "same-origin" })
      .then((r) => r.json().then((j) => ({ ok: r.ok && j?.ok, data: j?.data })))
      .then(({ ok, data }) => { if (!cancelled) setState({ status: ok ? "ok" : "error", data: ok ? data : null }); })
      .catch(() => { if (!cancelled) setState({ status: "error", data: null }); });
    return () => { cancelled = true; };
  }, [orderId, refreshKey, lang]);
  return state;
}

const fmtDate = (value) => {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? String(value).slice(0, 10) : d.toISOString().slice(0, 10);
};

export function SalesBookingStep5({
  form, setForm, goodsEntries = [], lang = "en", onBack, onConfirmTransfer, isTransferred = false, savingOrder = false,
  savedOrderId = "", savedSteps = [], stepHeader, isLocalSale = false, onSendBack, onRequestChanges, useTransferReport = true,
  savedReports = [], onDeleteReport,
}) {
  const s = useSbk(lang);
  const [checked, setChecked] = useState({});
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [documentOpen, setDocumentOpen] = useState(false);
  const [invoiceOpen, setInvoiceOpen] = useState(false);
  const posting = usePostingHistory(isTransferred ? savedOrderId : "", `${refresh}|${isTransferred}`, lang);
  const scopeIssue = useAccountScopeIssues(form, lang);
  const otherBranch = !isTransferred && (scopeIssue.customer || scopeIssue.sales);
  const ready = useMemo(() => {
    const saved = salesBookingTransferReadiness(form, goodsEntries, savedSteps, isLocalSale);
    return { ...saved, accounts: saved.accounts && !otherBranch };
  }, [form, goodsEntries, savedSteps, isLocalSale, otherBranch]);
  const allConfirmed = CHECKS.every(([key]) => ready[key] && checked[key]);
  const canTransfer = allConfirmed && !isTransferred && !savingOrder && Boolean(onConfirmTransfer);
  const totals = sbkTotals(form, goodsEntries);
  const rz = posting.data?.roznamcha ?? null;
  const lines = posting.data?.voucherLines ?? [];

  const transfer = async () => {
    if (!canTransfer) return;
    setError("");
    try {
      await onConfirmTransfer();
      setRefresh((n) => n + 1);
    } catch (err) {
      setError(err?.message || s("sbk.transfer_failed"));
    }
  };
  const printVoucher = () => printDomFragmentViaModal("sbk-roznamcha-voucher", s("sbk.print_voucher"), { lang });
  const documentOrder = { sales_order_no: form.salesOrderNo, form_data: { form, goodsEntries } };
  const reviewLabel = form.reviewStatus === "sent_back" ? s("sbk.review_sent_back") : form.reviewStatus === "changes_requested" ? s("sbk.review_changes_requested") : null;

  const left = (
    <>
      <SbkPanelTitle icon={FileCheck2}>{s("sbk.panel_verify")}</SbkPanelTitle>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" data-testid="sbk-transfer" disabled={!canTransfer} onClick={transfer}
          className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg bg-emerald-700 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50">
          <ArrowLeftRight className="h-4 w-4" aria-hidden="true" />{isTransferred ? s("sbk.transferred") : s("sbk.transfer")}
        </button>
        <button type="button" data-testid="sbk-view" onClick={() => setDocumentOpen(true)}
          className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white text-sm font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
          <Eye className="h-4 w-4" aria-hidden="true" />{s("sbk.view")}
        </button>
      </div>

      <SbkSection icon={FileCheck2} tone="indigo">{s("sbk.booking_details")}</SbkSection>
      <SbkRows rows={[
        [s("sbk.booking_no"), form.salesOrderNo],
        [s("sbk.bill_no"), form.billNo],
        [s("sbk.customer_dr"), form.customerAccountName],
        [s("sbk.sales_account_cr_short"), form.salesAccountName],
        [s("sbk.payment_type"), form.paymentType ? optionLabel(lang, "pay", form.paymentType) : null],
        [s("sbk.final_amount"), totals.finalText, { strong: true }],
        [s("sbk.status"), isTransferred ? s("sbk.transferred") : reviewLabel || s("sbk.pending_transfer")],
      ]} />

      <SbkSection icon={Search} tone="indigo">{s("sbk.check_before_transfer")}</SbkSection>
      <ul data-testid="sbk-checklist" className="space-y-1.5">
        {CHECKS.map(([key, labelKey]) => {
          const ok = ready[key];
          const on = isTransferred || (ok && Boolean(checked[key]));
          return (
            <li key={key}>
              <label className={cn("flex items-center gap-2 rounded-lg border px-2.5 py-2 text-xs", ok ? "border-slate-200 dark:border-slate-700" : "border-amber-200 bg-amber-50/60 dark:border-amber-900 dark:bg-amber-950/20")}>
                <input type="checkbox" data-testid={`sbk-check-${key}`} checked={on} disabled={!ok || isTransferred}
                  onChange={(e) => setChecked((p) => ({ ...p, [key]: e.target.checked }))} className="h-4 w-4 rounded border-slate-300" />
                <span className="min-w-0 flex-1 font-medium">{s(labelKey)}</span>
                <span className={cn("shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold",
                  on ? "bg-emerald-50 text-emerald-700" : ok ? "bg-slate-100 text-slate-600" : "bg-amber-100 text-amber-800")}>
                  {on ? s("sbk.confirmed") : ok ? s("sbk.pending") : s("sbk.missing")}
                </span>
              </label>
            </li>
          );
        })}
      </ul>
      {otherBranch && (
        <p role="alert" data-testid="sbk-scope-issue" className="rounded-lg border border-red-200 bg-red-50 p-2 text-[11px] font-semibold text-red-700">
          <bdi>{[scopeIssue.customer && form.customerAccountNo, scopeIssue.sales && form.salesAccountNo].filter(Boolean).join(", ")}</bdi>: {s("sbk.account_other_branch")}
        </p>
      )}

      <SbkSection icon={ArrowLeftRight} tone="green">{s("sbk.transfer_roznamcha")}</SbkSection>
      <div data-testid="sbk-transfer-block" className="grid grid-cols-2 gap-2">
        <SbkField label={s("sbk.roznamcha")} className="col-span-2"><input readOnly value={s("sbk.business_roznamcha")} aria-label={s("sbk.roznamcha")} className={sbkInput} /></SbkField>
        <SbkField label={s("sbk.dr_serial")}><input readOnly dir="ltr" data-testid="sbk-dr-serial" value={rz?.debitSerial ?? ""} placeholder="—" aria-label={s("sbk.dr_serial")} className={sbkInput} /></SbkField>
        <SbkField label={s("sbk.cr_serial")}><input readOnly dir="ltr" data-testid="sbk-cr-serial" value={rz?.creditSerial ?? ""} placeholder="—" aria-label={s("sbk.cr_serial")} className={sbkInput} /></SbkField>
        <SbkField label={s("sbk.transfer_date")}><input readOnly dir="ltr" value={fmtDate(rz?.entryDate || rz?.postedAt) ?? ""} placeholder="—" aria-label={s("sbk.transfer_date")} className={sbkInput} /></SbkField>
        <SbkField label={s("sbk.user_name")}><input readOnly value={rz?.userName ?? ""} placeholder="—" aria-label={s("sbk.user_name")} className={sbkInput} /></SbkField>
      </div>
      <p className="rounded-lg border border-dashed border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] text-slate-600 dark:border-slate-700 dark:bg-slate-800/50 dark:text-slate-300">{s("sbk.serials_after_transfer")}</p>

      {error && <p role="alert" data-testid="sbk-transfer-error" className="rounded-lg border border-red-200 bg-red-50 p-2 text-[11px] font-semibold text-red-700">{error}</p>}
      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={onBack} className="inline-flex h-10 items-center justify-center gap-1 rounded-lg border border-slate-300 bg-white text-sm font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
          <ChevronLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />{s("sbk.back")}
        </button>
        <button type="button" data-testid="sbk-confirm-transfer" disabled={!canTransfer} onClick={transfer}
          className="inline-flex h-10 items-center justify-center gap-1 rounded-lg bg-emerald-700 px-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50">
          <ArrowLeftRight className="h-4 w-4" aria-hidden="true" />{savingOrder ? s("sbk.transferring") : s("sbk.confirm_transfer")}
        </button>
      </div>
    </>
  );

  const actionCard = "flex min-w-0 flex-col gap-2 rounded-xl border bg-white p-3 shadow-sm dark:bg-slate-900";
  const th = "whitespace-nowrap px-2 py-2 text-start font-semibold";
  const td = "whitespace-nowrap px-2 py-2";
  const debitTotal = lines.reduce((sum, l) => sum + (Number(l.debit) || 0), 0);
  const creditTotal = lines.reduce((sum, l) => sum + (Number(l.credit) || 0), 0);
  const currencyOf = [...new Set(lines.map((l) => l.currency).filter(Boolean))];
  const total = (value) => (lines.length ? sbkMoney(value, currencyOf.length === 1 ? currencyOf[0] : "") : null);

  return (
    <SbkFrame testId="sbk-step-5" left={left} header={stepHeader}>
      <SbkRightSide form={form} goodsEntries={goodsEntries} lang={lang} reports={{ mode: "view" }}>
        <SbkCard testId="sbk-reviewer-report" title={s("sbk.reviewer_summary")} icon={FileCheck2} tone="amber">
          <SbkReportBox lang={lang} value={form.reviewerReport} rows={3} readOnly={isTransferred} placeholder={s("sbk.reviewer_ph")}
            onChange={(value) => setForm((p) => ({ ...p, reviewerReport: value }))} />
        </SbkCard>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-3 print:hidden">
          <div className={cn(actionCard, "border-emerald-200")}>
            <p className="flex items-center gap-1.5 text-xs font-bold text-emerald-800"><CheckSquare className="h-4 w-4" aria-hidden="true" />{s("sbk.approve_transfer")}</p>
            <p className="text-[11px] text-slate-500">{s("sbk.approve_hint")}</p>
            <button type="button" data-testid="sbk-approve-transfer" disabled={!canTransfer} onClick={transfer}
              className="mt-auto h-10 rounded-lg bg-emerald-700 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50">{s("sbk.approve_transfer")}</button>
          </div>
          <div className={cn(actionCard, "border-amber-200")}>
            <p className="flex items-center gap-1.5 text-xs font-bold text-amber-800"><RotateCcw className="h-4 w-4" aria-hidden="true" />{s("sbk.send_back")}</p>
            <p className="text-[11px] text-slate-500">{s("sbk.send_back_hint")}</p>
            <button type="button" data-testid="sbk-send-back" disabled={isTransferred || savingOrder || !onSendBack} onClick={onSendBack}
              className="mt-auto h-10 rounded-lg border border-amber-300 bg-amber-50 text-sm font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-50">{s("sbk.send_back")}</button>
          </div>
          <div className={cn(actionCard, "border-red-200")}>
            <p className="flex items-center gap-1.5 text-xs font-bold text-red-700"><XCircle className="h-4 w-4" aria-hidden="true" />{s("sbk.request_changes_cancel")}</p>
            <p className="text-[11px] text-slate-500">{s("sbk.request_changes_hint")}</p>
            <button type="button" data-testid="sbk-request-changes" disabled={isTransferred || savingOrder || !onRequestChanges} onClick={onRequestChanges}
              className="mt-auto h-10 rounded-lg border border-red-200 bg-red-50 text-sm font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50">{s("sbk.request_changes")}</button>
          </div>
        </div>

        {savedReports.length > 0 && (
          <SbkCard testId="sbk-saved-reports" title={s("sales.saved_reports_title")} icon={FileCheck2} tone="blue">
            <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
              {savedReports.map((report) => (
                <li key={report.id} className="rounded-lg border border-slate-200 p-2.5 text-xs dark:border-slate-700">
                  <div className="flex items-start justify-between gap-2">
                    <bdi className="min-w-0 break-words font-semibold">{report.name}</bdi>
                    {onDeleteReport && (
                      <button type="button" aria-label={s("common.delete")} title={s("common.delete")} onClick={() => onDeleteReport(report.id)}
                        className="shrink-0 text-red-700 hover:text-red-900 print:hidden"><Trash2 className="h-4 w-4" aria-hidden="true" /></button>
                    )}
                  </div>
                  {report.description && <p className="mt-1 text-slate-600 dark:text-slate-300"><bdi>{report.description}</bdi></p>}
                  <p className="mt-1 text-[11px] text-slate-500"><bdi>{fmtDate(report.createdAt)}</bdi></p>
                </li>
              ))}
            </ul>
          </SbkCard>
        )}

        <section id="sbk-roznamcha-voucher" data-testid="sbk-roznamcha-table" className="min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <h3 className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-100 bg-amber-50/70 px-3 py-2.5 text-sm font-bold text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
            <span>{s("sbk.roznamcha_entry_after")}</span>
            {rz?.voucherNo && <bdi className="font-mono text-xs font-semibold">{s("sbk.voucher_no")}: {rz.voucherNo}</bdi>}
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800">
                <tr>
                  {["sbk.col_serial", "sbk.col_date", "sbk.col_side", "sbk.account_code", "sbk.account_name", "sbk.col_narration", "sbk.col_debit", "sbk.col_credit", "sbk.col_currency", "sbk.user_name"]
                    .map((key) => <th key={key} scope="col" className={th}>{s(key)}</th>)}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {lines.length > 0 ? lines.map((line, index) => (
                  <tr key={index} data-testid="sbk-roznamcha-row" data-side={line.side}>
                    <td className={td}><bdi>{line.serial ?? "—"}</bdi></td>
                    <td className={td}><bdi>{fmtDate(rz?.entryDate || rz?.postedAt) ?? "—"}</bdi></td>
                    <td className={cn(td, "font-bold", line.side === "debit" ? "text-blue-700" : "text-emerald-700")}>{line.side === "debit" ? s("sbk.dr") : s("sbk.cr")}</td>
                    <td className={td}><bdi>{line.accountCode ?? "—"}</bdi></td>
                    <td className={td}><bdi>{line.accountName ?? "—"}</bdi></td>
                    <td className="min-w-[12rem] px-2 py-2"><bdi>{line.narration ?? "—"}</bdi></td>
                    <td className={td}><bdi>{line.debit ? sbkMoney(line.debit, "") : "—"}</bdi></td>
                    <td className={td}><bdi>{line.credit ? sbkMoney(line.credit, "") : "—"}</bdi></td>
                    <td className={td}><bdi>{line.currency ?? "—"}</bdi></td>
                    <td className={td}><bdi>{rz?.userName ?? "—"}</bdi></td>
                  </tr>
                )) : [["sbk.dr", "sbk.customer_role"], ["sbk.cr", "sbk.sales_role"]].map(([side, role]) => (
                  <tr key={side} className="text-slate-400">
                    <td className={td}>{s(side)}-—</td><td className={td}>—</td>
                    <td className={cn(td, "font-bold", side === "sbk.dr" ? "text-blue-700" : "text-emerald-700")}>{s(side)}</td>
                    <td className={td}>—</td><td className={td}>— ({s(role)})</td><td className={td}>{s("sbk.sales_bill")} —</td>
                    <td className={td}>—</td><td className={td}>—</td><td className={td}>—</td><td className={td}>—</td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="border-t border-slate-200 bg-slate-50 font-bold dark:border-slate-700 dark:bg-slate-800">
                <tr>
                  <td colSpan={6} className={cn(td, "text-end")}>{s("sbk.total")}</td>
                  <td className={td}><bdi>{total(debitTotal) ?? "—"}</bdi></td>
                  <td className={td}><bdi>{total(creditTotal) ?? "—"}</bdi></td>
                  <td className={td} colSpan={2} />
                </tr>
              </tfoot>
            </table>
          </div>
          <p className="border-t border-slate-100 px-3 py-2 text-[11px] text-slate-500 dark:border-slate-800">
            {posting.status === "loading" ? s("sbk.loading") : posting.status === "error" ? (
              <button type="button" onClick={() => setRefresh((n) => n + 1)} className="font-semibold text-red-700 underline">{s("sbk.posting_load_failed")}</button>
            ) : lines.length ? s("sbk.rows_from_db") : s("sbk.rows_after_transfer")}
          </p>
        </section>

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 shadow-sm dark:border-slate-800 dark:bg-slate-900 print:hidden">
          <p className="text-xs text-slate-600 dark:text-slate-300">{s("sbk.check_carefully")}</p>
          <div className="flex gap-2">
            <button type="button" data-testid="sbk-print-voucher" onClick={printVoucher} className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-300 bg-white px-3 text-xs font-semibold hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900"><Printer className="h-3.5 w-3.5" aria-hidden="true" />{s("sbk.print_voucher")}</button>
            <button type="button" onClick={printVoucher} className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-300 bg-white px-3 text-xs font-semibold hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900"><Download className="h-3.5 w-3.5" aria-hidden="true" />{s("sbk.download_pdf")}</button>
          </div>
        </div>
      </SbkRightSide>

      {useTransferReport && <SalesBookingDocumentView open={documentOpen} onClose={() => setDocumentOpen(false)} lang={lang} order={documentOrder}
        onInvoice={() => { setDocumentOpen(false); setInvoiceOpen(true); }} />}
      {!useTransferReport && documentOpen && <SalesBookingDocumentView open onClose={() => setDocumentOpen(false)} lang={lang} order={documentOrder} />}
      {invoiceOpen && <InvoiceDocumentView isOpen onClose={() => { setInvoiceOpen(false); setDocumentOpen(true); }} source="sales_order"
        record={documentOrder} title={s("sbk.sales_invoice")} companyId={form.salesCompanyId || null}
        scope={{ countryBranchId: form.countryBranchId || null, cityBranchId: form.cityBranchId || null, countryName: form.countryName || null, branchName: form.branchName || null }} />}
    </SbkFrame>
  );
}
