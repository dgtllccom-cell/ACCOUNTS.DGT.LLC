"use client";

/* eslint-disable @typescript-eslint/no-explicit-any -- DB rows from postgres.js are untyped */

/**
 * Daily Cash Roznamcha → Warehouse Expenses Bill (owner design 27-Dec-2026).
 * Main screen = the REGISTER of warehouse bills (one thin top bar: Back → title → role chip → search → + New → ⋮ → ✕, 3 cards
 * with this page's own data, full-grid table: one serial + date, all four serials on hover).
 * "+ New" opens a medium centred modal: warehouse account, bill mode, from–to, charge by, rate, handling rates, DR account,
 * CR = warehouse own account (read-only), bill date, details, and the computed amount → Save = make the bill and transfer it to
 * Business Roznamcha as a "Warehouse Expenses Bill" (DR chosen account / CR warehouse own ledger). Clicking a bill opens the
 * full A4 bill (cold / dry document template). Pay stays on the row (DR warehouse ledger / CR cash-bank).
 * Every amount is in the warehouse country's own currency (never converted).
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertTriangle, CheckCircle2, CreditCard, Eye, FileCode2, Loader2, MoreVertical, Plus, RefreshCw, RotateCcw, Save, Warehouse, X } from "lucide-react";
import { newUuid } from "@/lib/client/new-uuid";
import { DemoTopBar, DemoCards, DemoCard, DemoTileRow, DemoTile, DemoTablePanel, DemoListBar, demoGhostBtn, demoNewBtn, type DemoLevel } from "@/components/design/demo-kit";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { apiFetch, apiGet, apiPost, ApiRequestError } from "@/lib/api/client";
import type { SupportedLanguage } from "@/lib/i18n/languages";
import {
  calculateWarehouseBill,
  defaultWarehouseBillPeriod,
  isIsoDate,
  sumWarehouseBillsByCurrency,
  warehouseBillMakeBlocker,
  type WarehouseBillBasis,
  type WarehouseBillBlocker,
  type WarehouseBillKind,
  type WarehouseBillLot,
  type WarehouseBillMovement,
  type WarehouseBillPeriodType,
  type WarehouseBillResult,
} from "@/lib/stock/warehouse-bill";
import { dmy, WAREHOUSE_BILL_TEMPLATE_PLACEHOLDERS, type WarehouseBillPrintData } from "@/lib/reports/warehouse-bill-print";
import { forgetWarehouseBillTemplate, loadWarehouseBillTemplate, openSavedWarehouseBill, openWarehouseBillPrint } from "./warehouse-bill-open";

type WarehouseOption = { id: string; name: string; type: string; accountNo: string; accountName: string; branch: string; lotCount?: number };
type RegisterBill = {
  id: string; billNo: string; billDate: string; dateFrom: string; dateTo: string; periodType: WarehouseBillPeriodType; basis: WarehouseBillBasis;
  kind: WarehouseBillKind; rate: number; currency: string; rentAmount: number; handlingAmount: number; totalAmount: number;
  warehouseId: string; warehouseName: string; debitLabel: string; creditLabel: string; roznamchaEntryId: string | null; entryNo: string | null;
  lotRefs: string[]; serials: { global: string | null; country: string | null; branch: string | null; entry: string | null };
  paid: number; due: number; status: "paid" | "part" | "due";
};
type BillRow = { id: string; billNo: string; dateFrom: string; dateTo: string; roznamchaEntryId: string | null; paid: number; due: number };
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
const today = () => new Date().toISOString().slice(0, 10);

const inputCls = "h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-sm font-semibold text-slate-900 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100";
const labelCls = "grid gap-1 text-xs font-extrabold text-slate-600 dark:text-slate-300";
const th = "border border-slate-300 bg-indigo-50 px-2 py-1.5 text-start text-[11.5px] font-extrabold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200";
const thN = `${th} text-end`;
const td = "border border-slate-300 px-2 py-1.5 align-top text-[12.5px] dark:border-slate-700";
const tdN = `${td} text-end tabular-nums`;

export function WarehouseExpensesBillView({ lang: langProp, role }: { lang?: string; role?: string | null }) {
  const s = useErpScreen("whb", langProp);
  const lang = s.lang as SupportedLanguage;
  const router = useRouter();
  const search = useSearchParams();
  const level: DemoLevel = role === "super_admin" ? "super" : role === "country_admin" ? "country" : "branch";

  /* ---------------- register ---------------- */
  const [register, setRegister] = useState<RegisterBill[]>([]);
  const [registerLoading, setRegisterLoading] = useState(false);
  const [tableMissing, setTableMissing] = useState(false);
  const [q, setQ] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [opening, setOpening] = useState<string | null>(null);

  const loadRegister = useCallback(async () => {
    setRegisterLoading(true);
    try {
      const r = await apiGet<{ bills: RegisterBill[]; tableMissing?: boolean }>("/api/erp/stock/warehouse-bill?view=register");
      setRegister(r.bills ?? []); setTableMissing(Boolean(r.tableMissing));
    } catch {
      setRegister([]);
      setMessage({ ok: false, text: s.t("err_load_register", "Could not load the warehouse bills. Refresh the page or try again.") });
    } finally {
      setRegisterLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { void loadRegister(); }, [loadRegister]);

  const shown = useMemo(() => {
    const k = q.trim().toLowerCase();
    if (!k) return register;
    return register.filter((b) => [b.billNo, b.warehouseName, b.debitLabel, b.creditLabel, b.entryNo, b.lotRefs.join(" "), b.serials.global, b.serials.country, b.serials.branch, b.serials.entry]
      .filter(Boolean).join(" ").toLowerCase().includes(k));
  }, [register, q]);
  const totals = useMemo(() => sumWarehouseBillsByCurrency(register), [register]);
  const t0 = totals[0] ?? { currency: "", total: 0, paid: 0, due: 0, count: 0 };
  const thisMonth = today().slice(0, 7);
  const monthCount = register.filter((b) => (b.billDate || "").startsWith(thisMonth)).length;
  const warehouseCount = new Set(register.map((b) => b.warehouseId)).size;
  const transferred = register.filter((b) => b.roznamchaEntryId).length;

  /* ---------------- new bill (modal) ---------------- */
  const qWarehouse = search.get("warehouseId") ?? "";
  const [newOpen, setNewOpen] = useState(Boolean(qWarehouse));
  const [warehouses, setWarehouses] = useState<WarehouseOption[]>([]);
  const [warehouseId, setWarehouseId] = useState<string>(qWarehouse);
  const [periodType, setPeriodType] = useState<WarehouseBillPeriodType>("monthly");
  const initial = defaultWarehouseBillPeriod("monthly", today());
  const qFrom = search.get("dateFrom") ?? "";
  const qTo = search.get("dateTo") ?? "";
  const startFrom = isIsoDate(qFrom) ? qFrom : initial.dateFrom;
  const startTo = isIsoDate(qTo) && qTo >= startFrom ? qTo : isIsoDate(qFrom) ? defaultWarehouseBillPeriod("monthly", qFrom).dateTo : initial.dateTo;
  const [dateFrom, setDateFrom] = useState(startFrom);
  const [dateTo, setDateTo] = useState(startTo);
  const [billDate, setBillDate] = useState(startTo);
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
  const [formMsg, setFormMsg] = useState<string | null>(null);

  useEffect(() => {
    apiGet<{ warehouses: WarehouseOption[] }>("/api/erp/stock/warehouse-bill").then((r) => {
      setWarehouses(r.warehouses ?? []);
      // a warehouse with goods first (the list comes goods-first), never an empty one by alphabet
      if (!warehouseId && r.warehouses?.[0]) setWarehouseId((r.warehouses.find((w) => (w.lotCount ?? 0) > 0) ?? r.warehouses[0]).id);
    }).catch(() => setWarehouses([]));
    import("@/features/reports/ledger-report/ledger-report-api").then(({ listLedgerReportLedgers }) =>
      listLedgerReportLedgers({ reportScope: "super_admin", limit: 2000 }).then((r) => setLedgers((r.ledgers ?? []) as LedgerOption[])).catch(() => setLedgers([])));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const load = useCallback(async () => {
    if (!warehouseId || !newOpen) return;
    setLoading(true);
    try {
      setData(await apiGet<BillData>(`/api/erp/stock/warehouse-bill?warehouseId=${encodeURIComponent(warehouseId)}&dateTo=${encodeURIComponent(dateTo)}`));
    } catch {
      setData(null);
      setFormMsg(s.t("err_load", "Could not load this warehouse's bill data. Refresh the page or try again."));
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [warehouseId, dateTo, newOpen]);
  useEffect(() => { void load(); }, [load]);

  const changePeriodType = (p: WarehouseBillPeriodType) => {
    setPeriodType(p);
    const next = defaultWarehouseBillPeriod(p, dateFrom);
    setDateFrom(next.dateFrom); setDateTo(next.dateTo); setBillDate(next.dateTo);
  };
  const changeFrom = (v: string) => {
    setDateFrom(v);
    if (isIsoDate(v)) { const next = defaultWarehouseBillPeriod(periodType, v); if (periodType === "ten_days") { setDateTo(next.dateTo); setBillDate(next.dateTo); } }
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
  const ledgerOptionsFor = (currency: string, countryId: string | null | undefined, exclude?: string | null) => ledgers
    // same country and same currency only: a warehouse bill is never posted in another currency
    .filter((l) => l.ledgerId !== exclude && (!countryId || !l.countryId || l.countryId === countryId)
      && (!l.ledgerCurrency || !currency || l.ledgerCurrency.toUpperCase() === currency.toUpperCase()))
    .map((l) => ({ value: l.ledgerId, label: ledgerLabel(l) }));
  const ledgerOptions = useMemo(() => ledgerOptionsFor(cur, data?.warehouse.countryId, data?.ownLedger?.id), [ledgers, data, cur]); // eslint-disable-line react-hooks/exhaustive-deps
  const drLabel = ledgerLabel(ledgers.find((l) => l.ledgerId === debitLedgerId));
  const crLabel = data?.ownLedger ? `${data.ownLedger.name}${data.warehouse.accountNo ? ` · ${data.warehouse.accountNo}` : ""}` : "";
  const existingBill = data?.bills.find((b) => b.dateFrom === dateFrom && b.dateTo === dateTo) ?? null;
  const warehouseOptions = useMemo(() => warehouses.map((w) => ({ value: w.id, label: [w.name, w.accountNo, w.branch, (w.lotCount ?? 0) > 0 ? `${w.lotCount} ${s.t("pick_lots", "lots")}` : ""].filter(Boolean).join(" · ") })), [warehouses]); // eslint-disable-line react-hooks/exhaustive-deps

  const printData = (): WarehouseBillPrintData | null => {
    if (!data || !calc) return null;
    return {
      kind, companyName: data.warehouse.companyName, companyLogo: data.warehouse.companyLogo,
      branchLine: [data.warehouse.branch, data.warehouse.country].filter(Boolean).join(" · "),
      billNo: existingBill?.billNo ?? s.t("bill_no_auto", "(auto)"), billDate,
      warehouseName: data.warehouse.name, warehouseAccountNo: data.warehouse.accountNo, dateFrom, dateTo, periodType, basis, rate, currency: cur,
      debitAccount: drLabel, creditAccount: crLabel, chamber, temperature, humidity, storeBay, insuranceNote, includeHandling, includeStock,
      rentLines: calc.rentLines, handlingLines: calc.handlingLines, stockLines: calc.stockLines, rentAmount: calc.rentAmount,
      handlingAmount: calc.handlingAmount, paidAmount: existingBill?.paid ?? 0, totalAmount: calc.totalAmount,
    };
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

  const makeBill = async () => {
    setFormMsg(null);
    if (!data || !calc) return;
    if (blocker) { setFormMsg(blockerText(blocker)); return; }
    setSaving(true);
    try {
      const r = await apiPost<{ billId: string; billNo: string; entryId: string | null; alreadyPosted: boolean }>("/api/erp/stock/warehouse-bill", {
        warehouseId: data.warehouse.id, periodType, dateFrom, dateTo, billDate, basis, rate, includeHandling, handlingInRate, handlingOutRate,
        includeStock, kind, chamber, temperature, humidity, storeBay, insuranceNote, cbmOverrides, debitLedgerId,
      });
      setMessage({ ok: true, text: `${r.alreadyPosted ? s.t("msg_already", "This bill was already made and sent to Roznamcha. Nothing was posted twice.") : s.t("msg_posted", "Bill made and sent to Business Roznamcha as a Warehouse Expenses Bill.")} ${r.billNo}` });
      setNewOpen(false);
      setData(null);
      await loadRegister();
    } catch (e) {
      setFormMsg(errorText(e));
    } finally {
      setSaving(false);
    }
  };

  /* ---------------- open / pay / template ---------------- */
  const openBill = async (b: RegisterBill) => {
    setOpening(b.id);
    try { await openSavedWarehouseBill({ warehouseId: b.warehouseId, billId: b.id, paid: b.paid, lang }); } finally { setOpening(null); }
  };

  const [pay, setPay] = useState<{ bill: RegisterBill; paymentId: string; ledgerId: string; amount: number; date: string } | null>(null);
  const [paying, setPaying] = useState(false);
  const payOptions = useMemo(() => (pay ? ledgerOptionsFor(pay.bill.currency, null, null) : []), [pay, ledgers]); // eslint-disable-line react-hooks/exhaustive-deps
  const openPay = (b: RegisterBill) => { setMessage(null); setPay({ bill: b, paymentId: newUuid(), ledgerId: "", amount: b.due, date: today() }); };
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
      await loadRegister();
    } catch (e) {
      const code = e instanceof ApiRequestError ? e.code : null;
      setMessage({ ok: false, text: code === "OVER_DUE" ? s.t("err_over_due", "The payment must be more than zero and not more than the amount due.") : errorText(e) });
    } finally {
      setPaying(false);
    }
  };

  const [tpl, setTpl] = useState<{ kind: WarehouseBillKind; draft: string } | null>(null);
  const [tplSaving, setTplSaving] = useState(false);
  const openTemplate = async (k: WarehouseBillKind) => { setMenuOpen(false); setTpl({ kind: k, draft: (await loadWarehouseBillTemplate(k, true)) ?? "" }); };
  const saveTemplate = async (reset: boolean) => {
    if (!tpl) return;
    setTplSaving(true);
    try {
      const r = await apiFetch<{ htmlTemplate: string }>("/api/erp/stock/warehouse-bill/template", { method: "PUT", body: JSON.stringify({ kind: tpl.kind, htmlTemplate: reset ? "" : tpl.draft, resetDefault: reset }) });
      forgetWarehouseBillTemplate(tpl.kind, r.htmlTemplate);
      setMessage({ ok: true, text: reset ? s.t("tpl_reset_ok", "Template reset to the default design.") : s.t("tpl_saved", "Template saved. Print and PDF use it now.") });
      setTpl(null);
    } catch {
      setMessage({ ok: false, text: s.t("tpl_save_failed", "The template could not be saved.") });
    } finally {
      setTplSaving(false);
    }
  };

  // Back = where the user came from (history), never a fixed jump to the warehouse page
  const goBack = () => {
    if (typeof window !== "undefined" && window.history.length > 1) router.back();
    else router.push("/dashboard/roznamcha");
  };

  const statusChip = (st: RegisterBill["status"]) => (
    <span className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-extrabold ${st === "paid" ? "bg-emerald-100 text-emerald-700" : st === "part" ? "bg-amber-100 text-amber-800" : "bg-rose-100 text-rose-700"}`}>
      {st === "paid" ? s.t("st_paid", "Paid") : st === "part" ? s.t("st_part", "Part paid") : s.t("st_due_short", "Due")}
    </span>
  );
  const roleChip = level === "super" ? s.t("role_super", "Super Admin · all countries") : level === "country" ? s.t("role_country", "Country Admin") : s.t("role_branch", "Branch");
  const rateLabel = `${s.t("f_rate", "Rent rate")}${cur ? ` (${cur})` : ""} ${basis === "cbm" ? s.t("per_cbm", "per CBM") : s.t("per_piece", "per piece")} ${periodType === "monthly" ? s.t("per_month", "per month") : s.t("per_ten", "per 10 days")}`;
  const serialTitle = (b: RegisterBill) => [
    `${s.t("ser_global", "Global")}: ${b.serials.global || "—"}`, `${s.t("ser_country", "Country")}: ${b.serials.country || "—"}`,
    `${s.t("ser_branch", "Branch")}: ${b.serials.branch || "—"}`, `${s.t("ser_bill", "Bill code")}: ${b.billNo}`,
  ].join("\n");

  return (
    <div dir={s.dir} data-testid="warehouse-expenses-bill-page" className="mx-auto flex max-w-[1920px] flex-col gap-3 overflow-x-hidden p-3 sm:p-4">
      <DemoTopBar level={level} title={s.t("title", "Warehouse Expenses Bill")} icon={<Warehouse />} onBack={goBack} backLabel={s.t("back", "Back")}
        chips={[<span key="r" data-testid="whb-role">● {roleChip}</span>]} search={q} onSearch={setQ} searchPlaceholder={s.t("reg_search", "Search bill, warehouse, lot, account…")}>
        <button type="button" data-testid="whb-new" onClick={() => { setFormMsg(null); setNewOpen(true); }} className={demoNewBtn}><Plus className="h-3.5 w-3.5" aria-hidden />{s.t("btn_new", "New")}</button>
        <div className="relative">
          <button type="button" aria-label={s.t("more", "More")} aria-expanded={menuOpen} onClick={() => setMenuOpen((v) => !v)} className={demoGhostBtn}><MoreVertical className="h-4 w-4" aria-hidden /></button>
          {menuOpen && (
            <div role="menu" className="absolute end-0 top-full z-40 mt-1.5 w-60 rounded-xl border border-slate-200 bg-white p-1.5 text-slate-900 shadow-xl dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
              <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); void loadRegister(); }} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-start text-xs font-bold hover:bg-slate-100 dark:hover:bg-slate-800"><RefreshCw className={`h-3.5 w-3.5 ${registerLoading ? "animate-spin" : ""}`} aria-hidden />{s.t("refresh", "Refresh")}</button>
              <button type="button" role="menuitem" onClick={() => void openTemplate("cold")} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-start text-xs font-bold hover:bg-slate-100 dark:hover:bg-slate-800"><FileCode2 className="h-3.5 w-3.5" aria-hidden />{s.t("tpl_edit", "Edit bill template")} · {s.t("kind_cold", "Cold store")}</button>
              <button type="button" role="menuitem" onClick={() => void openTemplate("dry")} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-start text-xs font-bold hover:bg-slate-100 dark:hover:bg-slate-800"><FileCode2 className="h-3.5 w-3.5" aria-hidden />{s.t("tpl_edit", "Edit bill template")} · {s.t("kind_dry", "General (dry) warehouse")}</button>
            </div>
          )}
        </div>
        <button type="button" aria-label={s.t("close", "Close")} onClick={goBack} className={demoGhostBtn}><X className="h-4 w-4" aria-hidden /></button>
      </DemoTopBar>

      {tableMissing ? <p role="alert" className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-900">{s.t("err_migration", "The warehouse bill table is not installed yet. Ask the administrator to apply the update.")}</p> : null}
      {message ? <p role="status" className={`rounded-lg border px-3 py-2 text-sm font-bold ${message.ok ? "border-emerald-300 bg-emerald-50 text-emerald-800" : "border-rose-300 bg-rose-50 text-rose-800"}`}>{message.text}</p> : null}

      <DemoCards>
        <DemoCard title={s.t("card_bills", "Warehouse bills")} sub={s.t("card_bills_sub", "sent to Business Roznamcha")} color="#312e81">
          <DemoTileRow cols={3} flushTop>
            <DemoTile color="#0f172a" label={s.t("k_bills", "Bills")} value={register.length} />
            <DemoTile color="#1d4ed8" label={s.t("k_this_month", "This month")} value={monthCount} />
            <DemoTile color="#7c3aed" label={s.t("k_warehouses", "Warehouses")} value={warehouseCount} />
          </DemoTileRow>
        </DemoCard>
        <DemoCard title={s.t("card_amounts", "Billed · paid · due")} sub={s.t("card_amounts_sub", "each currency on its own")} color="#047857">
          <DemoTileRow cols={3} flushTop>
            <DemoTile color="#0f172a" label={`${s.t("k_total", "Total")} ${t0.currency}`} value={n2(t0.total)} />
            <DemoTile color="#047857" label={`${s.t("k_paid", "Paid")} ${t0.currency}`} value={n2(t0.paid)} />
            <DemoTile color="#b91c1c" label={`${s.t("k_due", "Due")} ${t0.currency}`} value={n2(t0.due)} />
          </DemoTileRow>
          {totals.length > 1 ? <p className="px-3.5 pb-2 text-[11px] font-bold text-slate-500">{totals.slice(1).map((t) => `${t.currency} ${n2(t.total)} · ${s.t("k_due", "Due")} ${n2(t.due)}`).join(" | ")}</p> : null}
        </DemoCard>
        <DemoCard title={s.t("card_roznamcha", "Roznamcha")} sub={s.t("card_roznamcha_sub", "transferred to the ledger")} color="#b91c1c">
          <DemoTileRow cols={3} flushTop>
            <DemoTile color="#047857" label={s.t("k_transferred", "Transferred")} value={transferred} />
            <DemoTile color="#b45309" label={s.t("k_not_transferred", "Not transferred")} value={register.length - transferred} />
            <DemoTile color="#0f172a" label={s.t("k_fully_paid", "Fully paid")} value={register.filter((b) => b.status === "paid").length} />
          </DemoTileRow>
        </DemoCard>
      </DemoCards>

      <DemoTablePanel>
        <DemoListBar level={level} title={s.t("reg_title", "Warehouse bills register")} count={shown.length} />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1180px] border-collapse" data-testid="whb-register">
            <thead><tr>
              <th className={th}>{s.t("th_bill_no", "Bill no.")}</th><th className={th}>{s.t("f_period", "Bill period")}</th><th className={th}>{s.t("f_warehouse", "Warehouse (account)")}</th>
              <th className={th}>{s.t("th_lot", "Lot")}</th><th className={th}>{s.t("f_basis", "Charge by")}</th><th className={thN}>{s.t("th_rate", "Rate")}</th>
              <th className={th}>{s.t("th_dr", "DR account")}</th><th className={th}>{s.t("th_cr", "CR (warehouse) account")}</th>
              <th className={thN}>{s.t("th_bill_amount", "Bill amount")}</th><th className={thN}>{s.t("k_paid", "Paid")}</th><th className={thN}>{s.t("k_due", "Due")}</th>
              <th className={th}>{s.t("th_status", "Status")}</th><th className={th}>{s.t("th_roz_entry", "Roznamcha entry")}</th><th className={th}><span className="sr-only">{s.t("th_action", "Action")}</span></th>
            </tr></thead>
            <tbody>
              {registerLoading && register.length === 0 ? <tr><td colSpan={14} className={`${td} text-center text-slate-500`}><Loader2 className="me-1 inline h-4 w-4 animate-spin" aria-hidden />{s.t("loading", "Loading...")}</td></tr> : null}
              {!registerLoading && shown.length === 0 ? <tr><td colSpan={14} className={`${td} p-5 text-center text-slate-500`}>{s.t("bills_empty", "No warehouse bills yet.")}</td></tr> : null}
              {shown.map((b) => (
                <tr key={b.id} data-testid="whb-row" onClick={() => void openBill(b)} className="cursor-pointer hover:bg-indigo-50/50 dark:hover:bg-slate-800/50">
                  <td className={`${td} whitespace-nowrap`} title={serialTitle(b)}>
                    <bdi dir="ltr" className="block font-mono font-bold text-violet-700">{b.serials.global || b.billNo}</bdi>
                    <bdi dir="ltr" className="block text-[11px] text-slate-500">{dmy(b.billDate)}</bdi>
                  </td>
                  <td className={`${td} whitespace-nowrap`}><bdi dir="ltr">{dmy(b.dateFrom)} – {dmy(b.dateTo)}</bdi><span className="block text-[11px] text-slate-500">{b.periodType === "monthly" ? s.t("period_monthly", "Monthly") : s.t("period_ten", "Every 10 days")}</span></td>
                  <td className={`${td} font-bold`}>{b.warehouseName}<span className="block text-[11px] font-medium text-slate-500">{b.kind === "cold" ? s.t("kind_cold", "Cold store") : s.t("kind_dry", "General (dry) warehouse")}</span></td>
                  <td className={`${td} font-mono`}><bdi dir="ltr">{b.lotRefs.join(", ") || "—"}</bdi></td>
                  <td className={`${td} whitespace-nowrap`}>{b.basis === "cbm" ? "CBM" : s.t("basis_piece_short", "Carton / Bag")}</td>
                  <td className={tdN}><bdi dir="ltr">{n2(b.rate)}</bdi></td>
                  <td className={td}>{b.debitLabel || "—"}</td>
                  <td className={td}>{b.creditLabel || "—"}</td>
                  <td className={`${tdN} whitespace-nowrap font-bold`}><bdi dir="ltr">{b.currency} {n2(b.totalAmount)}</bdi></td>
                  <td className={tdN}><bdi dir="ltr">{n2(b.paid)}</bdi></td>
                  <td className={`${tdN} font-bold ${b.due > 0 ? "text-rose-700" : ""}`}><bdi dir="ltr">{n2(b.due)}</bdi></td>
                  <td className={td}>{statusChip(b.status)}</td>
                  <td className={`${td} whitespace-nowrap`}>{b.roznamchaEntryId ? <span className="inline-flex items-center gap-1 font-bold text-emerald-700"><CheckCircle2 className="h-3.5 w-3.5" aria-hidden /><bdi dir="ltr" className="font-mono">{b.entryNo || "—"}</bdi></span> : <span className="text-slate-500">{s.t("strip_not_transferred", "Not transferred yet")}</span>}</td>
                  <td className={`${td} whitespace-nowrap`} onClick={(e) => e.stopPropagation()}>
                    <span className="inline-flex gap-1.5">
                      <button type="button" onClick={() => void openBill(b)} disabled={opening === b.id} className="inline-flex h-8 items-center gap-1 rounded-lg border border-indigo-200 bg-white px-2.5 text-xs font-extrabold text-indigo-900 disabled:opacity-50">
                        {opening === b.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <Eye className="h-3.5 w-3.5" aria-hidden />}{s.t("btn_view", "View")}
                      </button>
                      {b.due > 0 && b.roznamchaEntryId ? <button type="button" data-testid="whb-pay" onClick={() => openPay(b)} className="inline-flex h-8 items-center gap-1 rounded-lg bg-emerald-700 px-2.5 text-xs font-extrabold text-white"><CreditCard className="h-3.5 w-3.5" aria-hidden />{s.t("btn_pay", "Pay")}</button> : null}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </DemoTablePanel>

      {newOpen ? (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-900/55 p-2 sm:p-4" onClick={() => setNewOpen(false)}>
          <div role="dialog" aria-modal="true" aria-label={s.t("new_title", "New warehouse expenses bill")} data-testid="whb-new-modal" onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => { if (e.key === "Escape") setNewOpen(false); }}
            className="flex max-h-[94vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl dark:bg-slate-900">
            <div className="flex items-center gap-2 border-b border-slate-200 bg-indigo-900 px-4 py-2.5 text-white dark:border-slate-800">
              <Warehouse className="h-4 w-4" aria-hidden />
              <h2 className="m-0 text-sm font-extrabold">{s.t("new_title", "New warehouse expenses bill")}</h2>
              <button type="button" aria-label={s.t("close", "Close")} onClick={() => setNewOpen(false)} className="ms-auto rounded-lg p-1 hover:bg-white/15"><X className="h-4 w-4" aria-hidden /></button>
            </div>
            <div className="grid flex-1 gap-3 overflow-y-auto p-4">
              <div className="grid grid-cols-1 gap-x-3 gap-y-2.5 sm:grid-cols-2">
                <div className={`${labelCls} sm:col-span-2`}>{s.t("f_warehouse", "Warehouse (account)")}
                  <SearchableSelect value={warehouseId} onChange={(v) => { setWarehouseId(v); setCbmOverrides({}); setFormMsg(null); }} options={warehouseOptions} placeholder={s.t("pick_search_ph", "Name, account no. or branch…")} className="w-full" />
                </div>
                <label className={labelCls}>{s.t("f_period", "Bill period")}
                  <select className={inputCls} value={periodType} onChange={(e) => changePeriodType(e.target.value as WarehouseBillPeriodType)}>
                    <option value="monthly">{s.t("period_monthly", "Monthly")}</option>
                    <option value="ten_days">{s.t("period_ten", "Every 10 days")}</option>
                  </select>
                </label>
                <label className={labelCls}>{s.t("f_kind", "Warehouse type (print template)")}
                  <select className={inputCls} value={kind} onChange={(e) => setKind(e.target.value as WarehouseBillKind)}>
                    <option value="cold">{s.t("kind_cold", "Cold store")}</option>
                    <option value="dry">{s.t("kind_dry", "General (dry) warehouse")}</option>
                  </select>
                </label>
                <label className={labelCls}>{s.t("f_from", "From date")}<input type="date" className={inputCls} value={dateFrom} onChange={(e) => changeFrom(e.target.value)} /></label>
                <label className={labelCls}>{s.t("f_to", "To date")}<input type="date" className={inputCls} value={dateTo} min={dateFrom} onChange={(e) => setDateTo(e.target.value)} /></label>
                <label className={labelCls}>{s.t("f_basis", "Charge by")}
                  <select className={inputCls} value={basis} onChange={(e) => setBasis(e.target.value as WarehouseBillBasis)}>
                    <option value="piece">{s.t("basis_piece", "Carton / Bag (per piece)")}</option>
                    <option value="cbm">CBM</option>
                  </select>
                </label>
                <label className={labelCls}>{rateLabel}<input type="number" min={0} step="0.01" className={inputCls} value={rate} onChange={(e) => setRate(Number(e.target.value) || 0)} data-testid="whb-rate" /></label>
                <label className={`${labelCls} sm:col-span-2`}><span className="inline-flex items-center gap-2"><input type="checkbox" className="h-4 w-4" checked={includeHandling} onChange={(e) => setIncludeHandling(e.target.checked)} />{s.t("opt_handling", "Loading / unloading expenses (goods in & out)")}</span></label>
                {includeHandling ? (
                  <>
                    <label className={labelCls}>{s.t("in_rate", "In rate")}<input type="number" min={0} step="0.01" className={inputCls} value={handlingInRate} onChange={(e) => setHandlingInRate(Number(e.target.value) || 0)} /></label>
                    <label className={labelCls}>{s.t("out_rate", "Out rate")}<input type="number" min={0} step="0.01" className={inputCls} value={handlingOutRate} onChange={(e) => setHandlingOutRate(Number(e.target.value) || 0)} /></label>
                  </>
                ) : null}
                <div className={`${labelCls} sm:col-span-2`}>{s.t("f_dr", "DR — charge this bill to (account)")}
                  <SearchableSelect value={debitLedgerId} onChange={setDebitLedgerId} options={ledgerOptions} placeholder={s.t("f_dr_ph", "Search & select account...")} className="w-full" />
                </div>
                <label className={labelCls}>{s.t("f_cr", "CR — warehouse own account")}<input className={`${inputCls} bg-slate-50`} readOnly value={crLabel || (loading ? s.t("loading", "Loading...") : s.t("no_own_account", "Not linked"))} /></label>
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
                <label className={`${labelCls} sm:col-span-2`}><span className="inline-flex items-center gap-2"><input type="checkbox" className="h-4 w-4" checked={includeStock} onChange={(e) => setIncludeStock(e.target.checked)} />{s.t("opt_stock", "Stock statement (opening · in · out · closing)")}</span></label>
                {basis === "cbm" && calc ? calc.stockLines.filter((l) => calc.lotsMissingCbm.includes(l.lotId)).map((l) => (
                  <label key={l.lotId} className={labelCls}>{s.t("th_cbm_unit", "CBM per unit")} · <bdi dir="ltr" className="font-mono">{l.lotRef}</bdi>
                    <input type="number" min={0} step="0.001" className={inputCls} value={cbmOverrides[l.lotId] ?? ""} onChange={(e) => setCbmOverrides((p) => ({ ...p, [l.lotId]: Number(e.target.value) || 0 }))} />
                  </label>
                )) : null}
              </div>

              <div className="grid grid-cols-3 overflow-hidden rounded-xl border border-slate-300 dark:border-slate-700" data-testid="whb-amount">
                <div className="border-e border-slate-200 px-3 py-2 dark:border-slate-800"><small className="block text-[11px] font-extrabold text-slate-500">{s.t("s_rent", "Storage rent")}</small><b className="tabular-nums"><bdi dir="ltr">{cur} {n2(calc?.rentAmount ?? 0)}</bdi></b></div>
                <div className={`border-e border-slate-200 px-3 py-2 dark:border-slate-800 ${includeHandling ? "" : "opacity-40"}`}><small className="block text-[11px] font-extrabold text-slate-500">{s.t("s_handling", "Goods in / out handling")}</small><b className="tabular-nums"><bdi dir="ltr">{cur} {n2(includeHandling ? calc?.handlingAmount ?? 0 : 0)}</bdi></b></div>
                <div className="bg-indigo-900 px-3 py-2 text-white"><small className="block text-[11px] font-extrabold text-indigo-200">{s.t("s_bill_amount", "Bill amount")}</small><b className="tabular-nums"><bdi dir="ltr">{cur} {n2(calc?.totalAmount ?? 0)}</bdi></b></div>
              </div>
              {blocker && blocker !== "ALREADY_POSTED" ? <p role="note" data-testid="whb-blocker" className="m-0 inline-flex items-center gap-1.5 text-[12.5px] font-bold text-amber-800 dark:text-amber-200"><AlertTriangle className="h-4 w-4 shrink-0" aria-hidden />{blockerText(blocker)}</p> : null}
              {formMsg ? <p role="alert" className="m-0 rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-sm font-bold text-rose-800">{formMsg}</p> : null}
            </div>
            <div className="flex flex-wrap justify-end gap-2 border-t border-slate-200 bg-slate-50 px-4 py-2.5 dark:border-slate-800 dark:bg-slate-800/60">
              <button type="button" onClick={() => setNewOpen(false)} className="inline-flex h-9 items-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-extrabold">{s.t("cancel", "Cancel")}</button>
              <button type="button" disabled={!printData()} onClick={() => { const d = printData(); if (d) void openWarehouseBillPrint(d, lang); }} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-indigo-200 bg-white px-4 text-sm font-extrabold text-indigo-900 disabled:opacity-50"><Eye className="h-4 w-4" aria-hidden />{s.t("btn_preview", "Preview bill")}</button>
              <button type="button" data-testid="whb-make" disabled={saving || blocker === "ALREADY_POSTED"} onClick={() => void makeBill()} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-700 px-4 text-sm font-extrabold text-white disabled:opacity-50">
                {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <CheckCircle2 className="h-4 w-4" aria-hidden />}
                {existingBill?.roznamchaEntryId ? s.t("btn_made", "Bill already made for this period") : s.t("btn_make", "Make bill & send to Roznamcha")}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {pay ? (
        <div role="dialog" aria-modal="true" aria-label={s.t("pay_title", "Pay warehouse expenses bill")} className="fixed inset-0 z-50 grid place-items-center bg-slate-900/50 p-3">
          <div className="grid w-full max-w-lg gap-3 rounded-2xl bg-white p-4 shadow-2xl dark:bg-slate-900">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="m-0 text-base font-extrabold">{s.t("pay_title", "Pay warehouse expenses bill")}</h2>
                <p className="m-0 text-xs font-semibold text-slate-500"><bdi dir="ltr" className="font-mono">{pay.bill.billNo}</bdi> · {pay.bill.warehouseName} · {s.t("k_due", "Due")} {pay.bill.currency} {n2(pay.bill.due)}</p>
              </div>
              <button type="button" aria-label={s.t("close", "Close")} onClick={() => setPay(null)} className="rounded-lg p-1 hover:bg-slate-100"><X className="h-4 w-4" aria-hidden /></button>
            </div>
            <div className="grid gap-1 rounded-lg border border-blue-100 bg-blue-50/60 p-2.5 text-xs font-bold">
              <span className="text-blue-700">DR · {s.t("pay_dr", "Warehouse own account")}</span>
              <span className="text-sm text-slate-900">{pay.bill.creditLabel || "—"}</span>
            </div>
            <div className={`${labelCls} rounded-lg border border-emerald-100 bg-emerald-50/60 p-2.5`}>
              <span className="text-emerald-700">CR · {s.t("pay_cr", "Paid from (cash / bank account)")}</span>
              <SearchableSelect value={pay.ledgerId} onChange={(v) => setPay((p) => (p ? { ...p, ledgerId: v } : p))} options={payOptions} placeholder={s.t("f_dr_ph", "Search & select account...")} className="w-full" />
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

      {tpl ? (
        <div role="dialog" aria-modal="true" aria-label={s.t("tpl_edit", "Edit bill template")} className="fixed inset-0 z-50 grid place-items-center bg-slate-900/50 p-3">
          <div className="grid w-full max-w-4xl gap-2 rounded-2xl bg-white p-4 shadow-2xl dark:bg-slate-900">
            <div className="flex items-center gap-2"><h2 className="m-0 text-base font-extrabold">{s.t("tpl_edit", "Edit bill template")} · {tpl.kind === "cold" ? s.t("kind_cold", "Cold store") : s.t("kind_dry", "General (dry) warehouse")}</h2>
              <button type="button" aria-label={s.t("close", "Close")} onClick={() => setTpl(null)} className="ms-auto rounded-lg p-1 hover:bg-slate-100"><X className="h-4 w-4" aria-hidden /></button></div>
            <div className="text-xs font-extrabold text-slate-600 dark:text-slate-300">{s.t("tpl_placeholders", "Placeholders")}: <bdi dir="ltr" className="font-mono font-medium">{WAREHOUSE_BILL_TEMPLATE_PLACEHOLDERS.join(" ")}</bdi></div>
            <textarea dir="ltr" value={tpl.draft} onChange={(e) => setTpl((t) => (t ? { ...t, draft: e.target.value } : t))} className="min-h-[360px] rounded-lg border border-slate-300 bg-white p-2.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950" />
            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" disabled={tplSaving} onClick={() => void saveTemplate(true)} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 text-sm font-extrabold disabled:opacity-50"><RotateCcw className="h-4 w-4" aria-hidden />{s.t("tpl_reset", "Reset to default")}</button>
              <button type="button" disabled={tplSaving} onClick={() => void saveTemplate(false)} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-indigo-900 px-4 text-sm font-extrabold text-white disabled:opacity-50"><Save className="h-4 w-4" aria-hidden />{s.t("tpl_save", "Save template")}</button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
