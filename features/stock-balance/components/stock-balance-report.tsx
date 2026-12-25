"use client";

/**
 * Goods Movement & Stock Report — Purchase Bill Journal · Sales Details · Stock Summary · Payment Report · Treatment Report.
 * A reporting interface over the existing Stock Journal / purchase / sales / lot records (no second inventory engine).
 * All figures come from /api/erp/reports/stock-balance (scope enforced in SQL); this file only presents them. Every label goes through
 * the central dictionary (sbr.*) so the whole screen follows EN / UR / AR / FA / PS with RTL; the numbers never change with the language.
 */

import { DEMO_CARD_COLORS, DemoBar, DemoBigFigure, DemoCard, DemoCards, DemoListBar, DemoTablePanel, DemoTopBar, demoGhostBtn, demoWhiteBtn, type DemoLevel } from "@/components/design/demo-kit";
import { registerLevelOf } from "@/components/registers/register-chrome";
import { ColumnsButton, useHiddenColumns, type ColDef } from "./sbr-columns";
import { CurrencyName, CurrencyText } from "@/components/i18n/currency-name";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertCircle, ArrowLeft, Bookmark, Boxes, Building2, Check, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, ClipboardList, Eye, FileSpreadsheet, FileText, Globe2, LayoutGrid, List, Loader2,
  MapPin, MoreVertical, Plus, Printer, RefreshCw, RotateCcw, Search, SlidersHorizontal, Truck, Wallet, X, XCircle, Stethoscope,
} from "lucide-react";
import { SimpleModal } from "@/components/ui/simple-modal";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { t, type UiKey } from "@/lib/i18n/ui";
import { localizeUom } from "@/lib/i18n/uom";
import { printStore } from "@/lib/store/print-store";
import { useErpPageNav } from "@/components/layout/erp-page-actions";
import { useViewMode } from "@/components/layout/view-mode-store";
import { resolveDocumentBranding } from "@/lib/reports/resolve-document-branding";
import { buildStockBalanceHtml, type ReportInput, type ReportKind } from "@/lib/reports/stock-balance/build-report-html";
import type { BalanceBill, BalanceCards, BalanceSale, BalanceTreatment, Perms } from "@/lib/services/stock-balance-report-service";
import type { BalanceEntry, GoodsSummaryRow } from "@/lib/stock-balance/model";
import type { BillSummary, PaymentRow, StockRow } from "@/lib/stock-balance/views";
import { ErpDatePicker } from "@/components/ui/erp-date-picker";

type TabKey = "bills" | "sales" | "stock" | "payments" | "treatments";
type Opt = { id: string; name: string; country_id?: string | null; country_branch_id?: string | null; company_id?: string | null };
type Options = { countries: Opt[]; branches: Opt[]; cities: Opt[]; companies: Opt[]; warehouses: Opt[]; perms: Perms };
type Filters = { countryId: string; companyId: string; countryBranchId: string; cityBranchId: string; warehouseId: string; search: string; salesBillNo: string; lotNo: string; goodsName: string; dateFrom: string; dateTo: string; status: string; type: string };
type ScopeRow = { key: string; label: string; countryCode: string; countryId: string | null; countryBranchId: string | null; cityBranchId: string | null; bills: number; lots: number; entries: number; purchased: { unit: string; qty: number; more: number }; remaining: { unit: string; qty: number; more: number }; remainingGross: number; remainingNet: number };
type ListData = { view: TabKey; cards: BalanceCards; breakdown?: { country: ScopeRow[]; branch: ScopeRow[] }; perms: Perms; rows: any[]; unlinkedSalesCount: number; pagination: { page: number; limit: number; totalRecords: number; totalPages: number } };
type BillData = { bill: BalanceBill; cards: BalanceCards; goodsWise: GoodsSummaryRow[]; perms: Perms };
type LotData = { bill: any; lotNo: string; entries: BalanceEntry[]; sales: BalanceSale[]; treatments: BalanceTreatment[]; transfers: any[]; totals: any; perms: Perms };

const EMPTY: Filters = { countryId: "", companyId: "", countryBranchId: "", cityBranchId: "", warehouseId: "", search: "", salesBillNo: "", lotNo: "", goodsName: "", dateFrom: "", dateTo: "", status: "", type: "" };
const LIMIT = 100;
const nf = (n: number | null | undefined, d = 2) => (n == null || !Number.isFinite(n) ? "—" : new Intl.NumberFormat("en-US", { maximumFractionDigits: d }).format(n));
const kg = (n: number | null | undefined) => (n == null || !Number.isFinite(n) || n === 0 ? "—" : nf(n));
const dt = (s: string | null | undefined) => (s ? new Date(s).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) : "—");
const flag = (iso2?: string) => (iso2 && iso2.length === 2 ? String.fromCodePoint(...[...iso2.toUpperCase()].map((c) => 127397 + c.charCodeAt(0))) : "");
const newKey = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `k-${Date.now()}-${Math.random().toString(16).slice(2)}`);

async function api<T = any>(url: string, init?: RequestInit): Promise<{ ok: boolean; status: number; data?: T; message?: string }> {
  try {
    const r = await fetch(url, { ...init, headers: { "content-type": "application/json", ...(init?.headers || {}) }, cache: "no-store" });
    const j = await r.json().catch(() => null);
    if (!r.ok || j?.ok === false) return { ok: false, status: r.status, message: j?.error?.message || `Request failed (${r.status})` };
    return { ok: true, status: r.status, data: (j?.data ?? j) as T };
  } catch (e) {
    return { ok: false, status: 0, message: e instanceof Error ? e.message : String(e) };
  }
}

type ReportSession = { fullName?: string | null; email?: string | null; isSuperAdmin?: boolean; isGlobalScope?: boolean; roles?: string[] };

export function StockBalanceReport({ session, initialTab = "bills" }: { session?: ReportSession | null; initialTab?: TabKey }) {
  const s = useErpScreen("sbr");
  const tr = (key: UiKey, en: string) => t(s.lang, key, en);
  const router = useRouter();
  const sp = useSearchParams();
  const [tab, setTab] = useState<TabKey>(initialTab);
  const [f, setF] = useState<Filters>(EMPTY);
  const [applied, setApplied] = useState<Filters>(EMPTY);
  const [filterOpen, setFilterOpen] = useState(false);
  const [tabsOpen, setTabsOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const tabsRef = useRef<HTMLDivElement | null>(null);
  // the viewer's own level (super / country / branch); a country or branch picked on the role card narrows the view below it
  const baseLevel: DemoLevel = registerLevelOf(session ? { isSuperAdmin: session.isSuperAdmin, isGlobalScope: session.isGlobalScope, roles: session.roles } : null);
  const nav = useErpPageNav();
  const view = useViewMode();
  const [opts, setOpts] = useState<Options | null>(null);
  const [list, setList] = useState<ListData | null>(null);
  const [bill, setBill] = useState<BillData | null>(null);
  const [billRef, setBillRef] = useState<{ type: string; id: string } | null>(() => { const b = sp?.get("bill"); if (!b) return null; const [type, id] = b.split(":"); return type && id ? { type, id } : null; });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [lotRef, setLotRef] = useState<{ type: string; billId: string; lotNo: string } | null>(null);
  const [treatTarget, setTreatTarget] = useState<{ billType: string; billId: string; billNo: string; lotNo: string; entry: BalanceEntry } | null>(null);
  const [editTreat, setEditTreat] = useState<BalanceTreatment | null>(null);
  const [cancelTreat, setCancelTreat] = useState<BalanceTreatment | null>(null);
  const [busyPrint, setBusyPrint] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  // rows are only valid for the tab they were fetched for — a stale list from the previous tab must never render with another tab's columns
  const U = (u: string) => localizeUom(s.lang, u);
  const rowsOf = (view: TabKey): any[] => (list && list.view === view ? list.rows : []);
  const perms = list?.perms ?? bill?.perms ?? opts?.perms ?? { view: true, add: false, edit: false, delete: false, print: true, export: false, money: false };
  const money = perms.money;
  const hasBranch = Boolean(applied.countryBranchId || applied.cityBranchId);
  const level: DemoLevel = baseLevel === "super" ? (hasBranch ? "branch" : applied.countryId ? "country" : "super") : baseLevel === "country" ? (hasBranch ? "branch" : "country") : "branch";
  const user = session?.email || session?.fullName || null;
  const colBills = useHiddenColumns("bills", user);
  const colSales = useHiddenColumns("sales", user);
  const colStock = useHiddenColumns("stock", user);
  const colPay = useHiddenColumns("payments", user);
  const colTr = useHiddenColumns("treatments", user);

  const qs = useCallback((extra: Record<string, string> = {}) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(applied)) if (v) p.set(k, v);
    p.set("lang", s.lang);
    for (const [k, v] of Object.entries(extra)) p.set(k, v);
    return p.toString();
  }, [applied, s.lang]);

  // master-filter options follow the logged-in user's scope
  useEffect(() => { void api<Options>("/api/erp/reports/stock-balance/filters").then((r) => { if (r.ok) setOpts(r.data!); }); }, []);
  // a filter the user saved with "Save Filter" opens with the page again (per user; a broken or blocked storage is ignored)
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(`dgt_erp_sbr_filter_preset:${(session?.email || session?.fullName || "me").toLowerCase()}`);
      if (!raw) return;
      const v = JSON.parse(raw);
      if (!v || typeof v !== "object") return;
      const next = { ...EMPTY, ...Object.fromEntries(Object.entries(v).filter(([k, x]) => k in EMPTY && typeof x === "string")) } as Filters;
      if (Object.values(next).some(Boolean)) { setF(next); setApplied(next); }
    } catch { /* ignore */ }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const load = useCallback(async (pg = 1) => {
    abortRef.current?.abort();
    const ac = new AbortController();
    abortRef.current = ac;
    setLoading(true);
    setError(null);
    if (billRef) {
      const r = await api<BillData>(`/api/erp/reports/stock-balance/bill?type=${billRef.type}&id=${billRef.id}&lang=${s.lang}`, { signal: ac.signal });
      if (ac.signal.aborted) return;
      if (!r.ok) setError(r.message || s.t("load_failed", "The report could not be loaded."));
      else setBill(r.data!);
      setLoading(false);
      return;
    }
    const r = await api<ListData>(`/api/erp/reports/stock-balance?${qs({ view: tab, page: String(pg), limit: String(LIMIT) })}`, { signal: ac.signal });
    if (ac.signal.aborted) return;
    if (!r.ok) setError(r.message || s.t("load_failed", "The report could not be loaded."));
    else { setList(r.data!); setPage(pg); }
    setLoading(false);
  }, [billRef, qs, tab, s]);
  useEffect(() => { void load(1); }, [load]);

  const flash = (m: string) => { setBanner(m); window.setTimeout(() => setBanner(null), 6000); };
  const openBill = (type: string, id: string) => { setBill(null); setLoading(true); setBillRef({ type, id }); router.replace(`?bill=${type}:${id}`, { scroll: false }); };
  const closeBill = () => { setBillRef(null); setBill(null); router.replace("?", { scroll: false }); };
  const goTab = (t: TabKey) => { setTabsOpen(false); if (!billRef && t === tab) return; if (billRef) closeBill(); setLoading(true); setTab(t); setPage(1); };
  const apply = () => { if (billRef) closeBill(); setLoading(true); setApplied({ ...f }); setPage(1); setFilterOpen(false); };
  const reset = () => { setLoading(true); setF(EMPTY); setApplied(EMPTY); setPage(1); };

  // the ⋮ menu and the report switcher close on an outside click or Escape (the filter panel handles its own Escape)
  useEffect(() => {
    if (!menuOpen && !tabsOpen) return;
    const down = (e: MouseEvent) => { if (menuOpen && !menuRef.current?.contains(e.target as Node)) setMenuOpen(false); if (tabsOpen && !tabsRef.current?.contains(e.target as Node)) setTabsOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key !== "Escape") return; setMenuOpen(false); setTabsOpen(false); };
    document.addEventListener("mousedown", down);
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("mousedown", down); document.removeEventListener("keydown", key); };
  }, [menuOpen, tabsOpen]);

  // ── printing / PDF / Excel ──
  const scopeLabel = () => {
    const c = opts?.countries.find((x) => x.id === applied.countryId)?.name;
    const co = opts?.companies.find((x) => x.id === applied.companyId)?.name;
    const br = opts?.branches.find((x) => x.id === applied.countryBranchId)?.name;
    const ci = opts?.cities.find((x) => x.id === applied.cityBranchId)?.name;
    return [c, co, br, ci].filter(Boolean).join(" · ") || s.t("all_authorized", "All authorized data");
  };
  const filterLines = () => {
    const l: Array<{ label: string; value: string }> = [];
    if (applied.dateFrom || applied.dateTo) l.push({ label: s.t("f_date", "Date Range"), value: `${applied.dateFrom || "…"} → ${applied.dateTo || "…"}` });
    for (const [k, label] of [["search", s.t("search", "Search")], ["salesBillNo", s.t("f_sales_bill", "Sales Bill Number")], ["lotNo", s.t("f_lot", "Lot Number")], ["goodsName", s.t("f_goods", "Goods Name")], ["status", s.t("f_status", "Stock Status")]] as const) if (applied[k]) l.push({ label, value: applied[k] });
    return l;
  };
  const openReport = async (kind: ReportKind, data: Partial<ReportInput>, titleText: string) => {
    setBusyPrint(true);
    try {
      // one bill/lot → that bill's branding; a multi-bill report only borrows a country when every row belongs to the same one
      const pool = (data.bill ? [data.bill] : data.bills ?? []) as any[];
      const anyBill = pool.length > 0 && pool.every((x) => x.countryId === pool[0].countryId && x.cityBranchId === pool[0].cityBranchId && x.countryBranchId === pool[0].countryBranchId) ? pool[0] : null;
      const branding = await resolveDocumentBranding({ countryId: anyBill?.countryId ?? (applied.countryId || null), countryBranchId: anyBill?.countryBranchId ?? (applied.countryBranchId || null), cityBranchId: anyBill?.cityBranchId ?? (applied.cityBranchId || null) }, s.lang as never).catch(() => null);
      const make = (lang: string) => buildStockBalanceHtml({ kind, lang, branding, generatedBy: session?.fullName || session?.email || "ERP System", scopeLabel: scopeLabel(), money, filters: filterLines(), ...data } as ReportInput);
      printStore.openPrint(make(s.lang), titleText, { lang: s.lang, rebuild: ({ lang }: { lang?: string }) => make(lang || s.lang) } as never);
    } finally { setBusyPrint(false); }
  };
  const fetchAll = async (view: TabKey) => { const r = await api<ListData>(`/api/erp/reports/stock-balance?${qs({ view, page: "1", limit: "2000" })}`); if (!r.ok) throw new Error(r.message); return r.data!; };
  const printCurrent = async (kindOverride?: string) => {
    try {
      const kind = kindOverride || (billRef ? "bill" : tab === "bills" ? "journal" : tab === "sales" ? "sales" : tab === "stock" ? "stock" : tab === "payments" ? "payments" : "treatments");
      if (kind === "bill" && bill) return await openReport("bill", { bill: bill.bill, goodsWise: bill.goodsWise, cards: bill.cards }, `${s.t("rt_bill", "PURCHASE BILL JOURNAL")} ${bill.bill.billNo}`);
      if (kind === "journal") { const [b, st] = await Promise.all([fetchAll("bills"), fetchAll("stock")]); return await openReport("journal", { cards: b.cards, bills: b.rows as BillSummary[], stock: st.rows as StockRow[] }, s.t("rt_journal", "STOCK JOURNAL — PURCHASE, SALES & REMAINING BALANCE")); }
      if (kind === "sales") { const d = await fetchAll("sales"); return await openReport("sales", { cards: d.cards, sales: d.rows as BalanceSale[] }, s.t("rt_sales", "SALES DETAILS REPORT")); }
      if (kind === "stock") { const d = await fetchAll("stock"); return await openReport("stock", { cards: d.cards, stock: d.rows as StockRow[] }, s.t("rt_stock", "STOCK BALANCE REPORT")); }
      if (kind === "payments") { const d = await fetchAll("payments"); return await openReport("payments", { cards: d.cards, payments: d.rows as PaymentRow[] }, s.t("rt_payments", "PURCHASE PAYMENT REPORT")); }
      const d = await fetchAll("treatments");
      return await openReport("treatments", { cards: d.cards, treatments: d.rows as BalanceTreatment[] }, s.t("rt_treatments", "STOCK TREATMENT REPORT"));
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  };
  const printLot = async (l: LotData) => openReport("lot", { lot: l as never }, `${s.t("rt_lot", "LOT BALANCE REPORT")} ${l.lotNo}`);
  const printSalesBill = async (no: string) => {
    const d = await fetchAll("sales");
    const rows = (d.rows as BalanceSale[]).filter((x) => x.salesBillNo === no);
    return openReport("salesBill", { sales: rows, salesBillNo: no }, `${s.t("rt_sales_bill", "SALES BILL REPORT")} ${no}`);
  };
  const exportExcel = (kind: string) => {
    const p = new URLSearchParams(qs({ kind }));
    if (billRef && (kind === "bill")) { p.set("type", billRef.type); p.set("id", billRef.id); }
    window.location.href = `/api/erp/reports/stock-balance/export?${p.toString()}`;
  };

  // ── pieces ──
  const cards = (billRef ? bill?.cards : list?.cards) ?? null;
  const colHead = "px-2.5 py-2 text-start text-[12px] font-extrabold text-slate-600 dark:text-slate-200 whitespace-nowrap bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700";
  const cell = "px-2.5 py-2 text-[13px] border-b border-slate-100 dark:border-slate-800 align-top";
  const num = `${cell} text-end tabular-nums whitespace-nowrap`;
  const lotLabel = (e: { lotNo: string; entryNo: number }) => `${e.lotNo === "—" ? s.t("not_loaded_lot", "Not loaded") : e.lotNo} / ${s.t("entry", "Entry")} ${e.entryNo}`;
  const statusPill = (st: string) => {
    const m: Record<string, [string, string]> = { available: [s.t("st_available", "Available"), "bg-emerald-100 text-emerald-900"], in_transit: [s.t("st_in_transit", "In transit"), "bg-amber-100 text-amber-900"], not_loaded: [s.t("st_not_loaded", "Not loaded"), "bg-blue-100 text-blue-900"], sold_out: [s.t("st_sold_out", "Sold out"), "bg-slate-200 text-slate-800"], over_sold: [s.t("st_over_sold", "Over-sold"), "bg-red-100 text-red-900"] };
    const [label, cls] = m[st] ?? [st, "bg-slate-100"];
    return <span className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-bold ${cls}`}>{label}</span>;
  };
  const saleStatus = (st: string) => ({ completed: s.t("sale_completed", "Completed"), issued: s.t("sale_issued", "Issued"), reserved: s.t("sale_reserved", "Reserved"), cancelled: s.t("sale_cancelled", "Cancelled") } as Record<string, string>)[st] || st;
  const trStatus = (st: string) => ({ pending: s.t("tr_pending", "Pending"), in_progress: s.t("tr_in_progress", "In progress"), completed: s.t("tr_completed", "Completed"), cancelled: s.t("tr_cancelled", "Cancelled") } as Record<string, string>)[st] || st;
  const payStatus = (st: string) => ({ paid: s.t("pay_paid", "Paid"), completed: s.t("pay_paid", "Paid"), partial: s.t("pay_partial", "Part paid"), partially_paid: s.t("pay_partial", "Part paid"), unpaid: s.t("pay_unpaid", "Unpaid"), pending: s.t("pay_unpaid", "Unpaid"), posted: s.t("pay_posted", "Posted"), cancelled: s.t("sale_cancelled", "Cancelled"), none: s.t("pay_none", "No payment yet") } as Record<string, string>)[st] || st;
  const typeLabel = (t: string) => (t === "booking" ? s.t("type_booking", "Booking") : s.t("type_local", "Local"));

  // Amounts are never added across currencies: PKR is the large figure, then AED, USD and the rest under it.
  const CUR_ORDER = ["PKR", "AED", "USD"];
  const curRank = (c: string) => { const i = CUR_ORDER.indexOf(c); return i < 0 ? CUR_ORDER.length : i; };
  const payLines = Object.entries(cards?.payment.byCurrency ?? {}).filter(([, v]) => v.total || v.paid).sort((a, b) => curRank(a[0]) - curRank(b[0]) || b[1].total - a[1].total);
  const qtyBig = (top: { unit: string; qty: number; more: number }) => <><bdi>{nf(top.qty)} {U(top.unit)}</bdi>{top.more > 0 && <span className="ms-1.5 text-[11px] font-semibold text-slate-500"><bdi dir="ltr">+{top.more}</bdi></span>}</>;
  const qtyTitle = (m: Record<string, { qty: number }>) => Object.entries(m).filter(([, w]) => w.qty).map(([u, w]) => `${nf(w.qty)} ${U(u)}`).join(" · ");

  // ── the 3 cards: every figure of the old six kept, merged by subject ──
  /** one figure row inside a card (flush, one level): coloured dot + label and its small lines at the start, the big figure on the
   *  same line at the end — quantity and unit never break apart; a click opens its tab */
  const Fig = ({ id, color, label, big, lines, hint, onClick }: { id: string; color: string; label: string; big: React.ReactNode; lines: React.ReactNode[]; hint?: string; onClick: () => void }) => (
    <button type="button" id={id} data-testid={`${id}-card`} title={hint || undefined} onClick={onClick}
      className="grid w-full min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 px-3.5 py-2 text-start hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-blue-600 dark:hover:bg-slate-800/60">
      <span className="min-w-0">
        <span className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-[0.03em] text-slate-500"><i className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: color }} aria-hidden />{label}</span>
        {lines.length > 0 && <span className="mt-0.5 block break-words text-[11.5px] font-semibold leading-[17px] tabular-nums text-slate-500 dark:text-slate-400">{lines.map((l, i) => <React.Fragment key={i}>{i > 0 && <span className="text-slate-300"> · </span>}{l}</React.Fragment>)}</span>}
      </span>
      <b className="whitespace-nowrap text-end text-[clamp(16px,1.3vw,19px)] font-extrabold leading-tight tracking-[-0.01em] text-slate-900 tabular-nums dark:text-slate-100">{big}</b>
    </button>
  );
  const figGrid = "-mx-3.5 -mb-3 divide-y divide-slate-100 border-t border-slate-100 dark:divide-slate-800 dark:border-slate-800";
  const kgLines = (w: { gross: number; net: number }) => [<bdi key="g">{s.t("col_gross_short", "Gross")} {nf(w.gross)} {U("KG")}</bdi>, <bdi key="n">{s.t("col_net_short", "Net")} {nf(w.net)} {U("KG")}</bdi>];
  const roleRows = level === "super" ? (list?.breakdown?.country ?? []) : (list?.breakdown?.branch ?? []);
  const setScope = (next: Filters) => { setLoading(true); setF(next); setApplied(next); setPage(1); };
  const pickScope = (r: ScopeRow) => setScope(level === "super" ? { ...applied, countryId: r.countryId || "", countryBranchId: "", cityBranchId: "" } : { ...applied, countryId: applied.countryId || r.countryId || "", countryBranchId: r.countryBranchId || "", cityBranchId: r.cityBranchId || "" });
  const scopeUp = () => setScope(level === "branch" ? { ...applied, countryBranchId: "", cityBranchId: "" } : { ...applied, countryId: "", countryBranchId: "", cityBranchId: "" });
  const upBtn = <button type="button" data-testid="sbr-scope-up" onClick={(e) => { e.stopPropagation(); scopeUp(); }} className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-bold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"><ArrowLeft className="h-3 w-3 rtl:rotate-180" aria-hidden />{tr("pa.back", "Back")}</button>;
  const canGoUp = level !== baseLevel;

  const CardsRow = () => {
    if (!cards) return null;
    const [main, ...rest] = payLines;
    const paidPct = main && main[1].total > 0 ? (main[1].paid / main[1].total) * 100 : 0;
    const lotsLine = <bdi dir="ltr">{cards.lots.lots} / {cards.lots.entries}</bdi>;
    return (
      <div data-testid="sbr-cards">
        <DemoCards>
          {/* card 1 — Purchase & Stock */}
          <DemoCard testId="sbr-card-stock" color={DEMO_CARD_COLORS[0]} icon={<ClipboardList />} title={s.t("card_purchase_stock", "Purchase & Stock")} sub={scopeLabel()}>
            <div className={figGrid}>
              <Fig id="sbr-card-purchase" color="#2563eb" label={s.t("card_purchase", "TOTAL PURCHASE")} big={qtyBig(cards.purchase.top)} hint={qtyTitle(cards.purchase.byUnit)} lines={kgLines(cards.purchase)} onClick={() => goTab("bills")} />
              <Fig id="sbr-card-sales" color="#059669" label={s.t("card_sales", "TOTAL SALES")} big={qtyBig(cards.sales.top)} hint={qtyTitle(cards.sales.byUnit)} lines={kgLines(cards.sales)} onClick={() => goTab("sales")} />
              <Fig id="sbr-card-remaining" color="#ea580c" label={s.t("card_remaining", "REMAINING STOCK")} big={qtyBig(cards.remaining.top)} hint={qtyTitle(cards.remaining.byUnit)} lines={kgLines(cards.remaining)} onClick={() => goTab("stock")} />
            </div>
          </DemoCard>

          {/* card 2 — Payment: one line per currency, never added together */}
          <DemoCard testId="sbr-card-pay" color={DEMO_CARD_COLORS[1]} icon={<Wallet />} title={s.t("card_payment", "TOTAL PAYMENT")} onClick={() => goTab("payments")}
            right={money && payLines.length > 1 ? <span className="whitespace-nowrap rounded-full bg-violet-50 px-2 py-0.5 text-[11px] font-extrabold text-violet-700"><bdi dir="ltr">{payLines.length}</bdi> × {s.t("col_currency", "Currency")}</span> : undefined}>
            <div id="sbr-card-payment" title={money ? payLines.map(([c, v]) => `${c}: ${s.t("total", "Total")} ${nf(v.total)}, ${s.t("paid", "Paid")} ${nf(v.paid)}, ${s.t("pending", "Pending")} ${nf(v.pending)}`).join("\n") : undefined}>
              {!money ? <DemoBigFigure value={s.t("not_shown", "Not Shown")} /> : !main ? <DemoBigFigure value="0" /> : (
                <>
                  <DemoBigFigure value={<bdi>{nf(main[1].total)} <CurrencyName code={main[0]} /></bdi>} />
                  <DemoBar pct={paidPct} />
                  <div className="-mt-1 mb-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[12px] font-bold tabular-nums">
                    <span className="text-emerald-700 dark:text-emerald-400">{s.t("paid", "Paid")} {nf(main[1].paid)}</span>
                    <span className="text-orange-700 dark:text-orange-400">{s.t("pending", "Pending")} {nf(main[1].pending)}</span>
                  </div>
                  {rest.length > 0 && (
                    <div className="-mx-3.5 -mb-3 divide-y divide-slate-100 border-t border-slate-100 dark:divide-slate-800 dark:border-slate-800">
                      {rest.map(([c, v]) => (
                        <div key={c} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 px-3.5 py-1.5 text-[12px] tabular-nums">
                          <b className="font-extrabold text-slate-900 dark:text-slate-100"><bdi>{nf(v.total)} <CurrencyName code={c} /></bdi></b>
                          <span className="font-semibold"><span className="text-emerald-700 dark:text-emerald-400">{s.t("paid", "Paid")} {nf(v.paid)}</span><span className="text-slate-400"> · </span><span className="text-orange-700 dark:text-orange-400">{s.t("pending", "Pending")} {nf(v.pending)}</span></span>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          </DemoCard>

          {/* card 3 — the role card: Country-wise (super) · Branch-wise (country) · Lots & treatment (branch) */}
          {level === "branch" ? (
            <DemoCard testId="sbr-card-role" color={DEMO_CARD_COLORS[2]} icon={<Stethoscope />} title={s.t("card_lots_treatment", "Lots & treatment")} sub={scopeLabel()} right={canGoUp ? upBtn : undefined}>
              <div className={figGrid}>
                <Fig id="sbr-card-lots" color="#475569" label={s.t("card_lots", "TOTAL LOTS")} big={lotsLine} lines={[`${s.t("bills", "Purchase Bills")} ${cards.lots.bills}`, `${s.t("entries", "Goods Entries")} ${cards.lots.entries}`]} onClick={() => goTab("stock")} />
                <Fig id="sbr-card-treatment" color="#0d9488" label={s.t("card_treatment", "STOCK TREATMENT")} big={<bdi>{nf(cards.treatment.received)} {U(cards.purchase.top.unit)}</bdi>} lines={[`${s.t("treated", "Treated")} ${nf(cards.treatment.treated)}`, `${s.t("pending", "Pending")} ${nf(cards.treatment.pending)}`]} onClick={() => goTab("treatments")} />
              </div>
            </DemoCard>
          ) : (
            <DemoCard testId="sbr-card-role" color={DEMO_CARD_COLORS[2]} icon={level === "super" ? <Globe2 /> : <Building2 />} title={level === "super" ? tr("tb.country_wise", "Country-wise") : tr("tb.branch_wise", "Branch-wise")} sub={scopeLabel()} right={canGoUp ? upBtn : undefined}>
              <div className="-mx-3.5 border-t border-slate-100 dark:border-slate-800">
                <div className="grid grid-cols-[minmax(0,1fr)_auto_auto_auto] gap-x-3 bg-slate-50 px-3.5 py-1.5 text-[11px] font-extrabold uppercase tracking-[0.02em] text-slate-500 dark:bg-slate-800/60">
                  <span>{level === "super" ? s.t("col_country", "Country") : s.t("col_branch", "Branch")}</span><span className="text-end">{s.t("bills", "Purchase Bills")}</span><span className="text-end">{s.t("col_lots", "Lots")}</span><span className="text-end">{s.t("grp_remaining", "Remaining")}</span>
                </div>
                <div className="max-h-[118px] divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800" data-testid="sbr-role-rows">
                  {roleRows.length === 0 && <div className="px-3.5 py-2 text-[12px] text-slate-500">{s.t("empty", "No records match these filters.")}</div>}
                  {roleRows.map((r) => (
                    <button key={r.key} type="button" data-testid="sbr-role-row" onClick={() => pickScope(r)} title={`${r.label}: ${s.t("col_gross_short", "Gross")} ${nf(r.remainingGross)} · ${s.t("col_net_short", "Net")} ${nf(r.remainingNet)} ${U("KG")}`}
                      className="grid w-full grid-cols-[minmax(0,1fr)_auto_auto_auto] items-baseline gap-x-3 px-3.5 py-1.5 text-start text-[12.5px] tabular-nums hover:bg-cyan-50/70 dark:hover:bg-slate-800">
                      <span className="break-words font-bold text-slate-900 dark:text-slate-100">{level === "super" && flag(r.countryCode) ? <span className="me-1" aria-hidden>{flag(r.countryCode)}</span> : null}{r.label}</span>
                      <span className="text-end font-semibold text-slate-600 dark:text-slate-300">{r.bills}</span>
                      <span className="text-end font-semibold text-slate-600 dark:text-slate-300"><bdi dir="ltr">{r.lots}/{r.entries}</bdi></span>
                      <span className="whitespace-nowrap text-end font-extrabold text-orange-700"><bdi>{nf(r.remaining.qty)} {U(r.remaining.unit)}</bdi></span>
                    </button>
                  ))}
                </div>
              </div>
              <div className="-mx-3.5 -mb-3 grid grid-cols-1 divide-y divide-slate-100 border-t border-slate-100 min-[480px]:grid-cols-2 min-[480px]:divide-x min-[480px]:divide-y-0 rtl:min-[480px]:divide-x-reverse dark:divide-slate-800 dark:border-slate-800">
                <button type="button" id="sbr-card-lots" onClick={() => goTab("stock")} className="px-3.5 py-2 text-start text-[11.5px] font-semibold leading-[17px] text-slate-500 hover:bg-slate-50 dark:hover:bg-slate-800/60">
                  <span className="flex flex-wrap items-baseline gap-x-1.5 text-[11px] font-extrabold uppercase text-slate-500">{s.t("card_lots", "TOTAL LOTS")} <b className="text-[14px] text-slate-900 dark:text-slate-100">{lotsLine}</b></span>
                  {s.t("bills", "Purchase Bills")} {cards.lots.bills} · {s.t("entries", "Goods Entries")} {cards.lots.entries}
                </button>
                <button type="button" id="sbr-card-treatment" onClick={() => goTab("treatments")} className="px-3.5 py-2 text-start text-[11.5px] font-semibold leading-[17px] text-slate-500 hover:bg-slate-50 dark:hover:bg-slate-800/60">
                  <span className="flex flex-wrap items-baseline gap-x-1.5 text-[11px] font-extrabold uppercase text-slate-500">{s.t("card_treatment", "STOCK TREATMENT")} <b className="text-[14px] normal-case text-slate-900 dark:text-slate-100"><bdi>{nf(cards.treatment.received)} {U(cards.purchase.top.unit)}</bdi></b></span>
                  {s.t("treated", "Treated")} {nf(cards.treatment.treated)} · {s.t("pending", "Pending")} {nf(cards.treatment.pending)}
                </button>
              </div>
            </DemoCard>
          )}
        </DemoCards>
      </div>
    );
  };

  const Pager = () => list && list.pagination.totalPages > 1 ? (
    <div className="mt-2 flex items-center justify-between rounded-xl border bg-white px-4 py-2.5 text-[13px] font-semibold dark:bg-slate-900">
      <span>{s.t("page", "Page")} {list.pagination.page} / {list.pagination.totalPages} · {list.pagination.totalRecords}</span>
      <span className="flex gap-1.5">
        <button type="button" disabled={page <= 1} onClick={() => void load(page - 1)} className="inline-flex h-9 w-9 items-center justify-center rounded-lg border disabled:opacity-30" aria-label={s.t("prev", "Previous")}>{s.isRtl ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}</button>
        <button type="button" disabled={page >= list.pagination.totalPages} onClick={() => void load(page + 1)} className="inline-flex h-9 w-9 items-center justify-center rounded-lg border disabled:opacity-30" aria-label={s.t("next", "Next")}>{s.isRtl ? <ChevronLeft className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}</button>
      </span>
    </div>
  ) : null;

  const Empty = ({ cols }: { cols: number }) => <tr><td colSpan={Math.max(1, cols)} className="p-8 text-center text-[13px] text-slate-500">{loading ? <Loader2 className="mx-auto h-5 w-5 animate-spin" /> : s.t("empty", "No records match these filters.")}</td></tr>;
  const LotLink = ({ type, billId, lotNo, label }: { type: string; billId: string; lotNo: string; label?: string }) => (
    <button type="button" data-testid="sbr-lot-link" onClick={() => setLotRef({ type, billId, lotNo })} className="whitespace-nowrap font-bold text-blue-700 underline-offset-2 hover:underline dark:text-blue-300">{label ?? (lotNo === "—" ? s.t("not_loaded_lot", "Not loaded") : lotNo)}</button>
  );
  const BillLink = ({ type, id, no }: { type: string; id: string; no: string }) => (
    <button type="button" data-testid="sbr-bill-link" onClick={() => openBill(type, id)} className="whitespace-nowrap font-black text-blue-700 underline-offset-2 hover:underline dark:text-blue-300" dir="ltr">{no}</button>
  );
  const notLinked = <span className="whitespace-nowrap text-amber-700">{s.t("not_linked", "Not linked to a lot")}</span>;

  // ── ⚙ Columns: every column of each table is listed; action columns always stay ──
  const defs = (pairs: Array<[string, string] | false>): ColDef[] => pairs.filter((p): p is [string, string] => Boolean(p)).map(([key, label]) => ({ key, label }));
  const billCols = defs([["sno", s.t("col_sno", "S.No")], ["bill", s.t("col_purchase_bill", "Purchase Bill")], ["date", s.t("col_date", "Date")], ["type", s.t("col_type", "Type")], ["account", s.t("col_account", "Purchase Account")], ["country", s.t("col_country", "Country")], ["branch", s.t("col_branch", "Branch")], ["origin", s.t("col_origin", "Origin Country")], ["lots", s.t("col_lots", "Lots")], ["entries", s.t("col_entries", "Entries")], ["purchased", s.t("grp_purchased", "Purchased")], ["sold", s.t("grp_sold", "Sold")], ["remaining", s.t("grp_remaining", "Remaining")], ["payment", s.t("col_payment", "Payment")], ["journal", s.t("col_journal", "Journal")]]);
  const saleCols = (withBill: boolean) => defs([["sno", s.t("col_sno", "S.No")], ["sales_bill", s.t("col_sales_bill", "Sales Bill No")], ["date", s.t("col_sales_date", "Sales Date")], ["sale_type", s.t("col_sales_type", "Sales Type")], ["seller", s.t("col_seller", "Seller Sales Account")], ["buyer", s.t("col_buyer", "Buyer / Customer Account")], ["truck", s.t("col_truck", "Truck Bill No")], withBill && ["bill", s.t("col_purchase_bill", "Purchase Bill")], ["lot", s.t("col_lot_entry", "Lot & Entry No")], ["qty", s.t("col_sold_qty", "Sold Quantity")], ["gross", s.t("col_gross", "Gross Weight (KG)")], ["net", s.t("col_net", "Net Weight (KG)")], money && ["amount", s.t("col_amount", "Amount")], ["status", s.t("col_status", "Status")]]);
  const balCols = (withBill: boolean) => defs([["sno", s.t("col_sno", "S.No")], withBill && ["bill", s.t("col_purchase_bill", "Purchase Bill")], ["lot", s.t("col_lot_entry", "Lot & Entry No")], ["goods", s.t("col_goods", "Goods Name")], ["brand", s.t("col_brand", "Brand")], ["size", s.t("col_size", "Size")], ["purchased", s.t("grp_purchased", "Purchased")], ["sold", s.t("grp_sold", "Sold")], ["adjusted", s.t("col_adjusted", "Adjusted / Transferred")], ["remaining", s.t("grp_remaining", "Remaining")], ["status", s.t("col_status", "Status")]]);
  const payCols = defs([["bill", s.t("col_purchase_bill_no", "Purchase Bill Number")], ["supplier", s.t("col_supplier", "Supplier Account")], ["purchase_amount", s.t("col_purchase_amount", "Purchase Amount")], ["currency", s.t("col_currency", "Currency")], ["exchange", s.t("col_exchange", "Exchange Rate")], ["paid", s.t("col_paid", "Paid Amount")], ["remaining", s.t("col_remaining_payable", "Remaining Payable")], ["pay_date", s.t("col_pay_date", "Payment Date")], ["method", s.t("col_pay_method", "Payment Method")], ["payment", s.t("col_pay_amount", "Payment")], ["status", s.t("col_pay_status", "Payment Status")]]);
  const trCols = (withBill: boolean) => defs([["goods", s.t("col_goods", "Goods Name")], ["lot", s.t("col_lot", "Lot Number")], withBill && ["bill", s.t("col_purchase_bill", "Purchase Bill")], ["ttype", s.t("col_treatment_type", "Treatment Type")], ["tdate", s.t("col_treatment_date", "Treatment Date")], ["received", s.t("col_tr_received", "Qty Received for Treatment")], ["treated", s.t("col_tr_treated", "Qty Treated")], ["pending", s.t("col_tr_pending", "Qty Pending")], ["loss", s.t("col_tr_loss", "Treatment Loss / Adjustment")], ["final", s.t("col_tr_final", "Final Quantity")], ["wh", s.t("col_wh_branch", "Warehouse / Branch")], ["status", s.t("col_tr_status", "Treatment Status")]]);
  const ALL = (_k: string) => true;
  const colsBtn = (testId: string, cols: ColDef[], c: { show: (k: string) => boolean; toggle: (k: string) => void; reset: () => void }) => <ColumnsButton testId={testId} cols={cols} show={c.show} toggle={c.toggle} reset={c.reset} label={tr("common.columns", "Columns")} resetLabel={tr("brl.show_all", "Show all")} />;

  // ── list views ──
  const BillsTable = () => {
    const rows = (rowsOf(tab) ?? []) as BillSummary[];
    const v = colBills.show;
    const shown = billCols.filter((c) => v(c.key));
    const endKeys = ["sno", "lots", "entries", "purchased", "sold", "remaining"];
    return (
      <DemoTablePanel>
        <DemoListBar testId="sbr-bills-bar" level={level} title={s.t("tab_bills", "Purchase Bill Journal")} suffix={scopeLabel()} count={list && list.view === "bills" ? list.pagination.totalRecords : rows.length}>{colsBtn("sbr-cols-bills", billCols, colBills)}</DemoListBar>
        <div className="overflow-x-auto">
        <table className="w-full min-w-[900px] border-collapse" data-testid="sbr-bills-table">
          <thead><tr>{shown.map((c) => <th key={c.key} className={`${colHead} ${endKeys.includes(c.key) ? "!text-end" : ""}`}>{c.label}</th>)}</tr></thead>
          <tbody>
            {rows.length === 0 && <Empty cols={shown.length} />}
            {rows.map((r, i) => (
              <tr key={r.id} data-testid="sbr-bill-row" className="even:bg-slate-50/50 hover:bg-blue-50/60 dark:even:bg-slate-800/30 dark:hover:bg-slate-800/60">
                {v("sno") && <td className={num}>{(page - 1) * LIMIT + i + 1}</td>}
                {v("bill") && <td className={cell}><BillLink type={r.type} id={r.id} no={r.billNo} />{r.manualBillNo && <div className="text-[11px] text-slate-500" dir="ltr">{r.manualBillNo}</div>}</td>}
                {v("date") && <td className={`${cell} whitespace-nowrap`} dir="ltr">{dt(r.date)}</td>}
                {v("type") && <td className={cell}><span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-bold ${r.type === "booking" ? "border-blue-200 bg-blue-50 text-blue-800 dark:border-blue-800 dark:bg-blue-950/50 dark:text-blue-200" : "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200"}`}><i className={`h-1.5 w-1.5 rounded-full ${r.type === "booking" ? "bg-blue-600" : "bg-emerald-600"}`} aria-hidden />{typeLabel(r.type)}</span></td>}
                {v("account") && <td className={`${cell} min-w-[180px]`}>{r.purchaseAccountName || "—"}</td>}
                {v("country") && <td className={`${cell} whitespace-nowrap`}>{r.countryName}</td>}
                {v("branch") && <td className={`${cell} whitespace-nowrap`}>{r.branchName}</td>}
                {v("origin") && <td className={`${cell} whitespace-nowrap`}>{r.originCountry || "—"}</td>}
                {v("lots") && <td className={num}>{r.totals.lots}</td>}
                {v("entries") && <td className={num}>{r.totals.entries}</td>}
                {v("purchased") && <td className={num}>{nf(r.totals.purchased.qty)}</td>}
                {v("sold") && <td className={num}>{nf(r.totals.sold.qty)}</td>}
                {v("remaining") && <td className={`${num} font-black`}>{nf(r.totals.remaining.qty)}</td>}
                {v("payment") && <td className={cell}>{money ? <span className="whitespace-nowrap tabular-nums">{r.paid != null ? nf(r.paid) : "—"} / {r.amount != null ? nf(r.amount) : "—"} <CurrencyName code={r.currency} /></span> : s.t("not_shown", "Not Shown")}</td>}
                {v("journal") && <td className={cell}><button type="button" data-testid="sbr-view-journal" title={s.t("view_journal", "View Full Journal")} onClick={() => openBill(r.type, r.id)} className="inline-flex h-7 items-center gap-1 whitespace-nowrap rounded-md bg-blue-600 px-2.5 text-[12px] font-bold text-white shadow-sm hover:bg-blue-700"><Eye className="h-3.5 w-3.5" />{s.t("view", "View")}</button></td>}
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      </DemoTablePanel>
    );
  };

  const SalesTable = ({ rows, withBill = true, v = ALL }: { rows: BalanceSale[]; withBill?: boolean; v?: (k: string) => boolean }) => {
    const counted = rows.filter((x) => x.status === "completed" || x.status === "issued");
    const cols = saleCols(withBill).filter((c) => v(c.key));
    const firstNum = cols.findIndex((c) => c.key === "qty" || c.key === "gross" || c.key === "net");
    const leadN = firstNum < 0 ? cols.length : firstNum;
    const numN = ["qty", "gross", "net"].filter((k) => v(k)).length;
    const afterN = cols.length - leadN - numN + 1;
    return (
      <div className="overflow-x-auto">
        <table className="w-full min-w-[900px] border-collapse" data-testid="sbr-sales-table">
          <thead><tr>{cols.map((c) => <th key={c.key} className={`${colHead} ${["sno", "qty", "gross", "net", "amount"].includes(c.key) ? "!text-end" : ""}`}>{c.label}</th>)}<th className={colHead} /></tr></thead>
          <tbody>
            {rows.length === 0 && <Empty cols={cols.length + 1} />}
            {rows.map((r, i) => (
              <tr key={r.id} data-testid="sbr-sale-row" className={r.status === "cancelled" ? "opacity-50 line-through" : "even:bg-slate-50/50 hover:bg-emerald-50/50 dark:even:bg-slate-800/30"}>
                {v("sno") && <td className={num}>{i + 1}</td>}
                {v("sales_bill") && <td className={`${cell} whitespace-nowrap font-bold`} dir="ltr">{r.salesBillNo}</td>}
                {v("date") && <td className={`${cell} whitespace-nowrap`} dir="ltr">{dt(r.date)}</td>}
                {v("sale_type") && <td className={`${cell} whitespace-nowrap`}>{r.saleType}</td>}
                {v("seller") && <td className={cell}>{r.sellerAccount || "—"}</td>}
                {v("buyer") && <td className={cell}>{r.buyerAccount || "—"}</td>}
                {v("truck") && <td className={`${cell} whitespace-nowrap`}>{r.truckBillNo || "—"}</td>}
                {withBill && v("bill") && <td className={cell}>{r.billId && r.billType ? <BillLink type={r.billType} id={r.billId} no={r.billNo ?? ""} /> : notLinked}</td>}
                {v("lot") && <td className={cell}>{r.linked && r.billId && r.billType && r.lotNo !== "—" ? <LotLink type={r.billType} billId={r.billId} lotNo={r.lotNo} label={r.lotEntryLabel} /> : r.linked ? "—" : notLinked}</td>}
                {v("qty") && <td className={num}>{nf(r.qty)} {U(r.unit)}</td>}
                {v("gross") && <td className={num}>{kg(r.gross)}</td>}
                {v("net") && <td className={num}>{kg(r.net)}</td>}
                {money && v("amount") && <td className={num}><CurrencyText text={r.amount != null ? `${nf(r.amount)} ${r.currency}` : "—"} /></td>}
                {v("status") && <td className={`${cell} whitespace-nowrap`}>{saleStatus(r.status)}</td>}
                <td className={cell}><button type="button" onClick={() => void printSalesBill(r.salesBillNo)} title={s.t("print_sales_bill", "Print this sales bill report")} className="inline-flex h-8 w-8 items-center justify-center rounded-lg border hover:bg-slate-50"><Printer className="h-3.5 w-3.5" /></button></td>
              </tr>
            ))}
            {rows.length > 0 && (
              <tr className="bg-green-700 text-white">
                {leadN > 0 && <td colSpan={leadN} className="px-2.5 py-2 text-[13px] font-extrabold">{s.t("total_sales", "TOTAL SALES")} ({counted.length})</td>}
                {v("qty") && <td className={`${num} font-extrabold text-white`}>{nf(counted.reduce((a, x) => a + x.qty, 0))}</td>}
                {v("gross") && <td className={`${num} font-extrabold text-white`}>{nf(counted.reduce((a, x) => a + x.gross, 0))}</td>}
                {v("net") && <td className={`${num} font-extrabold text-white`}>{nf(counted.reduce((a, x) => a + x.net, 0))}</td>}
                <td colSpan={Math.max(1, afterN)} />
              </tr>
            )}
          </tbody>
        </table>
      </div>
    );
  };

  const BalanceTable = ({ rows, withBill, v = ALL }: { rows: Array<BalanceEntry & Partial<StockRow>>; withBill: boolean; v?: (k: string) => boolean }) => {
    const leadKeys = ["sno", ...(withBill ? ["bill"] : []), "lot", "goods", "brand", "size"].filter((k) => v(k));
    const groups = (["purchased", "sold", "remaining"] as const).filter((k) => v(k));
    const total = leadKeys.length + groups.length * 3 + (v("adjusted") ? 1 : 0) + (v("status") ? 1 : 0) + 1;
    const leadHead: Record<string, string> = { sno: s.t("col_sno", "S.No"), bill: s.t("col_purchase_bill", "Purchase Bill"), lot: s.t("col_lot_entry", "Lot & Entry No"), goods: s.t("col_goods", "Goods Name"), brand: s.t("col_brand", "Brand"), size: s.t("col_size", "Size") };
    const grpHead = (k: "purchased" | "sold" | "remaining") => <th key={k} colSpan={3} className={`${colHead} !text-center`}>{k === "purchased" ? s.t("grp_purchased", "Purchased") : k === "sold" ? s.t("grp_sold", "Sold") : s.t("grp_remaining", "Remaining")}</th>;
    return (
      <div className="overflow-x-auto">
        <table className="w-full min-w-[960px] border-collapse" data-testid="sbr-balance-table">
          <thead>
            <tr>
              {leadKeys.map((k) => <th key={k} rowSpan={2} className={`${colHead} ${k === "sno" ? "!text-end" : ""}`}>{leadHead[k]}</th>)}
              {v("purchased") && grpHead("purchased")}{v("sold") && grpHead("sold")}
              {v("adjusted") && <th rowSpan={2} className={`${colHead} !text-end`}>{s.t("col_adjusted", "Adjusted / Transferred")}</th>}
              {v("remaining") && grpHead("remaining")}
              {v("status") && <th rowSpan={2} className={colHead}>{s.t("col_status", "Status")}</th>}
              <th rowSpan={2} className={colHead} />
            </tr>
            <tr>{groups.flatMap((g) => [s.t("col_qty_short", "Qty"), s.t("col_gross_short", "Gross"), s.t("col_net_short", "Net")].map((h, i) => <th key={`${g}${i}`} className={`${colHead} !text-end`}>{h}</th>))}</tr>
          </thead>
          <tbody>
            {rows.length === 0 && <Empty cols={total} />}
            {rows.map((e, i) => (
              <tr key={e.entryId} data-testid="sbr-balance-row" data-status={e.status} className="even:bg-slate-50/50 hover:bg-orange-50/50 dark:even:bg-slate-800/30">
                {v("sno") && <td className={num}>{i + 1}</td>}
                {withBill && v("bill") && <td className={cell}>{e.billId && e.billType ? <BillLink type={e.billType} id={e.billId} no={e.billNo ?? ""} /> : "—"}</td>}
                {v("lot") && <td className={cell}>{e.billId && e.billType ? <LotLink type={e.billType} billId={e.billId} lotNo={e.lotNo} label={lotLabel(e)} /> : <span className="whitespace-nowrap">{lotLabel(e)}</span>}</td>}
                {v("goods") && <td className={`${cell} whitespace-nowrap font-bold`}>{e.goodsName}</td>}
                {v("brand") && <td className={cell}>{e.brand || "—"}</td>}
                {v("size") && <td className={cell}>{e.size || "—"}</td>}
                {v("purchased") && <><td className={num}>{nf(e.purchased.qty)}</td><td className={num}>{kg(e.purchased.gross)}</td><td className={num}>{kg(e.purchased.net)}</td></>}
                {v("sold") && <><td className={num}>{nf(e.sold.qty)}</td><td className={num}>{kg(e.sold.gross)}</td><td className={num}>{kg(e.sold.net)}</td></>}
                {v("adjusted") && <td className={num}>{nf(e.adjusted.qty + e.transferred.qty)}</td>}
                {v("remaining") && <><td className={`${num} font-black text-orange-700`}>{nf(e.remaining.qty)}</td><td className={num}>{kg(e.remaining.gross)}</td><td className={num}>{kg(e.remaining.net)}</td></>}
                {v("status") && <td className={cell}>{statusPill(e.status)}{e.reservedQty > 0 && <div className="mt-1 whitespace-nowrap text-[11px] text-violet-700">{s.t("reserved", "Reserved")}: {nf(e.reservedQty)}</div>}</td>}
                <td className={cell}>{perms.add && e.remaining.qty > 0 && e.billId && e.billType && e.lotNo !== "—" && <button type="button" data-testid="sbr-add-treatment" onClick={() => setTreatTarget({ billType: e.billType!, billId: e.billId!, billNo: e.billNo ?? "", lotNo: e.lotNo, entry: e })} title={s.t("add_treatment", "Record treatment")} className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-teal-300 text-teal-700 hover:bg-teal-50"><Plus className="h-3.5 w-3.5" /></button>}</td>
              </tr>
            ))}
            {rows.length > 0 && (() => {
              const S = (fn: (x: BalanceEntry) => number) => rows.reduce((a, x) => a + fn(x), 0);
              const vals = [
                ...(v("purchased") ? [S((x) => x.purchased.qty), S((x) => x.purchased.gross), S((x) => x.purchased.net)] : []),
                ...(v("sold") ? [S((x) => x.sold.qty), S((x) => x.sold.gross), S((x) => x.sold.net)] : []),
                ...(v("adjusted") ? [S((x) => x.adjusted.qty + x.transferred.qty)] : []),
                ...(v("remaining") ? [S((x) => x.remaining.qty), S((x) => x.remaining.gross), S((x) => x.remaining.net)] : []),
              ];
              return <tr className="bg-orange-600 text-white">{leadKeys.length > 0 && <td colSpan={leadKeys.length} className="px-2.5 py-2 text-[13px] font-extrabold">{s.t("grand_total", "GRAND TOTAL")} ({rows.length})</td>}{vals.map((x, i) => <td key={i} className={`${num} font-extrabold text-white`}>{nf(x)}</td>)}<td colSpan={(v("status") ? 1 : 0) + 1} /></tr>;
            })()}
          </tbody>
        </table>
      </div>
    );
  };

  const TreatmentTable = ({ rows, withBill, flat, v = ALL }: { rows: BalanceTreatment[]; withBill: boolean; flat?: boolean; v?: (k: string) => boolean }) => {
    const cols = trCols(withBill).filter((c) => v(c.key));
    return (
      <div className={flat ? "overflow-x-auto" : "overflow-x-auto rounded-xl border bg-white dark:bg-slate-900"}>
        <table className="w-full min-w-[960px] border-collapse" data-testid="sbr-treatment-table">
          <thead><tr>{cols.map((c) => <th key={c.key} className={`${colHead} ${["received", "treated", "pending", "loss", "final"].includes(c.key) ? "!text-end" : ""}`}>{c.label}</th>)}<th className={colHead} /></tr></thead>
          <tbody>
            {rows.length === 0 && <Empty cols={cols.length + 1} />}
            {rows.map((r) => (
              <tr key={r.id} data-testid="sbr-treatment-row" className={r.status === "cancelled" ? "opacity-50 line-through" : "even:bg-slate-50/50 dark:even:bg-slate-800/30"}>
                {v("goods") && <td className={`${cell} whitespace-nowrap font-bold`}>{r.goodsName}</td>}
                {v("lot") && <td className={cell}><LotLink type={r.billType} billId={r.billId} lotNo={r.lotNo} /></td>}
                {withBill && v("bill") && <td className={cell}><BillLink type={r.billType} id={r.billId} no={r.billNo} /></td>}
                {v("ttype") && <td className={`${cell} whitespace-nowrap`}>{r.treatmentType}</td>}
                {v("tdate") && <td className={`${cell} whitespace-nowrap`} dir="ltr">{dt(r.treatmentDate)}</td>}
                {v("received") && <td className={num}>{nf(r.received)} {U(r.unit)}</td>}
                {v("treated") && <td className={num}>{nf(r.treated)}</td>}
                {v("pending") && <td className={num}>{nf(r.pending)}</td>}
                {v("loss") && <td className={num}>{nf(r.loss)}</td>}
                {v("final") && <td className={num}>{nf(r.finalQty)}</td>}
                {v("wh") && <td className={cell}>{[r.warehouseName, r.branchName].filter(Boolean).join(" · ") || "—"}</td>}
                {v("status") && <td className={`${cell} whitespace-nowrap`}>{trStatus(r.status)}</td>}
                <td className={cell}><div className="flex gap-1">{perms.edit && r.status !== "cancelled" && <button type="button" data-testid="sbr-edit-treatment" onClick={() => setEditTreat(r)} className="whitespace-nowrap rounded-lg border px-2 py-1 text-[12px] font-bold hover:bg-slate-50">{s.t("update", "Update")}</button>}{perms.delete && r.status !== "cancelled" && <button type="button" data-testid="sbr-cancel-treatment" onClick={() => setCancelTreat(r)} className="whitespace-nowrap rounded-lg border border-red-300 px-2 py-1 text-[12px] font-bold text-red-700 hover:bg-red-50">{s.t("cancel_treatment", "Cancel")}</button>}</div></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  };

  const PaymentsTable = () => {
    const rows = (rowsOf(tab) ?? []) as PaymentRow[];
    const v = colPay.show;
    const cols = payCols.filter((c) => v(c.key));
    return (
      <div className="overflow-x-auto">
        <table className="w-full min-w-[960px] border-collapse" data-testid="sbr-payments-table">
          <thead><tr>{cols.map((c) => <th key={c.key} className={`${colHead} ${["purchase_amount", "exchange", "paid", "remaining", "payment"].includes(c.key) ? "!text-end" : ""}`}>{c.label}</th>)}</tr></thead>
          <tbody>
            {rows.length === 0 && <Empty cols={cols.length} />}
            {rows.map((r) => (
              <tr key={r.id} className="even:bg-slate-50/50 hover:bg-violet-50/50 dark:even:bg-slate-800/30">
                {v("bill") && <td className={cell}><BillLink type={r.billType} id={r.billId} no={r.billNo} /></td>}
                {v("supplier") && <td className={cell}>{r.supplierAccount || "—"}</td>}
                {v("purchase_amount") && <td className={num}>{money && r.purchaseAmount != null ? nf(r.purchaseAmount) : money ? "—" : s.t("not_shown", "Not Shown")}</td>}
                {v("currency") && <td className={`${cell} whitespace-nowrap`}><CurrencyName code={r.billCurrency} /></td>}
                {v("exchange") && <td className={num}>{r.billExchangeRate != null ? nf(r.billExchangeRate, 4) : "—"}</td>}
                {v("paid") && <td className={num}>{money && r.paidTotal != null ? nf(r.paidTotal) : "—"}</td>}
                {v("remaining") && <td className={num}>{money && r.remainingPayable != null ? nf(r.remainingPayable) : "—"}</td>}
                {v("pay_date") && <td className={`${cell} whitespace-nowrap`} dir="ltr">{dt(r.date)}</td>}
                {v("method") && <td className={cell}>{[r.kind, r.method].filter(Boolean).join(" · ") || "—"}</td>}
                {v("payment") && <td className={num}>{money && r.status !== "none" ? nf(r.amount) : "—"}</td>}
                {v("status") && <td className={`${cell} whitespace-nowrap`}>{payStatus(r.status === "none" ? r.billPaymentStatus || "none" : r.status)}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  };

  // ── one bill: the journal of the approved design ──
  const BillView = () => {
    if (!bill) return null;
    const b = bill.bill, c = bill.cards;
    const qtyOf = (v: number) => <bdi className="whitespace-nowrap">{nf(v)} {c.purchase.top.unit}</bdi>;
    const kv = (rows: Array<[string, React.ReactNode]>) => <dl className="grid grid-cols-[auto_1fr] content-start gap-x-3 gap-y-0.5 text-[13px] leading-5">{rows.map(([k, v]) => <React.Fragment key={k}><dt className="text-slate-500">{k}</dt><dd className="font-bold text-slate-900 dark:text-slate-100">{v || "—"}</dd></React.Fragment>)}</dl>;
    const panel = (title: string, icon: React.ReactNode, body: React.ReactNode) => <div className="overflow-hidden rounded-xl border border-blue-200 bg-white dark:border-slate-700 dark:bg-slate-900"><div className="flex items-center gap-2 border-b border-blue-200 bg-blue-50 px-3 py-2 text-[12px] font-black uppercase tracking-wide text-blue-900 dark:bg-slate-800 dark:text-blue-200">{icon}{title}</div><div className="px-3 py-2">{body}</div></div>;
    const sec = (cls: string, title: string, body: React.ReactNode, extra?: React.ReactNode) => <section className="overflow-hidden rounded-xl border bg-white dark:bg-slate-900"><div className={`flex items-center justify-between gap-2 px-3 py-2 text-[14px] font-black text-white ${cls}`}><span>{title}</span>{extra}</div>{body}</section>;
    return (
      <div className="space-y-4" data-testid="sbr-bill-view">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-[17px] font-black" dir="ltr">{b.billNo}</h2>
          <span className={`rounded-full px-2.5 py-0.5 text-[12px] font-bold ${b.type === "booking" ? "bg-blue-100 text-blue-900" : "bg-emerald-100 text-emerald-900"}`}>{typeLabel(b.type)}</span>
        </div>
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-[1fr_.8fr_1.5fr]">
          {panel(s.t("p_bill_info", "PURCHASE BILL INFORMATION"), <FileText className="h-4 w-4" />, kv([[s.t("bill_no", "Purchase Bill No"), <span key="bill_no" dir="ltr">{b.billNo}{b.manualBillNo ? ` / ${b.manualBillNo}` : ""}</span>], [s.t("bill_date", "Purchase Date"), <span key="bill_date" dir="ltr">{dt(b.date)}</span>], [s.t("bill_type", "Purchase Type"), typeLabel(b.type)], [s.t("bill_account", "Purchase Account"), b.purchaseAccountName], [s.t("bill_account_details", "Account Details"), b.purchaseAccountDetails], [s.t("company", "Company"), b.companyName], [s.t("col_country", "Country"), b.countryName], [s.t("col_city", "City"), b.cityName], [s.t("col_branch", "Branch"), b.branchName]]))}
          {panel(s.t("p_origin", "ORIGIN & SUMMARY"), <Boxes className="h-4 w-4" />, kv([[s.t("col_origin", "Origin Country"), b.originCountry ? `${b.originCountry}` : ""], [s.t("t_lots", "Total Lots"), String(b.totals.lots)], [s.t("t_entries", "Total Goods Entries"), String(b.totals.entries)], [s.t("t_purchase_qty", "Total Purchase Quantity"), `${nf(b.totals.purchased.qty)} ${c.purchase.top.unit}`], [s.t("t_gross", "Total Gross Weight"), `${nf(b.totals.purchased.gross)} ${U("KG")}`], [s.t("t_net", "Total Net Weight"), `${nf(b.totals.purchased.net)} ${U("KG")}`]]))}
          {panel(s.t("p_other", "OTHER INFORMATION"), <ClipboardList className="h-4 w-4" />, (
            <div className="grid gap-x-6 gap-y-1 sm:grid-cols-2" data-testid="sbr-bill-totals">
              {kv([
                [s.t("t_purchase_qty", "Total Purchase Quantity"), qtyOf(c.purchase.qty)], [s.t("t_sales_qty", "Total Sales Quantity"), qtyOf(c.sales.qty)], [s.t("t_remaining_qty", "Remaining Quantity"), <span key="r" className="text-orange-700">{qtyOf(c.remaining.qty)}</span>],
                [s.t("t_transferred", "Total Transferred"), qtyOf(b.totals.transferred.qty)], [s.t("t_loaded", "Total Loading"), b.type === "booking" ? qtyOf(b.entries.reduce((a, e) => a + (e.loadingRecordId ? e.purchased.qty : 0), 0)) : "—"],
              ])}
              {kv([
                [s.t("total_amount", "Total Amount"), money && b.amount != null ? <bdi key="a">{nf(b.amount)} <CurrencyName code={b.currency} /></bdi> : s.t("not_shown", "Not Shown")], [s.t("paid_amount", "Paid Amount"), money && b.paid != null ? nf(b.paid) : "—"], [s.t("pending_amount", "Pending Amount"), money && b.pending != null ? nf(b.pending) : "—"],
                [s.t("exchange_rate", "Exchange Rate"), money && b.exchangeRate != null ? nf(b.exchangeRate, 4) : s.t("not_shown", "Not Shown")], [s.t("remarks", "Remarks"), b.remarks],
              ])}
            </div>
          ))}
        </div>
        <div className="min-w-0 space-y-4">
            {sec("bg-blue-700", `1. ${s.t("s_purchase_entries", "PURCHASE GOODS ENTRY DETAILS")}`, (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[800px] border-collapse" data-testid="sbr-entry-table">
                  <thead><tr>{[s.t("col_sno", "S.No"), s.t("col_lot_entry", "Lot & Entry No"), s.t("col_goods", "Goods Name"), s.t("col_brand", "Brand"), s.t("col_size", "Size"), s.t("col_qty", "Quantity"), s.t("col_gross", "Gross Weight (KG)"), s.t("col_net", "Net Weight (KG)"), ...(money ? [s.t("col_unit_price", "Unit Price"), s.t("col_amount", "Amount")] : []), ""].map((h, i) => <th key={i} className={colHead}>{h}</th>)}</tr></thead>
                  <tbody>
                    {b.entries.length === 0 && <Empty cols={11} />}
                    {b.entries.map((e, i) => (
                      <tr key={e.entryId} data-testid="sbr-entry-row">
                        <td className={num}>{i + 1}</td><td className={cell}><LotLink type={b.type} billId={b.id} lotNo={e.lotNo} label={lotLabel(e)} /></td><td className={`${cell} font-bold`}>{e.goodsName || "—"}</td><td className={cell}>{e.brand || "—"}</td><td className={cell}>{e.size || "—"}</td>
                        <td className={num}>{nf(e.purchased.qty)} {U(e.unit)}</td><td className={num}>{kg(e.purchased.gross)}</td><td className={num}>{kg(e.purchased.net)}</td>
                        {money && <><td className={num}>{e.unitPrice != null ? nf(e.unitPrice) : "—"}</td><td className={num}>{e.amount != null ? nf(e.amount) : "—"}</td></>}
                        <td className={cell}>{perms.add && e.remaining.qty > 0 && e.lotNo !== "—" && <button type="button" data-testid="sbr-add-treatment" onClick={() => setTreatTarget({ billType: b.type, billId: b.id, billNo: b.billNo, lotNo: e.lotNo, entry: e })} title={s.t("add_treatment", "Record treatment")} className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-teal-300 text-teal-700 hover:bg-teal-50"><Stethoscope className="h-3.5 w-3.5" /></button>}</td>
                      </tr>
                    ))}
                    {b.entries.length > 0 && <tr className="bg-blue-700 text-white"><td colSpan={5} className="px-2.5 py-2 text-[13px] font-extrabold">{s.t("grand_total", "GRAND TOTAL")} ({b.entries.length})</td><td className={`${num} font-extrabold text-white`}>{nf(b.totals.purchased.qty)}</td><td className={`${num} font-extrabold text-white`}>{nf(b.totals.purchased.gross)}</td><td className={`${num} font-extrabold text-white`}>{nf(b.totals.purchased.net)}</td>{money && <><td /><td className={`${num} font-extrabold text-white`}>{b.amount != null ? nf(b.amount) : "—"}</td></>}<td /></tr>}
                  </tbody>
                </table>
              </div>
            ))}
            {sec("bg-green-700", `2. ${s.t("s_sales", "SALES DETAILS (AGAINST THIS PURCHASE BILL)")}`, <SalesTable rows={b.sales} withBill={false} />)}
            {sec("bg-orange-600", `3. ${s.t("s_lotwise", "LOT-WISE REMAINING BALANCE (BY ENTRY)")}`, <BalanceTable rows={b.entries} withBill={false} />)}
            {b.treatments.length > 0 && sec("bg-teal-700", s.t("s_treatments", "TREATMENT HISTORY"), <TreatmentTable rows={b.treatments} withBill={false} />)}
        </div>
      </div>
    );
  };

  const tabs: Array<{ key: TabKey; label: string; icon: React.ComponentType<any> }> = [
    { key: "bills", label: s.t("tab_bills", "Purchase Bill Journal"), icon: FileText }, { key: "sales", label: s.t("tab_sales", "Sales Details"), icon: Truck }, { key: "stock", label: s.t("tab_stock", "Stock Summary"), icon: Boxes },
    { key: "payments", label: s.t("tab_payments", "Payment Report"), icon: Wallet }, { key: "treatments", label: s.t("tab_treatments", "Treatment Report"), icon: Stethoscope },
  ];
  const activeFilterCount = Object.entries(applied).filter(([k, v]) => v && k !== "search").length;
  const reportDate = new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
  const current = tabs.find((t) => t.key === tab)!;
  const goBack = () => { if (billRef) closeBill(); else nav.back(); };
  const runMenu = (fn: () => void) => { setMenuOpen(false); fn(); };
  const iconBtn = "inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[9px] border border-white/30 bg-white/10 text-white hover:bg-white/20";
  const menuItem = (testId: string, icon: React.ReactNode, label: string, onSelect: () => void, opt: { disabled?: boolean; checked?: boolean } = {}) => (
    <button type="button" role={opt.checked === undefined ? "menuitem" : "menuitemradio"} aria-checked={opt.checked} data-testid={testId} disabled={opt.disabled} onClick={() => runMenu(onSelect)} className={`flex min-h-[42px] w-full items-center gap-2.5 px-3.5 text-start text-[13px] font-bold hover:bg-slate-50 disabled:opacity-50 dark:hover:bg-slate-800 ${opt.checked ? "text-blue-700 dark:text-blue-300" : ""}`}>{icon}<span className="flex-1">{label}</span>{opt.checked && <CheckCircle2 className="h-4 w-4" aria-hidden />}</button>
  );
  const roleChip = level === "super" ? tr("reg.view_super", "Super Admin View") : level === "country" ? tr("reg.view_country", "Country View") : tr("reg.view_branch", "Branch View");
  const RoleIcon = level === "super" ? Globe2 : level === "country" ? Building2 : MapPin;

  return (
    <div dir={s.dir} data-testid="stock-balance-report" data-level={level} className="mx-auto max-w-[1920px] space-y-3 p-3 sm:p-5">
      {/* ONE thin top line on the design kit: Back · title · role chip · search · report switcher · Filter · ⋮ · ✕.
          data-page-chrome: this page draws its own Back / ⋮ / Close, so the global page bar steps aside.
          data-view-toggle-in-menu: list / card view lives in the ⋮ menu, so no second toggle is drawn. */}
      <div data-page-chrome data-view-toggle-in-menu className="no-print">
      <DemoTopBar testId="sbr-top" level={level} chips={[<span key="role" data-testid="sbr-role-chip" className="inline-flex items-center gap-1"><RoleIcon aria-hidden />{roleChip}</span>, <bdi key="scope">{scopeLabel()}</bdi>]}
        title={<span className="inline-flex items-center gap-2.5"><button type="button" data-testid="sbr-back" onClick={goBack} title={billRef ? s.t("back_to_list", "Back to all bills") : undefined} className={demoGhostBtn}><ArrowLeft className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden /><span className="max-sm:sr-only">{tr("pa.back", "Back")}</span></button><span>{s.t("title_short", "Goods movement and stock")}</span></span>}>
        <form role="search" onSubmit={(e) => { e.preventDefault(); apply(); }} className="relative w-full min-w-0 sm:w-64 xl:w-80">
          <button type="button" onClick={apply} aria-label={s.t("search", "Search")} className="absolute start-0 top-0 inline-flex h-8 w-8 items-center justify-center text-slate-500"><Search className="h-3.5 w-3.5" aria-hidden /></button>
          <input data-testid="sbr-search" value={f.search} onChange={(e) => setF({ ...f, search: e.target.value })} aria-label={s.t("search_ph", "Search purchase bill, goods, lot, brand, origin…")} placeholder={s.t("search_ph", "Search purchase bill, goods, lot, brand, origin…")} className={`h-8 w-full rounded-[9px] border-0 bg-white text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-white/60 ps-8 ${f.search || applied.search ? "pe-8" : "pe-3"}`} />
          {(f.search || applied.search) && <button type="button" data-testid="sbr-search-clear" aria-label={s.t("clear", "Clear")} onClick={() => { setF({ ...f, search: "" }); if (applied.search) { setLoading(true); setApplied({ ...applied, search: "" }); setPage(1); } }} className="absolute end-0 top-0 inline-flex h-8 w-8 items-center justify-center text-slate-500"><X className="h-3.5 w-3.5" aria-hidden /></button>}
        </form>
        {/* the five reports: one small switcher */}
        <div ref={tabsRef} className="relative">
          <button type="button" data-testid="sbr-tabs-toggle" aria-haspopup="menu" aria-expanded={tabsOpen} onClick={() => setTabsOpen((v) => !v)} className={demoWhiteBtn}><current.icon className="h-3.5 w-3.5" aria-hidden />{billRef ? s.t("tab_bills", "Purchase Bill Journal") : current.label}<ChevronDown className={`h-4 w-4 transition-transform ${tabsOpen ? "rotate-180" : ""}`} aria-hidden /></button>
          {tabsOpen && (
            <div role="menu" data-testid="sbr-tabs" className="absolute end-0 top-full z-40 mt-1.5 w-60 overflow-hidden rounded-xl border bg-white py-1 text-slate-900 shadow-xl dark:border-slate-700 dark:bg-slate-900">
              {tabs.map((t) => { const Icon = t.icon; const on = !billRef && tab === t.key; return <button key={t.key} role="menuitemradio" aria-checked={on} data-testid={`sbr-tab-${t.key}`} type="button" onClick={() => goTab(t.key)} className={`flex min-h-[40px] w-full items-center gap-2.5 px-3.5 text-start text-[13px] font-bold hover:bg-slate-50 dark:hover:bg-slate-800 ${on ? "bg-blue-50 text-blue-700 dark:bg-slate-800 dark:text-blue-300" : ""}`}><Icon className="h-4 w-4" aria-hidden /><span className="flex-1">{t.label}</span>{on && <CheckCircle2 className="h-4 w-4" aria-hidden />}</button>; })}
            </div>
          )}
        </div>
        <button type="button" data-testid="sbr-filter-toggle" aria-haspopup="dialog" aria-expanded={filterOpen} onClick={() => { setF({ ...applied }); setFilterOpen(true); }} className={demoGhostBtn}><SlidersHorizontal className="h-3.5 w-3.5" aria-hidden />{tr("common.filter", "Filter")}{activeFilterCount > 0 && <span className="rounded-full bg-amber-400 px-1.5 text-[11px] font-extrabold text-slate-900">{activeFilterCount}</span>}</button>
        <div ref={menuRef} className="relative">
          <button type="button" data-testid="sbr-menu" aria-haspopup="menu" aria-expanded={menuOpen} aria-label={tr("pa.open_actions_menu", "Open page actions menu")} onClick={() => setMenuOpen((v) => !v)} className={iconBtn}>{busyPrint || loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <MoreVertical className="h-5 w-5" aria-hidden />}</button>
          {menuOpen && (
            <div role="menu" className="absolute end-0 top-full z-40 mt-1.5 w-64 overflow-hidden rounded-xl border bg-white text-slate-900 shadow-xl dark:border-slate-700 dark:bg-slate-900">
              <div className="border-b px-3.5 py-2.5 text-[12px] leading-5 text-slate-600 dark:border-slate-700 dark:text-slate-300"><div>{s.t("report_date", "Report Date")}: <b dir="ltr">{reportDate}</b></div><div>{s.t("generated_by", "Generated By")}: <b dir="auto">{session?.fullName || "ERP System"}</b></div></div>
              {perms.print && menuItem("sbr-print", <Printer className="h-4 w-4" aria-hidden />, s.t("print", "Print"), () => void printCurrent(), { disabled: busyPrint })}
              {perms.print && menuItem("sbr-pdf", <FileText className="h-4 w-4" aria-hidden />, s.t("save_pdf", "Save as PDF"), () => void printCurrent(), { disabled: busyPrint })}
              {perms.export && menuItem("sbr-excel", <FileSpreadsheet className="h-4 w-4" aria-hidden />, s.t("export_excel", "Export to Excel"), () => exportExcel(billRef ? "bill" : tab === "bills" ? "journal" : tab))}
              {view.eligible && <div className="border-t dark:border-slate-700">{menuItem("sbr-view-list", <List className="h-4 w-4" aria-hidden />, tr("vm.list", "List view"), () => view.setMode("list"), { checked: view.mode === "list" })}{menuItem("sbr-view-cards", <LayoutGrid className="h-4 w-4" aria-hidden />, s.t("card_view", "Card view"), () => view.setMode("grid"), { checked: view.mode === "grid" })}</div>}
              <div className="border-t dark:border-slate-700">{menuItem("sbr-refresh", <RefreshCw className="h-4 w-4" aria-hidden />, s.t("refresh", "Refresh"), () => void load(page))}</div>
            </div>
          )}
        </div>
        <button type="button" data-testid="sbr-close" aria-label={tr("pa.close_current_page", "Close current page")} title={tr("pa.close", "Close")} onClick={nav.close} className={iconBtn}><X className="h-5 w-5" aria-hidden /></button>
      </DemoTopBar>
      </div>

      {/* Search & Filters — the same panel as the Payment Journal's; selectors follow the viewer's role */}
      <SbrFilterPanel s={s} open={filterOpen} onClose={() => setFilterOpen(false)} level={baseLevel} f={f} setF={setF} opts={opts} onApply={apply} onReset={reset} userKey={user} />

      {banner && <div role="status" className="flex items-center justify-between gap-3 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2.5 text-[13px] font-semibold text-emerald-900"><span className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4" />{banner}</span><button type="button" onClick={() => setBanner(null)} aria-label={s.t("close", "Close")}><X className="h-4 w-4" /></button></div>}
      {error && <div role="alert" className="flex items-center justify-between gap-3 rounded-xl border border-red-300 bg-red-50 px-4 py-2.5 text-[13px] font-semibold text-red-900"><span className="flex items-center gap-2"><AlertCircle className="h-4 w-4" />{error}</span><button type="button" onClick={() => void load(page)} className="underline">{s.t("retry", "Try again")}</button></div>}

      {/* body */}
      <div aria-busy={loading} className={loading ? "opacity-60 transition-opacity" : "transition-opacity"}>
        {billRef ? <BillView /> : (
          <div className="space-y-3">
            <CardsRow />
            {tab === "bills" && <BillsTable />}
            {tab === "sales" && <DemoTablePanel><DemoListBar testId="sbr-sales-bar" level={level} title={s.t("s_sales_all", "SALES DETAILS")} suffix={scopeLabel()} count={list && list.view === "sales" ? list.pagination.totalRecords : 0}>{colsBtn("sbr-cols-sales", saleCols(true), colSales)}</DemoListBar><SalesTable rows={(rowsOf(tab) ?? []) as BalanceSale[]} v={colSales.show} />{(list?.unlinkedSalesCount ?? 0) > 0 && <p className="border-t bg-amber-50 px-3 py-2 text-[12px] font-semibold text-amber-900">{s.t("unlinked_note", "Sales marked 'Not linked to a lot' exist in the ERP but are not tied to any purchase lot, so they are listed here and never mixed into a purchase bill.")} ({list?.unlinkedSalesCount})</p>}</DemoTablePanel>}
            {tab === "stock" && <DemoTablePanel><DemoListBar testId="sbr-stock-bar" level={level} title={s.t("s_lotwise", "LOT-WISE REMAINING BALANCE (BY ENTRY)")} suffix={scopeLabel()} count={list && list.view === "stock" ? list.pagination.totalRecords : 0}>{colsBtn("sbr-cols-stock", balCols(true), colStock)}</DemoListBar><BalanceTable rows={(rowsOf(tab) ?? []) as StockRow[]} withBill v={colStock.show} /></DemoTablePanel>}
            {tab === "payments" && <DemoTablePanel><DemoListBar testId="sbr-payments-bar" level={level} title={s.t("tab_payments", "Payment Report")} suffix={scopeLabel()} count={list && list.view === "payments" ? list.pagination.totalRecords : 0}>{colsBtn("sbr-cols-payments", payCols, colPay)}</DemoListBar><PaymentsTable /></DemoTablePanel>}
            {tab === "treatments" && <DemoTablePanel><DemoListBar testId="sbr-treatments-bar" level={level} title={s.t("tab_treatments", "Treatment Report")} suffix={scopeLabel()} count={list && list.view === "treatments" ? list.pagination.totalRecords : 0}>{colsBtn("sbr-cols-treatments", trCols(true), colTr)}</DemoListBar><TreatmentTable rows={(rowsOf(tab) ?? []) as BalanceTreatment[]} withBill flat v={colTr.show} /></DemoTablePanel>}
            <Pager />
          </div>
        )}
      </div>

      {lotRef && <LotModal s={s} lotRef={lotRef} lang={s.lang} perms={perms} money={money} onClose={() => setLotRef(null)} onPrint={printLot} onBill={(t, id) => { setLotRef(null); openBill(t, id); }} />}
      {treatTarget && <TreatmentModal s={s} target={treatTarget} onClose={() => setTreatTarget(null)} onDone={(m) => { setTreatTarget(null); flash(m); void load(page); }} />}
      {editTreat && <UpdateTreatmentModal s={s} row={editTreat} onClose={() => setEditTreat(null)} onDone={(m) => { setEditTreat(null); flash(m); void load(page); }} />}
      {cancelTreat && <CancelTreatmentModal s={s} row={cancelTreat} onClose={() => setCancelTreat(null)} onDone={(m) => { setCancelTreat(null); flash(m); void load(page); }} />}
    </div>
  );
}

/* ───────────────────────── Search & Filters panel ─────────────────────────
   Same look and behaviour as features/journal/components/payment-journal-v2-filter-modal.tsx (header with icon, 2-column grid,
   Quick Status chips, footer Save Filter · Reset · Apply Filters), holding only the fields this report really filters on.
   Role-wise: Super Admin → Country + Branch + City; Country Admin → Branch + City (its country is fixed); Branch → none of them. */
const STOCK_STATUSES = ["available", "in_transit", "not_loaded", "sold_out", "over_sold"] as const;
const PRESET_KEY = (u?: string | null) => `dgt_erp_sbr_filter_preset:${(u || "me").toLowerCase()}`;
const fSelect = "w-full h-10 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-[12.5px] font-semibold text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500 transition";
const fLabel = "block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5";

function SbrFilterPanel({ s, open, onClose, level, f, setF, opts, onApply, onReset, userKey }: {
  s: ReturnType<typeof useErpScreen>; open: boolean; onClose: () => void; level: DemoLevel; f: Filters; setF: (f: Filters) => void; opts: Options | null; onApply: () => void; onReset: () => void; userKey?: string | null;
}) {
  const tr = (key: UiKey, en: string) => t(s.lang, key, en);
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [open, onClose]);
  if (!open) return null;
  const stLabel: Record<string, string> = { available: s.t("st_available", "Available"), in_transit: s.t("st_in_transit", "In transit"), not_loaded: s.t("st_not_loaded", "Not loaded"), sold_out: s.t("st_sold_out", "Sold out"), over_sold: s.t("st_over_sold", "Over-sold") };
  const chipCls: Record<string, [string, string]> = {
    "": ["bg-blue-600 text-white shadow-sm", "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300"],
    available: ["bg-emerald-600 text-white shadow-sm", "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 border border-emerald-200/80 dark:border-emerald-800"],
    in_transit: ["bg-amber-600 text-white shadow-sm", "bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400 border border-amber-200/80 dark:border-amber-800"],
    not_loaded: ["bg-sky-600 text-white shadow-sm", "bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-400 border border-sky-200/80 dark:border-sky-800"],
    sold_out: ["bg-slate-600 text-white shadow-sm", "bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700"],
    over_sold: ["bg-rose-600 text-white shadow-sm", "bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-400 border border-rose-200/80 dark:border-rose-800"],
  };
  const branchOpts = (opts?.branches ?? []).filter((b) => (!f.countryId || b.country_id === f.countryId) && (!f.companyId || b.company_id === f.companyId));
  const cityOpts = (opts?.cities ?? []).filter((c) => (!f.countryBranchId || c.country_branch_id === f.countryBranchId) && (!f.companyId || c.company_id === f.companyId));
  const save = () => { try { window.localStorage.setItem(PRESET_KEY(userKey), JSON.stringify(f)); setSaved(true); window.setTimeout(() => setSaved(false), 2000); } catch { /* storage blocked */ } };
  const field = (label: string, node: React.ReactNode, wide = false) => <div className={wide ? "sm:col-span-2" : undefined}><label className={fLabel}>{label}</label>{node}</div>;
  const txt = (key: "lotNo" | "goodsName" | "salesBillNo", ltr = false) => <input value={f[key]} onChange={(e) => setF({ ...f, [key]: e.target.value })} dir={ltr ? "ltr" : undefined} className={fSelect} />;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-3 backdrop-blur-[2px] sm:p-4" onClick={onClose} data-testid="sbr-filter-backdrop">
      <div role="dialog" aria-modal="true" aria-labelledby="sbr-filter-title" data-testid="sbr-filter-panel" dir={s.dir} onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => { if (e.key === "Enter" && e.target instanceof HTMLInputElement) { onApply(); } }}
        className="relative max-h-[calc(100dvh-1.5rem)] w-full max-w-2xl overflow-y-auto rounded-3xl border border-slate-200/90 bg-white p-5 shadow-2xl dark:border-slate-800 dark:bg-slate-900 sm:p-6">
        {/* header */}
        <div className="flex items-start justify-between border-b border-slate-100 pb-4 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-blue-50 text-[#2563eb] dark:bg-blue-950"><SlidersHorizontal className="h-5 w-5" aria-hidden /></div>
            <div>
              <h2 id="sbr-filter-title" className="text-base font-extrabold text-slate-900 dark:text-white">{s.t("flt_title", "Search & Filters")}</h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{s.t("flt_sub", "Set filters to view specific records")}</p>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label={s.t("close", "Close")} className="rounded-xl p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"><X className="h-4 w-4" /></button>
        </div>

        {/* 2-column grid */}
        <div className="space-y-4 py-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {level === "super" && field(s.t("f_country", "Country"), <select data-testid="sbr-f-country" value={f.countryId} onChange={(e) => setF({ ...f, countryId: e.target.value, countryBranchId: "", cityBranchId: "" })} className={fSelect}><option value="">{tr("ujr.all_countries", "All Countries")}</option>{opts?.countries.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select>)}
            {field(s.t("f_status", "Stock Status"), <select data-testid="sbr-f-status" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })} className={fSelect}><option value="">{s.t("all", "All")}</option>{STOCK_STATUSES.map((st) => <option key={st} value={st}>{stLabel[st]}</option>)}</select>)}
            {level !== "branch" && field(s.t("f_branch", "Branch"), <select data-testid="sbr-f-branch" value={f.countryBranchId} onChange={(e) => setF({ ...f, countryBranchId: e.target.value, cityBranchId: "" })} className={fSelect}><option value="">{tr("ujr.all_branches", "All Branches")}</option>{branchOpts.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select>)}
            {field(tr("ujr.date_range", "Date Range"), <ErpDatePicker mode="range" lang={s.lang} size="sm" value={{ from: f.dateFrom || null, to: f.dateTo || null }} onApply={(v: { from?: string | null; to?: string | null }) => setF({ ...f, dateFrom: v.from ?? "", dateTo: v.to ?? "" })} />)}
            {level !== "branch" && field(s.t("f_city", "City"), <select data-testid="sbr-f-city" value={f.cityBranchId} onChange={(e) => setF({ ...f, cityBranchId: e.target.value })} className={fSelect}><option value="">{tr("wh.all_cities", "All Cities")}</option>{cityOpts.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select>)}
            {field(tr("common.search", "Search"), <div className="relative"><Search className="absolute start-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" aria-hidden /><input data-testid="sbr-f-search" value={f.search} onChange={(e) => setF({ ...f, search: e.target.value })} title={s.t("search_ph", "Search purchase bill, goods, lot, brand, origin…")} placeholder={tr("common.search", "Search")} className={`${fSelect} ps-9`} /></div>)}
            {field(s.t("f_company", "Company"), <select data-testid="sbr-f-company" value={f.companyId} onChange={(e) => setF({ ...f, companyId: e.target.value, countryBranchId: "", cityBranchId: "" })} className={fSelect}><option value="">{s.t("all", "All")}</option>{opts?.companies.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select>)}
            {field(s.t("f_warehouse", "Warehouse"), <select data-testid="sbr-f-warehouse" value={f.warehouseId} onChange={(e) => setF({ ...f, warehouseId: e.target.value })} className={fSelect}><option value="">{s.t("all", "All")}</option>{opts?.warehouses.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select>)}
            {field(s.t("f_type", "Purchase Type"), <select data-testid="sbr-f-type" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })} className={fSelect}><option value="">{s.t("all", "All")}</option><option value="booking">{s.t("type_booking", "Booking")}</option><option value="local">{s.t("type_local", "Local")}</option></select>)}
            {field(s.t("f_lot", "Lot Number"), txt("lotNo", true))}
            {field(s.t("f_goods", "Goods Name"), txt("goodsName"))}
            {field(s.t("f_sales_bill", "Sales Bill Number"), txt("salesBillNo", true))}
          </div>

          {/* Quick Status = the report's own stock statuses */}
          <div className="pt-1">
            <span className="mb-2 block text-xs font-bold text-slate-700 dark:text-slate-300">{s.t("flt_quick", "Quick Status")}</span>
            <div className="flex flex-wrap items-center gap-2">
              {(["", ...STOCK_STATUSES] as string[]).map((st) => {
                const on = (f.status || "") === st;
                return <button key={st || "all"} type="button" data-testid={`sbr-q-${st || "all"}`} aria-pressed={on} onClick={() => setF({ ...f, status: st })} className={`cursor-pointer rounded-xl px-3.5 py-1.5 text-xs font-bold transition active:scale-95 ${on ? chipCls[st][0] : chipCls[st][1]}`}>{st ? stLabel[st] : s.t("all", "All")}</button>;
              })}
            </div>
          </div>
        </div>

        {/* footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 dark:border-slate-800">
          <button type="button" data-testid="sbr-save-filter" onClick={save} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-50 dark:border-slate-800 dark:text-slate-200 dark:hover:bg-slate-800">
            {saved ? <Check className="h-4 w-4 text-emerald-600" aria-hidden /> : <Bookmark className="h-4 w-4 text-blue-600" aria-hidden />}<span>{saved ? s.t("flt_saved", "Saved!") : s.t("flt_save", "Save Filter")}</span>
          </button>
          <div className="flex items-center gap-2">
            <button type="button" data-testid="sbr-reset" onClick={onReset} className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-bold text-slate-600 transition hover:bg-slate-50 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800"><RotateCcw className="h-3.5 w-3.5" aria-hidden /><span>{tr("pstj.reset", "Reset")}</span></button>
            <button type="button" data-testid="sbr-apply" onClick={onApply} className="inline-flex items-center gap-2 rounded-xl bg-[#2563eb] px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-blue-700 active:scale-[0.98]"><SlidersHorizontal className="h-3.5 w-3.5" aria-hidden /><span>{tr("ujr.apply_filters", "Apply Filters")}</span></button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ───────────────────────── modals ───────────────────────── */
type S = ReturnType<typeof useErpScreen>;
const inputCls = "min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 text-[14px] dark:border-slate-600 dark:bg-slate-900";
const Field = ({ label, children }: { label: string; children: React.ReactNode }) => <label className="block space-y-1"><span className="text-[13px] font-bold">{label}</span>{children}</label>;
const ErrBox = ({ msg }: { msg: string | null }) => (msg ? <div role="alert" className="flex items-start gap-2 rounded-lg border border-red-300 bg-red-50 p-3 text-[13px] font-semibold text-red-900"><XCircle className="mt-0.5 h-4 w-4 shrink-0" />{msg}</div> : null);
const SubmitRow = ({ s, busy, label, onCancel, testId }: { s: S; busy: boolean; label: string; onCancel: () => void; testId: string }) => (
  <div className="flex justify-end gap-2 border-t pt-3"><button type="button" onClick={onCancel} className="min-h-[42px] rounded-lg border px-4 text-[14px] font-bold">{s.t("cancel", "Cancel")}</button><button type="submit" data-testid={testId} disabled={busy} className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-teal-700 px-5 text-[14px] font-bold text-white disabled:opacity-50">{busy && <Loader2 className="h-4 w-4 animate-spin" />}{label}</button></div>
);

function LotModal({ s, lotRef, lang, perms, money, onClose, onPrint, onBill }: { s: S; lotRef: { type: string; billId: string; lotNo: string }; lang: string; perms: Perms; money: boolean; onClose: () => void; onPrint: (l: LotData) => Promise<void>; onBill: (type: string, id: string) => void }) {
  const U = (u: string) => localizeUom(s.lang, u);
  const [d, setD] = useState<LotData | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { let alive = true; void api<LotData>(`/api/erp/reports/stock-balance/lot?type=${lotRef.type}&billId=${lotRef.billId}&lotNo=${encodeURIComponent(lotRef.lotNo)}&lang=${lang}`).then((r) => { if (!alive) return; if (r.ok) setD(r.data!); else setErr(r.message || ""); }); return () => { alive = false; }; }, [lotRef, lang]);
  const cell = "px-2 py-1.5 text-[12.5px] border border-slate-100 dark:border-slate-700";
  const head = "px-2 py-1.5 text-start text-[11.5px] font-extrabold bg-slate-100 dark:bg-slate-800 border border-slate-200 whitespace-nowrap";
  const tot = d ? d.entries.reduce((a, e) => ({ q: a.q + e.purchased.qty, g: a.g + e.purchased.gross, n: a.n + e.purchased.net, s: a.s + e.sold.qty, r: a.r + e.remaining.qty, rg: a.rg + e.remaining.gross, rn: a.rn + e.remaining.net }), { q: 0, g: 0, n: 0, s: 0, r: 0, rg: 0, rn: 0 }) : null;
  const purpose = (v: string) => ({ own_warehouse: s.t("tf_own_wh", "Own warehouse"), dgt_warehouse: s.t("tf_dgt_wh", "DGT warehouse"), third_party_warehouse: s.t("tf_third_wh", "Third-party warehouse"), local_sale: s.t("tf_local_sale", "Local sale"), export_customer: s.t("tf_export", "Export to customer"), export_dgt_branch: s.t("tf_branch", "Transfer to DGT branch"), hold: s.t("tf_hold", "Hold"), warehouse: s.t("dest_warehouse", "Warehouse Storage"), local_sales: s.t("dest_local", "Local Market Stock"), export: s.t("dest_export", "Export Stock"), direct_sale: s.t("dest_direct", "Direct Sale / Delivery") } as Record<string, string>)[v] || v;
  return (
    <SimpleModal title={`${s.t("rt_lot", "LOT BALANCE REPORT")} — ${lotRef.lotNo === "—" ? s.t("not_loaded_lot", "Not loaded") : lotRef.lotNo}`} onClose={onClose} maxWidth="max-w-6xl">
      <div data-testid="sbr-lot-modal" className="space-y-3">
        {!d && !err && <div className="flex items-center justify-center gap-2 p-8 text-slate-500"><Loader2 className="h-5 w-5 animate-spin" />{s.t("loading", "Loading…")}</div>}
        <ErrBox msg={err} />
        {d && tot && <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-[13px]"><button type="button" onClick={() => onBill(d.bill.type, d.bill.id)} className="font-black text-blue-700 underline-offset-2 hover:underline" dir="ltr">{d.bill.billNo}</button> · {d.bill.type === "booking" ? s.t("type_booking", "Booking") : s.t("type_local", "Local")} · {d.bill.countryName} · {d.bill.branchName}</div>
            {perms.print && <button type="button" data-testid="sbr-lot-print" onClick={() => void onPrint(d)} className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-blue-700 px-3 text-[13px] font-bold text-white"><Printer className="h-4 w-4" />{s.t("print", "Print")} / PDF</button>}
          </div>
          <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-50 p-3 text-[13px] dark:bg-slate-800 sm:grid-cols-4">
            {([[s.t("lot_purchase_qty", "Purchase Quantity"), nf(tot.q)], [s.t("lot_gross", "Gross Weight"), `${nf(tot.g)} ${U("KG")}`], [s.t("lot_net", "Net Weight"), `${nf(tot.n)} ${U("KG")}`], [s.t("qty_sold", "Quantity Sold"), nf(tot.s)], [s.t("lot_remaining_qty", "Remaining Available Quantity"), nf(tot.r)], [s.t("remaining_weight", "Remaining Weight"), `${nf(tot.rg)} / ${nf(tot.rn)} ${U("KG")}`], [s.t("current_wh", "Current Warehouse"), [...new Set(d.entries.map((e) => e.warehouseName).filter(Boolean))].join(", ") || "—"], [s.t("status", "Stock Status"), [...new Set(d.entries.map((e) => e.status))].join(" / ")]] as Array<[string, string]>).map(([k, v]) => <div key={k}><div className="text-[11px] font-bold uppercase text-slate-500">{k}</div><div className="font-black" dir="auto">{v}</div></div>)}
          </div>
          <div className="overflow-x-auto"><table className="w-full min-w-[820px] border-collapse"><thead><tr>{[s.t("col_lot_entry", "Lot & Entry No"), s.t("col_goods", "Goods Name"), s.t("col_brand", "Brand"), s.t("col_size", "Size"), s.t("col_origin", "Origin Country"), s.t("col_qty", "Quantity"), s.t("col_gross", "Gross Weight (KG)"), s.t("col_net", "Net Weight (KG)"), s.t("grp_sold", "Sold"), s.t("grp_remaining", "Remaining")].map((h) => <th key={h} className={head}>{h}</th>)}</tr></thead><tbody>
            {d.entries.map((e) => <tr key={e.entryId}><td className={cell}>{`${e.lotNo === "—" ? s.t("not_loaded_lot", "Not loaded") : e.lotNo} / ${s.t("entry", "Entry")} ${e.entryNo}`}</td><td className={`${cell} font-bold`}>{e.goodsName}</td><td className={cell}>{e.brand || "—"}</td><td className={cell}>{e.size || "—"}</td><td className={cell}>{e.origin || "—"}</td><td className={`${cell} text-end`}>{nf(e.purchased.qty)} {U(e.unit)}</td><td className={`${cell} text-end`}>{kg(e.purchased.gross)}</td><td className={`${cell} text-end`}>{kg(e.purchased.net)}</td><td className={`${cell} text-end`}>{nf(e.sold.qty)}</td><td className={`${cell} text-end font-black`}>{nf(e.remaining.qty)}</td></tr>)}
          </tbody></table></div>
          <h3 className="text-[13px] font-black text-green-800">{s.t("s_related_sales", "RELATED SALES BILLS")}</h3>
          <div className="overflow-x-auto"><table className="w-full min-w-[700px] border-collapse"><thead><tr>{[s.t("col_sales_bill", "Sales Bill No"), s.t("col_sales_date", "Sales Date"), s.t("col_sales_type", "Sales Type"), s.t("col_buyer", "Buyer / Customer Account"), s.t("col_lot_entry", "Lot & Entry No"), s.t("col_sold_qty", "Sold Quantity"), s.t("col_net", "Net Weight (KG)"), s.t("col_status", "Status")].map((h) => <th key={h} className={head}>{h}</th>)}</tr></thead><tbody>
            {d.sales.length === 0 && <tr><td colSpan={8} className={`${cell} text-center text-slate-500`}>{s.t("none", "None")}</td></tr>}
            {d.sales.map((x) => <tr key={x.id} className={x.status === "cancelled" ? "opacity-50 line-through" : ""}><td className={`${cell} font-bold`} dir="ltr">{x.salesBillNo}</td><td className={cell} dir="ltr">{dt(x.date)}</td><td className={cell}>{x.saleType}</td><td className={cell}>{x.buyerAccount || "—"}</td><td className={cell}>{x.lotEntryLabel}</td><td className={`${cell} text-end`}>{nf(x.qty)}</td><td className={`${cell} text-end`}>{kg(x.net)}</td><td className={cell}>{({ completed: s.t("sale_completed", "Completed"), issued: s.t("sale_issued", "Issued"), reserved: s.t("sale_reserved", "Reserved"), cancelled: s.t("sale_cancelled", "Cancelled") } as Record<string, string>)[x.status] || x.status}</td></tr>)}
          </tbody></table></div>
          <h3 className="text-[13px] font-black text-slate-700">{s.t("s_transfers", "STOCK TRANSFERS")}</h3>
          <div className="overflow-x-auto"><table className="w-full min-w-[640px] border-collapse"><thead><tr>{[s.t("col_transfer_no", "Transfer No"), s.t("col_destination", "Purpose / Destination"), s.t("col_from", "From"), s.t("col_to", "To"), s.t("col_qty", "Quantity"), s.t("col_date", "Date"), s.t("col_status", "Status")].map((h) => <th key={h} className={head}>{h}</th>)}</tr></thead><tbody>
            {d.transfers.length === 0 && <tr><td colSpan={7} className={`${cell} text-center text-slate-500`}>{s.t("none", "None")}</td></tr>}
            {d.transfers.map((x: any, i: number) => <tr key={i}><td className={cell} dir="ltr">{x.transfer_no}</td><td className={cell}>{purpose(x.purpose)}</td><td className={cell}>{x.from_wh || "—"}</td><td className={cell}>{x.to_wh || "—"}</td><td className={`${cell} text-end`}>{nf(x.qty)}</td><td className={cell} dir="ltr">{dt(x.completed_at ?? x.created_at)}</td><td className={cell}>{x.status}</td></tr>)}
          </tbody></table></div>
          <h3 className="text-[13px] font-black text-teal-800">{s.t("s_treatments", "TREATMENT HISTORY")}</h3>
          <div className="overflow-x-auto"><table className="w-full min-w-[640px] border-collapse"><thead><tr>{[s.t("col_treatment_type", "Treatment Type"), s.t("col_treatment_date", "Treatment Date"), s.t("col_tr_received", "Qty Received for Treatment"), s.t("col_tr_treated", "Qty Treated"), s.t("col_tr_pending", "Qty Pending"), s.t("col_tr_loss", "Treatment Loss / Adjustment"), s.t("col_tr_status", "Treatment Status")].map((h) => <th key={h} className={head}>{h}</th>)}</tr></thead><tbody>
            {d.treatments.length === 0 && <tr><td colSpan={7} className={`${cell} text-center text-slate-500`}>{s.t("none", "None")}</td></tr>}
            {d.treatments.map((x) => <tr key={x.id}><td className={cell}>{x.treatmentType}</td><td className={cell} dir="ltr">{dt(x.treatmentDate)}</td><td className={`${cell} text-end`}>{nf(x.received)}</td><td className={`${cell} text-end`}>{nf(x.treated)}</td><td className={`${cell} text-end`}>{nf(x.pending)}</td><td className={`${cell} text-end`}>{nf(x.loss)}</td><td className={cell}>{x.status}</td></tr>)}
          </tbody></table></div>
        </>}
        {money === false && null}
      </div>
    </SimpleModal>
  );
}

const TREATMENT_TYPES = ["Fumigation", "Cleaning", "Sorting", "Roasting", "Drying", "Other"];
function TreatmentModal({ s, target, onClose, onDone }: { s: S; target: { billType: string; billId: string; billNo: string; lotNo: string; entry: BalanceEntry }; onClose: () => void; onDone: (m: string) => void }) {
  const U = (u: string) => localizeUom(s.lang, u);
  const [type, setType] = useState(TREATMENT_TYPES[0]);
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [received, setReceived] = useState(String(target.entry.remaining.qty));
  const [treated, setTreated] = useState("0");
  const [loss, setLoss] = useState("0");
  const [remarks, setRemarks] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const key = useRef(newKey());
  const e = target.entry;
  const submit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setErr(null);
    const r = Number(received), t = Number(treated), l = Number(loss);
    if (!(r > 0)) return setErr(s.t("err_qty", "Enter a quantity greater than zero."));
    if (t + l > r + 0.0001) return setErr(s.t("err_tr_split", "Treated + loss cannot exceed the quantity received for treatment."));
    setBusy(true);
    const res = await api<any>("/api/erp/reports/stock-balance/treatment", { method: "POST", body: JSON.stringify({ idempotencyKey: key.current, billType: target.billType, billId: target.billId, lotNo: target.lotNo, entryKey: e.entryId.split("::").pop(), treatmentType: type, treatmentDate: date, qtyReceived: r, qtyTreated: t, qtyLoss: l, warehouseId: e.warehouseId, remarks: remarks.trim() || null }) });
    setBusy(false);
    if (!res.ok) return setErr(res.message || s.t("err_generic", "The request failed."));
    onDone(`${s.t("ok_treatment", "Treatment recorded")}: ${res.data?.treatment?.treatment_no ?? ""}`);
  };
  return (
    <SimpleModal title={s.t("add_treatment", "Record treatment")} onClose={onClose} maxWidth="max-w-xl">
      <form onSubmit={submit} className="space-y-3" data-testid="sbr-treatment-form">
        <div className="rounded-xl bg-slate-50 p-3 text-[13px] font-bold dark:bg-slate-800">{target.billNo} · {target.lotNo} / {s.t("entry", "Entry")} {e.entryNo} · {e.goodsName} · <span dir="ltr">{nf(e.remaining.qty)} {U(e.unit)}</span></div>
        <p className="text-[12px] text-slate-600">{s.t("treatment_note", "Treatment is recorded against the lot only. It does not move, sell or add stock, so treated goods are never counted twice.")}</p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label={s.t("col_treatment_type", "Treatment Type")}><select data-testid="sbr-tr-type" value={type} onChange={(x) => setType(x.target.value)} className={inputCls}>{TREATMENT_TYPES.map((x) => <option key={x} value={x}>{x}</option>)}</select></Field>
          <Field label={s.t("col_treatment_date", "Treatment Date")}><input type="date" value={date} onChange={(x) => setDate(x.target.value)} className={inputCls} /></Field>
          <Field label={s.t("col_tr_received", "Qty Received for Treatment")}><input data-testid="sbr-tr-received" inputMode="decimal" value={received} onChange={(x) => setReceived(x.target.value)} className={inputCls} dir="ltr" /></Field>
          <Field label={s.t("col_tr_treated", "Qty Treated")}><input data-testid="sbr-tr-treated" inputMode="decimal" value={treated} onChange={(x) => setTreated(x.target.value)} className={inputCls} dir="ltr" /></Field>
          <Field label={s.t("col_tr_loss", "Treatment Loss / Adjustment")}><input data-testid="sbr-tr-loss" inputMode="decimal" value={loss} onChange={(x) => setLoss(x.target.value)} className={inputCls} dir="ltr" /></Field>
          <Field label={s.t("remarks", "Remarks")}><input value={remarks} onChange={(x) => setRemarks(x.target.value)} className={inputCls} /></Field>
        </div>
        <ErrBox msg={err} />
        <SubmitRow s={s} busy={busy} label={s.t("save", "Save")} onCancel={onClose} testId="sbr-tr-submit" />
      </form>
    </SimpleModal>
  );
}

function UpdateTreatmentModal({ s, row, onClose, onDone }: { s: S; row: BalanceTreatment; onClose: () => void; onDone: (m: string) => void }) {
  const U = (u: string) => localizeUom(s.lang, u);
  const [treated, setTreated] = useState(String(row.treated));
  const [loss, setLoss] = useState(String(row.loss));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const submit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setBusy(true); setErr(null);
    const res = await api<any>("/api/erp/reports/stock-balance/treatment", { method: "PATCH", body: JSON.stringify({ id: row.id, qtyTreated: Number(treated), qtyLoss: Number(loss) }) });
    setBusy(false);
    if (!res.ok) return setErr(res.message || s.t("err_generic", "The request failed."));
    onDone(s.t("ok_treatment_updated", "Treatment updated"));
  };
  return (
    <SimpleModal title={`${s.t("update", "Update")} — ${row.treatmentNo}`} onClose={onClose} maxWidth="max-w-md">
      <form onSubmit={submit} className="space-y-3" data-testid="sbr-update-form">
        <div className="rounded-xl bg-slate-50 p-3 text-[13px] font-bold dark:bg-slate-800">{row.goodsName} · {row.lotNo} · <span dir="ltr">{nf(row.received)} {U(row.unit)}</span></div>
        <Field label={s.t("col_tr_treated", "Qty Treated")}><input data-testid="sbr-up-treated" inputMode="decimal" value={treated} onChange={(x) => setTreated(x.target.value)} className={inputCls} dir="ltr" /></Field>
        <Field label={s.t("col_tr_loss", "Treatment Loss / Adjustment")}><input data-testid="sbr-up-loss" inputMode="decimal" value={loss} onChange={(x) => setLoss(x.target.value)} className={inputCls} dir="ltr" /></Field>
        <ErrBox msg={err} />
        <SubmitRow s={s} busy={busy} label={s.t("save", "Save")} onCancel={onClose} testId="sbr-up-submit" />
      </form>
    </SimpleModal>
  );
}

function CancelTreatmentModal({ s, row, onClose, onDone }: { s: S; row: BalanceTreatment; onClose: () => void; onDone: (m: string) => void }) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const submit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (reason.trim().length < 3) return setErr(s.t("err_reason", "Enter the reason."));
    setBusy(true); setErr(null);
    const res = await api<any>("/api/erp/reports/stock-balance/treatment", { method: "DELETE", body: JSON.stringify({ id: row.id, reason: reason.trim() }) });
    setBusy(false);
    if (!res.ok) return setErr(res.message || s.t("err_generic", "The request failed."));
    onDone(s.t("ok_treatment_cancelled", "Treatment cancelled"));
  };
  return (
    <SimpleModal title={`${s.t("cancel_treatment", "Cancel")} — ${row.treatmentNo}`} onClose={onClose} maxWidth="max-w-md">
      <form onSubmit={submit} className="space-y-3" data-testid="sbr-cancel-form">
        <Field label={s.t("reason", "Reason")}><textarea data-testid="sbr-cancel-reason" value={reason} onChange={(x) => setReason(x.target.value)} rows={3} className={`${inputCls} py-2`} /></Field>
        <ErrBox msg={err} />
        <SubmitRow s={s} busy={busy} label={s.t("cancel_treatment", "Cancel")} onCancel={onClose} testId="sbr-cancel-submit" />
      </form>
    </SimpleModal>
  );
}
