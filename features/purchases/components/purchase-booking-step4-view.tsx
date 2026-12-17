"use client";

import { BillReportLibraryPicker, keepBillReportText } from "@/components/reports/bill-report-library-picker";
import { ReportTextWindow } from "@/components/reports/report-text-window";
import { libraryKindForRemark } from "@/lib/reports/bill-report-library";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Bold,
  BookOpen,
  CheckCircle2,
  Clock,
  Eye,
  FileText,
  Italic,
  Link2,
  List,
  ListOrdered,
  Loader2,
  Maximize2,
  Minimize2,
  Package,
  Save,
  Star,
  Table2,
  Trash2,
  Truck,
  Underline,
  Wallet,
} from "lucide-react";
import { t } from "@/lib/i18n/ui";
import { cn } from "@/lib/utils";
import type { SupportedLanguage } from "@/lib/i18n/languages";
import { printStore } from "@/lib/store/print-store";
import { resolveDocumentBranding, type BrandingScope } from "@/lib/reports/resolve-document-branding";
import { renderBookingContractHtml, type ContractBranding } from "@/lib/purchases/booking-contract-html";
import {
  BOOKING_REPORT_REMARK_FIELDS,
  suggestedRemarks,
  type BookingReportData,
  type BookingReportRemarkKind,
} from "@/lib/purchases/booking-report";
import { PurchaseBookingReportViewer } from "@/features/purchases/components/purchase-booking-report";
import {
  KeyValRow,
  safeVal,
  fmtStepMoney,
  fmtStepQty,
  StepBanner,
  StepGoodsDetailsTable,
  StepSummaryCardsGrid,
  StepTopStrip,
  useStepTopBarSlot,
  type StepExtendedMeta,
} from "@/features/purchases/components/purchase-booking-step-shared";

import type { RoznamchaTransferDetails } from "./purchase-booking-step5-view";

type RemarkDrafts = Record<BookingReportRemarkKind, string>;

const SMALL_CARD_LIMIT = 2000;
const FULL_REPORT_LIMIT = 5000;

export function PurchaseBookingStep4View({
  orderId,
  data,
  meta,
  lang,
  formValues,
  brandingScope,
  roznamchaDetails,
  savedRemarks,
  isTransferred = false,
  canEditPosted = false,
  onUpdateFormFields,
  onSaveRemark,
  onSaveAllRemarks,
  onSaveBooking,
  onConfirmVerify,
  onNext,
  onBackToEdit,
  onBackToRegister,
  onSwitchStep,
  saving = false,
}: {
  orderId: string | null;
  data: BookingReportData;
  meta: StepExtendedMeta;
  lang: string;
  formValues: {
    loadingReport?: string;
    paymentReport?: string;
    quantityReport?: string;
    remarks?: string;
  };
  brandingScope: BrandingScope;
  roznamchaDetails?: RoznamchaTransferDetails | null;
  /** The remarks as saved on the server. A card shows "Saved" only when its text equals this. */
  savedRemarks?: RemarkDrafts;
  isTransferred?: boolean;
  /** An administrator may still write the reports of a posted bill (text only: amounts and postings stay). */
  canEditPosted?: boolean;
  onUpdateFormFields: (patch: Record<string, string>) => void;
  onSaveRemark: (kind: BookingReportRemarkKind, value: string) => Promise<boolean>;
  onSaveAllRemarks: (values: RemarkDrafts) => Promise<boolean>;
  onSaveBooking: () => Promise<void> | void;
  onConfirmVerify: () => Promise<void> | void;
  onNext: () => void;
  onBackToEdit: () => void;
  onBackToRegister?: () => void;
  onSwitchStep?: (step: "booking" | "goods" | "shipping" | "reports_tab" | "report") => void;
  saving?: boolean;
}) {
  const isRtl = ["ur", "ar", "fa", "ps"].includes(lang);
  const locked = data.locked && Boolean(orderId) && !(canEditPosted && String(data.status).toLowerCase() !== "cancelled");
  const [openReport, setOpenReport] = useState<BookingReportRemarkKind | null>(null);
  const autoDrafts = useMemo(
    () => suggestedRemarks(data, (k, fb) => t(lang, k as never, fb)),
    [data, lang]
  );

  const [drafts, setDrafts] = useState<RemarkDrafts>({
    loading: formValues.loadingReport ?? data.remarks.loading ?? "",
    payment: formValues.paymentReport ?? data.remarks.payment ?? "",
    quantity: formValues.quantityReport ?? data.remarks.quantity ?? "",
    journal: formValues.remarks ?? data.remarks.journal ?? "",
  });

  // Track which remarks match the persisted server/saved record
  // `data.remarks` follows the text being typed (it is built from the live form), so it cannot tell what is saved:
  // typing in one card marked it — and every other card — "Saved". The server copy (`savedRemarks`) decides.
  const serverRemarks: RemarkDrafts = savedRemarks ?? {
    loading: data.remarks.loading ?? "",
    payment: data.remarks.payment ?? "",
    quantity: data.remarks.quantity ?? "",
    journal: data.remarks.journal ?? "",
  };
  const [savedSnapshots, setSavedSnapshots] = useState<RemarkDrafts>(serverRemarks);

  const lastOrderKeyRef = useRef<string>("");
  useEffect(() => {
    if (!savedRemarks) return;
    const key = `${orderId || "unsaved"}:${savedRemarks.loading}:${savedRemarks.payment}:${savedRemarks.quantity}:${savedRemarks.journal}`;
    if (lastOrderKeyRef.current !== key) {
      lastOrderKeyRef.current = key;
      setSavedSnapshots({ ...savedRemarks });
    }
  }, [orderId, savedRemarks?.loading, savedRemarks?.payment, savedRemarks?.quantity, savedRemarks?.journal]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    setDrafts({
      loading: formValues.loadingReport ?? "",
      payment: formValues.paymentReport ?? "",
      quantity: formValues.quantityReport ?? "",
      journal: formValues.remarks ?? "",
    });
  }, [orderId, formValues.loadingReport, formValues.paymentReport, formValues.quantityReport, formValues.remarks]);

  const [savingKind, setSavingKind] = useState<BookingReportRemarkKind | "all" | null>(null);
  const topBarSlot = useStepTopBarSlot();
  const [statusNotice, setStatusNotice] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [viewOpen, setViewOpen] = useState(false);
  const [contractExpanded, setContractExpanded] = useState(false);
  const [branding, setBranding] = useState<ContractBranding | null>(null);

  const loadingRef = useRef<HTMLTextAreaElement>(null);
  const paymentRef = useRef<HTMLTextAreaElement>(null);
  const quantityRef = useRef<HTMLTextAreaElement>(null);
  const journalRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    let alive = true;
    resolveDocumentBranding(brandingScope, lang as SupportedLanguage)
      .then((res) => { if (alive) setBranding(res); })
      .catch(() => {});
    return () => { alive = false; };
  }, [brandingScope, lang]);

  const previewData = useMemo<BookingReportData>(
    () => ({
      ...data,
      remarks: {
        loading: drafts.loading || autoDrafts.loading,
        payment: drafts.payment || autoDrafts.payment,
        quantity: drafts.quantity || autoDrafts.quantity,
        journal: drafts.journal || autoDrafts.journal,
      },
    }),
    [data, drafts, autoDrafts]
  );

  const updateField = (kind: BookingReportRemarkKind, nextVal: string) => {
    const maxLen = kind === "journal" ? FULL_REPORT_LIMIT : SMALL_CARD_LIMIT;
    const clipped = nextVal.slice(0, maxLen);
    setDrafts((prev) => ({ ...prev, [kind]: clipped }));
    onUpdateFormFields({ [BOOKING_REPORT_REMARK_FIELDS[kind]]: clipped });
  };


  const handleSaveOne = async (kind: BookingReportRemarkKind) => {
    if (locked) return;
    setSavingKind(kind);
    setStatusNotice(null);
    try {
      if (!orderId) {
        await onSaveBooking();
        return;
      }
      const ok = await onSaveRemark(kind, drafts[kind]);
      if (ok) {
        setSavedSnapshots((prev) => ({ ...prev, [kind]: drafts[kind] }));
        // Keep the wording in Settings → Bill Report Details so it can be picked on any other bill.
        void keepBillReportText(libraryKindForRemark(kind), drafts[kind]);
        setStatusNotice({ type: "ok", text: t(lang, "pbrep.remark_saved", "Saved") });
      }
    } catch (err) {
      setStatusNotice({
        type: "err",
        text: err instanceof Error ? err.message : t(lang, "pbrep.remark_save_failed", "Could not save. Please try again."),
      });
    } finally {
      setSavingKind(null);
    }
  };

  const handleSaveAll = async () => {
    if (locked) return;
    setSavingKind("all");
    setStatusNotice(null);
    try {
      if (!orderId) {
        await onSaveBooking();
        return;
      }
      const ok = await onSaveAllRemarks(drafts);
      if (ok) {
        setSavedSnapshots({ ...drafts });
        for (const k of Object.keys(drafts) as BookingReportRemarkKind[]) void keepBillReportText(libraryKindForRemark(k), drafts[k]);
        setStatusNotice({ type: "ok", text: t(lang, "pbrep.all_reports_saved", "All Step 4 reports saved successfully.") });
      }
    } catch (err) {
      setStatusNotice({
        type: "err",
        text: err instanceof Error ? err.message : t(lang, "pbrep.remark_save_failed", "Could not save. Please try again."),
      });
    } finally {
      setSavingKind(null);
    }
  };

  const handleClear = (kind: BookingReportRemarkKind) => {
    if (locked) return;
    updateField(kind, "");
  };

  const handlePrintContract = async () => {
    const html = renderBookingContractHtml(previewData, branding, lang);
    const title = `${t(lang, "pbdoc.title_contract", "Purchase Contract")}${data.bookingNo ? ` — ${data.bookingNo}` : ""}`;
    printStore.openPrint(html, title, { lang });
  };

  const insertFormat = (prefix: string, suffix = "", placeholder = "") => {
    if (locked) return;
    const el = journalRef.current;
    const current = drafts.journal;
    if (!el) {
      updateField("journal", `${current}${prefix}${placeholder}${suffix}`);
      return;
    }
    const start = el.selectionStart ?? current.length;
    const end = el.selectionEnd ?? current.length;
    const selected = current.slice(start, end) || placeholder;
    const next = `${current.slice(0, start)}${prefix}${selected}${suffix}${current.slice(end)}`;
    updateField("journal", next);
    setTimeout(() => {
      el.focus();
      const pos = start + prefix.length + selected.length + suffix.length;
      el.setSelectionRange(pos, pos);
    }, 0);
  };

  const isSaved = (kind: BookingReportRemarkKind) => {
    if (!orderId) return false;
    const saved = savedSnapshots[kind].trim();
    const current = drafts[kind].trim();
    return Boolean(saved) && saved === current;
  };

  const smallCards: {
    kind: Exclude<BookingReportRemarkKind, "journal">;
    title: string;
    headerCls: string;
    borderCls: string;
    icon: React.ReactNode;
    ref: React.RefObject<HTMLTextAreaElement | null>;
    testId: string;
    saveTestId: string;
  }[] = [
    {
      kind: "loading",
      title: t(lang, "pbrep.loading_report", "Loading Report"),
      headerCls: "from-blue-600 to-sky-600",
      borderCls: "border-blue-200/90 dark:border-blue-900/60",
      icon: <Truck className="h-4 w-4" />,
      ref: loadingRef,
      testId: "remark-loading",
      saveTestId: "remark-save-loading",
    },
    {
      kind: "payment",
      title: t(lang, "pbrep.payment_report", "Payment Report"),
      headerCls: "from-indigo-600 to-violet-600",
      borderCls: "border-indigo-200/90 dark:border-indigo-900/60",
      icon: <Wallet className="h-4 w-4" />,
      ref: paymentRef,
      testId: "remark-payment",
      saveTestId: "remark-save-payment",
    },
    {
      kind: "quantity",
      title: t(lang, "pbrep.goods_report", "Goods Report"),
      headerCls: "from-emerald-600 to-green-600",
      borderCls: "border-emerald-200/90 dark:border-emerald-900/60",
      icon: <Package className="h-4 w-4" />,
      ref: quantityRef,
      testId: "remark-quantity",
      saveTestId: "remark-save-quantity",
    },
  ];

  const statusItems: { kind: BookingReportRemarkKind; label: string }[] = [
    { kind: "loading", label: t(lang, "pbrep.loading_report", "Loading Report") },
    { kind: "payment", label: t(lang, "pbrep.payment_report", "Payment Report") },
    { kind: "quantity", label: t(lang, "pbrep.goods_report", "Goods Report") },
    { kind: "journal", label: t(lang, "pbrep.final_contract_report_short", "Final Contract Report") },
  ];

  const money = (value: number | null, unit: string) =>
    value === null ? safeVal(null) : [fmtStepMoney(value), unit].filter(Boolean).join(" ");
  const facts: Record<BookingReportRemarkKind, [string, string][]> = {
    loading: [
      [t(lang, "pbrep.from_country", "From Country"), data.loading.fromCountry],
      [t(lang, "pbrep.from_port", "From Port"), data.loading.fromPort],
      [t(lang, "pbrep.loading_date", "Loading Date"), data.loading.date],
      [t(lang, "pbrep.to_country", "To Country"), data.receiving.toCountry],
      [t(lang, "pbrep.to_port", "To Port"), data.receiving.toPort],
      [t(lang, "pbk.receiving_date", "Receiving Date"), data.receiving.date],
    ],
    payment: [
      [t(lang, "pbk.payment_condition", "Payment Condition"), data.paymentType],
      [t(lang, "pbrep.total_amount", "Total Amount"), money(data.totals.amount, data.currency)],
      [t(lang, "pbrep.exchange_rate", "Exchange Rate"), data.rateLabel],
      [t(lang, "pbrep.final_amount", "Final Amount"), money(data.totals.finalAmount, data.baseCurrency)],
      [t(lang, "pbrep.advance_payment", "Advance Payment"), money(data.payment.advanceFinal, data.baseCurrency)],
      [t(lang, "pbrep.balance_amount", "Balance Amount"), money(data.payment.balanceFinal, data.baseCurrency)],
      [t(lang, "pbrep.payment_status", "Payment Status"), data.payment.status],
    ],
    quantity: [
      [t(lang, "pbrep.total_qty", "Total Quantity"), [fmtStepQty(data.totals.qty), data.totals.unit].filter(Boolean).join(" ")],
      [t(lang, "pbrep.gross_weight_mt", "Gross Weight (MT)"), fmtStepMoney(data.totals.grossMt, 3)],
      [t(lang, "pbrep.net_weight_mt", "Net Weight (MT)"), fmtStepMoney(data.totals.netMt, 3)],
      [t(lang, "pbrep.total_amount", "Total Amount"), money(data.totals.amount, data.currency)],
      [t(lang, "pbrep.final_amount", "Final Amount"), money(data.totals.finalAmount, data.baseCurrency)],
    ],
    journal: [],
  };

  return (
    <div dir={isRtl ? "rtl" : "ltr"} className="w-full space-y-3 rounded-2xl border border-slate-200/80 bg-[#edf3fb] p-3 dark:border-slate-800 dark:bg-slate-950 sm:p-4">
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
        actions={
          <>
            <button type="button" onClick={onBackToEdit} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 shadow-2xs transition hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
              <ArrowLeft className={cn("h-3.5 w-3.5", isRtl && "rotate-180")} /> {t(lang, "pbrep.back_to_edit", "Back to Edit")}
            </button>
            <button type="button" data-testid="step4-top-save" onClick={handleSaveAll} disabled={saving || savingKind !== null || (locked)} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 shadow-2xs transition hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
              {savingKind === "all" || saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5 text-slate-500" />} {t(lang, "pbk.save", "Save")}
            </button>
            <button type="button" data-testid="step4-top-next" onClick={onNext} className="inline-flex h-8 items-center gap-1 rounded-lg bg-emerald-600 px-3.5 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-700">
              {t(lang, "pbk.next", "Next")} <ArrowRight className={cn("h-3.5 w-3.5", isRtl && "rotate-180")} />
            </button>
          </>
        }
      />

      <div className="flex flex-col gap-3">
        {/* Left Sidebar */}
        <aside className="grid w-full shrink-0 items-stretch gap-3 lg:grid-cols-2">
          {/* ACTIONS — shown here only when the page has no unified top bar (the buttons live up there otherwise) */}
          <section className={cn(topBarSlot && "hidden", "rounded-xl border border-slate-200/90 bg-white p-3 shadow-xs dark:border-slate-800 dark:bg-slate-900 lg:col-span-2")}>
            <h3 className="mb-2.5 flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-slate-800 dark:text-slate-100">
              <Star className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
              <span>{t(lang, "purchase.actions_short", "ACTIONS")}</span>
            </h3>
            <div className="grid gap-2 sm:grid-cols-4">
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
                onClick={onNext}
                className="flex h-9 w-full items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-emerald-600 to-green-600 px-3 text-xs font-bold text-white shadow-xs transition hover:from-emerald-700 hover:to-green-700"
              >
                <ArrowRight className={cn("h-3.5 w-3.5", isRtl && "rotate-180")} />
                <span>{t(lang, "pbrep.next_step5", "Next (Step 5)")}</span>
              </button>
              <button
                type="button"
                onClick={handleSaveAll}
                disabled={saving || savingKind !== null || (locked)}
                className="flex h-9 w-full items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 shadow-2xs transition hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                {savingKind === "all" || saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />}
                <span>{t(lang, "pbrep.save_all_reports", "Save All Reports")}</span>
              </button>
            </div>
          </section>

          {/* Report Status (Step 4 Progress) */}
          <section className="rounded-xl border border-slate-200/90 bg-white p-3 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-2.5 flex items-center gap-2 border-b border-slate-100 pb-2 dark:border-slate-800">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-blue-600 text-white">
                <FileText className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <h3 className="text-sm font-black text-slate-900 dark:text-white">
                  {t(lang, "pbrep.report_status_title", "Report Status")}
                </h3>
                <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  {t(lang, "pbrep.step4_progress_sub", "(Step 4 Progress)")}
                </p>
              </div>
            </div>
            <div className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
              {statusItems.map((item) => {
                const ok = isSaved(item.kind);
                return (
                  <div key={item.kind} className="flex items-center justify-between gap-2 text-[13px]">
                    <span className="flex min-w-0 items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-200">
                      <CheckCircle2 className={cn("h-3.5 w-3.5 shrink-0", ok ? "text-emerald-600" : "text-slate-400")} />
                      <span className="truncate">{item.label}</span>
                    </span>
                    <span
                      className={cn(
                        "inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-bold",
                        ok
                          ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                          : "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
                      )}
                    >
                      {ok ? t(lang, "pbrep.badge_saved", "Saved") : t(lang, "pbrep.badge_not_saved", "Not Saved")}
                    </span>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="grid content-start gap-x-6 gap-y-2 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900 sm:grid-cols-2">
            <h3 className="col-span-full flex min-h-9 items-center gap-2 border-b border-slate-100 pb-2 text-sm font-black dark:border-slate-800"><BookOpen className="h-4 w-4 text-blue-600" />{t(lang, "pbrep.business_roznamcha_title", "Business Roznamcha")}</h3>
            <KeyValRow label={t(lang, "pbrep.transfer_status", "Transfer Status")} value={isTransferred ? t(lang, "pbrep.status_transferred", "Transferred") : t(lang, "pbrep.status_pending", "Pending")} />
            <KeyValRow label={t(lang, "pbrep.dr_roznamcha_no", "DR Roznamcha No.")} value={safeVal(isTransferred ? roznamchaDetails?.drRoznamchaNo : null)} mono />
            <KeyValRow label={t(lang, "pbrep.cr_roznamcha_no", "CR Roznamcha No.")} value={safeVal(isTransferred ? roznamchaDetails?.crRoznamchaNo : null)} mono />
            <KeyValRow label={t(lang, "pbrep.transferred_by", "Transferred By")} value={safeVal(isTransferred ? roznamchaDetails?.transferredBy : null)} />
          </section>
        </aside>

        {/* Main Content Column */}
        <div className="w-full min-w-0 space-y-3">
          <StepBanner
            icon={<FileText className="h-5 w-5" />}
            title={t(lang, "pbrep.step4_banner_title", "Step 4 – Reports (Write & Save)")}
            subtitle={t(
              lang,
              "pbrep.step4_banner_subtitle",
              "Enter or update the reports for Loading, Payment, Goods and Final Contract. All reports will be verified in Step 5."
            )}
          />

          {statusNotice && (
            <div
              role="status"
              className={cn(
                "rounded-xl border px-3.5 py-2 text-xs font-bold",
                statusNotice.type === "ok"
                  ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200"
                  : "border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200"
              )}
            >
              {statusNotice.text}
            </div>
          )}

          {data.locked && Boolean(orderId) && !locked && (
            <p role="status" data-testid="report-posted-note" className="rounded-xl border border-sky-200 bg-sky-50 px-3.5 py-2 text-[13px] font-semibold text-sky-800 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-200">
              {t(lang, "pbrep.posted_can_write", "This bill is posted. You can still write its reports: the amounts and the posting stay as they are.")}
            </p>
          )}

          {locked && (
            <p role="status" data-testid="report-locked-note" className="rounded-xl border border-sky-200 bg-sky-50 px-3.5 py-2 text-[13px] font-semibold text-sky-800 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-200">
              {t(lang, "pbrep.locked_note", "This bill is posted / transferred: the report is read-only. Remarks cannot be changed here because editing a posted bill reverses its posting.")}
            </p>
          )}

          <StepSummaryCardsGrid data={data} meta={meta} lang={lang} variant="step4" />

          <StepGoodsDetailsTable data={data} lang={lang} />

          {/* 3 Side-by-Side Editable Report Cards */}
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
            {smallCards.map((card) => {
              const val = drafts[card.kind];
              const isReadOnly = locked;
              return (
                <section
                  key={card.kind}
                  className={cn("flex min-w-0 flex-col overflow-hidden rounded-xl border bg-white shadow-xs dark:bg-slate-900", card.borderCls)}
                >
                  <header className={cn("flex items-center justify-between gap-2 bg-gradient-to-r px-3 py-2 text-white", card.headerCls)}>
                    <div className="flex min-w-0 items-center gap-2">
                      {card.icon}
                      <h3 className="truncate text-sm font-black tracking-wide">{card.title}</h3>
                    </div>
                    <BillReportLibraryPicker kind={libraryKindForRemark(card.kind)} lang={lang} disabled={isReadOnly} onPick={(text) => updateField(card.kind, text)} />
                  </header>
                  <div className="flex flex-1 flex-col gap-2 p-3">
                    <div className="space-y-1 border-b border-slate-200 pb-2 dark:border-slate-800" data-testid={`step4-${card.kind}-facts`}>
                      {facts[card.kind].map(([label, value]) => <KeyValRow key={label} label={label} value={safeVal(value)} />)}
                    </div>
                    <div className="relative flex-1">
                      <textarea
                        ref={card.ref}
                        rows={6}
                        maxLength={SMALL_CARD_LIMIT}
                        value={val}
                        disabled={isReadOnly}
                        data-testid={card.testId}
                        onChange={(e) => updateField(card.kind, e.target.value)}
                        placeholder={autoDrafts[card.kind]}
                        className="w-full resize-none rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 pe-8 text-[13px] font-medium leading-relaxed text-slate-800 outline-none focus:border-blue-500 focus:bg-white disabled:cursor-not-allowed disabled:opacity-75 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-100 dark:focus:bg-slate-900"
                      />
                      {!isReadOnly && (
                        // Pencil = the drop-down of this report type's saved texts (Settings → Bill Report Details),
                        // with the bill's automatic text first; pick one or just type a new one.
                        <BillReportLibraryPicker
                          className="absolute end-2 top-2"
                          variant="icon"
                          kind={libraryKindForRemark(card.kind)}
                          lang={lang}
                          suggestion={autoDrafts[card.kind]}
                          onPick={(text) => { updateField(card.kind, text); card.ref.current?.focus(); }}
                        />
                      )}
                    </div>
                    <div className="text-end text-xs font-semibold text-slate-500 dark:text-slate-400">
                      {t(lang, "pbrep.characters_count", "Characters")}: {val.length.toLocaleString("en-US")} / 2,000
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      <button
                        type="button"
                        data-testid={card.saveTestId}
                        disabled={isReadOnly || savingKind !== null}
                        onClick={() => handleSaveOne(card.kind)}
                        className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg bg-gradient-to-r from-blue-600 to-sky-600 px-2 text-[13px] font-bold text-white shadow-2xs transition hover:from-blue-700 hover:to-sky-700 disabled:opacity-50"
                      >
                        {savingKind === card.kind ? <Loader2 className="h-3 w-3 animate-spin" /> : <Save className="h-3 w-3" />}
                        <span>{t(lang, "common.save", "Save")}</span>
                      </button>
                      <button
                        type="button"
                        data-testid={`remark-open-${card.kind}`}
                        onClick={() => setOpenReport(card.kind)}
                        className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2 text-[13px] font-bold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                      >
                        <Eye className="h-3 w-3" />
                        <span>{t(lang, "pbrep.open_report", "Open")}</span>
                      </button>
                      <button
                        type="button"
                        disabled={isReadOnly}
                        onClick={() => handleClear(card.kind)}
                        className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2 text-[13px] font-bold text-slate-700 transition hover:bg-rose-50 hover:text-rose-700 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-rose-950/30"
                      >
                        <Trash2 className="h-3 w-3" />
                        <span>{t(lang, "pbrep.clear", "Clear")}</span>
                      </button>
                    </div>
                  </div>
                </section>
              );
            })}
          </div>

          {/* Full Width Final Contract & Purchase Report */}
          <section className={cn(
            "overflow-hidden rounded-xl border border-amber-200/90 bg-white shadow-xs dark:border-amber-900/60 dark:bg-slate-900",
            contractExpanded && "fixed inset-4 z-50 flex flex-col shadow-2xl"
          )}>
            <header className="flex items-center justify-between gap-2 bg-gradient-to-r from-orange-500 to-amber-500 px-3 py-2 text-white">
              <div className="flex items-center gap-2">
                <FileText className="h-4 w-4" />
                <h3 className="text-xs font-black tracking-wide">
                  {t(lang, "pbrep.final_contract_full_report", "Final Contract & Purchase Report (Full Report)")}
                </h3>
              </div>
              <div className="flex items-center gap-1.5">
                <BillReportLibraryPicker kind="final" lang={lang} disabled={locked} onPick={(text) => updateField("journal", text)} />
                <span className="inline-flex items-center gap-1 rounded bg-white/20 px-2 py-0.5 text-xs font-bold">
                  <Clock className="h-3 w-3" />
                  {isSaved("journal") ? t(lang, "pbrep.badge_saved", "Saved") : t(lang, "pbrep.badge_not_saved", "Not Saved")}
                </span>
              </div>
            </header>

            <div className={cn("flex flex-col gap-3 p-3 lg:flex-row", contractExpanded && "flex-1")}>
              <div className="min-w-0 flex-1 overflow-hidden rounded-lg border border-slate-200 dark:border-slate-700">
                {/* Rich Formatting Toolbar */}
                <div className="flex flex-wrap items-center gap-1 border-b border-slate-200 bg-slate-50 px-2.5 py-1.5 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                  <button type="button" onClick={() => insertFormat("**", "**", t(lang, "pbrep.text_placeholder", "Text"))} title={t(lang, "pbrep.fmt_bold", "Bold")} className="rounded p-1 hover:bg-slate-200 dark:hover:bg-slate-700">
                    <Bold className="h-3.5 w-3.5" />
                  </button>
                  <button type="button" onClick={() => insertFormat("*", "*", t(lang, "pbrep.text_placeholder", "Text"))} title={t(lang, "pbrep.fmt_italic", "Italic")} className="rounded p-1 hover:bg-slate-200 dark:hover:bg-slate-700">
                    <Italic className="h-3.5 w-3.5" />
                  </button>
                  <button type="button" onClick={() => insertFormat("_", "_", t(lang, "pbrep.text_placeholder", "Text"))} title={t(lang, "pbrep.fmt_underline", "Underline")} className="rounded p-1 hover:bg-slate-200 dark:hover:bg-slate-700">
                    <Underline className="h-3.5 w-3.5" />
                  </button>
                  <span className="mx-1 h-4 w-px bg-slate-300 dark:bg-slate-600" />
                  <button type="button" onClick={() => insertFormat("\n• ", "", t(lang, "pbrep.item_placeholder", "Item"))} title={t(lang, "pbrep.fmt_bullet_list", "Bullet List")} className="rounded p-1 hover:bg-slate-200 dark:hover:bg-slate-700">
                    <List className="h-3.5 w-3.5" />
                  </button>
                  <button type="button" onClick={() => insertFormat("\n1. ", "", t(lang, "pbrep.item_placeholder", "Item"))} title={t(lang, "pbrep.fmt_numbered_list", "Numbered List")} className="rounded p-1 hover:bg-slate-200 dark:hover:bg-slate-700">
                    <ListOrdered className="h-3.5 w-3.5" />
                  </button>
                  <span className="mx-1 h-4 w-px bg-slate-300 dark:bg-slate-600" />
                  <button type="button" onClick={() => insertFormat("https://", "", "dgt.llc")} title={t(lang, "pbrep.fmt_link", "Insert Link")} className="rounded p-1 hover:bg-slate-200 dark:hover:bg-slate-700">
                    <Link2 className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => insertFormat(`\n${t(lang, "pbrep.contract_no", "Contract No.")}: `, ` | ${t(lang, "purchase.buyer", "Buyer")}: `, `${data.contractNo || data.bookingNo || ""}`)}
                    title={t(lang, "pbrep.fmt_summary_row", "Insert Summary Row")}
                    className="rounded p-1 hover:bg-slate-200 dark:hover:bg-slate-700"
                  >
                    <Table2 className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setContractExpanded((e) => !e)}
                    title={contractExpanded ? t(lang, "pbrep.fmt_collapse", "Collapse") : t(lang, "pbrep.fmt_expand", "Expand")}
                    className="ms-auto rounded p-1 hover:bg-slate-200 dark:hover:bg-slate-700"
                  >
                    {contractExpanded ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
                  </button>
                </div>

                <div className={cn("relative", contractExpanded && "flex flex-1")}>
                <textarea
                  ref={journalRef}
                  rows={contractExpanded ? 16 : 6}
                  maxLength={FULL_REPORT_LIMIT}
                  value={drafts.journal}
                  disabled={locked}
                  data-testid="remark-journal"
                  onChange={(e) => updateField("journal", e.target.value)}
                  placeholder={autoDrafts.journal}
                  className={cn(
                    "w-full resize-y bg-white p-3 pe-11 text-[13px] font-medium leading-relaxed text-slate-900 outline-none disabled:cursor-not-allowed disabled:opacity-75 dark:bg-slate-900 dark:text-slate-100",
                    contractExpanded && "flex-1 h-full"
                  )}
                />
                  {!locked && <BillReportLibraryPicker className="absolute end-2 top-2" variant="icon" kind="final" lang={lang} suggestion={autoDrafts.journal} onPick={(text) => { updateField("journal", text); journalRef.current?.focus(); }} />}
                </div>
              </div>

              <div className="flex shrink-0 flex-col justify-between gap-2 lg:w-[145px]">
                <div className="text-end text-[13px] font-semibold text-slate-500 dark:text-slate-400">
                  {t(lang, "pbrep.characters_count", "Characters")}: {drafts.journal.length.toLocaleString("en-US")} / 5,000
                </div>
                <div className="flex flex-row gap-2 lg:flex-col">
                  <button
                    type="button"
                    data-testid="remark-save-journal"
                    disabled={locked || savingKind !== null}
                    onClick={() => handleSaveOne("journal")}
                    className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg bg-gradient-to-r from-blue-600 to-sky-600 px-3 text-xs font-bold text-white shadow-2xs transition hover:from-blue-700 hover:to-sky-700 disabled:opacity-50 lg:flex-none"
                  >
                    {savingKind === "journal" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                    <span>{t(lang, "common.save", "Save")}</span>
                  </button>
                  <button
                    type="button"
                    data-testid="remark-open-journal"
                    onClick={() => setOpenReport("journal")}
                    className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 lg:flex-none"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    <span>{t(lang, "pbrep.open_report", "Open")}</span>
                  </button>
                  <button
                    type="button"
                    disabled={locked}
                    onClick={() => handleClear("journal")}
                    className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 transition hover:bg-rose-50 hover:text-rose-700 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-rose-950/30 lg:flex-none"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>{t(lang, "pbrep.clear", "Clear")}</span>
                  </button>
                </div>
              </div>
            </div>
          </section>
        </div>
      </div>

      {openReport && (
        <ReportTextWindow
          lang={lang}
          title={statusItems.find((x) => x.kind === openReport)?.label ?? ""}
          kind={libraryKindForRemark(openReport)}
          value={drafts[openReport]}
          suggestion={autoDrafts[openReport]}
          limit={openReport === "journal" ? FULL_REPORT_LIMIT : SMALL_CARD_LIMIT}
          readOnly={locked}
          saving={savingKind !== null}
          notice={statusNotice && { ok: statusNotice.type === "ok", text: statusNotice.text }}
          facts={facts[openReport].length ? facts[openReport].map(([label, value]) => <KeyValRow key={label} label={label} value={safeVal(value)} />) : undefined}
          onChange={(value) => { setStatusNotice(null); updateField(openReport, value); }}
          onSave={() => void handleSaveOne(openReport)}
          onClose={() => setOpenReport(null)}
        />
      )}

      <PurchaseBookingReportViewer
        isOpen={viewOpen}
        onClose={() => setViewOpen(false)}
        data={previewData}
        lang={lang}
        scope={brandingScope}
      />
    </div>
  );
}
