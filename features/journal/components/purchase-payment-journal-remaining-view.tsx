"use client";

/**
 * Purchase Order Payment Journal — restyle to match the owner-approved reference
 * design, for mode="remaining" only. Additive/self-contained: does not touch any
 * posting/payment-creation logic. Reads real data from:
 *   - GET /api/erp/purchases/payments (new, read-only, flat payment-per-row list —
 *     see app/api/erp/purchases/payments/route.ts)
 *   - the existing `orders`/`ledgers` already loaded by the parent
 *     PurchaseOrderPaymentJournal, passed in as props for cross-linking to the
 *     unchanged "View Full Details" modal and the existing print functions.
 *
 * "View Full Details" opens the parent's existing big detail modal unchanged
 * (via onOpenFullDetails -> selectOrder). Print Receipt opens one posted
 * payment voucher; Download PDF still opens the parent order report.
 */

import { DemoListBar } from "@/components/design/demo-kit";
import { CurrencyName, CurrencyText } from "@/components/i18n/currency-name";
import { useEffect, useMemo, useState } from "react";
import {
  Home,
  Users,
  Wallet,
  ClipboardList,
  BookOpen,

  Search,
  RefreshCw,
  RotateCcw,
  Plus,
  Printer,
  Download,
  Eye,
  X,
  ChevronRight
} from "lucide-react";
import { cn } from "@/lib/utils";
import Link from "next/link";
import { DetailDrawer } from "@/components/ui/detail-drawer";
import { Th } from "@/components/ui/translated-th";
import { ErpDatePicker } from "@/components/ui/erp-date-picker";
import { t, type LanguageCode } from "@/features/i18n/purchase-journal-translations";
import { t as centralT } from "@/lib/i18n/ui";
import { PapMenu, PapRefresh, PapSearch } from "@/components/purchase-ui/purchase-approved-header";
import { SearchFilters, useFilterLevel } from "@/components/filters/search-filters-modal";
import { ColumnsButton, useColumnPrefs, type ColumnDef } from "@/components/design/table-tools";
import { demoListBtn } from "@/components/design/demo-kit";
import "@/components/purchase-ui/purchase-table-skin.css";
import { useUsdRates } from "@/lib/purchase-ui/use-usd-rates";
import { PaymentApprovedHeader, computePayTotals, ordersToPayRows } from "@/features/purchases/components/purchase-payments-approved-header";
import type { PapCountryRow, ScopeUserInfo } from "@/components/purchase-ui/purchase-approved-header";
import { useErpScope } from "@/lib/hooks/use-erp-scope";
import { fmtInt, fmtMoney } from "@/lib/purchase-ui/money-unit";
import { PaymentModuleHeader, purchaseOrdersToModuleRows, useModulePayments } from "./payment-module-approved-header";
import { translateHeader } from "@/lib/i18n/table-headers";
import type { PaymentSource } from "@/lib/journal/payment-options";
import { RemainingDueBills } from "./remaining-due-bills";

type FlatPayment = {
  id: string;
  purchase_order_id: string;
  local_purchase_id?: string | null;
  source_type?: string | null;
  kind: string;
  entry_date: string | null;
  amount: number | string | null;
  currency_code: string | null;
  exchange_rate: number | string | null;
  debit_ledger_id: string | null;
  credit_ledger_id: string | null;
  roznamcha_entry_id: string | null;
  status: string | null;
  reference_no: string | null;
  narration: string | null;
  super_admin_serial: string | null;
  country_serial: string | null;
  branch_serial: string | null;
  entry_serial: string | null;
  created_at: string | null;
  purchase_order_no: string | null;
  country_id: string | null;
  country_branch_id: string | null;
  city_branch_id: string | null;
  order_total: number | string | null;
  advance_paid: number | string | null;
  remaining_due: number | string | null;
  po_currency_code: string | null;
  vendor_name: string | null;
  debit_ledger_name: string | null;
  credit_ledger_name: string | null;
  journal_no: string | null;
  journal_posted_at: string | null;
  payment_method_name: string | null;
  created_by_name: string | null;
};

export type PurchasePaymentJournalRemainingViewProps = {
  lang: LanguageCode;
  session: any;
  isSuperAdmin: boolean;
  orders: any[];
  source?: PaymentSource;
  ledgers: any[];
  baseCurrency: string;
  countryOptions: string[];
  branchOptions: string[];
  onOpenFullDetails: (orderId: string, initialTab?: "overview" | "goods" | "payments" | "transport") => void;
  onPrintReceipt: (payment: FlatPayment) => void;
  onDownloadPdf: (orderRow: any) => void;
  /** "approved" = owner-approved Purchase Payments layout (the Purchase Payments route only); default keeps the original layout */
  layout?: "approved" | "legacy";
  /** "module" = the ten-payment-pages header (Journal › Purchase Payments › Remaining Payment); default = the Purchase Payments page header */
  headerKind?: "purchase-payments" | "module";
  /** the parent journal's existing print / export handlers for the whole register (shown in the three-dot menu) */
  onPrintJournal?: () => void;
  onExportJournal?: () => void;
};

function money(v: number | string | null | undefined) {
  const n = Number(v || 0);
  return n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function fmtDate(v: string | null | undefined) {
  if (!v) return "—";
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}

// Real payment.status is the document_status enum: draft | posted | cancelled.
// Displayed as Pending / Posted / Cancelled — no invented "Cleared" bucket.
function statusLabel(status: string | null, lang: LanguageCode) {
  const s = (status || "").toLowerCase();
  if (s === "posted") return t("status_posted", lang);
  if (s === "cancelled") return t("status_cancelled", lang);
  return t("status_pending", lang);
}

function statusBadgeClass(status: string | null) {
  const s = (status || "").toLowerCase();
  if (s === "posted") return "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-400 dark:border-emerald-800";
  if (s === "cancelled") return "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-400 dark:border-rose-800";
  return "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-400 dark:border-amber-800";
}


function DetailRow({ label, value }: { label: string; value: React.ReactNode }) {
  if (!value && value !== 0) return null;
  return (
    <div className="flex items-start justify-between gap-3 py-1.5 text-xs">
      <span className="text-slate-500 dark:text-slate-400 font-semibold">{label}</span>
      <span className="text-slate-900 dark:text-white font-bold text-right">{value}</span>
    </div>
  );
}

function DetailSection({ icon, title, children }: { icon: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-1 mb-3">
      <div className="flex items-center gap-2 mb-1.5 text-[11px] font-black uppercase tracking-wider text-slate-700 dark:text-slate-300">
        {icon}
        {title}
      </div>
      {children}
    </div>
  );
}

export function PurchasePaymentJournalRemainingView({
  lang,
  session,
  isSuperAdmin,
  orders,
  source,
  ledgers,
  baseCurrency,
  countryOptions,
  branchOptions,
  onOpenFullDetails,
  onPrintReceipt,
  onDownloadPdf,
  layout = "legacy",
  headerKind = "purchase-payments",
  onPrintJournal,
  onExportJournal
}: PurchasePaymentJournalRemainingViewProps) {
  const tt = (key: string, fallback: string) => {
    const v = t(key, lang);
    return v && v !== key ? v : fallback;
  };
  const usdRates = useUsdRates(layout === "approved");
  const modulePayments = useModulePayments("purchase");

  const [payments, setPayments] = useState<FlatPayment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [query, setQuery] = useState("");
  const [countryFilter, setCountryFilter] = useState("");
  const [branchFilter, setBranchFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [dateRange, setDateRange] = useState<{ from: string | null; to: string | null }>({ from: null, to: null });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  const [checkedId, setCheckedId] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);

  async function loadPayments() {
    setLoading(true);
    setError(null);
    try {
      // The Remaining Payment page lists Remaining payments only — an Advance bill whose required advance is not yet paid has none, so it does
      // not appear here (before, every Advance / Credit payment row was listed under "Remaining Payment")
      const res = await fetch(`/api/erp/purchases/payments?lang=${lang}&limit=200${headerKind === "module" ? "&kind=remaining" : ""}${source ? `&source=${source}` : ""}`, { credentials: "include" });
      const body = await res.json();
      if (!body?.ok) throw new Error(body?.error?.message || "Failed to load payments");
      // Local Purchase uses a different FK in the flat API. Use the actual
      // source record ID for lookups, receipt links, and scope filters.
      setPayments((body.data.payments || []).filter((payment: FlatPayment) => !source || (source === "local" ? Boolean(payment.local_purchase_id) : !payment.local_purchase_id)).map((payment: FlatPayment) => ({
        ...payment, purchase_order_id: payment.purchase_order_id || payment.local_purchase_id || "",
      })));
    } catch (e: any) {
      setError(e?.message || tt("err_load", "Unable to load payments"));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    setPayments([]);
    void loadPayments();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source]);

  const orderById = useMemo(() => {
    const m = new Map<string, any>();
    for (const o of orders) m.set(o.id, o);
    return m;
  }, [orders]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return payments.filter((p) => {
      if (q) {
        const hay = `${p.purchase_order_no || ""} ${p.vendor_name || ""} ${p.super_admin_serial || ""} ${p.reference_no || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (countryFilter) {
        const order = orderById.get(p.purchase_order_id);
        const countryName = order?.countryName || order?.country_name || "";
        if (countryName !== countryFilter) return false;
      }
      if (branchFilter) {
        const order = orderById.get(p.purchase_order_id);
        const branchName = order?.branchName || order?.branch_name || "";
        if (branchName !== branchFilter) return false;
      }
      if (statusFilter && (p.status || "").toLowerCase() !== statusFilter) return false;
      if (dateRange.from && p.entry_date && p.entry_date < dateRange.from) return false;
      if (dateRange.to && p.entry_date && p.entry_date > dateRange.to) return false;
      return true;
    });
  }, [payments, query, countryFilter, branchFilter, statusFilter, dateRange, orderById]);

  const filterLevel = useFilterLevel();
  const resetAll = () => { setQuery(""); setCountryFilter(""); setBranchFilter(""); setStatusFilter(""); setDateRange({ from: null, to: null }); };
  const filtersEl = (
    <SearchFilters testId="ppj-filters" level={filterLevel} buttonClassName="dgt-pa-ctrl"
      activeCount={[countryFilter, branchFilter, statusFilter, query, dateRange.from || dateRange.to].filter(Boolean).length}
      country={countryFilter} onCountryChange={(v) => { setCountryFilter(v); setBranchFilter(""); }} countryOptions={countryOptions.map((c) => ({ label: c, value: c }))}
      branch={branchFilter} onBranchChange={setBranchFilter} branchOptions={branchOptions.map((b) => ({ label: b, value: b }))}
      status={statusFilter} onStatusChange={setStatusFilter}
      statuses={[
        { value: "", label: tt("all_status", "All Status"), tone: "slate" },
        { value: "posted", label: tt("status_posted", "Posted"), tone: "emerald" },
        { value: "draft", label: tt("status_pending", "Pending"), tone: "amber" },
        { value: "cancelled", label: tt("status_cancelled", "Cancelled"), tone: "rose" },
      ]}
      dateRange={dateRange} onDateRangeChange={(from, to) => setDateRange({ from: from || null, to: to || null })}
      searchQuery={query} onSearchQueryChange={setQuery} searchPlaceholder={tt("search_placeholder_v3", "Search by PO No, Vendor, Payment No...")}
      onReset={resetAll}
      saveKey="erp_filter_preset:purchase-payments" preset={{ countryFilter, branchFilter, statusFilter, dateRange, query }} />
  );
  const colDefs: ColumnDef[] = [
    { key: "check", label: "✓", locked: true },
    { key: "idx", label: "#" },
    { key: "payno", label: tt("payment_no", "Payment No.") },
    { key: "paydate", label: tt("payment_date", "Payment Date") },
    { key: "po", label: tt("purchase_order_no", "Purchase Order No.") },
    // role-wise place of the bill: Super Admin → Country (with its branch), Country Admin → Branch, Branch → none (one branch only)
    ...(filterLevel === "super" ? [{ key: "country", label: centralT(lang, "tblt.country", "Country") }] : filterLevel === "country" ? [{ key: "branch", label: centralT(lang, "tblt.branch", "Branch") }] : []),
    { key: "vendor", label: tt("vendor", "Vendor") },
    { key: "amount", label: tt("amount", "Amount") },
    { key: "method", label: tt("payment_method", "Payment Method") },
    { key: "status", label: tt("status", "Status") },
    { key: "ref", label: tt("reference", "Reference") },
    { key: "actions", label: tt("actions", "Actions"), locked: true },
  ];
  const cols = useColumnPrefs("purchase-payments", colDefs.filter((c) => c.key !== "check"));

  // Where each payment's bill belongs (country / branch of its purchase order) — read from the orders the parent already loaded.
  const placeOf = (p: FlatPayment) => {
    const o = orderById.get(p.purchase_order_id);
    return { country: String(o?.countryName || o?.country_name || "").trim(), branch: String(o?.branchName || o?.branch_name || o?.cityBranchName || "").trim() };
  };
  // Payment method: the method saved on the payment's journal entry; when none was saved, the payment type (Advance / Remaining / Credit)
  // and the account it was paid from (the payment's credit ledger, e.g. Cash / Bank). Display only.
  const kindLabel = (k: string) => {
    const v = String(k || "").toLowerCase();
    if (v === "advance") return centralT(lang, "pap.advancePayment", "Advance Payment");
    if (v === "remaining") return centralT(lang, "pap.remainingPayment", "Remaining Payment");
    if (v === "credit") return centralT(lang, "pap.creditPayment", "Credit Payment");
    return translateHeader(lang, k || "—");
  };

  // Orders behind the approved header cards: the parent's RBAC-scoped orders, narrowed by the Country / Branch filters only.
  const headerRows = useMemo(() => ordersToPayRows(orders.filter((o) => {
    if (countryFilter && (o.countryName || o.country_name || "") !== countryFilter) return false;
    if (branchFilter && (o.branchName || o.branch_name || "") !== branchFilter) return false;
    return true;
  })), [orders, countryFilter, branchFilter]);

  // 3rd card, role-wise: Super Admin → country-wise (the header's default), Country Admin → branch-wise, Branch → branch & user details.
  const erpScope = useErpScope();
  const roleCard = useMemo(() => {
    if (filterLevel === "super") return undefined;
    const scoped = orders.filter((o) => (!countryFilter || (o.countryName || o.country_name || "") === countryFilter) && (!branchFilter || (o.branchName || o.branch_name || "") === branchFilter));
    const countryName = erpScope.countryName || session?.scopes?.summary?.countryName || String(scoped[0]?.countryName || scoped[0]?.country_name || "—");
    if (filterLevel === "branch") {
      const info: ScopeUserInfo = {
        countryCode: countryName,
        branchCode: erpScope.branchDisplayName || session?.scopes?.summary?.branchDisplayName || String(scoped[0]?.branchName || scoped[0]?.branch_name || "—"),
        userCode: session?.user?.id ? String(session.user.id).slice(0, 8).toUpperCase() : (erpScope.userId ? String(erpScope.userId).slice(0, 8).toUpperCase() : "—"),
        userName: erpScope.userName || session?.user?.fullName || "—",
        role: String(erpScope.role || session?.roles?.[0] || "—").replace(/_/g, " ").toUpperCase(),
      };
      return { title: centralT(lang, "pap.branch", "Branch"), subtitle: countryName, rows: [] as PapCountryRow[], branchScopeInfo: info };
    }
    const byBranch = new Map<string, any[]>();
    scoped.forEach((o) => { const k = String(o.branchName || o.branch_name || "—"); (byBranch.get(k) ?? byBranch.set(k, []).get(k)!).push(o); });
    const rows: PapCountryRow[] = Array.from(byBranch.entries()).sort((a, b) => b[1].length - a[1].length).map(([name, list]) => {
      const m = computePayTotals(ordersToPayRows(list), usdRates);
      return { key: name, name, value: fmtMoney(m.unit, m.total), count: fmtInt(list.length), onClick: name !== "—" ? () => setBranchFilter(name) : undefined };
    });
    return { title: `${centralT(lang, "pap.allBranches", "All Branches")} (${rows.length})`, subtitle: countryName, rows, emptyLabel: "—" };
  }, [filterLevel, orders, countryFilter, branchFilter, erpScope, session, usdRates, lang]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const pageRows = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filtered.slice(start, start + pageSize);
  }, [filtered, page, pageSize]);

  useEffect(() => {
    setPage(1);
  }, [query, countryFilter, branchFilter, statusFilter, dateRange]);

  // ── KPI aggregation (read-only display math over already-loaded data) ──────────
  const kpi = useMemo(() => {
    const posted = filtered.filter((p) => (p.status || "").toLowerCase() === "posted");
    const pending = filtered.filter((p) => (p.status || "").toLowerCase() !== "posted" && (p.status || "").toLowerCase() !== "cancelled");
    const cancelled = filtered.filter((p) => (p.status || "").toLowerCase() === "cancelled");

    const totalPoValue = orders.reduce((sum, o) => sum + Number(o.order_total || 0), 0);
    const paidAmount = orders.reduce((sum, o) => sum + Number(o.advance_paid || 0) + Number(o.remaining_paid || 0), 0);
    const balanceAmount = orders.reduce((sum, o) => sum + Number(o.remaining_due || 0), 0);
    const overdueCount = orders.filter((o) => Number(o.remaining_due || 0) > 0).length;

    const debitTotal = posted.reduce((sum, p) => sum + Number(p.amount || 0), 0);
    const creditTotal = debitTotal; // balanced double-entry: debit total == credit total for posted payments

    const branchNames = new Set(orders.map((o) => o.branchName || o.branch_name).filter(Boolean));
    const countryNames = new Set(orders.map((o) => o.countryName || o.country_name).filter(Boolean));
    const activeUsers = new Set(payments.map((p) => p.created_by_name).filter(Boolean));

    return {
      totalPayments: filtered.length,
      paid: posted.length,
      pending: pending.length,
      cleared: cancelled.length,
      totalPoValue,
      paidAmount,
      balanceAmount,
      overdueCount,
      postedCount: posted.length,
      pendingCount: pending.length,
      debitTotal,
      creditTotal,
      countryCount: countryNames.size,
      branchCount: branchNames.size,
      activeUserCount: activeUsers.size
    };
  }, [filtered, orders, payments]);

  const checked = useMemo(() => payments.find((p) => p.id === checkedId) || null, [payments, checkedId]);
  const checkedOrder = checked ? orderById.get(checked.purchase_order_id) : null;

  function handleCheckRow(id: string) {
    if (checkedId === id) {
      setCheckedId(null);
      setDrawerOpen(false);
      return;
    }
    setCheckedId(id);
    setDrawerOpen(true);
  }

  /** Excel (CSV) of exactly the payment register on screen (same rows after the page's filters, same columns as the table). */
  function exportRegisterCsv() {
    const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const head = [tt("payment_no", "Payment No."), tt("payment_date", "Payment Date"), tt("purchase_order_no", "Purchase Order No."), tt("vendor", "Vendor"), `${tt("amount", "Amount")} (${baseCurrency})`, tt("payment_method", "Payment Method"), tt("status", "Status"), tt("reference", "Reference")];
    const lines = filtered.map((p) => [p.super_admin_serial || p.entry_serial || "", fmtDate(p.entry_date || p.created_at), p.purchase_order_no || "", p.vendor_name || "", p.amount ?? "", p.payment_method_name || "", statusLabel(p.status, lang), p.reference_no || ""]);
    const csv = "﻿" + [head, ...lines].map((r) => r.map(esc).join(",")).join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    a.download = `purchase-payments-remaining-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  return (
    <div dir={["ur", "ar", "fa", "ps"].includes(lang) ? "rtl" : "ltr"} className="w-full space-y-5 px-4 sm:px-6 pt-4 pb-2">
      {layout === "approved" && (
      <>
      {/* Approved Purchase header (title, page toolbar, yellow / blue / green cards). Figures = plain sums of the order rows this page already
          loaded (RBAC-scoped by the parent); the toolbar wraps this page's EXISTING search, date, country/branch/status filters, refresh,
          reset and New Payment handlers. The payments table below keeps every column, row and action (CSS skin only). */}
      {headerKind === "module" ? (
      <PaymentModuleHeader
        module="purchase"
        title={translateHeader(lang, "Remaining Payment")}
        activeKey="remaining"
        rows={purchaseOrdersToModuleRows(orders.filter((o) => (!countryFilter || (o.countryName || o.country_name || "") === countryFilter) && (!branchFilter || (o.branchName || o.branch_name || "") === branchFilter)))}
        source={source}
        refreshOn={payments}
        scopeBranch={branchFilter}
        fromDate={dateRange.from}
        toDate={dateRange.to}
        payments={modulePayments}
        rates={usdRates}
        scopeCountry={countryFilter || undefined}
        onCountryOpen={(name) => setCountryFilter(name)}
        translateLabel={(label) => translateHeader(lang, label)}
        toolbar={
          <>
            <PapSearch value={query} onChange={setQuery} placeholder={tt("search_placeholder_v3", "Search by PO No, Vendor, Payment No...")} />
            {filtersEl}
            <PapRefresh title={tt("refresh", "Refresh")} spinning={loading} onClick={() => void loadPayments()} />
            {onPrintJournal || onExportJournal ? (
              <PapMenu
                label={tt("actions", "Actions")}
                items={[
                  ...(onPrintJournal ? [{ key: "print", label: centralT(lang, "pap.printPdf", "Print / PDF"), icon: <Printer />, onClick: onPrintJournal }] : []),
                  { key: "export", label: centralT(lang, "pap.exportExcel", "Export Excel"), icon: <Download />, onClick: exportRegisterCsv },
                ]}
              />
            ) : null}
          </>
        }
      />
      ) : (
      <PaymentApprovedHeader
        variant="payments"
        rows={headerRows}
        roleCard={roleCard}
        rates={usdRates}
        scopeCountry={countryFilter || undefined}
        onCountryOpen={(name) => setCountryFilter(name)}
        toolbar={
          <>
            <PapSearch value={query} onChange={setQuery} placeholder={tt("search_placeholder_v3", "Search by PO No, Vendor, Payment No...")} />
            {filtersEl}
            <PapRefresh title={tt("refresh", "Refresh")} spinning={loading} onClick={() => void loadPayments()} />
            {onPrintJournal || onExportJournal ? (
              <PapMenu
                label={tt("actions", "Actions")}
                items={[
                  ...(onPrintJournal ? [{ key: "print", label: tt("print", "Print"), icon: <Printer />, onClick: onPrintJournal }] : []),
                  ...(onExportJournal ? [{ key: "export", label: centralT(lang, "pap.exportCsv", "Export CSV"), icon: <Download />, onClick: onExportJournal }] : []),
                ]}
              />
            ) : null}
            <button
              type="button"
              onClick={() => {
                if (orders[0]) onOpenFullDetails(orders[0].id);
              }}
              className="dgt-pa-ctrl dgt-pa-primary"
            >
              <Plus aria-hidden="true" /> {tt("new_payment", "New Payment")}
            </button>
          </>
        }
      />
      )}
      </>
      )}

      {layout !== "approved" && (
      <>
      {/* Breadcrumb */}
      <nav className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 font-medium">
        <Link href="/dashboard" className="inline-flex items-center gap-1 hover:text-blue-600 dark:hover:text-blue-400">
          <Home className="h-3.5 w-3.5" /> {tt("breadcrumb_home", "Home")}
        </Link>
        <ChevronRight className="h-3 w-3 text-slate-300 dark:text-slate-600" />
        <Link href="/dashboard/purchase" className="hover:text-blue-600 dark:hover:text-blue-400">
          {tt("breadcrumb_purchase_mgmt", "Purchase Management")}
        </Link>
        <ChevronRight className="h-3 w-3 text-slate-300 dark:text-slate-600" />
        <span className="text-blue-600 dark:text-blue-400 font-bold">{tt("page_title_v3", "Purchase Order Payment Journal")}</span>
      </nav>

      {/* Title */}
      <div className="text-center">
        <h1 className="text-2xl md:text-[28px] font-black tracking-tight text-slate-900 dark:text-white">
          {tt("page_title_v3", "Purchase Order Payment Journal")}
        </h1>
        <p className="text-xs md:text-sm text-slate-500 dark:text-slate-400 font-medium mt-1">
          {tt("page_subtitle_v3", "Track and manage payments made against purchase orders")}
        </p>
      </div>

      {/* Payment Summary Table */}
      <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
        <div className="px-3.5 py-2.5 border-b border-slate-200 dark:border-slate-800 text-xs font-black uppercase tracking-wide text-slate-700 dark:text-slate-300">
          {tt("card_payment_summary", "Payment Summary")}
        </div>
        <table className="w-full border-separate border-spacing-0 text-xs">
          <thead className="bg-slate-50 dark:bg-slate-900">
            <tr>
              <Th className="px-3 py-2 text-start">{tt("status", "Status")}</Th>
              <Th className="px-3 py-2 text-end">{tt("total_payments", "Count")}</Th>
              <Th className="px-3 py-2 text-end">{tt("amount", "Amount")} (<CurrencyName code={baseCurrency} />)</Th>
              <Th className="px-3 py-2 text-start">{tt("col_branch", "Branch")}</Th>
              <Th className="px-3 py-2 text-start">{tt("col_country", "Country")}</Th>
            </tr>
          </thead>
          <tbody>
            <tr className="border-t border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-950">
              <td className="px-3 py-2"><span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-extrabold border bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-400 dark:border-emerald-800">{tt("status_posted", "Posted")}</span></td>
              <td className="px-3 py-2 text-end font-mono font-bold text-emerald-700 dark:text-emerald-400">{kpi.paid}</td>
              <td className="px-3 py-2 text-end font-mono font-bold text-emerald-700 dark:text-emerald-400">{money(kpi.debitTotal)}</td>
              <td className="px-3 py-2 text-slate-600 dark:text-slate-300" rowSpan={4}>{session?.scopes?.summary?.branchDisplayName || (session?.scopes?.isSuperAdmin ? tt("global", "Global") : "—")}</td>
              <td className="px-3 py-2 text-slate-600 dark:text-slate-300" rowSpan={4}>{session?.scopes?.summary?.countryName || (session?.scopes?.isSuperAdmin ? tt("global", "Global") : "—")}</td>
            </tr>
            <tr className="border-t border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40">
              <td className="px-3 py-2"><span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-extrabold border bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-400 dark:border-amber-800">{tt("status_pending", "Pending")}</span></td>
              <td className="px-3 py-2 text-end font-mono font-bold text-amber-700 dark:text-amber-400">{kpi.pending}</td>
              <td className="px-3 py-2 text-end font-mono text-slate-500 dark:text-slate-400">—</td>
            </tr>
            <tr className="border-t border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-950">
              <td className="px-3 py-2"><span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-extrabold border bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700">{tt("status_cancelled", "Cancelled")}</span></td>
              <td className="px-3 py-2 text-end font-mono font-bold text-slate-600 dark:text-slate-400">{kpi.cleared}</td>
              <td className="px-3 py-2 text-end font-mono text-slate-500 dark:text-slate-400">—</td>
            </tr>
            <tr className="border-t border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-black">
              <td className="px-3 py-2 text-slate-700 dark:text-slate-200">{tt("total_payments", "Total")}</td>
              <td className="px-3 py-2 text-end font-mono text-slate-900 dark:text-white">{kpi.totalPayments}</td>
              <td className="px-3 py-2 text-end font-mono text-slate-900 dark:text-white">{money(kpi.debitTotal)}</td>
            </tr>
          </tbody>
        </table>
      </div>

      {/* Inline filter bar */}
      <div className="flex flex-col lg:flex-row lg:items-center gap-2.5">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute start-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={tt("search_placeholder_v3", "Search by PO No, Vendor, Payment No...")}
            className="h-9 w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 ps-8 pe-3 text-xs font-semibold"
          />
        </div>
        <ErpDatePicker
          mode="range"
          value={{ from: dateRange.from as any, to: dateRange.to as any }}
          onChange={(v: any) => setDateRange({ from: v.from || null, to: v.to || null })}
          size="sm"
          presets
        />
        <select value={countryFilter} onChange={(e) => setCountryFilter(e.target.value)} className="h-9 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 px-2 text-xs font-semibold">
          <option value="">{tt("all_countries", "All Countries")}</option>
          {countryOptions.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
        <select value={branchFilter} onChange={(e) => setBranchFilter(e.target.value)} className="h-9 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 px-2 text-xs font-semibold">
          <option value="">{tt("all_branches", "All Branches")}</option>
          {branchOptions.map((b) => (
            <option key={b} value={b}>{b}</option>
          ))}
        </select>
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="h-9 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 px-2 text-xs font-semibold">
          <option value="">{tt("all_status", "All Status")}</option>
          <option value="posted">{tt("status_posted", "Posted")}</option>
          <option value="draft">{tt("status_pending", "Pending")}</option>
          <option value="cancelled">{tt("status_cancelled", "Cancelled")}</option>
        </select>
        <button
          type="button"
          onClick={() => void loadPayments()}
          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-900"
          title={tt("refresh", "Refresh")}
        >
          <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
        </button>
        <button
          type="button"
          onClick={() => {
            setQuery(""); setCountryFilter(""); setBranchFilter(""); setStatusFilter(""); setDateRange({ from: null, to: null });
          }}
          className="inline-flex items-center gap-1.5 h-9 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 px-3 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-900"
        >
          <RotateCcw className="h-3.5 w-3.5" /> {tt("reset_all", "Reset")}
        </button>
        <button
          type="button"
          onClick={() => {
            if (orders[0]) onOpenFullDetails(orders[0].id);
          }}
          className="inline-flex items-center gap-1.5 h-9 rounded-lg bg-blue-600 hover:bg-blue-700 px-3.5 text-xs font-black text-white shadow-sm"
        >
          <Plus className="h-3.5 w-3.5" /> {tt("new_payment", "New Payment")}
        </button>
      </div>
      </>
      )}

      {/* The Remaining Payment page: first the loaded bills that can be paid now (what is payable per loading), then the register of Remaining payments */}
      {headerKind === "module" && source !== "local" && (
        <RemainingDueBills
          lang={lang}
          search={query}
          countryFilter={countryFilter}
          branchFilter={branchFilter}
          onPay={(orderId, loadingId) => {
            window.dispatchEvent(new CustomEvent("remaining-pay", { detail: { orderId, loadingId } }));
            onOpenFullDetails(orderId);
          }}
        />
      )}

      {error ? (
        <div className="rounded-md border border-rose-300 bg-rose-50 p-2 text-xs text-rose-700 dark:border-rose-800 dark:bg-rose-950/30 dark:text-rose-300">{error}</div>
      ) : null}

      {/* Table */}
      <div className={cn(layout === "approved" && "dgt-purchase-table-skin", "overflow-x-auto rounded-[18px] border border-slate-200 bg-white shadow-[0_14px_34px_-18px_rgba(15,23,42,0.3)] dark:border-slate-800 dark:bg-slate-900")}>
        <DemoListBar title={tt("purchase_order_payments", "Purchase Order Payments")} count={filtered.length}>
          <ColumnsButton prefs={cols} testId="ppj-columns" buttonClassName={demoListBtn} />
        </DemoListBar>
        <table className="w-full min-w-[900px] border-separate border-spacing-0 text-[12.5px]">
          <thead className="bg-slate-50 dark:bg-slate-900">
            <tr>
              <Th className="px-2.5 py-2 text-center w-8"> </Th>
              {cols.isOn("idx") && <Th className="px-2.5 py-2 text-center w-10">#</Th>}
              {cols.isOn("payno") && <Th className="px-2.5 py-2 text-start">{tt("payment_no", "Payment No.")}</Th>}
              {cols.isOn("paydate") && <Th className="px-2.5 py-2 text-start">{tt("payment_date", "Payment Date")}</Th>}
              {cols.isOn("po") && <Th className="px-2.5 py-2 text-start">{tt("purchase_order_no", "Purchase Order No.")}</Th>}
              {filterLevel === "super" && cols.isOn("country") && <Th className="px-2.5 py-2 text-start">{centralT(lang, "tblt.country", "Country")}</Th>}
              {filterLevel === "country" && cols.isOn("branch") && <Th className="px-2.5 py-2 text-start">{centralT(lang, "tblt.branch", "Branch")}</Th>}
              {cols.isOn("vendor") && <Th className="px-2.5 py-2 text-start">{tt("vendor", "Vendor")}</Th>}
              {cols.isOn("amount") && <Th className="px-2.5 py-2 text-end">{tt("amount", "Amount")} (<CurrencyName code={baseCurrency} />)</Th>}
              {cols.isOn("method") && <Th className="px-2.5 py-2 text-start">{tt("payment_method", "Payment Method")}</Th>}
              {cols.isOn("status") && <Th className="px-2.5 py-2 text-start">{tt("status", "Status")}</Th>}
              {cols.isOn("ref") && <Th className="px-2.5 py-2 text-start">{tt("reference", "Reference")}</Th>}
              {cols.isOn("actions") && <Th className="px-2.5 py-2 text-center">{tt("actions", "Actions")}</Th>}
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={cols.shownCount + 1} className="px-3 py-8 text-center text-slate-400">{tt("loading", "Loading…")}</td></tr>
            ) : pageRows.length === 0 ? (
              <tr><td colSpan={cols.shownCount + 1} className="px-3 py-8 text-center text-slate-400">{tt("empty", "No payments found.")}</td></tr>
            ) : (
              pageRows.map((p, idx) => {
                const isChecked = checkedId === p.id;
                return (
                  <tr
                    key={p.id}
                    className={cn(
                      "border-t border-slate-100 dark:border-slate-800 cursor-pointer transition",
                      isChecked ? "bg-blue-50/80 dark:bg-blue-950/30" : idx % 2 === 0 ? "bg-white dark:bg-slate-950" : "bg-slate-50/50 dark:bg-slate-900/40"
                    )}
                    onClick={() => handleCheckRow(p.id)}
                  >
                    <td className="px-2.5 py-2 text-center" onClick={(e) => e.stopPropagation()}>
                      <input type="checkbox" checked={isChecked} onChange={() => handleCheckRow(p.id)} className="h-3.5 w-3.5 rounded border-slate-300" />
                    </td>
                    {cols.isOn("idx") && <td className="px-2.5 py-2 text-center text-slate-400 font-mono">{(page - 1) * pageSize + idx + 1}</td>}
                    {cols.isOn("payno") && <td className="px-2.5 py-2 font-bold text-blue-600 dark:text-blue-400 font-mono whitespace-nowrap">
                      {p.super_admin_serial || p.entry_serial || "—"}
                    </td>}
                    {cols.isOn("paydate") && <td className="px-2.5 py-2 font-mono whitespace-nowrap text-slate-600 dark:text-slate-300">{fmtDate(p.entry_date || p.created_at)}</td>}
                    {cols.isOn("po") && <td className="px-2.5 py-2 font-mono whitespace-nowrap" onClick={(e) => { e.stopPropagation(); if (p.purchase_order_id) onOpenFullDetails(p.purchase_order_id, "goods"); }}>
                      <button
                        type="button"
                        className="text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300 hover:underline font-mono font-bold text-left cursor-pointer"
                        title={tt("tt_click_view_goods", "Click to view Goods & Purchase Details")}
                      >
                        {p.purchase_order_no || "—"}
                      </button>
                    </td>}
                    {filterLevel === "super" && cols.isOn("country") && <td className="px-2.5 py-2 min-w-[150px]" data-testid="ppj-country">
                      <span className="block font-bold text-slate-800 dark:text-slate-100">{placeOf(p).country || "—"}</span>
                      {placeOf(p).branch ? <span className="block text-[11.5px] font-semibold text-slate-500 dark:text-slate-400">{placeOf(p).branch}</span> : null}
                    </td>}
                    {filterLevel === "country" && cols.isOn("branch") && <td className="px-2.5 py-2 min-w-[140px] font-bold text-slate-800 dark:text-slate-100" data-testid="ppj-branch">{placeOf(p).branch || "—"}</td>}
                    {cols.isOn("vendor") && <td className="px-2.5 py-2 font-semibold min-w-[170px]" onClick={(e) => { e.stopPropagation(); if (p.purchase_order_id) onOpenFullDetails(p.purchase_order_id, "overview"); }}>
                      <button
                        type="button"
                        className="text-slate-800 hover:text-blue-600 dark:text-slate-200 dark:hover:text-blue-400 hover:underline text-left cursor-pointer"
                        title={tt("tt_click_view_accounts", "Click to view Account & Supplier Details")}
                      >
                        {p.vendor_name || "—"}
                      </button>
                    </td>}
                    {cols.isOn("amount") && <td className="px-2.5 py-2 text-end font-mono font-bold text-slate-900 dark:text-white">{money(p.amount)}</td>}
                    {cols.isOn("method") && <td className="px-2.5 py-2 min-w-[170px] text-slate-700 dark:text-slate-200" data-testid="ppj-method">
                      <span className="block font-bold">{p.payment_method_name || kindLabel(p.kind)}</span>
                      {!p.payment_method_name && p.credit_ledger_name ? <span className="block text-[11.5px] font-semibold text-slate-500 dark:text-slate-400">{p.credit_ledger_name}</span> : null}
                    </td>}
                    {cols.isOn("status") && <td className="px-2.5 py-2">
                      <span className={cn("inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-extrabold border", statusBadgeClass(p.status))}>
                        {statusLabel(p.status, lang)}
                      </span>
                    </td>}
                    {cols.isOn("ref") && <td className="px-2.5 py-2 font-mono text-slate-500 dark:text-slate-400 whitespace-nowrap">{p.reference_no || "—"}</td>}
                    {cols.isOn("actions") && <td className="px-2.5 py-2 text-center" onClick={(e) => e.stopPropagation()}>
                      <button type="button" onClick={() => handleCheckRow(p.id)} className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-slate-200 dark:border-slate-800 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800">
                        <Eye className="h-3.5 w-3.5" />
                      </button>
                    </td>}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
        <div className="flex flex-col sm:flex-row items-center justify-between gap-2 px-3.5 py-2.5 border-t border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
          <span>
            {tt("showing", "Showing")} {filtered.length === 0 ? 0 : (page - 1) * pageSize + 1} {tt("to", "to")}{" "}
            {Math.min(page * pageSize, filtered.length)} {tt("of", "of")} {filtered.length} {tt("entries", "entries")}
          </span>
          <div className="flex items-center gap-2">
            <select value={pageSize} onChange={(e) => { setPageSize(Number(e.target.value)); setPage(1); }} className="h-7 rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 px-1.5 text-[11px]">
              {[10, 20, 50, 100].map((n) => (
                <option key={n} value={n}>{n} / {tt("page", "page")}</option>
              ))}
            </select>
            <button type="button" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))} className="h-7 px-2 rounded border border-slate-200 dark:border-slate-800 disabled:opacity-40">
              ‹
            </button>
            <span className="font-bold">{page}</span>
            <button type="button" disabled={page >= pageCount} onClick={() => setPage((p) => Math.min(pageCount, p + 1))} className="h-7 px-2 rounded border border-slate-200 dark:border-slate-800 disabled:opacity-40">
              ›
            </button>
          </div>
        </div>
      </div>

      {/* Purchase Order Summary (Selected Payment) */}
      {checked && checkedOrder ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5">
          <div className="text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
            {tt("po_summary_selected", "Purchase Order Summary (Selected Payment)")}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
            <div>
              <div className="text-slate-500 dark:text-slate-400 font-semibold">{tt("purchase_order_no", "Purchase Order No.")}</div>
              <div className="font-mono font-bold text-blue-600 dark:text-blue-400">{checked.purchase_order_no || "—"}</div>
            </div>
            <div>
              <div className="text-slate-500 dark:text-slate-400 font-semibold">{tt("vendor", "Vendor")}</div>
              <div className="font-bold text-slate-900 dark:text-white">{checked.vendor_name || "—"}</div>
            </div>
            <div>
              <div className="text-slate-500 dark:text-slate-400 font-semibold">{tt("po_amount", "PO Amount")}</div>
              <div className="font-mono font-bold text-slate-900 dark:text-white">{money(checkedOrder.order_total)} <CurrencyName code={checked.po_currency_code || baseCurrency} /></div>
            </div>
            <div>
              <div className="text-slate-500 dark:text-slate-400 font-semibold">{tt("paid_amount", "Paid Amount")}</div>
              <div className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
                {money(Number(checkedOrder.advance_paid || 0) + Number(checkedOrder.remaining_paid || 0))} <CurrencyName code={checked.po_currency_code || baseCurrency} />
              </div>
            </div>
            <div>
              <div className="text-slate-500 dark:text-slate-400 font-semibold">{tt("balance_amount", "Balance Amount")}</div>
              <div className="font-mono font-bold text-rose-600 dark:text-rose-400">{money(checkedOrder.remaining_due)} <CurrencyName code={checked.po_currency_code || baseCurrency} /></div>
            </div>
          </div>
        </div>
      ) : null}

      {/* Compact "Payment Details" drawer */}
      {checked ? (
        <DetailDrawer
          isOpen={drawerOpen}
          onClose={() => setDrawerOpen(false)}
          title={tt("payment_details", "Payment Details")}
          subtitle={checked.super_admin_serial || checked.entry_serial || undefined}
          actions={
            <div className="flex items-center gap-1.5">
              <span className={cn("inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-extrabold border", statusBadgeClass(checked.status))}>
                {statusLabel(checked.status, lang)}
              </span>
              <button
                type="button"
                onClick={() => onOpenFullDetails(checked.purchase_order_id, "goods")}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-[11px] font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                <Eye className="h-3.5 w-3.5" /> {tt("view_full_details", "View Full Details")}
              </button>
              {checked.purchase_order_id && checked.kind !== "booking" && String(checked.status).toLowerCase() === "posted" && <button
                type="button"
                onClick={() => onPrintReceipt(checked)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-[11px] font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Printer className="h-3.5 w-3.5" /> {centralT(lang, "pay.print_receipt", "Print Receipt")}
              </button>}
              <button
                type="button"
                onClick={() => checkedOrder && onDownloadPdf(checkedOrder)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-[11px] font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Download className="h-3.5 w-3.5" /> {tt("download_pdf", "Download PDF")}
              </button>
            </div>
          }
        >
          <DetailSection icon={<Wallet className="h-3.5 w-3.5 text-blue-600" />} title={tt("payment_overview", "Payment Overview")}>
            <DetailRow label={tt("payment_no", "Payment No.")} value={checked.super_admin_serial || checked.entry_serial} />
            <DetailRow label={tt("payment_date", "Payment Date")} value={fmtDate(checked.entry_date || checked.created_at)} />
            <DetailRow label={tt("amount", "Amount")} value={<CurrencyText text={`${money(checked.amount)} ${checked.currency_code || baseCurrency}`} />} />
            <DetailRow label={tt("payment_method", "Payment Method")} value={checked.payment_method_name} />
            <DetailRow label={tt("status", "Status")} value={statusLabel(checked.status, lang)} />
            <DetailRow label={tt("reference_no", "Reference No.")} value={checked.reference_no} />
            <DetailRow label={tt("remarks", "Remarks")} value={checked.narration} />
          </DetailSection>

          <DetailSection icon={<ClipboardList className="h-3.5 w-3.5 text-blue-600" />} title={tt("purchase_order_details", "Purchase Order Details")}>
            <div className="flex items-center justify-between text-xs py-1">
              <span className="text-slate-500 dark:text-slate-400">{tt("purchase_order_no", "PO No.")}</span>
              <button
                type="button"
                onClick={() => onOpenFullDetails(checked.purchase_order_id, "goods")}
                className="font-mono font-bold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                title={tt("tt_open_goods_manifest", "Open Goods Manifest")}
              >
                {checked.purchase_order_no || "—"}
              </button>
            </div>
            <DetailRow label={tt("po_date", "PO Date")} value={checkedOrder ? fmtDate(checkedOrder.created_at) : undefined} />
            <div className="flex items-center justify-between text-xs py-1">
              <span className="text-slate-500 dark:text-slate-400">{tt("vendor", "Vendor")}</span>
              <button
                type="button"
                onClick={() => onOpenFullDetails(checked.purchase_order_id, "overview")}
                className="font-semibold text-slate-800 dark:text-slate-200 hover:text-blue-600 dark:hover:text-blue-400 hover:underline cursor-pointer text-right max-w-[200px] truncate"
                title={tt("tt_open_accounts_details", "Open Account & Supplier Details")}
              >
                {checked.vendor_name || "—"}
              </button>
            </div>
            <DetailRow label={tt("po_amount", "PO Amount")} value={<CurrencyText text={checkedOrder ? `${money(checkedOrder.order_total)} ${checked.po_currency_code || baseCurrency}` : undefined} />} />
            <DetailRow label={tt("paid_amount", "Paid Amount")} value={<CurrencyText text={checkedOrder ? `${money(Number(checkedOrder.advance_paid || 0) + Number(checkedOrder.remaining_paid || 0))} ${checked.po_currency_code || baseCurrency}` : undefined} />} />
            <DetailRow label={tt("balance_amount", "Balance Amount")} value={<CurrencyText text={checkedOrder ? `${money(checkedOrder.remaining_due)} ${checked.po_currency_code || baseCurrency}` : undefined} />} />
          </DetailSection>

          <DetailSection icon={<BookOpen className="h-3.5 w-3.5 text-blue-600" />} title={tt("ledger_posting", "Ledger Posting")}>
            <DetailRow label={tt("journal_entry", "Journal Entry")} value={checked.journal_no} />
            <DetailRow label={tt("posting_date", "Posting Date")} value={fmtDate(checked.journal_posted_at)} />
            <DetailRow label={tt("debit_account", "Debit Account")} value={checked.debit_ledger_name} />
            <DetailRow label={tt("credit_account", "Credit Account")} value={checked.credit_ledger_name} />
            <DetailRow label={tt("amount", "Amount")} value={<CurrencyText text={`${money(checked.amount)} ${checked.currency_code || baseCurrency}`} />} />
            <DetailRow label={tt("narration", "Narration")} value={checked.narration} />
          </DetailSection>

          <DetailSection icon={<Users className="h-3.5 w-3.5 text-blue-600" />} title={tt("audit_trail", "Audit Trail")}>
            <DetailRow label={tt("created_by", "Created By")} value={checked.created_by_name} />
            <DetailRow label={tt("created_on", "Created On")} value={fmtDate(checked.created_at)} />
          </DetailSection>
        </DetailDrawer>
      ) : null}
    </div>
  );
}
