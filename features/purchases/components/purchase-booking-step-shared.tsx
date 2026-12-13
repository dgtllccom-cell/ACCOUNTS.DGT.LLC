"use client";

import React, { useState, useRef, useEffect } from "react";
import { createPortal } from "react-dom";
import {
  ArrowLeft,
  Building2,
  Calendar,
  Coins,
  Download,
  Eye,
  FileText,
  MoreVertical,
  Package,
  Pencil,
  Printer,
  Ship,
  Wallet,
} from "lucide-react";
import { t } from "@/lib/i18n/ui";
import { cn } from "@/lib/utils";
import { translateOptionLabel } from "@/lib/i18n/option-labels";
import type { BookingReportData } from "@/lib/purchases/booking-report";

export const STEP_DASH = "—";

export function safeVal(v: unknown, fallback = STEP_DASH): string {
  if (v === null || v === undefined) return fallback;
  const s = String(v).trim();
  return s ? s : fallback;
}

export function fmtStepMoney(n: number | null | undefined, digits = 2): string {
  if (n === null || n === undefined || !Number.isFinite(Number(n))) return STEP_DASH;
  return Number(n).toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

export function fmtStepQty(n: number | null | undefined, digits = 0): string {
  if (n === null || n === undefined || !Number.isFinite(Number(n))) return STEP_DASH;
  return Number(n).toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits > 0 ? digits : 3,
  });
}

export function iso2Flag(iso2?: string | null): string {
  const code = String(iso2 || "").trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(code)) return "";
  return String.fromCodePoint(...code.split("").map((c) => 127397 + c.charCodeAt(0)));
}

export interface StepExtendedMeta {
  countryName?: string;
  countryIso2?: string;
  mainBranchName?: string;
  cityBranchName?: string;
  branchCode?: string;
  userName?: string;
  userRole?: string;
  department?: string;
  billDate?: string;
  purchaseCurrency?: string;
  purchaseAccountType?: string;
  salesCurrency?: string;
  salesAccountType?: string;
  companyFooterName?: string;
  companyFooterUrl?: string;
}

/** The Purchase Booking page's unified top bar slot (right end of the steps row). null when the page has none. */
export const STEP_TOP_BAR_SLOT_ID = "pbk-top-stepactions-slot";
export function useStepTopBarSlot(): HTMLElement | null {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  useEffect(() => { setSlot(document.getElementById(STEP_TOP_BAR_SLOT_ID)); }, []);
  return slot;
}

export function StepTopStrip({
  lang,
  isRtl,
  orderNo,
  showView = false,
  onBackToRegister,
  onView,
  onPrint,
  onPdf,
  onSwitchStep,
  actions,
}: {
  lang: string;
  isRtl: boolean;
  orderNo: string;
  showView?: boolean;
  onBackToRegister?: () => void;
  onView: () => void;
  onPrint: () => void;
  onPdf: () => void;
  onSwitchStep?: (step: "booking" | "goods" | "shipping" | "reports_tab" | "report") => void;
  /** Step buttons shown at the right end of the page's unified top bar (when the page has one). */
  actions?: React.ReactNode;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const topBarSlot = useStepTopBarSlot();

  useEffect(() => {
    if (!menuOpen) return;
    const handler = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [menuOpen]);

  // Inside the Purchase Booking page: no second strip — the step buttons sit at the right end of the unified top bar
  // (title, Register/back and the 1–5 steps are already there) and Print / PDF / View move into the ⋮ menu.
  if (topBarSlot) {
    const item = "flex w-full items-center gap-2 rounded-lg px-3 py-1.5 text-start text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800";
    return createPortal(
      <div className="flex flex-wrap items-center gap-1.5 print:hidden" ref={menuRef}>
        {actions}
        <div className="relative">
          <button
            type="button"
            data-testid="step-top-more"
            aria-label={t(lang, "purchase.actions_short", "Actions")}
            title={t(lang, "purchase.actions_short", "Actions")}
            onClick={() => setMenuOpen((o) => !o)}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 shadow-2xs transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
          >
            <MoreVertical className="h-4 w-4" />
          </button>
          {menuOpen && (
            <div className="absolute end-0 top-full z-50 mt-1 w-52 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-slate-700 dark:bg-slate-900">
              <button type="button" onClick={() => { setMenuOpen(false); onView(); }} className={item}>
                <Eye className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" /> {t(lang, "pbrep.view", "View")}
              </button>
              <button type="button" onClick={() => { setMenuOpen(false); onPrint(); }} className={item}>
                <Printer className="h-3.5 w-3.5 text-slate-600 dark:text-slate-300" /> {t(lang, "common.print", "Print")}
              </button>
              <button type="button" onClick={() => { setMenuOpen(false); onPdf(); }} className={item}>
                <Download className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" /> {t(lang, "pbrep.pdf", "PDF")}
              </button>
            </div>
          )}
        </div>
      </div>,
      topBarSlot
    );
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/90 bg-white px-3 py-2 shadow-xs dark:border-slate-800 dark:bg-slate-900 print:hidden">
      <div className="flex flex-wrap items-center gap-2.5">
        {onBackToRegister && (
          <button
            type="button"
            onClick={onBackToRegister}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-bold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <ArrowLeft className={cn("h-3.5 w-3.5", isRtl && "rotate-180")} />
            <span>{t(lang, "pbrep.back_to_register", "Back to Register")}</span>
          </button>
        )}
        <div className="inline-flex items-center gap-1.5 rounded-lg border border-blue-100 bg-blue-50/60 px-2.5 py-1 text-xs font-bold text-slate-800 dark:border-blue-900/60 dark:bg-blue-950/30 dark:text-slate-100">
          <Pencil className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
          <span>
            {t(lang, "pbrep.editing_booking_order", "Editing Booking Order")}
            {orderNo ? ` (${orderNo})` : ""}
          </span>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5" ref={menuRef}>
        <span className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 text-[11px] font-black uppercase tracking-wider text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300">
          <span className="relative flex h-2 w-2">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
          </span>
          {t(lang, "purchase.live_badge", "Live")}
        </span>

        {showView && (
          <button
            type="button"
            onClick={onView}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 shadow-2xs transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <Eye className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
            <span>{t(lang, "pbrep.view", "View")}</span>
          </button>
        )}

        <button
          type="button"
          onClick={onPrint}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 shadow-2xs transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
        >
          <Printer className="h-3.5 w-3.5 text-slate-600 dark:text-slate-300" />
          <span>{t(lang, "common.print", "Print")}</span>
        </button>

        <button
          type="button"
          onClick={onPdf}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 shadow-2xs transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
        >
          <Download className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
          <span>{t(lang, "pbrep.pdf", "PDF")}</span>
        </button>

        {onSwitchStep && (
          <div className="relative">
            <button
              type="button"
              aria-label={t(lang, "purchase.actions_short", "Actions")}
              onClick={() => setMenuOpen((o) => !o)}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 shadow-2xs transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
            >
              <MoreVertical className="h-4 w-4" />
            </button>
            {menuOpen && (
              <div className="absolute end-0 top-full z-50 mt-1 w-52 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-slate-700 dark:bg-slate-900">
                <button
                  type="button"
                  onClick={() => { setMenuOpen(false); onSwitchStep("booking"); }}
                  className="flex w-full items-center gap-2 rounded-lg px-3 py-1.5 text-start text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  {t(lang, "purchase.tab1_booking", "1 Booking")}
                </button>
                <button
                  type="button"
                  onClick={() => { setMenuOpen(false); onSwitchStep("goods"); }}
                  className="flex w-full items-center gap-2 rounded-lg px-3 py-1.5 text-start text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  {t(lang, "purchase.tab2_goods", "2 Goods")}
                </button>
                <button
                  type="button"
                  onClick={() => { setMenuOpen(false); onSwitchStep("shipping"); }}
                  className="flex w-full items-center gap-2 rounded-lg px-3 py-1.5 text-start text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  {t(lang, "purchase.tab3_shipping_payment", "3 Shipping & Payment")}
                </button>
                <button
                  type="button"
                  onClick={() => { setMenuOpen(false); onView(); }}
                  className="mt-1 flex w-full items-center gap-2 border-t border-slate-100 px-3 py-1.5 pt-2 text-start text-xs font-semibold text-blue-700 hover:bg-blue-50 dark:border-slate-800 dark:text-blue-300 dark:hover:bg-blue-950/40"
                >
                  <Eye className="h-3.5 w-3.5" />
                  {t(lang, "purchase.dd_open_a4_template", "Open A4 / PDF Template")}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export function StepBanner({
  icon,
  title,
  subtitle,
}: {
  icon: React.ReactNode;
  title: string;
  subtitle: string;
}) {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-slate-200/90 bg-white px-4 py-3 shadow-xs dark:border-slate-800 dark:bg-slate-900">
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 to-blue-700 text-white shadow-sm">
        {icon}
      </div>
      <div className="min-w-0">
        <h2 className="text-base font-black tracking-tight text-slate-900 dark:text-white sm:text-lg">
          {title}
        </h2>
        <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
          {subtitle}
        </p>
      </div>
    </div>
  );
}

export function KeyValRow({
  label,
  value,
  mono = false,
  badge,
  iconAfter,
}: {
  label: string;
  value?: React.ReactNode;
  mono?: boolean;
  badge?: React.ReactNode;
  iconAfter?: React.ReactNode;
}) {
  return (
    <div className="grid grid-cols-[minmax(0,42%)_auto_minmax(0,1fr)] items-baseline gap-x-1.5 text-[11px] leading-5">
      <span className="min-w-0 break-words font-semibold text-slate-600 dark:text-slate-400">{label}</span>
      <span className="font-bold text-slate-400">:</span>
      <span
        dir={mono ? "ltr" : undefined}
        className={cn(
          "flex min-w-0 items-center gap-1.5 break-words font-bold text-slate-900 dark:text-slate-100",
          mono && "font-mono"
        )}
      >
        {badge ? badge : <span className="min-w-0 break-words">{value ?? STEP_DASH}</span>}
        {iconAfter}
      </span>
    </div>
  );
}

export function StatusPillBadge({ status, lang }: { status: string; lang: string }) {
  const s = String(status || "pending").toLowerCase();
  const isPosted = s === "posted" || s === "transferred" || s === "completed";
  const isCancelled = s === "cancelled" || s === "canceled";
  const label = isPosted
    ? t(lang, `pbrep.status_${s === "transferred" ? "transferred" : "posted"}`, s === "transferred" ? "Transferred" : "Posted")
    : isCancelled
      ? t(lang, "pbrep.status_cancelled", "Cancelled")
      : s === "draft"
        ? t(lang, "pbrep.status_draft", "Draft")
        : t(lang, "pbrep.status_pending", "Pending");

  return (
    <span
      className={cn(
        "inline-flex items-center rounded-md border px-2 py-0.5 text-[10px] font-black uppercase tracking-wide",
        isPosted
          ? "border-emerald-300 bg-emerald-100 text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
          : isCancelled
            ? "border-rose-300 bg-rose-100 text-rose-800 dark:border-rose-700 dark:bg-rose-950/60 dark:text-rose-300"
            : "border-amber-300 bg-amber-100 text-amber-900 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-300"
      )}
    >
      {label}
    </span>
  );
}

export function StepSummaryCardsGrid({
  data,
  meta,
  lang,
  variant = "step4",
}: {
  data: BookingReportData;
  meta: StepExtendedMeta;
  lang: string;
  variant?: "step4" | "step5";
}) {
  const countryLabel = meta.countryName
    ? `${iso2Flag(meta.countryIso2) ? `${iso2Flag(meta.countryIso2)} ` : ""}${meta.countryName}`
    : STEP_DASH;

  const bookingCard = (
    <section
      key="booking"
      className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-blue-200/90 bg-white shadow-xs dark:border-blue-900/60 dark:bg-slate-900"
    >
      <header className="flex items-center gap-2 bg-gradient-to-r from-blue-600 to-indigo-600 px-3 py-2 text-white">
        <FileText className="h-4 w-4 shrink-0" />
        <h3 className="truncate text-xs font-black tracking-wide">
          {t(lang, "pbrep.booking_bill_details", "Booking & Bill Details")}
        </h3>
      </header>
      <div className="flex flex-1 flex-col gap-1 p-3">
        <KeyValRow label={t(lang, "pbrep.booking_no", "Booking No.")} value={safeVal(data.bookingNo)} mono />
        <KeyValRow label={t(lang, "pbrep.bill_no", "Bill No.")} value={safeVal(data.billNo)} mono />
        <KeyValRow
          label={t(lang, "pbrep.booking_date", "Booking Date")}
          value={safeVal(data.bookingDate)}
          mono
          iconAfter={variant === "step5" ? <Calendar className="h-3.5 w-3.5 text-blue-500" /> : undefined}
        />
        {variant === "step4" && (
          <KeyValRow label={t(lang, "pbrep.bill_date", "Bill Date")} value={safeVal(meta.billDate || data.invoiceDate || data.bookingDate)} mono />
        )}
        <KeyValRow
          label={t(lang, "pbrep.ship_type", "Ship Type")}
          value={
            <span className="inline-flex items-center gap-1">
              <Ship className="h-3.5 w-3.5 text-slate-500" />
              <span>{safeVal(data.shipType ? translateOptionLabel(lang, data.shipType) : "")}</span>
            </span>
          }
        />
        <KeyValRow
          label={t(lang, "pbrep.payment_type", "Payment Type")}
          value={
            <span className="inline-flex items-center gap-1">
              <Wallet className="h-3.5 w-3.5 text-indigo-500" />
              <span>{safeVal(data.paymentType ? translateOptionLabel(lang, data.paymentType) : "")}</span>
            </span>
          }
        />
        {variant === "step4" && (
          <KeyValRow label={t(lang, "pbrep.pc_number", "PC Number")} value={safeVal(data.contractNo || data.pcNumber)} mono />
        )}
        <KeyValRow
          label={t(lang, "pbrep.bill_status", "Status")}
          badge={<StatusPillBadge status={data.status} lang={lang} />}
        />
      </div>
    </section>
  );

  const branchCard = (
    <section
      key="branch"
      className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-sky-200/90 bg-white shadow-xs dark:border-sky-900/60 dark:bg-slate-900"
    >
      <header className="flex items-center gap-2 bg-gradient-to-r from-sky-600 to-blue-600 px-3 py-2 text-white">
        <Building2 className="h-4 w-4 shrink-0" />
        <h3 className="truncate text-xs font-black tracking-wide">
          {t(lang, "pbrep.branch_details", "Branch Details")}
        </h3>
      </header>
      <div className="flex flex-1 flex-col gap-1 p-3">
        <KeyValRow label={t(lang, "purchase.country", "Country")} value={countryLabel} />
        <KeyValRow label={t(lang, "pbrep.main_branch", "Main Branch")} value={safeVal(meta.mainBranchName || data.branch.parent)} />
        <KeyValRow label={t(lang, "pbrep.city_branch", "City Branch")} value={safeVal(meta.cityBranchName || data.branch.name)} />
        <KeyValRow label={t(lang, "pbrep.branch_code", "Branch Code")} value={safeVal(meta.branchCode || data.branch.code)} mono />
        <KeyValRow label={t(lang, "pbrep.user_name", "User Name")} value={safeVal(meta.userName || data.branch.userName)} />
        <KeyValRow label={t(lang, "pbrep.user_role", "User Role")} value={safeVal(meta.userRole || data.branch.userRole)} mono />
        {variant === "step4" && (
          <KeyValRow
            label={t(lang, "pbrep.department", "Department")}
            value={safeVal(meta.department || t(lang, "pbrep.dept_purchase_sales", "Purchase & Sales"))}
          />
        )}
      </div>
    </section>
  );

  const purchaseCard = (
    <section
      key="dr"
      className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-orange-200/90 bg-white shadow-xs dark:border-orange-900/60 dark:bg-slate-900"
    >
      <header className="flex items-center gap-2 bg-gradient-to-r from-orange-500 to-amber-500 px-3 py-2 text-white">
        <Coins className="h-4 w-4 shrink-0" />
        <h3 className="truncate text-xs font-black tracking-wide">
          {t(lang, "purchase.purchase_account_dr_badge", "Purchase Account (DR)")}
        </h3>
      </header>
      <div className="flex flex-1 flex-col gap-1 p-3">
        <KeyValRow label={t(lang, "pbrep.account_no", "Account No.")} value={safeVal(data.purchaseAccount.code)} mono />
        <KeyValRow label={t(lang, "pbrep.account_name", "Account Name")} value={safeVal(data.purchaseAccount.name)} />
        <div className="mt-1 flex items-center gap-1.5 border-t border-orange-100 pt-1 text-[11px] font-black text-orange-700 dark:border-orange-900/50 dark:text-orange-300">
          <Building2 className="h-3.5 w-3.5" />
          <span>{t(lang, "pbrep.company_details", "Company Details")}</span>
        </div>
        <KeyValRow label={t(lang, "pbrep.company", "Company")} value={safeVal(data.purchaseAccount.company)} />
        <KeyValRow label={t(lang, "common.address", "Address")} value={safeVal(data.purchaseAccount.address)} />
        <KeyValRow label={t(lang, "common.phone", "Phone")} value={safeVal(data.purchaseAccount.phone)} mono />
        {variant === "step4" && (
          <>
            <KeyValRow label={t(lang, "common.currency", "Currency")} value={safeVal(meta.purchaseCurrency || data.currency)} mono />
            <KeyValRow label={t(lang, "pbrep.account_type", "Account Type")} value={safeVal(meta.purchaseAccountType)} />
          </>
        )}
      </div>
    </section>
  );

  const salesCard = (
    <section
      key="cr"
      className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-emerald-200/90 bg-white shadow-xs dark:border-emerald-900/60 dark:bg-slate-900"
    >
      <header className="flex items-center gap-2 bg-gradient-to-r from-emerald-600 to-green-600 px-3 py-2 text-white">
        <Coins className="h-4 w-4 shrink-0" />
        <h3 className="truncate text-xs font-black tracking-wide">
          {t(lang, "purchase.sales_account_cr_badge", "Sales Account (CR)")}
        </h3>
      </header>
      <div className="flex flex-1 flex-col gap-1 p-3">
        <KeyValRow label={t(lang, "pbrep.account_no", "Account No.")} value={safeVal(data.salesAccount.code)} mono />
        <KeyValRow label={t(lang, "pbrep.account_name", "Account Name")} value={safeVal(data.salesAccount.name)} />
        <div className="mt-1 flex items-center gap-1.5 border-t border-emerald-100 pt-1 text-[11px] font-black text-emerald-700 dark:border-emerald-900/50 dark:text-emerald-300">
          <Building2 className="h-3.5 w-3.5" />
          <span>{t(lang, "pbrep.company_details", "Company Details")}</span>
        </div>
        <KeyValRow label={t(lang, "pbrep.company", "Company")} value={safeVal(data.salesAccount.company)} />
        <KeyValRow label={t(lang, "common.address", "Address")} value={safeVal(data.salesAccount.address)} />
        <KeyValRow label={t(lang, "common.phone", "Phone")} value={safeVal(data.salesAccount.phone)} mono />
        <KeyValRow label={t(lang, "pbrep.fax", "Fax")} value={safeVal(data.salesAccount.fax)} mono />
        {variant === "step4" && (
          <>
            <KeyValRow label={t(lang, "common.currency", "Currency")} value={safeVal(meta.salesCurrency || data.currency)} mono />
            <KeyValRow label={t(lang, "pbrep.account_type", "Account Type")} value={safeVal(meta.salesAccountType)} />
          </>
        )}
      </div>
    </section>
  );

  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
      {variant === "step4" ? (
        <>
          {bookingCard}
          {branchCard}
          {purchaseCard}
          {salesCard}
        </>
      ) : (
        <>
          {branchCard}
          {bookingCard}
          {purchaseCard}
          {salesCard}
        </>
      )}
    </div>
  );
}

export function StepGoodsDetailsTable({
  data,
  lang,
}: {
  data: BookingReportData;
  lang: string;
}) {
  const cur = data.currency || "USD";
  const base = data.baseCurrency || cur;

  return (
    <section className="overflow-hidden rounded-xl border border-slate-200/90 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
      <header className="flex items-center gap-2 border-b border-sky-100 bg-sky-50/80 px-3 py-2 text-sky-900 dark:border-sky-900/60 dark:bg-sky-950/40 dark:text-sky-100">
        <span className="flex h-6 w-6 items-center justify-center rounded-md bg-blue-600 text-white">
          <Package className="h-3.5 w-3.5" />
        </span>
        <h3 className="text-xs font-black tracking-wide">
          {t(lang, "pbrep.goods_details", "Goods Details")}
        </h3>
      </header>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] border-collapse text-[11px]">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50/90 text-slate-600 dark:border-slate-800 dark:bg-slate-800/80 dark:text-slate-300">
              <th className="px-2.5 py-2 text-start font-bold">#</th>
              <th className="px-2.5 py-2 text-start font-bold">{t(lang, "pbrep.col_goods", "Goods Name")}</th>
              <th className="px-2.5 py-2 text-start font-bold">{t(lang, "pbrep.col_size", "Size")}</th>
              <th className="px-2.5 py-2 text-start font-bold">{t(lang, "pbrep.col_brand", "Brand")}</th>
              <th className="px-2.5 py-2 text-start font-bold">{t(lang, "pbrep.col_hs", "HS Code")}</th>
              <th className="px-2.5 py-2 text-start font-bold">{t(lang, "pbrep.col_origin", "Origin Country")}</th>
              <th className="px-2.5 py-2 text-end font-bold">{t(lang, "pbrep.col_qty", "Qty")}</th>
              <th className="px-2.5 py-2 text-start font-bold">{t(lang, "pbrep.col_unit", "Unit")}</th>
              <th className="px-2.5 py-2 text-end font-bold">{t(lang, "pbrep.col_price", "Price")} ({cur})</th>
              <th className="px-2.5 py-2 text-end font-bold">{t(lang, "pbrep.col_amount", "Amount")} ({cur})</th>
              <th className="px-2.5 py-2 text-end font-bold">{t(lang, "pbrep.col_rate", "Ex. Rate")}</th>
              <th className="px-2.5 py-2 text-end font-bold">{t(lang, "pbrep.col_final", "Final Amount")} ({base})</th>
            </tr>
          </thead>
          <tbody>
            {data.lines.length === 0 ? (
              <tr>
                <td colSpan={12} className="px-4 py-6 text-center text-xs font-semibold text-slate-500">
                  {t(lang, "pbrep.no_goods", "No goods recorded on this booking.")}
                </td>
              </tr>
            ) : (
              data.lines.map((line) => (
                <tr key={line.no} className="border-b border-slate-100 hover:bg-slate-50/70 dark:border-slate-800/80 dark:hover:bg-slate-800/40">
                  <td className="px-2.5 py-2 font-mono text-slate-500">{line.no}</td>
                  <td className="px-2.5 py-2 font-bold text-slate-900 dark:text-slate-100">{safeVal(line.goodsName)}</td>
                  <td className="px-2.5 py-2 text-slate-600 dark:text-slate-300">{safeVal(line.size)}</td>
                  <td className="px-2.5 py-2 text-slate-600 dark:text-slate-300">{safeVal(line.brand)}</td>
                  <td className="px-2.5 py-2 font-mono text-slate-600 dark:text-slate-300">{safeVal(line.hsCode)}</td>
                  <td className="px-2.5 py-2 text-slate-700 dark:text-slate-300">{safeVal(line.origin)}</td>
                  <td className="px-2.5 py-2 text-end font-mono font-bold text-slate-900 dark:text-slate-100" dir="ltr">
                    {fmtStepQty(line.qty)}
                  </td>
                  <td className="px-2.5 py-2 font-semibold text-slate-700 dark:text-slate-300">
                    {line.unit ? translateOptionLabel(lang, line.unit) : STEP_DASH}
                  </td>
                  <td className="px-2.5 py-2 text-end font-mono text-slate-800 dark:text-slate-200" dir="ltr">
                    {fmtStepMoney(line.price)}
                  </td>
                  <td className="px-2.5 py-2 text-end font-mono font-bold text-slate-900 dark:text-slate-100" dir="ltr">
                    {fmtStepMoney(line.amount)}
                  </td>
                  <td className="px-2.5 py-2 text-end font-mono font-black text-blue-600 dark:text-blue-400" dir="ltr">
                    {line.rateLabel || STEP_DASH}
                  </td>
                  <td className="px-2.5 py-2 text-end font-mono font-black text-slate-900 dark:text-white" dir="ltr">
                    {fmtStepMoney(line.finalAmount)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
          {data.lines.length > 0 && (
            <tfoot>
              <tr className="bg-slate-50/95 font-black text-slate-900 dark:bg-slate-800/80 dark:text-white">
                <td colSpan={6} className="px-2.5 py-2 text-end uppercase tracking-wide text-slate-600 dark:text-slate-300">
                  {t(lang, "pbrep.total", "Total")}
                </td>
                <td className="px-2.5 py-2 text-end font-mono" dir="ltr">
                  {fmtStepQty(data.totals.qty)}
                </td>
                <td className="px-2.5 py-2 font-bold">
                  {data.totals.unit ? translateOptionLabel(lang, data.totals.unit) : STEP_DASH}
                </td>
                <td className="px-2.5 py-2" />
                <td className="px-2.5 py-2 text-end font-mono" dir="ltr">
                  {fmtStepMoney(data.totals.amount)}
                </td>
                <td className="px-2.5 py-2" />
                <td className="px-2.5 py-2 text-end font-mono text-blue-700 dark:text-blue-300" dir="ltr">
                  {fmtStepMoney(data.totals.finalAmount)}
                </td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </section>
  );
}
