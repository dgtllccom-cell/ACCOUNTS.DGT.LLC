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
import { BookingRouteTimeline } from "@/features/purchases/components/purchase-booking-route-timeline";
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

  const transferredByStr = isTransferred ? roznamchaDetails?.transferredBy || "" : "";

  // who did what, from the saved audit log: the first entry, then the latest ones
  const wordFor = (action: string) =>
    /edit|update/.test(action) ? t(lang, "pbrep.history_edited", "Edited")
      : /create/.test(action) ? t(lang, "pbrep.history_created", "Entered")
      : /transfer|post/.test(action) ? t(lang, "pbrep.transferred_and_posted", "Transferred & Posted")
      : /verif/.test(action) ? t(lang, "pbrep.history_verified", "Verified") : "";
  const logged = actionHistory
    .map((a, i) => ({ key: a.id || String(i), word: wordFor(String(a.action || "").toLowerCase()), by: a.actorName || "", at: a.createdAt || "" }))
    .filter((h) => h.word);
  const posted = t(lang, "pbrep.transferred_and_posted", "Transferred & Posted");
  if (isTransferred && !logged.some((h) => h.word === posted) && (transferredByStr || roznamchaDetails?.transferAt)) {
    logged.push({ key: "posted", word: posted, by: transferredByStr, at: roznamchaDetails?.transferAt || "" });
  }
  const history = logged.length > 5 ? [logged[0], ...logged.slice(-4)] : logged;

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
    <div dir={isRtl ? "rtl" : "ltr"} className="w-full space-y-4 rounded-2xl border border-slate-200/80 bg-[#edf3fb] p-3 dark:border-slate-800 dark:bg-slate-950 sm:p-4">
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

      <div className="space-y-3">
          {/* ACTIONS — only when the page has no unified top bar (the buttons live up there otherwise) */}
          <section className={cn(topBarSlot && "hidden", "rounded-xl border border-slate-200/90 bg-white p-3 shadow-xs dark:border-slate-800 dark:bg-slate-900")}>
            <h3 className="mb-2.5 flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-slate-800 dark:text-slate-100">
              <Star className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
              <span>{t(lang, "purchase.actions_short", "ACTIONS")}</span>
            </h3>
            <div className="flex flex-wrap gap-2 [&>button]:w-auto [&>button]:px-4">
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

        <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_300px]">
        {/* Main Content Column */}
        <div className="min-w-0 space-y-4 max-xl:order-2">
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

          {/* Loading & Receiving Report: loading → transit → receiving */}
          <section className="overflow-hidden rounded-xl border border-sky-200/90 bg-white shadow-xs dark:border-sky-900/60 dark:bg-slate-900">
            <header className="flex items-center gap-2 bg-gradient-to-r from-blue-600 to-sky-600 px-3 py-2.5 text-white">
              <Truck className="h-4 w-4 shrink-0" />
              <h3 className="text-sm font-black tracking-wide">{t(lang, "pbrep.loading_receiving", "Loading & Receiving Details")}</h3>
            </header>
            <div className="space-y-3 p-3">
              <BookingRouteTimeline data={data} lang={lang} />
              <div className="rounded-lg border border-amber-200/80 bg-amber-50/70 p-3 dark:border-amber-900/60 dark:bg-amber-950/30">
                <div className="mb-1 flex items-center gap-1.5 text-xs font-black text-amber-800 dark:text-amber-300">
                  <Lightbulb className="h-3.5 w-3.5" />
                  <span>{t(lang, "pbrep.loading_remarks_short", "Loading Remarks")}</span>
                </div>
                <p dir="auto" className="text-sm font-medium leading-relaxed text-slate-700 dark:text-slate-200">{loadingRemarksText || STEP_DASH}</p>
              </div>
            </div>
          </section>

          {/* Payment and Goods, side by side */}
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            {/* Payment Report */}
            <section className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-indigo-200/90 bg-white shadow-xs dark:border-indigo-900/60 dark:bg-slate-900">
              <header className="flex items-center gap-2 bg-gradient-to-r from-indigo-600 to-violet-600 px-3 py-2 text-white">
                <Wallet className="h-4 w-4 shrink-0" />
                <h3 className="truncate text-sm font-black tracking-wide">
                  {t(lang, "pbrep.payment_report", "Payment Report")}
                </h3>
              </header>
              <div className="flex flex-1 flex-col justify-between gap-4 p-4">
                <div className="space-y-2">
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
                  <div className="mb-1 flex items-center gap-1.5 text-xs font-black text-amber-800 dark:text-amber-300">
                    <Lightbulb className="h-3.5 w-3.5" />
                    <span>{t(lang, "pbrep.payment_remarks_short", "Payment Remarks")}</span>
                  </div>
                  <p className="text-sm font-medium leading-relaxed text-slate-700 dark:text-slate-200">
                    {paymentRemarksText || STEP_DASH}
                  </p>
                </div>
              </div>
            </section>

            {/* Goods Report */}
            <section className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-emerald-200/90 bg-white shadow-xs dark:border-emerald-900/60 dark:bg-slate-900">
              <header className="flex items-center gap-2 bg-gradient-to-r from-emerald-600 to-green-600 px-3 py-2 text-white">
                <Package className="h-4 w-4 shrink-0" />
                <h3 className="truncate text-sm font-black tracking-wide">
                  {t(lang, "pbrep.goods_report", "Goods Report")}
                </h3>
              </header>
              <div className="flex flex-1 flex-col justify-between gap-4 p-4">
                <div className="space-y-2.5">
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
                  <div className="mb-1 flex items-center gap-1.5 text-xs font-black text-amber-800 dark:text-amber-300">
                    <Lightbulb className="h-3.5 w-3.5" />
                    <span>{t(lang, "pbrep.goods_remarks_short", "Goods Remarks")}</span>
                  </div>
                  <p className="text-sm font-medium leading-relaxed text-slate-700 dark:text-slate-200">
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
              <h3 className="text-sm font-black tracking-wide">
                {t(lang, "pbrep.final_contract_report_short", "Final Contract Report")}
              </h3>
            </header>
            <div className="p-4">
              <p className="whitespace-pre-wrap text-sm font-medium leading-relaxed text-slate-800 dark:text-slate-100">
                {narrationText || STEP_DASH}
              </p>
            </div>
          </section>
        </div>
          {/* Beside the bill: the Roznamcha numbers and who did what. On a phone they come first. */}
          <aside data-testid="step5-side" className="grid content-start gap-3 sm:grid-cols-2 xl:sticky xl:top-3 xl:grid-cols-1 xl:self-start">
            <section data-testid="step5-transfer-summary" className="rounded-xl border border-blue-200 bg-white p-4 dark:border-blue-900/60 dark:bg-slate-900">
              <h3 className="mb-3 flex flex-wrap items-center gap-2 text-sm font-black text-slate-900 dark:text-white">
                <BookOpen className="h-4 w-4 text-blue-600" aria-hidden="true" />
                {t(lang, "pbrep.business_roznamcha_title", "Business Roznamcha")}
                <span className={cn("ms-auto inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-bold",
                  isTransferred ? "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200" : "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200")}>
                  {isTransferred ? <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> : <Clock className="h-3.5 w-3.5" aria-hidden="true" />}
                  {isTransferred ? t(lang, "pbrep.transferred_and_posted", "Transferred & Posted") : t(lang, "pbrep.status_pending", "Pending")}
                </span>
              </h3>
              <dl className="grid gap-3">
                {([[t(lang, "pbrep.dr_roznamcha_no", "DR Roznamcha No."), drSerial], [t(lang, "pbrep.cr_roznamcha_no", "CR Roznamcha No."), crSerial]] as const).map(([label, serial]) => (
                  <div key={label} className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-slate-800/60">
                    <dt className="text-xs font-semibold text-slate-600 dark:text-slate-300">{label}</dt>
                    <dd className="mt-0.5 text-base font-black" dir="ltr">
                      {serial ? <Link href={roznamchaHref(serial)} className="inline-flex items-center gap-1.5 break-all font-mono text-blue-700 hover:underline dark:text-blue-300"><span>{serial}</span><ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /></Link> : STEP_DASH}
                    </dd>
                  </div>
                ))}
                {([[t(lang, "pbrep.transfer_date", "Transfer Date"), transferParts.date === STEP_DASH ? STEP_DASH : transferParts.combined], [t(lang, "pbrep.transferred_by", "Transferred By"), safeVal(transferredByStr)]] as const).map(([label, value], i) => (
                  <div key={label} className="px-3">
                    <dt className="text-xs font-semibold text-slate-600 dark:text-slate-300">{label}</dt>
                    <dd className={cn("text-sm font-bold text-slate-900 dark:text-slate-100", i === 0 && "font-mono")}><bdi>{value}</bdi></dd>
                  </div>
                ))}
              </dl>
              {!isTransferred && <p className="mt-3 text-xs font-semibold text-amber-900 dark:text-amber-200">{t(lang, "pbrep.numbers_after_transfer", "The DR and CR Roznamcha numbers are made when the bill is transferred and posted.")}</p>}
            </section>

            <section data-testid="step5-history" className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <h3 className="mb-3 flex items-center gap-2 text-sm font-black text-slate-900 dark:text-white"><Clock className="h-4 w-4 text-indigo-600" aria-hidden="true" />{t(lang, "pbrep.action_history", "Action History")}</h3>
              <ol className="space-y-2.5">
                {history.map((h) => (
                  <li key={h.key} className="flex items-start gap-2 text-[13px]">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
                    <div className="min-w-0">
                      <div className="font-bold text-slate-900 dark:text-slate-100">{h.word}{h.by ? <> — <bdi>{h.by}</bdi></> : null}</div>
                      {h.at && <div className="font-mono text-xs text-slate-600 dark:text-slate-300"><bdi dir="ltr">{formatDateTimeParts(h.at).combined}</bdi></div>}
                    </div>
                  </li>
                ))}
                {history.length === 0 && <li className="text-[13px] text-slate-600 dark:text-slate-300">{STEP_DASH}</li>}
              </ol>
            </section>
          </aside>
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
