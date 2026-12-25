"use client";

import { PageStripActions } from "@/components/layout/page-strip-actions";
import { translateHeader } from "@/lib/i18n/table-headers";
import { Fragment, useEffect, useMemo, useState } from "react";
import { openFinalizedPOPrintReport } from "@/lib/reports/open-finalized-po-print-report";
import {
  CalendarDays,
  CheckCircle2,
  Download,
  Eye,
  FileSpreadsheet,
  MoreVertical,
  PackageCheck,
  Printer,
  RefreshCw,
  Search
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Th } from "@/components/ui/translated-th";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { t } from "@/lib/i18n/ui";
import { JournalPrintButton } from "@/components/reports/journal-print-button";
import { DEMO_CARD_COLORS, DemoCard, DemoCards, DemoListBar, DemoRows, DemoTablePanel, DemoTile, DemoTileRow, DemoTopBar, demoGhostBtn, demoListBtn } from "@/components/design/demo-kit";
import { ColumnsButton, useColumnPrefs, type ColumnDef } from "@/components/design/table-tools";
import { SearchFilters, optionsOf, useFilterLevel } from "@/components/filters/search-filters-modal";
import { roleBreakdown } from "@/components/layout/top-bar-tools";
import { useErpScope } from "@/lib/hooks/use-erp-scope";

type PurchaseModuleType = "purchase" | "stock";

type PurchaseOrderRow = {
  id: string;
  purchase_order_no?: string | null;
  purchase_contract_no?: string | null;
  currency_code?: string | null;
  exchange_rate?: number | null;
  order_total?: number | null;
  advance_paid?: number | null;
  remaining_paid?: number | null;
  credit_amount?: number | null;
  remaining_due?: number | null;
  payment_status?: string | null;
  status?: string | null;
  ledger_posting_status?: string | null;
  created_at?: string | null;
  form_data?: any;
  super_admin_serial_number?: string | null;
  country_transaction_serial_number?: string | null;
  branch_transaction_serial_number?: string | null;
};

type OrdersPayload = {
  ok?: boolean;
  data?: { orders?: PurchaseOrderRow[] };
  orders?: PurchaseOrderRow[];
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

function form(row: PurchaseOrderRow) {
  return row.form_data?.form || {};
}

function workflow(row: PurchaseOrderRow) {
  return row.form_data?.workflow || {};
}

function goods(row: PurchaseOrderRow) {
  const entries = row.form_data?.goodsEntries;
  return Array.isArray(entries) ? entries : [];
}

function country(row: PurchaseOrderRow) {
  const f = form(row);
  return String(f.branchCountry || f.countryName || f.loadingCountry || f.originCountry || f.destinationCountry || "Unassigned Country");
}

function branch(row: PurchaseOrderRow) {
  const f = form(row);
  return String(f.branchName || f.purchaseAccountBranch || f.salesAccountBranch || "—");
}

function currency(row: PurchaseOrderRow) {
  const f = form(row);
  const explicit = String(f.purchaseCurrency || f.baseCurrency || row.currency_code || f.currency || "").trim().toUpperCase();
  if (explicit) return explicit;
  return countryCurrency[country(row).toLowerCase()] || "USD";
}

function poNumber(row: PurchaseOrderRow) {
  return row.purchase_order_no || form(row).purchaseOrderNo || form(row).bookingNo || "-";
}

function soNumber(row: PurchaseOrderRow) {
  return form(row).salesOrderNo || form(row).billNo || row.purchase_contract_no || "-";
}

function supplier(row: PurchaseOrderRow) {
  const f = form(row);
  return f.purchaseAccountName || f.supplierName || f.salesAccountName || "-";
}

function product(row: PurchaseOrderRow) {
  const entries = goods(row);
  return entries.map((item: any) => item.goodsName).filter(Boolean).join(", ") || form(row).goodsName || "-";
}

function quantity(row: PurchaseOrderRow) {
  const entries = goods(row);
  if (entries.length) return entries.reduce((sum: number, item: any) => sum + Number(item.qtyNo || 0), 0);
  return Number(form(row).qtyNo || 0);
}

function weight(row: PurchaseOrderRow) {
  const entries = goods(row);
  if (entries.length) return entries.reduce((sum: number, item: any) => sum + Number(item.netWeight || item.grossWeight || 0), 0);
  return Number(form(row).netWeight || form(row).grossWeight || 0);
}

function containers(row: PurchaseOrderRow) {
  return Number(form(row).containersCount || form(row).containerCount || form(row).totalContainers || 0);
}

function amount(row: PurchaseOrderRow) {
  const entries = goods(row);
  const total = Number(row.order_total || row.form_data?.totals?.grandFinal || form(row).grandFinal || form(row).totalAmount || 0);
  if (total > 0) return total;
  return entries.reduce((sum: number, item: any) => sum + Number(item.finalAmount || item.localAmount || item.totalAmount || 0), 0);
}

function advance(row: PurchaseOrderRow) {
  return Number(row.advance_paid || form(row).advanceAmount || 0);
}

function subsequentPaid(row: PurchaseOrderRow) {
  return Number(row.remaining_paid || 0) + Number(row.credit_amount || 0);
}

function totalPaid(row: PurchaseOrderRow) {
  return advance(row) + subsequentPaid(row);
}

function remaining(row: PurchaseOrderRow) {
  const total = amount(row);
  const paid = totalPaid(row);
  if (paid >= total && total > 0) return 0;
  if (row.remaining_due !== null && row.remaining_due !== undefined) {
    const explicit = Number(row.remaining_due);
    if (explicit <= 0.005) return 0;
    return explicit;
  }
  return Math.max(0, total - paid);
}

function paymentIndicator(row: PurchaseOrderRow) {
  const total = amount(row);
  const paid = totalPaid(row);
  const rem = remaining(row);
  const f = form(row);
  const paymentType = String(f.paymentType || f.paymentCondition || (row as any).payment_mode || "").toLowerCase();
  const isCredit = paymentType.includes("credit");

  if (rem <= 0.005 && (paid > 0 || total > 0)) {
    return {
      statusText: "Fully Paid",
      tone: "black" as const,
      isFullyPaid: true,
      remaining: 0,
      badgeClass: "border border-slate-900 bg-slate-950 text-white font-black shadow-sm",
      textClass: "text-slate-900 dark:text-white font-black",
      fullLabel: "Fully Paid"
    };
  }

  let statusText = "Unpaid";
  if (isCredit) {
    statusText = paid > 0 ? "Credit Outstanding" : "Credit Outstanding";
  } else if (paid > 0) {
    statusText = "Partially Paid";
  }

  return {
    statusText,
    tone: "red" as const,
    isFullyPaid: false,
    remaining: rem,
    badgeClass: "border border-rose-300 bg-rose-50 text-rose-700 font-black shadow-sm dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300",
    textClass: "text-rose-600 dark:text-rose-400 font-bold",
    fullLabel: `${statusText} (Due: ${rem.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })})`
  };
}

function transferIndicator(row: PurchaseOrderRow) {
  const f = form(row);
  const w = workflow(row);
  const isTransferred =
    String(row.ledger_posting_status || "").toLowerCase().includes("post") ||
    String(row.status || "").toLowerCase() === "transferred" ||
    String(w.transferStatus || "").toLowerCase() === "transferred" ||
    Boolean(f.transferAudit || f.roznamchaEntryId);

  const transferDate = f.transferAudit?.transferDate || w.transferredAt || null;
  const transferRef = f.transferAudit?.referenceNo || w.referenceNo || null;

  if (isTransferred) {
    return {
      isTransferred: true,
      statusText: "Transferred",
      badgeClass: "border border-slate-900 bg-slate-950 text-white font-black shadow-sm",
      textClass: "text-slate-900 dark:text-white font-black",
      transferDate,
      transferRef
    };
  }

  return {
    isTransferred: false,
    statusText: "Not Transferred",
    badgeClass: "border border-rose-300 bg-rose-50 text-rose-700 font-black shadow-sm dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300",
    textClass: "text-rose-600 dark:text-rose-400 font-bold",
    transferDate: null,
    transferRef: null
  };
}

function isConfirmedBooking(row: PurchaseOrderRow): boolean {
  const f = form(row);
  const w = workflow(row);
  const paymentType = String(f.paymentType || f.paymentCondition || (row as any).payment_mode || "").toLowerCase();
  const isAdvance = paymentType.includes("advance") || paymentType.includes("endorsement");
  const advancePaid = Number(row.advance_paid || 0);

  // Requirement 5: For advance-payment bookings, before the required advance payment is successfully recorded,
  // it must NOT appear as eligible in Loading Booking or Confirmed Booking.
  if (isAdvance && advancePaid <= 0.005) {
    return false;
  }

  const ledgerPosted = String(row.ledger_posting_status || "").toLowerCase().includes("post");
  const hasPayment = advancePaid > 0 || Number(row.remaining_paid || 0) > 0 || Number(row.credit_amount || 0) > 0;
  const payStatus = String(row.payment_status || "").toLowerCase();
  const isPaidOrPartial = payStatus === "completed" || payStatus === "partial" || payStatus === "paid";

  if (ledgerPosted || hasPayment || isPaidOrPartial) return true;

  const s = String(
    w.confirmationStatus ||
    f.salesStatus ||
    f.confirmationStatus ||
    f.status ||
    row.status ||
    f.lifecycleStatus ||
    ""
  ).toLowerCase();

  if (s === "draft" || s === "pending") return false;

  return (
    s.includes("confirm") ||
    s.includes("accept") ||
    s.includes("posted") ||
    s.includes("complete") ||
    s.includes("loaded") ||
    s.includes("transit") ||
    s.includes("received") ||
    s.includes("transfer")
  );
}

function status(row: PurchaseOrderRow) {
  return String(workflow(row).stockStatus || workflow(row).inventoryStatus || workflow(row).stockStage || form(row).lifecycleStatus || row.payment_status || row.ledger_posting_status || form(row).status || "Pending");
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
  if (s.includes("confirm") || s.includes("paid") || s.includes("posted") || s.includes("complete")) return "border-emerald-200 bg-emerald-50 text-emerald-700";
  if (s.includes("loading") || s.includes("transit")) return "border-blue-200 bg-blue-50 text-blue-700";
  if (s.includes("partial") || s.includes("pending")) return "border-amber-200 bg-amber-50 text-amber-700";
  return "border-slate-200 bg-slate-50 text-slate-700";
}

function normalizeStageKey(value: unknown) {
  const normalized = String(value ?? "").trim().toLowerCase();
  if (!normalized) return "";
  if (normalized.includes("booking")) return "booking";
  if (normalized.includes("remain") || normalized.includes("loading") || normalized.includes("loaded") || normalized.includes("confirmed") || normalized.includes("partial")) return "remaining";
  if (normalized.includes("land")) return "land";
  if (normalized.includes("in transit") || normalized.includes("in-transit") || normalized.includes("transit")) return "in-transit";
  if (normalized.includes("warehouse")) return "warehouse";
  if (normalized.includes("re-export") || normalized.includes("re export") || normalized.includes("reexport")) return "re-export";
  if (normalized.includes("local sale") || normalized.includes("delivered")) return "local-sale";
  if (normalized.includes("export")) return "export";
  if (normalized.includes("journal")) return "journal";
  return normalized.replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

function titleToStageKey(title: string) {
  const normalized = title.toLowerCase();
  if (normalized.includes("journal")) return "journal";
  if (normalized.includes("booking")) return "booking";
  if (normalized.includes("remaining")) return "remaining";
  if (normalized.includes("land")) return "land";
  if (normalized.includes("in transit")) return "in-transit";
  if (normalized.includes("warehouse")) return "warehouse";
  if (normalized.includes("re-export")) return "re-export";
  if (normalized.includes("local sale") || normalized.includes("delivered")) return "local-sale";
  if (normalized.includes("export")) return "export";
  return "";
}

function stageMatches(row: PurchaseOrderRow, title: string, type: PurchaseModuleType) {
  const tLow = title.toLowerCase();
  if (tLow.includes("confirm")) {
    return isConfirmedBooking(row);
  }
  const haystack = `${status(row)} ${form(row).currentStep || ""} ${form(row).nextStep || ""} ${form(row).containerStatus || ""} ${form(row).inventoryStatus || ""} ${workflow(row).stockStage || ""}`.toLowerCase();
  if (type === "stock") {
    const expected = titleToStageKey(title);
    if (!expected || expected === "journal") return true;
    const actual = normalizeStageKey(workflow(row).stockStage || workflow(row).inventoryStatus || workflow(row).lifecycleStatus || form(row).currentStep || form(row).nextStep || form(row).inventoryStatus || row.payment_status || row.ledger_posting_status);
    if (actual === expected) return true;
    if (expected === "remaining" && (actual === "confirmed" || actual === "loaded")) return true;
    if (expected === "land" && actual === "import") return true;
    if (expected === "local-sale" && actual === "delivered") return true;
    if (expected === "re-export" && actual === "export") return true;
    return false;
  }
  if (tLow.includes("tracking")) return true;
  if (tLow.includes("finalized")) return haystack.includes("final") || haystack.includes("complete") || haystack.includes("closed");
  if (tLow.includes("loading")) return haystack.includes("loading") || haystack.includes("container");
  return true;
}

function exportCsv(rows: PurchaseOrderRow[], title: string) {
  const headers = ["PO Number", "SO/Bill", "Date", "Country", "Branch", "Supplier", "Goods", "Quantity", "Weight", "Containers", "Currency", "Amount", "Advance", "Remaining", "Status"];
  const csv = [
    headers.join(","),
    ...rows.map((row) => [
      poNumber(row), soNumber(row), date(row.created_at), country(row), branch(row), supplier(row), product(row), String(quantity(row)), String(weight(row)), String(containers(row)), currency(row), String(amount(row)), String(advance(row)), String(remaining(row)), status(row)
    ].map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(","))
  ].join("\n");
  const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `${title.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "purchase-report"}.csv`;
  anchor.click();
  URL.revokeObjectURL(url);
}

export function PurchaseModuleWorkspace({
  title,
  displayTitle,
  description,
  type = "purchase"
}: {
  /** Internal English key used for stage matching (titleToStageKey/stageMatches) -- never shown to the user. */
  title: string;
  /** Translated label actually shown on screen and in the print title. Falls back to `title`. */
  displayTitle?: string;
  description: string;
  type?: PurchaseModuleType;
}) {
  const lang = useActiveLanguage();
  const isRtl = ["ur", "ar", "fa", "ps"].includes(lang);
  const [orders, setOrders] = useState<PurchaseOrderRow[]>([]);
  const [query, setQuery] = useState("");
  const [countryFilter, setCountryFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [branchFilter, setBranchFilter] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [actionsOpen, setActionsOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reportNow, setReportNow] = useState<{ date: string; time: string } | null>(null);

  async function loadOrders() {
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`/api/erp/purchases/orders?limit=300&lang=${encodeURIComponent(lang || "en")}`, { cache: "no-store" });
      const body = (await response.json().catch(() => ({}))) as OrdersPayload;
      if (!response.ok || body.ok === false) {
        const message = typeof body.error === "string" ? body.error : body.error?.message;
        throw new Error(message || t(lang, "purchase.pmw_err_load_failed", "Purchase records could not be loaded."));
      }
      let rows: PurchaseOrderRow[] = [];
      if (Array.isArray(body?.data)) {
        rows = body.data;
      } else if (Array.isArray(body?.data?.orders)) {
        rows = body.data.orders;
      } else if (Array.isArray(body?.orders)) {
        rows = body.orders;
      }
      setOrders(rows);
    } catch (err) {
      setOrders([]);
      setError(err instanceof Error ? err.message : t(lang, "purchase.pmw_err_load_failed", "Purchase records could not be loaded."));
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lang]);

  const stageRows = useMemo(() => orders.filter((row) => stageMatches(row, title, type)), [orders, title, type]);
  const countries = useMemo(() => Array.from(new Set(stageRows.map(country))).sort(), [stageRows]);
  const statuses = useMemo(() => Array.from(new Set(stageRows.map(status))).sort(), [stageRows]);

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
      return [poNumber(row), soNumber(row), supplier(row), product(row), branch(row), country(row), status(row)]
        .some((value) => String(value).toLowerCase().includes(q));
    });
  }, [countryFilter, branchFilter, query, stageRows, statusFilter, dateFrom, dateTo]);

  // owner 25-Dec-2026: the Finalized Purchase Orders page shows its Bill Total card as one compact row per country · currency
  const compactTotals = title === "Finalized Purchase Orders";
  const countryCards = useMemo(() => {
    const map = new Map<string, { country: string; totalOrders: number; currencies: Map<string, { currency: string; count: number; invoice: number; advance: number; totalPaid: number; remaining: number }> }>();
    rows.forEach((row) => {
      const cntry = country(row) || "Unknown Country";
      const curr = currency(row) || "USD";
      
      if (!map.has(cntry)) {
        map.set(cntry, { country: cntry, totalOrders: 0, currencies: new Map() });
      }
      
      const countryData = map.get(cntry)!;
      countryData.totalOrders += 1;
      
      if (!countryData.currencies.has(curr)) {
        countryData.currencies.set(curr, { currency: curr, count: 0, invoice: 0, advance: 0, totalPaid: 0, remaining: 0 });
      }
      
      const currData = countryData.currencies.get(curr)!;
      currData.count += 1;
      currData.invoice += amount(row);
      currData.advance += advance(row);
      currData.totalPaid += totalPaid(row);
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

  const erpScope = useErpScope();
  const filterLevel = useFilterLevel();
  const rb = roleBreakdown(lang, erpScope, rows, { country: (r) => country(r), branch: (r) => branch(r), user: (r) => String((r as Record<string, unknown>).created_by_name ?? form(r).userName ?? form(r).createdByName ?? "") });
  const colDefs: ColumnDef[] = [
    { key: "po", label: t(lang, "purchase.pmw_col_po_number", "Booking No") },
    { key: "ssn", label: t(lang, "purchase.pmw_col_super_sn", "Super S/N") },
    { key: "bill", label: t(lang, "purchase.pmw_col_bill_date", "Bill / Invoice No & Date") },
    { key: "branch", label: t(lang, "purchase.pmw_col_branch_cty", "Branch & Country") },
    { key: "account", label: t(lang, "purchase.pmw_col_pur_acct", "Relevant Account") },
    { key: "goods", label: t(lang, "purchase.pmw_col_goods_brand", "Goods & Brand") },
    { key: "wtqty", label: t(lang, "purchase.pmw_col_wt_qty", "Weights & Qty") },
    { key: "total", label: translateHeader(lang, "Bill Total") },
    { key: "advance", label: translateHeader(lang, "Advance Paid") },
    { key: "paid", label: translateHeader(lang, "Total Paid") },
    { key: "due", label: translateHeader(lang, "Remaining Due") },
    { key: "transfer", label: translateHeader(lang, "Transfer Status") },
    { key: "paystatus", label: translateHeader(lang, "Bill Payment Status") },
    { key: "status", label: t(lang, "common.status", "Operational Status") },
    { key: "actions", label: t(lang, "common.actions", "Action"), locked: true },
  ];
  const cols = useColumnPrefs(`pmw:${title}`, colDefs);

  return (
    <div dir={isRtl ? "rtl" : "ltr"} className="w-full space-y-3 px-2 py-2 sm:px-4">
      <DemoTopBar
        title={displayTitle || title}
        icon={<PackageCheck />}
        chips={[t(lang, "purchase.pmw_spreadsheet_dashboard", "Spreadsheet Dashboard")]}
        search={query}
        onSearch={setQuery}
        searchPlaceholder={t(lang, "purchase.pmw_search_placeholder", "Search PO, Supplier...")}
        below={
          <div className="flex w-full flex-col gap-2">
            <p className="m-0 text-[11px] font-medium text-indigo-100">{description}</p>
          </div>
        }
      >
            <SearchFilters testId="pmw-filters" level={filterLevel}
              activeCount={[countryFilter, branchFilter, statusFilter, query, dateFrom || dateTo].filter(Boolean).length}
              country={countryFilter} onCountryChange={(v) => { setCountryFilter(v); setBranchFilter(""); }} countryOptions={countries.map((c) => ({ label: c, value: c }))}
              branch={branchFilter} onBranchChange={setBranchFilter} branchOptions={optionsOf(stageRows.filter((r) => !countryFilter || country(r) === countryFilter), branch)}
              status={statusFilter} onStatusChange={setStatusFilter}
              statuses={[{ value: "", label: t(lang, "common.all_statuses", "All Statuses"), tone: "slate" as const }, ...statuses.map((x) => ({ value: x, label: x, tone: "blue" as const }))]}
              dateRange={{ from: dateFrom, to: dateTo }} onDateRangeChange={(a, b) => { setDateFrom(a); setDateTo(b); }}
              searchQuery={query} onSearchQueryChange={setQuery} searchPlaceholder={t(lang, "purchase.pmw_search_placeholder", "Search PO, Supplier...")}
              onReset={() => { setQuery(""); setCountryFilter(""); setBranchFilter(""); setStatusFilter(""); setDateFrom(""); setDateTo(""); }}
              saveKey={`erp_filter_preset:pmw:${title}`} preset={{ countryFilter, branchFilter, statusFilter, dateFrom, dateTo, query }} />
            <PageStripActions testId="pmw-strip-actions">
            <button type="button" className={demoGhostBtn} onClick={() => { setQuery(""); setCountryFilter(""); setBranchFilter(""); setStatusFilter(""); void loadOrders(); }}>
              <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} /> {t(lang, "purchase.pmw_reset_refresh", "Reset & Refresh")}
            </button>
            <JournalPrintButton
              title={displayTitle || title}
              subtitle={description}
              columns={[
                { key: "poNumber", label: t(lang, "purchase.pmw_col_po_number", "Booking No") },
                { key: "soNumber", label: t(lang, "purchase.pmw_col_so_bill", "Bill / Invoice No") },
                { key: "createdAt", label: t(lang, "common.date", "Date"), format: "date" },
                { key: "supplier", label: t(lang, "common.supplier", "Account Name") },
                { key: "country", label: t(lang, "purchase.pmw_col_country", "Country") },
                { key: "branch", label: t(lang, "common.branch", "Branch") },
                { key: "goods", label: t(lang, "purchase.pmw_col_goods", "Goods") },
                { key: "quantity", label: t(lang, "purchase.pmw_col_quantity", "Quantity"), align: "right", format: "number" },
                { key: "weight", label: t(lang, "purchase.pmw_col_net_weight", "Net Weight"), align: "right", format: "number" },
                { key: "currency", label: t(lang, "purchase.pmw_col_currency", "Currency") },
                { key: "amount", label: t(lang, "purchase.pmw_col_amount", "Bill Total"), align: "right", format: "currency" },
                { key: "advance", label: t(lang, "purchase.pmw_col_advance_paid", "Advance Paid"), align: "right", format: "currency" },
                { key: "totalPaid", label: "Total Paid", align: "right", format: "currency" },
                { key: "remaining", label: t(lang, "purchase.pmw_col_remaining", "Remaining Amount"), align: "right", format: "currency" },
                { key: "paymentStatus", label: "Payment Status" },
                { key: "status", label: t(lang, "common.status", "Operational Status"), format: "status" }
              ]}
              rows={rows.map((r) => ({
                poNumber: poNumber(r),
                soNumber: soNumber(r),
                createdAt: r.created_at,
                supplier: supplier(r),
                country: country(r),
                branch: branch(r),
                goods: product(r),
                quantity: quantity(r),
                weight: weight(r),
                currency: currency(r),
                amount: amount(r),
                advance: advance(r),
                totalPaid: totalPaid(r),
                remaining: remaining(r),
                paymentStatus: paymentIndicator(r).fullLabel,
                status: status(r)
              }))}
              filters={[
                ...(countryFilter ? [{ label: t(lang, "purchase.pmw_col_country", "Country"), value: countryFilter }] : []),
                ...(statusFilter ? [{ label: t(lang, "common.status", "Status"), value: statusFilter }] : [])
              ]}
              summary={{
                TotalOrders: totals.orders,
                TotalQuantity: totals.quantity,
                TotalContainers: totals.containers,
                TotalWeightKg: totals.weight
              }}
              size="sm"
              className={demoGhostBtn}
            />
            </PageStripActions>
            <span className="hidden h-8 items-center gap-1 rounded-[9px] border border-white/30 px-2 text-[11px] font-bold text-white lg:inline-flex"><CalendarDays className="h-3.5 w-3.5" /> {reportNow ? `${reportNow.date}, ${reportNow.time}` : "-"}</span>
            <PageStripActions>
            <div className="relative">
              <button type="button" className={demoGhostBtn} onClick={() => setActionsOpen((value) => !value)} aria-label={t(lang, "common.actions", "Actions")}><MoreVertical className="h-4 w-4" /></button>
              {actionsOpen ? (
                <div className="absolute end-0 z-20 mt-1 w-44 rounded-xl border bg-popover p-1 text-xs text-foreground shadow-xl">
                  <button className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left font-semibold hover:bg-muted" onClick={() => exportCsv(rows, title)}><FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" /> {t(lang, "purchase.pmw_export_excel", "Export Excel")}</button>
                  <button
                    className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left font-semibold hover:bg-muted"
                    onClick={() => {
                      const mappedRows = rows.map((r) => {
                        const f = form(r);
                        const g = goods(r);
                        const firstGood = g[0] || {};
                        const purchAmt = amount(r);
                        const adv = advance(r);
                        const totPaid = totalPaid(r);
                        const rem = remaining(r);
                        const curr = currency(r);
                        const exRate = Number(r.exchange_rate || f.exchangeRate || 1);
                        return {
                          id: r.id,
                          poNumber: poNumber(r),
                          soNumber: soNumber(r),
                          country: country(r),
                          branch: branch(r),
                          supplier: supplier(r),
                          purchaseAccount: f.purchaseAccountName || supplier(r),
                          salesAccount: f.salesAccountName || "SALES ACCOUNT",
                          goods: product(r),
                          contractQty: quantity(r),
                          grossWeight: weight(r),
                          netWeight: weight(r),
                          purchaseRate: Number(firstGood.coursePrice || f.purchaseRate || 0),
                          totalPurchaseFc: purchAmt,
                          advanceFc: adv,
                          totalPaidFc: totPaid,
                          remainingFc: rem,
                          currencyFc: curr,
                          exchangeRate: exRate,
                          finalAmountLc: purchAmt * exRate,
                          finalAdvanceLc: adv * exRate,
                          finalRemainingLc: rem * exRate,
                          currencyLc: "AED",
                          paymentStatusText: paymentIndicator(r).fullLabel,
                          status: status(r),
                          createdAt: r.created_at || ""
                        };
                      });
                      openFinalizedPOPrintReport({
                        rows: mappedRows,
                        companyInfo: {
                          name: "DIGITAL DOCK ERP",
                          branch: rows[0] ? branch(rows[0]) : "ALL BRANCHES",
                          printedBy: ""
                        }
                      });
                    }}
                  >
                    <Printer className="h-3.5 w-3.5 text-blue-600" /> {t(lang, "purchase.pmw_print_pdf", "Print / PDF")}
                  </button>
                  <button className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left font-semibold hover:bg-muted" onClick={() => exportCsv(rows, title)}><Download className="h-3.5 w-3.5 text-slate-600" /> {t(lang, "purchase.pmw_download_csv", "Download CSV")}</button>
                </div>
              ) : null}
            </div>
            </PageStripActions>
      </DemoTopBar>

      {/* Three page cards: 1 · Quantity / Items report · 2 · payments per country & currency · 3 · role card (branch, user, date, time + role-wise rows) */}
      <DemoCards>
        <DemoCard
          title={t(lang, "purchase.pmw_quantity_items_report", "Quantity / Items Report")}
          sub={t(lang, "purchase.pmw_quantity_report_subtitle", "Containers, quantity, weight, and workflow totals.")}
          icon={<PackageCheck />}
          color={DEMO_CARD_COLORS[0]}
          right={<Button type="button" variant="outline" size="sm" className="h-8">{t(lang, "purchase.pmw_view_full_report", "View Full Report")}</Button>}
        >
          <DemoTileRow cols={2}>
            <DemoTile color={DEMO_CARD_COLORS[0]} label={t(lang, "purchase.pmw_purchase_orders", "Purchase Orders")} value={totals.orders.toLocaleString()} />
            <DemoTile color={DEMO_CARD_COLORS[1]} label={t(lang, "purchase.pmw_total_quantity", "Total Quantity")} value={totals.quantity.toLocaleString()} />
          </DemoTileRow>
          <DemoTileRow cols={2} flushTop>
            <DemoTile color={DEMO_CARD_COLORS[2]} label={t(lang, "purchase.pmw_total_containers", "Total Containers")} value={totals.containers.toLocaleString()} />
            <DemoTile color={DEMO_CARD_COLORS[3]} label={t(lang, "purchase.pmw_total_weight", "Total Weight")} value={`${totals.weight.toLocaleString()} KG`} />
          </DemoTileRow>
        </DemoCard>
        <DemoCard title={t(lang, "purchase.pmw_total_purchase", "Bill Total")} sub={`${translateHeader(lang, "Advance Paid")} · ${translateHeader(lang, "Total Paid")} · ${translateHeader(lang, "Remaining Due")}`} icon={<FileSpreadsheet />} color={DEMO_CARD_COLORS[1]}>
          {countryCards.length && compactTotals ? (
            /* Finalized Purchase Orders (owner 25-Dec-2026): one compact row per country · currency, so the card is as small as the other two */
            <div data-testid="pmw-total-rows" className="-mx-1 max-h-[208px] overflow-auto">
              <table data-no-cards className="!table w-full border-collapse text-[12px] tabular-nums">
                <thead className="sticky top-0 z-[1] bg-white dark:bg-slate-900">
                  <tr className="border-b border-slate-200 text-[11px] font-bold leading-tight text-slate-500 dark:border-slate-700">
                    <th scope="col" className="px-[3px] py-1 !text-end">{t(lang, "purchase.pmw_total_purchase", "Bill Total")}</th>
                    <th scope="col" className="px-[3px] py-1 !text-end text-emerald-700">{t(lang, "purchase.pmw_advance", "Advance Paid")}</th>
                    <th scope="col" className="px-[3px] py-1 !text-end text-blue-700">{translateHeader(lang, "Total Paid")}</th>
                    <th scope="col" className="px-[3px] py-1 !text-end text-rose-700">{translateHeader(lang, "Remaining Due")}</th>
                  </tr>
                </thead>
                <tbody>
                  {countryCards.flatMap((countryCard) => countryCard.currencies.map((curr) => {
                    const isPaid = curr.remaining <= 0.005;
                    const n = (v: number) => Number(v || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
                    return (
                      <Fragment key={`${countryCard.country}-${curr.currency}`}>
                        <tr className="bg-slate-50 dark:bg-slate-800/60">
                          <th scope="rowgroup" colSpan={4} className="break-words px-[3px] pb-0.5 pt-1 text-start text-[11px] font-bold leading-tight text-slate-700 dark:text-slate-200">{countryCard.country} · {curr.currency} <span className="font-medium text-slate-500">· {curr.count} POs</span></th>
                        </tr>
                        <tr className="border-b border-slate-100 last:border-b-0 dark:border-slate-800">
                          <td className="whitespace-nowrap px-[3px] py-1 text-end font-medium text-slate-800 dark:text-slate-100">{n(curr.invoice)}</td>
                          <td className="whitespace-nowrap px-[3px] py-1 text-end font-medium text-emerald-700">{n(curr.advance)}</td>
                          <td className="whitespace-nowrap px-[3px] py-1 text-end font-medium text-blue-700">{n(curr.totalPaid)}</td>
                          <td title={translateHeader(lang, isPaid ? "Fully Paid" : "Remaining Due")} className={`whitespace-nowrap px-[3px] py-1 text-end font-bold ${isPaid ? "text-slate-700 dark:text-slate-200" : "text-rose-700"}`}>{n(curr.remaining)}</td>
                        </tr>
                      </Fragment>
                    );
                  }))}
                </tbody>
              </table>
            </div>
          ) : countryCards.length ? countryCards.map((countryCard) => countryCard.currencies.map((curr) => {
            const isPaid = curr.remaining <= 0.005;
            return (
              <div key={`${countryCard.country}-${curr.currency}`} className="mb-2 last:mb-0">
                <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2 text-[11px] font-black uppercase text-slate-500">
                  <span>{countryCard.country} · {curr.currency}</span>
                  <span className="font-semibold normal-case text-slate-400">{curr.count} POs</span>
                </div>
                <DemoTileRow cols={2}>
                  <DemoTile color="#334155" label={t(lang, "purchase.pmw_total_purchase", "Bill Total")} value={<span className="text-[15px] xl:text-[17px]">{money(curr.invoice, curr.currency)}</span>} />
                  <DemoTile color="#059669" label={t(lang, "purchase.pmw_advance", "Advance Paid")} value={<span className="text-[15px] xl:text-[17px]">{money(curr.advance, curr.currency)}</span>} />
                </DemoTileRow>
                <DemoTileRow cols={2} flushTop>
                  <DemoTile color="#2563eb" label={translateHeader(lang, "Total Paid")} value={<span className="text-[15px] xl:text-[17px]">{money(curr.totalPaid, curr.currency)}</span>} />
                  <DemoTile color={isPaid ? "#0f172a" : "#e11d48"} label={translateHeader(lang, isPaid ? "Fully Paid" : "Remaining Due")} value={<span className="text-[15px] xl:text-[17px]">{money(curr.remaining, curr.currency)}</span>} />
                </DemoTileRow>
              </div>
            );
          })) : (
            <div className="py-4 text-center">
              <p className="text-xs font-extrabold uppercase text-slate-700 dark:text-slate-200">{t(lang, "purchase.pmw_no_dashboard_records", "No purchase records found for this dashboard scope.")}</p>
            </div>
          )}
        </DemoCard>
        <DemoCard title={rb.title} sub={rb.sub} icon={<PackageCheck />} color={DEMO_CARD_COLORS[2]}>
          <DemoRows rows={[
            [t(lang, "purchase.pmw_branch_name_label", "Branch Name:"), rows[0] ? branch(rows[0]) : t(lang, "common.all_branches", "All Branches")],
            [t(lang, "purchase.pmw_user_name_label", "User Name:"), erpScope.userName || t(lang, "purchase.pmw_super_admin", "Super Admin")],
            [`${t(lang, "common.date", "Date")} · ${t(lang, "common.time", "Time")}`, <span key="dt" dir="ltr">{reportNow ? `${reportNow.date} · ${reportNow.time}` : "-"}</span>],
            ...rb.rows.map(([k, v]) => [k, v] as [string, number]),
          ]} />
        </DemoCard>
      </DemoCards>

      <DemoTablePanel>
        <DemoListBar title={t(lang, "purchase.pmw_purchase_orders", "Purchase Orders")} suffix={t(lang, "purchase.pmw_spreadsheet_report_subtitle", "Spreadsheet report for this purchase workflow stage")} count={rows.length}>
          <ColumnsButton prefs={cols} testId="pmw-columns" buttonClassName={demoListBtn} />
        </DemoListBar>
        {error ? <div className="m-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">{error}</div> : null}
        <div className="overflow-auto">
          <table className="w-max min-w-full border-collapse text-[12.5px] [&_td]:whitespace-nowrap [&_th]:whitespace-nowrap">
            <thead className="sticky top-0 z-10 bg-slate-50 text-[11px] uppercase tracking-wide text-slate-600 dark:bg-slate-900/60 dark:text-slate-400">
              <tr>
                {colDefs.filter((c) => cols.isOn(c.key)).map((c) => (
                  <Th key={c.key} className="border-b px-3 py-3 text-start font-black">{c.label}</Th>
                ))}
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={cols.shownCount} className="px-3 py-8 text-center text-muted-foreground">{t(lang, "purchase.pmw_loading", "Loading purchase records...")}</td></tr>
              ) : rows.length ? rows.map((row) => {
                const ti = transferIndicator(row);
                const pi = paymentIndicator(row);
                const rem = remaining(row);
                const curr = currency(row);
                return (
                  <tr key={row.id} className="border-b hover:bg-muted/40">
                    {cols.isOn("po") && <td className="px-3 py-3 font-mono font-black text-primary">{poNumber(row)}</td>}
                    {cols.isOn("ssn") && <td className="px-3 py-3 font-mono text-[11px] font-bold text-teal-600 dark:text-teal-400">{row.super_admin_serial_number || "-"}</td>}
                    {cols.isOn("bill") && <td className="px-3 py-3"><b>{soNumber(row)}</b><br /><span className="text-muted-foreground">{date(row.created_at)}</span></td>}
                    {cols.isOn("branch") && <td className="px-3 py-3"><b>{branch(row)}</b><br /><span className="text-muted-foreground">{country(row)}</span></td>}
                    {cols.isOn("account") && <td className="px-3 py-3"><b>{form(row).purchaseAccountName || supplier(row)}</b><br /><span className="text-muted-foreground">{form(row).purchaseAccountNo || "-"}</span></td>}
                    {cols.isOn("goods") && <td className="px-3 py-3"><b>{product(row)}</b><br /><span className="text-muted-foreground">{goods(row)[0]?.brand || "-"}</span></td>}
                    {cols.isOn("wtqty") && <td className="px-3 py-3"><span className="whitespace-nowrap">{t(lang, "purchase.pmw_qty_label", "Qty:")} <b dir="ltr">{quantity(row).toLocaleString()}</b> <span className="text-slate-300">·</span> {t(lang, "purchase.pmw_net_label", "Net:")} <b dir="ltr">{weight(row).toLocaleString()} KG</b></span></td>}
                    {cols.isOn("total") && <td className="px-3 py-3 font-bold text-foreground"><b>{money(amount(row), curr)}</b><br /><span className="text-[11px] text-muted-foreground">{t(lang, "purchase.pmw_rate_label", "Rate:")} {Number(row.exchange_rate || form(row).exchangeRate || 1)}</span></td>}
                    {cols.isOn("advance") && <td className="px-3 py-3 font-semibold text-emerald-700 dark:text-emerald-400">{money(advance(row), curr)}</td>}
                    {cols.isOn("paid") && <td className="px-3 py-3 font-bold text-slate-800 dark:text-slate-200">{money(totalPaid(row), curr)}</td>}
                    {cols.isOn("due") && <td className={cn("px-3 py-3 font-black", pi.isFullyPaid ? "text-slate-900 dark:text-white" : "text-rose-600 dark:text-rose-400")}>
                      {money(rem, curr)}
                    </td>}
                    {cols.isOn("transfer") && <td className="px-3 py-3">
                      <div className="flex flex-col gap-0.5 items-start">
                        <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-black uppercase tracking-wider", ti.badgeClass)}>
                          <span className={cn("h-1.5 w-1.5 rounded-full", ti.isTransferred ? "bg-white" : "bg-rose-500 animate-pulse")} />
                          {ti.statusText}
                        </span>
                        {ti.isTransferred && ti.transferDate && (
                          <span className="text-[11px] text-muted-foreground font-mono">
                            {date(ti.transferDate)}
                          </span>
                        )}
                      </div>
                    </td>}
                    {cols.isOn("paystatus") && <td className="px-3 py-3">
                      <div className="flex flex-col gap-0.5 items-start">
                        <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-black uppercase tracking-wider", pi.badgeClass)}>
                          <span className={cn("h-1.5 w-1.5 rounded-full", pi.isFullyPaid ? "bg-white" : "bg-rose-500 animate-pulse")} />
                          {pi.statusText}
                        </span>
                        {!pi.isFullyPaid && (
                          <span className="text-[11px] font-bold text-rose-600 dark:text-rose-400">
                            Due: {money(rem, curr)}
                          </span>
                        )}
                      </div>
                    </td>}
                    {cols.isOn("status") && <td className="px-3 py-3"><span className={cn("inline-flex rounded-full border px-2 py-0.5 text-[11px] font-bold", statusClass(status(row)))}>{status(row)}</span></td>}
                    {cols.isOn("actions") && <td className="px-3 py-3"><Button type="button" variant="outline" size="icon" className="h-8 w-8" title={t(lang, "common.view", "View")}><Eye className="h-3.5 w-3.5" /></Button></td>}
                  </tr>
                );
              }) : (
                <tr><td colSpan={cols.shownCount} className="px-3 py-8 text-center text-muted-foreground">{t(lang, "purchase.pmw_no_live_records", "No live purchase records found for this stage.")}</td></tr>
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
    <div className="rounded-xl border bg-background p-3 shadow-sm">
      <div className="flex items-center gap-2">
        <div className="grid h-8 w-8 place-items-center rounded-lg bg-primary/10 text-primary"><PackageCheck className="h-4 w-4" /></div>
        <div>
          <div className="text-[11px] font-black uppercase text-muted-foreground">{label}</div>
          <div className="text-sm font-black text-foreground">{value}</div>
        </div>
      </div>
    </div>
  );
}
