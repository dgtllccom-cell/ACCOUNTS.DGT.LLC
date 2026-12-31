"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  Eye,
  Loader2,
  Package,
  Pencil,
  Printer,
  Send,
} from "lucide-react";
import { t } from "@/lib/i18n/ui";
import { BkLeg, BkRows } from "@/components/booking/booking-ui";
import { cn } from "@/lib/utils";
import { useContractDownloadGate } from "@/features/purchases/components/use-contract-download-gate";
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
  StepGoodsDetailsTable,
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

/** One coloured, numbered card of the Step 5 voucher. */
const tone = {
  blue: ["border-blue-200 bg-blue-50/60 dark:border-blue-900 dark:bg-blue-950/30", "bg-blue-700", "text-blue-800 dark:text-blue-200"],
  green: ["border-emerald-200 bg-emerald-50/60 dark:border-emerald-900 dark:bg-emerald-950/30", "bg-emerald-600", "text-emerald-800 dark:text-emerald-200"],
  orange: ["border-orange-200 bg-orange-50/60 dark:border-orange-900 dark:bg-orange-950/30", "bg-orange-600", "text-orange-800 dark:text-orange-200"],
  purple: ["border-violet-200 bg-violet-50/60 dark:border-violet-900 dark:bg-violet-950/30", "bg-violet-600", "text-violet-800 dark:text-violet-200"],
  red: ["border-rose-200 bg-rose-50/60 dark:border-rose-900 dark:bg-rose-950/30", "bg-rose-600", "text-rose-800 dark:text-rose-200"],
} as const;
function VCard({ n, title, color, testId, children }: { n: React.ReactNode; title: string; color: keyof typeof tone; testId?: string; children: React.ReactNode }) {
  return (
  <section data-testid={testId} className={cn("min-w-0 rounded-lg border p-3", tone[color][0])}>
    <h3 className={cn("mb-2 flex items-center gap-2 text-sm font-black uppercase tracking-wide", tone[color][2])}>
      <span aria-hidden="true" className={cn("grid h-6 min-w-6 place-items-center rounded px-1 text-xs font-black text-white", tone[color][1])}>{n}</span>{title}
    </h3>
    {children}
  </section>
  );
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
  // contract has been downloaded once (shared with the transfer window).
  const contractGate = useContractDownloadGate(orderId);
  const sourceDocs = contractGate.documents;
  const downloadContract = contractGate.download;
  const mustDownloadContract = !isTransferred && contractGate.required;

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
  // ── the checklist and the operations a transfer will do (owner 31-Dec-2026: the Step 5 "final voucher" design) ──
  const has = (...v: unknown[]) => v.some((x) => String(x ?? "").trim() !== "" && String(x).trim() !== STEP_DASH);
  const checks: Array<[string, boolean]> = [
    [t(lang, "s5v.chk_booking", "Booking details completed"), has(data.bookingNo) && has(data.bookingDate)],
    [t(lang, "s5v.chk_dr", "Purchase account (DR) selected"), has(data.purchaseAccount.code, data.purchaseAccount.name)],
    [t(lang, "s5v.chk_cr", "Supplier account (CR) selected"), has(data.salesAccount.code, data.salesAccount.name)],
    [t(lang, "s5v.chk_goods", "Goods details completed"), data.lines.length > 0 && data.totals.amount > 0],
    [t(lang, "s5v.chk_shipping", "Loading & shipping details completed"), has(data.loading.fromCountry, data.loading.fromPort) && has(data.receiving.toCountry, data.receiving.toPort)],
    [t(lang, "s5v.chk_payment", "Payment & settlement completed"), has(data.paymentType)],
    [t(lang, "s5v.chk_reports", "Reports & remarks added"), has(shown.loading, shown.payment, shown.quantity, shown.journal)],
  ];
  const ready = checks.every(([, ok]) => ok);
  const opState = (done: boolean) => done
    ? <span className="rounded bg-emerald-500/20 px-2 py-0.5 text-[11px] font-bold text-emerald-300">{t(lang, "s5v.done", "Done")}</span>
    : <span className="rounded bg-emerald-600 px-2 py-0.5 text-[11px] font-bold text-white">{t(lang, "s5v.ready", "Ready")}</span>;
  const panelBtn = "flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-slate-500/60 bg-white/5 px-3 text-sm font-semibold text-white hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-50";
  const remarkBox = (label: string, text: string) => (
    <div className="mt-2">
      <p className="mb-1 text-xs font-bold text-slate-700 dark:text-slate-200">{label}</p>
      <p dir="auto" className="whitespace-pre-line rounded-md border border-slate-200 bg-white p-2 text-[12.5px] leading-relaxed text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">{text || STEP_DASH}</p>
    </div>
  );
  const company = branding?.legalName || branding?.entityName || meta.companyFooterName || "";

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

      <div className="grid gap-3 xl:grid-cols-[320px_minmax(0,1fr)]">
        {/* Left: the dark verification panel — checklist, what Transfer will post, the total and the actions. */}
        <aside data-testid="step5-side" className="space-y-3 rounded-xl bg-[#0b1f44] p-3 text-white shadow-lg xl:sticky xl:top-3 xl:self-start">
          <header className="flex items-start gap-3">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-lg bg-blue-600 text-xl font-black">5</span>
            <div className="min-w-0">
              <h2 className="text-base font-black uppercase leading-tight">{t(lang, "pbrep.step5_banner_title", "Step 5 – Final Verification")}</h2>
              <p className="text-xs text-slate-300">{t(lang, "s5v.subtitle", "Check all information and confirm the transfer.")}</p>
            </div>
          </header>

          <ul data-testid="step5-checklist" className="divide-y divide-white/10 rounded-lg border border-white/15 bg-white/5 px-3">
            {[...checks, [t(lang, "s5v.chk_ready", "Ready to transfer"), ready] as [string, boolean]].map(([label, ok]) => (
              <li key={label} className="flex items-center gap-2.5 py-2 text-[13px]">
                {ok ? <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-400" aria-hidden="true" /> : <Clock className="h-5 w-5 shrink-0 text-amber-400" aria-hidden="true" />}
                <span className={ok ? "" : "text-amber-200"}>{label}</span>
              </li>
            ))}
          </ul>

          <section data-testid="step5-transfer-summary" className="rounded-lg border border-white/15 bg-white/5 p-3">
            <h3 className="mb-2 flex items-center gap-2 text-xs font-black uppercase tracking-wide text-slate-200"><BookOpen className="h-4 w-4" aria-hidden="true" />{t(lang, "pbrep.business_roznamcha_title", "Business Roznamcha")}</h3>
            <div className="space-y-2">
              {([["DR", t(lang, "s5v.op_dr", "Post to purchase account (DR)"), drSerial, data.purchaseAccount.name || data.purchaseAccount.code], ["CR", t(lang, "s5v.op_cr", "Post to supplier account (CR)"), crSerial, data.salesAccount.name || data.salesAccount.code]] as const).map(([tag, label, serial, who]) => (
                <div key={tag} className="flex items-start gap-2 text-[13px]">
                  <span className="mt-0.5 rounded bg-blue-600 px-1.5 py-0.5 text-[10px] font-black">{tag}</span>
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold">{label}</div>
                    <div className="truncate text-[11px] text-slate-300"><bdi>{who}</bdi> · <span dir="ltr" className="font-mono">{fmtStepMoney(data.totals.finalAmount)} {base}</span></div>
                    {serial && <Link href={roznamchaHref(serial)} dir="ltr" className="inline-flex items-center gap-1 font-mono text-xs font-bold text-sky-300 hover:underline"><span>{serial}</span><ExternalLink className="h-3 w-3" aria-hidden="true" /></Link>}
                  </div>
                  {opState(isTransferred)}
                </div>
              ))}
              <div className="flex items-start gap-2 text-[13px]">
                <Package className="mt-0.5 h-4 w-4 shrink-0 text-slate-300" aria-hidden="true" />
                <div className="min-w-0 flex-1"><div className="font-semibold">{t(lang, "s5v.op_stock", "Stock")}</div><div className="text-[11px] text-slate-300">{t(lang, "s5v.op_stock_note", "Stock is added at Receiving & Customs, not at this transfer.")}</div></div>
              </div>
              {!isTransferred && <p className="text-[11px] font-semibold text-amber-200">{t(lang, "pbrep.numbers_after_transfer", "The DR and CR Roznamcha numbers are made when the bill is transferred and posted.")}</p>}
            </div>
          </section>

          <section className="rounded-lg border border-white/15 bg-black/20 p-3 text-center">
            <p className="text-[11px] font-bold uppercase tracking-wide text-slate-300">{t(lang, "s5v.total_value", "Total transaction value")}</p>
            <p dir="ltr" className="text-2xl font-black text-emerald-400">{base} {fmtStepMoney(data.totals.finalAmount)}</p>
            <p dir="ltr" className="text-xs text-slate-300">{cur} {fmtStepMoney(data.totals.amount)} · {data.rateLabel || STEP_DASH}</p>
          </section>

          <div className="space-y-2">
            {sourceDocs.length > 0 && (
              <button type="button" data-testid="step5-download-contract" onClick={downloadContract} title={sourceDocs.map((d) => d.filename).join(", ")}
                className={cn(panelBtn, mustDownloadContract && "border-amber-400 bg-amber-500/20")}>
                <Download className="h-4 w-4" aria-hidden="true" />{t(lang, "pbrep.download_original_contract", "Download Original Contract")}
              </button>
            )}
            {mustDownloadContract && (
              <p role="status" data-testid="step5-download-required" className="text-xs font-semibold text-amber-200">
                {t(lang, "pbrep.download_contract_before_transfer", "Download the original contract first. Transfer & Post opens after the download.")}
              </p>
            )}
            <button type="button" data-testid="step5-top-transfer" onClick={() => onTransfer()} disabled={saving || isTransferred || mustDownloadContract}
              className="flex min-h-14 w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 px-3 text-base font-black text-white shadow hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50">
              {saving ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> : isTransferred ? <CheckCircle2 className="h-5 w-5" aria-hidden="true" /> : <Send className="h-5 w-5" aria-hidden="true" />}
              {isTransferred ? t(lang, "pbrep.transferred_and_posted", "Transferred & Posted") : t(lang, "pbrep.transfer_and_post", "Transfer & Post")}
            </button>
            <button type="button" data-testid="step5-top-verify" onClick={() => onConfirmVerify()} disabled={saving} className={panelBtn}><CheckCircle2 className="h-4 w-4" aria-hidden="true" />{t(lang, "pbrep.confirm_and_verify", "Confirm & Verify")}</button>
            <button type="button" data-testid="step5-view-bill" onClick={() => setViewOpen(true)} className={panelBtn}><Eye className="h-4 w-4" aria-hidden="true" />{t(lang, "pbrep.view_booking_bill", "View (Booking / Bill)")}</button>
            <button type="button" data-testid="step5-print" onClick={handlePrintContract} className={panelBtn}><Printer className="h-4 w-4" aria-hidden="true" />{t(lang, "s5v.print_voucher", "Print voucher")}</button>
            {onBackToEdit && <button type="button" data-testid="step5-back" onClick={onBackToEdit} className={panelBtn}><ArrowLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />{t(lang, "s5v.back_review", "Back to review (Step 4)")}</button>}
          </div>

          <section data-testid="step5-status" className="rounded-lg border border-white/15 bg-white/5 p-3 text-[13px]">
            <p className="mb-1 flex items-center gap-1.5 font-bold">
              {isTransferred ? <CheckCircle2 className="h-4 w-4 text-emerald-400" aria-hidden="true" /> : <Clock className="h-4 w-4 text-amber-400" aria-hidden="true" />}
              {t(lang, "bk.status", "Status")}: {isTransferred ? t(lang, "pbrep.transferred_and_posted", "Transferred & Posted") : t(lang, "pbrep.status_pending", "Pending")}
            </p>
            <dl className="grid grid-cols-[64px_minmax(0,1fr)] gap-x-2 gap-y-1 text-xs">
              {([
                [t(lang, "bk.when", "When"), transferParts.date === STEP_DASH ? STEP_DASH : transferParts.combined],
                [t(lang, "bk.where", "Where"), [safeVal(meta.cityBranchName || data.branch.name, ""), [meta.branchCode || data.branch.code, meta.countryName].filter(Boolean).join(" · ")].filter(Boolean).join(" · ") || STEP_DASH],
                [t(lang, "bk.by", "By"), safeVal(transferredByStr)],
              ] as const).map(([label, value]) => (
                <React.Fragment key={label}><dt className="text-slate-400">{label}</dt><dd className="font-semibold"><bdi>{isTransferred ? value : STEP_DASH}</bdi></dd></React.Fragment>
              ))}
            </dl>
          </section>

          <section data-testid="step5-history" className="rounded-lg border border-white/15 bg-white/5 p-3">
            <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-slate-300">{t(lang, "pbrep.action_history", "Action History")}</p>
            <p data-testid="step5-edit-count" className="mb-2 flex items-center gap-1.5 text-sm font-bold"><Pencil className="h-3.5 w-3.5 text-sky-300" aria-hidden="true" />{t(lang, "bk.edited_times", "Edited {n} times").replace("{n}", String(editCount))}</p>
            <ol className="space-y-2">
              {history.map((h) => {
                const isEdit = h.word === t(lang, "pbrep.history_edited", "Edited");
                if (isEdit) editNo += 1;
                return (
                  <li key={h.key} className="text-xs">
                    <div className="font-bold">{isEdit ? t(lang, "bk.edit_n", "Edit {n}").replace("{n}", String(editNo)) : h.word}</div>
                    <div className="text-slate-400">{h.at && <bdi dir="ltr" className="font-mono">{formatDateTimeParts(h.at).combined}</bdi>}{h.by ? <> · <bdi>{h.by}</bdi></> : null}</div>
                  </li>
                );
              })}
              {history.length === 0 && <li className="text-xs text-slate-400">{STEP_DASH}</li>}
            </ol>
          </section>
        </aside>

        {/* Right: the bill as a final voucher */}
        <article data-testid="step5-voucher" className="min-w-0 space-y-3 rounded-xl border border-slate-200 bg-white p-3 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-4">
          <header className="flex flex-wrap items-start justify-between gap-3 border-b-2 border-[#0b1f44] pb-3 dark:border-slate-600">
            <div className="flex min-w-0 items-center gap-3">
              {branding?.logoUrl && <img src={branding.logoUrl} alt="" className="h-12 w-auto max-w-[140px] object-contain" />}
              <div className="min-w-0">
                {company && <p className="text-xl font-black text-[#0b1f44] dark:text-white"><bdi>{company}</bdi></p>}
                <p className="text-xs text-slate-600 dark:text-slate-300"><bdi>{[branding?.address, branding?.phone, branding?.email].filter(Boolean).join(" · ")}</bdi></p>
              </div>
            </div>
            <div className="min-w-[220px] overflow-hidden rounded-lg border-2 border-[#0b1f44] text-[12.5px] dark:border-slate-500">
              <div className="bg-[#0b1f44] px-3 py-1 text-center text-white">
                <p className="font-black uppercase">{t(lang, "s5v.voucher_title", "Purchase Booking Order")}</p>
                <p className="text-[10px] font-bold uppercase tracking-widest text-sky-200">{t(lang, "s5v.final_voucher", "Final voucher")}</p>
              </div>
              <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 px-3 py-1.5">
                {([[t(lang, "pbrep.booking_no", "Booking No."), data.bookingNo], [t(lang, "s5v.serial_no", "Serial No."), data.serialNo], [t(lang, "pbrep.contract_no", "Contract No."), data.contractNo], [t(lang, "s5v.booking_date", "Booking date"), data.bookingDate]] as const).map(([k, v]) => (
                  <React.Fragment key={k}><dt className="text-slate-500">{k}</dt><dd dir="ltr" className="text-end font-mono font-bold text-blue-800 dark:text-blue-300">{safeVal(v)}</dd></React.Fragment>
                ))}
              </dl>
            </div>
          </header>

          <div className="grid gap-3 lg:grid-cols-3">
            <VCard n={1} title={t(lang, "s5v.card_booking", "Booking details & branch")} color="blue" testId="step5-card-booking">
              <BkRows className="text-xs" rows={[
                [t(lang, "s5v.booking_date", "Booking date"), safeVal(data.bookingDate)],
                [t(lang, "pbrep.booking_no", "Booking No."), safeVal(data.bookingNo)],
                [t(lang, "pbk.payment_condition", "Payment Condition"), safeVal(data.paymentType)],
                [t(lang, "s5v.shipping_type", "Shipping type"), modeWord(data.loading.by) || safeVal(data.shipType)],
                [t(lang, "pbk.country", "Country"), safeVal(meta.countryName)],
                [t(lang, "s5v.branch", "Branch"), safeVal(meta.cityBranchName || data.branch.name)],
                [t(lang, "s5v.created_by", "Created by"), safeVal(data.branch.userName || meta.userName)],
              ]} />
            </VCard>
            {([[2, t(lang, "s5v.card_dr", "Purchase account (DR)"), "green", data.purchaseAccount, "step5-card-dr"], [3, t(lang, "s5v.card_cr", "Supplier account (CR)"), "orange", data.salesAccount, "step5-card-cr"]] as const).map(([n, title, color, a, id]) => (
              <VCard key={id} n={n} title={title} color={color} testId={id}>
                <BkRows className="text-xs" rows={[
                  [t(lang, "s5v.account_code", "Account code"), <span key="c" dir="ltr" className="font-mono">{safeVal(a.code)}</span>],
                  [t(lang, "s5v.account_name", "Account name"), safeVal(a.name)],
                  [t(lang, "s5v.company", "Company"), safeVal(a.company)],
                  [t(lang, "s5v.phone", "Phone"), <span key="p" dir="ltr">{safeVal(a.phone)}</span>],
                  [t(lang, "s5v.address", "Address"), safeVal(a.address)],
                ]} />
              </VCard>
            ))}
          </div>

          <StepGoodsDetailsTable data={data} lang={lang} />

          <div className="grid gap-3 lg:grid-cols-3">
            <VCard n={1} title={t(lang, "pbk.shipping_details", "Shipping Details")} color="purple" testId="step5-shipping">
              <div className="space-y-2">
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
              </div>
              {remarkBox(t(lang, "pbrep.loading_remarks_short", "Loading Remarks"), loadingRemarksText)}
            </VCard>

            <VCard n={2} title={t(lang, "pbrep.goods_report", "Goods Report")} color="green" testId="step5-goods">
              <BkRows className="text-xs" rows={[
                [t(lang, "s5v.total_items", "Total items"), String(data.totals.items || data.lines.length)],
                [t(lang, "pbrep.total_qty", "Total Quantity"), <span key="q" dir="ltr" className="font-mono">{fmtStepQty(data.totals.qty)} {data.totals.unit || ""}</span>],
                [t(lang, "pbrep.gross_weight_mt", "Gross Weight (MT)"), fmtStepMoney(data.totals.grossMt, 3)],
                [t(lang, "pbrep.net_weight_mt", "Net Weight (MT)"), fmtStepMoney(data.totals.netMt, 3)],
                [t(lang, "pbrep.total_amount", "Total Amount"), money(data.totals.amount, cur)],
                [t(lang, "pbrep.exchange_rate", "Exchange Rate"), <span key="r" dir="ltr" className="font-mono">{data.rateLabel || STEP_DASH}</span>],
                [t(lang, "pbrep.final_amount", "Final Amount"), money(data.totals.finalAmount, base)],
              ]} />
              {remarkBox(t(lang, "pbrep.goods_remarks_short", "Goods Remarks"), quantityRemarksText)}
            </VCard>

            <VCard n={3} title={t(lang, "pbrep.payment_report", "Payment Report")} color="orange" testId="step5-payment">
              <BkRows className="text-xs" rows={[
                [t(lang, "pbk.payment_condition", "Payment Condition"), safeVal(data.paymentType)],
                [t(lang, "pbk.payment_method", "Payment Method"), data.paymentMethod ? t(lang, `pbk.pm_${data.paymentMethod}` as never, data.paymentMethod) : STEP_DASH],
                [t(lang, "s5v.advance_percent", "Advance %"), data.payment.advancePercent ? `${data.payment.advancePercent}%` : STEP_DASH],
                [t(lang, "pbrep.advance_payment", "Advance Payment"), money(data.payment.advanceFinal, base)],
                [t(lang, "s5v.advance_date", "Advance date"), safeVal(data.payment.advanceDate)],
                [t(lang, "pbrep.balance_amount", "Balance Amount"), money(data.payment.balanceFinal, base)],
                [t(lang, "s5v.final_payment_date", "Final payment date"), safeVal(data.payment.finalPaymentDate)],
                [t(lang, "pbrep.payment_status", "Payment Status"), <StatusPillBadge key="p" status={data.payment.status || "pending"} lang={lang} />],
              ]} />
              {remarkBox(t(lang, "pbrep.payment_remarks_short", "Payment Remarks"), paymentRemarksText)}
            </VCard>
          </div>

          <VCard n={4} title={t(lang, "pbrep.final_contract_report_short", "Final Contract Report")} color="red" testId="step5-contract">
            <p dir="auto" className="whitespace-pre-wrap rounded-md border border-slate-200 bg-white p-2.5 text-sm leading-relaxed text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">{narrationText || STEP_DASH}</p>
          </VCard>
        </article>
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
