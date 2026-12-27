"use client";

/* eslint-disable @typescript-eslint/no-explicit-any -- DB rows from postgres.js are untyped */

/**
 * Daily Cash Roznamcha → Warehouse Expenses Bill (owner design 27-Dec-2026, demo "WHB"): make a monthly / 10-day storage bill by
 * piece or CBM for one warehouse, with goods in / out handling and a stock statement. "Make bill" saves it and transfers it to
 * Business Roznamcha as a "Warehouse Expenses Bill" (DR = account chosen on the bill, CR = the warehouse own ledger).
 * The bill is paid on this same screen (tab 3 → Pay): DR = warehouse own ledger, CR = the cash / bank account paid from.
 * Every amount is in the warehouse country's own currency (never converted). The stock side only shows these bills read-only.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AlertTriangle, ArrowLeft, CheckCircle2, CreditCard, Eye, FileCode2, FileDown, Loader2, MoreVertical, Printer, RefreshCw, RotateCcw, Save, Search, Warehouse, X } from "lucide-react";
import { newUuid } from "@/lib/client/new-uuid";
import { DemoTopBar, DemoCards, DemoCard, DemoTileRow, DemoTile, DemoTablePanel, DemoListBar, demoGhostBtn, demoTabClass } from "@/components/design/demo-kit";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { apiFetch, apiGet, apiPost, ApiRequestError } from "@/lib/api/client";
import type { SupportedLanguage } from "@/lib/i18n/languages";
import {
  calculateWarehouseBill,
  defaultWarehouseBillPeriod,
  type WarehouseBillBasis,
  type WarehouseBillKind,
  type WarehouseBillLot,
  type WarehouseBillMovement,
  type WarehouseBillPeriodType,
  type WarehouseBillResult,
  isIsoDate,
  warehouseBillMakeBlocker,
  type WarehouseBillBlocker,
} from "@/lib/stock/warehouse-bill";
import { dmy, WAREHOUSE_BILL_TEMPLATE_PLACEHOLDERS, type WarehouseBillPrintData } from "@/lib/reports/warehouse-bill-print";
import { forgetWarehouseBillTemplate, loadWarehouseBillTemplate, openSavedWarehouseBill, openWarehouseBillPrint, warehouseBillHtml } from "./warehouse-bill-open";

type WarehouseOption = { id: string; name: string; type: string; accountNo: string; accountName: string; branch: string; lotCount?: number };
type BillRow = {
  id: string; billNo: string; billDate: string; dateFrom: string; dateTo: string; periodType: WarehouseBillPeriodType; basis: WarehouseBillBasis;
  kind: WarehouseBillKind; currency: string; rentAmount: number; handlingAmount: number; totalAmount: number; roznamchaEntryId: string | null;
  paid: number; due: number; status: "paid" | "part" | "due";
};
type BillData = {
  warehouse: { id: string; name: string; accountNo: string; accountName: string; accountId: string | null; type: string; companyName: string; companyLogo: string; country: string; branch: string; currency: string; countryId: string | null };
  ownLedger: { id: string; name: string; code: string; currency: string | null } | null;
  lots: WarehouseBillLot[];
  movements: WarehouseBillMovement[];
  bills: BillRow[];
  tableMissing: boolean;
  saved: any;
};
type LedgerOption = { ledgerId: string; ledgerName: string; ledgerCode: string; accountCode: string | null; countryId: string | null; ledgerCurrency?: string | null };

const n2 = (n: number) => Number(n || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const n0 = (n: number) => Number(n || 0).toLocaleString("en-US", { maximumFractionDigits: 3 });
const today = () => new Date().toISOString().slice(0, 10);

const inputCls = "h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-sm font-semibold text-slate-900 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100";
const labelCls = "grid gap-1 text-xs font-extrabold text-slate-600 dark:text-slate-300";
const th = "border border-slate-300 bg-indigo-50 px-2 py-1.5 text-start text-[11.5px] font-extrabold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200";
const thN = `${th} text-end`;
const td = "border border-slate-300 px-2 py-1.5 align-top text-[12.5px] dark:border-slate-700";
const tdN = `${td} text-end tabular-nums`;
const sub = "block text-[11px] font-medium text-slate-500";

export function WarehouseExpensesBillView({ lang: langProp }: { lang?: string }) {
  const s = useErpScreen("whb", langProp);
  const lang = s.lang as SupportedLanguage;
  const search = useSearchParams();
  const [tab, setTab] = useState<1 | 2 | 3>(1);
  const [warehouses, setWarehouses] = useState<WarehouseOption[]>([]);
  const [warehouseId, setWarehouseId] = useState<string>(search.get("warehouseId") ?? "");
  const [periodType, setPeriodType] = useState<WarehouseBillPeriodType>("monthly");
  const initial = defaultWarehouseBillPeriod("monthly", today());
  // the warehouse window's "Make bill" passes its own From → To
  const qFrom = search.get("dateFrom") ?? "";
  const qTo = search.get("dateTo") ?? "";
  const startFrom = isIsoDate(qFrom) ? qFrom : initial.dateFrom;
  const startTo = isIsoDate(qTo) && qTo >= startFrom ? qTo : isIsoDate(qFrom) ? defaultWarehouseBillPeriod("monthly", qFrom).dateTo : initial.dateTo;
  const [dateFrom, setDateFrom] = useState(startFrom);
  const [dateTo, setDateTo] = useState(startTo);
  const [billDate, setBillDate] = useState(startTo);
  const [pickQuery, setPickQuery] = useState("");
  const [tplOpen, setTplOpen] = useState(false);
  const [tplDraft, setTplDraft] = useState("");
  const [tplHtml, setTplHtml] = useState<string | null>(null);
  const [tplSaving, setTplSaving] = useState(false);
  const [basis, setBasis] = useState<WarehouseBillBasis>("piece");
  const [rate, setRate] = useState(0);
  const [kind, setKind] = useState<WarehouseBillKind>("dry");
  const [debitLedgerId, setDebitLedgerId] = useState("");
  const [includeHandling, setIncludeHandling] = useState(true);
  const [handlingInRate, setHandlingInRate] = useState(0);
  const [handlingOutRate, setHandlingOutRate] = useState(0);
  const [includeStock, setIncludeStock] = useState(true);
  const [chamber, setChamber] = useState("");
  const [temperature, setTemperature] = useState("");
  const [humidity, setHumidity] = useState("");
  const [storeBay, setStoreBay] = useState("");
  const [insuranceNote, setInsuranceNote] = useState("");
  const [cbmOverrides, setCbmOverrides] = useState<Record<string, number>>({});
  const [data, setData] = useState<BillData | null>(null);
  const [ledgers, setLedgers] = useState<LedgerOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [posted, setPosted] = useState<{ billId: string; billNo: string; entryId: string | null } | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [pay, setPay] = useState<{ bill: BillRow; paymentId: string; ledgerId: string; amount: number; date: string } | null>(null);
  const [paying, setPaying] = useState(false);

  useEffect(() => {
    apiGet<{ warehouses: WarehouseOption[] }>("/api/erp/stock/warehouse-bill").then((r) => {
      setWarehouses(r.warehouses ?? []);
      // open a warehouse that has goods (the list comes goods-first), never an empty one by alphabet
      if (!warehouseId && r.warehouses?.[0]) setWarehouseId((r.warehouses.find((w) => (w.lotCount ?? 0) > 0) ?? r.warehouses[0]).id);
    }).catch(() => setWarehouses([]));
    import("@/features/reports/ledger-report/ledger-report-api").then(({ listLedgerReportLedgers }) =>
      listLedgerReportLedgers({ reportScope: "super_admin", limit: 2000 }).then((r) => setLedgers((r.ledgers ?? []) as LedgerOption[])).catch(() => setLedgers([])));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const load = useCallback(async () => {
    if (!warehouseId) return;
    setLoading(true);
    try {
      setData(await apiGet<BillData>(`/api/erp/stock/warehouse-bill?warehouseId=${encodeURIComponent(warehouseId)}&dateTo=${encodeURIComponent(dateTo)}`));
    } catch {
      // never fail silently: an empty screen ("Not linked", Lots 0) hid a server error before
      setData(null);
      setMessage({ ok: false, text: s.t("err_load", "Could not load this warehouse's bill data. Refresh the page or try again.") });
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [warehouseId, dateTo]);
  useEffect(() => { void load(); }, [load]);

  const changePeriodType = (p: WarehouseBillPeriodType) => {
    setPeriodType(p);
    const next = defaultWarehouseBillPeriod(p, p === "monthly" ? dateFrom : dateFrom);
    setDateFrom(next.dateFrom); setDateTo(next.dateTo); setBillDate(next.dateTo);
  };
  const changeFrom = (v: string) => {
    setDateFrom(v);
    if (/^\d{4}-\d{2}-\d{2}$/.test(v)) { const next = defaultWarehouseBillPeriod(periodType, v); if (periodType === "ten_days") { setDateTo(next.dateTo); setBillDate(next.dateTo); } }
  };

  const calc: WarehouseBillResult | null = useMemo(() => {
    if (!data) return null;
    try {
      return calculateWarehouseBill(data.lots, data.movements, { periodType, dateFrom, dateTo, basis, rate, includeHandling, handlingInRate, handlingOutRate, cbmOverrides });
    } catch {
      return null;
    }
  }, [data, periodType, dateFrom, dateTo, basis, rate, includeHandling, handlingInRate, handlingOutRate, cbmOverrides]);

  const cur = data?.warehouse.currency ?? "";
  const ledgerLabel = (l: LedgerOption | undefined) => (l ? `${l.ledgerName} · ${l.accountCode || l.ledgerCode}` : "");
  const ledgerOptions = useMemo(() => ledgers
    // same country and same currency only: a warehouse bill is never posted in another currency
    .filter((l) => l.ledgerId !== data?.ownLedger?.id && (!data?.warehouse.countryId || !l.countryId || l.countryId === data.warehouse.countryId)
      && (!l.ledgerCurrency || !cur || l.ledgerCurrency.toUpperCase() === cur.toUpperCase()))
    .map((l) => ({ value: l.ledgerId, label: ledgerLabel(l) })), [ledgers, data, cur]);
  const drLabel = ledgerLabel(ledgers.find((l) => l.ledgerId === debitLedgerId));
  const crLabel = data?.ownLedger ? `${data.ownLedger.name}${data.warehouse.accountNo ? ` · ${data.warehouse.accountNo}` : ""}` : "";
  const periodLabel = `${dmy(dateFrom)} – ${dmy(dateTo)}`;
  const existingBill = data?.bills.find((b) => b.dateFrom === dateFrom && b.dateTo === dateTo) ?? null;
  // only bills in this warehouse's currency are added up (never across currencies)
  const sameCurrencyBills = (data?.bills ?? []).filter((b) => (b.currency || "").toUpperCase() === cur.toUpperCase());
  const billsPaid = sameCurrencyBills.reduce((a, b) => a + b.paid, 0);
  const billsDue = sameCurrencyBills.reduce((a, b) => a + b.due, 0);
  const goodsByUnit = useMemo(() => {
    const m = new Map<string, number>();
    for (const l of calc?.stockLines ?? []) if (l.closing > 0) m.set(l.unit || "—", (m.get(l.unit || "—") ?? 0) + l.closing);
    return [...m.entries()];
  }, [calc]);
  const lotsInside = (calc?.stockLines ?? []).filter((l) => l.closing > 0).length;

  const printData = (override?: Partial<WarehouseBillPrintData>): WarehouseBillPrintData | null => {
    if (!data || !calc) return null;
    return {
      kind, companyName: data.warehouse.companyName, companyLogo: data.warehouse.companyLogo,
      branchLine: [data.warehouse.branch, data.warehouse.country].filter(Boolean).join(" · "),
      billNo: posted?.billNo ?? existingBill?.billNo ?? s.t("bill_no_auto", "(auto)"), billDate,
      warehouseName: data.warehouse.name, warehouseAccountNo: data.warehouse.accountNo, dateFrom, dateTo, periodType, basis, rate, currency: cur,
      debitAccount: drLabel, creditAccount: crLabel, chamber, temperature, humidity, storeBay, insuranceNote, includeHandling, includeStock,
      rentLines: calc.rentLines, handlingLines: calc.handlingLines, stockLines: calc.stockLines, rentAmount: calc.rentAmount,
      handlingAmount: calc.handlingAmount, paidAmount: existingBill?.paid ?? 0, totalAmount: calc.totalAmount, ...override,
    };
  };
  // the editable document template of this bill kind (document_html_templates) is used for preview, Print and PDF
  useEffect(() => {
    let alive = true;
    void loadWarehouseBillTemplate(kind).then((t) => { if (alive) { setTplHtml(t); setTplDraft(t ?? ""); } });
    return () => { alive = false; };
  }, [kind]);
  const html = (d: WarehouseBillPrintData, l: string = lang) => warehouseBillHtml(d, l, tplHtml);
  const openPrint = (d: WarehouseBillPrintData | null) => { if (d) void openWarehouseBillPrint(d, lang); };
  const saveTemplate = async (reset: boolean) => {
    setTplSaving(true);
    try {
      const r = await apiFetch<{ htmlTemplate: string }>("/api/erp/stock/warehouse-bill/template", { method: "PUT", body: JSON.stringify({ kind, htmlTemplate: reset ? "" : tplDraft, resetDefault: reset }) });
      forgetWarehouseBillTemplate(kind, r.htmlTemplate);
      setTplHtml(r.htmlTemplate); setTplDraft(r.htmlTemplate);
      setMessage({ ok: true, text: reset ? s.t("tpl_reset_ok", "Template reset to the default design.") : s.t("tpl_saved", "Template saved. Print and PDF use it now.") });
      setTplOpen(false);
    } catch {
      setMessage({ ok: false, text: s.t("tpl_save_failed", "The template could not be saved.") });
    } finally {
      setTplSaving(false);
    }
  };

  const viewSaved = async (b: BillRow) => {
    if (!data) return;
    await openSavedWarehouseBill({ warehouseId: data.warehouse.id, billId: b.id, paid: b.paid, lang });
  };

  const errorText = (e: unknown) => {
    const code = e instanceof ApiRequestError ? e.code : null;
    switch (code) {
      case "NO_CURRENCY": return s.t("err_no_currency", "The warehouse country has no currency set. Set the country currency first.");
      case "CURRENCY_MISMATCH": return s.t("err_currency_mismatch", "Both accounts must be kept in the warehouse country's currency.");
      case "ZERO_AMOUNT": return s.t("err_zero", "The bill amount must be greater than zero.");
      case "SAME_ACCOUNT": return s.t("err_same", "The DR account must be different from the warehouse own account.");
      case "CBM_MISSING": return s.t("err_cbm", "Type the CBM per unit for every lot before making a CBM bill.");
      case "NO_WAREHOUSE_ACCOUNT": return s.t("err_no_account", "This warehouse has no linked account. Link the warehouse to its account first.");
      case "MIGRATION_PENDING": return s.t("err_migration", "The warehouse bill table is not installed yet. Ask the administrator to apply the update.");
      case "ORDER_BUSY": return s.t("err_busy", "Another warehouse bill is being made right now. Please wait a moment and try again.");
      default: return s.t("err_generic", "Could not make the bill. Please check the form and try again.");
    }
  };

  const blocker = warehouseBillMakeBlocker({
    hasData: Boolean(data && calc), tableMissing: data?.tableMissing, currency: data?.warehouse.currency, ownLedgerId: data?.ownLedger?.id ?? null,
    alreadyPosted: Boolean(existingBill?.roznamchaEntryId), rentLineCount: calc?.rentLines.length ?? 0, stockLineCount: calc?.stockLines.length ?? 0,
    rate, handlingInRate, handlingOutRate, includeHandling, totalAmount: calc?.totalAmount ?? 0, basis, lotsMissingCbm: calc?.lotsMissingCbm.length ?? 0, debitLedgerId,
  });
  const blockerText = (b: WarehouseBillBlocker): string => {
    switch (b) {
      case "NO_WAREHOUSE": return s.t("blk_no_warehouse", "Choose a warehouse and the bill dates first.");
      case "MIGRATION_PENDING": return s.t("err_migration", "The warehouse bill table is not installed yet. Ask the administrator to apply the update.");
      case "NO_CURRENCY": return s.t("err_no_currency", "The warehouse country has no currency set. Set the country currency first.");
      case "NO_WAREHOUSE_ACCOUNT": return s.t("err_no_account", "This warehouse has no linked account. Link the warehouse to its account first.");
      case "ALREADY_POSTED": return s.t("btn_made", "Bill already made for this period");
      case "NO_GOODS": return s.t("blk_no_goods", "There are no goods in this warehouse in this period — choose another warehouse or other dates.");
      case "NO_RATE": return s.t("blk_no_rate", "Type the rent rate (or a goods in / out rate) — with no rate the bill amount is zero.");
      case "ZERO_AMOUNT": return s.t("err_zero", "The bill amount must be greater than zero.");
      case "CBM_MISSING": return s.t("err_cbm", "Type the CBM per unit for every lot before making a CBM bill.");
      case "NO_DEBIT_ACCOUNT": return s.t("err_dr", "Choose the DR account (charge this bill to).");
      case "SAME_ACCOUNT": return s.t("err_same", "The DR account must be different from the warehouse own account.");
    }
  };

  const makeBill = async () => {
    setMessage(null);
    if (!data || !calc) return;
    if (blocker) { setMessage({ ok: false, text: blockerText(blocker) }); return; }
    setSaving(true);
    try {
      const r = await apiPost<{ billId: string; billNo: string; entryId: string | null; alreadyPosted: boolean }>("/api/erp/stock/warehouse-bill", {
        warehouseId: data.warehouse.id, periodType, dateFrom, dateTo, billDate, basis, rate, includeHandling, handlingInRate, handlingOutRate,
        includeStock, kind, chamber, temperature, humidity, storeBay, insuranceNote, cbmOverrides, debitLedgerId,
      });
      setPosted({ billId: r.billId, billNo: r.billNo, entryId: r.entryId });
      setMessage({ ok: true, text: r.alreadyPosted ? s.t("msg_already", "This bill was already made and sent to Roznamcha. Nothing was posted twice.") : s.t("msg_posted", "Bill made and sent to Business Roznamcha as a Warehouse Expenses Bill.") });
      setTab(3);
      await load();
    } catch (e) {
      setMessage({ ok: false, text: errorText(e) });
    } finally {
      setSaving(false);
    }
  };

  const openPay = (b: BillRow) => { setMessage(null); setPay({ bill: b, paymentId: newUuid(), ledgerId: "", amount: b.due, date: today() }); };
  const submitPay = async () => {
    if (!pay) return;
    if (!pay.ledgerId) { setMessage({ ok: false, text: s.t("err_paid_from", "Choose the cash / bank account the bill is paid from.") }); return; }
    if (!(pay.amount > 0) || pay.amount > pay.bill.due + 0.004) { setMessage({ ok: false, text: s.t("err_over_due", "The payment must be more than zero and not more than the amount due.") }); return; }
    setPaying(true);
    try {
      const r = await apiPost<{ entryId: string; alreadyPosted: boolean }>("/api/erp/stock/warehouse-bill", {
        action: "pay", billId: pay.bill.id, paymentId: pay.paymentId, paidFromLedgerId: pay.ledgerId, amount: pay.amount, paymentDate: pay.date,
      });
      setMessage({ ok: true, text: r.alreadyPosted ? s.t("msg_pay_already", "This payment was already saved. Nothing was posted twice.") : s.t("msg_paid", "Payment saved in Roznamcha and the bill is updated.") });
      setPay(null);
      await load();
    } catch (e) {
      const code = e instanceof ApiRequestError ? e.code : null;
      setMessage({ ok: false, text: code === "OVER_DUE" ? s.t("err_over_due", "The payment must be more than zero and not more than the amount due.") : errorText(e) });
    } finally {
      setPaying(false);
    }
  };

  const shownBill = posted ? data?.bills.find((b) => b.id === posted.billId) ?? null : existingBill;
  const statusChip = (st: BillRow["status"]) => (
    <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-extrabold ${st === "paid" ? "bg-emerald-100 text-emerald-700" : st === "part" ? "bg-amber-100 text-amber-800" : "bg-rose-100 text-rose-700"}`}>
      {st === "paid" ? s.t("st_paid", "Paid") : st === "part" ? s.t("st_part", "Part paid") : s.t("st_due", "Waiting for payment")}
    </span>
  );
  const basisUnit = (unit: string) => (basis === "cbm" ? "CBM" : unit);
  const rateLabel = `${s.t("f_rate", "Rent rate")} (${cur}) ${basis === "cbm" ? s.t("per_cbm", "per CBM") : s.t("per_piece", "per piece")} ${periodType === "monthly" ? s.t("per_month", "per month") : s.t("per_ten", "per 10 days")}`;

  const summaryStrip = (
    <div className="grid grid-cols-1 overflow-hidden rounded-xl border border-slate-300 bg-white sm:grid-cols-2 xl:grid-cols-4 dark:border-slate-700 dark:bg-slate-900">
      <div className="border-slate-200 px-4 py-2.5 sm:border-e dark:border-slate-800"><small className="block text-[11.5px] font-extrabold text-slate-500">{s.t("s_rent", "Storage rent")}</small><b className="text-lg tabular-nums">{cur} {n2(calc?.rentAmount ?? 0)}</b></div>
      <div className={`border-slate-200 px-4 py-2.5 xl:border-e dark:border-slate-800 ${includeHandling ? "" : "opacity-40"}`}><small className="block text-[11.5px] font-extrabold text-slate-500">{s.t("s_handling", "Goods in / out handling")}</small><b className="text-lg tabular-nums">{cur} {n2(includeHandling ? calc?.handlingAmount ?? 0 : 0)}</b></div>
      <div className="border-slate-200 px-4 py-2.5 sm:border-e dark:border-slate-800"><small className="block text-[11.5px] font-extrabold text-slate-500">{s.t("s_paid", "Paid")}</small><b className="text-lg tabular-nums">{cur} {n2(existingBill?.paid ?? 0)}</b></div>
      <div className="bg-indigo-900 px-4 py-2.5 text-white"><small className="block text-[11.5px] font-extrabold text-indigo-200">{s.t("s_to_pay", "Bill amount to pay")}</small><b className="text-lg tabular-nums">{cur} {n2(Math.max(0, (calc?.totalAmount ?? 0) - (existingBill?.paid ?? 0)))}</b></div>
    </div>
  );

  return (
    <div dir={s.dir} data-testid="warehouse-expenses-bill-page" className="mx-auto flex max-w-[1920px] flex-col gap-3 overflow-x-hidden p-3 sm:p-4">
      <DemoTopBar title={s.t("title", "Warehouse Expenses Bill")} icon={<Warehouse />} chips={[<span key="c">{s.t("crumb", "Daily Cash Roznamcha › Expenses bills")}</span>]}>
        <Link href="/dashboard/roznamcha" className={demoGhostBtn}>
          <ArrowLeft className={`h-3.5 w-3.5 ${s.isRtl ? "rotate-180" : ""}`} aria-hidden /><span>{s.t("back", "Back")}</span>
        </Link>
        <div className="flex flex-wrap items-center gap-1 rounded-[10px] bg-white/10 p-0.5" role="tablist">
          {([1, 2, 3] as const).map((n) => (
            <button key={n} type="button" role="tab" aria-selected={tab === n} data-testid={`whb-tab-${n}`} onClick={() => setTab(n)} className={demoTabClass(tab === n)}>
              {n} · {n === 1 ? s.t("tab_make", "Make bill") : n === 2 ? s.t("tab_print", "Bill (print)") : s.t("tab_roznamcha", "Roznamcha & payment")}
            </button>
          ))}
        </div>
        <div className="relative">
          <button type="button" aria-label={s.t("more", "More")} onClick={() => setMenuOpen((v) => !v)} className={demoGhostBtn}><MoreVertical className="h-4 w-4" aria-hidden /></button>
          {menuOpen && (
            <div className="absolute end-0 top-full z-40 mt-1.5 w-52 rounded-xl border border-slate-200 bg-white p-1.5 text-slate-900 shadow-xl dark:border-slate-700 dark:bg-slate-900">
              <button type="button" onClick={() => { setMenuOpen(false); openPrint(printData()); }} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-start text-xs font-bold hover:bg-slate-100 dark:hover:bg-slate-800"><Printer className="h-3.5 w-3.5" aria-hidden />{s.t("print", "Print")}</button>
              <button type="button" onClick={() => { setMenuOpen(false); void load(); }} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-start text-xs font-bold hover:bg-slate-100 dark:hover:bg-slate-800"><RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} aria-hidden />{s.t("refresh", "Refresh")}</button>
            </div>
          )}
        </div>
        <Link href="/dashboard/roznamcha" aria-label={s.t("close", "Close")} className={demoGhostBtn}><X className="h-4 w-4" aria-hidden /></Link>
      </DemoTopBar>

      {data && !data.warehouse.currency ? (
        <p role="alert" className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-900">{s.t("err_no_currency", "The warehouse country has no currency set. Set the country currency first.")}</p>
      ) : null}
      {data?.tableMissing ? (
        <p role="alert" className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-900">{s.t("err_migration", "The warehouse bill table is not installed yet. Ask the administrator to apply the update.")}</p>
      ) : null}
      {message ? (
        <p role="status" className={`rounded-lg border px-3 py-2 text-sm font-bold ${message.ok ? "border-emerald-300 bg-emerald-50 text-emerald-800" : "border-rose-300 bg-rose-50 text-rose-800"}`}>{message.text}</p>
      ) : null}

      <DemoCards>
        <DemoCard title={s.t("card_bill", "This bill")} sub={`${data?.warehouse.name ?? "—"} · ${periodLabel}`} color="#312e81">
          <DemoTileRow cols={3} flushTop>
            <DemoTile color="#0f172a" label={s.t("k_rent", "Rent")} value={n2(calc?.rentAmount ?? 0)} />
            <DemoTile color="#b45309" label={s.t("k_handling", "Handling")} value={n2(includeHandling ? calc?.handlingAmount ?? 0 : 0)} />
            <DemoTile color="#047857" label={`${s.t("k_total", "Total")} ${cur}`} value={n2(calc?.totalAmount ?? 0)} />
          </DemoTileRow>
        </DemoCard>
        <DemoCard title={s.t("card_goods", "Goods in this warehouse")} sub={`${s.t("on_date", "on")} ${dmy(dateTo)}`} color="#047857">
          <DemoTileRow cols={goodsByUnit.length >= 3 ? 4 : goodsByUnit.length === 2 ? 3 : 2} flushTop>
            <DemoTile color="#0f172a" label={s.t("k_lots", "Lots")} value={lotsInside} />
            {goodsByUnit.map(([u, q], i) => <DemoTile key={u} color={i % 2 ? "#7c3aed" : "#1d4ed8"} label={u} value={n0(q)} />)}
          </DemoTileRow>
        </DemoCard>
        <DemoCard title={s.t("card_bills", "Warehouse bills")} sub={s.t("card_bills_sub", "sent to Business Roznamcha")} color="#b91c1c">
          <DemoTileRow cols={3} flushTop>
            <DemoTile color="#0f172a" label={s.t("k_bills", "Bills")} value={sameCurrencyBills.length} />
            <DemoTile color="#047857" label={`${s.t("k_paid", "Paid")} ${cur}`} value={n2(billsPaid)} />
            <DemoTile color="#b91c1c" label={`${s.t("k_due", "Due")} ${cur}`} value={n2(billsDue)} />
          </DemoTileRow>
        </DemoCard>
      </DemoCards>

      {tab === 1 && (
        <>
          <section data-testid="whb-chooser" className="grid gap-2 rounded-xl border border-indigo-200 bg-indigo-50/50 p-3 dark:border-indigo-900 dark:bg-indigo-950/30">
            <div className="flex flex-wrap items-end gap-2.5">
              <b className="me-1 self-center text-sm font-extrabold text-indigo-900 dark:text-indigo-200">{s.t("pick_title", "Choose warehouse & dates")}</b>
              <label className={`${labelCls} min-w-[14rem] flex-1`}>{s.t("pick_search", "Search warehouse")}
                <span className="relative">
                  <Search className="pointer-events-none absolute start-2.5 top-2.5 h-4 w-4 text-slate-400" aria-hidden />
                  <input data-testid="whb-pick-search" className={`${inputCls} ps-8`} value={pickQuery} onChange={(e) => setPickQuery(e.target.value)} placeholder={s.t("pick_search_ph", "Name, account no. or branch…")} />
                </span>
              </label>
              <label className={labelCls}>{s.t("f_from", "From date")}<input type="date" className={inputCls} value={dateFrom} onChange={(e) => changeFrom(e.target.value)} /></label>
              <label className={labelCls}>{s.t("f_to", "To date")}<input type="date" className={inputCls} value={dateTo} min={dateFrom} onChange={(e) => setDateTo(e.target.value)} /></label>
            </div>
            <div className="text-[11.5px] font-extrabold text-slate-600 dark:text-slate-300">{s.t("pick_with_goods", "Warehouses with goods")}</div>
            <div className="flex flex-wrap gap-2" role="list">
              {(() => {
                const k = pickQuery.trim().toLowerCase();
                const list = warehouses.filter((w) => (k ? `${w.name} ${w.accountNo} ${w.branch}`.toLowerCase().includes(k) : (w.lotCount ?? 0) > 0));
                if (list.length === 0) return <span className="text-xs font-semibold text-slate-500">{s.t("pick_none", "No warehouse with goods found in your scope.")}</span>;
                return list.map((w) => (
                  <button key={w.id} type="button" role="listitem" data-testid="whb-pick-item" onClick={() => { setWarehouseId(w.id); setPosted(null); setMessage(null); setCbmOverrides({}); }}
                    className={`grid rounded-lg border px-3 py-1.5 text-start ${w.id === warehouseId ? "border-indigo-600 bg-indigo-900 text-white" : "border-slate-300 bg-white text-slate-900 hover:border-indigo-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"}`}>
                    <span className="text-[13px] font-extrabold">{w.name}</span>
                    <span className={`text-[11px] font-semibold ${w.id === warehouseId ? "text-indigo-100" : "text-slate-500"}`}><bdi dir="ltr">{w.accountNo || "—"}</bdi>{w.branch ? ` · ${w.branch}` : ""} · <bdi dir="ltr">{w.lotCount ?? 0}</bdi> {s.t("pick_lots", "lots")}</span>
                  </button>
                ));
              })()}
            </div>
          </section>
          <div className="grid grid-cols-1 gap-x-3.5 gap-y-2.5 rounded-xl border border-slate-200 bg-white p-3.5 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6 dark:border-slate-800 dark:bg-slate-900">
            <label className={labelCls}>{s.t("f_warehouse", "Warehouse (account)")}
              <select className={inputCls} value={warehouseId} onChange={(e) => { setWarehouseId(e.target.value); setPosted(null); setMessage(null); setCbmOverrides({}); }} data-testid="whb-warehouse">
                {warehouses.length === 0 ? <option value="">{s.t("no_warehouses", "No warehouses in your scope")}</option> : null}
                {warehouses.map((w) => <option key={w.id} value={w.id}>{[w.name, w.accountNo].filter(Boolean).join(" · ")}</option>)}
              </select>
            </label>
            <label className={labelCls}>{s.t("f_period", "Bill period")}
              <select className={inputCls} value={periodType} onChange={(e) => changePeriodType(e.target.value as WarehouseBillPeriodType)}>
                <option value="monthly">{s.t("period_monthly", "Monthly")}</option>
                <option value="ten_days">{s.t("period_ten", "Every 10 days")}</option>
              </select>
            </label>
            <label className={labelCls}>{s.t("f_basis", "Charge by")}
              <select className={inputCls} value={basis} onChange={(e) => setBasis(e.target.value as WarehouseBillBasis)}>
                <option value="piece">{s.t("basis_piece", "Carton / Bag (per piece)")}</option>
                <option value="cbm">CBM</option>
              </select>
            </label>
            <label className={labelCls}>{rateLabel}<input type="number" min={0} step="0.01" className={inputCls} value={rate} onChange={(e) => setRate(Number(e.target.value) || 0)} data-testid="whb-rate" /></label>
            <label className={labelCls}>{s.t("f_kind", "Warehouse type (print template)")}
              <select className={inputCls} value={kind} onChange={(e) => setKind(e.target.value as WarehouseBillKind)}>
                <option value="cold">{s.t("kind_cold", "Cold store")}</option>
                <option value="dry">{s.t("kind_dry", "General (dry) warehouse")}</option>
              </select>
            </label>
            <div className={`${labelCls} sm:col-span-2`}>{s.t("f_dr", "DR — charge this bill to (account)")}
              <SearchableSelect value={debitLedgerId} onChange={setDebitLedgerId} options={ledgerOptions} placeholder={s.t("f_dr_ph", "Search & select account...")} className="w-full" />
            </div>
            <label className={labelCls}>{s.t("f_cr", "CR — warehouse own account")}<input className={`${inputCls} bg-slate-50`} readOnly value={crLabel || s.t("no_own_account", "Not linked")} /></label>
            <label className={labelCls}>{s.t("f_bill_no", "Bill no.")}<input className={`${inputCls} bg-slate-50 font-mono`} readOnly value={existingBill?.billNo ?? posted?.billNo ?? s.t("bill_no_auto", "(auto)")} /></label>
            <label className={labelCls}>{s.t("f_bill_date", "Bill date")}<input type="date" className={inputCls} value={billDate} onChange={(e) => setBillDate(e.target.value)} /></label>
            {kind === "cold" ? (
              <>
                <label className={labelCls}>{s.t("f_chamber", "Chamber (optional)")}<input className={inputCls} value={chamber} onChange={(e) => setChamber(e.target.value)} /></label>
                <label className={labelCls}>{s.t("f_temperature", "Temperature (optional)")}<input className={inputCls} value={temperature} onChange={(e) => setTemperature(e.target.value)} /></label>
                <label className={labelCls}>{s.t("f_humidity", "Humidity (optional)")}<input className={inputCls} value={humidity} onChange={(e) => setHumidity(e.target.value)} /></label>
              </>
            ) : (
              <>
                <label className={labelCls}>{s.t("f_store_bay", "Store / bay (optional)")}<input className={inputCls} value={storeBay} onChange={(e) => setStoreBay(e.target.value)} /></label>
                <label className={labelCls}>{s.t("f_insurance", "Insurance (optional)")}<input className={inputCls} value={insuranceNote} onChange={(e) => setInsuranceNote(e.target.value)} /></label>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-extrabold dark:border-slate-800 dark:bg-slate-900">
            <span>{s.t("add_to_bill", "Add to this bill:")}</span>
            <label className="inline-flex items-center gap-2"><input type="checkbox" className="h-4 w-4" checked={includeHandling} onChange={(e) => setIncludeHandling(e.target.checked)} />{s.t("opt_handling", "Loading / unloading expenses (goods in & out)")}</label>
            <label className="inline-flex items-center gap-2"><input type="checkbox" className="h-4 w-4" checked={includeStock} onChange={(e) => setIncludeStock(e.target.checked)} />{s.t("opt_stock", "Stock statement (opening · in · out · closing)")}</label>
            {includeHandling ? (
              <>
                <label className="inline-flex items-center gap-2">{s.t("in_rate", "In rate")}<input type="number" min={0} step="0.01" className={`${inputCls} w-24`} value={handlingInRate} onChange={(e) => setHandlingInRate(Number(e.target.value) || 0)} /></label>
                <label className="inline-flex items-center gap-2">{s.t("out_rate", "Out rate")}<input type="number" min={0} step="0.01" className={`${inputCls} w-24`} value={handlingOutRate} onChange={(e) => setHandlingOutRate(Number(e.target.value) || 0)} /></label>
              </>
            ) : null}
          </div>

          <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[12.5px] leading-relaxed text-slate-700 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-100">
            <b>{s.t("how_title", "How rent is worked out:")}</b> {s.t("how_text", "every lot is charged only for the days it was really inside the warehouse in this period — from the date the goods came in until the date they went out. When part of a lot is sold, the days after that are charged on the smaller quantity. Rent = quantity × rate × days ÷ period days. Goods that left before the period starts are not billed.")} <bdi dir="ltr">({s.t("period_days", "period days")}: {calc?.periodDays ?? "—"})</bdi>
            {basis === "cbm" ? <> <b>{s.t("cbm_note", "The goods data has no CBM: type the CBM of one unit for each lot in the table below.")}</b></> : null}
          </p>

          {loading ? <div className="flex items-center gap-2 p-4 text-sm font-semibold text-slate-500"><Loader2 className="h-4 w-4 animate-spin" aria-hidden />{s.t("loading", "Loading...")}</div> : null}
          {!calc && data && !loading ? <p role="alert" className="text-sm font-bold text-rose-700">{s.t("err_period", "To date must be on or after From date.")}</p> : null}

          {calc ? (
            <>
              <DemoTablePanel>
                <DemoListBar title={`1 · ${s.t("t_rent", "Storage rent")} — ${periodLabel}`} suffix={s.t("t_rent_hint", "one line for each stretch of days a lot stayed with the same quantity")} />
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse">
                    <thead><tr>
                      <th className={th}>#</th><th className={th}>{s.t("th_lot", "Lot")}</th><th className={th}>{s.t("th_goods", "Goods")}<span className={sub}>{s.t("th_goods_sub", "Size · Brand · Origin")}</span></th>
                      <th className={th}>{s.t("th_came_in_by", "Came in by")}</th><th className={th}>{s.t("th_from", "From")}</th><th className={th}>{s.t("th_to_out", "To (out)")}</th>
                      <th className={thN}>{s.t("th_days", "Days")}</th><th className={thN}>{s.t("th_qty_store", "Qty in store")}</th>
                      <th className={thN}>CBM{basis === "cbm" ? <span className={sub}>{s.t("th_cbm_unit", "CBM per unit")}</span> : null}</th>
                      <th className={thN}>{s.t("th_rate", "Rate")} ({cur})</th><th className={thN}>{s.t("th_rent", "Rent")} ({cur})</th>
                    </tr></thead>
                    <tbody>
                      {calc.rentLines.length === 0 ? <tr><td className={`${td} text-center text-slate-500`} colSpan={11}>{s.t("empty", "No goods in this warehouse in this period.")}</td></tr> : null}
                      {calc.rentLines.map((l, i) => {
                        const showCbmInput = basis === "cbm" && calc.rentLines.findIndex((x) => x.lotId === l.lotId) === i && !data?.lots.find((x) => x.lotId === l.lotId)?.cbmPerUnit;
                        return (
                          <tr key={`${l.lotId}-${l.from}`}>
                            <td className={td}>{i + 1}</td>
                            <td className={`${td} whitespace-nowrap font-mono font-bold text-blue-700`}><bdi dir="ltr">{l.lotRef}</bdi></td>
                            <td className={`${td} whitespace-nowrap`}><b>{l.goodsName}</b>{l.detail ? <span className={sub}>{l.detail}</span> : null}</td>
                            <td className={`${td} whitespace-nowrap font-mono text-violet-700`}><bdi dir="ltr">{l.purchaseBillNo || "—"}</bdi>{l.firstInDate ? <span className={sub}>{s.t("came_in", "came in")} <bdi dir="ltr">{dmy(l.firstInDate)}</bdi></span> : null}</td>
                            <td className={`${td} whitespace-nowrap`}><bdi dir="ltr">{dmy(l.from)}</bdi></td>
                            <td className={`${td} whitespace-nowrap`}>{l.to ? <bdi dir="ltr">{dmy(l.to)}</bdi> : s.t("still_in", "still in")}</td>
                            <td className={`${tdN} font-bold`}>{l.days}</td>
                            <td className={`${tdN} whitespace-nowrap`}><b>{n0(l.qty)}</b> {l.unit}</td>
                            <td className={`${tdN} whitespace-nowrap`}>
                              {showCbmInput ? (
                                <input type="number" min={0} step="0.001" aria-label={s.t("th_cbm_unit", "CBM per unit")} className={`${inputCls} h-8 w-24`} value={cbmOverrides[l.lotId] ?? ""}
                                  onChange={(e) => setCbmOverrides((p) => ({ ...p, [l.lotId]: Number(e.target.value) || 0 }))} />
                              ) : null}
                              <span className="block">{l.cbm == null ? "—" : n0(l.cbm)}</span>
                            </td>
                            <td className={`${tdN} whitespace-nowrap`}>{n2(l.rate)} / {basisUnit(l.unit)}</td>
                            <td className={`${tdN} font-bold`}>{n2(l.amount)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </DemoTablePanel>

              {includeHandling ? (
                <DemoTablePanel>
                  <DemoListBar title={`2 · ${s.t("t_handling", "Loading / unloading expenses")}`} suffix={s.t("t_handling_hint", "goods in and goods out of this warehouse in the period")} />
                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse">
                      <thead><tr><th className={th}>#</th><th className={th}>{s.t("th_date", "Date")}</th><th className={th}>{s.t("th_entry", "Entry")}</th><th className={th}>{s.t("th_work", "Work")}</th><th className={th}>{s.t("th_lot", "Lot")}</th><th className={thN}>{s.t("th_qty", "Qty")}</th><th className={thN}>{s.t("th_rate", "Rate")} ({cur})</th><th className={thN}>{s.t("th_amount", "Amount")} ({cur})</th></tr></thead>
                      <tbody>
                        {calc.handlingLines.length === 0 ? <tr><td className={`${td} text-center text-slate-500`} colSpan={8}>{s.t("empty_moves", "No goods in or out in this period.")}</td></tr> : null}
                        {calc.handlingLines.map((l, i) => (
                          <tr key={`${l.lotId}-${l.date}-${i}`}>
                            <td className={td}>{i + 1}</td>
                            <td className={`${td} whitespace-nowrap`}><bdi dir="ltr">{dmy(l.date)}</bdi></td>
                            <td className={`${td} whitespace-nowrap font-mono font-bold text-violet-700`}><bdi dir="ltr">{l.entryNo || "—"}</bdi></td>
                            <td className={`${td} font-extrabold ${l.direction === "in" ? "text-emerald-700" : "text-rose-700"}`}>{l.direction === "in" ? s.t("work_in", "Goods in (unloading)") : s.t("work_out", "Goods out (loading)")}</td>
                            <td className={`${td} whitespace-nowrap`}><b className="font-mono text-blue-700"><bdi dir="ltr">{l.lotRef}</bdi></b><span className={sub}>{l.goodsName}</span></td>
                            <td className={`${tdN} whitespace-nowrap`}><b>{n0(basis === "cbm" ? l.units : l.qty)}</b> {basisUnit(l.unit)}</td>
                            <td className={tdN}>{n2(l.rate)}</td>
                            <td className={`${tdN} font-bold`}>{n2(l.amount)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </DemoTablePanel>
              ) : null}

              {includeStock ? (
                <DemoTablePanel>
                  <DemoListBar title={`${includeHandling ? 3 : 2} · ${s.t("t_stock", "Stock statement")} — ${data?.warehouse.name ?? ""}`} suffix={s.t("t_stock_hint", "what the warehouse is holding for us")} />
                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse">
                      <thead><tr><th className={th}>{s.t("th_lot", "Lot")}</th><th className={th}>{s.t("th_goods", "Goods")}<span className={sub}>{s.t("th_goods_sub", "Size · Brand · Origin")}</span></th><th className={th}>{s.t("th_unit", "Unit")}</th><th className={thN}>{s.t("th_opening", "Opening")} <bdi dir="ltr">{dmy(dateFrom)}</bdi></th><th className={thN}>{s.t("th_in", "In")}</th><th className={thN}>{s.t("th_out", "Out (sold / sent)")}</th><th className={thN}>{s.t("th_closing", "Closing")} <bdi dir="ltr">{dmy(dateTo)}</bdi></th><th className={thN}>{s.t("th_closing_cbm", "Closing CBM")}</th></tr></thead>
                      <tbody>
                        {calc.stockLines.length === 0 ? <tr><td className={`${td} text-center text-slate-500`} colSpan={8}>{s.t("empty", "No goods in this warehouse in this period.")}</td></tr> : null}
                        {calc.stockLines.map((l) => (
                          <tr key={l.lotId}>
                            <td className={`${td} whitespace-nowrap font-mono font-bold text-blue-700`}><bdi dir="ltr">{l.lotRef}</bdi></td>
                            <td className={`${td} whitespace-nowrap`}><b>{l.goodsName}</b>{l.detail ? <span className={sub}>{l.detail}</span> : null}</td>
                            <td className={td}>{l.unit}</td>
                            <td className={tdN}>{n0(l.opening)}</td>
                            <td className={`${tdN} font-extrabold text-emerald-700`}>{l.qtyIn ? `+${n0(l.qtyIn)}` : "—"}</td>
                            <td className={`${tdN} font-extrabold text-rose-700`}>{l.qtyOut ? `−${n0(l.qtyOut)}` : "—"}</td>
                            <td className={`${tdN} text-[14px] font-extrabold`}>{n0(l.closing)}</td>
                            <td className={tdN}>{l.closingCbm == null ? "—" : n0(l.closingCbm)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </DemoTablePanel>
              ) : null}
            </>
          ) : null}

          {summaryStrip}
          <div className="flex flex-wrap justify-end gap-2.5">
            <button type="button" onClick={() => setTab(2)} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-indigo-200 bg-white px-4 text-sm font-extrabold text-indigo-900"><Eye className="h-4 w-4" aria-hidden />{s.t("btn_preview", "Preview bill")}</button>
            {blocker && blocker !== "ALREADY_POSTED" ? (
              <p role="note" data-testid="whb-blocker" className="me-auto inline-flex items-center gap-1.5 self-center text-[12.5px] font-bold text-amber-800 dark:text-amber-200">
                <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden />{blockerText(blocker)}
              </p>
            ) : null}
            <button type="button" data-testid="whb-make" disabled={saving || blocker === "ALREADY_POSTED"} onClick={() => void makeBill()}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-700 px-4 text-sm font-extrabold text-white disabled:opacity-50">
              {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <CheckCircle2 className="h-4 w-4" aria-hidden />}
              {existingBill?.roznamchaEntryId ? s.t("btn_made", "Bill already made for this period") : s.t("btn_make", "Make bill & send to Roznamcha")}
            </button>
          </div>
        </>
      )}

      {tab === 2 && (
        <div className="grid gap-3">
          <div className="flex flex-wrap justify-end gap-2.5">
            <button type="button" onClick={() => setTab(1)} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-indigo-200 bg-white px-4 text-sm font-extrabold text-indigo-900"><ArrowLeft className={`h-4 w-4 ${s.isRtl ? "rotate-180" : ""}`} aria-hidden />{s.t("btn_back_bill", "Back to bill")}</button>
            <button type="button" onClick={() => openPrint(printData())} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-indigo-200 bg-white px-4 text-sm font-extrabold text-indigo-900"><Printer className="h-4 w-4" aria-hidden />{s.t("print", "Print")}</button>
            <button type="button" onClick={() => openPrint(printData())} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-indigo-200 bg-white px-4 text-sm font-extrabold text-indigo-900"><FileDown className="h-4 w-4" aria-hidden />PDF</button>
            <button type="button" data-testid="whb-tpl-edit" onClick={() => setTplOpen((v) => !v)} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-indigo-200 bg-white px-4 text-sm font-extrabold text-indigo-900"><FileCode2 className="h-4 w-4" aria-hidden />{s.t("tpl_edit", "Edit bill template")}</button>
          </div>
          {tplOpen ? (
            <div className="grid gap-2 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
              <div className="text-xs font-extrabold text-slate-600 dark:text-slate-300">{kind === "cold" ? s.t("kind_cold", "Cold store") : s.t("kind_dry", "General (dry) warehouse")} · {s.t("tpl_placeholders", "Placeholders")}: <bdi dir="ltr" className="font-mono font-medium">{WAREHOUSE_BILL_TEMPLATE_PLACEHOLDERS.join(" ")}</bdi></div>
              <textarea dir="ltr" value={tplDraft} onChange={(e) => setTplDraft(e.target.value)} className="min-h-[320px] rounded-lg border border-slate-300 bg-white p-2.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950" />
              <div className="flex flex-wrap justify-end gap-2">
                <button type="button" disabled={tplSaving} onClick={() => void saveTemplate(true)} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 text-sm font-extrabold disabled:opacity-50"><RotateCcw className="h-4 w-4" aria-hidden />{s.t("tpl_reset", "Reset to default")}</button>
                <button type="button" disabled={tplSaving} onClick={() => void saveTemplate(false)} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-indigo-900 px-4 text-sm font-extrabold text-white disabled:opacity-50"><Save className="h-4 w-4" aria-hidden />{s.t("tpl_save", "Save template")}</button>
              </div>
            </div>
          ) : null}
          {printData() ? (
            <iframe title={s.t("tab_print", "Bill (print)")} srcDoc={html(printData()!)} className="mx-auto h-[1400px] w-full max-w-[1100px] rounded-md border border-slate-300 bg-white"
              onLoad={(e) => { const doc = e.currentTarget.contentDocument; if (doc) e.currentTarget.style.height = `${doc.documentElement.scrollHeight + 24}px`; }} />
          ) : <p className="text-sm font-semibold text-slate-500">{s.t("loading", "Loading...")}</p>}
        </div>
      )}

      {tab === 3 && (
        <div className="grid gap-3">
          <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[12.5px] leading-relaxed text-slate-700 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-100">
            {s.t("roz_how", "When you press Make bill, the bill is transferred to Business Roznamcha as a Warehouse Expenses Bill with its number. DR = the account chosen on the bill, CR = the warehouse own account. The bill then shows below as due; press Pay to pay it from cash or bank (DR = warehouse account, CR = the account paid from).")}
          </p>
          <DemoTablePanel>
            <DemoListBar title={s.t("roz_entry_title", "Business Roznamcha — entry made by this bill")} suffix={shownBill ? `${dmy(shownBill.billDate)} · ${data?.warehouse.branch ?? ""}` : undefined} />
            <div className="overflow-x-auto">
              <table className="w-full border-collapse">
                <thead><tr><th className={th}>{s.t("th_date", "Date")}</th><th className={th}>{s.t("th_invoice_name", "Invoice name")}</th><th className={th}>{s.t("th_invoice_no", "Invoice no.")}</th><th className={th}>{s.t("th_account", "Account")}</th><th className={th}>{s.t("th_details", "Details")}</th><th className={thN}>DR ({cur})</th><th className={thN}>CR ({cur})</th></tr></thead>
                <tbody>
                  {!shownBill?.roznamchaEntryId ? (
                    <tr><td className={`${td} text-center text-slate-500`} colSpan={7}>{s.t("roz_none", "No entry yet — press Make bill on tab 1.")}</td></tr>
                  ) : (
                    <>
                      <tr>
                        <td className={`${td} whitespace-nowrap`}><bdi dir="ltr">{dmy(shownBill.billDate)}</bdi></td>
                        <td className={`${td} font-bold`}>{s.t("invoice_type", "Warehouse Expenses Bill")}</td>
                        <td className={`${td} whitespace-nowrap font-mono font-bold text-violet-700`}><bdi dir="ltr">{shownBill.billNo}</bdi></td>
                        <td className={`${td} whitespace-nowrap font-bold`}>{drLabel || "—"}</td>
                        <td className={td}>{s.t("roz_details", "Warehouse rent + handling")} · {data?.warehouse.name} · <bdi dir="ltr">{dmy(shownBill.dateFrom)} – {dmy(shownBill.dateTo)}</bdi></td>
                        <td className={`${tdN} font-bold`}>{n2(shownBill.totalAmount)}</td><td className={tdN}>—</td>
                      </tr>
                      <tr>
                        <td className={`${td} whitespace-nowrap`}><bdi dir="ltr">{dmy(shownBill.billDate)}</bdi></td>
                        <td className={`${td} font-bold`}>{s.t("invoice_type", "Warehouse Expenses Bill")}</td>
                        <td className={`${td} whitespace-nowrap font-mono font-bold text-violet-700`}><bdi dir="ltr">{shownBill.billNo}</bdi></td>
                        <td className={`${td} whitespace-nowrap font-bold`}>{crLabel}</td>
                        <td className={td}>{s.t("roz_payable", "Warehouse bill payable")}</td>
                        <td className={tdN}>—</td><td className={`${tdN} font-bold`}>{n2(shownBill.totalAmount)}</td>
                      </tr>
                    </>
                  )}
                </tbody>
              </table>
            </div>
          </DemoTablePanel>
          <DemoTablePanel>
            <DemoListBar title={s.t("bills_title", "Warehouse bills — paid and due")} suffix={crLabel || undefined} count={data?.bills.length ?? 0} />
            <div className="overflow-x-auto">
              <table className="w-full border-collapse">
                <thead><tr><th className={th}>{s.t("th_bill_no", "Bill no.")}</th><th className={th}>{s.t("f_bill_date", "Bill date")}</th><th className={th}>{s.t("f_period", "Bill period")}</th><th className={th}>{s.t("th_type", "Type")}</th><th className={thN}>{s.t("th_bill_amount", "Bill amount")}</th><th className={thN}>{s.t("k_paid", "Paid")}</th><th className={thN}>{s.t("k_due", "Due")}</th><th className={th}>{s.t("th_status", "Status")}</th><th className={th}>{s.t("th_action", "Action")}</th></tr></thead>
                <tbody>
                  {(data?.bills.length ?? 0) === 0 ? <tr><td className={`${td} text-center text-slate-500`} colSpan={9}>{s.t("bills_empty", "No warehouse bills yet.")}</td></tr> : null}
                  {data?.bills.map((b) => (
                    <tr key={b.id}>
                      <td className={`${td} whitespace-nowrap font-mono font-bold text-violet-700`}><bdi dir="ltr">{b.billNo}</bdi></td>
                      <td className={`${td} whitespace-nowrap`}><bdi dir="ltr">{dmy(b.billDate)}</bdi></td>
                      <td className={`${td} whitespace-nowrap`}><bdi dir="ltr">{dmy(b.dateFrom)} – {dmy(b.dateTo)}</bdi></td>
                      <td className={td}>{b.periodType === "monthly" ? s.t("period_monthly", "Monthly") : s.t("period_ten", "Every 10 days")}</td>
                      <td className={`${tdN} font-bold`}>{b.currency} {n2(b.totalAmount)}</td>
                      <td className={tdN}>{n2(b.paid)}</td>
                      <td className={`${tdN} font-bold ${b.due > 0 ? "text-rose-700" : ""}`}>{n2(b.due)}</td>
                      <td className={td}>{statusChip(b.status)}</td>
                      <td className={`${td} whitespace-nowrap`}>
                        <span className="inline-flex flex-wrap gap-1.5">
                          <button type="button" onClick={() => void viewSaved(b)} className="inline-flex h-8 items-center gap-1 rounded-lg border border-indigo-200 bg-white px-2.5 text-xs font-extrabold text-indigo-900"><Eye className="h-3.5 w-3.5" aria-hidden />{s.t("btn_view", "View")}</button>
                          {b.due > 0 && b.roznamchaEntryId ? (
                            <button type="button" data-testid="whb-pay" onClick={() => openPay(b)} className="inline-flex h-8 items-center gap-1 rounded-lg bg-emerald-700 px-2.5 text-xs font-extrabold text-white"><CreditCard className="h-3.5 w-3.5" aria-hidden />{s.t("btn_pay", "Pay")}</button>
                          ) : null}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </DemoTablePanel>
        </div>
      )}
      {pay ? (
        <div role="dialog" aria-modal="true" aria-label={s.t("pay_title", "Pay warehouse expenses bill")} className="fixed inset-0 z-50 grid place-items-center bg-slate-900/50 p-3">
          <div className="grid w-full max-w-lg gap-3 rounded-2xl bg-white p-4 shadow-2xl dark:bg-slate-900">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="m-0 text-base font-extrabold">{s.t("pay_title", "Pay warehouse expenses bill")}</h2>
                <p className="m-0 text-xs font-semibold text-slate-500"><bdi dir="ltr" className="font-mono">{pay.bill.billNo}</bdi> · {data?.warehouse.name} · {s.t("k_due", "Due")} {pay.bill.currency} {n2(pay.bill.due)}</p>
              </div>
              <button type="button" aria-label={s.t("close", "Close")} onClick={() => setPay(null)} className="rounded-lg p-1 hover:bg-slate-100"><X className="h-4 w-4" aria-hidden /></button>
            </div>
            <div className="grid gap-1 rounded-lg border border-blue-100 bg-blue-50/60 p-2.5 text-xs font-bold">
              <span className="text-blue-700">DR · {s.t("pay_dr", "Warehouse own account")}</span>
              <span className="text-sm text-slate-900">{crLabel || "—"}</span>
            </div>
            <div className={`${labelCls} rounded-lg border border-emerald-100 bg-emerald-50/60 p-2.5`}>
              <span className="text-emerald-700">CR · {s.t("pay_cr", "Paid from (cash / bank account)")}</span>
              <SearchableSelect value={pay.ledgerId} onChange={(v) => setPay((p) => (p ? { ...p, ledgerId: v } : p))} options={ledgerOptions} placeholder={s.t("f_dr_ph", "Search & select account...")} className="w-full" />
            </div>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <label className={labelCls}>{s.t("pay_amount", "Amount")} ({pay.bill.currency})<input type="number" min={0} step="0.01" max={pay.bill.due} className={inputCls} value={pay.amount} onChange={(e) => setPay((p) => (p ? { ...p, amount: Number(e.target.value) || 0 } : p))} /></label>
              <label className={labelCls}>{s.t("pay_date", "Payment date")}<input type="date" className={inputCls} value={pay.date} onChange={(e) => setPay((p) => (p ? { ...p, date: e.target.value } : p))} /></label>
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" onClick={() => setPay(null)} className="inline-flex h-9 items-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-extrabold">{s.t("cancel", "Cancel")}</button>
              <button type="button" data-testid="whb-pay-save" disabled={paying} onClick={() => void submitPay()} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-700 px-4 text-sm font-extrabold text-white disabled:opacity-50">
                {paying ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <CheckCircle2 className="h-4 w-4" aria-hidden />}{s.t("pay_save", "Save payment")}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
