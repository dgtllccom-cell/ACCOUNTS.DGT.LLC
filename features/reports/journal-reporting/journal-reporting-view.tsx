"use client";

import { DemoTopBar, demoGhostBtn } from "@/components/design/demo-kit";
import { GmailPagination } from "@/components/ui/gmail-pagination";
import { HoverCellsArea } from "@/components/ui/hover-cells-area";
import { NarrationCell, Stacked, ledgerTd, ledgerTh, narrationHover } from "@/components/ledger/ledger-cells";
import { ContactCell, contactTd, contactTh, entryMessage } from "@/components/ledger/contact-cell";
import type { AccountReach } from "@/lib/accounts/account-contact";
import { narrationLine } from "@/lib/reports/narration";
import { BranchCodeCard } from "@/features/roznamcha/components/branch-code-card";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { apiGet, apiPost, apiPatch, apiFetch } from "@/lib/api/client";
import { openUniversalPrintReport, buildUniversalPrintHtml, type UniversalPrintInput } from "@/lib/reports/universal-print-engine";
import type { ReportContext } from "@/lib/reports/resolve-report-context";
import type { ReportMetaOption } from "@/features/reports/components/universal-report-shell";
import {
  defaultJournalFilters,
  computeDatePreset,
  defaultJournalReportConfig,
  normalizeJournalReportConfig,
  type JournalFilters,
  type JournalReportConfig,
  type JournalColumnKey
} from "./default-config";
import type { JournalChartsData } from "./journal-reporting-charts";
import { JournalReportingCustomize, columnLabel } from "./journal-reporting-customize";
import { BillTypeChip, purchaseBillType } from "@/features/roznamcha/components/bill-type-chip";
import { ErpDatePicker } from "@/components/ui/erp-date-picker";
import { cn } from "@/lib/utils";
import {
  ChevronDown,
  Download,
  Eye,
  Filter,
  Printer,
  RefreshCw,
  SlidersHorizontal,
  ExternalLink,
  Pencil,
  X
} from "lucide-react";
import { Th } from "@/components/ui/translated-th";
import { ReportViewModal } from "@/features/reports/components/report-view-modal";
import { RowActionMenu } from "@/features/reports/components/row-action-menu";

// Mirrors lib/services/journal-report-service.ts's JournalRegisterRow — NOT imported directly
// because that module pulls in withLocalPg/ErpSession (server-only) which must never reach the
// client bundle. Keep this shape in sync with the API route's JSON response.
type JournalRegisterRow = {
  id: string;
  entryId: string;
  sourceTable: "roznamcha" | "ledger_posting";
  date: string;
  journalNo: string | null;
  voucherNo: string | null;
  referenceNo: string | null;
  description: string | null;
  accountId: string | null;
  accountCode: string | null;
  accountNumber: string | null;
  accountName: string | null;
  accountType: string | null;
  accountStatus: string | null;
  customerId: string | null;
  customerName: string | null;
  companyName: string | null;
  debit: number;
  credit: number;
  currency: string;
  usdRate: number;
  creditUsd?: number;
  debitUsd?: number;
  sourceModule?: string | null;
  sourceTransactionType?: string | null;
  sourceTransactionId?: string | null;
  sourceReferenceNo?: string | null;
  entryAmount?: number;
  local_purchase?: Record<string, unknown> | null;
  createdByCode?: string | null;
  branchCode?: string | null;
  customerNumber?: string | null;
  finalBalance: number;
  balanceDirection: "DR" | "CR" | "—";
  entryType: string | null;
  countryName: string | null;
  countryBranchName: string | null;
  cityBranchName: string | null;
  branchName: string | null;
  accountBranchName: string | null;
  transactionBranchName: string | null;
  reach?: AccountReach | null;
  createdByName: string | null;
  approvedByName: string | null;
  approvalStatus: "approved" | "pending";
  status: string;
};

type JournalApiResponse = {
  canViewUsd?: boolean;
  viewerLevel?: string;
  canEdit?: boolean;
  reportScope: string;
  generatedAt: string;
  /** the ONE currency every card / chart / row below is in (amounts of different currencies are never added together) */
  currency?: string | null;
  availableCurrencies?: Array<{ currency: string; lines: number }>;
  currencyNotice?: { applied: string | null; available: string[] } | null;
  kpis: {
    openingBalance: number;
    totalDebit: number;
    totalCredit: number;
    closingBalance: number;
    totalJournalEntries: number;
    approvedEntries: number;
    pendingEntries: number;
  };
  charts: JournalChartsData;
  table: { rows: JournalRegisterRow[]; totalCount: number; page: number; pageSize: number };
  totals: { debit: number; credit: number; balance: number; creditUsd?: number; debitUsd?: number };
};

type MetaResponse = {
  countries: ReportMetaOption[];
  countryBranches: ReportMetaOption[];
  cityBranches: ReportMetaOption[];
  accounts: ReportMetaOption[];
  companies: ReportMetaOption[];
  customers: ReportMetaOption[];
  journalTypes: string[];
  voucherTypes: string[];
  currencies: string[];
  users: ReportMetaOption[];
  statuses: string[];
  approvalStatuses: string[];
};

type SavedView = {
  id: string;
  name: string;
  isPublic: boolean;
  config: { filters?: JournalFilters; reportConfig?: JournalReportConfig };
};

const USD_COLUMNS: JournalColumnKey[] = ["usdRate", "creditUsd", "debitUsd"];
/** printed as money: the print gets the number itself, a written "489,510" came out as NaN */
const MONEY: JournalColumnKey[] = ["debit", "credit", "finalBalance", "creditUsd", "debitUsd"];
const NUMERIC_COLUMNS: JournalColumnKey[] = ["debit", "credit", "finalBalance", ...USD_COLUMNS];

/** The row in the shape the bill chip reads. */
const billRow = (row: JournalRegisterRow) => ({
  source_module: row.sourceModule,
  source_transaction_type: row.sourceTransactionType,
  source_transaction_id: row.sourceTransactionId,
  source_reference_no: row.sourceReferenceNo,
  reference_no: row.referenceNo,
  local_purchase: row.local_purchase,
  city_branches: { name: row.branchName },
  countries: { name: row.countryName },
  profiles: { full_name: row.createdByName },
  roznamcha_lines: [{ debit: row.entryAmount, currency: row.currency }]
});

/** Columns that share one cell: the second stands under the first when both are on. */
const PAIRED: Partial<Record<JournalColumnKey, JournalColumnKey>> = { voucherNo: "journalNo", accountCode: "accountName", currency: "usdRate" };

const OPTIONAL_COLUMNS: Partial<Record<JournalColumnKey, (row: JournalRegisterRow) => unknown>> = {
  customerName: (r) => r.customerName || r.customerNumber,
  companyName: (r) => r.companyName,
  referenceNo: (r) => r.referenceNo,
  approvedByName: (r) => r.approvedByName
};

/** The goods of a local purchase, which its posting text does not name. */
function goodsOf(row: JournalRegisterRow): string {
  const goods = row.local_purchase as { goods_name?: string; numbers?: number | string; quantity_name?: string } | null | undefined;
  return goods ? [goods.goods_name, [goods.numbers ? Number(goods.numbers).toLocaleString("en-US") : "", goods.quantity_name].filter(Boolean).join(" ")].filter(Boolean).join(" · ") : "";
}

const PAGE_SIZE = 50;
const DATE_PRESETS: Array<[string, string, string]> = [
  ["today", "preset_today", "Today"],
  ["yesterday", "preset_yesterday", "Yesterday"],
  ["this_week", "preset_this_week", "This Week"],
  ["this_month", "preset_this_month", "This Month"],
  ["this_quarter", "preset_this_quarter", "This Quarter"],
  ["this_year", "preset_this_year", "This Year"],
  ["prev_month", "preset_prev_month", "Previous Month"],
  ["prev_year", "preset_prev_year", "Previous Year"]
];

function numberFmt(n: number): string {
  return n.toLocaleString(undefined, { maximumFractionDigits: 2 });
}

export function JournalReportingView({ context, langProp }: { context: ReportContext; langProp?: string | null }) {
  const s = useErpScreen("jrpt", langProp);
  const router = useRouter();

  const [filters, setFilters] = useState<JournalFilters>(defaultJournalFilters);
  const [appliedFilters, setAppliedFilters] = useState<JournalFilters>(defaultJournalFilters);
  const [config, setConfig] = useState<JournalReportConfig>(defaultJournalReportConfig);
  const [data, setData] = useState<JournalApiResponse | null>(null);
  const [meta, setMeta] = useState<MetaResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [pageSizeSel, setPageSizeSel] = useState(PAGE_SIZE);
  const [showCustomize, setShowCustomize] = useState(false);
  const [showSaveView, setShowSaveView] = useState(false);
  const [showEmail, setShowEmail] = useState(false);
  const [showSavedList, setShowSavedList] = useState(false);
  const [savedViews, setSavedViews] = useState<SavedView[]>([]);
  const [saveViewName, setSaveViewName] = useState("");
  const [saveViewPublic, setSaveViewPublic] = useState(false);
  const [emailRecipients, setEmailRecipients] = useState("");
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [actionsMenuOpen, setActionsMenuOpen] = useState(false);
  const [selectedDetailRow, setSelectedDetailRow] = useState<JournalRegisterRow | null>(null);

  useEffect(() => {
    apiGet<MetaResponse>("/api/erp/reports/journal/meta")
      .then(setMeta)
      .catch(() => setMeta(null));
  }, []);

  const loadSavedViews = useCallback(() => {
    // /api/erp/reports/saved returns { success, data } (not the { ok, data }
    // envelope apiFetch/apiGet unwrap) — same shape components/reports/builder/
    // saved-reports-manager.tsx already reads directly for this same endpoint.
    fetch("/api/erp/reports/saved?module=journal_reporting", { credentials: "include", cache: "no-store" })
      .then((res) => res.json())
      .then((json) => setSavedViews(Array.isArray(json?.data) ? json.data : []))
      .catch(() => setSavedViews([]));
  }, []);
  useEffect(() => {
    loadSavedViews();
  }, [loadSavedViews]);

  const buildQuery = useCallback((f: JournalFilters, pageArg: number, pageSize: number) => {
    const params = new URLSearchParams();
    params.set("fromDate", f.fromDate);
    params.set("toDate", f.toDate);
    params.set("page", String(pageArg));
    params.set("pageSize", String(pageSize));
    const map: Array<[keyof JournalFilters, string]> = [
      ["countryId", "countryId"],
      ["countryBranchId", "countryBranchId"],
      ["cityBranchId", "cityBranchId"],
      ["companyId", "companyId"],
      ["ledgerId", "ledgerId"],
      ["customerId", "customerId"],
      ["journalType", "journalType"],
      ["voucherType", "voucherType"],
      ["currency", "currency"],
      ["createdBy", "createdBy"],
      ["approvedBy", "approvedBy"],
      ["approvalStatus", "approvalStatus"],
      ["status", "status"],
      ["drCr", "drCr"],
      ["referenceNo", "referenceNo"],
      ["search", "search"]
    ];
    for (const [k, qp] of map) {
      const v = f[k];
      if (v) params.set(qp, v);
    }
    return params.toString();
  }, []);

  const load = useCallback(
    async (f: JournalFilters, pageArg: number) => {
      setLoading(true);
      setError(null);
      try {
        const res = await apiGet<JournalApiResponse>(`/api/erp/reports/journal?${buildQuery(f, pageArg, pageSizeSel)}`);
        setData(res);
      } catch (e) {
        setError(e instanceof Error ? e.message : s.t("error_loading", "Failed to load journal report data."));
      } finally {
        setLoading(false);
      }
    },
    [buildQuery, s, pageSizeSel]
  );

  useEffect(() => {
    load(appliedFilters, page);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appliedFilters, page, pageSizeSel]);

  function applyFilters() {
    setPage(1);
    setAppliedFilters(filters);
  }
  function resetFilters() {
    const d = defaultJournalFilters();
    setFilters(d);
    setAppliedFilters(d);
    setSearch("");
    setPage(1);
  }
  function applyPreset(preset: string) {
    const { fromDate, toDate } = computeDatePreset(preset);
    const next = { ...filters, datePreset: preset, fromDate, toDate };
    setFilters(next);
    setAppliedFilters(next);
    setPage(1);
  }
  function setFilter<K extends keyof JournalFilters>(key: K, value: JournalFilters[K]) {
    setFilters((f) => ({ ...f, [key]: value }));
  }

  const fetchAllRows = useCallback(async (): Promise<JournalRegisterRow[]> => {
    // the server gives at most 500 rows at a time
    const total = Math.min(data?.table.totalCount ?? 0, 5000), all: JournalRegisterRow[] = [];
    for (let p = 1; p === 1 || all.length < total; p += 1) {
      const { table } = await apiGet<JournalApiResponse>(`/api/erp/reports/journal?${buildQuery(appliedFilters, p, 500)}`);
      all.push(...table.rows);
      if (!table.rows.length) break;
    }
    return all;
  }, [appliedFilters, buildQuery, data]);

  // the search box asks the server a moment after the last letter
  const [search, setSearch] = useState("");
  useEffect(() => {
    if (search.trim() === (appliedFilters.search ?? "")) return;
    const wait = setTimeout(() => { setFilters((f) => ({ ...f, search: search.trim() })); setAppliedFilters((f) => ({ ...f, search: search.trim() })); setPage(1); }, 350);
    return () => clearTimeout(wait);
  }, [search, appliedFilters.search]);

  const visibleColumns = useMemo(
    () => {
      const rows = data?.table.rows ?? [];
      const level = data?.viewerLevel;
      const blank = (key: JournalColumnKey) => rows.length > 0 && rows.every((row) => {
        const field = OPTIONAL_COLUMNS[key];
        return field ? !field(row) : false;
      });
      return config.columns.filter((c) =>
        c.visible &&
        (data?.canViewUsd || !USD_COLUMNS.includes(c.key)) &&
        // a branch login only ever sees its own branch
        !((c.key === "branchName" || c.key === "countryName") && level === "branch") &&
        !blank(c.key)
      );
    },
    [config, data]
  );

  // what the table draws: a column whose partner is on moves into the partner's cell
  const tableColumns = useMemo(() => {
    const on = new Set(visibleColumns.map((c) => c.key)), inside = new Set(Object.entries(PAIRED).filter(([a, b]) => on.has(a as JournalColumnKey) && on.has(b)).map(([, b]) => b));
    return visibleColumns.filter((c) => !inside.has(c.key));
  }, [visibleColumns]);
  const pairOf = (key: JournalColumnKey) => (PAIRED[key] && !tableColumns.some((c) => c.key === PAIRED[key]) && visibleColumns.some((c) => c.key === PAIRED[key]) ? PAIRED[key] : undefined);
  const SHORT: Partial<Record<JournalColumnKey, [string, string]>> = { voucherNo: ["no", "No."], accountCode: ["account", "Account"], currency: ["cur", "Cur."], usdRate: ["rate", "Rate"], credit: ["cr", "CR"], debit: ["dr", "DR"], creditUsd: ["cr_usd", "CR USD"], debitUsd: ["dr_usd", "DR USD"], description: ["details", "Details"], entryType: ["type", "Type"], createdByName: ["user", "User"] };
  const headOf = (key: JournalColumnKey) => (SHORT[key] ? s.tGlobal(`ltab.${SHORT[key]![0]}`, SHORT[key]![1]) : columnLabel(s, key));
  const isWide = (key: JournalColumnKey) => key === "description";

  function columnValue(row: JournalRegisterRow, key: JournalColumnKey): string {
    switch (key) {
      case "date":
        return row.date;
      case "voucherNo":
        return row.voucherNo || "—";
      case "journalNo":
        return row.journalNo || "—";
      case "referenceNo":
        return row.referenceNo || "—";
      case "accountCode":
        return row.accountCode || "—";
      case "accountNumber":
        return row.accountNumber || "—";
      case "accountName":
        return row.accountName || row.accountCode || "—";
      case "branchName":
        return (data?.viewerLevel === "global" && row.branchCode) || row.branchName || row.cityBranchName || row.countryBranchName || "—";
      case "entryType":
        return row.entryType || "—";
      case "customerName":
        return [row.customerName, row.customerNumber].filter(Boolean).join(" · ") || "—";
      case "description":
        return [goodsOf(row), row.description].filter(Boolean).join(" — ") || "—";
      case "debit":
        return row.debit ? numberFmt(row.debit) : "—";
      case "credit":
        return row.credit ? numberFmt(row.credit) : "—";
      case "finalBalance":
        return numberFmt(row.finalBalance);
      case "drCr":
        return row.balanceDirection;
      case "currency":
        return row.currency || "—";
      case "usdRate":
        return row.usdRate ? row.usdRate.toFixed(4) : "—";
      case "creditUsd":
        return row.creditUsd ? numberFmt(row.creditUsd) : "—";
      case "debitUsd":
        return row.debitUsd ? numberFmt(row.debitUsd) : "—";
      case "companyName":
        return row.companyName || "—";
      case "countryName":
        return row.countryName || "—";
      case "countryBranchName":
        return row.countryBranchName || "—";
      case "cityBranchName":
        return row.cityBranchName || "—";
      case "createdByName":
        return row.createdByCode || row.createdByName || "—";
      case "approvedByName":
        return row.approvedByName || "—";
      case "status":
        return row.status || "—";
      default:
        return "—";
    }
  }

  function renderCell(row: JournalRegisterRow, key: JournalColumnKey) {
    switch (key) {
      case "credit":
        return (
          <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
            {row.credit ? numberFmt(row.credit) : "—"}
          </span>
        );
      case "debit":
        return (
          <span className="font-mono font-bold text-rose-600 dark:text-rose-400">
            {row.debit ? numberFmt(row.debit) : "—"}
          </span>
        );
      case "finalBalance":
        return (
          <span className="font-mono font-black text-blue-600 dark:text-blue-400">
            {numberFmt(row.finalBalance)}
          </span>
        );
      case "drCr":
        if (row.balanceDirection === "DR") {
          return (
            <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[11px] font-black bg-rose-50 text-rose-700 dark:bg-rose-950 dark:text-rose-300 border border-rose-200 dark:border-rose-800 whitespace-nowrap">
              DR
            </span>
          );
        }
        if (row.balanceDirection === "CR") {
          return (
            <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[11px] font-black bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 whitespace-nowrap">
              CR
            </span>
          );
        }
        return <span className="text-slate-400">—</span>;
      case "entryType":
        return purchaseBillType(billRow(row)) ? (
          <span onClick={(e) => e.stopPropagation()}>
            <BillTypeChip row={billRow(row)} lang={s.lang as never} />
          </span>
        ) : (
          row.entryType || "—"
        );
      case "customerName":
        return row.customerName || row.customerNumber ? (
          <span className="flex flex-col leading-tight">
            <span className="font-bold text-slate-800 dark:text-slate-100">{row.customerName || "—"}</span>
            {row.customerNumber ? <bdi dir="ltr" className="font-mono text-[10px] text-slate-500">{row.customerNumber}</bdi> : null}
          </span>
        ) : (
          "—"
        );
      case "createdByName":
        return <bdi dir="ltr" className="font-mono font-semibold" title={row.createdByName || ""}>{columnValue(row, key)}</bdi>;
      case "branchName":
        return data?.viewerLevel === "global" && row.branchCode ? (
          <BranchCodeCard
            code={row.branchCode}
            rows={[
              [columnLabel(s, "countryName"), row.countryName],
              [columnLabel(s, "countryBranchName"), row.countryBranchName],
              [columnLabel(s, "branchName"), row.cityBranchName || row.branchName],
              [columnLabel(s, "currency"), row.currency]
            ]}
          />
        ) : (
          columnValue(row, key)
        );
      case "description":
        return <NarrationCell text={row.description} before={goodsOf(row)} />;
      case "usdRate":
        return <bdi dir="ltr">{columnValue(row, key)}</bdi>;
      case "currency":
        return <Stacked mono top={columnValue(row, key)} below={pairOf(key) ? columnValue(row, "usdRate") : undefined} />;
      case "accountCode":
        return pairOf(key) ? (
          <span className="block min-w-[150px] max-w-[260px] whitespace-normal leading-[1.35]"><bdi dir="ltr" className="block font-mono font-bold text-blue-600 dark:text-blue-400">{row.accountCode || "—"}</bdi><span className="block font-semibold text-slate-800 dark:text-slate-200">{row.accountName || ""}</span></span>
        ) : (
          <span className="font-mono font-semibold text-blue-600 dark:text-blue-400">
            {row.accountCode || "—"}
          </span>
        );
      case "accountNumber":
        return (
          <span className="font-mono text-slate-600 dark:text-slate-400">
            {row.accountNumber || "—"}
          </span>
        );
      case "voucherNo":
        return pairOf(key) ? <Stacked mono top={row.voucherNo} below={row.journalNo} /> : (
          <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
            {row.voucherNo || "—"}
          </span>
        );
      case "journalNo":
        return (
          <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
            {row.journalNo || "—"}
          </span>
        );
      case "branchName":
        return (
          <span className="font-medium text-slate-800 dark:text-slate-200">
            {row.branchName || row.cityBranchName || row.countryBranchName || "—"}
          </span>
        );
      case "entryType":
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 whitespace-nowrap">
            {row.entryType || "Journal"}
          </span>
        );
      case "description":
        return (
          <div className="max-w-[320px] whitespace-normal break-words text-slate-600 dark:text-slate-400" title={row.description || ""}>
            {row.description || "—"}
          </div>
        );
      case "status":
        return (
          <span
            className={cn(
              "inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold uppercase",
              row.status === "posted"
                ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                : row.status === "cancelled"
                  ? "bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300"
                  : "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300"
            )}
          >
            {row.status}
          </span>
        );
      default:
        return columnValue(row, key);
    }
  }

  const [printOnOpen, setPrintOnOpen] = useState(false);
  const canEditRow = (row: JournalRegisterRow) => Boolean(data?.canEdit && row.sourceTable === "roznamcha" && row.status !== "cancelled");
  // the Cash Entry screen opens the entry, or sends a module posting on to its own form
  function editRow(row: JournalRegisterRow) {
    router.push(`/dashboard/roznamcha/cash-entry?id=${encodeURIComponent(row.entryId)}`);
  }

  function viewOriginal(row: JournalRegisterRow) {
    // No single-batch/entry detail route exists for ledger_posting_batches anywhere in this
    // app (confirmed by codebase search) — the closest real existing view is the account's own
    // Ledger General Report. roznamcha entries DO have a real deep-link: the Super Admin
    // Roznamcha Report reads ?entryId= and auto-selects that voucher in its drawer.
    if (row.sourceTable === "roznamcha") {
      router.push(`/dashboard/roznamcha/super-admin?entryId=${row.entryId}`);
    } else if (row.accountId) {
      router.push(`/dashboard/ledger/general-report?ledgerId=${row.accountId}`);
    }
  }

  function buildPrintInput(rows: JournalRegisterRow[], autoPrint: boolean): UniversalPrintInput {
    const visible = tableColumns;
    return {
      title: s.t("title", "Journal Reporting"),
      subtitle: s.t("register_title", "Journal Register"),
      lang: s.lang,
      moduleType: "journal",
      orientation: "landscape",
      reportType: "register",
      scope: {
        dateRange: `${appliedFilters.fromDate} → ${appliedFilters.toDate}`,
        scopeLevel: data?.reportScope,
        country: context.country,
        branch: context.branchName,
        userName: context.userName
      },
      kpis: data ? [
        { label: s.t("entries_label", "entries"), value: rows.length.toLocaleString("en-US") },
        { label: s.tGlobal("ltab.total_dr", "Total Debit"), value: `${data.currency ?? ""} ${numberFmt(data.totals.debit)}`.trim() },
        { label: s.tGlobal("ltab.total_cr", "Total Credit"), value: `${data.currency ?? ""} ${numberFmt(data.totals.credit)}`.trim() }
      ] : [],
      filters: [
        { label: s.t("from_date", "From Date"), value: appliedFilters.fromDate },
        { label: s.t("to_date", "To Date"), value: appliedFilters.toDate }
      ],
      columns: visible.map((c) => ({
        key: c.key,
        label: headOf(c.key),
        align: NUMERIC_COLUMNS.includes(c.key) ? ("right" as const) : ("left" as const),
        width: isWide(c.key) ? "34%" : undefined,
        format: MONEY.includes(c.key) ? ("currency" as const) : c.key === "date" ? ("date" as const) : ("text" as const)
      })),
      rows: rows.map((r) => Object.fromEntries(visible.map((c) => [c.key, MONEY.includes(c.key) ? Number(r[c.key as "debit"] ?? 0) : c.key === "date" ? r.date : isWide(c.key) ? [goodsOf(r), narrationLine(r.description)].filter(Boolean).join(" · ") : [columnValue(r, c.key), pairOf(c.key) ? columnValue(r, pairOf(c.key)!) : ""].filter(Boolean).join("\n")]))),
      totals: data ? { debit: numberFmt(data.totals.debit), credit: numberFmt(data.totals.credit), balance: numberFmt(data.totals.balance), creditUsd: numberFmt(data.totals.creditUsd ?? 0), debitUsd: numberFmt(data.totals.debitUsd ?? 0) } : undefined,
      showSignatures: true,
      autoPrint
    };
  }

  async function withBusy(key: string, fn: () => Promise<void>) {
    setBusyAction(key);
    try {
      await fn();
    } catch (e) {
      setStatusMsg(e instanceof Error ? e.message : s.t("error_loading", "Failed to load journal report data."));
    } finally {
      setBusyAction(null);
    }
  }

  const handlePreview = () => withBusy("preview", async () => openUniversalPrintReport(buildPrintInput(await fetchAllRows(), false)));
  const handlePrint = () => withBusy("print", async () => openUniversalPrintReport(buildPrintInput(await fetchAllRows(), false)));
  const handlePdf = () => withBusy("pdf", async () => openUniversalPrintReport(buildPrintInput(await fetchAllRows(), true)));

  const handleExcel = () =>
    withBusy("excel", async () => {
      const rows = await fetchAllRows();
      const visible = visibleColumns;
      const header = visible.map((c) => columnLabel(s, c.key));
      const body = rows.map((r) => visible.map((c) => columnValue(r, c.key)));
      const csv = [header, ...body]
        .map((line) => line.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(","))
        .join("\r\n");
      const blob = new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `journal-report-${appliedFilters.fromDate}_to_${appliedFilters.toDate}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setStatusMsg(s.t("excel_exported", "Excel (CSV) file downloaded."));
    });

  const handleEmailSend = () =>
    withBusy("email", async () => {
      const recipients = emailRecipients
        .split(",")
        .map((x) => x.trim())
        .filter(Boolean);
      if (!recipients.length) return;
      const rows = await fetchAllRows();
      const html = buildUniversalPrintHtml(buildPrintInput(rows, false));
      await apiPatch<{ success: boolean }>("/api/erp/reports/auto-email?action=send-now", {
        recipients,
        reportName: s.t("title", "Journal Reporting"),
        htmlBody: html
      });
      setStatusMsg(s.t("email_sent", "Report emailed successfully."));
      setShowEmail(false);
      setEmailRecipients("");
    });

  const handleSaveView = () =>
    withBusy("saveview", async () => {
      if (!saveViewName.trim()) return;
      await apiPost("/api/erp/reports/saved", {
        name: saveViewName.trim(),
        module: "journal_reporting",
        config: { filters: appliedFilters, reportConfig: config },
        isPublic: saveViewPublic
      });
      setStatusMsg(s.t("save_view_saved", "Report view saved."));
      setShowSaveView(false);
      setSaveViewName("");
      setSaveViewPublic(false);
      loadSavedViews();
    });

  function handleLoadView(view: SavedView) {
    if (view.config?.filters) {
      setFilters(view.config.filters);
      setAppliedFilters(view.config.filters);
      setPage(1);
    }
    if (view.config?.reportConfig) setConfig(normalizeJournalReportConfig(view.config.reportConfig));
    setShowSavedList(false);
  }

  const handleDeleteView = (id: string) =>
    withBusy("deleteview", async () => {
      await apiFetch(`/api/erp/reports/saved/${id}`, { method: "DELETE" });
      loadSavedViews();
    });

  useEffect(() => {
    if (!statusMsg) return;
    const t = setTimeout(() => setStatusMsg(null), 4000);
    return () => clearTimeout(t);
  }, [statusMsg]);

  const totalPages = data ? Math.max(1, Math.ceil(data.table.totalCount / pageSizeSel)) : 1;

  return (
    <div dir={s.dir} className="w-full max-w-none px-4 sm:px-6 space-y-3 pb-12">
      {statusMsg && (
        <div className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-2 text-sm text-blue-800 dark:border-blue-900 dark:bg-blue-950 dark:text-blue-200">
          {statusMsg}
        </div>
      )}
      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-200">
          {error}
        </div>
      )}
      {data?.currencyNotice?.applied ? (
        <div data-testid="jrpt-currency-notice" className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-2 text-xs font-semibold text-amber-800 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200">
          {s.t("currency_notice", "Amounts are shown in {ccy} only - different currencies are never added together. Pick another currency in the filters to see it.").replace("{ccy}", data.currencyNotice.applied)}
        </div>
      ) : null}

      {/* One bar: search, filters, columns, saved views, refresh, export; dates and pages on its second line */}
      <DemoTopBar
        testId="jrpt-top"
        title={s.t("register_title", "Journal Register")}
        chips={[<>{(data?.table.totalCount ?? 0).toLocaleString("en-US")} {s.t("entries_label", "entries")}</>]}
        search={search}
        onSearch={setSearch}
        searchPlaceholder={s.tGlobal("ltab.search_journal", "Search number, account, details…")}
        below={
          <>
            {DATE_PRESETS.map(([value, key, fallback]) => (
              <button key={value} type="button" aria-pressed={filters.datePreset === value} onClick={() => applyPreset(value)}
                className={cn("h-7 rounded-full border px-3 text-[11px] font-bold transition-colors", filters.datePreset === value ? "border-white bg-white text-indigo-950" : "border-white/30 bg-white/[0.08] text-white hover:bg-white/20")}>
                {s.t(key, fallback)}
              </button>
            ))}
            <bdi dir="ltr" className="px-1 font-mono text-[11px] font-semibold text-indigo-100">{appliedFilters.fromDate} → {appliedFilters.toDate}</bdi>
            <div className="ms-auto rounded-full bg-white px-1.5 text-slate-900"><GmailPagination total={data?.table.totalCount ?? 0} page={page - 1} pageSize={pageSizeSel} onPageChange={(p) => setPage(p + 1)} onPageSizeChange={(n) => { setPageSizeSel(n); setPage(1); }} /></div>
          </>
        }
      >
        <button type="button" aria-expanded={filtersOpen} onClick={() => setFiltersOpen((v) => !v)} className={demoGhostBtn}><Filter className="h-3.5 w-3.5" />{filtersOpen ? s.t("hide_filters", "Hide Filters") : s.t("filters", "Filters")}<ChevronDown className={cn("h-3 w-3 transition-transform", filtersOpen && "rotate-180")} /></button>
        <button type="button" onClick={() => setShowCustomize(true)} className={demoGhostBtn}><SlidersHorizontal className="h-3.5 w-3.5" />{s.tGlobal("ltab.columns", "Columns")}</button>
        <button type="button" aria-expanded={showSavedList} onClick={() => setShowSavedList((v) => !v)} className={demoGhostBtn}>{s.t("saved_views", "Saved Views")} ({savedViews.length})</button>
        <button type="button" disabled={loading} onClick={() => load(appliedFilters, page)} className={demoGhostBtn}><RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />{s.t("action_refresh", "Refresh")}</button>
          <div className="relative">
            <button
              type="button"
              onClick={() => setActionsMenuOpen((v) => !v)}
              className={demoGhostBtn}
            >
              <Download className="h-3.5 w-3.5" />
              <span>{s.t("actions_export", "Actions / Export")}</span>
              <ChevronDown className="h-3 w-3" />
            </button>
            {actionsMenuOpen && (
              <div
                className="absolute end-0 top-full mt-1.5 z-30 w-48 text-slate-900 dark:text-slate-100 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl py-1 text-xs"
                onClick={() => setActionsMenuOpen(false)}
              >
                <button
                  type="button"
                  onClick={handlePreview}
                  className="w-full text-start px-3 py-2 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 font-medium"
                >
                  <Eye className="h-3.5 w-3.5 text-blue-600" />
                  <span>{s.t("action_preview", "Preview Report")}</span>
                </button>
                <button
                  type="button"
                  onClick={handlePrint}
                  className="w-full text-start px-3 py-2 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 font-medium"
                >
                  <Printer className="h-3.5 w-3.5 text-slate-600" />
                  <span>{s.t("action_print", "Print Report")}</span>
                </button>
                <button
                  type="button"
                  onClick={handlePdf}
                  className="w-full text-start px-3 py-2 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 font-medium"
                >
                  <Download className="h-3.5 w-3.5 text-red-600" />
                  <span>{s.t("action_pdf", "Export to PDF")}</span>
                </button>
                <button
                  type="button"
                  onClick={handleExcel}
                  className="w-full text-start px-3 py-2 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 font-medium"
                >
                  <Download className="h-3.5 w-3.5 text-emerald-600" />
                  <span>{s.t("action_excel", "Export to Excel")}</span>
                </button>
                <div className="border-t border-slate-100 dark:border-slate-800 my-1" />
                <button
                  type="button"
                  onClick={() => setShowEmail(true)}
                  className="w-full text-start px-3 py-2 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 font-medium"
                >
                  <span>📧</span>
                  <span>{s.t("action_email", "Email Report")}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowSaveView(true)}
                  className="w-full text-start px-3 py-2 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 font-medium"
                >
                  <span>💾</span>
                  <span>{s.t("action_save_view", "Save View")}</span>
                </button>
              </div>
            )}
          </div>
      </DemoTopBar>

      {/* Filters, opened by the button above */}
      <div className={cn("rounded-xl border border-slate-200 bg-white px-4 pb-4 shadow-sm dark:border-slate-700 dark:bg-slate-900", !filtersOpen && "hidden")}>
        {filtersOpen && (
          <div className="mt-3 border-t border-slate-100 dark:border-slate-800 pt-3">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6">
              <div className="col-span-2 flex flex-col text-xs text-slate-500">
                <span className="mb-1 font-semibold">{s.t("date_range", "Date Range")}</span>
                <ErpDatePicker
                  mode="range"
                  lang={s.lang}
                  size="sm"
                  applyLabel="update"
                  value={{ from: filters.fromDate || null, to: filters.toDate || null }}
                  onApply={(v) => {
                    setFilter("fromDate", v.from ?? "");
                    setFilter("toDate", v.to ?? "");
                  }}
                />
              </div>

              <SelectFilter label={s.t("filter_country", "Country")} value={filters.countryId} onChange={(v) => setFilter("countryId", v)} options={meta?.countries ?? []} allLabel={s.t("filter_all", "All")} />
              <SelectFilter label={s.t("filter_country_branch", "Country Branch (Main Branch)")} value={filters.countryBranchId} onChange={(v) => setFilter("countryBranchId", v)} options={meta?.countryBranches ?? []} allLabel={s.t("filter_all", "All")} />
              <SelectFilter label={s.t("filter_city_branch", "City Branch")} value={filters.cityBranchId} onChange={(v) => setFilter("cityBranchId", v)} options={meta?.cityBranches ?? []} allLabel={s.t("filter_all", "All")} />
              <SelectFilter label={s.t("filter_company", "Company")} value={filters.companyId} onChange={(v) => setFilter("companyId", v)} options={meta?.companies ?? []} allLabel={s.t("filter_all", "All")} />
              <SelectFilter label={s.t("filter_account", "Account / Ledger")} value={filters.ledgerId} onChange={(v) => setFilter("ledgerId", v)} options={meta?.accounts ?? []} allLabel={s.t("filter_all", "All")} />
              <SelectFilter label={s.t("filter_customer", "Customer / Supplier")} value={filters.customerId} onChange={(v) => setFilter("customerId", v)} options={meta?.customers ?? []} allLabel={s.t("filter_all", "All")} />
              <SelectStringFilter label={s.t("filter_journal_type", "Journal Type")} value={filters.journalType} onChange={(v) => setFilter("journalType", v)} options={meta?.journalTypes ?? []} allLabel={s.t("filter_all", "All")} />
              <SelectStringFilter label={s.t("filter_voucher_type", "Voucher Type")} value={filters.voucherType} onChange={(v) => setFilter("voucherType", v)} options={meta?.voucherTypes ?? []} allLabel={s.t("filter_all", "All")} />
              <SelectStringFilter label={s.t("filter_currency", "Currency")} value={filters.currency} onChange={(v) => setFilter("currency", v)} options={meta?.currencies ?? []} allLabel={s.t("filter_all", "All")} />
              <SelectFilter label={s.t("filter_created_by", "Created By")} value={filters.createdBy} onChange={(v) => setFilter("createdBy", v)} options={meta?.users ?? []} allLabel={s.t("filter_all", "All")} />
              <SelectFilter label={s.t("filter_approved_by", "Approved By")} value={filters.approvedBy} onChange={(v) => setFilter("approvedBy", v)} options={meta?.users ?? []} allLabel={s.t("filter_all", "All")} />

              <label className="flex flex-col text-xs text-slate-500">
                {s.t("filter_approval_status", "Approval Status")}
                <select value={filters.approvalStatus} onChange={(e) => setFilter("approvalStatus", e.target.value)} className="mt-1 rounded border border-slate-300 px-2 py-1 text-sm dark:border-slate-700 dark:bg-slate-800">
                  <option value="">{s.t("filter_all", "All")}</option>
                  <option value="approved">{s.t("approval_approved", "Approved")}</option>
                  <option value="pending">{s.t("approval_pending", "Pending")}</option>
                </select>
              </label>

              <label className="flex flex-col text-xs text-slate-500">
                {s.t("filter_status", "Transaction Status")}
                <select value={filters.status} onChange={(e) => setFilter("status", e.target.value)} className="mt-1 rounded border border-slate-300 px-2 py-1 text-sm dark:border-slate-700 dark:bg-slate-800">
                  <option value="">{s.t("filter_all", "All")}</option>
                  <option value="draft">{s.t("status_draft", "Draft")}</option>
                  <option value="posted">{s.t("status_posted", "Posted")}</option>
                  <option value="cancelled">{s.t("status_cancelled", "Cancelled")}</option>
                </select>
              </label>

              <label className="flex flex-col text-xs text-slate-500">
                {s.t("filter_dr_cr", "Debit / Credit")}
                <select value={filters.drCr} onChange={(e) => setFilter("drCr", e.target.value)} className="mt-1 rounded border border-slate-300 px-2 py-1 text-sm dark:border-slate-700 dark:bg-slate-800">
                  <option value="">{s.t("filter_all", "All")}</option>
                  <option value="debit">{s.t("dr_cr_debit", "Debit")}</option>
                  <option value="credit">{s.t("dr_cr_credit", "Credit")}</option>
                </select>
              </label>

              <label className="flex flex-col text-xs text-slate-500">
                {s.t("filter_reference_no", "Reference Number")}
                <input
                  type="text"
                  value={filters.referenceNo}
                  onChange={(e) => setFilter("referenceNo", e.target.value)}
                  className="mt-1 rounded border border-slate-300 px-2 py-1 text-sm dark:border-slate-700 dark:bg-slate-800"
                />
              </label>
            </div>

            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" onClick={applyFilters} className="rounded bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700 shadow-sm">
                {s.t("apply_filters", "Apply Filters")}
              </button>
              <button type="button" onClick={resetFilters} className="rounded border border-slate-300 px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800">
                {s.t("reset_filters", "Reset Filters")}
              </button>
            </div>
          </div>
        )}
      </div>

      {showSavedList && (
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-900">
          {savedViews.length === 0 ? (
            <p className="text-sm text-slate-400">{s.t("saved_views_none", "No saved views yet.")}</p>
          ) : (
            <ul className="space-y-1">
              {savedViews.map((v) => (
                <li key={v.id} className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-100 px-3 py-1.5 text-sm dark:border-slate-800">
                  <span>{v.name}</span>
                  <span className="flex gap-2">
                    <button type="button" onClick={() => handleLoadView(v)} className="text-blue-600 hover:underline">
                      {s.t("saved_views_load", "Load")}
                    </button>
                    <button type="button" onClick={() => handleDeleteView(v.id)} className="text-red-600 hover:underline">
                      {s.t("saved_views_delete", "Delete")}
                    </button>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Register table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-900">
        <HoverCellsArea className="overflow-x-auto" data-testid="jrpt-table">
        <table className="w-full min-w-[1000px] text-xs">
          <thead className="bg-slate-50 dark:bg-slate-800">
            <tr>
              {tableColumns.map((c) => (
                <Th
                  key={c.key}
                  style={{ width: isWide(c.key) ? "40%" : undefined }}
                  className={cn(
                    ledgerTh,
                    NUMERIC_COLUMNS.includes(c.key) ? "text-end" : ["drCr", "date", "currency", "status"].includes(c.key) ? "text-center" : s.textStart
                  )}
                >
                  {headOf(c.key)}
                </Th>
              ))}
              <Th className={cn(ledgerTh, contactTh)}>{s.tGlobal("ltab.contact", "Contact")}</Th>
              <Th className={`px-2.5 py-2 font-semibold text-slate-700 dark:text-slate-200 text-center uppercase tracking-wider text-[11px]`}>{s.tGlobal("common.actions", "Actions")}</Th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {(data?.table.rows.length ?? 0) === 0 ? (
              <tr>
                <td colSpan={tableColumns.length + 2} className="px-3 py-8 text-center text-slate-400">
                  {s.t("no_records", "No journal entries found for the selected filters.")}
                </td>
              </tr>
            ) : (
              data!.table.rows.map((row) => (
                <tr
                  key={row.id}
                  onClick={() => setSelectedDetailRow(row)}
                  className="hover:bg-blue-50/50 dark:hover:bg-slate-800/60 cursor-pointer transition-colors"
                >
                  {tableColumns.map((c) => (
                    <td
                      key={c.key}
                      data-hover-full={isWide(c.key) ? [goodsOf(row), narrationHover(row.description)].filter(Boolean).join("\n") : undefined}
                      className={cn(
                        ledgerTd,
                        "whitespace-nowrap",
                        NUMERIC_COLUMNS.includes(c.key) ? "text-end font-mono" : ["drCr", "date", "currency", "status"].includes(c.key) ? "text-center" : "text-start"
                      )}
                    >
                      {renderCell(row, c.key)}
                    </td>
                  ))}
                  <td className={contactTd} onClick={(e) => e.stopPropagation()}>
                    <ContactCell lang={s.lang} reach={row.reach} subject={[row.accountCode, row.voucherNo].filter(Boolean).join(" ")} message={entryMessage(s.lang, { name: row.accountName ?? "", code: row.accountCode ?? "", date: columnValue(row, "date"), no: row.voucherNo || row.journalNo || "—", amount: `${row.debit ? "DR" : "CR"} ${numberFmt(row.debit || row.credit)} ${row.currency}` })} />
                  </td>
                  <td className="px-2.5 py-1.5 whitespace-nowrap text-center" onClick={(e) => e.stopPropagation()}>
                    <RowActionMenu
                      label={s.tGlobal("common.actions", "Actions")}
                      dir={s.dir}
                      actions={[
                        { key: "view", label: s.tGlobal("common.view", "View"), icon: <Eye className="h-3.5 w-3.5 text-blue-600" />, onSelect: () => { setPrintOnOpen(false); setSelectedDetailRow(row); } },
                        ...(canEditRow(row) ? [{ key: "edit", label: s.tGlobal("common.edit", "Edit"), icon: <Pencil className="h-3.5 w-3.5 text-amber-600" />, onSelect: () => editRow(row) }] : []),
                        { key: "print", label: s.tGlobal("common.print", "Print"), icon: <Printer className="h-3.5 w-3.5 text-slate-600" />, onSelect: () => { setPrintOnOpen(true); setSelectedDetailRow(row); } },
                        { key: "source", label: s.t("open_source", "Open Source"), icon: <ExternalLink className="h-3.5 w-3.5 text-slate-500" />, onSelect: () => viewOriginal(row) }
                      ]}
                    />
                  </td>
                </tr>
              ))
            )}
          </tbody>
          {config.showTotalsRow && data && data.table.rows.length > 0 && (
            <tfoot>
              <tr className="border-t-2 border-slate-200 bg-slate-50 font-bold text-xs dark:border-slate-700 dark:bg-slate-800">
                {tableColumns.map((c, idx) => (
                  <td
                    key={c.key}
                    className={cn(
                      "px-2.5 py-2 text-slate-800 dark:text-slate-100",
                      NUMERIC_COLUMNS.includes(c.key) ? "text-end font-mono" : idx === 0 ? "text-start" : "text-center"
                    )}
                  >
                    {idx === 0 ? (
                      <span className="uppercase tracking-wider font-extrabold text-[11px] text-slate-900 dark:text-slate-100">
                        {s.t("total_row", "Totals")}
                      </span>
                    ) : c.key === "debit" ? (
                      <span className="text-rose-600 dark:text-rose-400 font-mono font-bold">
                        {numberFmt(data.totals.debit)}
                      </span>
                    ) : c.key === "credit" ? (
                      <span className="text-emerald-600 dark:text-emerald-400 font-mono font-bold">
                        {numberFmt(data.totals.credit)}
                      </span>
                    ) : c.key === "creditUsd" ? (
                      <span className="font-mono font-bold">{numberFmt(data.totals.creditUsd ?? 0)}</span>
                    ) : c.key === "debitUsd" ? (
                      <span className="font-mono font-bold">{numberFmt(data.totals.debitUsd ?? 0)}</span>
                    ) : c.key === "finalBalance" ? (
                      <span className="text-blue-600 dark:text-blue-400 font-mono font-black">
                        {numberFmt(data.totals.balance)}
                      </span>
                    ) : (
                      ""
                    )}
                  </td>
                ))}
                <td />
                <td />
              </tr>
            </tfoot>
          )}
        </table>
        </HoverCellsArea>
      </div>

      {showCustomize && (
        <JournalReportingCustomize
          s={s}
          config={config}
          onClose={() => setShowCustomize(false)}
          onApply={(next) => {
            setConfig(next);
            setShowCustomize(false);
          }}
        />
      )}

      {showSaveView && (
        <Modal onClose={() => setShowSaveView(false)} dir={s.dir}>
          <h2 className="mb-3 text-lg font-semibold text-slate-800 dark:text-slate-100">{s.t("save_view_title", "Save Report View")}</h2>
          <label className="mb-2 block text-sm">
            {s.t("save_view_name", "View Name")}
            <input
              type="text"
              value={saveViewName}
              onChange={(e) => setSaveViewName(e.target.value)}
              placeholder={s.t("save_view_name_placeholder", "e.g. Daily Journal, Dubai Branch, USD Journal")}
              className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-800"
            />
          </label>
          <label className="mb-4 flex items-center gap-2 text-sm">
            <input type="checkbox" checked={saveViewPublic} onChange={(e) => setSaveViewPublic(e.target.checked)} />
            {s.t("save_view_public", "Share with all users (public)")}
          </label>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowSaveView(false)} className="rounded border border-slate-300 px-3 py-1.5 text-sm dark:border-slate-700">
              {s.t("save_view_cancel", "Cancel")}
            </button>
            <button type="button" onClick={handleSaveView} disabled={busyAction === "saveview" || !saveViewName.trim()} className="rounded bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">
              {s.t("save_view_save", "Save")}
            </button>
          </div>
        </Modal>
      )}

      {showEmail && (
        <Modal onClose={() => setShowEmail(false)} dir={s.dir}>
          <h2 className="mb-3 text-lg font-semibold text-slate-800 dark:text-slate-100">{s.t("email_title", "Email Report")}</h2>
          <label className="mb-4 block text-sm">
            {s.t("email_recipients", "Recipients (comma-separated)")}
            <input
              type="text"
              value={emailRecipients}
              onChange={(e) => setEmailRecipients(e.target.value)}
              placeholder={s.t("email_recipients_placeholder", "name@example.com, name2@example.com")}
              className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-800"
            />
          </label>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowEmail(false)} className="rounded border border-slate-300 px-3 py-1.5 text-sm dark:border-slate-700">
              {s.t("email_cancel", "Cancel")}
            </button>
            <button
              type="button"
              onClick={handleEmailSend}
              disabled={busyAction === "email" || !emailRecipients.trim()}
              className="rounded bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {busyAction === "email" ? s.t("email_sending", "Sending…") : s.t("email_send", "Send")}
            </button>
          </div>
        </Modal>
      )}

      {selectedDetailRow && (
        <ReportViewModal
          lang={s.lang}
          target={{
            table: selectedDetailRow.sourceTable === "roznamcha" ? "roznamcha_entries" : "ledger_posting_batches",
            id: selectedDetailRow.entryId,
            entryNo: selectedDetailRow.referenceNo || selectedDetailRow.voucherNo || selectedDetailRow.journalNo || selectedDetailRow.entryId.slice(0, 8)
          }}
          onClose={() => setSelectedDetailRow(null)}
          autoPrint={printOnOpen}
          onEdit={canEditRow(selectedDetailRow) ? () => editRow(selectedDetailRow) : undefined}
        />
      )}
    </div>
  );
}

function SelectFilter({
  label,
  value,
  onChange,
  options,
  allLabel
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: ReportMetaOption[];
  allLabel: string;
}) {
  return (
    <label className="flex flex-col text-xs text-slate-500">
      {label}
      <select value={value} onChange={(e) => onChange(e.target.value)} className="mt-1 rounded border border-slate-300 px-2 py-1 text-sm dark:border-slate-700 dark:bg-slate-800">
        <option value="">{allLabel}</option>
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name}
          </option>
        ))}
      </select>
    </label>
  );
}

function SelectStringFilter({
  label,
  value,
  onChange,
  options,
  allLabel
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: string[];
  allLabel: string;
}) {
  return (
    <label className="flex flex-col text-xs text-slate-500">
      {label}
      <select value={value} onChange={(e) => onChange(e.target.value)} className="mt-1 rounded border border-slate-300 px-2 py-1 text-sm dark:border-slate-700 dark:bg-slate-800">
        <option value="">{allLabel}</option>
        {options.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </select>
    </label>
  );
}

function Modal({ children, onClose, dir }: { children: React.ReactNode; onClose: () => void; dir: "rtl" | "ltr" }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
      <div dir={dir} className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl dark:bg-slate-900" onClick={(e) => e.stopPropagation()}>
        {children}
      </div>
    </div>
  );
}
