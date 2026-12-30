"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  BookOpen,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Loader2,
  Package,
  Pencil,
  Send,
  Truck,
  Wallet,
} from "lucide-react";
import { t } from "@/lib/i18n/ui";
import { BkCard, BkLeg, BkRows, BkStepFooter, bkCardClass, bkHeaderClass, bkPrimaryBtn, bkSecondaryBtn } from "@/components/booking/booking-ui";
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
  safeVal,
  StatusPillBadge,
  STEP_DASH,
  StepBanner,
  StepGoodsDetailsTable,
  StepSummaryCardsGrid,
  StepTopStrip,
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

  // Owner rule (31-Dec-2026): a booking entered from a scanned contract cannot be transferred until the original
  // contract has been downloaded once. Bookings without a source document are not affected.
  const [sourceDocs, setSourceDocs] = useState<{ jobId: string; jobNo: string; filename: string; downloadUrl: string }[]>([]);
  const downloadKey = orderId ? `pbk_contract_downloaded_${orderId}` : "";
  const [contractDownloaded, setContractDownloaded] = useState(false);
  useEffect(() => {
    if (!orderId) { setSourceDocs([]); return; }
    let alive = true;
    try { setContractDownloaded(window.localStorage.getItem(downloadKey) === "1"); } catch { /* storage unavailable */ }
    fetch(`/api/erp/purchases/orders/${encodeURIComponent(orderId)}/source-documents`, { credentials: "same-origin", cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => { if (alive) setSourceDocs(Array.isArray(j?.data?.documents) ? j.data.documents : []); })
      .catch(() => { if (alive) setSourceDocs([]); });
    return () => { alive = false; };
  }, [orderId, downloadKey]);
  const downloadContract = () => {
    for (const doc of sourceDocs) {
      const a = document.createElement("a");
      a.href = doc.downloadUrl;
      a.download = doc.filename || "contract";
      document.body.appendChild(a);
      a.click();
      a.remove();
    }
    setContractDownloaded(true);
    try { if (downloadKey) window.localStorage.setItem(downloadKey, "1"); } catch { /* storage unavailable */ }
  };
  const mustDownloadContract = !isTransferred && sourceDocs.length > 0 && !contractDownloaded;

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

  // Read-only view: show the remarks in the viewer's language when an approved translation exists.
  const shown = data.remarksDisplay ?? data.remarks;
  const loadingRemarksText = shown.loading?.trim() || autoDrafts.loading;
  const paymentRemarksText = shown.payment?.trim() || autoDrafts.payment;
  const quantityRemarksText = shown.quantity?.trim() || autoDrafts.quantity;
  const narrationText = shown.journal?.trim() || autoDrafts.journal;

  const modeWord = (mode?: string) => (mode ? t(lang, `pbk.${({ "By Sea": "ship_sea", "By Road": "ship_road", "By Train": "ship_train", "By Air": "ship_air" } as Record<string, string>)[mode] ?? "ship_sea"}`, mode) : undefined);
  const editCount = logged.filter((h) => h.word === t(lang, "pbrep.history_edited", "Edited")).length;
  let editNo = 0;
  const money = (n: number | null | undefined, code: string) => <span dir="ltr" className="font-mono">{fmtStepMoney(n)} <span className="text-xs text-slate-500">{code}</span></span>;
  const remarkBox = (label: string, text: string) => (
    <div className="rounded-lg border border-slate-100 bg-slate-50 p-2.5 dark:border-slate-800 dark:bg-slate-800/50">
      <p className="mb-0.5 text-xs font-bold text-blue-700 dark:text-blue-300">{label}</p>
      <p dir="auto" className="text-[13px] leading-relaxed text-slate-700 dark:text-slate-200">{text || STEP_DASH}</p>
    </div>
  );

  return (
    <div dir={isRtl ? "rtl" : "ltr"} className="w-full space-y-3 rounded-2xl bg-slate-50/80 p-2 dark:bg-slate-950 sm:p-3">
      <StepTopStrip
        lang={lang}
        isRtl={isRtl}
        orderNo={data.bookingNo}
        showView
        onBackToRegister={onBackToRegister}
        onView={() => setViewOpen(true)}
        onPrint={handlePrintContract}
        onPdf={() => setViewOpen(true)}
        onSwitchStep={onSwitchStep}
      />

      <div className="grid gap-3 xl:grid-cols-[280px_minmax(0,1fr)]">
        {/* Beside the bill (left): when, where and by whom it was transferred; the Roznamcha numbers; who edited it. */}
        <aside data-testid="step5-side" className="grid content-start gap-3 sm:grid-cols-2 xl:sticky xl:top-3 xl:grid-cols-1 xl:self-start">
          <section data-testid="step5-status" className={bkCardClass}>
            <header className={bkHeaderClass}>
              <span className="min-w-0 flex-1">
                <span className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500">{t(lang, "bk.status", "Status")}</span>
                <span className="flex items-center gap-1.5 text-sm font-bold">
                  {isTransferred ? <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden="true" /> : <Clock className="h-4 w-4 text-amber-600" aria-hidden="true" />}
                  {isTransferred ? t(lang, "pbrep.transferred_and_posted", "Transferred & Posted") : t(lang, "pbrep.status_pending", "Pending")}
                </span>
              </span>
            </header>
            <dl className="divide-y divide-dashed divide-slate-200 px-4 py-2 text-[13px] dark:divide-slate-700">
              {([
                [t(lang, "bk.when", "When"), transferParts.date === STEP_DASH ? STEP_DASH : transferParts.combined, true],
                [t(lang, "bk.where", "Where"), [safeVal(meta.cityBranchName || data.branch.name, ""), [meta.branchCode || data.branch.code, meta.countryName].filter(Boolean).join(" · ")].filter(Boolean).join("\n") || STEP_DASH, false],
                [t(lang, "bk.by", "By"), safeVal(transferredByStr), false],
              ] as const).map(([label, value, mono]) => (
                <div key={label} className="grid grid-cols-[70px_minmax(0,1fr)] gap-2 py-1.5">
                  <dt className="text-slate-500">{label}</dt>
                  <dd className={cn("whitespace-pre-line font-semibold text-slate-900 dark:text-slate-100", mono && "font-mono")}><bdi>{isTransferred ? value : STEP_DASH}</bdi></dd>
                </div>
              ))}
            </dl>
          </section>

          <section data-testid="step5-transfer-summary" className={bkCardClass}>
            <header className={bkHeaderClass}>
              <BookOpen className="h-4 w-4 shrink-0 text-blue-700" aria-hidden="true" />
              <h3 className="text-sm font-bold">{t(lang, "pbrep.business_roznamcha_title", "Business Roznamcha")}</h3>
            </header>
            <div className="space-y-2 px-4 py-3">
              {([["DR", t(lang, "pbrep.dr_roznamcha_no", "DR Roznamcha No."), drSerial, data.purchaseAccount.name], ["CR", t(lang, "pbrep.cr_roznamcha_no", "CR Roznamcha No."), crSerial, data.salesAccount.name]] as const).map(([tag, label, serial, who]) => (
                <div key={tag} className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-slate-800/60">
                  <span className="rounded-md bg-blue-700 px-1.5 py-0.5 text-[10px] font-bold text-white">{tag}</span>
                  <div className="min-w-0 flex-1">
                    <span className="sr-only">{label}</span>
                    {serial ? <Link href={roznamchaHref(serial)} dir="ltr" className="inline-flex items-center gap-1 break-all font-mono text-sm font-bold text-blue-700 hover:underline dark:text-blue-300"><span>{serial}</span><ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /></Link> : <span className="text-sm font-bold text-slate-400">{STEP_DASH}</span>}
                    <span className="block truncate text-[11px] text-slate-500"><bdi>{who}</bdi></span>
                  </div>
                </div>
              ))}
              {!isTransferred && <p className="text-xs font-semibold text-amber-900 dark:text-amber-200">{t(lang, "pbrep.numbers_after_transfer", "The DR and CR Roznamcha numbers are made when the bill is transferred and posted.")}</p>}
            </div>
          </section>

          <section data-testid="step5-history" className={bkCardClass}>
            <header className={bkHeaderClass}>
              <span className="min-w-0 flex-1">
                <span className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500">{t(lang, "pbrep.action_history", "Action History")}</span>
                <span data-testid="step5-edit-count" className="flex items-center gap-1.5 text-sm font-bold"><Pencil className="h-3.5 w-3.5 text-blue-700" aria-hidden="true" />
                  {t(lang, "bk.edited_times", "Edited {n} times").replace("{n}", String(editCount))}</span>
              </span>
            </header>
            <ol className="space-y-2.5 px-4 py-3">
              {history.map((h) => {
                const isEdit = h.word === t(lang, "pbrep.history_edited", "Edited");
                if (isEdit) editNo += 1;
                return (
                  <li key={h.key} className="relative flex items-start gap-2.5 text-[13px]">
                    <span aria-hidden="true" className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-blue-700 text-white">
                      {isEdit ? <Pencil className="h-2.5 w-2.5" /> : <CheckCircle2 className="h-3 w-3" />}
                    </span>
                    <div className="min-w-0">
                      <div className="font-bold text-slate-900 dark:text-slate-100">{isEdit ? t(lang, "bk.edit_n", "Edit {n}").replace("{n}", String(editNo)) : h.word}</div>
                      <div className="text-xs text-slate-500">{h.at && <bdi dir="ltr" className="font-mono">{formatDateTimeParts(h.at).combined}</bdi>}{h.by ? <> · <bdi>{h.by}</bdi></> : null}</div>
                    </div>
                  </li>
                );
              })}
              {history.length === 0 && <li className="text-[13px] text-slate-600 dark:text-slate-300">{STEP_DASH}</li>}
            </ol>
            {onBackToEdit && <div className="px-4 pb-3"><button type="button" onClick={onBackToEdit} className={cn(bkSecondaryBtn, "h-9 w-full")}><Pencil className="h-3.5 w-3.5" aria-hidden="true" />{t(lang, "bk.edit_bill", "Edit this bill")}</button></div>}
          </section>
        </aside>

        {/* The bill, full width */}
        <div className="min-w-0 space-y-3">
          <StepBanner
            icon={<CheckCircle2 className="h-5 w-5" />}
            title={t(lang, "pbrep.step5_banner_title", "Step 5 – Final Verification")}
            subtitle={t(lang, "pbrep.step5_banner_subtitle", "Please review all information below. If everything is correct, click \"Transfer & Post\" to complete the process.")}
          />

          <StepSummaryCardsGrid data={data} meta={meta} lang={lang} variant="step5" />

          <StepGoodsDetailsTable data={data} lang={lang} />

          <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
            <BkCard title={t(lang, "pbk.shipping_details", "Shipping Details")} icon={Truck} testId="step5-shipping">
              <BkLeg n={1} title={t(lang, "pbk.leg_loading", "Loading")} mode={modeWord(data.loading.by)} rows={[
                [t(lang, "pbk.country", "Country"), safeVal(data.loading.fromCountry)],
                [t(lang, "pbk.port_border", "Port / Border"), safeVal(data.loading.fromPort)],
                [t(lang, "pbk.date", "Date"), safeVal(data.loading.date)],
              ]} />
              {data.transit && <BkLeg n={2} title={t(lang, "pbk.leg_transit", "Transit")} mode={modeWord(data.transit.by)} rows={[
                [t(lang, "pbk.country", "Country"), safeVal(data.transit.country)],
                [t(lang, "pbk.port_border", "Port / Border"), safeVal(data.transit.port)],
                [t(lang, "pbk.date", "Date"), safeVal(data.transit.date)],
              ]} />}
              <BkLeg n={data.transit ? 3 : 2} title={t(lang, "pbk.leg_receiving", "Receiving")} mode={modeWord(data.receiving.by)} rows={[
                [t(lang, "pbk.country", "Country"), safeVal(data.receiving.toCountry)],
                [t(lang, "pbk.port_border", "Port / Border"), safeVal(data.receiving.toPort)],
                [t(lang, "pbk.date", "Date"), safeVal(data.receiving.date)],
              ]} />
              {remarkBox(t(lang, "pbrep.loading_remarks_short", "Loading Remarks"), loadingRemarksText)}
            </BkCard>

            <BkCard title={t(lang, "pbrep.payment_report", "Payment Report")} icon={Wallet} testId="step5-payment">
              <BkRows rows={[
                [t(lang, "pbk.payment_condition", "Payment Condition"), safeVal(data.paymentType)],
                [t(lang, "pbk.payment_method", "Payment Method"), data.paymentMethod ? t(lang, `pbk.pm_${data.paymentMethod}` as never, data.paymentMethod) : STEP_DASH],
                [t(lang, "pbrep.total_purchase", "Total Purchase Amount"), money(data.totals.amount, cur)],
                [t(lang, "pbrep.exchange_rate", "Exchange Rate"), <span key="r" dir="ltr" className="font-mono text-blue-700 dark:text-blue-300">{data.rateLabel || STEP_DASH}</span>],
                [t(lang, "pbrep.final_amount", "Final Amount"), money(data.totals.finalAmount, base)],
                [t(lang, "pbrep.advance_payment", "Advance Payment"), money(data.payment.advanceFinal, base)],
                [t(lang, "pbrep.balance_amount", "Balance Amount"), money(data.payment.balanceFinal, base)],
                [t(lang, "pbrep.payment_status", "Payment Status"), <StatusPillBadge key="p" status={data.payment.status || "pending"} lang={lang} />],
              ]} />
              {remarkBox(t(lang, "pbrep.payment_remarks_short", "Payment Remarks"), paymentRemarksText)}
            </BkCard>

            <BkCard title={t(lang, "pbrep.goods_report", "Goods Report")} icon={Package} testId="step5-goods">
              <BkRows rows={[
                [t(lang, "pbrep.total_qty", "Total Quantity"), <span key="q" dir="ltr" className="font-mono">{fmtStepQty(data.totals.qty)} {data.totals.unit || ""}</span>],
                [t(lang, "pbrep.gross_weight_mt", "Gross Weight (MT)"), fmtStepMoney(data.totals.grossMt, 3)],
                [t(lang, "pbrep.net_weight_mt", "Net Weight (MT)"), fmtStepMoney(data.totals.netMt, 3)],
                [t(lang, "pbrep.total_amount", "Total Amount"), money(data.totals.amount, cur)],
                [t(lang, "pbrep.final_amount", "Final Amount"), money(data.totals.finalAmount, base)],
              ]} />
              {remarkBox(t(lang, "pbrep.goods_remarks_short", "Goods Remarks"), quantityRemarksText)}
            </BkCard>
          </div>

          <BkCard title={t(lang, "pbrep.final_contract_report_short", "Final Contract Report")} icon={FileText} testId="step5-contract">
            <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-800 dark:text-slate-100">{narrationText || STEP_DASH}</p>
          </BkCard>

          <BkStepFooter lang={lang} onBack={onBackToEdit}
            extra={<>
              <button type="button" data-testid="step5-view-bill" onClick={() => setViewOpen(true)} className={cn(bkSecondaryBtn, "min-w-28 flex-1 sm:flex-none")}><Eye className="h-4 w-4" aria-hidden="true" />{t(lang, "pbrep.view_booking_bill", "View (Booking / Bill)")}</button>
              <button type="button" data-testid="step5-top-verify" onClick={() => onConfirmVerify()} disabled={saving} className={cn(bkPrimaryBtn, "min-w-28 flex-1 sm:flex-none")}><CheckCircle2 className="h-4 w-4" aria-hidden="true" />{t(lang, "pbrep.confirm_and_verify", "Confirm & Verify")}</button>
              {sourceDocs.length > 0 && (
                <button type="button" data-testid="step5-download-contract" onClick={downloadContract}
                  title={sourceDocs.map((d) => d.filename).join(", ")}
                  className={cn(mustDownloadContract ? bkPrimaryBtn : bkSecondaryBtn, "min-w-28 flex-1 sm:flex-none")}>
                  <Download className="h-4 w-4" aria-hidden="true" />{t(lang, "pbrep.download_original_contract", "Download Original Contract")}
                </button>
              )}
              {mustDownloadContract && (
                <span role="status" data-testid="step5-download-required" className="basis-full text-xs font-semibold text-amber-800 dark:text-amber-200">
                  {t(lang, "pbrep.download_contract_before_transfer", "Download the original contract first. Transfer & Post opens after the download.")}
                </span>
              )}
              <button type="button" data-testid="step5-top-transfer" onClick={() => onTransfer()} disabled={saving || isTransferred || mustDownloadContract} className={cn(bkPrimaryBtn, "min-w-28 flex-1 sm:flex-none disabled:cursor-not-allowed disabled:opacity-50")}>
                {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Send className="h-4 w-4" aria-hidden="true" />}
                {isTransferred ? t(lang, "pbrep.transferred_and_posted", "Transferred & Posted") : t(lang, "pbrep.transfer_and_post", "Transfer & Post")}
              </button>
            </>} />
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
