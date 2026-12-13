"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Clock,
  ExternalLink,
  Eye,
  FileText,
  Lightbulb,
  Loader2,
  Package,
  Send,
  Star,
  Truck,
  Wallet,
} from "lucide-react";
import { t } from "@/lib/i18n/ui";
import { cn } from "@/lib/utils";
import type { SupportedLanguage } from "@/lib/i18n/languages";
import { printStore } from "@/lib/store/print-store";
import { resolveDocumentBranding, type BrandingScope } from "@/lib/reports/resolve-document-branding";
import { renderBookingContractHtml, type ContractBranding } from "@/lib/purchases/booking-contract-html";
import { suggestedRemarks, type BookingReportData } from "@/lib/purchases/booking-report";
import { PurchaseBookingReportViewer } from "@/features/purchases/components/purchase-booking-report";
import {
  fmtStepMoney,
  fmtStepQty,
  KeyValRow,
  safeVal,
  StatusPillBadge,
  STEP_DASH,
  StepBanner,
  StepGoodsDetailsTable,
  StepSummaryCardsGrid,
  StepTopStrip,
  useStepTopBarSlot,
  type StepExtendedMeta,
} from "@/features/purchases/components/purchase-booking-step-shared";

export interface RoznamchaTransferDetails {
  entryId?: string | null;
  journalNo?: string | null;
  voucherNo?: string | null;
  superAdminSerialNo?: string | null;
  countrySerialNo?: string | null;
  branchSerialNo?: string | null;
  drRoznamchaNo?: string | null;
  crRoznamchaNo?: string | null;
  transferAt?: string | null;
  transferredBy?: string | null;
}

export interface StepActionHistoryItem {
  id?: string;
  action: string;
  actorName?: string | null;
  createdAt?: string | null;
}

function formatDateTimeParts(iso?: string | null): { date: string; time: string; combined: string } {
  if (!iso) return { date: STEP_DASH, time: STEP_DASH, combined: STEP_DASH };
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return { date: String(iso), time: STEP_DASH, combined: String(iso) };
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const yyyy = d.getFullYear();
  const hh = String(d.getHours()).padStart(2, "0");
  const min = String(d.getMinutes()).padStart(2, "0");
  const date = `${dd}-${mm}-${yyyy}`;
  const time = `${hh}:${min}`;
  return { date, time, combined: `${date} ${time}` };
}

export function PurchaseBookingStep5View({
  orderId,
  data,
  meta,
  lang,
  brandingScope,
  isTransferred,
  roznamchaDetails,
  actionHistory = [],
  saving = false,
  onBackToEdit,
  onBackToRegister,
  onConfirmVerify,
  onTransfer,
  onSwitchStep,
}: {
  orderId: string | null;
  data: BookingReportData;
  meta: StepExtendedMeta;
  lang: string;
  brandingScope: BrandingScope;
  isTransferred: boolean;
  roznamchaDetails?: RoznamchaTransferDetails | null;
  actionHistory?: StepActionHistoryItem[];
  saving?: boolean;
  onBackToEdit: () => void;
  onBackToRegister?: () => void;
  onConfirmVerify: () => Promise<void> | void;
  onTransfer: () => Promise<void> | void;
  onSwitchStep?: (step: "booking" | "goods" | "shipping" | "reports_tab" | "report") => void;
}) {
  const isRtl = ["ur", "ar", "fa", "ps"].includes(lang);
  const [viewOpen, setViewOpen] = useState(false);
  const [branding, setBranding] = useState<ContractBranding | null>(null);
  const topBarSlot = useStepTopBarSlot();

  useEffect(() => {
    let alive = true;
    resolveDocumentBranding(brandingScope, lang as SupportedLanguage)
      .then((res) => { if (alive) setBranding(res); })
      .catch(() => {});
    return () => { alive = false; };
  }, [brandingScope, lang]);

  const autoDrafts = useMemo(
    () => suggestedRemarks(data, (k, fb) => t(lang, k as never, fb)),
    [data, lang]
  );

  const cur = data.currency || "USD";
  const base = data.baseCurrency || cur;
  const transferParts = formatDateTimeParts(isTransferred ? roznamchaDetails?.transferAt : null);

  const drSerial = isTransferred ? roznamchaDetails?.drRoznamchaNo || "" : "";
  const crSerial = isTransferred ? roznamchaDetails?.crRoznamchaNo || "" : "";
  const roznamchaHref = (serial: string) =>
    `/dashboard/roznamcha/reports/business?search=${encodeURIComponent(serial)}`;

  // Derive real Verified and Transferred history items
  const verifiedAudit = actionHistory.find((a) =>
    /(?:^|[._])(?:verify|verified|verification)$/.test(String(a.action || "").toLowerCase())
  );
  const verifiedAtStr = verifiedAudit?.createdAt || null;
  const verifiedByStr = verifiedAudit?.actorName || "";
  const transferredAtStr = isTransferred ? roznamchaDetails?.transferAt || null : null;
  const transferredByStr = isTransferred ? roznamchaDetails?.transferredBy || "" : "";

  const handlePrintContract = () => {
    const remarks = {
      loading: data.remarks.loading || autoDrafts.loading,
      payment: data.remarks.payment || autoDrafts.payment,
      quantity: data.remarks.quantity || autoDrafts.quantity,
      journal: data.remarks.journal || autoDrafts.journal,
    };
    const html = renderBookingContractHtml({ ...data, remarks }, branding, lang);
    const title = `${t(lang, "pbdoc.title_contract", "Purchase Contract")}${data.bookingNo ? ` — ${data.bookingNo}` : ""}`;
    printStore.openPrint(html, title, { lang });
  };

  const loadingRemarksText = data.remarks.loading?.trim() || autoDrafts.loading;
  const paymentRemarksText = data.remarks.payment?.trim() || autoDrafts.payment;
  const quantityRemarksText = data.remarks.quantity?.trim() || autoDrafts.quantity;
  const narrationText = data.remarks.journal?.trim() || autoDrafts.journal;

  return (
    <div dir={isRtl ? "rtl" : "ltr"} className="w-full space-y-3 rounded-2xl border border-slate-200/80 bg-[#edf3fb] p-3 dark:border-slate-800 dark:bg-slate-950 sm:p-4">
      <StepTopStrip
        lang={lang}
        isRtl={isRtl}
        orderNo={data.bookingNo}
        showView={false}
        onBackToRegister={onBackToRegister}
        onView={() => setViewOpen(true)}
        onPrint={handlePrintContract}
        onPdf={() => setViewOpen(true)}
        onSwitchStep={onSwitchStep}
        actions={
          <>
            <button type="button" onClick={onBackToEdit} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 shadow-2xs transition hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
              <ArrowLeft className={cn("h-3.5 w-3.5", isRtl && "rotate-180")} /> {t(lang, "pbrep.back_to_edit", "Back to Edit")}
            </button>
            <button type="button" data-testid="step5-top-verify" onClick={() => onConfirmVerify()} disabled={saving} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#0d3b66] px-3 text-xs font-semibold text-white shadow-sm transition hover:bg-[#0a2f52] disabled:opacity-50">
              <CheckCircle2 className="h-3.5 w-3.5" /> {t(lang, "pbrep.confirm_and_verify", "Confirm & Verify")}
            </button>
            <button type="button" data-testid="step5-top-transfer" onClick={() => onTransfer()} disabled={saving || isTransferred}
              className={cn("inline-flex h-8 items-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold text-white shadow-sm transition disabled:cursor-not-allowed", isTransferred ? "bg-emerald-700/80 opacity-80" : "bg-emerald-600 hover:bg-emerald-700")}>
              {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
              {isTransferred ? t(lang, "pbrep.transferred_and_posted", "Transferred & Posted") : t(lang, "pbrep.transfer_and_post", "Transfer & Post")}
            </button>
          </>
        }
      />

      <div className="flex flex-col gap-3 lg:flex-row lg:items-start">
        {/* Left Sidebar */}
        <aside className="w-full shrink-0 space-y-3 lg:w-[255px]">
          {/* ACTIONS — only when the page has no unified top bar (the buttons live up there otherwise) */}
          <section className={cn(topBarSlot && "hidden", "rounded-xl border border-slate-200/90 bg-white p-3 shadow-xs dark:border-slate-800 dark:bg-slate-900")}>
            <h3 className="mb-2.5 flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-slate-800 dark:text-slate-100">
              <Star className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
              <span>{t(lang, "purchase.actions_short", "ACTIONS")}</span>
            </h3>
            <div className="space-y-2">
              <button
                type="button"
                onClick={onBackToEdit}
                className="flex h-9 w-full items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-blue-600 to-sky-600 px-3 text-xs font-bold text-white shadow-xs transition hover:from-blue-700 hover:to-sky-700"
              >
                <ArrowLeft className={cn("h-3.5 w-3.5", isRtl && "rotate-180")} />
                <span>{t(lang, "pbrep.back_to_edit", "Back to Edit")}</span>
              </button>
              <button
                type="button"
                onClick={() => onConfirmVerify()}
                disabled={saving}
                className="flex h-9 w-full items-center justify-center gap-2 rounded-lg bg-[#0d3b66] px-3 text-xs font-bold text-white shadow-xs transition hover:bg-[#0a2f52] disabled:opacity-50"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>{t(lang, "pbrep.confirm_and_verify", "Confirm & Verify")}</span>
              </button>
              <button
                type="button"
                onClick={() => onTransfer()}
                disabled={saving || isTransferred}
                className={cn(
                  "flex h-9 w-full items-center justify-center gap-2 rounded-lg px-3 text-xs font-bold text-white shadow-xs transition disabled:cursor-not-allowed",
                  isTransferred
                    ? "bg-emerald-700/80 opacity-80"
                    : "bg-gradient-to-r from-emerald-600 to-green-600 hover:from-emerald-700 hover:to-green-700"
                )}
              >
                {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                <span>
                  {isTransferred
                    ? t(lang, "pbrep.transferred_and_posted", "Transferred & Posted")
                    : t(lang, "pbrep.transfer_and_post", "Transfer & Post")}
                </span>
              </button>
              <button
                type="button"
                data-testid="step5-view-bill"
                onClick={() => setViewOpen(true)}
                className="flex h-9 w-full items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 shadow-2xs transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <Eye className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                <span>{t(lang, "pbrep.view_booking_bill", "View (Booking / Bill)")}</span>
              </button>
            </div>
          </section>

          {/* Business Roznamcha (Transfer Details) */}
          <section className="rounded-xl border border-slate-200/90 bg-white p-3 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-2.5 flex items-center gap-2 border-b border-slate-100 pb-2 dark:border-slate-800">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400">
                <BookOpen className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <h3 className="text-xs font-black text-slate-900 dark:text-white">
                  {t(lang, "pbrep.business_roznamcha_title", "Business Roznamcha")}
                </h3>
                <p className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                  {t(lang, "pbrep.transfer_details_sub", "(Transfer Details)")}
                </p>
              </div>
            </div>

            <div className="space-y-1.5">
              <KeyValRow
                label={t(lang, "pbrep.transfer_status", "Transfer Status")}
                badge={
                  <span
                    className={cn(
                      "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold",
                      isTransferred
                        ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                        : "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
                    )}
                  >
                    <CheckCircle2 className="h-3 w-3" />
                    {isTransferred
                      ? t(lang, "pbrep.status_transferred", "Transferred")
                      : t(lang, "pbrep.status_pending", "Pending")}
                  </span>
                }
              />
              <KeyValRow
                label={t(lang, "pbrep.dr_roznamcha_no", "DR Roznamcha No.")}
                mono
                value={
                  drSerial ? (
                    <Link
                      href={roznamchaHref(drSerial)}
                      className="inline-flex items-center gap-1 font-mono font-bold text-blue-600 hover:underline dark:text-blue-400"
                    >
                      <span>{drSerial}</span>
                      <ExternalLink className="h-3 w-3 shrink-0" />
                    </Link>
                  ) : (
                    STEP_DASH
                  )
                }
              />
              <KeyValRow
                label={t(lang, "pbrep.cr_roznamcha_no", "CR Roznamcha No.")}
                mono
                value={
                  crSerial ? (
                    <Link
                      href={roznamchaHref(crSerial)}
                      className="inline-flex items-center gap-1 font-mono font-bold text-blue-600 hover:underline dark:text-blue-400"
                    >
                      <span>{crSerial}</span>
                      <ExternalLink className="h-3 w-3 shrink-0" />
                    </Link>
                  ) : (
                    STEP_DASH
                  )
                }
              />
              <KeyValRow label={t(lang, "pbrep.transfer_date", "Transfer Date")} value={transferParts.date} mono />
              <KeyValRow label={t(lang, "pbrep.transfer_time", "Transfer Time")} value={transferParts.time} mono />
              <KeyValRow label={t(lang, "pbrep.transferred_by", "Transferred By")} value={safeVal(transferredByStr)} />
            </div>
          </section>

          {/* Action History */}
          <section className="rounded-xl border border-slate-200/90 bg-white p-3 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-2.5 flex items-center gap-2 border-b border-slate-100 pb-2 dark:border-slate-800">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400">
                <Clock className="h-4 w-4" />
              </span>
              <h3 className="text-xs font-black text-slate-900 dark:text-white">
                {t(lang, "pbrep.action_history", "Action History")}
              </h3>
            </div>

            <div className="space-y-2.5 text-[11px]">
              <div className="flex items-start gap-2">
                <CheckCircle2 className={cn("mt-0.5 h-4 w-4 shrink-0", verifiedAtStr ? "text-emerald-600" : "text-slate-300")} />
                <div className="min-w-0">
                  <div className="font-bold text-slate-900 dark:text-slate-100">
                    {verifiedAtStr ? t(lang, "pbrep.history_verified", "Verified") : t(lang, "pbrep.status_pending", "Pending")}
                  </div>
                  <div className="font-mono text-[10px] text-slate-500 dark:text-slate-400" dir="ltr">
                    {verifiedAtStr ? formatDateTimeParts(verifiedAtStr).combined : STEP_DASH}
                  </div>
                  {verifiedByStr && (
                    <div className="text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                      {t(lang, "pbrep.by_actor", "by")} {verifiedByStr}
                    </div>
                  )}
                </div>
              </div>

              <div className="flex items-start gap-2">
                <CheckCircle2 className={cn("mt-0.5 h-4 w-4 shrink-0", isTransferred ? "text-emerald-600" : "text-slate-300")} />
                <div className="min-w-0">
                  <div className="font-bold text-slate-900 dark:text-slate-100">
                    {isTransferred ? t(lang, "pbrep.transferred_and_posted", "Transferred & Posted") : t(lang, "pbrep.status_pending", "Pending")}
                  </div>
                  <div className="font-mono text-[10px] text-slate-500 dark:text-slate-400" dir="ltr">
                    {transferredAtStr ? formatDateTimeParts(transferredAtStr).combined : STEP_DASH}
                  </div>
                  {transferredByStr && isTransferred && (
                    <div className="text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                      {t(lang, "pbrep.by_actor", "by")} {transferredByStr}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </section>
        </aside>

        {/* Main Content Column */}
        <div className="min-w-0 flex-1 space-y-3">
          <StepBanner
            icon={<CheckCircle2 className="h-5 w-5" />}
            title={t(lang, "pbrep.step5_banner_title", "Step 5 – Final Verification")}
            subtitle={t(
              lang,
              "pbrep.step5_banner_subtitle",
              "Please review all information below. If everything is correct, click \"Transfer & Post\" to complete the process."
            )}
          />

          <StepSummaryCardsGrid data={data} meta={meta} lang={lang} variant="step5" />

          <StepGoodsDetailsTable data={data} lang={lang} />

          {/* 3 Side-by-Side Summary Report Cards */}
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
            {/* Loading Report */}
            <section className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-sky-200/90 bg-white shadow-xs dark:border-sky-900/60 dark:bg-slate-900">
              <header className="flex items-center gap-2 bg-gradient-to-r from-blue-600 to-sky-600 px-3 py-2 text-white">
                <Truck className="h-4 w-4 shrink-0" />
                <h3 className="truncate text-xs font-black tracking-wide">
                  {t(lang, "pbrep.loading_report", "Loading Report")}
                </h3>
              </header>
              <div className="flex flex-1 flex-col justify-between gap-2.5 p-3">
                <div className="space-y-1">
                  <KeyValRow label={t(lang, "pbrep.from_country", "From Country")} value={safeVal(data.loading.fromCountry)} />
                  <KeyValRow label={t(lang, "pbrep.from_port", "From Port")} value={safeVal(data.loading.fromPort)} />
                  <KeyValRow label={t(lang, "pbrep.loading_date", "Loading Date")} value={safeVal(data.loading.date)} mono />
                  <KeyValRow label={t(lang, "pbrep.to_country", "To Country")} value={safeVal(data.receiving.toCountry)} />
                  <KeyValRow label={t(lang, "pbrep.to_port", "To Port")} value={safeVal(data.receiving.toPort)} />
                  <KeyValRow label={t(lang, "pbk.receiving_date", "Receiving Date")} value={safeVal(data.receiving.date)} mono />
                </div>
                <div className="rounded-lg border border-amber-200/80 bg-amber-50/70 p-2.5 dark:border-amber-900/60 dark:bg-amber-950/30">
                  <div className="mb-1 flex items-center gap-1.5 text-[11px] font-black text-amber-800 dark:text-amber-300">
                    <Lightbulb className="h-3.5 w-3.5" />
                    <span>{t(lang, "pbrep.loading_remarks_short", "Loading Remarks")}</span>
                  </div>
                  <p className="text-[11px] font-medium leading-relaxed text-slate-700 dark:text-slate-200">
                    {loadingRemarksText || STEP_DASH}
                  </p>
                </div>
              </div>
            </section>

            {/* Payment Report */}
            <section className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-indigo-200/90 bg-white shadow-xs dark:border-indigo-900/60 dark:bg-slate-900">
              <header className="flex items-center gap-2 bg-gradient-to-r from-indigo-600 to-violet-600 px-3 py-2 text-white">
                <Wallet className="h-4 w-4 shrink-0" />
                <h3 className="truncate text-xs font-black tracking-wide">
                  {t(lang, "pbrep.payment_report", "Payment Report")}
                </h3>
              </header>
              <div className="flex flex-1 flex-col justify-between gap-2.5 p-3">
                <div className="space-y-1">
                  <KeyValRow label={t(lang, "pbk.payment_condition", "Payment Condition")} value={safeVal(data.paymentType)} />
                  <KeyValRow
                    label={t(lang, "pbrep.total_purchase", "Total Purchase Amount")}
                    value={
                      <span className="flex w-full items-center justify-between gap-2" dir="ltr">
                        <span className="font-mono">{fmtStepMoney(data.totals.amount)}</span>
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-black text-slate-700 dark:bg-slate-800 dark:text-slate-200">{cur}</span>
                      </span>
                    }
                  />
                  <KeyValRow
                    label={t(lang, "pbrep.exchange_rate", "Exchange Rate")}
                    value={<span className="font-mono font-black text-blue-600 dark:text-blue-400" dir="ltr">{data.rateLabel || STEP_DASH}</span>}
                  />
                  <KeyValRow
                    label={t(lang, "pbrep.final_amount", "Final Amount")}
                    value={
                      <span className="flex w-full items-center justify-between gap-2" dir="ltr">
                        <span className="font-mono">{fmtStepMoney(data.totals.finalAmount)}</span>
                        <span className="rounded bg-blue-100 px-1.5 py-0.5 text-[10px] font-black text-blue-800 dark:bg-blue-950/60 dark:text-blue-200">{base}</span>
                      </span>
                    }
                  />
                  <KeyValRow
                    label={t(lang, "pbrep.advance_payment", "Advance Payment")}
                    value={
                      <span className="flex w-full items-center justify-between gap-2" dir="ltr">
                        <span className="font-mono">{fmtStepMoney(data.payment.advanceFinal)}</span>
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-black text-slate-700 dark:bg-slate-800 dark:text-slate-200">{base}</span>
                      </span>
                    }
                  />
                  <KeyValRow
                    label={t(lang, "pbrep.balance_amount", "Balance Amount")}
                    value={
                      <span className="flex w-full items-center justify-between gap-2" dir="ltr">
                        <span className="font-mono">{fmtStepMoney(data.payment.balanceFinal)}</span>
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-black text-slate-700 dark:bg-slate-800 dark:text-slate-200">{base}</span>
                      </span>
                    }
                  />
                  <KeyValRow
                    label={t(lang, "pbrep.payment_status", "Payment Status")}
                    badge={<StatusPillBadge status={data.payment.status || "pending"} lang={lang} />}
                  />
                </div>
                <div className="rounded-lg border border-amber-200/80 bg-amber-50/70 p-2.5 dark:border-amber-900/60 dark:bg-amber-950/30">
                  <div className="mb-1 flex items-center gap-1.5 text-[11px] font-black text-amber-800 dark:text-amber-300">
                    <Lightbulb className="h-3.5 w-3.5" />
                    <span>{t(lang, "pbrep.payment_remarks_short", "Payment Remarks")}</span>
                  </div>
                  <p className="text-[11px] font-medium leading-relaxed text-slate-700 dark:text-slate-200">
                    {paymentRemarksText || STEP_DASH}
                  </p>
                </div>
              </div>
            </section>

            {/* Goods Report */}
            <section className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-emerald-200/90 bg-white shadow-xs dark:border-emerald-900/60 dark:bg-slate-900">
              <header className="flex items-center gap-2 bg-gradient-to-r from-emerald-600 to-green-600 px-3 py-2 text-white">
                <Package className="h-4 w-4 shrink-0" />
                <h3 className="truncate text-xs font-black tracking-wide">
                  {t(lang, "pbrep.goods_report", "Goods Report")}
                </h3>
              </header>
              <div className="flex flex-1 flex-col justify-between gap-2.5 p-3">
                <div className="space-y-1.5">
                  <KeyValRow
                    label={t(lang, "pbrep.total_qty", "Total Quantity")}
                    value={
                      <span className="flex w-full items-center justify-between gap-2" dir="ltr">
                        <span className="font-mono">{fmtStepQty(data.totals.qty)}</span>
                        {data.totals.unit && (
                          <span className="rounded bg-sky-100 px-1.5 py-0.5 text-[10px] font-black text-sky-800 dark:bg-sky-950/60 dark:text-sky-200">
                            {data.totals.unit}
                          </span>
                        )}
                      </span>
                    }
                  />
                  <KeyValRow label={t(lang, "pbrep.gross_weight_mt", "Gross Weight (MT)")} value={fmtStepMoney(data.totals.grossMt, 3)} mono />
                  <KeyValRow label={t(lang, "pbrep.net_weight_mt", "Net Weight (MT)")} value={fmtStepMoney(data.totals.netMt, 3)} mono />
                  <div className="mt-1 space-y-1 rounded-lg border border-emerald-200 bg-emerald-50/90 p-2 dark:border-emerald-900 dark:bg-emerald-950/40">
                    <KeyValRow
                      label={t(lang, "pbrep.total_amount", "Total Amount")}
                      value={
                        <span className="flex w-full items-center justify-between gap-2" dir="ltr">
                          <span className="font-mono font-black">{fmtStepMoney(data.totals.amount)}</span>
                          <span className="rounded bg-emerald-200/70 px-1.5 py-0.5 text-[10px] font-black text-emerald-900 dark:bg-emerald-900 dark:text-emerald-200">{cur}</span>
                        </span>
                      }
                    />
                    <KeyValRow
                      label={t(lang, "pbrep.final_amount", "Final Amount")}
                      value={
                        <span className="flex w-full items-center justify-between gap-2" dir="ltr">
                          <span className="font-mono font-black">{fmtStepMoney(data.totals.finalAmount)}</span>
                          <span className="rounded bg-emerald-200/70 px-1.5 py-0.5 text-[10px] font-black text-emerald-900 dark:bg-emerald-900 dark:text-emerald-200">{base}</span>
                        </span>
                      }
                    />
                  </div>
                </div>
                <div className="rounded-lg border border-amber-200/80 bg-amber-50/70 p-2.5 dark:border-amber-900/60 dark:bg-amber-950/30">
                  <div className="mb-1 flex items-center gap-1.5 text-[11px] font-black text-amber-800 dark:text-amber-300">
                    <Lightbulb className="h-3.5 w-3.5" />
                    <span>{t(lang, "pbrep.goods_remarks_short", "Goods Remarks")}</span>
                  </div>
                  <p className="text-[11px] font-medium leading-relaxed text-slate-700 dark:text-slate-200">
                    {quantityRemarksText || STEP_DASH}
                  </p>
                </div>
              </div>
            </section>
          </div>

          {/* Bottom Full-Width Narration / Remarks */}
          <section className="overflow-hidden rounded-xl border border-sky-200/90 bg-white shadow-xs dark:border-sky-900/60 dark:bg-slate-900">
            <header className="flex items-center gap-2 bg-gradient-to-r from-orange-600 to-amber-600 px-3 py-2 text-white">
              <span className="flex h-6 w-6 items-center justify-center rounded-md bg-blue-600 text-white">
                <FileText className="h-3.5 w-3.5" />
              </span>
              <h3 className="text-xs font-black tracking-wide">
                {t(lang, "pbrep.final_contract_report_short", "Final Contract Report")}
              </h3>
            </header>
            <div className="p-3">
              <p className="whitespace-pre-wrap text-xs font-medium leading-relaxed text-slate-800 dark:text-slate-100">
                {narrationText || STEP_DASH}
              </p>
            </div>
          </section>
          <section className="rounded-xl border border-blue-200 bg-white p-3 dark:border-blue-900/60 dark:bg-slate-900" data-testid="step5-transfer-summary">
            <h3 className="mb-2 flex items-center gap-2 text-xs font-black"><BookOpen className="h-4 w-4 text-blue-600" />{t(lang, "pbrep.transfer_details_sub", "Transfer Details")}</h3>
            <div className="grid gap-x-5 gap-y-1 md:grid-cols-2">
              <KeyValRow label={t(lang, "pbrep.transfer_status", "Transfer Status")} value={isTransferred ? t(lang, "pbrep.transferred_and_posted", "Transferred & Posted") : t(lang, "pbrep.status_pending", "Pending")} />
              <KeyValRow label={t(lang, "pbrep.transfer_date", "Transfer Date")} value={transferParts.date} mono />
              <KeyValRow label={t(lang, "pbrep.transfer_time", "Transfer Time")} value={transferParts.time} mono />
              <KeyValRow label={t(lang, "pbrep.transferred_by", "Transferred By")} value={safeVal(transferredByStr)} />
            </div>
          </section>
        </div>
      </div>

      <PurchaseBookingReportViewer
        isOpen={viewOpen}
        onClose={() => setViewOpen(false)}
        data={{
          ...data,
          remarks: {
            loading: loadingRemarksText,
            payment: paymentRemarksText,
            quantity: quantityRemarksText,
            journal: narrationText,
          },
        }}
        lang={lang}
        scope={brandingScope}
      />
    </div>
  );
}
