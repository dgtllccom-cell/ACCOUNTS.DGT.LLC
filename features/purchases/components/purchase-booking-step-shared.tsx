"use client";

import React, { useState, useRef, useEffect } from "react";
import { createPortal } from "react-dom";
import {
  ArrowLeft,
  Coins,
  Download,
  Eye,
  FileText,
  MoreVertical,
  Package,
  Pencil,
  Printer,
} from "lucide-react";
import { t } from "@/lib/i18n/ui";
import { BkCard, BkRows, bkCardClass, bkHeaderClass } from "@/components/booking/booking-ui";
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
    <div className={cn(bkCardClass, "flex items-center gap-3 px-4 py-2.5")}>
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-700 text-white shadow-sm">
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
    <div className="grid grid-cols-[minmax(0,42%)_auto_minmax(0,1fr)] items-baseline gap-x-1.5 text-[13px] leading-6">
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
        "inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-black uppercase tracking-wide",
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
}: {
  data: BookingReportData;
  meta: StepExtendedMeta;
  lang: string;
  variant?: "step4" | "step5";
}) {
  const userName = safeVal(meta.userName || data.branch.userName, "");
  const initials = userName.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
  const v = (x: unknown) => (safeVal(x) === STEP_DASH ? null : safeVal(x));
  return (
    <div data-testid="step-summary-cards" className="grid grid-cols-1 gap-3 md:grid-cols-[1.25fr_1fr_1fr]">
      {/* one Bill card: the bill itself, and who is working from which branch */}
      <BkCard title={t(lang, "pbrep.bill_details", "Bill Details")} icon={FileText} testId="step-card-bill" actions={<StatusPillBadge status={data.status} lang={lang} />}>
        <BkRows rows={[
          [t(lang, "pbrep.booking_no", "Booking No."), <span key="v" className="font-mono text-blue-700 dark:text-blue-300">{safeVal(data.bookingNo)}</span>],
          [t(lang, "pbrep.bill_no", "Bill No."), v(data.billNo)],
          [t(lang, "pbrep.booking_date", "Booking Date"), v(data.bookingDate)],
          [t(lang, "pbrep.contract_no", "Contract No."), v(data.contractNo || data.pcNumber)],
          [t(lang, "pbrep.ship_type", "Ship Type"), v(data.shipType ? translateOptionLabel(lang, data.shipType) : "")],
          [t(lang, "pbrep.payment_type", "Payment Type"), v(data.paymentType ? translateOptionLabel(lang, data.paymentType) : "")],
        ]} />
        <div data-testid="step-bill-user" className="mt-1 flex items-center gap-2.5 rounded-xl border border-slate-100 bg-slate-50 px-3 py-2 dark:border-slate-800 dark:bg-slate-800/50">
          <span aria-hidden="true" className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[#0b1f44] text-[11px] font-bold text-white">{initials || "—"}</span>
          <span className="min-w-0 flex-1">
            <b className="block truncate text-[13px] text-slate-900 dark:text-slate-100"><bdi>{userName || STEP_DASH}</bdi></b>
            <span className="block text-[11px] text-slate-500"><bdi>{safeVal(meta.userRole || data.branch.userRole)}</bdi></span>
          </span>
          <span className="shrink-0 border-s border-slate-200 ps-3 text-end dark:border-slate-700">
            <span className="block text-[11px] text-slate-500">{t(lang, "pbrep.branch_code", "Branch Code")}</span>
            <b className="block font-mono text-[13px] text-blue-700 dark:text-blue-300">{safeVal(meta.branchCode || data.branch.code)}</b>
            <span className="block text-[11px] text-slate-500"><bdi>{safeVal(meta.cityBranchName || data.branch.name, "")}</bdi></span>
          </span>
        </div>
      </BkCard>
      <BkCard title={t(lang, "purchase.purchase_account_dr_badge", "Purchase Account (DR)")} icon={Coins} testId="step-card-dr">
        <BkRows rows={[
          [t(lang, "pbrep.account_no", "Account No."), <span key="v" className="font-mono">{safeVal(data.purchaseAccount.code)}</span>],
          [t(lang, "pbrep.account_name", "Account Name"), v(data.purchaseAccount.name)],
          [t(lang, "pbrep.company", "Company"), v(data.purchaseAccount.company)],
          [t(lang, "common.address", "Address"), v(data.purchaseAccount.address)],
          [t(lang, "common.phone", "Phone"), v(data.purchaseAccount.phone)],
          [t(lang, "common.currency", "Currency"), v(meta.purchaseCurrency || data.currency)],
          [t(lang, "pbrep.account_type", "Account Type"), v(meta.purchaseAccountType)],
        ]} />
      </BkCard>
      <BkCard title={t(lang, "purchase.sales_account_cr_badge", "Sales Account (CR)")} icon={Coins} testId="step-card-cr">
        <BkRows rows={[
          [t(lang, "pbrep.account_no", "Account No."), <span key="v" className="font-mono">{safeVal(data.salesAccount.code)}</span>],
          [t(lang, "pbrep.account_name", "Account Name"), v(data.salesAccount.name)],
          [t(lang, "pbrep.company", "Company"), v(data.salesAccount.company)],
          [t(lang, "common.address", "Address"), v(data.salesAccount.address)],
          [t(lang, "common.phone", "Phone"), v(data.salesAccount.phone)],
          [t(lang, "pbrep.fax", "Fax"), v(data.salesAccount.fax)],
          [t(lang, "common.currency", "Currency"), v(meta.salesCurrency || data.currency)],
          [t(lang, "pbrep.account_type", "Account Type"), v(meta.salesAccountType)],
        ]} />
      </BkCard>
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
    <section className={bkCardClass}>
      <header className={bkHeaderClass}>
        <Package className="h-4 w-4 shrink-0 text-blue-700 dark:text-blue-300" />
        <h3 className="text-sm font-bold">
          {t(lang, "pbk.goods_table", "Goods Table")}
        </h3>
      </header>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] border-collapse text-[13px]">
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
              <th className="px-2.5 py-2 text-end font-bold">{t(lang, "pbrep.col_gross_net", "Gross / Net Wt (KG)")}</th>
              <th className="px-2.5 py-2 text-center font-bold">{t(lang, "purchase.th_divide", "Divide")}</th>
              <th className="px-2.5 py-2 text-end font-bold">{t(lang, "pbrep.col_price", "Price")} ({cur})</th>
              <th className="px-2.5 py-2 text-end font-bold">{t(lang, "pbrep.col_amount", "Amount")} ({cur})</th>
              <th className="px-2.5 py-2 text-end font-bold">{t(lang, "pbrep.col_rate", "Ex. Rate")}</th>
              <th className="px-2.5 py-2 text-end font-bold">{t(lang, "pbrep.col_final", "Final Amount")} ({base})</th>
            </tr>
          </thead>
          <tbody>
            {data.lines.length === 0 ? (
              <tr>
                <td colSpan={14} className="px-4 py-6 text-center text-xs font-semibold text-slate-500">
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
                    <div>{line.grossKg != null ? fmtStepMoney(line.grossKg) : STEP_DASH}</div>
                    <div className="text-[11px] text-slate-500">{line.netKg != null ? fmtStepMoney(line.netKg) : STEP_DASH}</div>
                  </td>
                  <td data-testid="step-goods-divide" className="px-2.5 py-2 text-center font-mono text-slate-900 dark:text-slate-100" dir="ltr">
                    {line.divideQty != null ? <><div className="font-bold">{fmtStepQty(line.divideQty)}</div><div className="text-[11px] font-semibold text-slate-500">{line.divideUnit}</div></> : STEP_DASH}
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
                <td className="px-2.5 py-2 text-center font-mono" dir="ltr">
                  {(() => {
                    const withDiv = data.lines.filter((l) => l.divideQty != null);
                    const unit = withDiv[0]?.divideUnit ?? "";
                    const same = withDiv.filter((l) => l.divideUnit === unit);
                    return same.length ? `${fmtStepQty(same.reduce((a, l) => a + Number(l.divideQty || 0), 0))} ${unit}` : "";
                  })()}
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
