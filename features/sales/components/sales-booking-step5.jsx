"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeftRight, BookOpen, ChevronLeft, ExternalLink, FileCheck2, FileText, Save, Search, Trash2 } from "lucide-react";
import { getBookingCurrencies } from "@/lib/sales/booking-currencies";
import { printDomFragmentViaModal } from "@/lib/reports/print-dom-fragment";
import { InvoiceDocumentView } from "@/components/invoices/invoice-document-view";
import { cn } from "@/lib/utils";
import { SalesBookingDocumentView } from "./sales-booking-document-view";
import {
  SbkCard, SbkField, SbkFrame, SbkPanelTitle, SbkRightSide, SbkRows, SbkSection, optionLabel, sbkInput, sbkMoney, sbkTotals, useAccountScopeIssues, useSbk,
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

/** Prints the Business Roznamcha table of the open Step 5 (from the Actions menu). */
export const printSalesBookingVoucher = (title, lang) => printDomFragmentViaModal("sbk-roznamcha-voucher", title, { lang });

export function SalesBookingStep5({
  form, setForm, goodsEntries = [], lang = "en", onBack, onConfirmTransfer, isTransferred = false, savingOrder = false,
  savedOrderId = "", savedSteps = [], stepHeader, isLocalSale = false, useTransferReport = true,
  savedReports = [], onDeleteReport, onSave, documentOpen = false, onDocumentOpenChange,
}) {
  const s = useSbk(lang);
  const [checked, setChecked] = useState({});
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const setDocumentOpen = (open) => onDocumentOpenChange?.(open);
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
  const documentOrder = { sales_order_no: form.salesOrderNo, form_data: { form, goodsEntries } };
  const reviewLabel = form.reviewStatus === "sent_back" ? s("sbk.review_sent_back") : form.reviewStatus === "changes_requested" ? s("sbk.review_changes_requested") : null;

  const smallBtn = "inline-flex h-9 items-center justify-center gap-1 rounded-lg px-2 text-xs font-bold disabled:opacity-50";
  const plain = "border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100";
  // filled by the transfer itself, never typed
  const filled = (labelKey, value, extra = {}) => (
    <SbkField label={s(labelKey)} className={extra.wide ? "col-span-2" : ""}>
      <span className="relative block">
        <input readOnly data-testid={extra.testId} aria-label={s(labelKey)} value={value || ""} placeholder="—" className={cn(sbkInput, "bg-slate-50 font-semibold dark:bg-slate-800", extra.link && value && "pe-8")} />
        {extra.link && value ? <Link href={`/dashboard/roznamcha/reports/business?search=${encodeURIComponent(value)}`} aria-label={`${s(labelKey)} ${value}`} className="absolute inset-y-0 end-2 grid place-items-center text-blue-700"><ExternalLink className="h-3.5 w-3.5" aria-hidden="true" /></Link> : null}
      </span>
    </SbkField>
  );
  const left = (
    <>
      <SbkPanelTitle icon={FileCheck2}>{s("sbk.panel_verify")}</SbkPanelTitle>
      <SbkSection icon={FileText}>{s("sbk.booking_details")}</SbkSection>
      <SbkRows rows={[
        [s("sbk.booking_no"), form.salesOrderNo],
        [s("sbk.bill_no"), form.billNo],
        [s("sbk.customer_dr"), form.customerAccountName],
        [s("sbk.sales_account_cr_short"), form.salesAccountName],
        [s("sbk.payment_type"), form.paymentType ? optionLabel(lang, "pay", form.paymentType) : null],
        [s("sbk.final_amount"), totals.finalText, { strong: true }],
        [s("sbk.status"), isTransferred ? s("sbk.transferred") : reviewLabel || s("sbk.pending_transfer")],
      ]} />

      <SbkSection icon={Search}>{s("sbk.check_before_transfer")}</SbkSection>
      <ul data-testid="sbk-checklist" className="-my-1 divide-y divide-slate-100 dark:divide-slate-800">
        {CHECKS.map(([key, labelKey]) => {
          const ok = ready[key];
          const on = isTransferred || (ok && Boolean(checked[key]));
          return (
            <li key={key}>
              <label className="flex min-h-9 items-center gap-2 py-1 text-xs">
                <input type="checkbox" data-testid={`sbk-check-${key}`} checked={on} disabled={!ok || isTransferred}
                  onChange={(e) => setChecked((p) => ({ ...p, [key]: e.target.checked }))} className="peer sr-only" />
                {/* small raised (3D) check box; the native input stays for keyboard / tests */}
                <span aria-hidden="true" style={{ width: 18, height: 18, minWidth: 18 }}
                  className={cn("inline-flex shrink-0 items-center justify-center rounded-[5px] border text-[11px] font-black leading-none transition peer-focus-visible:ring-2 peer-focus-visible:ring-blue-500",
                    on ? "border-emerald-700 bg-gradient-to-b from-emerald-400 to-emerald-600 text-white shadow-[0_2px_0_0_#047857,0_3px_5px_rgba(4,120,87,0.35)]"
                      : ok ? "border-slate-400 bg-gradient-to-b from-white to-slate-200 shadow-[0_2px_0_0_#94a3b8,0_3px_5px_rgba(15,23,42,0.18)]"
                        : "border-slate-300 bg-slate-100 opacity-60")}>{on ? "✓" : ""}</span>
                <span className="min-w-0 flex-1 font-semibold">{s(labelKey)}</span>
                <span className={cn("shrink-0 rounded px-1.5 py-0.5 text-[11px] font-bold",
                  on ? "bg-emerald-50 text-emerald-700" : ok ? "bg-slate-100 text-slate-600" : "bg-amber-100 text-amber-800")}>
                  {on ? s("sbk.confirmed") : ok ? s("sbk.pending") : s("sbk.missing")}
                </span>
              </label>
            </li>
          );
        })}
      </ul>
      {otherBranch && (
        <p role="alert" data-testid="sbk-scope-issue" className="text-xs font-semibold text-red-700 dark:text-red-300">
          <bdi>{[scopeIssue.customer && form.customerAccountNo, scopeIssue.sales && form.salesAccountNo].filter(Boolean).join(", ")}</bdi>: {s("sbk.account_other_branch")}
        </p>
      )}

      <SbkSection icon={BookOpen}>{s("sbk.transfer_roznamcha")}</SbkSection>
      <div data-testid="sbk-transfer-block" className="flex flex-col sm:grid sm:grid-cols-2 gap-2">
        {filled("sbk.roznamcha", s("sbk.business_roznamcha"), { wide: true })}
        {filled("sbk.dr_serial", rz?.debitSerial, { testId: "sbk-dr-serial", link: true })}
        {filled("sbk.cr_serial", rz?.creditSerial, { testId: "sbk-cr-serial", link: true })}
        {filled("sbk.transfer_date", isTransferred ? fmtDate(rz?.entryDate || rz?.postedAt) : null)}
        {filled("sbk.user_name", isTransferred ? rz?.userName : null)}
      </div>
      {!isTransferred && <p className="text-[11px] text-slate-600 dark:text-slate-300">{s("sbk.serials_after_transfer")}</p>}

      <SbkSection icon={FileCheck2}>{s("sbk.reviewer_summary")}</SbkSection>
      <textarea data-testid="sbk-reviewer-report" aria-label={s("sbk.reviewer_summary")} rows={3} value={form.reviewerReport || ""} readOnly={isTransferred} placeholder={s("sbk.reviewer_ph")}
        onChange={(e) => setForm((p) => ({ ...p, reviewerReport: e.target.value }))}
        className="w-full resize-y rounded-lg border border-slate-300 bg-white p-2.5 text-base outline-none focus:border-blue-500 sm:text-xs dark:border-slate-700 dark:bg-slate-950" />

      {error && <p role="alert" data-testid="sbk-transfer-error" className="text-xs font-semibold text-red-700 dark:text-red-300">{error}</p>}
      <div className="grid grid-cols-3 gap-2">
        <button type="button" onClick={onBack} className={cn(smallBtn, plain)}><ChevronLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />{s("sbk.back")}</button>
        <button type="button" data-testid="sbk-save" disabled={isTransferred || savingOrder || !onSave} onClick={() => void onSave?.()} className={cn(smallBtn, plain)}><Save className="h-4 w-4" aria-hidden="true" />{s("common.save")}</button>
        <button type="button" data-testid="sbk-transfer" disabled={!canTransfer} onClick={transfer} className={cn(smallBtn, "bg-blue-700 text-white hover:bg-blue-800")}>
          <ArrowLeftRight className="h-4 w-4" aria-hidden="true" />{isTransferred ? s("sbk.transferred") : savingOrder ? s("sbk.transferring") : s("sbk.transfer")}
        </button>
      </div>
      {!isTransferred && !allConfirmed && <p className="text-[11px] text-slate-600 dark:text-slate-300">{s("sbk.tick_all_hint")}</p>}
    </>
  );

  const th = "whitespace-nowrap px-2 py-2 text-start font-semibold";
  const td = "whitespace-nowrap px-2 py-2";
  const debitTotal = lines.reduce((sum, l) => sum + (Number(l.debit) || 0), 0);
  const creditTotal = lines.reduce((sum, l) => sum + (Number(l.credit) || 0), 0);
  const currencyOf = [...new Set(lines.map((l) => l.currency).filter(Boolean))];
  const total = (value) => (lines.length ? sbkMoney(value, currencyOf.length === 1 ? currencyOf[0] : "") : null);

  return (
    <SbkFrame testId="sbk-step-5" step={5} lang={lang} goodsEntries={goodsEntries} left={left} header={stepHeader}>
      {/* the bill as it will stand: nothing on this side can be changed */}
      <SbkRightSide form={form} goodsEntries={goodsEntries} lang={lang} showReports>
        <SbkCard testId="sbk-final-booking-report-view" title={s("sbk.final_booking_report")} icon={FileText} tone="amber">
          <p dir="auto" className="whitespace-pre-wrap text-sm leading-relaxed text-slate-800 dark:text-slate-100">{form.finalBookingReport || "—"}</p>
        </SbkCard>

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
          <h3 className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-2.5 text-sm font-bold text-[#0b1f44] dark:border-slate-800 dark:text-slate-100">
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
