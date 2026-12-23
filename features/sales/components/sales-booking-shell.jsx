"use client";

/**
 * Sales Booking Order — shared 5-step page frame (owner's reference screenshots, Dec 2026).
 *
 * Every step shows the same right side: Sales Bill Details · Customer Account (DR) · Sales Account (CR) cards,
 * the Goods and Lotwise Report table (with a Total row) and Loading & Receiving · Payment Details · Goods Summary.
 * Each step only supplies its own left entry panel and any extra report blocks.
 *
 * Company details come ONLY from the company linked to the chosen account (/api/erp/sales/account-profile);
 * when the account has no linked company the card says so — the branch company is never shown instead.
 */
import { shipTypeLabel } from "@/features/purchases/components/purchase-booking-step-panels";
import { BillReportLibraryPicker, keepBillReportText } from "@/components/reports/bill-report-library-picker";
import { ReportTextWindow } from "@/components/reports/report-text-window";
import { routeOf, routePatch } from "@/lib/purchases/booking-steps";
import { ShipTypeField } from "@/components/forms/ship-type-field";
import { BkCard, BkLeg, BkRowMenu, CompanyPickButton, bkCardClass, bkPrimaryBtn, bkSecondaryBtn, useAccountCompanies } from "@/components/booking/booking-ui";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Boxes, Building2, Check, ChevronDown, CreditCard, Edit3, Eye, FileText, Package, Printer, Download, Save,
  Search, Trash2, Truck, UserRound, X, ClipboardList, FilePlus2, Send, Menu, ChevronLeft, ChevronRight,
} from "lucide-react";
import { t } from "@/lib/i18n/ui";
import { useOptionMasters } from "@/lib/master-data/option-masters-client";
import { accountInBookingScope } from "@/lib/sales/ledger-scope";
import { getBookingCurrencies } from "@/lib/sales/booking-currencies";
import { cn } from "@/lib/utils";

/** setForm of the open booking, for the pencil next to Company on the account cards ({ setForm, readOnly }). */
export const SbkFormContext = React.createContext(null);

export const SBK_STEPS = [
  { tab: "booking", n: 1, key: "sbk.step_booking", titleKey: "sbk.title_step1" },
  { tab: "goods", n: 2, key: "sbk.step_goods", titleKey: "sbk.title_step2" },
  { tab: "shipping", n: 3, key: "sbk.step_shipping", titleKey: "sbk.title_step3" },
  { tab: "reports_tab", n: 4, key: "sbk.step_reports", titleKey: "sbk.title_step4" },
  { tab: "report", n: 5, key: "sbk.step_verify", titleKey: "sbk.title_step5" },
];

const TAB_STEP = { booking: 1, goods: 2, shipping: 3, others: 3, review: 4, reports_tab: 4, finalize: 5, report: 5 };
export const stepOfTab = (tab) => TAB_STEP[tab] ?? 1;

/** sbk.* dictionary lookup (every key exists in all five ui.ts blocks). */
export function useSbk(lang) {
  return React.useCallback((key) => t(lang, key), [lang]);
}

export const sbkInput = "h-9 w-full min-w-0 rounded-lg border border-slate-200 bg-white px-2.5 text-base text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 disabled:bg-slate-50 read-only:bg-slate-50 sm:text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:read-only:bg-slate-900";
export const sbkLabel = "mb-1 block text-[11px] font-semibold text-slate-700 dark:text-slate-300";

const num = (value, digits = 2) => {
  const n = Number(value);
  if (value == null || value === "" || !Number.isFinite(n)) return null;
  return n.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
};
const qtyNum = (value) => {
  const n = Number(value);
  if (value == null || value === "" || !Number.isFinite(n)) return null;
  return n.toLocaleString("en-US", { maximumFractionDigits: 3 });
};
export const sbkMoney = (value, currency) => {
  const text = num(value);
  return text == null ? null : [currency, text].filter(Boolean).join(" ");
};
export const sbkRateText = (rate) => (rate?.ok ? `${rate.operator === "/" ? "÷" : "×"} ${rate.rate}` : null);

export function itemCbm(item) {
  const value = item.cbm ?? item.volumeCbm ?? String(item.stackWeight ?? "").match(/(\d+(?:\.\d+)?)\s*(?:cbm\b|m³)/i)?.[1];
  return value == null || value === "" ? null : Number(value);
}

/** Totals of the goods table — computed from the saved lines only. */
export function sbkTotals(form, goodsEntries = []) {
  const { sales, final, rate } = getBookingCurrencies(form);
  const units = new Set();
  const salesBy = new Map();
  const finalBy = new Map();
  let qty = 0, net = 0, gross = 0, cbm = 0, hasCbm = false;
  for (const item of goodsEntries) {
    qty += Number(item.qtyNo ?? item.quantity ?? 0) || 0;
    net += Number(item.netWeight ?? 0) || 0;
    gross += Number(item.grossWeight ?? 0) || 0;
    const v = itemCbm(item);
    if (v != null && Number.isFinite(v)) { cbm += v; hasCbm = true; }
    const unit = item.qtyName || item.unit;
    if (unit) units.add(unit);
    const sc = item.salesCurrency || item.currencyType || sales;
    const fc = item.secondaryCurrency || final;
    if (item.totalAmount != null && item.totalAmount !== "") salesBy.set(sc, (salesBy.get(sc) || 0) + Number(item.totalAmount));
    if (item.finalAmount != null && item.finalAmount !== "") finalBy.set(fc, (finalBy.get(fc) || 0) + Number(item.finalAmount));
  }
  const join = (map) => Array.from(map, ([code, value]) => sbkMoney(value, code)).join(" · ") || null;
  const salesSingle = salesBy.size === 1 ? Array.from(salesBy)[0] : null;
  const unitPrices = [...new Set(goodsEntries.map((i) => Number(i.coursePrice ?? i.unitPrice)).filter((v) => Number.isFinite(v)))];
  const unitPrice = goodsEntries.length === 0 ? null
    : unitPrices.length === 1 && salesSingle ? sbkMoney(unitPrices[0], salesSingle[0])
      : salesSingle && qty > 0 ? `≈ ${sbkMoney(salesSingle[1] / qty, salesSingle[0])}` : null;
  return {
    count: goodsEntries.length, qty, net, gross, cbm: hasCbm ? cbm : null,
    unitText: units.size === 1 ? Array.from(units)[0] : "",
    salesText: join(salesBy), finalText: join(finalBy), unitPrice,
    salesSingle, finalSingle: finalBy.size === 1 ? Array.from(finalBy)[0] : null,
    sales, final, rate,
  };
}

/* ───────────────────────────── account profile (company linked to the account only) ───────────────────────────── */
const profileCache = new Map();
function loadProfile(code, lang) {
  const key = `${code}|${lang}`;
  if (!profileCache.has(key)) {
    profileCache.set(key, fetch(`/api/erp/sales/account-profile?code=${encodeURIComponent(code)}&lang=${encodeURIComponent(lang)}`, { credentials: "same-origin" })
      .then((r) => r.json().then((j) => { if (!r.ok || !j?.ok) throw new Error("profile"); return { status: "ok", ...j.data }; }))
      // a failed read is not remembered: the next view of the card tries again
      .catch(() => { profileCache.delete(key); return { status: "error" }; }));
  }
  return profileCache.get(key);
}
export function useAccountProfile(code, lang) {
  const [state, setState] = useState({ status: code ? "loading" : "idle" });
  useEffect(() => {
    if (!code) { setState({ status: "idle" }); return; }
    let cancelled = false;
    setState((prev) => (prev.code === code ? prev : { status: "loading" }));
    loadProfile(code, lang).then((res) => { if (!cancelled) setState({ ...res, code }); });
    return () => { cancelled = true; };
  }, [code, lang]);
  return state;
}

/** Booking accounts that belong to another branch/country than the booking: the transfer would be refused. */
export function useAccountScopeIssues(form, lang) {
  const customer = useAccountProfile(form.customerAccountNo || "", lang);
  const salesAcc = useAccountProfile(form.salesAccountNo || "", lang);
  const out = (p) => p.status === "ok" && Boolean(p.account) && !accountInBookingScope(p.account, form);
  return { customer: out(customer), sales: out(salesAcc) };
}

/* ───────────────────────────── small building blocks ───────────────────────────── */
function Value({ children, strong = false, className = "" }) {
  const empty = children == null || children === "" || children === false;
  return <bdi className={cn("min-w-0 break-words", strong && "font-semibold", empty && "text-slate-400", className)}>{empty ? "—" : children}</bdi>;
}

export function SbkRows({ rows, className = "", narrow = false }) {
  return (
    <dl className={cn("space-y-1.5 text-[13px]", className)}>
      {rows.map(([label, value, opts = {}]) => (
        <div key={label} className={cn("grid items-start gap-2", narrow ? "grid-cols-[4.25rem_minmax(0,1fr)]" : "grid-cols-[minmax(0,44%)_minmax(0,1fr)]")}>
          <dt className="min-w-0 text-slate-500 dark:text-slate-400">{label}</dt>
          <dd className="min-w-0 font-semibold text-slate-900 dark:text-slate-100"><Value strong={opts.strong}>{value}</Value></dd>
        </div>
      ))}
    </dl>
  );
}

// one colour (owner design, 18 Dec): every tone looks the same — white, a thin blue line, dark blue words
const ONE_TONE = "bg-white text-[#0b1f44] border-slate-100 dark:bg-slate-900 dark:text-slate-100 dark:border-slate-800";
const TONES = { blue: ONE_TONE, green: ONE_TONE, purple: ONE_TONE, amber: ONE_TONE, indigo: ONE_TONE };

export function SbkCard({ title, icon, children, className = "", testId, actions }) {
  return <BkCard title={title} icon={icon} testId={testId} className={className} actions={actions}>{children}</BkCard>;
}

/* ───────────────────────────── top bar + step pills ───────────────────────────── */
export function SbkTopBar({ lang, step, orderNo, isLocal = false, posted = false, busy = false, onLoadBooking, onRegister, onNew, onReport, onHandover, actions = [], onClose, stepNav = null }) {
  const s = useSbk(lang);
  const [searchOpen, setSearchOpen] = useState(false);
  const [actionsOpen, setActionsOpen] = useState(false);
  const [needle, setNeedle] = useState("");
  const menuRef = useRef(null);
  useEffect(() => {
    if (!actionsOpen && !searchOpen) return;
    const close = (event) => { if (menuRef.current && !menuRef.current.contains(event.target)) { setActionsOpen(false); setSearchOpen(false); } };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [actionsOpen, searchOpen]);
  // one size for every button of the bar (owner design, 18 Dec)
  const btn = "inline-flex h-9 min-w-[96px] shrink-0 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-[#0b1f44] shadow-xs hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100";
  return (
    <div ref={menuRef} data-testid="sbk-topbar" className="relative rounded-2xl border border-blue-100 bg-gradient-to-b from-white to-blue-50/70 px-3 py-2 text-[#0b1f44] shadow-[0_1px_2px_rgba(16,24,40,0.05),0_6px_16px_-10px_rgba(16,24,40,0.18)] print:hidden dark:border-slate-800 dark:from-slate-900 dark:to-slate-900 dark:text-slate-100">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1 text-sm font-bold">
          <span aria-hidden="true" className="grid h-[30px] w-[30px] shrink-0 place-items-center rounded-lg bg-blue-50 text-blue-600 dark:bg-blue-950/40 dark:text-blue-400"><FileText className="h-4 w-4" /></span>
          <h1 data-testid="sbk-title" className="truncate text-base font-bold tracking-tight text-slate-900 dark:text-slate-100 sm:text-[17px]">
            {orderNo ? `${isLocal ? s("sbk.local_title") : s("sbk.module_title")} ${orderNo}` : `${s("sbk.new")} ${isLocal ? s("sbk.local_title") : s("sbk.module_title")}`}
          </h1>
          <span data-testid="sbk-status-badge"
            className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider ${posted ? "border-emerald-300 bg-emerald-50 text-emerald-700" : "border-amber-300 bg-amber-50 text-amber-700"}`}>
            {posted ? t(lang, "pbk.status_posted", "Posted") : t(lang, "pbk.status_draft", "Draft")}
          </span>
        </div>
        <div className="-mx-1 flex max-w-full items-center gap-1.5 overflow-x-auto px-1 pb-0.5 sm:pb-0">
          <button type="button" onClick={() => { setSearchOpen((v) => !v); setActionsOpen(false); }} className={btn}>
            <Search className="h-3.5 w-3.5" aria-hidden="true" />{s("sbk.search_load")}
          </button>
          <button type="button" onClick={onRegister} className={btn}>{s("sbk.register")}</button>
          <button type="button" onClick={onNew} disabled={busy} className={btn}>+ {s("sbk.new")}</button>
          <button type="button" onClick={onReport} className={btn}>{s("sbk.report")}</button>
          <button type="button" onClick={onHandover} className={btn}>{s("sbk.handover")}</button>
          <button type="button" aria-expanded={actionsOpen} onClick={() => { setActionsOpen((v) => !v); setSearchOpen(false); }} className={btn}>
            {s("sbk.actions")}<ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button type="button" onClick={onClose} aria-label={s("sbk.close")} title={s("sbk.close")} className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>
      {stepNav && (
        <div data-testid="sbk-topbar-steps" className="mt-2 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-2 dark:border-slate-800">
          <div className="min-w-0 flex-1">{stepNav}</div>
          <div id={SBK_TOP_ACTIONS_SLOT_ID} data-testid="sbk-top-actions-slot" className="flex shrink-0 items-center gap-1.5" />
        </div>
      )}
      {searchOpen && (
        <form data-testid="sbk-load-form" className="absolute end-2 top-full z-50 mt-1 flex w-[min(22rem,calc(100vw-2rem))] gap-2 rounded-lg border border-slate-200 bg-white p-2 text-slate-900 shadow-xl dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          onSubmit={(event) => { event.preventDefault(); const v = needle.trim(); if (v) { onLoadBooking?.(v); setSearchOpen(false); } }}>
          <input autoFocus value={needle} onChange={(e) => setNeedle(e.target.value)} placeholder={s("sbk.load_ph")} aria-label={s("sbk.search_load")} className={sbkInput} dir="ltr" />
          <button type="submit" className="h-9 shrink-0 rounded-lg bg-blue-700 px-3 text-xs font-semibold text-white hover:bg-blue-800">{s("sbk.load")}</button>
        </form>
      )}
      {actionsOpen && (
        <div role="menu" className="absolute end-2 top-full z-50 mt-1 w-56 rounded-lg border border-slate-200 bg-white p-1 text-slate-800 shadow-xl dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
          {actions.map(({ key, label, icon: Icon, onClick, disabled }) => (
            <button key={key} type="button" role="menuitem" disabled={disabled} onClick={() => { setActionsOpen(false); onClick?.(); }}
              className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-start text-xs font-medium hover:bg-slate-100 disabled:opacity-40 dark:hover:bg-slate-800">
              {Icon && <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}{label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function SbkStepHeader({ lang, step, savedSteps = [], canOpen, onOpen, variant = "card" }) {
  const s = useSbk(lang);
  const current = SBK_STEPS[step - 1];
  if (variant === "bar") return (
    <nav data-testid="sbk-step-header" aria-label={s("sbk.steps_nav")} className="w-full overflow-x-auto">
      <div className="grid min-w-max grid-cols-5 gap-1.5 sm:min-w-0">
        {SBK_STEPS.map(({ tab, n, key }) => {
          const active = n === step;
          const done = savedSteps.includes(n) && !active;
          return (
            <button key={tab} type="button" data-testid={`sbk-pill-${n}`} aria-current={active ? "step" : undefined}
              disabled={!active && canOpen && !canOpen(tab)} onClick={() => onOpen?.(tab)}
              className={cn("flex h-9 w-full items-center justify-center gap-2 rounded-xl border px-3 text-[13px] font-bold transition disabled:cursor-not-allowed disabled:opacity-50",
                active ? "border-blue-700 bg-blue-700 text-white shadow-sm" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100")}>
              <span className={cn("grid h-5 w-5 shrink-0 place-items-center rounded-full text-[11px]",
                active ? "bg-white text-blue-700" : done ? "bg-blue-700 text-white" : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300")}>
                {done ? <Check className="h-3 w-3" aria-label={s("sbk.saved")} /> : n}
              </span>
              <span className="truncate">{s(key)}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
  return (
    <div data-testid="sbk-step-header" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 shadow-sm dark:border-slate-800 dark:bg-slate-900 print:hidden">
      <h2 className="flex min-w-0 items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
        <ClipboardList className="h-4 w-4 shrink-0 text-blue-800" aria-hidden="true" />
        <span className="min-w-0">{s(current.titleKey)}</span>
      </h2>
      <nav aria-label={s("sbk.steps_nav")} className="-mx-1 flex max-w-full gap-1.5 overflow-x-auto px-1 pb-0.5">
        {SBK_STEPS.map(({ tab, n, key }) => {
          const active = n === step;
          const done = savedSteps.includes(n) && !active;
          return (
            <button key={tab} type="button" data-testid={`sbk-pill-${n}`} aria-current={active ? "step" : undefined}
              disabled={!active && canOpen && !canOpen(tab)} onClick={() => onOpen?.(tab)}
              className={cn("inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-50",
                active ? "border-blue-700 bg-blue-700 text-white shadow" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200")}>
              <span className={cn("grid h-5 w-5 place-items-center rounded-full text-[10px] font-bold",
                active ? "bg-white text-blue-700" : done ? "bg-emerald-50 text-emerald-600" : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300")}>
                {done ? <Check className="h-3 w-3" aria-label={s("sbk.saved")} /> : n}
              </span>
              {s(key)}
            </button>
          );
        })}
      </nav>
    </div>
  );
}

/** Page grid: left entry panel + right content. Phones stack them. */
export function SbkFrame({ left, header, children, testId }) {
  return (
    <div data-testid={testId} className="grid grid-cols-1 items-start gap-3 lg:grid-cols-[minmax(320px,24%)_minmax(0,1fr)]">
      <aside className={cn(bkCardClass, "space-y-3 p-3 lg:sticky lg:top-2 print:hidden")}>{left}</aside>
      <div className="min-w-0 space-y-3">
        {header}
        {children}
      </div>
    </div>
  );
}

export const SBK_TOP_ACTIONS_SLOT_ID = "sbk-top-actions-slot";

/** The top bar's Back / Next slot (null when the page has no unified top bar, e.g. tests). */
export function useSbkTopActionsSlot() {
  const [slot, setSlot] = useState(null);
  useEffect(() => {
    const find = () => document.getElementById(SBK_TOP_ACTIONS_SLOT_ID);
    setSlot(find());
    if (find()) return undefined;
    const observer = new MutationObserver(() => { const el = find(); if (el) { setSlot(el); observer.disconnect(); } });
    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, []);
  return slot;
}

/** Back / Next for a step: in the top bar when it is there, otherwise at the foot of the entry panel. */
export function SbkStepNav({ lang, onBack, onNext, busy = false, nextLabel }) {
  const s = useSbk(lang);
  // Back / Next stand at the foot of the entry form (owner design, 18 Dec) — not in the top bar
  return (
    <div className="grid grid-cols-2 gap-2">
      <button type="button" data-testid="sbk-back" onClick={onBack} className={bkSecondaryBtn}>
        <ChevronLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />{s("sbk.back")}
      </button>
      <button type="button" data-testid="sbk-next" disabled={busy} onClick={onNext} className={bkPrimaryBtn}>
        {nextLabel || s("sbk.next")}<ChevronRight className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
      </button>
    </div>
  );
}

export function SbkPanelTitle({ icon: Icon = FileText, children }) {
  return (
    <h3 className="flex items-center gap-2 text-[13px] font-black uppercase tracking-wide text-slate-900 dark:text-slate-100">
      <Icon className="h-4 w-4 shrink-0 text-slate-600" aria-hidden="true" />{children}
    </h3>
  );
}

export function SbkSection({ icon: Icon, children }) {
  return (
    <div className="relative flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-[13px] font-bold text-[#0b1f44] before:absolute before:inset-y-1.5 before:start-0 before:w-[3px] before:rounded-e before:bg-blue-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100">
      {Icon && <Icon className="h-4 w-4 shrink-0 text-blue-700 dark:text-blue-300" aria-hidden="true" />}{children}
    </div>
  );
}

export function SbkField({ label, required = false, htmlFor, children, className = "" }) {
  return (
    <div className={cn("min-w-0", className)}>
      <label htmlFor={htmlFor} className={sbkLabel}>{label}{required && <span className="text-red-500"> *</span>}</label>
      {children}
    </div>
  );
}

/* ───────────────────────────── report editor + viewer ───────────────────────────── */
export function SbkReportBox({ lang, label, value, onChange, readOnly = false, placeholder, onSave, saveLabel, rows = 2, testId, busy = false, extraButtons = null, labelTone = "amber", kind = "final", saved = null }) {
  const s = useSbk(lang);
  const [viewing, setViewing] = useState(false);
  // Saving a report also keeps its text in Settings → Bill Report Details (same library as Purchase Booking),
  // so text written once can be picked on any other bill. The bill's own save is unchanged.
  const saveAndKeep = onSave ? async (...args) => {
    const result = await onSave(...args);
    void keepBillReportText(kind, value || "");
    return result;
  } : undefined;
  return (
    <div data-testid={testId} className="space-y-1.5">
      {label && <div className={cn("rounded-md border px-2.5 py-1.5 text-xs font-bold", TONES[labelTone])}>{label}</div>}
      <div className="relative">
      <textarea rows={rows} value={value || ""} readOnly={readOnly} placeholder={placeholder} aria-label={label || placeholder}
        onChange={(e) => onChange?.(e.currentTarget.value)}
        className="w-full resize-y pe-10 rounded-lg border border-slate-200 bg-white p-2.5 text-base text-slate-900 outline-none focus:border-blue-500 read-only:bg-slate-50 sm:text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:read-only:bg-slate-900" />
      {!readOnly && <BillReportLibraryPicker className="absolute end-1.5 top-1.5 print:hidden" variant="icon" kind={kind} lang={lang} onPick={(text) => onChange?.(text)} />}
      </div>
        <div className="flex flex-wrap justify-end gap-2 print:hidden">
          {extraButtons}
          <button type="button" onClick={() => setViewing(true)} className="h-8 rounded-md border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
            <Eye className="me-1 inline h-3.5 w-3.5" aria-hidden="true" />{t(lang, "pbrep.open_report", "Open")}
          </button>
          {!readOnly && onSave && <button type="button" disabled={busy} onClick={saveAndKeep} className="h-8 rounded-lg bg-blue-700 px-3 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50">
            <Save className="me-1 inline h-3.5 w-3.5" aria-hidden="true" />{saveLabel || s("sbk.save_draft")}
          </button>}
        </div>
      {viewing && <ReportTextWindow lang={lang} title={label || s("sbk.final_booking_report")} kind={kind} value={value || ""} placeholder={placeholder} readOnly={readOnly || !onSave} saving={busy}
        notice={saved} onChange={onChange} onSave={saveAndKeep} onClose={() => setViewing(false)} />}
    </div>
  );
}

/* ───────────────────────────── the right side ───────────────────────────── */
function CompanyBox({ lang, profile, code, accountName, savedId, sideLabel, onPick, readOnly, testId }) {
  const s = useSbk(lang);
  const list = useAccountCompanies(code, lang);
  // a company kept on the bill shows only when it is one of THIS account's companies; else the account's own
  const picked = savedId ? list.companies.find((c) => c.id === savedId) : null;
  const company = picked ? { name: picked.name, address: picked.address, phone: picked.phone } : profile?.company;
  return (
    <div className="mt-1 rounded-lg border border-slate-100 bg-slate-50/70 p-2.5 dark:border-slate-800 dark:bg-slate-800/40">
      <p className="mb-1.5 flex items-center gap-1.5 text-xs font-bold text-[#0b1f44] dark:text-slate-100">
        <Building2 className="h-3.5 w-3.5 text-blue-700" aria-hidden="true" /><span className="flex-1">{s("sbk.company_details")}</span>
        {onPick && <CompanyPickButton lang={lang} accountCode={code} accountName={accountName} sideLabel={sideLabel} value={picked?.id || savedId} disabled={readOnly} onPick={onPick} testId={testId} />}
      </p>
      <SbkRows narrow className="text-[12px]" rows={[
        [s("sbk.company"), company?.name, { strong: true }],
        [s("sbk.address"), company?.address],
        [s("sbk.contact"), company?.phone],
        ...(picked ? [] : [[s("sbk.email"), profile?.company?.email]]),
      ]} />
      {profile?.status === "loading" && <p className="mt-1 text-[10px] font-medium text-slate-500">{s("sbk.loading")}</p>}
      {profile?.status === "ok" && !company && <p className="mt-1 text-[10px] font-medium text-slate-500">{s("sbk.no_company_linked")}</p>}
    </div>
  );
}

export function SbkTopCards({ form, lang }) {
  const s = useSbk(lang);
  const { sales, final } = getBookingCurrencies(form);
  const customer = useAccountProfile(form.customerAccountNo || "", lang);
  const salesAcc = useAccountProfile(form.salesAccountNo || "", lang);
  const ctx = React.useContext(SbkFormContext);
  const accountRows = (profile, code, name) => [
    [s("sbk.account_code"), code],
    [s("sbk.account_name"), profile?.account?.name || name],
  ];
  const pick = (prefix) => ctx?.setForm ? (c) => ctx.setForm((p) => ({ ...p, [`${prefix}CompanyId`]: c.id, [`${prefix}CompanyName`]: c.name })) : undefined;
  const who = form.userName || form.createdByName || "";
  const initials = String(who).split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-[1.25fr_1fr_1fr]">
      <SbkCard testId="sbk-card-bill" title={s("sbk.sales_bill_details")} icon={FileText} tone="blue">
        <SbkRows rows={[
          // the bill number exists only once the booking has its serial
          [s("sbk.bill_no"), form.salesOrderNo ? form.billNo || form.salesOrderNo : null],
          [s("sbk.bill_date"), form.salesDate],
          [s("sbk.branch_name"), form.branchName || form.cityBranchName],
          [s("sbk.payment_type"), form.paymentType ? optionLabel(lang, "pay", form.paymentType) : null],
          [s("sbk.ship_type"), form.shippingMode ? (form.shipRoute && form.shippingMode !== "Transit" ? shipTypeLabel((k, f) => t(lang, `pbk.${k}`, f), routeOf(form).name) : optionLabel(lang, "ship", form.shippingMode)) : null],
          [s("sbk.sales_currency"), sales],
          [s("sbk.final_currency"), final],
        ]} />
        <div data-testid="sbk-bill-user" className="mt-1 flex items-center gap-2.5 rounded-xl border border-slate-100 bg-slate-50 px-3 py-2 dark:border-slate-800 dark:bg-slate-800/50">
          <span aria-hidden="true" className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[#0b1f44] text-[11px] font-bold text-white">{initials || "—"}</span>
          <span className="min-w-0 flex-1"><b className="block truncate text-[13px] text-slate-900 dark:text-slate-100"><bdi>{who || "—"}</bdi></b></span>
          <span className="shrink-0 border-s border-slate-200 ps-3 text-end dark:border-slate-700">
            <span className="block text-[11px] text-slate-500">{t(lang, "pbk.branch_code", "Branch Code")}</span>
            <b className="block text-[13px] text-blue-700 dark:text-blue-300"><bdi>{form.branchCode || form.cityBranchCode || "—"}</bdi></b>
          </span>
        </div>
      </SbkCard>
      <SbkCard testId="sbk-card-customer" title={s("sbk.customer_details_dr")} icon={UserRound} tone="green">
        <SbkRows rows={accountRows(customer, form.customerAccountNo, form.customerAccountName)} />
        <CompanyBox lang={lang} profile={customer} code={form.customerAccountNo || ""} accountName={form.customerAccountName} savedId={form.customerCompanyId}
          sideLabel={s("sbk.customer_details_dr")} onPick={pick("customer")} readOnly={ctx?.readOnly} testId="sbk-customer-company-pick" />
      </SbkCard>
      <SbkCard testId="sbk-card-sales" title={s("sbk.sales_details_cr")} icon={Building2} tone="purple">
        <SbkRows rows={accountRows(salesAcc, form.salesAccountNo, form.salesAccountName)} />
        <CompanyBox lang={lang} profile={salesAcc} code={form.salesAccountNo || ""} accountName={form.salesAccountName} savedId={form.salesCompanyId}
          sideLabel={s("sbk.sales_details_cr")} onPick={pick("sales")} readOnly={ctx?.readOnly} testId="sbk-sales-company-pick" />
      </SbkCard>
    </div>
  );
}

export function SbkGoodsTable({ form, goodsEntries = [], lang, onEdit, onDelete }) {
  const s = useSbk(lang);
  const totals = sbkTotals(form, goodsEntries);
  const hasActions = Boolean(onEdit || onDelete);
  const head = ["sbk.col_goods", "sbk.col_brand", "sbk.col_size", "sbk.col_hs", "sbk.col_lot", "sbk.col_qty", "sbk.col_net", "sbk.col_gross",
    "sbk.col_cbm", "sbk.col_unit_price", "sbk.col_total_sales", "sbk.col_rate", "sbk.col_final"];
  const cell = "whitespace-nowrap px-2 py-2 text-start";
  return (
    <section data-testid="sbk-goods-table" className={cn(bkCardClass, "print:break-inside-avoid")}>
      <h3 className="relative flex items-center gap-2 border-b border-slate-100 px-4 py-2.5 text-sm font-bold text-[#0b1f44] before:absolute before:inset-y-2.5 before:start-0 before:w-[3px] before:rounded-e before:bg-blue-700 dark:border-slate-800 dark:text-slate-100">
        <Package className="h-4 w-4 text-blue-700" aria-hidden="true" />{s("sbk.goods_lotwise")}
      </h3>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-xs">
          <thead className="bg-slate-50 text-slate-800 dark:bg-slate-800 dark:text-slate-100">
            <tr>
              <th scope="col" className={cell}>#</th>
              {head.map((key) => (
                <th key={key} scope="col" className={cn(cell, "font-semibold", key === "sbk.col_final" && "text-[#0b1f44] dark:text-slate-100")}>{s(key)}</th>
              ))}
              {hasActions && <th scope="col" className={cn(cell, "font-semibold")}>{s("sbk.col_action")}</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {goodsEntries.map((item, index) => (
              <tr key={index} data-testid="sbk-goods-row" className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                <td className={cell}>{index + 1}</td>
                <td className={cn(cell, "font-semibold")}><Value>{item.goodsName || item.productName}</Value></td>
                <td className={cell}><Value>{item.brandName || item.brand}</Value></td>
                <td className={cell}><Value>{item.sizeName || item.size}</Value></td>
                <td className={cell}><Value>{item.hsCode}</Value></td>
                <td className={cell}><Value>{item.lotNo || item.itemId}</Value></td>
                <td className={cell}><Value>{qtyNum(item.qtyNo ?? item.quantity) == null ? null : [qtyNum(item.qtyNo ?? item.quantity), item.qtyName || item.unit].filter(Boolean).join(" ")}</Value></td>
                <td className={cell}><Value>{qtyNum(item.netWeight) == null ? null : `${qtyNum(item.netWeight)} kg`}</Value></td>
                <td className={cell}><Value>{qtyNum(item.grossWeight) == null ? null : `${qtyNum(item.grossWeight)} kg`}</Value></td>
                <td className={cell}><Value>{qtyNum(itemCbm(item))}</Value></td>
                <td className={cell}><Value>{sbkMoney(item.coursePrice ?? item.unitPrice, item.salesCurrency || item.currencyType || totals.sales)}</Value></td>
                <td className={cell}><Value>{sbkMoney(item.totalAmount, item.salesCurrency || item.currencyType || totals.sales)}</Value></td>
                <td className={cell}><Value>{Number(item.exchangeRate) > 0 ? `${(item.op || item.operator) === "/" ? "÷" : "×"} ${item.exchangeRate}` : sbkRateText(totals.rate)}</Value></td>
                <td className={cn(cell, "font-bold text-[#0b1f44] dark:text-slate-100")}><Value>{sbkMoney(item.finalAmount, item.secondaryCurrency || totals.final)}</Value></td>
                {hasActions && <td className={cell}>
                  {/* ⋮ — Edit / Delete in a menu over the page */}
                  <BkRowMenu lang={lang} label={`${s("sbk.col_action")} ${index + 1}`} testId={`sbk-goods-row-menu-${index}`} items={[
                    onEdit && { key: "edit", label: s("sbk.edit"), icon: Edit3, onClick: () => onEdit(index), testId: "sbk-goods-row-edit" },
                    onDelete && { key: "delete", label: s("sbk.delete"), icon: Trash2, onClick: () => onDelete(index), danger: true, testId: "sbk-goods-row-delete" },
                  ]} />
                </td>}
              </tr>
            ))}
            {goodsEntries.length === 0 && (
              <tr><td colSpan={14 + Number(hasActions)} className="px-3 py-5 text-center text-xs italic text-slate-500">{s("sbk.no_goods_yet")}</td></tr>
            )}
          </tbody>
          <tfoot className="border-t border-slate-200 bg-slate-50 font-bold dark:border-slate-700 dark:bg-slate-800">
            <tr data-testid="sbk-goods-total">
              <td colSpan={6} className={cn(cell, "text-end")}>{s("sbk.total")}</td>
              <td className={cell}><Value>{totals.count ? [qtyNum(totals.qty), totals.unitText].filter(Boolean).join(" ") : null}</Value></td>
              <td className={cell}><Value>{totals.count ? `${qtyNum(totals.net)} kg` : null}</Value></td>
              <td className={cell}><Value>{totals.count ? `${qtyNum(totals.gross)} kg` : null}</Value></td>
              <td className={cell}><Value>{qtyNum(totals.cbm)}</Value></td>
              <td className={cell} />
              <td className={cell}><Value>{totals.salesText}</Value></td>
              <td className={cell} />
              <td className={cn(cell, "text-[#0b1f44] dark:text-slate-100")}><Value>{totals.finalText}</Value></td>
              {hasActions && <td className={cell} />}
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  );
}

/** reports: { mode: "edit" | "view", setField(key, value), onSave, busy } — Step 4 edits, Step 5 shows them read-only. */
export function SbkBottomCards({ form, goodsEntries = [], lang, reports = null }) {
  const s = useSbk(lang);
  const totals = sbkTotals(form, goodsEntries);
  const salesAmount = totals.salesSingle?.[1] ?? null;
  const advancePercent = form.advancePercent === "" || form.advancePercent == null ? null : Number(form.advancePercent);
  const advanceAmount = form.advanceAmount != null && form.advanceAmount !== "" && Number(form.advanceAmount) > 0
    ? Number(form.advanceAmount)
    : advancePercent != null && salesAmount != null ? salesAmount * advancePercent / 100 : null;
  const advanceText = advancePercent == null && advanceAmount == null ? null
    : [advancePercent == null ? null : `${qtyNum(advancePercent)}%`, advanceAmount == null ? null : sbkMoney(advanceAmount, totals.sales)].filter(Boolean).join(" / ");
  const report = (field, labelKey, phKey) => reports && (
    <div className="mt-auto pt-2">
      <SbkReportBox lang={lang} testId={`sbk-report-${field}`} label={s(labelKey)} value={form[field]}
        readOnly={reports.mode !== "edit"} placeholder={s(reports.mode === "edit" ? phKey : "sbk.report_from_step4")}
        onChange={(value) => reports.setField?.(field, value)} onSave={reports.onSave} busy={reports.busy} saved={reports.saved}
        kind={{ loadingReport: "loading", paymentReport: "payment" }[field] || "goods"} />
    </div>
  );
  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
      <SbkCard testId="sbk-card-loading" title={t(lang, "pbk.shipping_details", "Shipping Details")} icon={Truck} tone="blue">
        <BkLeg n={1} title={t(lang, "pbk.leg_loading", "Loading")} mode={form.loadingMode ? optionLabel(lang, "leg", form.loadingMode) : undefined} rows={[
          [s("sbk.loading_country"), form.loadingCountry],
          [s("sbk.loading_port"), form.loadingPort || form.loadingBorder || form.airportName],
          [s("sbk.loading_date"), form.loadingDate],
        ]} />
        {(Array.isArray(form.transitStops) ? form.transitStops : []).map((stop, i) => (
          <BkLeg key={i} n={i + 2} title={`${s("sbk.transit_stop")} ${i + 1}`} mode={stop.mode ? optionLabel(lang, "leg", stop.mode) : undefined} rows={[
            [t(lang, "pbk.country", "Country"), stop.countryName],
            [t(lang, "pbk.port_border", "Port / Border"), stop.locationName],
            [t(lang, "pbk.date", "Date"), stop.date],
          ]} />
        ))}
        <BkLeg n={(Array.isArray(form.transitStops) ? form.transitStops.length : 0) + 2} title={t(lang, "pbk.leg_receiving", "Receiving")} mode={form.receivingMode ? optionLabel(lang, "leg", form.receivingMode) : undefined} rows={[
          [s("sbk.receiving_country"), form.receivedCountry || form.receivingCountry],
          [s("sbk.receiving_port"), form.receivedPort || form.receivingPort],
          [s("sbk.receiving_date"), form.receivedDate || form.receivingDate],
        ]} />
        {(form.containerType || form.containerSize) && <SbkRows rows={[
          [s("sbk.container_type"), form.containerType ? optionLabel(lang, "ctype", form.containerType) : null],
          [s("sbk.container_size"), form.containerSize ? optionLabel(lang, "csize", form.containerSize) : null],
        ]} />}
        {report("loadingReport", "sbk.loading_report", "sbk.loading_report_ph")}
      </SbkCard>
      <SbkCard testId="sbk-card-payment" title={s("sbk.payment_details")} icon={CreditCard} tone="purple">
        <SbkRows rows={[
          [s("sbk.payment_condition"), form.paymentCondition ? optionLabel(lang, "cond", form.paymentCondition) : null],
          [t(lang, "pbk.payment_method", "Payment Method"), form.paymentMethod ? optionLabel(lang, "paymethod", form.paymentMethod) : null],
          [s("sbk.sales_currency"), totals.sales],
          [s("sbk.exchange_rate"), sbkRateText(totals.rate)],
          [s("sbk.total_sales_amount"), totals.salesText],
          [s("sbk.final_currency"), totals.final],
          [s("sbk.final_amount"), totals.finalText, { strong: true }],
          [s("sbk.advance_pct_amount"), advanceText],
          [s("sbk.advance_date"), form.advancePaymentDate],
          [s("sbk.final_payment_date"), form.paymentDate],
        ]} />
        {report("paymentReport", "sbk.payment_report", "sbk.payment_report_ph")}
      </SbkCard>
      <SbkCard testId="sbk-card-summary" title={s("sbk.goods_summary")} icon={Boxes} tone="amber">
        <SbkRows rows={[
          [s("sbk.total_quantity"), totals.count ? [qtyNum(totals.qty), totals.unitText].filter(Boolean).join(" ") : null],
          [s("sbk.total_net_weight"), totals.count ? `${qtyNum(totals.net)} kg` : null],
          [s("sbk.total_gross_weight"), totals.count ? `${qtyNum(totals.gross)} kg` : null],
          [s("sbk.total_cbm"), qtyNum(totals.cbm)],
          [s("sbk.unit_price"), totals.unitPrice],
          [s("sbk.total_sales_amount"), totals.salesText],
        ]} />
        <div data-testid="sbk-final-amount" className="flex items-center justify-between gap-2 rounded-lg border border-blue-100 bg-blue-50/60 px-3 py-2 text-sm font-bold text-[#0b1f44] dark:border-blue-900 dark:bg-blue-950/40 dark:text-slate-100">
          <span>{s("sbk.final_amount")}</span><Value>{totals.finalText}</Value>
        </div>
        {report("orderReportRemarks", "sbk.goods_report", "sbk.goods_report_ph")}
      </SbkCard>
    </div>
  );
}

/** Right side used by all five steps. */
export function SbkRightSide({ form, goodsEntries, lang, onEdit, onDelete, reports, children }) {
  return (
    <div id="sales-booking-voucher-root" className="min-w-0 space-y-3">
      <SbkTopCards form={form} lang={lang} />
      <SbkGoodsTable form={form} goodsEntries={goodsEntries} lang={lang} onEdit={onEdit} onDelete={onDelete} />
      <SbkBottomCards form={form} goodsEntries={goodsEntries} lang={lang} reports={reports} />
      {children}
    </div>
  );
}

/* ───────────────────────────── option lists (stored values stay English; labels translate) ───────────────────────────── */
export const SBK_OPTIONS = {
  // How the payment is received — a label only, shown to the other side; it posts nothing.
  paymethod: [["cash", "pbk.pm_cash"], ["bank", "pbk.pm_bank"], ["transfer_account", "pbk.pm_transfer_account"]],
  pay: [["Invoice", "sbk.opt_pay_invoice"], ["Advance Payment", "sbk.opt_pay_advance"], ["Cash", "sbk.opt_pay_cash"], ["Credit", "sbk.opt_pay_credit"],
    ["Account Transfer", "sbk.opt_pay_account_transfer"], ["Bank Transfer", "sbk.opt_pay_bank_transfer"], ["Letter of Credit", "sbk.opt_pay_lc"], ["Cheque", "sbk.opt_pay_cheque"]],
  leg: [["By Road", "sbk.opt_ship_road"], ["By Sea", "sbk.opt_ship_sea"], ["By Air", "sbk.opt_ship_air"], ["By Train", "sbk.opt_ship_train"]],
  ship: [["By Sea", "sbk.opt_ship_sea"], ["By Road", "sbk.opt_ship_road"], ["By Air", "sbk.opt_ship_air"], ["By Train", "sbk.opt_ship_train"], ["Transit", "sbk.opt_ship_transit"]],
  status: [["Draft", "sbk.opt_status_draft"], ["Pending", "sbk.opt_status_pending"], ["Approved", "sbk.opt_status_approved"], ["In Transit", "sbk.opt_status_transit"], ["Delivered", "sbk.opt_status_delivered"]],
  cond: [["Advance Payment", "sbk.opt_cond_advance"], ["Partial Advance", "sbk.opt_cond_partial"], ["Cash Against Documents", "sbk.opt_cond_cad"],
    ["Letter of Credit", "sbk.opt_cond_lc"], ["Credit Terms", "sbk.opt_cond_credit"], ["Payment on Delivery", "sbk.opt_cond_delivery"]],
  qtytype: [["By Quantity", "sbk.opt_qtytype_qty"], ["By Net Weight", "sbk.opt_qtytype_net"], ["By Gross Weight", "sbk.opt_qtytype_gross"]],
  ctype: [["Dry", "sbk.opt_ctype_dry"], ["Reefer", "sbk.opt_ctype_reefer"], ["Open Top", "sbk.opt_ctype_open"], ["Flat Rack", "sbk.opt_ctype_flat"], ["LCL / Bulk", "sbk.opt_ctype_bulk"]],
  csize: [["20 FT", "sbk.opt_csize_20"], ["40 FT", "sbk.opt_csize_40"], ["40 FT HC", "sbk.opt_csize_40hc"], ["45 FT", "sbk.opt_csize_45"]],
  unit: [["Bag", "sbk.opt_unit_bag"], ["Carton", "sbk.opt_unit_carton"], ["Box", "sbk.opt_unit_box"], ["KG", "sbk.opt_unit_kg"], ["MT", "sbk.opt_unit_mt"], ["Ton", "sbk.opt_unit_ton"], ["PCS", "sbk.opt_unit_pcs"]],
  grade: [["A-Grade", "sbk.opt_grade_a"], ["B-Grade", "sbk.opt_grade_b"], ["Premium", "sbk.opt_grade_premium"], ["Commercial", "sbk.opt_grade_commercial"]],
  quality: [["A-Grade (Original)", "sbk.opt_quality_original"], ["Export Quality", "sbk.opt_quality_export"], ["Passed", "sbk.opt_quality_passed"], ["Fresh Arrival", "sbk.opt_quality_fresh"]],
  itemtype: [["Dry Food", "sbk.opt_itemtype_dry"], ["Grains", "sbk.opt_itemtype_grains"], ["Pulses", "sbk.opt_itemtype_pulses"], ["Spices", "sbk.opt_itemtype_spices"]],
  pack: [["Jute Bags", "sbk.opt_pack_jute"], ["PP Bags", "sbk.opt_pack_pp"], ["Cartons", "sbk.opt_pack_cartons"], ["Wooden Crates", "sbk.opt_pack_crates"]],
};

/** Label of a stored option value; a saved value that is not in the list is shown as saved. */
export function optionLabel(lang, list, value) {
  const hit = SBK_OPTIONS[list]?.find(([v]) => v.toLowerCase() === String(value ?? "").toLowerCase());
  return hit ? t(lang, hit[1]) : value;
}

const SBK_LIST_TO_MASTER = {
  cond: "payment_condition",
  method: "payment_method",
  qty: "quantity_name",
  leg: "ship_type",
  term: "send_receive_term",
  truck: "truck_name",
  printCurrency: "print_currency",
};

export function SbkSelect({ lang, list, value, onChange, id, disabled = false, placeholderKey = "sbk.select", testId }) {
  const baseOptions = SBK_OPTIONS[list] || [];
  const masterKind = SBK_LIST_TO_MASTER[list];
  const { options: dbOptions } = useOptionMasters(masterKind || "quantity_name");
  const extraDbOptions = masterKind
    ? dbOptions.filter((o) => !baseOptions.some(([v]) => v.toLowerCase() === String(o.code || "").toLowerCase()))
    : [];
  const known =
    baseOptions.some(([v]) => v === value) ||
    extraDbOptions.some((o) => o.code === value);
  return (
    <select id={id} data-testid={testId} value={value || ""} disabled={disabled} onChange={(e) => onChange(e.target.value)} className={sbkInput}>
      <option value="">{t(lang, placeholderKey)}</option>
      {!known && value ? <option value={value}>{value}</option> : null}
      {baseOptions.map(([v, key]) => <option key={v} value={v}>{t(lang, key)}</option>)}
      {extraDbOptions.map((o) => <option key={o.id || o.code} value={o.code}>{o.name}</option>)}
    </select>
  );
}

/** Ship Type of a sales booking. With transit chosen, Step 3 opens its first transit stop. */
export function SbkShipType({ lang, id, form, setForm, disabled }) {
  return <ShipTypeField lang={lang} id={id} testId={id} form={form} className={sbkInput} disabled={disabled}
    onPick={(route) => setForm((p) => {
      const patch = routePatch(route);
      const stops = Array.isArray(p.transitStops) ? p.transitStops : [];
      return { ...p, ...patch, shipmentType: patch.shippingMode, ...(route.transit && !stops.length ? { transitStops: [{ mode: patch.shippingMode }] } : {}) };
    })} />;
}

export const SBK_ICONS = { FilePlus2, Printer, Download, Save, Send, Menu, Eye };
