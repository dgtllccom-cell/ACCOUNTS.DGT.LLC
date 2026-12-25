"use client";

import { PageStripActions } from "@/components/layout/page-strip-actions";
import { DEMO_CARD_COLORS, DemoCard, DemoCards, DemoListBar, DemoRows, DemoTablePanel, DemoTile, DemoTileRow, DemoTopBar, demoGhostBtn, demoInput, demoWhiteBtn } from "@/components/design/demo-kit";
import { FileText, Globe2, Package, ShoppingCart } from "lucide-react";
import { ScopeFilter, roleLabel, useScopeFilter } from "@/components/layout/top-bar-tools";
import { translateHeader } from "@/lib/i18n/table-headers";
import { SalesColumnsButton, SalesFilterButton, SalesFilterField, salesFieldClass, useSalesColumns } from "@/features/sales/components/sales-page-chrome";
import { useErpPageMenu } from "@/components/layout/erp-page-menu";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
  CalendarDays,
  Download,
  Eye,
  FileSpreadsheet,
  Filter,
  MoreVertical,
  PackageCheck,
  Printer,
  RefreshCw,
  Search
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { openSalesA4ReportWindow } from "@/lib/reports/open-sales-a4-report-window";
import { JournalPrintButton } from "@/components/reports/journal-print-button";
import { Th } from "@/components/ui/translated-th";
import { ErpDatePicker } from "@/components/ui/erp-date-picker";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { t } from "@/lib/i18n/ui";

type SalesModuleType = "sales" | "stock";

type SalesOrderRow = {
  [key: string]: any;
  id: string;
  sales_order_no?: string | null;
  sales_contract_no?: string | null;
  currency_code?: string | null;
  exchange_rate?: number | null;
  order_total?: number | null;
  paid_amount?: number | null;
  remaining_amount?: number | null;
  payment_status?: string | null;
  ledger_posting_status?: string | null;
  created_at?: string | null;
  form_data?: any;
};

type OrdersPayload = {
  ok?: boolean;
  data?: { orders?: SalesOrderRow[] };
  salesOrders?: SalesOrderRow[];
  orders?: SalesOrderRow[];
  error?: { message?: string } | string;
};

const countryCurrency: Record<string, string> = {
  "united arab emirates": "AED",
  uae: "AED",
  pakistan: "PKR",
  afghanistan: "AFN",
  india: "INR",
  iran: "IRR"
};

function form(row: SalesOrderRow) {
  return row.form_data?.form || {};
}

function goods(row: SalesOrderRow) {
  const entries = row.form_data?.goodsEntries;
  return Array.isArray(entries) ? entries : [];
}

function country(row: SalesOrderRow) {
  const f = form(row);
  return String(f.branchCountry || f.countryName || f.loadingCountry || f.originCountry || f.destinationCountry || "Unassigned Country");
}

function branch(row: SalesOrderRow) {
  const f = form(row);
  return String(f.branchName || f.purchaseAccountBranch || f.salesAccountBranch || "—");
}

function currency(row: SalesOrderRow) {
  const f = form(row);
  const explicit = String(f.pricingCurrency || f.currencyType || row.currency_code || f.currency || "").trim().toUpperCase();
  if (explicit) return explicit;
  return countryCurrency[country(row).toLowerCase()] || "USD";
}

function soNumber(row: SalesOrderRow) {
  return row.sales_order_no || form(row).salesOrderNo || form(row).bookingNo || "-";
}

function contractNumber(row: SalesOrderRow) {
  return row.sales_contract_no || form(row).salesContractNo || "-";
}

function customer(row: SalesOrderRow) {
  const f = form(row);
  return f.customerName || f.purchaseAccountName || f.salesAccountName || "-";
}

function product(row: SalesOrderRow) {
  const entries = goods(row);
  return entries.map((item: any) => item.goodsName).filter(Boolean).join(", ") || form(row).goodsName || "-";
}

function quantity(row: SalesOrderRow) {
  const entries = goods(row);
  if (entries.length) return entries.reduce((sum: number, item: any) => sum + Number(item.qtyNo || 0), 0);
  return Number(form(row).qtyNo || 0);
}

function weight(row: SalesOrderRow) {
  const entries = goods(row);
  if (entries.length) return entries.reduce((sum: number, item: any) => sum + Number(item.netWeight || item.grossWeight || 0), 0);
  return Number(form(row).netWeight || form(row).grossWeight || 0);
}

function containers(row: SalesOrderRow) {
  return Number(form(row).containersCount || form(row).containerCount || form(row).totalContainers || 0);
}

function amount(row: SalesOrderRow) {
  const entries = goods(row);
  const total = Number(row.order_total || row.form_data?.totals?.grandFinal || form(row).grandFinal || form(row).totalAmount || 0);
  if (total > 0) return total;
  return entries.reduce((sum: number, item: any) => sum + Number(item.finalAmount || item.localAmount || item.totalAmount || 0), 0);
}

function advance(row: SalesOrderRow) {
  return Number(row.paid_amount || 0);
}

function remaining(row: SalesOrderRow) {
  const explicit = Number(row.remaining_amount || 0);
  if (explicit > 0) return explicit;
  return Math.max(0, amount(row) - advance(row));
}

function status(row: SalesOrderRow) {
  return String(form(row).lifecycleStatus || row.payment_status || row.ledger_posting_status || form(row).status || "Pending");
}

function date(value?: string | null) {
  if (!value) return "-";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? value : d.toLocaleDateString("en-GB");
}

function money(value: number, code: string) {
  return `${Number(value || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${code}`;
}

function statusClass(value: string) {
  const s = value.toLowerCase();
  if (s.includes("confirm") || s.includes("paid") || s.includes("posted") || s.includes("complete")) return "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300";
  if (s.includes("loading") || s.includes("transit")) return "border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-800 dark:bg-blue-950/40 dark:text-blue-300";
  if (s.includes("partial") || s.includes("pending")) return "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300";
  return "border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300";
}

function stageMatches(row: SalesOrderRow, title: string, type: SalesModuleType) {
  const haystack = `${title} ${status(row)} ${form(row).currentStep || ""} ${form(row).nextStep || ""} ${form(row).containerStatus || ""} ${form(row).inventoryStatus || ""}`.toLowerCase();
  if (type === "stock") return true;
  if (title.toLowerCase().includes("tracking")) return true;
  if (title.toLowerCase().includes("finalized")) return haystack.includes("final") || haystack.includes("complete") || haystack.includes("closed");
  if (title.toLowerCase().includes("confirm")) return haystack.includes("confirm");
  return true;
}

function exportCsv(rows: SalesOrderRow[], title: string) {
  const headers = ["SO Number", "Contract/Bill", "Date", "Country", "Branch", "Customer", "Goods", "Quantity", "Weight", "Containers", "Currency", "Amount", "Paid", "Remaining", "Status"];
  const csv = [
    headers.join(","),
    ...rows.map((row) => [
      soNumber(row), contractNumber(row), date(row.created_at), country(row), branch(row), customer(row), product(row), String(quantity(row)), String(weight(row)), String(containers(row)), currency(row), String(amount(row)), String(advance(row)), String(remaining(row)), status(row)
    ].map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(","))
  ].join("\n");
  const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `${title.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "sales-report"}.csv`;
  anchor.click();
  URL.revokeObjectURL(url);
}

export function SalesModuleWorkspace({
  title,
  displayTitle,
  description,
  type = "sales"
}: {
  /** Internal English key used for stage matching (stageMatches) -- never shown to the user. */
  title: string;
  /** Translated label actually shown on screen and in the print title. Falls back to `title`. */
  displayTitle?: string;
  description: string;
  type?: SalesModuleType;
}) {
  const router = useRouter();
  const activeLang = useActiveLanguage();
  const lang = activeLang;
  const [orders, setOrders] = useState<SalesOrderRow[]>([]);
  const [query, setQuery] = useState("");
  const [countryFilter, setCountryFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [branchFilter, setBranchFilter] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [actionsOpen, setActionsOpen] = useState(false);

  // ONE ⋮ menu: these report actions live in the global page-actions menu (no second ⋮ in the page).
  useErpPageMenu([
    { key: "xls", label: t(lang, "purchase.pmw_export_excel", "Export Excel"), icon: <FileSpreadsheet className="h-4 w-4 text-emerald-500" aria-hidden />, onSelect: () => exportCsv(rows, title) },
    { key: "print", label: t(lang, "purchase.pmw_print_pdf", "Print / PDF"), icon: <Printer className="h-4 w-4 text-cyan-500" aria-hidden />, onSelect: () => { import("@/lib/reports/open-generic-erp-report").then(({ openGenericErpReport }) => { openGenericErpReport({ title: title || "Sales Report", lang, orientation: "landscape", columns: columns.map(c => ({ key: c.key, label: c.label })), rows: rows as Record<string, unknown>[] }); }); } },
    { key: "csv", label: t(lang, "purchase.pmw_download_csv", "Download CSV"), icon: <Download className="h-4 w-4 text-slate-400" aria-hidden />, onSelect: () => exportCsv(rows, title) }
  ], { hideDefaults: ["print", "pdf", "edit"] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reportNow, setReportNow] = useState<{ date: string; time: string } | null>(null);

  async function loadOrders() {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/erp/sales/orders?limit=300", { cache: "no-store" });
      const body = (await response.json().catch(() => ({}))) as OrdersPayload;
      if (!response.ok || body.ok === false) {
        const message = typeof body.error === "string" ? body.error : body.error?.message;
        throw new Error(message || "Sales records could not be loaded.");
      }
      let rows: SalesOrderRow[] = [];
      if (Array.isArray(body?.salesOrders)) {
        rows = body.salesOrders;
      } else if (Array.isArray(body?.data)) {
        rows = body.data as any;
      } else if (Array.isArray(body?.orders)) {
        rows = body.orders;
      }
      setOrders(rows);
    } catch (err) {
      setOrders([]);
      setError(err instanceof Error ? err.message : "Sales records could not be loaded.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadOrders();
    const now = new Date();
    setReportNow({
      date: now.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }).toUpperCase(),
      time: now.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" }).toUpperCase()
    });
  }, []);

  const stageRows = useMemo(() => orders.filter((row) => stageMatches(row, title, type)), [orders, title, type]);
  const countries = useMemo(() => Array.from(new Set(stageRows.map(country))).sort(), [stageRows]);
  const columns = useMemo(() => [
    { key: "sales_order_no", label: "SO Number" },
    { key: "sales_contract_no", label: "Contract No" },
    { key: "created_at", label: "Date" },
    { key: "countryName", label: "Country" },
    { key: "branchName", label: "Branch" },
    { key: "customerName", label: "Customer" },
    { key: "productName", label: "Goods" },
    { key: "quantity", label: "Qty" },
    { key: "order_total", label: "Total Amount" },
    { key: "payment_status", label: "Status" }
  ], []);
  const statuses = useMemo(() => Array.from(new Set(stageRows.map(status))).sort(), [stageRows]);
  const branches = useMemo(() => Array.from(new Set(stageRows.filter((r) => !countryFilter || country(r) === countryFilter).map(branch))).filter((b) => b && b !== "—").sort(), [stageRows, countryFilter]);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return stageRows.filter((row) => {
      if (countryFilter && country(row) !== countryFilter) return false;
      if (statusFilter && status(row) !== statusFilter) return false;
      if (branchFilter && branch(row) !== branchFilter) return false;
      if (dateFrom || dateTo) {
        const d = String(row.created_at ?? "").slice(0, 10);
        if (!d) return false;
        if (dateFrom && d < dateFrom) return false;
        if (dateTo && d > dateTo) return false;
      }
      if (!q) return true;
      return [soNumber(row), contractNumber(row), customer(row), product(row), branch(row), country(row), status(row)]
        .some((value) => String(value).toLowerCase().includes(q));
    });
  }, [countryFilter, branchFilter, query, stageRows, statusFilter, dateFrom, dateTo]);

  const countryCards = useMemo(() => {
    const map = new Map<string, { country: string; totalOrders: number; currencies: Map<string, { currency: string; count: number; invoice: number; advance: number; remaining: number }> }>();
    rows.forEach((row) => {
      const cntry = country(row) || "Unknown Country";
      const curr = currency(row) || "USD";
      
      if (!map.has(cntry)) {
        map.set(cntry, { country: cntry, totalOrders: 0, currencies: new Map() });
      }
      
      const countryData = map.get(cntry)!;
      countryData.totalOrders += 1;
      
      if (!countryData.currencies.has(curr)) {
        countryData.currencies.set(curr, { currency: curr, count: 0, invoice: 0, advance: 0, remaining: 0 });
      }
      
      const currData = countryData.currencies.get(curr)!;
      currData.count += 1;
      currData.invoice += amount(row);
      currData.advance += advance(row);
      currData.remaining += remaining(row);
    });
    
    return Array.from(map.values()).map(c => ({
      ...c,
      currencies: Array.from(c.currencies.values()).sort((a, b) => a.currency.localeCompare(b.currency))
    })).sort((a, b) => a.country.localeCompare(b.country));
  }, [rows]);

  const totals = useMemo(() => ({
    orders: rows.length,
    quantity: rows.reduce((sum, row) => sum + quantity(row), 0),
    weight: rows.reduce((sum, row) => sum + weight(row), 0),
    containers: rows.reduce((sum, row) => sum + containers(row), 0)
  }), [rows]);

  // Same page layout as Confirm Purchase Bills: thin top bar (role + scope, search, Filter panel, Columns) · 3 cards · list bar + table.
  const sf = useScopeFilter(rows, country, branch);
  const shown = sf.filtered;
  const currencyTotals = useMemo(() => {
    const m = new Map<string, { currency: string; count: number; invoice: number; advance: number; remaining: number }>();
    shown.forEach((row) => {
      const c = currency(row) || "USD";
      const cur = m.get(c) || { currency: c, count: 0, invoice: 0, advance: 0, remaining: 0 };
      cur.count += 1; cur.invoice += amount(row); cur.advance += advance(row); cur.remaining += remaining(row);
      m.set(c, cur);
    });
    return Array.from(m.values()).sort((a, b) => a.currency.localeCompare(b.currency));
  }, [shown]);
  const shownTotals = useMemo(() => ({
    orders: shown.length,
    quantity: shown.reduce((sum, row) => sum + quantity(row), 0),
    weight: shown.reduce((sum, row) => sum + weight(row), 0),
    containers: shown.reduce((sum, row) => sum + containers(row), 0)
  }), [shown]);
  // Role card: Country-wise (Super Admin) · Branch-wise (Country Admin) · Branch details (Branch) — counts + amounts per currency.
  const roleCard = useMemo(() => {
    const pick = sf.level === "super_admin" ? country : branch;
    const m = new Map<string, { key: string; count: number; money: Map<string, number> }>();
    shown.forEach((row) => {
      const k = pick(row) || "—";
      const cur = m.get(k) || { key: k, count: 0, money: new Map<string, number>() };
      cur.count += 1;
      cur.money.set(currency(row), (cur.money.get(currency(row)) || 0) + amount(row));
      m.set(k, cur);
    });
    return Array.from(m.values()).sort((a, b) => b.count - a.count);
  }, [shown, sf.level]);
  const roleTitle = sf.level === "super_admin" ? t(lang, "tb.country_wise", "Country-wise") : sf.level === "country" ? t(lang, "tb.branch_wise", "Branch-wise") : t(lang, "salesf.branch_details", "Branch details");
  const tableHeads = ["Order ID", "Super S/N", "Cty S/N", "Br. S/N", "Contract & Date", "Branch & Country", "Customer Account", "Sales Account", "Goods & Brand", "Weights & Qty", "Total & Exchange", "Paid Details", "Receivable Balance", "Action"];
  const colDefs = useMemo(() => tableHeads.map((h) => ({ key: h, label: translateHeader(lang, h) })), [lang]); // eslint-disable-line react-hooks/exhaustive-deps
  const cols = useSalesColumns("sales-confirm", colDefs);
  const on = cols.show;
  const td = "px-3 py-2.5 align-top";
  const activeFilters = [countryFilter, branchFilter, statusFilter, dateFrom || dateTo].filter(Boolean).length;

  return (
    <div className="w-full space-y-4 pb-10 font-sans text-xs text-slate-900 dark:text-slate-100">
      <DemoTopBar
        testId="smw-top"
        title={displayTitle || title}
        icon={<ShoppingCart />}
        chips={[<span key="c">{t(lang, "smw.sales_bookings", "Sales Bookings")} ({stageRows.length})</span>, reportNow ? <span key="d" className="inline-flex items-center gap-1"><CalendarDays />{reportNow.date}, {reportNow.time}</span> : null].filter(Boolean)}
      >
        <ScopeFilter scope={sf.scope} choices={sf.choices} value={sf.value} onChange={sf.setValue} />
        <label className="relative block w-full sm:w-60">
          <Search className="pointer-events-none absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t(lang, "sales.smw_search_placeholder", "Search SO, Customer, Goods, Branch...")}
            className={cn(demoInput, "w-full ps-8")}
          />
        </label>
        <SalesFilterButton
          dateFrom={dateFrom}
          dateTo={dateTo}
          onDateFrom={setDateFrom}
          onDateTo={setDateTo}
          activeCount={activeFilters}
          onClear={() => { setCountryFilter(""); setBranchFilter(""); setStatusFilter(""); setDateFrom(""); setDateTo(""); setQuery(""); }}
          storageKey="sales-confirm"
          saveState={{ countryFilter, branchFilter, statusFilter, dateFrom, dateTo }}
          onRestore={(v) => { setCountryFilter(v.countryFilter || ""); setBranchFilter(v.branchFilter || ""); setStatusFilter(v.statusFilter || ""); setDateFrom(v.dateFrom || ""); setDateTo(v.dateTo || ""); }}
          quickStatus={{ value: statusFilter, onChange: setStatusFilter, options: [{ value: "", label: translateHeader(lang, "All"), tone: "blue" as const }, ...statuses.map((st, i) => ({ value: st, label: st, tone: (["green", "amber", "sky", "rose", "slate"] as const)[i % 5] }))] }}
        >
          {sf.level === "super_admin" ? (
            <SalesFilterField label={t(lang, "tb.scope_country", "Country")}>
              <select value={countryFilter} onChange={(event) => { setCountryFilter(event.target.value); setBranchFilter(""); }} className={salesFieldClass}>
                <option value="">{t(lang, "common.all_countries", "All Countries")}</option>
                {countries.map((item) => <option key={item} value={item}>{item}</option>)}
              </select>
            </SalesFilterField>
          ) : null}
          <SalesFilterField label={t(lang, "common.status", "Status")}>
            <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} className={salesFieldClass}>
              <option value="">{t(lang, "common.all_status", "All Status")}</option>
              {statuses.map((item) => <option key={item} value={item}>{item}</option>)}
            </select>
          </SalesFilterField>
          {sf.level !== "branch" ? (
            <SalesFilterField label={t(lang, "tb.scope_branch", "Branch")}>
              <select value={branchFilter} onChange={(event) => setBranchFilter(event.target.value)} className={salesFieldClass}>
                <option value="">{t(lang, "common.all_branches", "All Branches")}</option>
                {branches.map((item) => <option key={item} value={item}>{item}</option>)}
              </select>
            </SalesFilterField>
          ) : null}
          <SalesFilterField label={translateHeader(lang, "Search")}>
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t(lang, "sales.smw_search_placeholder", "Search SO, Customer, Goods, Branch...")} className={salesFieldClass} />
          </SalesFilterField>
        </SalesFilterButton>
        <SalesColumnsButton cols={cols} />
        <PageStripActions testId="smw-strip-actions">
        <button type="button" onClick={() => { setQuery(""); setCountryFilter(""); setBranchFilter(""); setStatusFilter(""); void loadOrders(); }} disabled={loading} className={demoGhostBtn}>
          <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
          <span>{t(lang, "common.refresh", "Refresh")}</span>
        </button>
        <JournalPrintButton
          title={`${displayTitle || title} ${t(lang, "sales.smw_journal_suffix", "Journal")}`}
          fetchFullData={async () => shown as Record<string, unknown>[]}
          columns={[
            { key: "sales_order_no", label: translateHeader(lang, "SO Number") },
            { key: "sales_contract_no", label: translateHeader(lang, "Contract No") },
            { key: "created_at", label: translateHeader(lang, "Date") },
            { key: "countryName", label: translateHeader(lang, "Country") },
            { key: "branchName", label: translateHeader(lang, "Branch") },
            { key: "customerName", label: translateHeader(lang, "Customer") },
            { key: "productName", label: translateHeader(lang, "Goods") },
            { key: "quantity", label: translateHeader(lang, "Qty"), align: "right" },
            { key: "order_total", label: translateHeader(lang, "Total Amount"), align: "right" },
            { key: "payment_status", label: translateHeader(lang, "Status") },
          ]}
          className={demoWhiteBtn}
        />
        </PageStripActions>
      </DemoTopBar>

      {/* 3 cards: sales money per currency · quantity / items · role card */}
      <DemoCards>
        <DemoCard title={displayTitle || title} sub={description} icon={<FileText />} color={DEMO_CARD_COLORS[0]}
          right={<span className="whitespace-nowrap rounded-full bg-slate-100 px-2 py-[3px] text-[11px] font-extrabold text-slate-600">{shown.length} SOs</span>}>
          {currencyTotals.length ? (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-[12.5px]">
                <thead>
                  <tr className="border-b border-slate-100 text-[11px] font-bold text-slate-500 dark:border-slate-800">
                    <th className="py-1.5 pe-2 text-start"><span className="sr-only">CUR</span></th>
                    <th className="px-2 py-1.5 text-end">{t(lang, "sales.smw_total_sales", "Total Sales")}</th>
                    <th className="px-2 py-1.5 text-end text-emerald-600">{t(lang, "sales.smw_paid", "Paid")}</th>
                    <th className="ps-2 py-1.5 text-end text-rose-600">{t(lang, "sales.smw_receivable_balance", "Receivable Balance")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {currencyTotals.map((curr) => (
                    <tr key={curr.currency}>
                      <td className="py-2 pe-2 whitespace-nowrap font-black text-slate-700 dark:text-slate-200">{curr.currency} <span className="text-[11px] font-semibold text-slate-400">· {curr.count} SOs</span></td>
                      <td className="px-2 py-2 text-end font-extrabold tabular-nums text-slate-900 dark:text-slate-100">{money(curr.invoice, curr.currency)}</td>
                      <td className="px-2 py-2 text-end font-bold tabular-nums text-emerald-700">{money(curr.advance, curr.currency)}</td>
                      <td className="ps-2 py-2 text-end font-extrabold tabular-nums text-rose-600">{money(curr.remaining, curr.currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <p className="m-0 text-xs font-medium text-slate-500">{t(lang, "sales.smw_no_dashboard_records", "No sales records found for this dashboard scope.")}</p>}
        </DemoCard>
        <DemoCard title={t(lang, "sales.smw_quantity_items_summary", "Quantity / Items Summary")} sub={t(lang, "purchase.pmw_quantity_report_subtitle", "Containers, quantity, weight, and workflow totals.")} icon={<Package />} color={DEMO_CARD_COLORS[1]}>
          <DemoTileRow cols={2}>
            <DemoTile color={DEMO_CARD_COLORS[0]} label={t(lang, "smw.sales_bookings", "Sales Bookings")} value={shownTotals.orders.toLocaleString()} />
            <DemoTile color={DEMO_CARD_COLORS[1]} label={t(lang, "smw.total_quantity", "Total Quantity")} value={shownTotals.quantity.toLocaleString()} />
            <DemoTile color={DEMO_CARD_COLORS[2]} label={t(lang, "smw.total_containers", "Total Containers")} value={shownTotals.containers.toLocaleString()} />
            <DemoTile color={DEMO_CARD_COLORS[3]} label={t(lang, "smw.total_weight", "Total Weight")} value={`${shownTotals.weight.toLocaleString()} KG`} />
          </DemoTileRow>
        </DemoCard>
        <DemoCard title={roleTitle} sub={roleLabel(lang, sf.scope)} icon={<Globe2 />} color={DEMO_CARD_COLORS[3]}>
          <DemoRows rows={roleCard.length ? roleCard.map((r) => [
            <span key="k" className="font-bold">{r.key} <span className="font-semibold text-slate-400">· {r.count} SOs</span></span>,
            <span key="v" className="text-end">{Array.from(r.money.entries()).map(([c, v]) => money(v, c)).join(" · ")}</span>
          ] as [ReactNode, ReactNode]) : [["—", t(lang, "tb.no_records_yet", "No records yet")]]} />
        </DemoCard>
      </DemoCards>

      {/* Confirmed Sales Bookings table */}
      <DemoTablePanel>
        <DemoListBar
          title={<>{displayTitle || title} — {t(lang, "sales.smw_spreadsheet_register", "Spreadsheet Register")}</>}
          suffix={t(lang, "sales.smw_live_records_subtitle", "Live sales workflow records and transaction details")}
          count={shown.length}
          countLabel={t(lang, "sales.smw_records_word", "Records")}
        />

        {error ? <div className="m-4 rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs font-bold text-rose-600 dark:border-rose-900/50 dark:bg-rose-950/20 dark:text-rose-400">{error}</div> : null}

        <div className="overflow-x-auto">
          <table className="w-full min-w-[1200px] border-collapse text-start text-[12.5px] text-slate-700 dark:text-slate-300">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-bold text-slate-600 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-300">
                {tableHeads.filter(on).map((head) => (
                  <Th key={head} className="whitespace-nowrap px-3 py-2.5 text-start">{head}</Th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-medium dark:divide-slate-800/60">
              {loading ? (
                <tr><td colSpan={cols.visibleCount} className="px-4 py-12 text-center font-medium text-slate-500">{t(lang, "sales.smw_loading", "Loading sales records...")}</td></tr>
              ) : shown.length ? shown.map((row) => {
                const g0 = goods(row)[0];
                return (
                <tr key={row.id} className="transition-colors hover:bg-blue-50/30 dark:hover:bg-slate-800/50">
                  {on("Order ID") && <td className={cn(td, "whitespace-nowrap font-mono font-black text-blue-700 dark:text-blue-400")}>{soNumber(row)}</td>}
                  {on("Super S/N") && <td className={cn(td, "font-mono text-[11px] font-bold text-emerald-600 dark:text-emerald-400")}>{row.super_admin_serial_number || "-"}</td>}
                  {on("Cty S/N") && <td className={cn(td, "font-mono text-[11px] font-bold text-amber-600 dark:text-amber-400")}>{row.country_transaction_serial_number || "-"}</td>}
                  {on("Br. S/N") && <td className={cn(td, "font-mono text-[11px] font-bold text-cyan-600 dark:text-cyan-400")}>{row.branch_transaction_serial_number || "-"}</td>}
                  {on("Contract & Date") && <td className={cn(td, "whitespace-nowrap")}><b className="text-slate-900 dark:text-slate-100">{contractNumber(row)}</b><div className="text-[11px] text-slate-400">{date(row.created_at)}</div></td>}
                  {on("Branch & Country") && <td className={cn(td, "min-w-[150px]")}><b className="text-slate-900 dark:text-slate-100">{branch(row)}</b><div className="text-[11px] text-slate-500">{country(row)}</div></td>}
                  {on("Customer Account") && <td className={cn(td, "min-w-[210px]")}><b className="text-slate-900 dark:text-slate-100">{form(row).purchaseAccountName || customer(row)}</b><div className="font-mono text-[11px] text-slate-400">{form(row).purchaseAccountNo || "-"}</div></td>}
                  {on("Sales Account") && <td className={cn(td, "min-w-[200px]")}><b className="text-slate-900 dark:text-slate-100">{form(row).salesAccountName || "-"}</b><div className="font-mono text-[11px] text-slate-400">{form(row).salesAccountNo || "-"}</div></td>}
                  {on("Goods & Brand") && <td className={cn(td, "min-w-[170px]")}><b className="text-slate-900 dark:text-slate-100">{product(row)}</b>{g0?.brand ? <span className="text-slate-500"> · {g0.brand}</span> : null}</td>}
                  {on("Weights & Qty") && <td className={cn(td, "whitespace-nowrap")}>{t(lang, "purchase.pmw_qty_label", "Qty:")} <b>{quantity(row).toLocaleString()}</b> <span className="text-slate-300">·</span> {t(lang, "purchase.pmw_net_label", "Net:")} <b>{weight(row).toLocaleString()} KG</b></td>}
                  {on("Total & Exchange") && <td className={cn(td, "whitespace-nowrap font-mono")}><b>{money(amount(row), currency(row))}</b><div className="text-[11px] text-slate-400">Rate: {Number(row.exchange_rate || form(row).exchangeRate || 1)}</div></td>}
                  {on("Paid Details") && <td className={cn(td, "whitespace-nowrap font-mono")}>
                    <b>{money(advance(row), currency(row))}</b>
                    <div><span className={cn("mt-1 inline-flex rounded-full border px-2 py-0.5 text-[11px] font-black uppercase", statusClass(status(row)))}>{status(row)}</span></div>
                  </td>}
                  {on("Receivable Balance") && <td className={cn(td, "whitespace-nowrap font-mono font-black text-cyan-600 dark:text-cyan-400")}>{money(remaining(row), currency(row))}</td>}
                  {on("Action") && <td className={td}>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      className="h-8 w-8 rounded-xl border-slate-200 bg-slate-50 text-slate-800 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200"
                      title={t(lang, "sales.smw_view_post_payments_title", "View & Post Payments")}
                      onClick={() => router.push(`/dashboard/sales/sales-order/view?id=${row.id}`)}
                    >
                      <Eye className="h-4 w-4 text-cyan-600 dark:text-cyan-400" />
                    </Button>
                  </td>}
                </tr>
              ); }) : (
                <tr><td colSpan={cols.visibleCount} className="px-4 py-12 text-center font-medium text-slate-500">{t(lang, "sales.smw_no_live_records", "No live sales records found for this stage.")}</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </DemoTablePanel>
    </div>
  );
}

function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950 p-3.5 shadow-xs">
      <div className="flex items-center gap-3">
        <div className="grid h-10 w-10 place-items-center rounded-xl bg-cyan-500/10 text-cyan-600 dark:text-cyan-400 border border-cyan-200 dark:border-cyan-900/30">
          <PackageCheck className="h-5 w-5" />
        </div>
        <div>
          <div className="text-[11px] font-black uppercase text-slate-400">{label}</div>
          <div className="text-base font-black text-slate-900 dark:text-slate-100 font-mono">{value}</div>
        </div>
      </div>
    </div>
  );
}
