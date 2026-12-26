"use client";

import { DemoCard, DemoTopBar, DEMO_CARD_COLORS } from "@/components/design/demo-kit";
import { DemoCardsGrid, DemoStatCard } from "@/components/design/sl-demo-extras";
import { printScreen } from "@/lib/reports/print-dom-fragment";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { createPortal } from "react-dom";
import {
  FileText, Receipt, RefreshCw, Printer, Plus, Eye, Trash2, MoreHorizontal,
  Link2, Building2, Calculator, BadgePercent, Search, CheckCircle2, Undo2, BookCheck, Loader2, ScanLine, Lock
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { SimpleModal } from "@/components/ui/simple-modal";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { useErpScope } from "@/lib/hooks/use-erp-scope";
import { useIntakeDraft } from "@/lib/document-intelligence/use-intake-draft";
import { openScopedGenericReport, type GenericReportColumn } from "@/lib/reports/open-scoped-report";
import { printStore } from "@/lib/store/print-store";
import { Th } from "@/components/ui/translated-th";
import { formatCurrencyTotals, type CurrencyTotal } from "@/lib/finance/currency-totals";
import { calculateExpenseLine, type TaxMode } from "@/lib/finance/expense-line-calculator";
import { BillDrilldownView } from "@/features/expenses/components/bill-drilldown-view";
import { LinkedExpensePeek } from "@/features/expenses/components/linked-expense-peek";
import { BillCostTable, type CostRow } from "./bill-cost-table";
import { ExpenseTxNumbers, timesLabel, type TxLinkedBill } from "@/features/expenses/components/expense-tx-numbers";
import { DocumentAttachmentIcon } from "@/components/documents/document-attachment-icon";
import { ExpensesBillEntryForm } from "@/features/roznamcha/components/expenses-bill-entry-form";
import { EXPENSE_KINDS, type ExpenseKind } from "@/lib/expenses/linked-expense-kinds";
import { openExpensesBillDocument } from "@/lib/reports/expenses-bill/open-expense-bill-document";
import { t as uiT } from "@/lib/i18n/ui";
import type { SupportedLanguage } from "@/lib/i18n/languages";
import { ExpensesInvoicePrint } from "@/components/reports/expenses-invoice-print";

type SourceModule =
  | "purchase_booking"
  | "local_purchase"
  | "sales_booking"
  | "local_sales"
  | "shipping_bl"
  | "clearing_bill";

type TxPendingBill = { id: string; seq: number; kind: string; typeLabel: string; partyMode: string; partyLabel: string | null; createdAt: string | null };

type BillRow = {
  functionalCurrency: string;
  billTotal: number | null;
  originalCurrencyTotal: number;
  finalTotal: number | null;
  id: string;
  sourceModule: SourceModule;
  billNo: string | null;
  sourceId?: string;
  loadingCount?: number;
  manualBillNo: string | null;
  transactionDate: string | null;
  countryName: string | null;
  branchLabel: string;
  partyName: string | null;
  partyAccountNo: string | null;
  currency: string | null;
  originalBillAmount: number;
  expenseTotal: number;
  expenseCount: number;
  /** each linked expense bill (Clearing Agent / Truck / Customs / …) shown under the "Expenses" column */
  linkedBills?: TxLinkedBill[];
  /** bill types saved from the P/S Journal transfer form without an amount (owner 23-Dec-2026): opened here to enter it */
  pendingBills?: TxPendingBill[];
  goodsName?: string | null;
  goodsQty?: number | null;
  goodsUnit?: string | null;
  ownAccountName?: string | null;
  ownAccountNo?: string | null;
  eligibility: "active" | "withdrawn";
  status: "open" | "in_progress" | "closed";
};

type Line = {
  id: string;
  rowSerial: number;
  expenseType: string;
  details: string | null;
  currency: string;
  amount: number;
  exchangeRate: number;
  localAmount: number;
  taxMode?: TaxMode;
  taxCode?: string | null;
  taxPct: number;
  taxAmount: number;
  grandAmount: number;
  postingStatus: "unposted" | "posted" | "void";
  roznamchaEntryId?: string | null;
};

const EXPENSE_TYPES = ["shipping", "loading", "clearing", "transport", "customs", "handling", "storage", "insurance", "other"] as const;

function money(n: number | null | undefined) {
  return Number(n || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function escapeHtml(v: unknown) {
  return String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

type BcpSection = "all" | "purchase" | "sales" | "expenses";

/** Which source modules each top-menu section shows. */
const SECTION_MODULES: Record<BcpSection, SourceModule[] | null> = {
  all: null,
  purchase: ["purchase_booking", "local_purchase", "shipping_bl", "clearing_bill"],
  sales: ["sales_booking", "local_sales"],
  expenses: null // consolidated: bill_expenses register + Daily-Payment expenses_bills
};

export function BillExpensesView({ lang: langProp, section = "all", costProfit = false }: { lang?: string; section?: BcpSection; costProfit?: boolean }) {
  const s = useErpScreen("bexp", langProp);
  const lang = s.lang;
  const scope = useErpScope();
  const sectionModules = SECTION_MODULES[section];

  const [rows, setRows] = useState<BillRow[]>([]);
  const [loading, setLoading] = useState(true);
  type TabKey = "all" | SourceModule | "general_expenses";
  const [moduleTab, setModuleTab] = useState<TabKey>("all");
  const [reportBillId, setReportBillId] = useState<string | null>(null);
  const [reportExpenseId, setReportExpenseId] = useState<string | null>(null);
  const [viewGeneralBill, setViewGeneralBill] = useState<any | null>(null);
  const [statusFilter, setStatusFilter] = useState<"all" | "open" | "in_progress" | "closed">("all");
  const [search, setSearch] = useState("");
  const [linkedSourceId] = useState(() => typeof window === "undefined" ? "" : (new URLSearchParams(window.location.search).get("purchaseOrderId") || new URLSearchParams(window.location.search).get("sourceId")) || "");
  const [linkedOpened, setLinkedOpened] = useState(false);
  const [summary, setSummary] = useState<{ originalTotal: number | null; finalTotal: number | null; expenseTotal: number | null; originalByCurrency?: CurrencyTotal[]; expenseByCurrency?: CurrencyTotal[]; mixedCurrency?: boolean; currency?: string | null; withExpenses: number; byModule: Record<string, number> } | null>(null);
  // Section filter (All Sections | Business | Shipping Line) — offered only to logins explicitly authorized for both sections
  const [sectionFilter, setSectionFilter] = useState<"all" | "business" | "shipping">("all");
  const [canChooseSection, setCanChooseSection] = useState(false);

  useEffect(() => {
    if (!linkedSourceId || linkedOpened) return;
    const linked = rows.find((r) => r.sourceId === linkedSourceId);
    if (linked) { setReportBillId(linked.id); setLinkedOpened(true); }
  }, [rows, linkedSourceId, linkedOpened]);

  const [openId, setOpenId] = useState<string | null>(null);
  const [openFocusForm, setOpenFocusForm] = useState(false);
  // which linked expense bill to open inside the detail modal (clicked in the Expenses column, or from a deep link)
  const [openLinkedId, setOpenLinkedId] = useState<string | null>(null);
  // Deep link from the P/S General Transfer Journal: ?open=<bill_expenses id>[&linked=<expense bill id>] opens that bill (owner 14-Dec-2026).
  useEffect(() => {
    if (typeof window === "undefined") return;
    const p = new URLSearchParams(window.location.search);
    const o = p.get("open");
    if (o && /^[0-9a-f-]{36}$/i.test(o)) { setOpenId(o); setOpenFocusForm(false); }
    const l = p.get("linked");
    if (l && /^[0-9a-f-]{36}$/i.test(l)) setOpenLinkedId(l);
  }, []);

  const [portalNode, setPortalNode] = useState<HTMLElement | null>(null);
  useEffect(() => {
    setPortalNode(document.getElementById("erp-page-actions-slot"));
  }, []);

  const [expensesBills, setExpensesBills] = useState<any[]>([]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      if (moduleTab !== "general_expenses") {
        const qs = new URLSearchParams();
        if (linkedSourceId) qs.set("sourceId", linkedSourceId);
        if (moduleTab !== "all") qs.set("module", moduleTab);
        else if (sectionModules) qs.set("modules", sectionModules.join(","));
        if (statusFilter !== "all") qs.set("status", statusFilter);
        if (sectionFilter !== "all") qs.set("section", sectionFilter);
        if (search.trim()) qs.set("q", search.trim());
        const res = await fetch(`/api/erp/bill-expenses?${qs.toString()}`);
        const j = await res.json();
        if (j.ok) {
          // a bill is listed here only once it was sent from the P/S General Transfer Journal (it has expense bills, saved or waiting for an amount)
          setRows(((j.data.rows || []) as BillRow[]).filter((r) => (r.linkedBills?.length ?? 0) + (r.pendingBills?.length ?? 0) + Number(r.expenseCount || 0) > 0));
          setSummary(j.data.summary || null);
          setCanChooseSection(Boolean(j.data.canChooseSection));
        }
      }
      // Load General Expenses bills whenever in general_expenses tab, or in expenses/purchase/sales sections
      if (moduleTab === "general_expenses" || section === "expenses" || section === "purchase" || section === "sales") {
        const ebQs = new URLSearchParams();
        if (search.trim()) ebQs.set("q", search.trim());
        if (sectionFilter !== "all") ebQs.set("section", sectionFilter);
        const eb = await fetch(`/api/erp/bill-expenses/expenses-bills${ebQs.toString() ? `?${ebQs.toString()}` : ""}`)
          .then((r) => r.json())
          .catch(() => null);
        setExpensesBills(eb?.ok ? (eb.data.rows || []) : []);
      }
    } catch {
      /* keep last */
    } finally {
      setLoading(false);
    }
  }, [moduleTab, statusFilter, search, section, sectionModules, sectionFilter, linkedSourceId]);

  const handleViewGeneralBill = useCallback(async (b: any) => {
    try {
      const res = await fetch("/api/erp/expenses?limit=100");
      const j = await res.json();
      const found = j?.bills?.find((x: any) => x.id === b.id);
      if (found) {
        setViewGeneralBill(found);
        return;
      }
    } catch {
      // fallback
    }
    setViewGeneralBill({
      ...b,
      serial_no: b.billSerial,
      bill_date: b.billDate,
      bill_title: b.billTitle,
      reference_no: b.referenceNo,
      city_branches: {
        name: b.branchLabel,
        countries: {
          currency_code: b.currency,
          name: b.countryName
        }
      },
      expenses_bill_lines: [
        {
          row_serial: 1,
          details: b.billTitle || "Expense",
          qty: 1,
          unit_price: b.grandTotal,
          amount: b.grandTotal,
          currency: b.currency,
          grand_amount: b.grandTotal
        }
      ]
    });
  }, []);

  const availableTabs: TabKey[] = useMemo(() => {
    if (section === "purchase") {
      return ["all", "purchase_booking", "local_purchase", "shipping_bl", "clearing_bill", "general_expenses"];
    }
    if (section === "sales") {
      return ["all", "sales_booking", "local_sales", "general_expenses"];
    }
    return ["all", "purchase_booking", "local_purchase", "sales_booking", "local_sales", "shipping_bl", "clearing_bill", "general_expenses"];
  }, [section]);


  const moduleLabel = useCallback(
    (m: SourceModule) =>
      m === "purchase_booking" ? s.t("tab_purchase_booking", "Purchase Booking")
      : m === "local_purchase" ? s.t("tab_local_purchase", "Local Purchase")
      : m === "sales_booking" ? s.t("tab_sales_booking", "Sales Booking")
      : m === "local_sales" ? s.t("tab_local_sales", "Local Sales")
      : m === "shipping_bl" ? s.t("tab_shipping_bl", "Shipping / BL")
      : s.t("tab_clearing_bill", "Clearing Bill"),
    [s]
  );

  const getTabLabel = useCallback(
    (t: TabKey) => {
      if (t === "all") {
        if (section === "purchase") return s.t("tab_all_purchase", "All Purchase Bills");
        if (section === "sales") return s.t("tab_all_sales", "All Sales Bills");
        return s.t("tab_all", "All Bills");
      }
      if (t === "general_expenses") return s.t("tab_general_expenses", "General Expenses");
      return moduleLabel(t as SourceModule);
    },
    [section, s, moduleLabel]
  );

  useEffect(() => {
    load();
  }, [moduleTab, statusFilter, section, sectionFilter]); // eslint-disable-line react-hooks/exhaustive-deps


  const statusLabel = useCallback(
    (st: BillRow["status"] | "all") =>
      st === "open" ? s.t("status_open", "Open")
      : st === "in_progress" ? s.t("status_in_progress", "In Progress")
      : st === "closed" ? s.t("status_closed", "Closed")
      : "—",
    [s]
  );

  const reportColumns: GenericReportColumn[] = useMemo(
    () => [
      { key: (r: any) => moduleLabel(r.sourceModule), label: s.t("col_source", "Source Module") },
      { key: "billNo", label: s.t("col_bill_no", "Bill No.") },
      { key: (r: any) => r.manualBillNo || "—", label: s.t("col_manual_bill", "Manual Bill / Contract") },
      { key: (r: any) => (r.transactionDate ? new Date(r.transactionDate).toLocaleDateString("en-GB") : "—"), label: s.t("col_date", "Date") },
      { key: (r: any) => r.countryName || "—", label: s.t("col_country", "Country") },
      { key: "branchLabel", label: s.t("col_branch", "Branch") },
      { key: (r: any) => r.partyName || r.partyAccountNo || "—", label: s.t("col_party", "Party / Account") },
      { key: "currency", label: s.t("col_currency", "Currency"), align: "center" },
      { key: (r: any) => money(r.originalBillAmount), label: s.t("col_original_amount", "Original Bill Amount"), align: "right" },
      { key: (r: any) => money(r.expenseTotal), label: s.t("col_expense_total", "Expense Total"), align: "right" },
      { key: (r: any) => statusLabel(r.status), label: s.t("col_status", "Status"), align: "center" }
    ],
    [s, moduleLabel, statusLabel]
  );

  function printRegister() {
    void openScopedGenericReport({
      title: costProfit ? s.tGlobal("nav.bill_cost_profit", "Bill Cost, Expenses & Profit") : s.t("report_title", "Bill Expenses Register"),
      subtitle: s.t("subtitle", "Additional expenses recorded against submitted Purchase & Sales bills."),
      lang,
      columns: reportColumns,
      rows: rows as unknown as Record<string, unknown>[],
      orientation: "landscape",
      countryId: scope.lockedCountryId,
      countryBranchId: scope.lockedCountryBranchId,
      cityBranchId: scope.lockedCityBranchId,
      countryName: scope.countryName,
      branchName: scope.branchDisplayName,
      printedBy: scope.userName,
      filters: [
        { label: s.t("col_source", "Source Module"), value: getTabLabel(moduleTab) },
        { label: s.t("col_status", "Status"), value: statusLabel(statusFilter) },
        { label: s.t("summary_bills", "Bills"), value: String(rows.length) }
      ],
      summary: {
        [s.t("summary_bills", "Bills")]: String(rows.length),
        [s.t("summary_original", "Original Total")]: money(summary?.originalTotal),
        [s.t("summary_expenses", "Expenses Total")]: money(summary?.expenseTotal),
        [s.t("summary_with_expenses", "Bills with Expenses")]: String(summary?.withExpenses ?? 0)
      }
    });
  }

  const pageTitle =
    section === "purchase"
      ? `${s.tGlobal("utask.mod_journal", "Journal")} — ${s.t("title_purchase", "Purchase Expenses")}`
      : section === "sales"
      ? s.t("title_sales", "Sales Expenses")
      : costProfit
      ? s.tGlobal("nav.bill_cost_profit", "Bill Cost, Expenses & Profit")
      : s.t("title", "Bill Expenses");

  const pageSubtitle =
    section === "purchase"
      ? s.t("subtitle_purchase", "Additional and operational expenses recorded against Purchase orders, contracts and general expenses.")
      : section === "sales"
      ? s.t("subtitle_sales", "Additional and operational expenses recorded against Sales orders, deliveries and general expenses.")
      : s.t("subtitle", "Additional expenses recorded against submitted Purchase & Sales bills — the original bill is referenced, never re-entered.");

  const filtersActive = moduleTab !== "all" || statusFilter !== "all" || !!search.trim();

  // Role-aware scope (Super Admin → all countries; Country → own country; Branch → own branch).
  // Real session data only — no USD cross-currency total (figures are never added across currencies).
  const roleLabel = scope.isSuperAdmin
    ? s.t("role_super", "Super Admin")
    : scope.mode === "country"
    ? s.t("role_country", "Country Admin")
    : scope.mode === "main_branch" || scope.mode === "city_branch"
    ? s.t("role_branch", "Branch Admin")
    : s.t("role_user", "User");
  const scopeArea = scope.isSuperAdmin
    ? s.t("all_countries", "All countries")
    : scope.branchDisplayName || scope.countryName || s.t("your_scope", "Your scope");
  const showBranchUserCard = !scope.isSuperAdmin && (scope.branchDisplayName || scope.countryName || scope.userName);

  type CardItem = { label: string; value: string; accent: string; icon: any; sub?: string };
  const generalSummaryCards = useMemo((): CardItem[] => {
    if (moduleTab !== "general_expenses") return [];
    const totalBills = expensesBills.length;
    const postedCount = expensesBills.filter((b) => b.transferredToRoznamcha).length;
    const unpostedCount = totalBills - postedCount;
    const totalAmount = expensesBills.reduce((acc, b) => acc + (Number(b.grandTotal) || 0), 0);
    const curr = expensesBills[0]?.currency || "";
    return [
      { label: s.t("summary_bills", "Bills"), value: String(totalBills), accent: "border-t-indigo-500", icon: FileText },
      { label: s.t("summary_expenses", "Expenses Total"), value: `${curr ? curr + " " : ""}${money(totalAmount)}`, accent: "border-t-rose-500", icon: Calculator },
      { label: s.t("posting_posted", "Posted"), value: String(postedCount), accent: "border-t-emerald-500", icon: CheckCircle2 },
      { label: s.t("posting_unposted", "Not posted"), value: String(unpostedCount), accent: "border-t-amber-400", icon: BadgePercent }
    ];
  }, [moduleTab, expensesBills, s]);

  // Prototype analytic cards (Summary · Country-wise bills · Expense bills by type).
  // Each bill row is in its OWN country's local currency, so per-country figures are
  // shown in that currency (always correct). USD cross-country totals are a Super
  // Admin-only server addition (follow-up) — never shown to Country/Branch.
  const txRows = useMemo(() => rows.filter((r) => (r.linkedBills?.length ?? 0) > 0)
    .sort((a, b) => String(b.linkedBills?.[b.linkedBills.length - 1]?.createdAt ?? "").localeCompare(String(a.linkedBills?.[a.linkedBills.length - 1]?.createdAt ?? ""))), [rows]);
  const expAnalytics = useMemo(() => {
    const totalBills = rows.length;
    const completed = rows.filter((r) => r.status === "closed").length;
    const remaining = totalBills - completed;
    const byCountry = new Map<string, { country: string; currency: string; bills: number; completed: number; remaining: number; original: number; expenses: number }>();
    for (const r of rows) {
      const key = r.countryName || "—";
      const g = byCountry.get(key) || { country: key, currency: r.currency || "", bills: 0, completed: 0, remaining: 0, original: 0, expenses: 0 };
      g.bills += 1;
      if (r.status === "closed") g.completed += 1; else g.remaining += 1;
      g.original += r.originalBillAmount || 0;
      g.expenses += r.expenseTotal || 0;
      if (!g.currency) g.currency = r.currency || "";
      byCountry.set(key, g);
    }
    const countryRows = Array.from(byCountry.values()).map((g) => ({ ...g, final: g.original + g.expenses }));
    const typeMap = new Map<string, { type: string; bills: number; transferred: number; amount: number; currency: string }>();
    for (const b of expensesBills) {
      const title = String(b.billTitle || b.type || "").toLowerCase();
      const t = title.includes("clearing") ? s.t("exp_type_clearing", "Clearing Agent")
        : title.includes("shipping") ? s.t("exp_type_shipping", "Shipping Line")
        : s.t("exp_type_other", "Other");
      const g = typeMap.get(t) || { type: t, bills: 0, transferred: 0, amount: 0, currency: b.currency || "" };
      g.bills += 1;
      if (b.transferredToRoznamcha) g.transferred += 1;
      g.amount += Number(b.grandTotal) || 0;
      if (!g.currency) g.currency = b.currency || "";
      typeMap.set(t, g);
    }
    return { totalBills, completed, remaining, countryRows, typeRows: Array.from(typeMap.values()) };
  }, [rows, expensesBills, s]);

  const summaryCards: CardItem[] = summary
    ? [
        { label: s.t("summary_bills", "Bills"), value: String(rows.length), accent: "border-t-indigo-500", icon: FileText },
        // Money is never added across currencies: one currency => one figure, several => one line per currency
        { label: s.t("summary_original", "Original Total"), value: summary.mixedCurrency || summary.originalTotal === null ? formatCurrencyTotals(summary.originalByCurrency) : `${summary.currency ? summary.currency + " " : ""}${money(summary.originalTotal)}`, accent: "border-t-blue-500", icon: Receipt },
        { label: s.t("summary_expenses", "Expenses Total"), value: summary.mixedCurrency || summary.expenseTotal === null ? formatCurrencyTotals(summary.expenseByCurrency) : `${summary.currency ? summary.currency + " " : ""}${money(summary.expenseTotal)}`, accent: "border-t-rose-500", icon: Calculator },
        { label: s.t("summary_with_expenses", "Bills with Expenses"), value: String(summary.withExpenses), accent: "border-t-emerald-500", icon: BadgePercent },
        {
          label: s.t("tab_purchase_booking", "Purchase Booking"),
          value: String(summary.byModule?.purchase_booking ?? 0),
          sub: `${s.t("tab_sales_booking", "Sales Booking")}: ${summary.byModule?.sales_booking ?? 0}`,
          accent: "border-t-amber-400",
          icon: Building2
        }
      ]
    : [];

  return (
    <div dir={s.dir} className="min-h-screen bg-slate-50 p-4 md:p-6 pb-24 text-sm font-sans dark:bg-slate-950">
      <div className="print:hidden space-y-4">
        {/* Page header — into the standard ERP page-actions slot */}
        {portalNode &&
          createPortal(
            <div className="flex items-center gap-2">
              <span className="mr-1 hidden items-center gap-1.5 text-xs font-bold text-slate-500 sm:flex">
                <Receipt className="h-3.5 w-3.5 text-primary" />
                {pageTitle}
              </span>
              {moduleTab === "general_expenses" && (
                <Button size="sm" asChild className="h-7 bg-blue-600 hover:bg-blue-700 text-xs text-white shadow-sm">
                  <Link href="/dashboard/roznamcha/expenses-bill">
                    <Plus className="mr-1 h-3 w-3" /> {s.t("btn_new_expense_bill", "New Expense Bill")}
                  </Link>
                </Button>
              )}
              <Button size="sm" onClick={load} variant="outline" className="h-7 text-xs shadow-sm">
                <RefreshCw className="mr-1 h-3 w-3" /> {s.tGlobal("common.refresh", "Refresh")}
              </Button>
              <Button
                size="sm"
                onClick={printRegister}
                className="h-7 bg-blue-600 text-xs text-white shadow-sm hover:bg-blue-700"
              >
                <Printer className="mr-1 h-3 w-3" /> {s.t("print_report", "Print Report")}
              </Button>
            </div>,
            portalNode
          )}

        <DemoTopBar
          icon={<Receipt />}
          title={pageTitle}
          chips={[roleLabel, scopeArea]}
          below={<span className="text-[11px] font-semibold text-indigo-100">{pageSubtitle}</span>}
        />

        {/* Summary cards */}
        {moduleTab === "general_expenses" ? (
          <DemoCardsGrid cols={5}>
            {generalSummaryCards.map((c, i) => (
              <DemoStatCard key={c.label} index={i} icon={<c.icon />} label={c.label} sub={c.sub || undefined} value={c.value} />
            ))}
          </DemoCardsGrid>
        ) : (
          /* Prototype analytic header (3 cards; + Branch & User details for Country/Branch roles) */
          <DemoCardsGrid cols={showBranchUserCard ? 4 : 3}>
            {/* 1. Summary */}
            <DemoCard color={DEMO_CARD_COLORS[0]} icon={<Receipt />} title={s.t("summary_title", "Summary")}>
              <div>
                <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
                  <div className="flex justify-between gap-2"><span className="text-slate-400">{s.t("summary_total_bills", "Total bills")}</span><span className="font-black text-slate-800 dark:text-white">{expAnalytics.totalBills}</span></div>
                  <div className="flex justify-between gap-2"><span className="text-slate-400">{s.t("summary_completed", "Completed")}</span><span className="font-black text-emerald-600 dark:text-emerald-400">{expAnalytics.completed}</span></div>
                  <div className="flex justify-between gap-2"><span className="text-slate-400">{s.t("summary_remaining", "Remaining")}</span><span className="font-black text-amber-600 dark:text-amber-400">{expAnalytics.remaining}</span></div>
                  <div className="flex justify-between gap-2"><span className="text-slate-400">{s.t("summary_with_expenses", "Bills with Expenses")}</span><span className="font-black text-slate-800 dark:text-white">{summary?.withExpenses ?? 0}</span></div>
                </div>
                <div className="mt-2 border-t border-slate-100 pt-2 dark:border-slate-800 space-y-1 text-xs">
                  <div className="flex justify-between gap-2"><span className="text-slate-400">{s.t("summary_original", "Original Total")}</span><span className="font-mono font-bold text-slate-700 dark:text-slate-200">{summary?.mixedCurrency || summary?.originalTotal === null ? formatCurrencyTotals(summary?.originalByCurrency) : `${summary?.currency ? summary.currency + " " : ""}${money(summary?.originalTotal)}`}</span></div>
                  <div className="flex justify-between gap-2"><span className="text-slate-400">{s.t("summary_expenses", "Expenses Total")}</span><span className="font-mono font-black text-rose-600 dark:text-rose-400">{summary?.mixedCurrency || summary?.expenseTotal === null ? formatCurrencyTotals(summary?.expenseByCurrency) : `${summary?.currency ? summary.currency + " " : ""}${money(summary?.expenseTotal)}`}</span></div>
                </div>
              </div>
            </DemoCard>
            {/* 2. Country-wise bills */}
            <DemoCard color={DEMO_CARD_COLORS[1]} icon={<Building2 />} title={s.t("country_wise_bills", "Country-wise bills")}>
              <div>
                <div className="overflow-x-auto">
                  <table className="w-full text-[11px]">
                    <thead><tr className="text-[10px] uppercase tracking-wider text-slate-400 border-b border-slate-100 dark:border-slate-800">
                      <th className={`px-3 py-1.5 font-bold ${s.textStart}`}>{s.t("col_country", "Country")}</th>
                      <th className="px-3 py-1.5 text-end font-bold">{s.t("summary_completed", "Completed")}</th>
                      <th className="px-3 py-1.5 text-end font-bold">{s.t("summary_remaining", "Remaining")}</th>
                      <th className="px-3 py-1.5 text-end font-bold">{s.t("col_final_amount", "Final")}</th>
                    </tr></thead>
                    <tbody>
                      {expAnalytics.countryRows.length === 0 ? (
                        <tr><td colSpan={4} className="px-3 py-4 text-center text-slate-400">{s.t("empty", "No submitted bills yet.")}</td></tr>
                      ) : expAnalytics.countryRows.map((c) => (
                        <tr key={c.country} className="border-b border-slate-50 dark:border-slate-800/60">
                          <td className="px-3 py-1.5 font-bold text-slate-800 dark:text-slate-200">{c.country}<span className="block text-[9.5px] font-mono text-slate-400">{c.currency}</span></td>
                          <td className="px-3 py-1.5 text-end text-emerald-600 dark:text-emerald-400">{c.completed}</td>
                          <td className="px-3 py-1.5 text-end text-amber-600 dark:text-amber-400">{c.remaining}</td>
                          <td className="px-3 py-1.5 text-end font-mono font-black text-slate-800 dark:text-slate-100">{c.currency} {money(c.final)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </DemoCard>
            {/* 3. Expense bills by type */}
            <DemoCard color={DEMO_CARD_COLORS[2]} icon={<Calculator />} title={s.t("exp_bills_by_type", "Expense bills by type")}>
              <div>
                {/* owner 23-Dec-2026: each bill with its expense bills 1 2 3 … and "n times"; bill no. and numbers are links */}
                {txRows.length > 0 && (
                  <div className="border-b border-slate-100 px-3 pb-2 dark:border-slate-800" data-testid="card-tx-list">
                    <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-violet-700 dark:text-violet-300">
                      {s.t("card_tx_title", "Expense bills (TX)")} · {s.t("tx_total", "Total")} {timesLabel(s, txRows.reduce((a, r) => a + (r.linkedBills?.length ?? 0), 0))}
                    </p>
                    <div className="grid grid-cols-[auto_1fr_auto] items-center gap-x-3 gap-y-1.5 text-[11.5px]">
                      {txRows.slice(0, 6).map((r) => (
                        <div key={r.id} className="contents">
                          <button type="button" onClick={() => { setReportExpenseId(null); setReportBillId(r.id); }} className="text-start font-mono font-bold text-blue-700 underline underline-offset-2 dark:text-blue-300" dir="ltr">{r.billNo || "—"}</button>
                          <ExpenseTxNumbers s={s} billNo={r.billNo} bills={r.linkedBills ?? []} testId="card-tx-numbers"
                            onOpenBill={(bid) => { setOpenLinkedId(bid); setOpenId(r.id); setOpenFocusForm(false); }} />
                          <span className="text-end font-mono font-black tabular-nums" dir="ltr">{money(r.expenseTotal)}</span>
                        </div>
                      ))}
                    </div>
                    {txRows.length > 6 && <p className="mt-1 text-[10.5px] text-slate-400">+{txRows.length - 6}</p>}
                  </div>
                )}
                <div className="overflow-x-auto">
                  <table className="w-full text-[11px]">
                    <thead><tr className="text-[10px] uppercase tracking-wider text-slate-400 border-b border-slate-100 dark:border-slate-800">
                      <th className={`px-3 py-1.5 font-bold ${s.textStart}`}>{s.t("col_type", "Type")}</th>
                      <th className="px-3 py-1.5 text-end font-bold">{s.t("summary_bills", "Bills")}</th>
                      <th className="px-3 py-1.5 text-end font-bold">{s.t("posting_posted", "Transferred")}</th>
                      <th className="px-3 py-1.5 text-end font-bold">{s.t("col_amount", "Amount")}</th>
                    </tr></thead>
                    <tbody>
                      {expAnalytics.typeRows.length === 0 ? (
                        <tr><td colSpan={4} className="px-3 py-4 text-center text-slate-400">{s.t("no_daily_expenses", "No expense bills in your scope.")}</td></tr>
                      ) : expAnalytics.typeRows.map((t) => (
                        <tr key={t.type} className="border-b border-slate-50 dark:border-slate-800/60">
                          <td className="px-3 py-1.5 font-bold text-slate-800 dark:text-slate-200">{t.type}</td>
                          <td className="px-3 py-1.5 text-end">{t.bills}</td>
                          <td className="px-3 py-1.5 text-end text-emerald-600 dark:text-emerald-400">{t.transferred}</td>
                          <td className="px-3 py-1.5 text-end font-mono font-black text-slate-800 dark:text-slate-100">{t.currency} {money(t.amount)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </DemoCard>
            {/* 4. Branch & User details (Country / Branch roles only — real session data, no sensitive fields) */}
            {showBranchUserCard && (
              <DemoCard color={DEMO_CARD_COLORS[3]} icon={<Building2 />} title={s.t("branch_user_details", "Branch & user details")}>
                <div>
                  <div className="space-y-1.5 text-xs">
                    <div className="flex justify-between gap-2"><span className="text-slate-400">{s.t("detail_role", "Role")}</span><span className="font-bold text-slate-800 dark:text-slate-200">{roleLabel}</span></div>
                    {scope.countryName && <div className="flex justify-between gap-2"><span className="text-slate-400">{s.t("col_country", "Country")}</span><span className="font-bold text-slate-800 dark:text-slate-200">{scope.countryName}</span></div>}
                    {scope.branchDisplayName && <div className="flex justify-between gap-2"><span className="text-slate-400">{s.t("detail_branch", "Branch")}</span><span className="font-bold text-slate-800 dark:text-slate-200">{scope.branchDisplayName}</span></div>}
                    {scope.userName && <div className="flex justify-between gap-2"><span className="text-slate-400">{s.t("detail_user", "User")}</span><span className="font-bold text-slate-800 dark:text-slate-200">{scope.userName}</span></div>}
                  </div>
                  <p className="mt-2 border-t border-slate-100 pt-2 text-[10px] text-slate-400 dark:border-slate-800">{s.t("scope_note", "You see only your own country/branch bills. Amounts stay in each bill's own currency.")}</p>
                </div>
              </DemoCard>
            )}
          </DemoCardsGrid>
        )}

        {/* Filter bar */}
        <Card className="shadow-sm">
          <CardContent className="flex flex-col gap-3 p-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap gap-1.5">
              {availableTabs.map((m) => (
                <button
                  key={m}
                  onClick={() => setModuleTab(m)}
                  className={`rounded-md px-2.5 py-1.5 text-xs font-semibold transition ${
                    moduleTab === m
                      ? "bg-primary text-white shadow-sm"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300"
                  }`}
                >
                  {getTabLabel(m)}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {canChooseSection && (
                <select
                  aria-label={s.t("section_label", "Section")}
                  value={sectionFilter}
                  onChange={(e) => setSectionFilter(e.target.value as "all" | "business" | "shipping")}
                  className={`rounded-md border px-2.5 py-2 text-xs font-semibold ${sectionFilter !== "all" ? "border-amber-400 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950/40" : "border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"}`}
                >
                  <option value="all">{s.t("section_all", "All Sections")}</option>
                  <option value="business">{s.t("section_business", "Business")}</option>
                  <option value="shipping">{s.t("section_shipping", "Shipping Line")}</option>
                </select>
              )}
              <div className="relative">
                <Search className={`absolute top-2.5 h-3.5 w-3.5 text-slate-400 ${s.isRtl ? "right-2.5" : "left-2.5"}`} />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && load()}
                  placeholder={`${s.t("col_bill_no", "Bill No.")} / ${s.t("col_party", "Party / Account")}`}
                  className={`w-56 rounded-md border border-slate-200 bg-white py-2 text-xs dark:border-slate-800 dark:bg-slate-900 ${s.isRtl ? "pr-8 pl-3" : "pl-8 pr-3"}`}
                />
              </div>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as any)}
                className={`rounded-md border px-2.5 py-2 text-xs ${
                  statusFilter !== "all"
                    ? "border-blue-400 bg-blue-50 font-semibold text-blue-700 dark:border-blue-700 dark:bg-blue-950/40"
                    : "border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
                }`}
              >
                <option value="all">{s.t("col_status", "Status")}</option>
                <option value="open">{s.t("status_open", "Open")}</option>
                <option value="in_progress">{s.t("status_in_progress", "In Progress")}</option>
                <option value="closed">{s.t("status_closed", "Closed")}</option>
              </select>
              {filtersActive && (
                <Button
                  variant="outline"
                  size="sm"
                  className="h-8 text-xs"
                  onClick={() => { setModuleTab("all"); setStatusFilter("all"); setSearch(""); setTimeout(load, 0); }}
                >
                  {s.t("clear_filters", "Clear Filters")}
                </Button>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Conditional View: General Expenses Table vs Transferred Bills Register Table */}
        {moduleTab === "general_expenses" ? (
          <Card className="overflow-hidden shadow-sm">
            <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50 px-4 py-2.5 dark:border-slate-800 dark:bg-slate-900/60">
              <div className="flex items-center gap-2">
                <Receipt className="h-4 w-4 text-primary" />
                <span className="text-xs font-bold uppercase text-slate-700 dark:text-slate-200">
                  {s.t("tab_general_expenses", "General Expenses")}
                </span>
                <span className="rounded bg-slate-200 px-2 py-0.5 text-xs font-semibold text-slate-600 dark:bg-slate-700 dark:text-slate-300">
                  {expensesBills.length}
                </span>
              </div>
              <Button size="sm" asChild className="h-7 bg-blue-600 hover:bg-blue-700 text-white font-medium text-xs shadow-sm">
                <Link href="/dashboard/roznamcha/expenses-bill">
                  <Plus className="mr-1 h-3 w-3" /> {s.t("btn_new_expense_bill", "New Expense Bill")}
                </Link>
              </Button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b bg-slate-50 text-xs uppercase text-slate-500 dark:bg-slate-900/40">
                  <tr>
                    <Th className={`px-4 py-3 font-semibold ${s.textStart}`}>{s.t("col_bill_no", "Bill No.")}</Th>
                    <Th className={`px-4 py-3 font-semibold ${s.textStart}`}>{s.t("f_details", "Details / Narration")}</Th>
                    <Th className={`px-4 py-3 font-semibold ${s.textStart}`}>{s.t("col_manual_bill", "Manual Bill / Contract")}</Th>
                    <Th className={`px-4 py-3 font-semibold ${s.textStart}`}>{s.t("col_date", "Date")}</Th>
                    <Th className={`px-4 py-3 font-semibold ${s.textStart}`}>{s.t("col_branch", "Branch")}</Th>
                    <Th className="px-4 py-3 text-right font-semibold">{s.t("f_grand_amount", "Grand Amount")}</Th>
                    <Th className="px-4 py-3 text-center font-semibold">{s.t("f_posting", "Accounting")}</Th>
                    <Th className="px-4 py-3 text-center font-semibold">{s.t("col_actions", "Actions")}</Th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {loading ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-10 text-center text-slate-400">
                        <RefreshCw className="mx-auto mb-2 h-5 w-5 animate-spin text-slate-300" />
                        {s.tGlobal("common.loading", "Loading…")}
                      </td>
                    </tr>
                  ) : expensesBills.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-12 text-center text-slate-500">
                        <FileText className="mx-auto mb-3 h-8 w-8 opacity-20" />
                        {s.t("no_daily_expenses", "No Daily-Payment expense bills in your scope.")}
                      </td>
                    </tr>
                  ) : (
                    expensesBills.map((b: any) => (
                      <tr key={b.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40">
                        <td className="px-4 py-3 font-mono font-semibold text-slate-800 dark:text-white">{b.billSerial || "—"}</td>
                        <td className="px-4 py-3 text-slate-600 dark:text-slate-300 font-medium">{b.billTitle || "—"}</td>
                        <td className="px-4 py-3 text-slate-500">{b.referenceNo || "—"}</td>
                        <td className="px-4 py-3 text-slate-600 dark:text-slate-400">{b.billDate ? new Date(b.billDate).toLocaleDateString("en-GB") : "—"}</td>
                        <td className="px-4 py-3 text-slate-600 dark:text-slate-400">{b.branchLabel || "—"}</td>
                        <td className="px-4 py-3 text-right font-mono font-bold text-slate-900 dark:text-white">
                          <span className="mr-1 text-xs text-slate-400 font-normal">{b.currency}</span>
                          {money(b.grandTotal)}
                        </td>
                        <td className="px-4 py-3 text-center">
                          {b.transferredToRoznamcha ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300 whitespace-nowrap">
                              <CheckCircle2 className="h-3 w-3" /> {s.t("posting_posted", "Posted")}
                            </span>
                          ) : (
                            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-500 dark:bg-slate-800">{s.t("posting_unposted", "Not posted")}</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-center">
                          <div className="flex items-center justify-center gap-1.5">
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 px-2.5 gap-1 text-xs border-blue-200 text-blue-700 hover:bg-blue-50 dark:border-blue-800 dark:text-blue-300"
                              onClick={() => handleViewGeneralBill(b)}
                              title={s.t("btn_view_report", "View Report")}
                            >
                              <Eye className="h-3.5 w-3.5" />
                              <span>{s.t("btn_view_report", "View Report")}</span>
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-7 px-2 text-xs text-slate-600 hover:text-slate-900"
                              asChild
                            >
                              <Link href={`/dashboard/roznamcha/expenses-bill?id=${b.id}`}>
                                {s.t("btn_open_bill", "Open Bill")}
                              </Link>
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        ) : (
          /* Register table */
          <Card className="overflow-hidden shadow-sm">
            {costProfit ? (
              <div className="overflow-x-auto">
                <BillCostTable
                  rows={rows as unknown as CostRow[]}
                  s={s}
                  moduleLabel={moduleLabel}
                  loading={loading}
                  emptyText={filtersActive ? s.t("empty_filtered", "No bills match the selected filters.") : s.t("empty", "No submitted bills yet.")}
                  onOpenBill={(r) => { setOpenLinkedId(null); setOpenId(r.id); setOpenFocusForm(false); }}
                  menu={(r) => (
                    <button type="button" onClick={() => { setReportExpenseId(null); setReportBillId(r.id); }}
                      className="whitespace-nowrap rounded-md border border-blue-200 px-2 py-1 text-[11px] font-bold text-blue-700 hover:bg-blue-50 dark:border-blue-800 dark:text-blue-300">
                      {s.t("view_report", "View Report")}
                    </button>
                  )}
                />
              </div>
            ) : (
            <div className="overflow-x-auto">
              {/* owner 26-Dec-2026: each expense bill of a bill on its own line, full grid lines; no original / final bill amounts here */}
              <table data-no-cards className="w-full text-left text-sm [&_td]:border [&_td]:border-slate-200 [&_th]:border [&_th]:border-slate-200 dark:[&_td]:border-slate-700 dark:[&_th]:border-slate-700">
                <thead className="border-b bg-slate-50 text-xs uppercase text-slate-500 dark:bg-slate-900/60">
                  <tr>
                    <Th className={`px-4 py-3 font-semibold ${s.textStart}`}>{s.t("col_source", "Source Module")}</Th>
                    <Th className={`px-4 py-3 font-semibold ${s.textStart}`}>{s.t("col_bill_no", "Bill No.")}</Th>
                    <Th className={`px-4 py-3 font-semibold ${s.textStart}`}>{s.t("col_date", "Date")}</Th>
                    <Th className={`px-4 py-3 font-semibold ${s.textStart}`}>{section === "sales" ? s.t("col_customer", "Customer") : s.t("col_supplier", "Supplier")}</Th>
                    <Th className={`px-4 py-3 font-semibold ${s.textStart}`}>{section === "sales" ? s.t("col_sales_account", "Sales Account") : s.t("col_purchase_account", "Purchase Account")}</Th>
                    <Th className={`px-4 py-3 font-semibold ${s.textStart}`}>{s.t("col_goods_qty", "Goods · Qty")}</Th>
                    <Th className="px-2 py-3 text-center font-semibold">#</Th>
                    <Th className={`px-3 py-3 font-semibold ${s.textStart}`}>{s.t("col_tx_bills", "Expense Bills (TX)")}</Th>
                    <Th className="px-3 py-3 text-right font-semibold">{s.t("col_amount", "Amount")}</Th>
                    <Th className="px-4 py-3 text-right font-black bg-slate-100 text-slate-800 dark:bg-slate-800">{s.t("col_expenses", "Expenses")}</Th>
                    <Th className="px-4 py-3 text-center font-semibold">{s.t("col_status", "Status")}</Th>
                    <Th className="px-4 py-3 text-center font-semibold w-24">{s.t("col_actions", "Actions")}</Th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {loading ? (
                    <tr>
                      <td colSpan={12} className="px-4 py-10 text-center text-slate-400">
                        <RefreshCw className="mx-auto mb-2 h-5 w-5 animate-spin text-slate-300" />
                        {s.tGlobal("common.loading", "Loading…")}
                      </td>
                    </tr>
                  ) : rows.length === 0 ? (
                    <tr>
                      <td colSpan={12} className="px-4 py-12 text-center text-slate-500">
                        <FileText className="mx-auto mb-3 h-8 w-8 opacity-20" />
                        {filtersActive
                          ? s.t("empty_filtered", "No bills match the selected filters.")
                          : s.t("empty", "No submitted bills yet.")}
                      </td>
                    </tr>
                  ) : (
                    rows.map((r) => (
                      <BillExpenseRow
                        key={r.id}
                        r={r}
                        s={s}
                        moduleLabel={moduleLabel}
                        statusLabel={statusLabel}
                        onViewReport={(expenseBillId) => { setReportExpenseId(typeof expenseBillId === "string" ? expenseBillId : null); setReportBillId(r.id); }}
                        onView={() => { setOpenLinkedId(null); setOpenId(r.id); setOpenFocusForm(false); }}
                        onAdd={() => { setOpenLinkedId(null); setOpenId(r.id); setOpenFocusForm(true); }}
                        onOpenLinked={(linkedId) => { setOpenLinkedId(linkedId); setOpenId(r.id); setOpenFocusForm(false); }}
                      />
                    ))
                  )}
                </tbody>
                <tfoot className="border-t-2 border-slate-200 bg-slate-100 dark:border-slate-700 dark:bg-slate-800/60">
                  <tr>
                    <td colSpan={6} className="px-4 py-3 text-end font-black text-slate-600 dark:text-slate-300">
                      {s.t("summary_expenses", "Expenses Total")}
                    </td>
                    <td colSpan={3} className="px-4 py-3 text-[11px] font-extrabold text-violet-700 dark:text-violet-300">{timesLabel(s, rows.reduce((a, x) => a + (x.linkedBills?.length ?? 0), 0))}</td>
                    <td className="px-4 py-3 text-right font-mono text-lg font-black text-primary">{money(summary?.expenseTotal)}</td>
                    <td colSpan={2} />
                  </tr>
                </tfoot>
              </table>
            </div>
            )}
          </Card>
        )}
      </div>

      {openId && (
        <BillExpenseDetailModal
          id={openId}
          s={s}
          focusForm={openFocusForm}
          openLinkedId={openLinkedId}
          onClose={() => {
            setOpenId(null); setOpenLinkedId(null);
            // opened from another screen (P/S Journal transfer): closing returns there
            const qp = typeof window !== "undefined" ? new URLSearchParams(window.location.search) : null;
            const rt = qp?.get("returnTo");
            if (qp?.get("open") === openId && rt && rt.startsWith("/dashboard") && !rt.startsWith("//")) window.location.assign(rt);
          }}
          onChanged={load}
        />
      )}

      {reportBillId && (
        <SimpleModal
          isOpen={true}
          onClose={() => setReportBillId(null)}
          title={s.t("linked_report_modal_title", "Linked Expense & Cost Report")}
          maxWidth="max-w-[1600px]"
        >
          <div className="max-h-[85vh] overflow-y-auto">
            <BillDrilldownView id={reportBillId} lang={lang} focusExpenseBillId={reportExpenseId} />
          </div>
        </SimpleModal>
      )}

      {viewGeneralBill && (
        <SimpleModal
          isOpen={true}
          onClose={() => setViewGeneralBill(null)}
          title={s.t("linked_report_modal_title", "Linked Expense & Cost Report")}
          maxWidth="max-w-5xl"
        >
          <div className="flex flex-col gap-4">
            <div className="flex justify-end gap-2 print:hidden">
              <Button
                size="sm"
                onClick={() => printScreen()}
                className="h-8 bg-blue-600 hover:bg-blue-700 text-white text-xs shadow-sm"
              >
                <Printer className="mr-1.5 h-3.5 w-3.5" /> {s.t("print_report", "Print Report")}
              </Button>
            </div>
            <div className="bg-slate-600 p-4 md:p-8 rounded-lg overflow-y-auto max-h-[75vh] flex justify-center print:hidden shadow-inner overflow-x-auto">
              <div className="bg-white shadow-2xl w-[210mm] min-h-[297mm] flex-shrink-0 origin-top p-6">
                <ExpensesInvoicePrint bill={viewGeneralBill} />
              </div>
            </div>
            <div className="hidden print:block">
              <ExpensesInvoicePrint bill={viewGeneralBill} />
            </div>
          </div>
        </SimpleModal>
      )}
    </div>
  );
}

/* ── Register row: matches the ExpensesBillRow pattern (Eye + MoreHorizontal menu) ── */
function BillExpenseRow({
  r, s, moduleLabel, statusLabel, onViewReport, onView, onAdd, onOpenLinked
}: {
  r: BillRow;
  s: ReturnType<typeof useErpScreen>;
  moduleLabel: (m: SourceModule) => string;
  statusLabel: (st: BillRow["status"] | "all") => string;
  onViewReport: (expenseBillId?: unknown) => void;
  onView: () => void;
  onAdd: () => void;
  onOpenLinked: (linkedBillId: string) => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setMenuOpen(false); };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, []);

  const kindLabel = (k: string | null) => s.tGlobal(`ebl.kind_${k || "other"}`, (k || "other").replace(/_/g, " "));
  const linked = r.linkedBills ?? [];
  const pending = r.pendingBills ?? [];
  const lines = linked.length + pending.length;
  const span = 1;
  const lineCells = (i: number) => {
    if (lines === 0) return (<>
      <td className="px-2 py-2 text-center text-slate-400">—</td>
      <td className="px-3 py-2" data-testid="row-linked-bills"><ExpenseTxNumbers s={s} billNo={r.billNo} bills={[]} onOpenBill={onOpenLinked} /></td>
      <td className="px-3 py-2 text-right font-mono text-slate-400">—</td>
    </>);
    if (i < linked.length) {
      const b = linked[i];
      return (<>
        <td className="px-2 py-2 text-center"><b className="font-mono text-violet-700 dark:text-violet-300" dir="ltr">{i + 1}</b></td>
        <td className="px-3 py-2" data-testid="row-linked-bills">
          <button type="button" onClick={() => onOpenLinked(b.id)} className="whitespace-nowrap text-start text-[12px] font-semibold text-slate-800 hover:text-violet-700 dark:text-slate-200">
            {kindLabel(b.kind)} {s.t("tx_bill_word", "Expenses Bill")}
          </button>
          <div className="whitespace-nowrap text-[10.5px] text-slate-500"><bdi dir="ltr" className="font-mono">{b.serialNo || "—"}</bdi> · {b.posted ? s.t("tx_posted", "Posted ✓") : s.t("tx_saved", "Saved")}</div>
        </td>
        <td className="px-3 py-2 text-right font-mono font-bold text-rose-600" dir="ltr">{b.total == null ? "—" : money(Number(b.total))}</td>
      </>);
    }
    const p = pending[i - linked.length];
    return (<>
      <td className="px-2 py-2 text-center"><b className="font-mono text-violet-700 dark:text-violet-300" dir="ltr">{i + 1}</b></td>
      <td className="px-3 py-2" data-testid="row-linked-bills">
        <button type="button" onClick={() => onOpenLinked(`pending:${p.id}`)} data-testid="row-pending-bill" className="whitespace-nowrap text-start text-[12px] font-semibold text-slate-800 hover:text-violet-700 dark:text-slate-200">
          {p.typeLabel} {s.t("tx_bill_word", "Expenses Bill")}
        </button>
        <div><span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-extrabold text-amber-900 dark:bg-amber-950/50 dark:text-amber-200">{s.t("tx_open_amount", "Open to enter amount")}</span></div>
      </td>
      <td className="px-3 py-2 text-right font-mono text-slate-400">—</td>
    </>);
  };

  return (
    <>
    <tr className="transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/40">
      <td rowSpan={span} className="px-4 py-3">
        <span className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-bold uppercase text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 whitespace-nowrap">
          {moduleLabel(r.sourceModule)}
        </span>
      </td>
      <td rowSpan={span} className="px-4 py-3 font-semibold text-slate-800 dark:text-white"><button type="button" onClick={onViewReport} className="whitespace-nowrap text-start text-blue-700 underline-offset-2 hover:underline dark:text-blue-300">{r.billNo || "—"}{Number(r.loadingCount) > 0 && <span className="ms-1 font-mono">[{r.loadingCount}]</span>}</button></td>
      <td rowSpan={span} className="px-4 py-3 text-slate-600 dark:text-slate-400">
        {r.transactionDate ? new Date(r.transactionDate).toLocaleDateString("en-GB") : "—"}
        <div className="text-[11px] text-slate-400">{r.branchLabel}</div>
      </td>
      <td rowSpan={span} className="px-4 py-3">
        <div className="font-medium text-slate-800 dark:text-white">{r.partyName || "—"}</div>
        {r.partyAccountNo && <div className="whitespace-nowrap font-mono text-[11px] text-slate-400" dir="ltr">{r.partyAccountNo}</div>}
      </td>
      <td rowSpan={span} className="min-w-[150px] px-4 py-3">
        <div className="font-medium text-slate-800 dark:text-white">{r.ownAccountName || "—"}</div>
        {r.ownAccountNo && <div className="font-mono text-[11px] text-slate-400" dir="ltr">{r.ownAccountNo}</div>}
      </td>
      <td rowSpan={span} className="min-w-[110px] px-4 py-3">
        <div className="font-medium text-slate-800 dark:text-white">{r.goodsName || "—"}</div>
        {r.goodsQty != null && <div className="text-[11px] text-slate-400"><span dir="ltr">{Number(r.goodsQty).toLocaleString("en-US")}</span> {r.goodsUnit || ""}</div>}
      </td>
      <td className="px-2 py-2 text-center"><b className="font-mono text-violet-700 dark:text-violet-300" dir="ltr">{lines || "—"}</b></td>
      <td className="px-3 py-2" data-testid="row-linked-bills">
        {lines === 0 ? <ExpenseTxNumbers s={s} billNo={r.billNo} bills={[]} onOpenBill={onOpenLinked} /> : (
          <div className="flex flex-wrap items-center gap-1">
            {linked.map((b, i) => (
              <button key={b.id} type="button" onClick={() => onOpenLinked(b.id)} title={`${kindLabel(b.kind)} ${s.t("tx_bill_word", "Expenses Bill")} · ${b.serialNo || ""} · ${b.posted ? s.t("tx_posted", "Posted ✓") : s.t("tx_saved", "Saved")}`}
                className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-violet-200 bg-violet-50 px-1.5 py-0.5 text-[10.5px] font-semibold text-violet-800 hover:bg-violet-100 dark:border-violet-800 dark:bg-violet-950/40 dark:text-violet-200">
                <b className="font-mono" dir="ltr">{i + 1}</b>{kindLabel(b.kind)}
                <span className="font-mono text-rose-600" dir="ltr">{b.total == null ? "" : money(Number(b.total))}</span>
              </button>
            ))}
            {pending.map((p, j) => (
              <button key={p.id} type="button" onClick={() => onOpenLinked(`pending:${p.id}`)} data-testid="row-pending-bill" title={s.t("tx_open_amount", "Open to enter amount")}
                className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[10.5px] font-semibold text-amber-900 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                <b className="font-mono" dir="ltr">{linked.length + j + 1}</b>{p.typeLabel}
              </button>
            ))}
          </div>
        )}
      </td>
      <td className="px-3 py-2 text-right font-mono font-bold text-rose-600" dir="ltr">{linked.length ? money(linked.reduce((a, b) => a + (Number(b.total) || 0), 0)) : "—"}</td>
      <td rowSpan={span} className="bg-slate-50/50 px-4 py-3 text-right font-mono font-bold text-rose-600 dark:bg-slate-800/40">
        {money(r.expenseTotal)}
        {r.expenseCount > 0 && <LinkedExpensePeek billId={r.id} count={r.expenseCount} s={s} onOpen={onViewReport} />}
      </td>
      <td rowSpan={span} className="px-4 py-3 text-center">
        {r.eligibility === "withdrawn" ? (
          <span className="rounded border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-bold uppercase text-amber-700 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-300 whitespace-nowrap">
            {s.t("eligibility_withdrawn", "Withdrawn")}
          </span>
        ) : (
          <span className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-bold uppercase text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 whitespace-nowrap">
            {statusLabel(r.status)}
          </span>
        )}
      </td>
      <td rowSpan={span} className="relative px-4 py-3 text-center">
        <div className="flex items-center justify-center gap-1.5" ref={ref}>
          <Button
            variant="outline"
            size="sm"
            className="h-7 px-2.5 gap-1 text-xs border-blue-200 text-blue-700 hover:bg-blue-50 dark:border-blue-800 dark:text-blue-300 font-medium"
            onClick={onViewReport}
            title={s.t("btn_view_report", "View Report")}
          >
            <Eye className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{s.t("btn_view_report", "View Report")}</span>
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-slate-600 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800"
            onClick={() => (pending.length && !linked.length ? onOpenLinked(`pending:${pending[0].id}`) : onView())}
            title={s.t("open_detail", "Open")}
          >
            {s.t("open", "Open")}
          </Button>
          <div className="relative">
            <Button variant="ghost" size="sm" className="h-7 w-7 p-0" onClick={() => setMenuOpen(!menuOpen)}>
              <MoreHorizontal className="h-4 w-4 text-slate-500" />
            </Button>
            {menuOpen && (
              <div className={`absolute z-50 mt-1 w-44 overflow-hidden rounded-md border bg-white py-1 text-left text-sm shadow-lg dark:border-slate-700 dark:bg-slate-900 ${s.isRtl ? "left-0" : "right-0"}`}>
                <button className="flex w-full items-center gap-2 px-3 py-2 text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800" onClick={() => { setMenuOpen(false); onViewReport(); }}>
                  <Eye className="h-4 w-4" /> {s.t("btn_view_report", "View Report")}
                </button>
                <button className="flex w-full items-center gap-2 px-3 py-2 text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800" onClick={() => { setMenuOpen(false); onView(); }}>
                  <FileText className="h-4 w-4" /> {s.t("open_detail", "Open")}
                </button>
                <Link
                  href={`/dashboard/bill-cost-profit/bill/${r.id}`}
                  className="flex w-full items-center gap-2 px-3 py-2 text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800"
                  onClick={() => setMenuOpen(false)}
                >
                  <BookCheck className="h-4 w-4" /> {s.t("open_drilldown", "Cost & Profit drill-down")}
                </Link>
                {r.eligibility === "active" && (
                  <button className="flex w-full items-center gap-2 px-3 py-2 text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800" onClick={() => { setMenuOpen(false); onAdd(); }}>
                    <Plus className="h-4 w-4" /> {s.t("add_expense", "Add Expense")}
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </td>
    </tr>
    {Array.from({ length: span - 1 }, (_, k) => (
      <tr key={k} className="transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/40" data-testid="row-tx-line">{lineCells(k + 1)}</tr>
    ))}
    </>
  );
}

/* ── Detail modal: Original Bill card + Additional Expenses table + Add form ── */
function BillExpenseDetailModal({
  id, s, focusForm, openLinkedId = null, onClose, onChanged
}: {
  id: string;
  s: ReturnType<typeof useErpScreen>;
  focusForm: boolean;
  /** a linked expense bill to open straight away (clicked in the Expenses column / deep link) */
  openLinkedId?: string | null;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const erpScope = useErpScope();
  const canReopen = Boolean(erpScope.isSuperAdmin || (erpScope.roles ?? []).some((r) => r === "super_admin" || r === "admin" || r === "country_admin")); // reopen = balanced reversal + audit; Admin roles only
  const [err, setErr] = useState<string | null>(null);
  const [form, setForm] = useState({ expenseType: "shipping", details: "", currency: "", amount: "", exchangeRate: "", taxMode: "exempt" as TaxMode, taxCode: "" });
  const formRef = useRef<HTMLDivElement>(null);

  // Phase 7 — AI receipt intake (reuses the existing AI Document Intake engine).
  // A reviewed freight/customs/clearing invoice prefills ONE expense line; the
  // user verifies every value and then posts. The AI never posts.
  const intake = useIntakeDraft("bill_expense_line");
  const [aiPrefilled, setAiPrefilled] = useState(false);
  useEffect(() => {
    const p = intake.payload;
    if (!intake.draft || !p) return;
    setForm((f) => ({
      ...f,
      currency: (p.currency ? String(p.currency) : f.currency).toUpperCase().slice(0, 3) || f.currency,
      amount: p.amount != null && Number(p.amount) > 0 ? String(p.amount) : f.amount,
      exchangeRate: p.exchangeRate != null && Number(p.exchangeRate) > 0 ? String(p.exchangeRate) : f.exchangeRate,
      details: [p.party, p.reference, p.containerNo].filter(Boolean).join(" · ") || f.details
    }));
    setAiPrefilled(true);
  }, [intake.draft]); // eslint-disable-line react-hooks/exhaustive-deps

  // Phase 2 — DR/CR posting
  const [ledgers, setLedgers] = useState<Array<{ id: string; code: string | null; name: string; currency: string | null }>>([]);
  const [postLine, setPostLine] = useState<Line | null>(null);
  const [postForm, setPostForm] = useState({ expenseAccountId: "", counterAccountId: "" });
  const [postBusy, setPostBusy] = useState(false);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/erp/bill-expenses/${id}`);
      const j = await res.json();
      if (j.ok) {
        setData(j.data);
        setForm((f) => ({ ...f, currency: f.currency || j.data.billExpense.currency || "USD" }));
      }
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => { reload(); }, [reload]);
  useEffect(() => {
    if (focusForm && !loading && formRef.current) formRef.current.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [focusForm, loading]);

  // Load ledgers scoped to this bill's country/branch for the DR/CR pickers
  const beScope = data?.billExpense;
  useEffect(() => {
    if (!beScope) return;
    const qs = new URLSearchParams();
    if (beScope.countryId) qs.set("countryId", beScope.countryId);
    if (beScope.countryBranchId) qs.set("countryBranchId", beScope.countryBranchId);
    if (beScope.cityBranchId) qs.set("cityBranchId", beScope.cityBranchId);
    fetch(`/api/erp/ledgers?${qs.toString()}`)
      .then((r) => r.json())
      .then((j) => {
        const rows = j?.data?.ledgers ?? j?.ledgers ?? j?.data ?? [];
        if (Array.isArray(rows)) setLedgers(rows.map((l: any) => ({ id: l.id, code: l.code ?? null, name: l.name, currency: l.currency ?? null })));
      })
      .catch(() => {});
  }, [beScope?.countryId, beScope?.countryBranchId, beScope?.cityBranchId]); // eslint-disable-line react-hooks/exhaustive-deps

  async function doPost() {
    if (!postLine || !postForm.expenseAccountId || !postForm.counterAccountId) return;
    if (postForm.expenseAccountId === postForm.counterAccountId) {
      setErr(s.t("v_diff_accounts", "The expense account and the counter account must be different."));
      return;
    }
    setPostBusy(true);
    setErr(null);
    try {
      const res = await fetch(`/api/erp/bill-expenses/${id}/lines/${postLine.id}/post`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(postForm)
      });
      const j = await res.json();
      if (!res.ok || !j.ok) throw new Error(j?.error?.message || "");
      setPostLine(null);
      setPostForm({ expenseAccountId: "", counterAccountId: "" });
      await reload();
      onChanged();
    } catch (e) {
      setErr(e instanceof Error && e.message ? e.message : s.t("post_failed", "Could not post this expense to the accounts."));
    } finally {
      setPostBusy(false);
    }
  }

  async function voidLine(lineId: string) {
    if (!confirm(s.t("void_confirm", "Reverse the accounting entry for this expense line? A balanced contra entry is posted; nothing is deleted."))) return;
    setBusy(true);
    setErr(null);
    try {
      const res = await fetch(`/api/erp/bill-expenses/${id}/lines/${lineId}/void`, { method: "POST" });
      const j = await res.json();
      if (!res.ok || !j.ok) throw new Error(j?.error?.message || "");
      await reload();
      onChanged();
    } catch (e) {
      setErr(e instanceof Error && e.message ? e.message : s.t("void_failed", "Could not void this posting."));
    } finally {
      setBusy(false);
    }
  }

  const be = data?.billExpense;
  const lines: Line[] = data?.lines ?? [];
  // "New Expense Bill": one Office-Expenses-Bill form per bill (Customs, Clearing Agent, Truck, …), all linked to this source bill.
  const lt = (k: string, fb: string) => uiT(s.lang as SupportedLanguage, k as never, fb);
  const linkedBills: Array<{ id: string; serialNo: string; billDate: string; billTitle: string; kind: ExpenseKind | null; currency: string; transferred: boolean; hasAccounts?: boolean; total: number }> = data?.linkedBills ?? [];
  const linkedTotal = linkedBills.reduce((a, b) => a + (b.total || 0), 0);
  const pendingBills: TxPendingBill[] = data?.pendingBills ?? [];
  // the pending bill type being completed (its own name, agent / account and branch carry into the form)
  const [pendingCtx, setPendingCtx] = useState<(TxPendingBill & { countryId?: string | null; countryBranchId?: string | null; cityBranchId?: string | null }) | null>(null);
  const debitAccount: { ledgerId: string; name: string; code?: string | null; currency?: string | null } | null = data?.debitAccount ?? null;
  const [chooserOpen, setChooserOpen] = useState(false);
  const [pickKind, setPickKind] = useState<ExpenseKind>("customs");
  const [linkedKind, setLinkedKind] = useState<ExpenseKind | null>(null);
  const [showLegacyAdd, setShowLegacyAdd] = useState(false);
  const [editBill, setEditBill] = useState<any | null>(null);
  const [reopenFor, setReopenFor] = useState<{ id: string; serialNo: string } | null>(null);
  const [reopenReason, setReopenReason] = useState("");
  const [rowBusy, setRowBusy] = useState<string | null>(null);
  async function postJson(url: string, body: unknown) {
    const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(j?.error?.message || j?.error || j?.message || `HTTP ${res.status}`);
    return j;
  }
  async function transferLinked(b: { id: string; hasAccounts?: boolean }) {
    if (!b.hasAccounts) { setErr(lt("ebl.no_accounts", "Open the bill, choose the credit account and save it first.")); return; }
    if (!window.confirm(lt("ebl.transfer_confirm", "Post this bill to the journal? Debit: the linked bill's account. Credit: the account chosen on the bill. It is locked afterwards."))) return;
    setRowBusy(b.id); setErr(null);
    try {
      // the server posts the accounts saved with the bill; the ids below are only required by the endpoint's schema
      await postJson("/api/erp/expenses/transfer", { billId: b.id, debitLedgerId: debitAccount?.ledgerId, creditLedgerId: debitAccount?.ledgerId });
      await reload(); onChanged();
    } catch (e: any) { setErr(String(e?.message || e)); } finally { setRowBusy(null); }
  }
  async function reopenLinked() {
    if (!reopenFor) return;
    setRowBusy(reopenFor.id); setErr(null);
    try { await postJson("/api/erp/expenses/reopen", { billId: reopenFor.id, reason: reopenReason }); setReopenFor(null); setReopenReason(""); await reload(); onChanged(); }
    catch (e: any) { setErr(String(e?.message || e)); } finally { setRowBusy(null); }
  }
  async function editLinked(id: string) {
    if (!be) return;
    const res = await fetch(`/api/erp/expenses?billExpenseId=${encodeURIComponent(be.id)}`);
    const j = await res.json().catch(() => null);
    const bill = (j?.bills ?? []).find((x: any) => x.id === id);
    if (bill) { setEditBill(bill); setLinkedKind((bill.expense_kind as ExpenseKind) || "other"); }
  }
  // Open the clicked linked bill once the register row has loaded (owner 14-Dec-2026).
  const openedLinkedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!openLinkedId || !be || openedLinkedRef.current === openLinkedId) return;
    if (openLinkedId.startsWith("pending:")) {
      const p = pendingBills.find((x) => x.id === openLinkedId.slice(8));
      if (!p) return;
      openedLinkedRef.current = openLinkedId;
      setEditBill(null); setPendingCtx(p); setLinkedKind((EXPENSE_KINDS as readonly string[]).includes(p.kind) ? (p.kind as ExpenseKind) : "other");
      return;
    }
    const target = linkedBills.find((b) => b.id === openLinkedId);
    if (!target) return;
    openedLinkedRef.current = openLinkedId;
    // a posted (transferred) bill opens as its document; an open one opens in its form
    void (target.transferred ? openLinkedBill(openLinkedId) : editLinked(openLinkedId));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openLinkedId, be?.id, linkedBills.length, pendingBills.length]);

  async function openLinkedBill(id: string) {
    if (!be) return;
    const res = await fetch(`/api/erp/expenses?billExpenseId=${encodeURIComponent(be.id)}`);
    const j = await res.json().catch(() => null);
    const bill = (j?.bills ?? []).find((b: any) => b.id === id);
    if (bill) await openExpensesBillDocument(bill, s.lang as SupportedLanguage, { cityBranchId: be.cityBranchId ?? null, countryId: be.countryId ?? null });
  }
  const src = data?.sourceBill;

  // BASE currency of this bill's branch / country and the tax codes configured for that country (both read by the server)
  const baseCurrency: string = (be?.functionalCurrency || "").toUpperCase();
  const taxOptions: Array<{ code: string; name: string; rate: number }> = be?.taxOptions ?? [];
  const pickedTax = taxOptions.find((o) => o.code === form.taxCode);
  const sameCurrency = !!baseCurrency && form.currency.trim().toUpperCase() === baseCurrency;
  // the same calculation the server runs: original → converted into the base currency → tax → grand (display only, the server recalculates)
  const preview = useMemo(() => {
    if (!baseCurrency || !(Number(form.amount) > 0) || !form.currency.trim()) return null;
    try {
      return calculateExpenseLine({
        amount: Number(form.amount), currency: form.currency, baseCurrency, operation: "*",
        exchangeRate: Number(form.exchangeRate) || null,
        taxMode: form.taxMode, taxPct: form.taxMode === "exempt" ? 0 : pickedTax?.rate ?? 0
      });
    } catch {
      return null;
    }
  }, [form.amount, form.currency, form.exchangeRate, form.taxMode, baseCurrency, pickedTax?.rate]);
  const localAmount = preview?.convertedAmount ?? 0;
  const grand = preview?.grandAmount ?? 0;

  async function addExpense() {
    setErr(null);
    if (!(Number(form.amount) > 0)) return setErr(s.t("v_amount_required", "Enter an amount greater than zero."));
    if (!form.currency.trim()) return setErr(s.t("v_currency_required", "Select a currency."));
    if (!sameCurrency && !(Number(form.exchangeRate) > 0)) return setErr(s.t("v_rate_required", "Exchange rate must be greater than zero."));
    if (form.taxMode !== "exempt" && !pickedTax) return setErr(s.t("v_tax_code_required", "Choose the tax code, or mark the expense tax-exempt."));
    setBusy(true);
    try {
      const res = await fetch(`/api/erp/bill-expenses/${id}/lines`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          expenseType: form.expenseType,
          details: form.details || null,
          currency: form.currency.trim().toUpperCase(),
          amount: Number(form.amount),
          exchangeRate: sameCurrency ? undefined : Number(form.exchangeRate),
          taxMode: form.taxMode,
          taxPct: form.taxMode === "exempt" ? 0 : pickedTax?.rate ?? 0,
          taxCode: form.taxMode === "exempt" ? null : pickedTax?.code ?? null
        })
      });
      if (!res.ok) {
        const failure = await res.json().catch(() => ({}));
        throw new Error(failure?.error?.message || (typeof failure?.error === "string" ? failure.error : ""));
      }
      const created = await res.json().catch(() => null);
      const newLineId = created?.data?.id ?? created?.id;
      if (aiPrefilled && newLineId) {
        await intake.consume(newLineId);
        setAiPrefilled(false);
      }
      setForm((f) => ({ ...f, details: "", amount: "" }));
      await reload();
      onChanged();
    } catch (e) {
      setErr(e instanceof Error && e.message ? e.message : s.t("toast_error", "Could not save the expense. Please try again."));
    } finally {
      setBusy(false);
    }
  }

  async function removeLine(lineId: string) {
    setBusy(true);
    try {
      const res = await fetch(`/api/erp/bill-expenses/${id}/lines`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lineId })
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setErr(data.error?.message || data.error || s.t("toast_error", "Could not save the expense. Please try again."));
        return;
      }
      await reload();
      onChanged();
    } catch {
      setErr(s.t("toast_error", "Could not save the expense. Please try again."));
    } finally {
      setBusy(false);
    }
  }

  function printBill() {
    if (!be) return;
    // Invoice-style A4 (owner request 2026-12-13): a dark title band with the bill reference, two info cards
    // (bill / party), a clean lines table and a totals box — the way a statement is handed to a customer.
    const start = s.isRtl ? "right" : "left";
    const end = s.isRtl ? "left" : "right";
    const date = be.transactionDate ? new Date(be.transactionDate).toLocaleDateString("en-GB") : "-";
    const taxTotal = lines.reduce((sum, l) => sum + (Number(l.taxAmount) || 0), 0);
    const convertedTotal = lines.reduce((sum, l) => sum + (Number(l.localAmount) || 0), 0);
    const cur = baseCurrency ? ` ${escapeHtml(baseCurrency)}` : "";
    const html = `<!doctype html><html dir="${s.dir}"><head><meta charset="utf-8"><style>
      @page{size:A4;margin:12mm}
      *{box-sizing:border-box}
      body{font-family:'Segoe UI',Tahoma,sans-serif;color:#0f172a;font-size:11.5px;margin:0}
      .band{background:#0f172a;color:#fff;border-radius:12px;padding:16px 18px;display:flex;justify-content:space-between;align-items:flex-start;gap:16px}
      .band h1{margin:0;font-size:18px;letter-spacing:.06em;text-transform:uppercase}
      .band .sub{color:#cbd5e1;font-size:11px;margin-top:3px}
      .band .ref{text-align:${end};font-size:11px;line-height:1.6}
      .band .ref b{font-size:13px}
      .cards{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:12px}
      .card{border:1px solid #e2e8f0;border-radius:10px;padding:10px 12px}
      .card h3{margin:0 0 6px;font-size:10px;letter-spacing:.08em;text-transform:uppercase;color:#64748b}
      .row{display:flex;justify-content:space-between;gap:8px;padding:2px 0}
      .row span{color:#64748b}
      table{width:100%;border-collapse:collapse;margin-top:14px}
      thead th{background:#f1f5f9;color:#334155;font-size:9.5px;text-transform:uppercase;letter-spacing:.04em;padding:7px 8px;text-align:${start};border-bottom:2px solid #cbd5e1}
      tbody td{padding:7px 8px;border-bottom:1px solid #e2e8f0;vertical-align:top}
      tbody tr:nth-child(even) td{background:#f8fafc}
      .num{text-align:${end};font-variant-numeric:tabular-nums;white-space:nowrap}
      .totals{margin-top:12px;margin-${start}:auto;width:300px;border:1px solid #e2e8f0;border-radius:10px;overflow:hidden}
      .totals .row{padding:7px 12px;border-bottom:1px solid #f1f5f9}
      .totals .grand{background:#0f172a;color:#fff;font-weight:700;font-size:13px}
      .totals .grand span{color:#cbd5e1}
      .empty{text-align:center;color:#94a3b8;padding:18px}
      .foot{margin-top:28px;display:grid;grid-template-columns:1fr 1fr;gap:40px;font-size:10px;color:#64748b}
      .foot div{border-top:1px solid #94a3b8;padding-top:5px;text-align:center}
    </style></head><body>
      <div class="band">
        <div>
          <h1>${escapeHtml(s.t("report_title", "Bill Expenses Register"))}</h1>
          <div class="sub">${escapeHtml(be.branchLabel || "")}</div>
        </div>
        <div class="ref">
          <div>${escapeHtml(s.t("col_bill_no", "Bill No."))}: <b>${escapeHtml(be.billNo || "-")}</b></div>
          <div>${escapeHtml(s.t("col_date", "Date"))}: ${escapeHtml(date)}</div>
        </div>
      </div>
      <div class="cards">
        <div class="card">
          <h3>${escapeHtml(s.t("col_bill_no", "Bill No."))}</h3>
          <div class="row"><span>${escapeHtml(s.t("col_manual_bill", "Manual Bill / Contract"))}</span><b>${escapeHtml(be.manualBillNo || "-")}</b></div>
          <div class="row"><span>${escapeHtml(s.t("col_country", "Country"))}</span><b>${escapeHtml(be.countryName || "-")}</b></div>
          <div class="row"><span>${escapeHtml(s.t("col_original_amount", "Original Bill Amount"))}</span><b>${escapeHtml(be.currency || "")} ${money(be.originalBillAmount)}</b></div>
        </div>
        <div class="card">
          <h3>${escapeHtml(s.t("col_party", "Party / Account"))}</h3>
          <div class="row"><span>${escapeHtml(s.t("col_party", "Party / Account"))}</span><b>${escapeHtml(be.partyName || "-")}</b></div>
          <div class="row"><span>#</span><b>${escapeHtml(be.partyAccountNo || "-")}</b></div>
        </div>
      </div>
      <table>
        <thead><tr>
          <th style="width:28px">#</th><th>${escapeHtml(s.t("expense_type", "Expense Type"))}</th><th>${escapeHtml(s.t("f_details", "Details / Narration"))}</th>
          <th class="num">${escapeHtml(s.t("f_amount", "Amount"))}</th><th class="num">${escapeHtml(s.t("f_exchange_rate", "Exchange Rate"))}</th>
          <th class="num">${escapeHtml(s.t("f_converted", "Converted amount"))}${cur}</th><th class="num">${escapeHtml(s.t("f_tax_amount", "Tax amount"))}</th><th class="num">${escapeHtml(s.t("f_grand_amount", "Grand Amount"))}${cur}</th>
        </tr></thead>
        <tbody>${lines.map((l, i) => `<tr>
          <td>${i + 1}</td>
          <td><b>${escapeHtml(s.t(`et_${l.expenseType}`, l.expenseType))}</b></td>
          <td>${escapeHtml(l.details || "-")}</td>
          <td class="num">${escapeHtml(l.currency)} ${money(l.amount)}</td>
          <td class="num">${baseCurrency && l.currency.toUpperCase() === baseCurrency ? "-" : l.exchangeRate}</td>
          <td class="num">${money(l.localAmount)}</td>
          <td class="num">${l.taxPct > 0 ? `${money(l.taxAmount)} (${l.taxPct}%)` : "-"}</td>
          <td class="num"><b>${money(l.grandAmount)}</b></td>
        </tr>`).join("") || `<tr><td colspan="8" class="empty">${escapeHtml(s.t("no_lines", "No additional expenses recorded against this bill yet."))}</td></tr>`}</tbody>
      </table>
      <div class="totals">
        <div class="row"><span>${escapeHtml(s.t("f_converted", "Converted amount"))}</span><b class="num">${money(convertedTotal)}${cur}</b></div>
        <div class="row"><span>${escapeHtml(s.t("f_tax_amount", "Tax amount"))}</span><b class="num">${money(taxTotal)}${cur}</b></div>
        <div class="row grand"><span>${escapeHtml(s.t("f_grand_amount", "Grand Amount"))}</span><span class="num" style="color:#fff">${money(be.expenseTotal)}${cur}</span></div>
      </div>
      <div class="foot"><div>${escapeHtml(s.tGlobal("vch.prepared_by", "Prepared By"))}</div><div>${escapeHtml(s.tGlobal("vch.approved_by", "Approved By"))}</div></div>
    </body></html>`;
    printStore.openPrint(html, `${s.t("report_title", "Bill Expenses Register")} — ${be.billNo ?? ""}`.trim(), { lang: s.lang });
  }

  return (
    <SimpleModal
      onClose={onClose}
      title={`${s.t("title", "Bill Expenses")} — ${be?.billNo ?? ""}`.trim()}
      // full screen (owner 15-Dec-2026): the bill, where it came from and its expense bills all visible at once
      className="w-full max-w-none h-[calc(100dvh-1rem)] sm:h-[calc(100dvh-2rem)]"
    >
      <div dir={s.dir} className="flex flex-col">
        <div className="flex-1 space-y-4 overflow-y-auto overscroll-contain bg-slate-50 p-4 dark:bg-slate-950">
          {loading || !be ? (
            <div className="py-10 text-center text-slate-400">
              <RefreshCw className="mx-auto h-5 w-5 animate-spin" />
            </div>
          ) : (
            <>
              {/* Office Expenses Bill layout: 1. Branch · 2. Bill info · 3. Summary (read-only, from the original bill) */}
              <div data-testid="bill-expense-header-cards" className="grid grid-cols-1 gap-3 md:grid-cols-3">
                {([
                  ["border-t-blue-500", s.t("hdr_branch_details", "1. Branch Details"), [
                    [s.t("col_country", "Country"), be.countryName],
                    [s.t("col_branch", "Branch"), be.branchLabel],
                    [s.t("col_currency", "Currency"), be.currency],
                  ]],
                  ["border-t-amber-400", s.t("hdr_bill_info", "2. Bill Info"), [
                    [s.t("col_source", "Source Module"), be.sourceModule],
                    [s.t("col_bill_no", "Bill No."), be.billNo],
                    [s.t("col_manual_bill", "Manual Bill / Contract"), be.manualBillNo],
                    [s.t("col_date", "Date"), be.transactionDate ? new Date(be.transactionDate).toLocaleDateString("en-GB") : null],
                    [s.t("col_party", "Party / Account"), be.partyName || be.partyAccountNo],
                    ...(src?.goods_name || src?.product_summary ? [[s.t("f_details", "Details / Narration"), src.goods_name || src.product_summary]] : []),
                  ]],
                  ["border-t-orange-500", s.t("hdr_summary", "3. Summary"), [
                    [s.t("col_original_amount", "Original Bill Amount"), `${be.currency ?? ""} ${money(be.originalBillAmount)}`],
                    [s.t("additional_expenses", "Additional Expenses"), `${baseCurrency ?? ""} ${money(be.expenseTotal + linkedTotal)}`],
                    [s.t("col_lines", "Entries"), String(lines.length + linkedBills.length)],
                  ]],
                ] as Array<[string, string, Array<[string, unknown]>]>).map(([tone, title, rows]) => (
                  <Card key={title} className={`border-t-4 ${tone} shadow-sm`}>
                    <CardContent className="p-3">
                      <div className="mb-2 text-[11px] font-black uppercase text-slate-700 dark:text-slate-200">{title}</div>
                      <div className="space-y-1 text-xs">
                        {rows.map(([k, v], i) => (
                          <div key={i} className="flex items-start justify-between gap-3">
                            <span className="text-slate-500">{k}</span>
                            <span className="text-end font-semibold text-slate-800 dark:text-slate-100">{(v as any) || "—"}</span>
                          </div>
                        ))}
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>

              {/* New Expense Bill: opens the Office Expenses Bill form for THIS bill (kind chosen first) */}
              {be.eligibility === "active" && (
                <Card data-testid="new-expense-bill-panel" className="border-t-4 border-t-amber-400 shadow-sm">
                  <CardContent className="flex flex-wrap items-center justify-between gap-3 p-3">
                    <div className="text-xs">
                      <div className="font-black uppercase text-slate-700 dark:text-slate-200">{lt("ebl.linked_bills", "Expense bills")}</div>
                      {!debitAccount && <p className="mt-1 text-[11px] font-semibold text-amber-700">{lt("ebl.no_account", "This bill has no account to debit yet — set the bill's account first.")}</p>}
                    </div>
                    <div className="flex items-center gap-3">
                      <button type="button" className="text-[11px] text-slate-500 underline" onClick={() => setShowLegacyAdd((v) => !v)}>{lt("ebl.legacy_add", "Add a single quick line instead")}</button>
                      <Button data-testid="new-expense-bill-btn" onClick={() => setChooserOpen(true)} disabled={!debitAccount} className="font-bold shadow-md shadow-primary/20">
                        <Plus className="mr-1 h-4 w-4" /> {lt("ebl.new_bill", "New Expense Bill")}
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              )}

              {/* Linked expense bills: each Customs / Clearing / Truck … bill with its total; Open → its printable bill */}
              <Card data-testid="linked-expense-bills" className="overflow-hidden shadow-sm">
                <CardHeader className="flex-row items-center justify-between border-b border-slate-100 bg-slate-50 px-3 py-2 dark:border-slate-800 dark:bg-slate-900/60">
                  <CardTitle className="text-[11px] font-bold uppercase text-slate-600 dark:text-slate-300">{lt("ebl.linked_bills", "Expense bills")}</CardTitle>
                  <span className="font-mono text-xs font-bold text-rose-600">{lt("ebl.total_expenses", "Total expenses")}: {baseCurrency ? `${baseCurrency} ` : ""}{money(be.expenseTotal + linkedTotal)}</span>
                </CardHeader>
                <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="border-b bg-slate-50 text-[11px] uppercase text-slate-500 dark:bg-slate-900/40">
                    <tr>
                      <th className={`px-3 py-2 font-semibold ${s.textStart}`}>{lt("ebl.col_bill_no", "Bill No.")}</th>
                      <th className={`px-3 py-2 font-semibold ${s.textStart}`}>{lt("ebl.col_type", "Type")}</th>
                      <th className="px-3 py-2 text-right font-semibold">{lt("ebl.col_amount", "Amount")}</th>
                      <th className="px-3 py-2 text-center font-semibold">{lt("ebl.col_status", "Status")}</th>
                      <th className="px-3 py-2" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {linkedBills.length === 0 && pendingBills.length === 0 ? (
                      <tr><td colSpan={5} className="px-3 py-6 text-center text-slate-400">{lt("ebl.no_bills", "No expense bills yet. Click “New Expense Bill”.")}</td></tr>
                    ) : linkedBills.map((b) => (
                      <tr key={b.id}>
                        <td className="px-3 py-2 font-mono font-bold">{b.serialNo}</td>
                        <td className="px-3 py-2 font-semibold">{b.kind ? lt(`ebl.kind_${b.kind}`, b.kind) : "—"}</td>
                        <td className="px-3 py-2 text-right font-mono">{b.currency} {money(b.total)}</td>
                        <td className="px-3 py-2 text-center">{b.transferred ? lt("ebl.status_transferred", "Transferred") : lt("ebl.status_open", "Not transferred")}</td>
                        <td className="px-3 py-2 text-right">
                          <div className="flex flex-wrap justify-end gap-1">
                            <Button variant="outline" size="sm" className="h-6 px-2 text-[11px] font-bold" onClick={() => void openLinkedBill(b.id)}>{lt("ebl.open_print", "Open / Print")}</Button>
                            {/* paper-bill photo / PDF: the existing document store (entity "expenses_bill") */}
                            <span data-testid="linked-attach"><DocumentAttachmentIcon entityType="expenses_bill" entityId={b.id} className="h-6 px-2 py-0" /></span>
                            {!b.transferred && <Button data-testid="linked-edit-btn" variant="outline" size="sm" className="h-6 px-2 text-[11px] font-bold" disabled={rowBusy === b.id} onClick={() => void editLinked(b.id)}>{lt("ebl.edit", "Edit")}</Button>}
                            {!b.transferred && <Button data-testid="linked-transfer-btn" size="sm" className="h-6 px-2 text-[11px] font-bold" disabled={rowBusy === b.id} onClick={() => void transferLinked(b)}>{lt("ebl.transfer", "Transfer to Journal")}</Button>}
                            {b.transferred && canReopen && <Button data-testid="linked-reopen-btn" variant="outline" size="sm" className="h-6 px-2 text-[11px] font-bold text-amber-700" disabled={rowBusy === b.id} onClick={() => { setReopenReason(""); setReopenFor({ id: b.id, serialNo: b.serialNo }); }}>{lt("ebl.reopen", "Reopen")}</Button>}
                            {b.transferred && !canReopen && <span data-testid="linked-locked" className="inline-flex h-6 items-center text-slate-400" title={s.t("posting_locked_super_admin", "Locked. Only a Super Admin can reopen, edit or remove a transferred bill.")}><Lock className="h-3 w-3" /></span>}
                          </div>
                        </td>
                      </tr>
                    ))}
                    {pendingBills.map((p) => (
                      <tr key={p.id} data-testid="linked-pending-row" className="bg-amber-50/50 dark:bg-amber-950/20">
                        <td className="px-3 py-2 font-mono text-slate-400">—</td>
                        <td className="px-3 py-2 font-semibold">{p.typeLabel}{p.partyLabel ? <span className="block text-[11px] font-normal text-slate-500">{p.partyLabel}</span> : null}</td>
                        <td className="px-3 py-2 text-right text-slate-400">—</td>
                        <td className="px-3 py-2 text-center"><span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-extrabold text-amber-900">{s.t("tx_amount_pending", "Amount pending")}</span></td>
                        <td className="px-3 py-2 text-right">
                          <Button data-testid="linked-pending-open" size="sm" className="h-6 px-2 text-[11px] font-bold" onClick={() => { setEditBill(null); setPendingCtx(p); setLinkedKind((EXPENSE_KINDS as readonly string[]).includes(p.kind) ? (p.kind as ExpenseKind) : "other"); }}>{s.t("tx_open_amount", "Open to enter amount")}</Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                </div>
              </Card>

              {err && <p className="rounded-md border border-rose-300 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700">{err}</p>}

              {reopenFor && (
                <SimpleModal onClose={() => setReopenFor(null)} title={`${lt("ebl.reopen_title", "Reopen transferred bill (Super Admin)")} — ${reopenFor.serialNo}`} className="max-w-[520px] w-[94vw]">
                  <div dir={s.dir} className="space-y-3 p-4 text-xs">
                    <p className="rounded border border-amber-200 bg-amber-50 p-2 text-amber-900">{lt("ebl.reopen_note", "The original journal entry is not deleted. A reversal entry is posted, and the reason, user, date and time are saved. Afterwards the bill can be corrected and transferred again.")}</p>
                    <label className="block"><span className="mb-1 block font-semibold text-slate-600">{lt("ebl.reopen_reason", "Reason for reopening (required)")}</span>
                      <textarea data-testid="reopen-reason" value={reopenReason} onChange={(e) => setReopenReason(e.target.value)} rows={3} className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 dark:border-slate-700 dark:bg-slate-950" /></label>
                    <div className="flex justify-end gap-2">
                      <Button variant="outline" onClick={() => setReopenFor(null)}>{lt("common.cancel", "Cancel")}</Button>
                      <Button data-testid="reopen-confirm" disabled={reopenReason.trim().length < 5 || rowBusy === reopenFor.id} onClick={() => void reopenLinked()} className="bg-amber-600 font-bold text-white hover:bg-amber-700">{lt("ebl.reopen_confirm", "Reverse and reopen")}</Button>
                    </div>
                  </div>
                </SimpleModal>
              )}

              {chooserOpen && (
                <SimpleModal onClose={() => setChooserOpen(false)} title={lt("ebl.choose_kind", "What is this expense for?")} className="max-w-[420px] w-[92vw]">
                  <div dir={s.dir} className="space-y-3 p-4">
                    <select data-testid="expense-kind-select" value={pickKind} onChange={(e) => setPickKind(e.target.value as ExpenseKind)} className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950">
                      {EXPENSE_KINDS.map((k) => { const n = linkedBills.filter((b) => b.kind === k).length; return <option key={k} value={k}>{n ? `✓ ${lt(`ebl.kind_${k}`, k)} (${n})` : lt(`ebl.kind_${k}`, k)}</option>; })}
                    </select>
                    <div className="flex justify-end">
                      <Button data-testid="expense-kind-continue" onClick={() => {
                        // A type already made (e.g. from the P/S Journal transfer form) asks first — "No" keeps the existing bill (owner 14-Dec-2026).
                        if (linkedBills.some((b) => b.kind === pickKind) && !window.confirm(lt("ebl.kind_again", "This bill type is already added. Add another one?"))) { setChooserOpen(false); return; }
                        setChooserOpen(false); setPendingCtx(null); setLinkedKind(pickKind);
                      }} className="font-bold">{lt("ebl.continue", "Continue")}</Button>
                    </div>
                  </div>
                </SimpleModal>
              )}

              {linkedKind && debitAccount && (
                <div data-testid="linked-bill-overlay" className="fixed inset-0 z-[300] overflow-y-auto bg-white dark:bg-slate-950">
                  <ExpensesBillEntryForm
                    lang={s.lang as SupportedLanguage}
                    initialReferenceNo={pendingCtx ? [pendingCtx.typeLabel, pendingCtx.partyLabel].filter(Boolean).join(" · ") : ""}
                    linkedBill={{
                      billExpenseId: be.id, billNo: be.billNo ?? "", kind: linkedKind, sourceModule: be.sourceModule,
                      pendingBillId: pendingCtx?.id ?? null, typeLabel: pendingCtx?.typeLabel ?? null,
                      // Clearing Agent of our own office: the bill stands in the agent's branch Expenses
                      ...(pendingCtx && linkedKind === "clearing_agent" && pendingCtx.cityBranchId
                        ? { countryId: pendingCtx.countryId ?? null, countryBranchId: pendingCtx.countryBranchId ?? null, cityBranchId: pendingCtx.cityBranchId }
                        : { countryId: be.countryId ?? null, countryBranchId: be.countryBranchId ?? null, cityBranchId: be.cityBranchId ?? null }),
                      debitLedgerId: debitAccount.ledgerId, debitLedgerName: debitAccount.name,
                      debitLedgerCode: debitAccount.code ?? null, debitLedgerCurrency: debitAccount.currency ?? null,
                      editBill,
                      sourceKind: be.sourceModule === "purchase_booking" || be.sourceModule === "local_purchase" ? "purchase" : be.sourceModule === "sales_booking" || be.sourceModule === "local_sales" ? "sales" : "other",
                      sourceRows: [
                        { key: "ebl.src_bill_no", value: String(be.billNo ?? "") },
                        { key: "ebl.src_manual", value: String(be.manualBillNo ?? "") },
                        { key: "ebl.src_date", value: be.transactionDate ? new Date(be.transactionDate).toLocaleDateString("en-GB") : "" },
                        { key: "ebl.src_party", value: String(be.partyName || be.partyAccountNo || "") },
                        { key: "ebl.src_goods", value: String(src?.goods_name || src?.product_summary || "") },
                        { key: "ebl.src_amount", value: `${be.currency ?? ""} ${money(be.originalBillAmount)}` },
                        { key: "ebl.src_branch", value: String(be.branchLabel ?? "") },
                        { key: "ebl.src_country", value: String(be.countryName ?? "") }
                      ]
                    }}
                    onLinkedClose={() => { setLinkedKind(null); setEditBill(null); setPendingCtx(null); void reload(); onChanged(); }}
                    onLinkedSaved={() => { setLinkedKind(null); setEditBill(null); setPendingCtx(null); void reload(); onChanged(); }}
                  />
                </div>
              )}

              {/* Quick single-line entry (the earlier inline form) stays available behind a link */}
              {be.eligibility === "active" && showLegacyAdd && (
                <div ref={formRef}>
                <Card className="border-t-4 border-t-amber-400 shadow-sm">
                  <CardHeader className="px-3.5 pt-3 pb-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <CardTitle className="flex items-center gap-2 text-sm font-black text-slate-900 dark:text-slate-100">
                        <Plus className="h-3.5 w-3.5" /> {s.t("add_new_entry", "Add New Entry")}
                      </CardTitle>
                      <Link
                        href="/dashboard/document-intelligence"
                        className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2 py-1 text-[11px] font-bold text-indigo-700 hover:bg-indigo-100 dark:border-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-300"
                      >
                        <ScanLine className="h-3.5 w-3.5" /> {s.t("ai_scan_receipt", "Scan / upload receipt")}
                      </Link>
                    </div>
                  </CardHeader>
                  <CardContent className="p-3">
                    {aiPrefilled && (
                      <p className="mb-2 flex items-center gap-1.5 rounded-md border border-amber-300 bg-amber-50 px-3 py-1.5 text-[11px] font-semibold text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                        <ScanLine className="h-3.5 w-3.5 shrink-0" />
                        {s.t("ai_verify_first", "Prefilled from a scanned receipt — verify every value before saving. The AI never posts.")}
                      </p>
                    )}
                    <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-6">
                      <label className="text-xs">
                        <span className="mb-1 block font-semibold text-slate-500">{s.t("expense_type", "Expense Type")}</span>
                        <select value={form.expenseType} onChange={(e) => setForm({ ...form, expenseType: e.target.value })} className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950">
                          {EXPENSE_TYPES.map((t) => <option key={t} value={t}>{s.t(`et_${t}`, t)}</option>)}
                        </select>
                      </label>
                      <label className="text-xs">
                        <span className="mb-1 block font-semibold text-slate-500">{s.t("col_currency", "Currency")}</span>
                        <input value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })} className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs uppercase dark:border-slate-700 dark:bg-slate-950" />
                      </label>
                      <label className="col-span-2 text-xs md:col-span-1">
                        <span className="mb-1 block font-semibold text-slate-500">{s.t("f_details", "Details / Narration")}</span>
                        <input value={form.details} onChange={(e) => setForm({ ...form, details: e.target.value })} className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950" />
                      </label>
                      <label className="text-xs">
                        <span className="mb-1 block font-semibold text-slate-500">{s.t("f_amount", "Amount")}</span>
                        <input type="number" inputMode="decimal" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-right font-mono text-xs dark:border-slate-700 dark:bg-slate-950" />
                      </label>
                      <label className="text-xs">
                        <span className="mb-1 block font-semibold text-slate-500">{s.t("f_exchange_rate", "Exchange Rate")}{baseCurrency ? ` (${s.t("f_rate_to_base", "Rate to base currency")}: ${baseCurrency})` : ""}</span>
                        <input type="number" inputMode="decimal" value={sameCurrency ? "" : form.exchangeRate} disabled={sameCurrency} placeholder={sameCurrency ? s.t("same_currency_note", "Same as the base currency — no conversion.") : ""} onChange={(e) => setForm({ ...form, exchangeRate: e.target.value })} className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-right font-mono text-xs disabled:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:disabled:bg-slate-900" />
                      </label>
                      <label className="text-xs">
                        <span className="mb-1 block font-semibold text-slate-500">{s.t("f_tax_mode", "Tax treatment")}</span>
                        <select value={form.taxMode} onChange={(e) => setForm({ ...form, taxMode: e.target.value === "inclusive" ? "inclusive" : e.target.value === "exclusive" ? "exclusive" : "exempt", taxCode: "" })} className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950">
                          <option value="exempt">{s.t("tax_exempt", "No tax (exempt)")}</option>
                          {taxOptions.length > 0 && <option value="exclusive">{s.t("tax_exclusive", "Tax added on top")}</option>}
                          {taxOptions.length > 0 && <option value="inclusive">{s.t("tax_inclusive", "Tax included in price")}</option>}
                        </select>
                      </label>
                      {form.taxMode !== "exempt" && (
                        <label className="text-xs">
                          <span className="mb-1 block font-semibold text-slate-500">{s.t("f_tax_code", "Tax code")}</span>
                          <select value={form.taxCode} onChange={(e) => setForm({ ...form, taxCode: e.target.value })} className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950">
                            <option value="">{s.t("f_tax_code_pick", "Select tax code")}</option>
                            {taxOptions.map((o) => <option key={o.code} value={o.code}>{o.name} ({o.rate}%)</option>)}
                          </select>
                        </label>
                      )}
                      {taxOptions.length === 0 && baseCurrency && (
                        <p className="col-span-2 text-[11px] text-amber-700 dark:text-amber-300 md:col-span-3">{s.t("no_tax_config", "No tax code is configured for this country, so the expense can only be saved as tax-exempt.")}</p>
                      )}
                      <div className="text-xs">
                        <span className="mb-1 block font-semibold text-slate-500">{s.t("f_converted", "Converted amount")}{baseCurrency ? ` (${baseCurrency})` : ""}</span>
                        <div className="rounded-md bg-slate-100 px-2.5 py-2 text-right font-mono dark:bg-slate-900">{money(localAmount)}</div>
                      </div>
                      <div className="text-xs">
                        <span className="mb-1 block font-semibold text-slate-500">{s.t("f_tax_amount", "Tax amount")}</span>
                        <div className="rounded-md bg-slate-100 px-2.5 py-2 text-right font-mono dark:bg-slate-900">{money(preview?.taxAmount ?? 0)}</div>
                      </div>
                      <div className="col-span-2 text-xs md:col-span-1">
                        <span className="mb-1 block font-semibold text-slate-500">{s.t("f_grand_amount", "Grand Amount")}{baseCurrency ? ` (${baseCurrency})` : ""}</span>
                        <div className="rounded-md bg-primary/5 px-2.5 py-2 text-right font-mono font-bold text-primary">{money(grand)}</div>
                      </div>
                    </div>
                    {err && (
                      <p className="mt-2 rounded-md border border-rose-300 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300">{err}</p>
                    )}
                    <div className="mt-3 flex justify-end">
                      <Button onClick={addExpense} disabled={busy} className="px-6 font-bold shadow-md shadow-primary/20">
                        {busy ? s.t("f_saving", "Saving…") : s.t("f_add_row", "Add Row")}
                        {!busy && <Plus className="ml-2 h-4 w-4" />}
                      </Button>
                    </div>
                  </CardContent>
                </Card>
                </div>
              )}

              {/* Additional expenses table */}
              <Card className="overflow-hidden shadow-sm">
                <CardHeader className="flex-row items-center justify-between border-b border-slate-100 bg-slate-50 px-3 py-2 dark:border-slate-800 dark:bg-slate-900/60">
                  <CardTitle className="flex items-center gap-2 text-sm font-black text-slate-900 dark:text-slate-100">
                    <Calculator className="h-3.5 w-3.5" /> {s.t("additional_expenses", "Additional Expenses")}
                  </CardTitle>
                  <span className="font-mono text-xs font-bold text-rose-600">{baseCurrency ? `${baseCurrency} ` : ""}{money(be.expenseTotal)}</span>
                </CardHeader>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b bg-slate-50 text-[11px] uppercase text-slate-500 dark:bg-slate-900/40">
                      <tr>
                        <Th className="px-3 py-2 text-center font-semibold w-8">#</Th>
                        <Th className={`px-3 py-2 font-semibold ${s.textStart}`}>{s.t("expense_type", "Expense Type")}</Th>
                        <Th className={`px-3 py-2 font-semibold ${s.textStart}`}>{s.t("f_details", "Details / Narration")}</Th>
                        <Th className="px-3 py-2 text-right font-semibold">{s.t("f_amount", "Amount")}</Th>
                        <Th className="px-3 py-2 text-right font-semibold">{s.t("f_exchange_rate", "Exchange Rate")}</Th>
                        <Th className="px-3 py-2 text-right font-semibold">{s.t("f_converted", "Converted amount")}{baseCurrency ? ` (${baseCurrency})` : ""}</Th>
                        <Th className="px-3 py-2 text-right font-semibold">{s.t("f_tax_amount", "Tax amount")}</Th>
                        <Th className="px-3 py-2 text-right font-black bg-slate-100 dark:bg-slate-800">{s.t("f_grand_amount", "Grand Amount")}{baseCurrency ? ` (${baseCurrency})` : ""}</Th>
                        <Th className="px-3 py-2 text-center font-semibold">{s.t("f_posting", "Accounting")}</Th>
                        <Th className="px-3 py-2 text-center font-semibold w-8">{s.t("col_actions", "Actions")}</Th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {lines.length === 0 ? (
                        <tr>
                          <td colSpan={11} className="px-3 py-10 text-center text-slate-400">
                            <Calculator className="mx-auto mb-2 h-6 w-6 opacity-20" />
                            {s.t("no_lines", "No additional expenses recorded against this bill yet.")}
                          </td>
                        </tr>
                      ) : (
                        lines.map((l) => (
                          <tr key={l.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40">
                            <td className="px-3 py-2 text-center font-bold text-slate-400">{l.rowSerial}</td>
                            <td className="px-3 py-2 font-semibold">{s.t(`et_${l.expenseType}`, l.expenseType)}</td>
                            <td className="px-3 py-2 text-slate-500">{l.details || "—"}</td>
                            <td className="px-3 py-2 text-right font-mono">{l.currency} {money(l.amount)}</td>
                            <td className="px-3 py-2 text-right font-mono">{baseCurrency && l.currency.toUpperCase() === baseCurrency ? "—" : Number(l.exchangeRate).toFixed(4)}</td>
                            <td className="px-3 py-2 text-right font-mono">{money(l.localAmount)}</td>
                            <td className="px-3 py-2 text-right font-mono">
                              {l.taxPct > 0 ? (
                                <span className="inline-flex flex-col items-end">
                                  <span>{money(l.taxAmount)}</span>
                                  <span className="inline-flex items-center rounded bg-amber-50 px-1.5 py-0.5 text-[11px] text-amber-600" title={l.taxCode || undefined}>
                                    <BadgePercent className="mr-0.5 h-3 w-3" /> {l.taxPct}% · {l.taxMode === "inclusive" ? s.t("tax_inclusive", "Tax included in price") : s.t("tax_exclusive", "Tax added on top")}
                                  </span>
                                </span>
                              ) : "—"}
                            </td>
                            <td className="bg-slate-50/50 px-3 py-2 text-right font-mono font-bold dark:bg-slate-800/40">{baseCurrency || l.currency} {money(l.grandAmount)}</td>
                            <td className="px-3 py-2 text-center">
                              {l.postingStatus === "posted" ? (
                                <span className="inline-flex flex-col items-center gap-1">
                                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300 whitespace-nowrap">
                                    <CheckCircle2 className="h-3 w-3" /> {s.t("posting_posted", "Posted")}
                                  </span>
                                  {l.roznamchaEntryId && (
                                    <a
                                      href={`/dashboard/roznamcha/super-admin?entry=${l.roznamchaEntryId}`}
                                      className="text-[11px] font-mono text-blue-600 hover:underline dark:text-blue-400"
                                    >
                                      {s.t("posting_view_journal", "View journal")}
                                    </a>
                                  )}
                                </span>
                              ) : (
                                <Button
                                  variant="outline"
                                  size="sm"
                                  className="h-6 gap-1 px-2 text-[11px] font-bold text-emerald-700 hover:bg-emerald-50 dark:text-emerald-300"
                                  onClick={() => { setPostForm({ expenseAccountId: "", counterAccountId: "" }); setPostLine(l); }}
                                  disabled={busy || be.eligibility !== "active"}
                                >
                                  <BookCheck className="h-3 w-3" /> {s.t("posting_post", "Post")}
                                </Button>
                              )}
                            </td>
                            <td className="px-3 py-2 text-center">
                              {l.postingStatus === "posted" && !canReopen ? (
                                <span className="inline-flex h-6 w-6 items-center justify-center text-slate-400" data-testid="expense-line-locked" title={s.t("posting_locked_super_admin", "Locked. Only a Super Admin can reopen, edit or remove a transferred bill.")}><Lock className="h-3 w-3" /></span>
                              ) : l.postingStatus === "posted" ? (
                                <Button variant="ghost" size="icon" className="h-6 w-6 text-amber-500 hover:bg-amber-50 hover:text-amber-700" onClick={() => voidLine(l.id)} disabled={busy} title={s.t("posting_void", "Void posting")}>
                                  <Undo2 className="h-3 w-3" />
                                </Button>
                              ) : (
                                <Button variant="ghost" size="icon" className="h-6 w-6 text-red-400 hover:bg-red-50 hover:text-red-600" onClick={() => removeLine(l.id)} disabled={busy}>
                                  <Trash2 className="h-3 w-3" />
                                </Button>
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </Card>

            </>
          )}
        </div>

        {/* Footer — Close / Print PDF (mirrors the Expenses Bill view modal) */}
        <div className="flex shrink-0 items-center justify-end gap-2 border-t bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900 print:hidden">
          <Button variant="outline" onClick={onClose}>{s.t("close", "Close")}</Button>
          <Button onClick={printBill} className="bg-blue-600 text-white shadow-sm hover:bg-blue-700">
            <Printer className="mr-1.5 h-4 w-4" /> {s.t("print_report", "Print Report")}
          </Button>
        </div>
      </div>

      {/* Phase 2 — DR/CR posting modal */}
      {postLine && (
        <SimpleModal onClose={() => setPostLine(null)} title={s.t("posting_title", "Post Expense to Accounts")} className="max-w-md w-[92vw]">
          <div dir={s.dir} className="space-y-3 p-1 text-sm">
            <p className="text-xs text-slate-500">
              {s.t("posting_intro", "Books a balanced double entry through the existing Journal / Ledger / Roznamcha engine. Nothing new is created — the same posting path as a Daily-Payment expense.")}
            </p>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-2 text-xs dark:border-slate-800 dark:bg-slate-900/50">
              <div className="flex justify-between"><span className="text-slate-500">{s.t("expense_type", "Expense Type")}</span><span className="font-bold">{s.t(`et_${postLine.expenseType}`, postLine.expenseType)}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">{s.t("f_grand_amount", "Grand Amount")}</span><span className="font-mono font-bold">{postLine.currency} {money(postLine.grandAmount)}</span></div>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-600 dark:text-slate-300">{s.t("posting_expense_account", "Expense Account (Debit)")}</label>
              <select
                value={postForm.expenseAccountId}
                onChange={(e) => setPostForm((f) => ({ ...f, expenseAccountId: e.target.value }))}
                className="w-full rounded-lg border border-slate-200 bg-white px-2 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
              >
                <option value="">{s.t("posting_select_account", "Select account…")}</option>
                {ledgers.map((l) => <option key={l.id} value={l.id}>{l.code ? `${l.code} — ` : ""}{l.name}{l.currency ? ` (${l.currency})` : ""}</option>)}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-600 dark:text-slate-300">{s.t("posting_counter_account", "Counter Account (Credit — payable / bank / cash)")}</label>
              <select
                value={postForm.counterAccountId}
                onChange={(e) => setPostForm((f) => ({ ...f, counterAccountId: e.target.value }))}
                className="w-full rounded-lg border border-slate-200 bg-white px-2 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
              >
                <option value="">{s.t("posting_select_account", "Select account…")}</option>
                {ledgers.map((l) => <option key={l.id} value={l.id}>{l.code ? `${l.code} — ` : ""}{l.name}{l.currency ? ` (${l.currency})` : ""}</option>)}
              </select>
            </div>
            {postForm.expenseAccountId && postForm.counterAccountId && (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-2 text-[11px] font-mono dark:border-emerald-900/50 dark:bg-emerald-950/30">
                <div>DR {ledgers.find((l) => l.id === postForm.expenseAccountId)?.name} &nbsp; {money(postLine.grandAmount)}</div>
                <div>CR {ledgers.find((l) => l.id === postForm.counterAccountId)?.name} &nbsp; {money(postLine.grandAmount)}</div>
              </div>
            )}
            {err && <p className="rounded-md bg-rose-50 px-2 py-1.5 text-xs text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">{err}</p>}
            <div className="flex justify-end gap-2 pt-1">
              <Button variant="outline" size="sm" onClick={() => setPostLine(null)} disabled={postBusy}>{s.t("cancel", "Cancel")}</Button>
              <Button size="sm" onClick={doPost} disabled={postBusy || !postForm.expenseAccountId || !postForm.counterAccountId} className="bg-emerald-600 text-white hover:bg-emerald-700">
                {postBusy ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <BookCheck className="mr-1.5 h-3.5 w-3.5" />}
                {s.t("posting_confirm", "Post to Accounts")}
              </Button>
            </div>
          </div>
        </SimpleModal>
      )}
    </SimpleModal>
  );
}
