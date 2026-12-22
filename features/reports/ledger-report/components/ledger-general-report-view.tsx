"use client";

import { CurrencyName } from "@/components/i18n/currency-name";
import { localizeName } from "@/lib/i18n/transliteration";
import { SavedText } from "@/components/i18n/saved-text";
import { DownloadActionIcon, PdfActionIcon } from "@/components/ui/download-action-icon";
import { useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ChevronDown, Download, Loader2, MoreVertical, Printer, RefreshCcw, Search, ChevronRight, Globe, SlidersHorizontal, Info, Eye, Phone, Mail, MessageCircle, Filter, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SearchSelect, type SearchSelectOption } from "@/components/ui/search-select";
import { HoverCellsArea } from "@/components/ui/hover-cells-area";
import { ListBar } from "@/components/ui/list-bar";
import { ErpDatePicker } from "@/components/ui/erp-date-picker";
import { apiGet } from "@/lib/api/client";
import { cn } from "@/lib/utils";
import type { SupportedLanguage } from "@/lib/i18n/languages";
import { t } from "@/lib/i18n/ui";
import { openUniversalPrintReport } from "@/lib/reports/universal-print-engine";

import { DetailDrawer } from "@/components/ui/detail-drawer";
import {
  getLedgerStatement,
  type LedgerLookupRow,
  type LedgerReportScope,
  type LedgerStatementLine
} from "@/features/reports/ledger-report/ledger-report-api";
import { ProfessionalReportViewer, type ReportColumn } from "@/components/reports/professional-report-viewer";
import { UnifiedActionMenu } from "@/components/ui/unified-action-menu";
import { useActiveLanguage as useHeaderLanguage } from "@/lib/i18n/use-active-language";
import { translateHeader } from "@/lib/i18n/table-headers";
import { translateValue } from "@/lib/i18n/table-values";

type GeneralReportRow = LedgerLookupRow & {
  branch: string;
  status: "active" | "inactive";
  entries: number;
  debit: number;
  credit: number;
  balance: number;
  openingBalance?: number;
  balanceDate: string | null;
  lastActivityAt: string | null;
  lastReferenceNo: string | null;
  lastSource: "ledger" | "roznamcha" | null;
  lastDescription: string | null;
  lastEntryDate: string | null;
  usdDebit?: number;
  usdCredit?: number;
  usdBalance?: number;
};

type GeneralReportResponse = {
  reportScope: LedgerReportScope;
  generatedAt: string;
  filters: {
    q: string | null;
    scope: string | null;
    countryId: string | null;
    countryBranchId: string | null;
    cityBranchId: string | null;
    ledgerId: string | null;
    fromDate: string;
    toDate: string;
  };
  summary: {
    totalLedgers: number;
    activeLedgers: number;
    inactiveLedgers: number;
    entries: number;
    debit: number;
    credit: number;
    balance: number;
    usdDebit?: number;
    usdCredit?: number;
    usdBalance?: number;
    dailyDate?: string;
    dailyEntries?: number;
    dailyDebit?: number;
    dailyCredit?: number;
    dailyBalance?: number;
    dailyUsdDebit?: number;
    dailyUsdCredit?: number;
    dailyUsdBalance?: number;
    displayCurrency?: string;
    dominantCurrency?: string;
    mixedLocalCurrency?: boolean;
    reportScope?: LedgerReportScope;
    ledgerPostingsCount?: number;
    roznamchaEntriesCount?: number;
    lastEntryDateOverall?: string | null;
  };
  rows: GeneralReportRow[];
  selectedLedger: GeneralReportRow | null;
  statement: {
    found: boolean;
    header: LedgerLookupRow | null;
    lines: LedgerStatementLine[];
    totals: {
      entries: number;
      debit: number;
      credit: number;
      balance: number;
      usdDebit: number;
      usdCredit: number;
    };
  } | null;
};

type SessionInfo = {
  user: { id: string; email: string | null; fullName: string | null };
  roles: string[];
  scopes?: {
    isSuperAdmin?: boolean;
    countryIds?: string[];
    countryBranchIds?: string[];
    cityBranchIds?: string[];
  };
};

function fmtNumber(value: number) {
  const n = Number.isFinite(value) ? value : 0;
  return n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function fmtBalance(balance: number, normalBalance?: "debit" | "credit") {
  if (!balance) return { text: "0.00", isDr: false, isCr: false, color: "text-slate-500" };
  const isCredit = normalBalance === "debit" ? balance < 0 : balance > 0;
  const absBal = Math.abs(balance);
  return {
    text: `${fmtNumber(absBal)} ${isCredit ? "CR" : "DR"}`,
    isDr: !isCredit,
    isCr: isCredit,
    color: isCredit ? "text-emerald-600 dark:text-emerald-400" : "text-rose-500"
  };
}

function fmtRate(value: number) {
  const n = Number.isFinite(value) ? value : 0;
  return n ? n.toLocaleString(undefined, { minimumFractionDigits: 4, maximumFractionDigits: 8 }) : "-";
}

function safeText(value: string | null | undefined) {
  const v = (value ?? "").toString().trim();
  return v || "-";
}

function titleCase(input: string) {
  const v = input.trim();
  if (!v) return v;
  return v
    .split(/[\s_-]+/g)
    .filter(Boolean)
    .map((p) => p.slice(0, 1).toUpperCase() + p.slice(1))
    .join(" ");
}

function fmtKind(value: string | null | undefined) {
  const v = (value ?? "").toString().trim();
  return v ? titleCase(v) : "-";
}

function formatDateString(isoString?: string | null) {
  if (!isoString) return "-";
  try {
    return isoString.split("T")[0] || "-";
  } catch {
    return "-";
  }
}

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

function monthStartIso() {
  const d = new Date();
  d.setDate(1);
  return d.toISOString().slice(0, 10);
}

/**
 * Default lookback for the general report. "This month" is too narrow — early in a
 * month (or when bookkeeping is a few days behind) it yields zero rows, which
 * disables Print Preview and makes the report look broken. A 120-day window
 * reliably contains recent activity while staying performant.
 */
function defaultReportFromIso() {
  const d = new Date();
  d.setDate(d.getDate() - 120);
  return d.toISOString().slice(0, 10);
}

function yesterdayIso() {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return d.toISOString().slice(0, 10);
}

function weekStartIso() {
  const d = new Date();
  const day = d.getDay();
  const diff = (day + 6) % 7;
  d.setDate(d.getDate() - diff);
  return d.toISOString().slice(0, 10);
}

function normalizeForSearch(value: string) {
  return value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function buildLedgerOption(row: LedgerLookupRow, lang = "en"): SearchSelectOption {
  const branch = row.cityBranchName || row.countryBranchName || row.countryName || "";
  const shownName = localizeName(row.accountName || row.ledgerName, lang);
  const label = `${row.accountCode || row.ledgerCode} · ${shownName}${branch ? ` · ${branch}` : ""}`;
  const keywords = [
    row.ledgerCode,
    row.ledgerName,
    row.accountCode,
    row.accountName,
    row.companyName,
    row.countryName,
    row.stateName,
    row.cityName,
    branch,
    row.accountKind,
    row.ledgerCurrency
  ]
    .filter(Boolean)
    .join(" ");
  const balance = Number.isFinite(Number(row.currentBalance))
    ? `${row.ledgerCurrency || ""} ${Number(row.currentBalance).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`.trim()
    : "";
  const details = [
    [row.accountCode || row.ledgerCode, shownName].filter(Boolean).join(" · "),
    row.ledgerCode && row.ledgerCode !== row.accountCode ? row.ledgerCode : "",
    row.companyName,
    [row.accountKind, row.ledgerCurrency].filter(Boolean).join(" · "),
    [row.cityBranchName, row.countryBranchName, row.countryName].filter(Boolean).join(" · "),
    [row.cityName, row.stateName].filter(Boolean).join(" · "),
    row.address,
    balance
  ]
    .map((v) => String(v ?? "").trim())
    .filter(Boolean)
    .join("\n");
  return { value: row.ledgerId, label, keywords, details };
}

function buildBranchLabel(row: GeneralReportRow) {
  return row.branch || row.cityBranchName || row.countryBranchName || row.countryName || "-";
}

function getFlag(countryName?: string | null) {
  if (!countryName) return "🇦🇪";
  const cName = countryName.toLowerCase();
  if (cName.includes("uae") || cName.includes("united arab") || cName.includes("امارات")) return "🇦🇪";
  if (cName.includes("pakistan") || cName.includes("پاکستان")) return "🇵🇰";
  if (cName.includes("turkey") || cName.includes("تراکی")) return "🇹🇷";
  if (cName.includes("china") || cName.includes("چین")) return "🇨🇳";
  if (cName.includes("afghanistan") || cName.includes("افغانستان")) return "🇦🇫";
  if (cName.includes("iran") || cName.includes("ایران")) return "🇮🇷";
  return "🌐";
}

function badgeClass(status: "active" | "inactive") {
  return status === "active"
    ? "rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:border-emerald-900/40 dark:bg-emerald-950/30 dark:text-emerald-300"
    : "rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700 dark:border-rose-900/40 dark:bg-rose-950/30 dark:text-rose-300";
}

function exportCsv(filename: string, rows: string[][]) {
  const csv = rows
    .map((row) =>
      row
        .map((value) => {
          const v = String(value ?? "");
          return /[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
        })
        .join(",")
    )
    .join("\n");
  const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function LedgerReportView({
  lang,
  reportScope,
  pageTitle,
  initialLedgerId,
  initialFromDate,
  initialToDate
}: {
  lang: SupportedLanguage;
  /** "auto" resolves to the caller's real role (super_admin/country/branch) once the
   *  session loads - use this from the single canonical sidebar-linked route so every
   *  role sees the summary cards/labels for their OWN real scope, never a hard-coded one.
   *  Pass an explicit scope only from a page that intentionally forces one view. */
  reportScope: LedgerReportScope | "auto";
  pageTitle: string;
  initialLedgerId?: string | null;
  initialFromDate?: string | null;
  initialToDate?: string | null;
}) {
  const router = useRouter();
  const activeLang = useHeaderLanguage();
  const effectiveLang = activeLang || lang;
  const th = (label: string) => translateHeader(effectiveLang, label);
  const [loading, setLoading] = useState(true);
  const [loadingStatement, setLoadingStatement] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [showAllCountries, setShowAllCountries] = useState(false);
  const [accountSearch, setAccountSearch] = useState("");
  const [branchFilter, setBranchFilter] = useState("");
  const [selectedCountry, setSelectedCountry] = useState("");
  const [selectedUser, setSelectedUser] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "inactive">("all");
  // "Report Type" filter (Super Admin / Country layout) - a real filter on the account's
  // actual chart-of-accounts kind, not a cosmetic placeholder.
  const [accountKindFilter, setAccountKindFilter] = useState<"all" | "asset" | "liability" | "income" | "expense" | "equity">("all");
  const [datePreset, setDatePreset] = useState<"today" | "yesterday" | "this_week" | "this_month" | "custom">(
    initialFromDate || initialToDate ? "custom" : "this_month"
  );
  const [fromDate, setFromDate] = useState(initialFromDate ?? defaultReportFromIso());
  const [toDate, setToDate] = useState(initialToDate ?? todayIso());
  const [ledgerId, setLedgerId] = useState(initialLedgerId ?? "");
  const [menuOpen, setMenuOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [filterPanelOpen, setFilterPanelOpen] = useState(false);
  const [filtersOpenedForScope, setFiltersOpenedForScope] = useState(false);
  const [printMode, setPrintMode] = useState(false);
  const [sessionInfo, setSessionInfo] = useState<SessionInfo | null>(null);
  // Resolve "auto" to the caller's REAL role, derived from the same session info already
  // fetched for canViewConversionColumns - not the (previously hard-coded) prop. This is
  // what makes the one canonical sidebar route show the correct Super Admin / Country
  // Admin / Branch summary for whoever is actually signed in, instead of always the
  // Super Admin labels regardless of role.
  const effectiveScope: LedgerReportScope = useMemo(() => {
    if (reportScope !== "auto") return reportScope;
    const roles = (sessionInfo?.roles ?? []).map((role) => String(role).toLowerCase());
    if (sessionInfo?.scopes?.isSuperAdmin || roles.includes("super_admin")) return "super_admin";
    if (roles.some((r) => ["country_admin", "country_user"].includes(r))) return "country";
    if (!sessionInfo) return "branch"; // safest default before the session loads
    return "branch";
  }, [reportScope, sessionInfo]);
  const canViewConversionColumns = effectiveScope === "super_admin";
  // Super Admin / Country Admin see the full filter row open by default (matches the
  // approved reference design); Branch keeps the compact collapsed-behind-a-button style.
  // Only auto-opens ONCE per scope resolution so a manual "Hide Filters" click sticks.
  useEffect(() => {
    if (filtersOpenedForScope) return;
    if (effectiveScope === "super_admin" || effectiveScope === "country") {
      setFiltersOpen(true);
      setFiltersOpenedForScope(true);
    }
  }, [effectiveScope, filtersOpenedForScope]);
  const [scopeOverview, setScopeOverview] = useState<{ totalCountries: number; totalBranches: number; totalUsers: number; activeBranches: number } | null>(null);
  // Branch-details card (prototype card 2): selected branch + a best-effort directory (code, country, admin user) from the network view.
  const [card2BranchId, setCard2BranchId] = useState<string>("");
  const [branchDirectory, setBranchDirectory] = useState<Record<string, { code: string | null; country: string | null; users: Array<{ name: string; role: string }>; userCount: number }>>({});
  // Rendered only after mount so the server-rendered markup never disagrees with the
  // client's "now" (a live clock read during SSR vs. hydration a moment later was
  // triggering a React hydration-mismatch warning on every load).
  const [nowLabel, setNowLabel] = useState("");
  useEffect(() => {
    const update = () => setNowLabel(`${new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}, ${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: true })}`);
    update();
    const id = setInterval(update, 60000);
    return () => clearInterval(id);
  }, []);
  const [rows, setRows] = useState<GeneralReportRow[]>([]);
  const [summary, setSummary] = useState<GeneralReportResponse["summary"] | null>(null);
  const [generatedAt, setGeneratedAt] = useState<string | null>(null);
  const [statement, setStatement] = useState<GeneralReportResponse["statement"]>(null);
  const [selectedLedger, setSelectedLedger] = useState<GeneralReportRow | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  const [actionsSlot, setActionsSlot] = useState<Element | null>(null);
  useEffect(() => {
    setActionsSlot(document.getElementById("erp-page-actions-slot"));
  }, []);

  const countryOptions = useMemo(() => {
    const seen = new Map<string, string>();
    for (const row of rows) {
      if (row.countryId && row.countryName) {
        seen.set(row.countryId, row.countryName);
      }
    }
    const list = Array.from(seen.entries()).map(([value, label]) => ({ value, label }));
    return [{ value: "", label: t(effectiveLang, "lgr.all_countries", "All Countries") }, ...list];
  }, [rows, effectiveLang]);

  const branchOptions = useMemo(() => {
    const seen = new Map<string, string>();
    for (const row of rows) {
      const branchId = row.cityBranchId || row.countryBranchId;
      const branchName = row.cityBranchName || row.countryBranchName;
      if (branchId && branchName) {
        seen.set(branchId, branchName);
      }
    }
    const list = Array.from(seen.entries()).map(([value, label]) => ({ value, label }));
    return [{ value: "", label: t(effectiveLang, "lgr.all_branches", "All Branches") }, ...list];
  }, [rows, effectiveLang]);

  // Super Admin / Country layout: the filters live in one panel; the button shows what is applied.
  const statusFilterOptions = useMemo(
    () => [
      { value: "all", label: t(effectiveLang, "lgr.all_statuses", "All Statuses") },
      { value: "active", label: t(effectiveLang, "lgr.active", "Active") },
      { value: "inactive", label: t(effectiveLang, "lgr.inactive", "Inactive") }
    ],
    [effectiveLang]
  );
  const reportTypeOptions = useMemo(
    () => [
      { value: "all", label: th("All Types") },
      { value: "asset", label: th("Asset") },
      { value: "liability", label: th("Liability") },
      { value: "income", label: th("Income") },
      { value: "expense", label: th("Expense") },
      { value: "equity", label: th("Equity") }
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [effectiveLang]
  );
  const reportContextLabel =
    effectiveScope === "super_admin"
      ? th("Global (Super Admin)")
      : `${th("Country")} — ${(sessionInfo as any)?.scopes?.summary?.countryName || "—"}`;
  const activeFilterCount =
    (selectedCountry ? 1 : 0) + (branchFilter ? 1 : 0) + (statusFilter !== "all" ? 1 : 0) + (accountKindFilter !== "all" ? 1 : 0);
  const filterSummary = [
    reportContextLabel,
    effectiveScope === "country"
      ? null
      : countryOptions.find((o) => o.value === selectedCountry)?.label || t(effectiveLang, "lgr.all_countries", "All Countries"),
    branchFilter ? branchOptions.find((o) => o.value === branchFilter)?.label : null,
    statusFilter !== "all" ? statusFilterOptions.find((o) => o.value === statusFilter)?.label : null,
    accountKindFilter !== "all" ? reportTypeOptions.find((o) => o.value === accountKindFilter)?.label : null
  ]
    .filter(Boolean)
    .join(" · ");

  // Close the filters panel on Escape or a click outside it (a click inside a dropdown list of the panel stays open).
  useEffect(() => {
    if (!filterPanelOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setFilterPanelOpen(false);
    }
    function onMouseDown(e: MouseEvent) {
      const target = e.target as HTMLElement | null;
      const panel = document.getElementById("ledger-filters-panel");
      if (!target || (panel && panel.contains(target))) return;
      if (target.closest?.("[data-radix-popper-content-wrapper]")) return;
      setFilterPanelOpen(false);
    }
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousedown", onMouseDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mousedown", onMouseDown);
    };
  }, [filterPanelOpen]);

  const userOptions = useMemo(() => {
    const seen = new Set<string>();
    if (statement?.lines) {
      for (const line of statement.lines) {
        if (line.createdByName) seen.add(line.createdByName);
      }
    }
    const list = Array.from(seen).map((u) => ({ value: u, label: u }));
    return [{ value: "", label: t(effectiveLang, "lgr.all_users", "All Users") }, ...list];
  }, [statement?.lines]);

  const filteredLedgers = useMemo(() => {
    let list = rows;
    if (selectedCountry) {
      list = list.filter((row) => row.countryId === selectedCountry);
    }
    if (branchFilter) {
      list = list.filter((row) => row.cityBranchId === branchFilter || row.countryBranchId === branchFilter);
    }
    return list;
  }, [rows, selectedCountry, branchFilter]);

  const ledgerOptions = useMemo(() => filteredLedgers.map((row) => buildLedgerOption(row, effectiveLang)), [filteredLedgers, effectiveLang]);

  const displayedLines = useMemo(() => {
    if (!statement?.lines) return [];
    let list = statement.lines;
    if (selectedUser) {
      list = list.filter((line) => line.createdByName === selectedUser);
    }
    return list;
  }, [statement?.lines, selectedUser]);



  async function loadReport(nextLedgerId = ledgerId, nextAccountSearch = accountSearch) {
    setLoading(true);
    try {
      const qp = new URLSearchParams();
      qp.set("reportScope", effectiveScope);
      qp.set("fromDate", fromDate);
      qp.set("toDate", toDate);
      qp.set("limit", "250");
      if (nextLedgerId) qp.set("ledgerId", nextLedgerId);
      const qParts = [nextAccountSearch.trim(), branchFilter.trim()].filter(Boolean);
      if (qParts.length) qp.set("q", qParts.join(" "));

      const res = await apiGet<GeneralReportResponse>(`/api/erp/accounting/reports/ledger/general?${qp.toString()}`);
      setRows(res.rows ?? []);
      setSummary(res.summary ?? null);
      setGeneratedAt(res.generatedAt ?? null);
      setStatement(res.statement ?? null);
      setSelectedLedger(res.selectedLedger ?? null);
      if (res.selectedLedger?.ledgerId) setLedgerId(res.selectedLedger.ledgerId);
      setPage(1);
    } finally {
      setLoading(false);
    }
  }

  async function loadSelectedStatement(nextLedgerId: string) {
    if (!nextLedgerId) {
      setStatement(null);
      setSelectedLedger(null);
      setDrawerOpen(false);
      return;
    }

    setDrawerOpen(true);
    setLoadingStatement(true);
    try {
      const res = await getLedgerStatement({
        ledgerId: nextLedgerId,
        fromDate,
        toDate,
        limit: 5000,
        language: effectiveLang
      });
      setStatement({
        found: Boolean(res.header),
        header: res.header,
        lines: res.lines,
        totals: {
          entries: res.lines.length,
          debit: res.lines.reduce((sum, row) => sum + row.debit, 0),
          credit: res.lines.reduce((sum, row) => sum + row.credit, 0),
          balance: res.lines.length ? res.lines[res.lines.length - 1]!.runningBalance : 0,
          usdDebit: res.lines.reduce((sum, row) => sum + (row.debit > 0 ? (row.usdAmount || 0) : 0), 0),
          usdCredit: res.lines.reduce((sum, row) => sum + (row.credit > 0 ? (row.usdAmount || 0) : 0), 0)
        }
      });
      setSelectedLedger(res.header ? rows.find((row) => row.ledgerId === nextLedgerId) ?? null : null);
      setLedgerId(nextLedgerId);
    } finally {
      setLoadingStatement(false);
    }
  }

  useEffect(() => {
    fetch("/api/erp/auth/session", { credentials: "include" })
      .then((r) => r.json())
      // The endpoint replies { ok, data }, not the session object directly - reading
      // `info` itself (as this previously did) left roles/scopes always undefined, so
      // canViewConversionColumns (and now effectiveScope) silently fell back to the
      // most restrictive branch for every user, Super Admin included.
      .then((info) => setSessionInfo(info?.data ?? info))
      .catch(() => null);
  }, []);

  // Real, already-scoped (Super Admin=all / Country Admin=own country) country/branch/user
  // counts for the summary cards - reuses the existing country-overview report instead of
  // inventing a second aggregation, so the numbers always match Reports Hub exactly.
  useEffect(() => {
    apiGet<{ data: Array<{ totalBranches: number; activeBranches: number; totalUsers: number }> }>(
      `/api/erp/reports/super-admin?reportType=country-overview&lang=${lang}`
    )
      .then((json) => {
        const data = json?.data ?? [];
        setScopeOverview({
          totalCountries: data.length,
          totalBranches: data.reduce((sum, c) => sum + (c.totalBranches || 0), 0),
          activeBranches: data.reduce((sum, c) => sum + (c.activeBranches || 0), 0),
          totalUsers: data.reduce((sum, c) => sum + (c.totalUsers || 0), 0)
        });
      })
      .catch(() => null);
  }, [lang]);

  useEffect(() => {
    if (datePreset === "custom") return;
    if (datePreset === "today") {
      const d = todayIso();
      setFromDate(d);
      setToDate(d);
    } else if (datePreset === "yesterday") {
      const d = yesterdayIso();
      setFromDate(d);
      setToDate(d);
    } else if (datePreset === "this_week") {
      setFromDate(weekStartIso());
      setToDate(todayIso());
    } else {
      setFromDate(monthStartIso());
      setToDate(todayIso());
    }
  }, [datePreset]);

  useEffect(() => {
    // For reportScope="auto", effectiveScope defaults to "branch" until the real
    // session loads - skip the first fetch rather than firing it with a guessed scope
    // and never re-fetching once the real (possibly wider) scope is known.
    if (reportScope === "auto" && !sessionInfo) return;

    void loadReport(initialLedgerId ?? ledgerId, accountSearch);

    const handleSaved = () => {
      void loadReport(initialLedgerId ?? ledgerId, accountSearch);
    };

    window.addEventListener("erp:posting-saved", handleSaved);
    window.addEventListener("erp:posting-deleted", handleSaved);
    return () => {
      window.removeEventListener("erp:posting-saved", handleSaved);
      window.removeEventListener("erp:posting-deleted", handleSaved);
    };
  }, [reportScope === "auto" ? Boolean(sessionInfo) : true]);

  const displayRows = useMemo(() => {
    const q = normalizeForSearch(accountSearch.trim());
    let list = rows;
    if (selectedCountry) {
      list = list.filter((row) => row.countryId === selectedCountry);
    }
    if (branchFilter) {
      list = list.filter((row) => row.cityBranchId === branchFilter || row.countryBranchId === branchFilter);
    }
    if (statusFilter !== "all") {
      list = list.filter((row) => row.status === statusFilter);
    }
    if (accountKindFilter !== "all") {
      list = list.filter((row) => String(row.accountKind || "").toLowerCase() === accountKindFilter);
    }
    if (q) {
      list = list.filter((row) =>
        normalizeForSearch(
          [
            row.ledgerCode,
            row.ledgerName,
            row.accountCode,
            row.accountName,
            row.companyName,
            row.countryName,
            row.stateName,
            row.cityName,
            row.countryBranchName,
            row.cityBranchName
          ]
            .filter(Boolean)
            .join(" ")
        ).includes(q)
      );
    }
    return list;
  }, [accountSearch, branchFilter, rows, statusFilter, selectedCountry, accountKindFilter]);

  const pageCount = Math.max(1, Math.ceil(displayRows.length / pageSize));
  const tableRows = displayRows.slice((page - 1) * pageSize, page * pageSize);

  const totalLedgers = summary?.totalLedgers ?? rows.length;
  const activeLedgers = summary?.activeLedgers ?? rows.filter((row) => row.status === "active").length;
  const inactiveLedgers = summary?.inactiveLedgers ?? rows.filter((row) => row.status === "inactive").length;

  const countrySummaries = useMemo(() => {
    const map = new Map<string, { country: string; currency: string; activeAccounts: number; totalEntries: number; debit: number; credit: number; balance: number }>();
    for (const row of displayRows) {
      const c = row.countryName || "Unknown Country";
      if (!map.has(c)) {
        map.set(c, {
          country: c,
          currency: row.ledgerCurrency || "",
          activeAccounts: 0,
          totalEntries: 0,
          debit: 0,
          credit: 0,
          balance: 0
        });
      }
      const item = map.get(c)!;
      if (row.status === "active") item.activeAccounts += 1;
      item.totalEntries += row.entries || 0;
      item.debit += row.debit || 0;
      item.credit += row.credit || 0;
      item.balance += row.balance || 0;
      if (!item.currency && row.ledgerCurrency) {
        item.currency = row.ledgerCurrency;
      }
    }
    return Array.from(map.values()).sort((a, b) => a.country.localeCompare(b.country));
  }, [displayRows]);

  const countryDashboardData = useMemo(() => {
    const map = new Map<
      string,
      {
        name: string;
        currency: string;
        activeAccounts: number;
        entries: number;
        debit: number;
        credit: number;
        balance: number;
        usdDebit: number;
        usdCredit: number;
        usdBalance: number;
        branches: Set<string>;
        branchData: Map<string, { name: string; entries: number; debit: number; credit: number; balance: number }>;
      }
    >();

    for (const row of displayRows) {
      const countryName = row.countryName || "—";
      const branchName = row.cityBranchName || row.countryBranchName || row.branch || "—";
      const currency = row.ledgerCurrency || "";

      if (!map.has(countryName)) {
        map.set(countryName, {
          name: countryName,
          currency,
          activeAccounts: 0,
          entries: 0,
          debit: 0,
          credit: 0,
          balance: 0,
          usdDebit: 0,
          usdCredit: 0,
          usdBalance: 0,
          branches: new Set(),
          branchData: new Map()
        });
      }

      const cData = map.get(countryName)!;
      if (row.status === "active") cData.activeAccounts += 1;
      cData.entries += row.entries || 0;
      cData.debit += row.debit || 0;
      cData.credit += row.credit || 0;
      cData.balance += row.balance || 0;
      cData.usdDebit += (row as any).usdDebit || 0;
      cData.usdCredit += (row as any).usdCredit || 0;
      cData.usdBalance += (row as any).usdBalance || 0;
      cData.branches.add(branchName);

      if (!cData.branchData.has(branchName)) {
        cData.branchData.set(branchName, {
          name: branchName,
          entries: 0,
          debit: 0,
          credit: 0,
          balance: 0
        });
      }

      const bData = cData.branchData.get(branchName)!;
      bData.entries += row.entries || 0;
      bData.debit += row.debit || 0;
      bData.credit += row.credit || 0;
      bData.balance += row.balance || 0;
    }

    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [displayRows]);


  // Account-status buckets for the prototype's "Account status" card.
  // Owner mapping: open = active, blocked = archived, in process = pending_approval.
  const statusByGroup = useMemo(() => {
    const groups = new Map<string, { key: string; label: string; code: string | null; total: number; open: number; blocked: number; inProcess: number }>();
    const bump = (key: string, label: string, code: string | null, st: string | null | undefined) => {
      if (!groups.has(key)) groups.set(key, { key, label, code, total: 0, open: 0, blocked: 0, inProcess: 0 });
      const g = groups.get(key)!;
      g.total += 1;
      const s = String(st || "").toLowerCase();
      if (s === "active") g.open += 1;
      else if (s === "archived") g.blocked += 1;
      else if (s === "pending_approval") g.inProcess += 1;
    };
    for (const row of displayRows) {
      if (effectiveScope === "super_admin") {
        bump(row.countryName || "\u2014", row.countryName || "\u2014", null, row.accountStatus);
      } else {
        const name = row.cityBranchName || row.countryBranchName || buildBranchLabel(row) || "\u2014";
        const code = (row as any).cityBranchCode || (row as any).countryBranchCode || (row as any).branchCode || null;
        bump(effectiveScope === "branch" ? "__branch__" : (code || name), name, code, (row as any).accountStatus);
      }
    }
    const list = Array.from(groups.values()).sort((a, b) => a.label.localeCompare(b.label));
    const totals = list.reduce((acc, g) => ({ total: acc.total + g.total, open: acc.open + g.open, blocked: acc.blocked + g.blocked, inProcess: acc.inProcess + g.inProcess }), { total: 0, open: 0, blocked: 0, inProcess: 0 });
    return { list, totals };
  }, [displayRows, effectiveScope]);

  // Distinct branches present in the data, for the Branch-details card selector.
  const card2BranchOptions = useMemo(() => {
    const map = new Map<string, { id: string; name: string; code: string | null; countryId: string | null; countryName: string | null }>();
    for (const row of displayRows) {
      const id = row.cityBranchId || row.countryBranchId;
      if (!id) continue;
      if (!map.has(id)) {
        map.set(id, {
          id,
          name: row.cityBranchName || row.countryBranchName || buildBranchLabel(row) || "\u2014",
          code: (row as any).cityBranchCode || (row as any).countryBranchCode || (row as any).branchCode || null,
          countryId: row.countryId,
          countryName: row.countryName
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [displayRows]);

  const card2Branch = useMemo(() => card2BranchOptions.find((b) => b.id === card2BranchId) ?? card2BranchOptions[0] ?? null, [card2BranchOptions, card2BranchId]);

  // Best-effort: load the selected branch's country network once to show the branch code, country and admin user.
  useEffect(() => {
    const countryId = card2Branch?.countryId;
    if (!countryId || branchDirectory[`c:${countryId}`]) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await apiGet<any>(`/api/branch-management/network-view?type=country&id=${encodeURIComponent(countryId)}`);
        const data = (res as any)?.data ?? res;
        const countryName = data?.country?.name ?? null;
        const entries: Record<string, { code: string | null; country: string | null; users: Array<{ name: string; role: string }>; userCount: number }> = {};
        for (const b of (data?.branches ?? []) as any[]) {
          entries[b.id] = {
            code: b.code ?? null,
            country: countryName,
            userCount: Number(b.users) || 0,
            users: b.admin?.name ? [{ name: b.admin.name, role: t(effectiveLang, "lgen.branch_admin", "Branch Admin") }] : []
          };
        }
        entries[`c:${countryId}`] = { code: null, country: countryName, users: [], userCount: 0 };
        if (!cancelled) setBranchDirectory((prev) => ({ ...prev, ...entries }));
      } catch { /* best effort — card falls back to data already on the report rows */ }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [card2Branch?.countryId]);

  // Real account-type breakdown for the Branch-scope "Branch Scope Report" card, grouped
  // by the actual account_kind enum (asset/liability/equity/income/expense) rather than a
  // Customer/Supplier split this data model doesn't record.
  const accountKindCounts = useMemo(() => {
    let asset = 0;
    let liability = 0;
    let other = 0;
    for (const row of displayRows) {
      const kind = String(row.accountKind || "").toLowerCase();
      if (kind === "asset") asset += 1;
      else if (kind === "liability") liability += 1;
      else other += 1;
    }
    return { total: displayRows.length, asset, liability, other };
  }, [displayRows]);

  function openPrint(autoPrint: boolean) {
    const tt = (key: string, fallback: string) => t(activeLang as never, key as never, fallback);
    const tr = (label: string) => translateHeader(activeLang, label);
    openUniversalPrintReport({
      title: tt("prof.ledger_report", "Ledger General Report"),
      subtitle: tt("jrn.roznamcha_journal", "Ledger Report"),
      lang: activeLang,
      moduleType: "ledger",
      orientation: "landscape",
      autoPrint,
      scope: {
        scopeLevel: tt("prof.ledger_report", "Ledger General Report"),
        dateRange: `${fromDate} → ${toDate}`,
        userName: sessionInfo?.user?.fullName || sessionInfo?.user?.email || "",
        country: (sessionInfo as any)?.scopes?.summary?.countryName || "",
        branch: (sessionInfo as any)?.scopes?.summary?.branchDisplayName || (sessionInfo as any)?.scopes?.summary?.branchName || "",
      },
      kpis: (() => {
        const g = effectiveScope === "super_admin";
        const c = g ? "USD" : (summary?.displayCurrency || "");
        const sfx = c ? ` (${c})` : "";
        return [
          { label: tt("jrn.entry_count", "Total Entries"), value: summary?.entries ?? 0, color: "blue" as const },
          { label: tt("lgr.total_debit", "Total Debit") + sfx, value: g ? (summary?.usdDebit ?? 0) : (summary?.debit ?? 0), color: "amber" as const },
          { label: tt("lgr.total_credit", "Total Credit") + sfx, value: g ? (summary?.usdCredit ?? 0) : (summary?.credit ?? 0), color: "emerald" as const },
          { label: tt("lgr.balance", "Balance") + sfx, value: g ? (summary?.usdBalance ?? 0) : (summary?.balance ?? 0), color: "purple" as const },
          { label: tt("lgr.daily_credit", "Daily Credit") + sfx, value: g ? (summary?.dailyUsdCredit ?? 0) : (summary?.dailyCredit ?? 0), color: "emerald" as const },
          { label: tt("lgr.daily_debit", "Daily Debit") + sfx, value: g ? (summary?.dailyUsdDebit ?? 0) : (summary?.dailyDebit ?? 0), color: "amber" as const },
          { label: tt("lgr.daily_balance", "Daily Balance") + sfx, value: g ? (summary?.dailyUsdBalance ?? 0) : (summary?.dailyBalance ?? 0), color: "purple" as const },
        ];
      })(),
      filters: [
        { label: tr("Report Scope"), value: effectiveScope === "super_admin" ? tt("report.scope_global", "Global") : effectiveScope === "country" ? tt("report.scope_country", "Country") : tt("report.scope_branch", "Branch") },
        { label: tr("Date Range"), value: `${fromDate} → ${toDate}` },
        { label: tt("lgr.daily_for", "Daily · for"), value: summary?.dailyDate || toDate },
      ],
      columns: [
        { key: "sno", label: tt("rozrep.sno", "S.No"), width: "4%" },
        { key: "country", label: tt("rozrep.country", "Country"), width: "9%" },
        { key: "branch", label: tt("rozrep.branch", "Branch"), width: "11%" },
        { key: "accountNo", label: tt("rozrep.account_no", "Account No"), width: "10%" },
        { key: "accountName", label: tt("rozrep.account_name", "Account Name"), width: "15%" },
        { key: "currency", label: tt("lgr.orig_currency", "Original Currency"), align: "center", width: "7%" },
        { key: "entries", label: tt("jrn.entry_count", "Entries"), align: "right", format: "number", width: "6%" },
        { key: "debit", label: tt("rozrep.debit", "Debit"), align: "right", format: "currency", width: "9%" },
        { key: "credit", label: tt("rozrep.credit", "Credit"), align: "right", format: "currency", width: "9%" },
        { key: "balance", label: tt("rozrep.balance", "Balance"), align: "right", format: "currency", width: "9%" },
        ...(effectiveScope === "super_admin"
          ? [
              { key: "usdDebit", label: tt("lgr.debit_usd", "Debit (USD)"), align: "right" as const, format: "currency" as const, width: "9%" },
              { key: "usdCredit", label: tt("lgr.credit_usd", "Credit (USD)"), align: "right" as const, format: "currency" as const, width: "9%" },
              { key: "usdBalance", label: tt("lgr.balance_usd", "Balance (USD)"), align: "right" as const, format: "currency" as const, width: "9%" },
            ]
          : []),
      ],
      rows: (displayRows as any[]).map((row, index) => ({
        sno: index + 1,
        country: row.countryName || "-",
        branch: buildBranchLabel(row),
        accountNo: row.accountCode || row.ledgerCode || "-",
        accountName: row.accountName || row.ledgerName || "-",
        currency: row.ledgerCurrency || "-",
        entries: row.entries ?? 0,
        debit: row.debit ?? 0,
        credit: row.credit ?? 0,
        balance: row.balance ?? 0,
        usdDebit: row.usdDebit ?? 0,
        usdCredit: row.usdCredit ?? 0,
        usdBalance: row.usdBalance ?? 0,
      })),
      totals:
        effectiveScope === "super_admin"
          ? { debit: summary?.usdDebit ?? 0, credit: summary?.usdCredit ?? 0, balance: summary?.usdBalance ?? 0 }
          : { debit: summary?.debit ?? 0, credit: summary?.credit ?? 0, balance: summary?.balance ?? 0 },
      showSignatures: false,
    });
  }

  function exportReportCsv() {
    const rowsCsv = [
      [
        "S.No",
        "Country",
        "Branch",
        "Account No",
        "Account Name",
        "Entries",
        "Opening Bal",
        "Debit",
        "Credit",
        "Created Date",
        "Last Entry Date",
        "Balance"
      ],
      ...displayRows.map((row, index) => [
        String(index + 1),
        row.countryName || "-",
        buildBranchLabel(row),
        row.accountCode || row.ledgerCode || "-",
        row.accountName || row.ledgerName || "-",
        String(row.entries ?? 0),
        fmtNumber(row.openingBalance ?? 0),
        fmtNumber(row.debit ?? 0),
        fmtNumber(row.credit ?? 0),
        formatDateString(row.createdAt),
        formatDateString(row.lastEntryDate),
        fmtNumber(row.balance ?? 0)
      ])
    ];
    exportCsv(`ledger-general-report_${new Date().toISOString().slice(0, 10)}.csv`, rowsCsv);
  }

  function resetFilters() {
    setAccountSearch("");
    setBranchFilter("");
    setStatusFilter("all");
    setAccountKindFilter("all");
    setSelectedCountry("");
    setSelectedUser("");
    setDatePreset("this_month");
    setFromDate(monthStartIso());
    setToDate(todayIso());
    setLedgerId("");
    setStatement(null);
    setSelectedLedger(null);
    setPage(1);
    void loadReport("", "");
  }

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setMenuOpen(false);
    }
    function onMouseDown(e: MouseEvent) {
      const el = document.getElementById("ledger-actions-menu");
      if (el && !el.contains(e.target as Node)) setMenuOpen(false);
    }
    if (menuOpen) {
      document.addEventListener("keydown", onKeyDown);
      document.addEventListener("mousedown", onMouseDown);
      return () => {
        document.removeEventListener("keydown", onKeyDown);
        document.removeEventListener("mousedown", onMouseDown);
      };
    }
  }, [menuOpen]);

  return (
    <div className="w-full bg-slate-50/50 dark:bg-background text-foreground animate-in fade-in duration-200">
      {actionsSlot && createPortal(
        <div className="flex items-center gap-2">
          <Button type="button" variant="ghost" size="sm" className="gap-2" onClick={() => router.back()}>
            <ChevronRight className="h-4 w-4 rotate-180" aria-hidden />
            {t(effectiveLang, "ledger.back", "Back")}
          </Button>
          <Button type="button" variant="outline" size="sm" className="gap-2" onClick={() => setFiltersOpen((v) => !v)}>
            <Search className="h-4 w-4" aria-hidden />
            {filtersOpen ? t(effectiveLang, "ledger.hide_filters", "Hide Filters") : t(effectiveLang, "ledger.search_filters", "Search / Filters")}
          </Button>
        </div>,
        actionsSlot
      )}
      <div className="w-full max-w-none px-4 sm:px-6 py-4 space-y-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <ReportHeader
          title={pageTitle}
          scope={effectiveScope}
        />
        {/* Account Details moved to Header area */}
        {selectedLedger ? (
          <div className="flex items-center gap-3 rounded-lg border bg-slate-50/50 p-2 px-3 shadow-sm dark:bg-slate-900/50">
            <div className="text-sm">
              <span className="text-muted-foreground">{t(lang, "ledger.lgrv_account_colon", "Account:")}</span>
              <span className="font-bold">{selectedLedger.accountName || selectedLedger.ledgerName || "-"}</span>
            </div>
            <span className={badgeClass(selectedLedger.status === "inactive" ? "inactive" : "active")}>
              {selectedLedger.status === "inactive" ? "Inactive" : "Active"}
            </span>
            <Button type="button" variant="outline" size="sm" className="ml-2 gap-2" onClick={() => {
              if (selectedLedger && (selectedLedger.accountCode || selectedLedger.ledgerCode)) {
                router.push(`/dashboard/ledger/new?account=${encodeURIComponent(selectedLedger.accountCode || selectedLedger.ledgerCode)}`);
              } else if (selectedLedger?.ledgerId) {
                void loadSelectedStatement(selectedLedger.ledgerId);
              }
            }}>
              {t(lang, "ledger.view_ledger", "View Ledger")}
            </Button>
          </div>
        ) : null}
      </div>

      {effectiveScope === "branch" ? (
        <div className="space-y-2 print:hidden">
          {/* Always-visible compact summary row - matches the Branch reference exactly */}
          <div className="flex flex-wrap items-center gap-3 rounded-lg border bg-card px-3 py-2 shadow-sm">
            <Button type="button" variant="outline" size="sm" className="gap-1.5" onClick={() => setFiltersOpen((v) => !v)}>
              <SlidersHorizontal className="h-3.5 w-3.5" />
              {th("Ledger Filters")}
              <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", filtersOpen && "rotate-180")} />
            </Button>
            <span className="hidden sm:inline text-slate-300 dark:text-slate-700">|</span>
            <span className="flex min-w-0 items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400">
              <Info className="h-3.5 w-3.5 shrink-0 text-slate-400" />
              <span className="break-words">
                {(sessionInfo as any)?.scopes?.summary?.countryName || "—"} / {(sessionInfo as any)?.scopes?.summary?.branchDisplayName || (sessionInfo as any)?.scopes?.summary?.branchName || "—"} / {th("All Locations")} / {fromDate} → {toDate}
              </span>
            </span>
            <div className="ml-auto flex items-center gap-2">
              <Button type="button" variant="outline" size="sm" className="gap-1.5" onClick={() => void loadReport(ledgerId, accountSearch)} disabled={loading}>
                <RefreshCcw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
                {t(lang, "common.refresh", "Refresh")}
              </Button>
              <div id="ledger-actions-menu" className="relative">
                <Button type="button" variant="default" size="sm" className="gap-1.5 bg-blue-600 hover:bg-blue-700" onClick={() => setMenuOpen((v) => !v)}>
                  <Download className="h-3.5 w-3.5" />
                  {th("Export")}
                  <ChevronDown className="h-3.5 w-3.5" />
                </Button>
                {menuOpen ? (
                  <div className="absolute right-0 top-full z-20 mt-2 w-56 overflow-hidden rounded-xl border bg-background shadow-xl bg-white text-slate-900 dark:bg-slate-900 dark:text-slate-100">
                    <MenuAction icon={<Printer className="h-4 w-4" />} label={t(effectiveLang, "ledger.print")} onClick={() => openPrint(true)} />
                    <MenuAction icon={<PdfActionIcon className="h-4 w-4" />} label={t(lang, "ledger.lgrv_pdf_export", "PDF Export")} onClick={() => openPrint(false)} />
                    <MenuAction icon={<DownloadActionIcon className="h-4 w-4" />} label={t(effectiveLang, "ledger.export_csv")} onClick={exportReportCsv} />
                    <MenuAction
                      icon={<Search className="h-4 w-4" />}
                      label={t(lang, "ledger.view_ledger", "View Ledger")}
                      onClick={() => {
                        setMenuOpen(false);
                        if (selectedLedger && (selectedLedger.accountCode || selectedLedger.ledgerCode)) {
                          router.push(`/dashboard/ledger/new?account=${encodeURIComponent(selectedLedger.accountCode || selectedLedger.ledgerCode)}`);
                        } else if (selectedLedger?.ledgerId) {
                          void loadSelectedStatement(selectedLedger.ledgerId);
                        }
                      }}
                    />
                    <MenuAction
                      icon={<ChevronDown className="h-4 w-4" />}
                      label={t(lang, "ledger.lgrv_open_journal", "Open Journal")}
                      onClick={() => {
                        setMenuOpen(false);
                        if (selectedLedger && (selectedLedger.accountCode || selectedLedger.ledgerCode)) {
                          router.push(`/dashboard/ledger/new?account=${encodeURIComponent(selectedLedger.accountCode || selectedLedger.ledgerCode)}`);
                        } else if (selectedLedger?.ledgerId) {
                          void loadSelectedStatement(selectedLedger.ledgerId);
                        }
                      }}
                    />
                    <MenuAction
                      icon={<RefreshCcw className="h-4 w-4" />}
                      label={t(lang, "ledger.lgrv_account_activity", "Account Activity")}
                      onClick={() => {
                        setMenuOpen(false);
                        if (selectedLedger && (selectedLedger.accountCode || selectedLedger.ledgerCode)) {
                          router.push(`/dashboard/ledger/new?account=${encodeURIComponent(selectedLedger.accountCode || selectedLedger.ledgerCode)}`);
                        } else if (selectedLedger?.ledgerId) {
                          void loadSelectedStatement(selectedLedger.ledgerId);
                        }
                      }}
                    />
                  </div>
                ) : null}
              </div>
            </div>
          </div>

          {filtersOpen ? (
            <div className="rounded-lg border bg-card p-3 shadow-sm">
              <div className="flex flex-wrap items-center gap-2">
                <div className="w-full md:w-[320px]">
                  <SearchSelect
                    label=""
                    value={ledgerId}
                    placeholder={t(effectiveLang, "ledger.select_account_ph")}
                    options={ledgerOptions}
                    optionHoverDetails
                    onValueChange={(value) => {
                      setLedgerId(value);
                      void loadSelectedStatement(value);
                    }}
                    onOpenChange={(open) => {
                      if (open) setMenuOpen(false);
                    }}
                  />
                </div>
                <div className="w-full md:w-[150px]">
                  <SearchSelect
                    label=""
                    value={selectedCountry}
                    placeholder={t(lang, "common.all_countries", "All Countries")}
                    options={countryOptions}
                    onValueChange={(value) => {
                      setSelectedCountry(value);
                      setLedgerId("");
                    }}
                  />
                </div>
                <div className="w-full md:w-[160px]">
                  <SearchSelect
                    label=""
                    value={branchFilter}
                    placeholder={t(effectiveLang, "ledger.all_branches")}
                    options={branchOptions}
                    onValueChange={(value) => {
                      setBranchFilter(value);
                      setLedgerId("");
                    }}
                  />
                </div>
                <div className="w-full md:w-[150px]">
                  <SearchSelect
                    label=""
                    value={selectedUser}
                    placeholder={t(lang, "report.filter_all_users", "All Users")}
                    options={userOptions}
                    onValueChange={(value) => {
                      setSelectedUser(value);
                    }}
                    disabled={!statement?.lines?.length}
                  />
                </div>
                <div className="w-full md:w-[130px]">
                  <SearchSelect
                    label=""
                    value={statusFilter}
                    placeholder={t(lang, "common.all_statuses", "All Statuses")}
                    options={[
                      { value: "all", label: t(effectiveLang, "lgr.all_statuses", "All Statuses") },
                      { value: "active", label: t(effectiveLang, "lgr.active", "Active") },
                      { value: "inactive", label: t(effectiveLang, "lgr.inactive", "Inactive") }
                    ]}
                    onValueChange={(value) => {
                      setStatusFilter(value as "all" | "active" | "inactive");
                    }}
                  />
                </div>
                <div className="w-full md:w-[17rem]">
                  <ErpDatePicker
                    mode="range"
                    lang={lang}
                    value={{ from: fromDate || null, to: toDate || null }}
                    onApply={(v) => {
                      setDatePreset("custom");
                      setFromDate(v.from ?? monthStartIso());
                      setToDate(v.to ?? todayIso());
                      void loadReport(ledgerId, accountSearch);
                    }}
                  />
                </div>
                <div className="w-full md:w-[180px]">
                  <Input
                    className="h-10 text-xs border-slate-300 dark:border-slate-700"
                    value={accountSearch}
                    onChange={(e) => setAccountSearch(e.target.value)}
                    placeholder={t(lang, "ledger.lgrv_filter_text_ph", "Filter text...")}
                  />
                </div>
                <Button
                  type="button"
                  onClick={() => void loadReport(ledgerId, accountSearch)}
                  disabled={loading}
                  className="h-10 gap-2 bg-[#0F172A] hover:bg-slate-800 text-white dark:bg-sky-600 dark:hover:bg-sky-700 font-bold px-4 shadow-sm"
                >
                  {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
                  Apply
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={resetFilters}
                  disabled={loading}
                  className="h-10 font-semibold text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  {t(lang, "common.reset", "Reset")}
                </Button>
              </div>
            </div>
          ) : null}
        </div>
      ) : (
        <div className="relative rounded-xl border border-slate-200 bg-white p-3 shadow-sm print:hidden dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center gap-2">
            {/* Search */}
            <label className="flex h-11 min-w-[140px] flex-[1_1_160px] items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 dark:border-slate-700 dark:bg-slate-950">
              <Search className="h-4 w-4 shrink-0 text-slate-500" aria-hidden />
              <span className="sr-only">{th("Search")}</span>
              <Input
                className="h-9 border-0 bg-transparent px-0 text-[13px] shadow-none focus-visible:ring-0"
                value={accountSearch}
                onChange={(e) => setAccountSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void loadReport(ledgerId, accountSearch);
                }}
                placeholder={t(lang, "ledger.lgrv_filter_text_ph", "Filter text...")}
              />
            </label>

            {/* Date Range — From → To calendar with Today / Yesterday / This Week / This Month presets */}
            <div className="w-full sm:w-[15.5rem]">
              <ErpDatePicker
                mode="range"
                lang={lang}
                align="start"
                presets={["today", "yesterday", "this_week", "this_month", "last_month"]}
                clearable={false}
                triggerClassName="h-11 rounded-lg border-slate-200 text-[13px] font-semibold dark:border-slate-700"
                value={{ from: fromDate || null, to: toDate || null }}
                onApply={(v) => {
                  setDatePreset("custom");
                  setFromDate(v.from ?? monthStartIso());
                  setToDate(v.to ?? todayIso());
                  void loadReport(ledgerId, accountSearch);
                }}
              />
            </div>

            {/* Filters — one button, opens a panel with Report Context / Country / Branch / Status / Report Type */}
            <div id="ledger-filters-panel">
              <button
                type="button"
                aria-expanded={filterPanelOpen}
                onClick={() => {
                  setMenuOpen(false);
                  setFilterPanelOpen((v) => !v);
                }}
                className={cn(
                  "flex h-11 max-w-[15rem] items-center gap-2 rounded-lg border px-3 text-start transition-colors",
                  filterPanelOpen
                    ? "border-blue-600 bg-blue-50 dark:border-sky-500 dark:bg-sky-950/40"
                    : "border-slate-200 bg-white hover:border-slate-300 dark:border-slate-700 dark:bg-slate-950"
                )}
              >
                <Filter className="h-4 w-4 shrink-0 text-blue-600 dark:text-sky-400" aria-hidden />
                <span className="flex min-w-0 flex-col leading-tight">
                  <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">{th("Filters")}</span>
                  <span className="break-words text-[13px] font-semibold text-slate-900 dark:text-slate-100">{filterSummary}</span>
                </span>
                {activeFilterCount > 0 ? (
                  <span className="inline-flex h-5 min-w-[1.25rem] items-center justify-center rounded-full bg-blue-600 px-1.5 text-[11px] font-bold text-white">
                    {activeFilterCount}
                  </span>
                ) : null}
                <ChevronDown className={cn("h-3.5 w-3.5 shrink-0 text-slate-500 transition-transform", filterPanelOpen && "rotate-180")} aria-hidden />
              </button>

              {filterPanelOpen ? (
                <div
                  role="dialog"
                  aria-label={th("Filters")}
                  className="absolute end-3 top-full z-30 mt-2 w-[min(44rem,calc(100vw-2rem))] rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-700 dark:bg-slate-900"
                >
                  <div className="mb-4 flex items-center justify-between">
                    <h2 className="text-[15px] font-bold text-slate-900 dark:text-slate-100">{th("Filters")}</h2>
                    <button
                      type="button"
                      aria-label={t(lang, "common.close", "Close")}
                      onClick={() => setFilterPanelOpen(false)}
                      className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300"
                    >
                      <X className="h-4 w-4" aria-hidden />
                    </button>
                  </div>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="flex flex-col gap-1.5">
                      <Label className="text-[12px] font-semibold text-slate-600 dark:text-slate-300">{th("Report Context")}</Label>
                      <div className="flex h-10 items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-3 text-xs font-bold text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200">
                        <Globe className="h-3.5 w-3.5 text-blue-600" aria-hidden />
                        {reportContextLabel}
                      </div>
                    </div>
                    {effectiveScope === "country" ? (
                      <div className="flex flex-col gap-1.5">
                        <Label className="text-[12px] font-semibold text-slate-600 dark:text-slate-300">{th("Country")}</Label>
                        <div className="flex h-10 items-center rounded-md border border-slate-200 bg-slate-50 px-3 text-xs font-bold text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200">
                          {(sessionInfo as any)?.scopes?.summary?.countryName || "—"}
                        </div>
                      </div>
                    ) : (
                      <SearchSelect
                        label={th("Country")}
                        value={selectedCountry}
                        placeholder={t(lang, "common.all_countries", "All Countries")}
                        options={countryOptions}
                        onValueChange={(value) => {
                          setSelectedCountry(value);
                          setLedgerId("");
                        }}
                      />
                    )}
                    <SearchSelect
                      label={th("Branch")}
                      value={branchFilter}
                      placeholder={t(effectiveLang, "ledger.all_branches")}
                      options={branchOptions}
                      onValueChange={(value) => {
                        setBranchFilter(value);
                        setLedgerId("");
                      }}
                    />
                    <SearchSelect
                      label={th("Status")}
                      value={statusFilter}
                      placeholder={t(lang, "common.all_statuses", "All Statuses")}
                      options={statusFilterOptions}
                      onValueChange={(value) => setStatusFilter(value as "all" | "active" | "inactive")}
                    />
                    <SearchSelect
                      label={th("Report Type")}
                      value={accountKindFilter}
                      placeholder={th("All Types")}
                      options={reportTypeOptions}
                      onValueChange={(value) => setAccountKindFilter(value as typeof accountKindFilter)}
                    />
                  </div>
                  <div className="mt-5 flex justify-end gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={resetFilters}
                      disabled={loading}
                      className="h-10 font-semibold text-slate-700 dark:text-slate-200"
                    >
                      {t(lang, "common.reset", "Reset")}
                    </Button>
                    <Button
                      type="button"
                      onClick={() => {
                        setFilterPanelOpen(false);
                        void loadReport(ledgerId, accountSearch);
                      }}
                      disabled={loading}
                      className="h-10 gap-2 bg-blue-600 px-5 font-bold text-white hover:bg-blue-700"
                    >
                      {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
                      {th("Apply Filters")}
                    </Button>
                  </div>
                </div>
              ) : null}
            </div>

            <Button
              type="button"
              onClick={() => void loadReport(ledgerId, accountSearch)}
              disabled={loading}
              className="h-11 gap-2 rounded-lg bg-blue-600 px-3 font-bold text-white shadow-sm hover:bg-blue-700"
            >
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
              {th("Apply Filters")}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={resetFilters}
              disabled={loading}
              className="h-11 rounded-lg font-semibold text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              {t(lang, "common.reset", "Reset")}
            </Button>
            <div id="ledger-actions-menu" className="relative">
              <Button
                type="button"
                variant="outline"
                className="h-11 rounded-lg gap-1.5 font-semibold text-slate-800 dark:text-slate-100 border-slate-300 dark:border-slate-700 bg-slate-900 text-white hover:bg-slate-800 dark:bg-slate-900 shadow-xs"
                onClick={() => setMenuOpen((v) => !v)}
              >
                <MoreVertical className="h-4 w-4" />
                {th("Export / Actions")}
                <ChevronDown className="h-3.5 w-3.5" />
              </Button>
              {menuOpen ? (
                <div className="absolute right-0 top-full z-20 mt-2 w-56 overflow-hidden rounded-xl border bg-background shadow-xl bg-white text-slate-900 dark:bg-slate-900 dark:text-slate-100">
                  <MenuAction icon={<Printer className="h-4 w-4" />} label={t(effectiveLang, "ledger.print")} onClick={() => openPrint(true)} />
                  <MenuAction icon={<PdfActionIcon className="h-4 w-4" />} label={t(lang, "ledger.lgrv_pdf_export", "PDF Export")} onClick={() => openPrint(false)} />
                  <MenuAction icon={<DownloadActionIcon className="h-4 w-4" />} label={t(effectiveLang, "ledger.export_csv")} onClick={exportReportCsv} />
                  <MenuAction
                    icon={<Search className="h-4 w-4" />}
                    label={t(lang, "ledger.view_ledger", "View Ledger")}
                    onClick={() => {
                      setMenuOpen(false);
                      if (selectedLedger && (selectedLedger.accountCode || selectedLedger.ledgerCode)) {
                        router.push(`/dashboard/ledger/new?account=${encodeURIComponent(selectedLedger.accountCode || selectedLedger.ledgerCode)}`);
                      } else if (selectedLedger?.ledgerId) {
                        void loadSelectedStatement(selectedLedger.ledgerId);
                      }
                    }}
                  />
                  <MenuAction
                    icon={<RefreshCcw className="h-4 w-4" />}
                    label={t(lang, "ledger.lgrv_account_activity", "Account Activity")}
                    onClick={() => {
                      setMenuOpen(false);
                      if (selectedLedger && (selectedLedger.accountCode || selectedLedger.ledgerCode)) {
                        router.push(`/dashboard/ledger/new?account=${encodeURIComponent(selectedLedger.accountCode || selectedLedger.ledgerCode)}`);
                      } else if (selectedLedger?.ledgerId) {
                        void loadSelectedStatement(selectedLedger.ledgerId);
                      }
                    }}
                  />
                </div>
              ) : null}
            </div>
          </div>
        </div>
      )}

      {/* Prototype summary cards (card 1 Account status · card 2 Branch details · card 3 Country/Branch-wise total) */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {/* Card 1: Account status by country / branch */}
        <div className="flex flex-col rounded-xl border-t-4 border-blue-500 border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900 overflow-hidden">
          <div className="flex items-center justify-between gap-2 px-4 py-2.5 border-b border-slate-100 dark:border-slate-800 bg-blue-50/40 dark:bg-blue-900/10">
            <h4 className="text-[11px] font-black uppercase tracking-wider text-blue-800 dark:text-blue-300">
              {effectiveScope === "super_admin"
                ? t(effectiveLang, "lgen.card_status_country", "Account status by country")
                : effectiveScope === "country"
                  ? t(effectiveLang, "lgen.card_status_branch", "Account status by branch")
                  : t(effectiveLang, "lgen.card_status_total", "Account status")}
            </h4>
            <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 whitespace-nowrap">
              {t(effectiveLang, "lgen.n_accounts", "{n} accounts").replace("{n}", String(statusByGroup.totals.total))}
            </span>
          </div>
          <div className="p-3 overflow-x-auto">
            <table className="w-full text-[11px]">
              <thead>
                <tr className="text-[10px] uppercase tracking-wider text-slate-400 dark:text-slate-500">
                  <th className="text-start font-bold pb-1.5">{effectiveScope === "super_admin" ? t(effectiveLang, "lgr.country", "Country") : t(effectiveLang, "lgr.branch", "Branch")}</th>
                  <th className="text-end font-bold pb-1.5">{t(effectiveLang, "lgen.col_total", "Total")}</th>
                  <th className="text-end font-bold pb-1.5">{t(effectiveLang, "lgen.col_open", "Open")}</th>
                  <th className="text-end font-bold pb-1.5">{t(effectiveLang, "lgen.col_blocked", "Blocked")}</th>
                  <th className="text-end font-bold pb-1.5">{t(effectiveLang, "lgen.col_inprocess", "In process")}</th>
                </tr>
              </thead>
              <tbody>
                {statusByGroup.list.map((g) => (
                  <tr key={g.key} className="border-t border-slate-100 dark:border-slate-800/70">
                    <td className="py-1.5 pe-2 font-bold text-slate-800 dark:text-slate-200">
                      {effectiveScope === "super_admin" ? <span className="me-1">{getFlag(g.label)}</span> : null}
                      <SavedText value={g.label} lang={effectiveLang} kind="name" />
                      {g.code ? <span className="block text-[10px] font-mono text-slate-400">{g.code}</span> : null}
                    </td>
                    <td className="py-1.5 text-end font-bold text-slate-800 dark:text-slate-200">{g.total}</td>
                    <td className="py-1.5 text-end font-semibold text-emerald-600 dark:text-emerald-400">{g.open}</td>
                    <td className="py-1.5 text-end font-semibold text-rose-500">{g.blocked}</td>
                    <td className="py-1.5 text-end font-semibold text-amber-500">{g.inProcess}</td>
                  </tr>
                ))}
                {statusByGroup.list.length > 1 && (
                  <tr className="border-t-2 border-slate-200 dark:border-slate-700 font-black">
                    <td className="py-1.5 pe-2 text-slate-900 dark:text-slate-100">{effectiveScope === "super_admin" ? t(effectiveLang, "lgen.all_countries", "All countries") : t(effectiveLang, "lgen.all_branches", "All branches")}</td>
                    <td className="py-1.5 text-end text-slate-900 dark:text-slate-100">{statusByGroup.totals.total}</td>
                    <td className="py-1.5 text-end text-emerald-600 dark:text-emerald-400">{statusByGroup.totals.open}</td>
                    <td className="py-1.5 text-end text-rose-500">{statusByGroup.totals.blocked}</td>
                    <td className="py-1.5 text-end text-amber-500">{statusByGroup.totals.inProcess}</td>
                  </tr>
                )}
                {statusByGroup.list.length === 0 && (
                  <tr><td colSpan={5} className="py-6 text-center text-slate-400">{t(effectiveLang, "lgr.no_entries_range", "No entries for the selected range.")}</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Card 2: Branch details + users */}
        <div className="flex flex-col rounded-xl border-t-4 border-purple-500 border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900 overflow-hidden">
          <div className="flex items-center justify-between gap-2 px-4 py-2 border-b border-slate-100 dark:border-slate-800 bg-purple-50/40 dark:bg-purple-900/10">
            <h4 className="text-[11px] font-black uppercase tracking-wider text-purple-800 dark:text-purple-300">
              {t(effectiveLang, "lgen.card_branch_details", "Branch details")}
            </h4>
            {card2BranchOptions.length > 0 && (
              <select
                value={card2Branch?.id ?? ""}
                onChange={(e) => setCard2BranchId(e.target.value)}
                className="text-[11px] font-semibold rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1"
              >
                {card2BranchOptions.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            )}
          </div>
          <div className="p-4 text-[11px] flex flex-col gap-2">
            {card2Branch ? (
              <>
                <div className="flex justify-between gap-3"><span className="text-slate-400 uppercase font-bold">{t(effectiveLang, "lgen.branch_code", "Branch Code")}</span><span className="font-black font-mono text-slate-800 dark:text-slate-200">{card2Branch.code || branchDirectory[card2Branch.id]?.code || "—"}</span></div>
                <div className="flex justify-between gap-3"><span className="text-slate-400 uppercase font-bold">{t(effectiveLang, "lgr.country", "Country")}</span><span className="font-bold text-slate-800 dark:text-slate-200 text-end"><SavedText value={card2Branch.countryName || branchDirectory[card2Branch.id]?.country || "—"} lang={effectiveLang} kind="name" /></span></div>
                <div className="flex justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-2"><span className="text-slate-400 uppercase font-bold">{t(effectiveLang, "lgen.branch_users", "Branch Users")}</span><span className="font-black text-slate-800 dark:text-slate-200">{branchDirectory[card2Branch.id]?.userCount ?? "—"}</span></div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 pt-0.5">{t(effectiveLang, "lgen.users", "Users")}</div>
                {(branchDirectory[card2Branch.id]?.users ?? []).length > 0 ? (
                  (branchDirectory[card2Branch.id]?.users ?? []).map((u, k) => (
                    <div key={k} className="flex items-center gap-2">
                      <span className="flex h-6 w-6 items-center justify-center rounded-full bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-300 text-[11px] font-black shrink-0">{(u.name || "?").slice(0, 1).toUpperCase()}</span>
                      <span className="min-w-0"><span className="block break-words font-bold text-slate-800 dark:text-slate-200"><SavedText value={u.name} lang={effectiveLang} kind="name" /></span><span className="block text-[10px] text-slate-400">{u.role}</span></span>
                    </div>
                  ))
                ) : (
                  <div className="text-slate-400">{t(effectiveLang, "lgen.no_users", "No user list available for this branch.")}</div>
                )}
              </>
            ) : (
              <div className="text-slate-400 py-6 text-center">{t(effectiveLang, "lgr.no_entries_range", "No entries for the selected range.")}</div>
            )}
          </div>
        </div>

        {/* Card 3: Country-wise (USD, super) / Branch-wise (local) total */}
        {(() => {
          const isSuper = effectiveScope === "super_admin";
          const codeByName = new Map(card2BranchOptions.map((b) => [b.name, b.code] as const));
          const rowsC = isSuper
            ? countryDashboardData.map((c) => ({ name: c.name, code: null as string | null, credit: c.usdCredit, debit: c.usdDebit, balance: c.usdBalance }))
            : countryDashboardData.flatMap((c) => Array.from(c.branchData.values())).map((b) => ({ name: b.name, code: codeByName.get(b.name) ?? null, credit: b.credit, debit: b.debit, balance: b.balance }));
          const ccy = isSuper ? "USD" : (summary?.displayCurrency || summary?.dominantCurrency || "");
          const tot = rowsC.reduce((a, r) => ({ credit: a.credit + r.credit, debit: a.debit + r.debit, balance: a.balance + r.balance }), { credit: 0, debit: 0, balance: 0 });
          const badge = `${rowsC.length} ${isSuper ? t(effectiveLang, "lgen.countries", "countries") : t(effectiveLang, "lgen.branches", "branches")}${ccy ? " · " + ccy : ""}`;
          return (
            <div className="flex flex-col rounded-xl border-t-4 border-amber-500 border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900 overflow-hidden">
              <div className="flex items-center justify-between gap-2 px-4 py-2.5 border-b border-slate-100 dark:border-slate-800 bg-amber-50/40 dark:bg-amber-900/10">
                <h4 className="text-[11px] font-black uppercase tracking-wider text-amber-800 dark:text-amber-300">
                  {isSuper ? t(effectiveLang, "lgen.card_countrywise", "Country-wise total") : t(effectiveLang, "lgen.card_branchwise", "Branch-wise total")}
                </h4>
                <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 whitespace-nowrap">{badge}</span>
              </div>
              <div className="p-3 overflow-x-auto">
                <table className="w-full text-[11px]">
                  <thead>
                    <tr className="text-[10px] uppercase tracking-wider text-slate-400 dark:text-slate-500">
                      <th className="text-start font-bold pb-1.5">{isSuper ? t(effectiveLang, "lgr.country", "Country") : t(effectiveLang, "lgr.branch", "Branch")}</th>
                      <th className="text-end font-bold pb-1.5">{t(effectiveLang, "lgr.debit", "Debit")}</th>
                      <th className="text-end font-bold pb-1.5">{t(effectiveLang, "lgr.credit", "Credit")}</th>
                      <th className="text-end font-bold pb-1.5">{t(effectiveLang, "lgr.balance", "Balance")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rowsC.map((r, k) => (
                      <tr key={k} className="border-t border-slate-100 dark:border-slate-800/70">
                        <td className="py-1.5 pe-2 font-bold text-slate-800 dark:text-slate-200">
                          {isSuper ? <span className="me-1">{getFlag(r.name)}</span> : null}
                          <SavedText value={r.name} lang={effectiveLang} kind="name" />
                          {r.code ? <span className="block text-[10px] font-mono text-slate-400">{r.code}</span> : null}
                        </td>
                        <td className="py-1.5 text-end font-semibold text-rose-500">{fmtNumber(r.debit)}</td>
                        <td className="py-1.5 text-end font-semibold text-emerald-600 dark:text-emerald-400">{fmtNumber(r.credit)}</td>
                        <td className="py-1.5 text-end font-black text-slate-900 dark:text-slate-100">{fmtNumber(r.balance)}</td>
                      </tr>
                    ))}
                    {rowsC.length > 1 && (
                      <tr className="border-t-2 border-slate-200 dark:border-slate-700 font-black">
                        <td className="py-1.5 pe-2 text-slate-900 dark:text-slate-100">{isSuper ? t(effectiveLang, "lgen.all_countries", "All countries") : t(effectiveLang, "lgen.all_branches", "All branches")}</td>
                        <td className="py-1.5 text-end text-rose-500">{fmtNumber(tot.debit)}</td>
                        <td className="py-1.5 text-end text-emerald-600 dark:text-emerald-400">{fmtNumber(tot.credit)}</td>
                        <td className="py-1.5 text-end text-slate-900 dark:text-slate-100">{fmtNumber(tot.balance)}</td>
                      </tr>
                    )}
                    {rowsC.length === 0 && (
                      <tr><td colSpan={4} className="py-6 text-center text-slate-400">{t(effectiveLang, "lgr.no_entries_range", "No entries for the selected range.")}</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          );
        })()}
      </div>

      {/* Account Details section was moved to header area per user request */}

      <section className="mb-3 overflow-hidden rounded-xl border border-border bg-card shadow-sm dark:border-slate-700 dark:bg-[#0b1730] text-slate-700 dark:text-slate-200">
        <div className="flex flex-wrap items-center gap-2 pe-3">
          <ListBar
            className="min-w-0 flex-1 border-b-0"
            title={t(effectiveLang, "ledger.entries_table_title")}
            count={displayRows.length}
            countLabel={t(effectiveLang, "lgr2.ledgers", "ledgers")}
            pager={{ page: page - 1, pageSize, onPageChange: (p) => setPage(p + 1), onPageSizeChange: (n) => { setPageSize(n); setPage(1); } }}
          />
          <span className="font-mono text-[11px] text-slate-500 dark:text-slate-300" dir="ltr">{fromDate} → {toDate}</span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={tableRows.length === 0 || loading}
            title={tableRows.length === 0 ? t(effectiveLang, "ledger.print_needs_data", "Load ledger data for a date range that has entries, then print.") : undefined}
            className="gap-2 bg-blue-50 text-blue-700 border-blue-200 hover:bg-blue-100 hover:text-blue-800 dark:bg-blue-900/20 dark:border-blue-800/50 dark:text-blue-300 dark:hover:bg-blue-900/40 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            onClick={() => openPrint(true)}
            data-testid="print-action"
          >
            <Printer className="h-4 w-4" />
            {t(effectiveLang, "ledger.print_preview", "Print Preview")}
          </Button>
        </div>
        <div className="p-0">
          {(() => {
            const columns: ReportColumn<GeneralReportRow>[] = [
              { key: "index", header: "SR#", width: "40px", align: "center", render: (_, idx) => (page - 1) * pageSize + idx + 1 },
              { key: "startDate", header: t(effectiveLang, "lgr.start_date", "Starting Date"), align: "center", render: () => formatDateString(fromDate) },
              { key: "lastDate", header: t(effectiveLang, "lgr.last_date", "Last Date"), align: "center", render: () => formatDateString(toDate) },
              { key: "countryName", header: t(effectiveLang, "lgr.country", "Country"), render: (r) => r.countryName || "-" },
              { key: "branch", header: t(effectiveLang, "lgr.branch", "Branch"), render: (r) => buildBranchLabel(r) },
              { key: "accountCode", header: t(effectiveLang, "lgr.account_no", "Account No"), render: (r) => {
                const st = String((r as any).accountStatus || "").toLowerCase();
                const dot = st === "active" || st === "open" ? "bg-emerald-500"
                  : st === "archived" || st === "blocked" || st === "inactive" ? "bg-rose-500"
                  : st === "pending_approval" || st === "pending" ? "bg-amber-500"
                  : "bg-slate-300 dark:bg-slate-600";
                return (
                  <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                    <span className={cn("h-2 w-2 rounded-full shrink-0 no-print", dot)} title={(r as any).accountStatus || ""} aria-hidden />
                    <span className="font-mono">{r.accountCode || r.ledgerCode}</span>
                  </span>
                );
              } },
              { key: "accountName", header: t(effectiveLang, "lgr.account_name", "Account Name"), render: (r) => <SavedText value={r.accountName || r.ledgerName} lang={effectiveLang} kind="name" /> },
              { key: "category", header: t(effectiveLang, "lgen.col_category", "Category"), render: (r) => {
                const c = (r as any).accountCategory;
                return c ? <bdi dir="auto">{translateValue(effectiveLang, c)}</bdi> : <span className="text-slate-300 dark:text-slate-600">—</span>;
              } },
              { key: "accountType", header: t(effectiveLang, "lgen.col_account_type", "Account type"), render: (r) => {
                const k = (r as any).accountKind;
                return k ? <bdi dir="auto" className="capitalize">{translateValue(effectiveLang, k)}</bdi> : <span className="text-slate-300 dark:text-slate-600">—</span>;
              } },
              { key: "location", header: t(effectiveLang, "lgen.col_location", "Location"), render: (r) => {
                const loc = [(r as any).cityName, (r as any).stateName].filter(Boolean).join(", ");
                return loc ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[11px] text-slate-600 dark:text-slate-300 whitespace-nowrap">
                    <Globe className="h-3 w-3 shrink-0 no-print" aria-hidden /><bdi dir="auto">{loc}</bdi>
                  </span>
                ) : <span className="text-slate-300 dark:text-slate-600">—</span>;
              } },
              { key: "entries", header: t(effectiveLang, "lgr.entries", "Entries"), align: "right" },
              {
                key: "ledgerCurrency",
                header: t(effectiveLang, "lgr.orig_currency", "Original Currency"),
                align: "center",
                render: (r) => (
                  <span className="inline-flex items-center rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-700 whitespace-nowrap dark:bg-slate-800 dark:text-slate-200">
                    <CurrencyName code={r.ledgerCurrency} />
                  </span>
                )
              },
              {
                key: "debit",
                header: t(effectiveLang, "lgr.debit", "Debit"),
                align: "right",
                render: (r) => (
                  <span className={cn("font-medium whitespace-nowrap", r.debit > 0 ? "text-rose-500" : "")}>
                    {fmtNumber(r.debit)}
                  </span>
                )
              },
              {
                key: "credit",
                header: t(effectiveLang, "lgr.credit", "Credit"),
                align: "right",
                render: (r) => (
                  <span className={cn("font-medium whitespace-nowrap", r.credit > 0 ? "text-emerald-600 dark:text-emerald-400" : "")}>
                    {fmtNumber(r.credit)}
                  </span>
                )
              },
              {
                key: "balance",
                header: t(effectiveLang, "lgr.balance", "Balance"),
                align: "right",
                render: (r) => (
                  <span className={cn("font-bold whitespace-nowrap", r.balance !== 0 ? "text-blue-600 dark:text-blue-400" : "")}>
                    {fmtNumber(r.balance)}
                  </span>
                )
              },
              ...(canViewConversionColumns ? ([
                {
                  key: "usdDebit",
                  header: t(effectiveLang, "lgr.debit_usd", "Debit (USD)"),
                  align: "right",
                  render: (r: GeneralReportRow) => (
                    <span className={cn("font-medium whitespace-nowrap", r.usdDebit && r.usdDebit > 0 ? "text-rose-500" : "")}>
                      {fmtNumber(r.usdDebit ?? 0)}
                    </span>
                  )
                },
                {
                  key: "usdCredit",
                  header: t(effectiveLang, "lgr.credit_usd", "Credit (USD)"),
                  align: "right",
                  render: (r: GeneralReportRow) => (
                    <span className={cn("font-medium whitespace-nowrap", r.usdCredit && r.usdCredit > 0 ? "text-emerald-600 dark:text-emerald-400" : "")}>
                      {fmtNumber(r.usdCredit ?? 0)}
                    </span>
                  )
                },
                {
                  key: "usdBalance",
                  header: t(effectiveLang, "lgr.balance_usd", "Balance (USD)"),
                  align: "right",
                  render: (r: GeneralReportRow) => (
                    <span className={cn("font-bold whitespace-nowrap", r.usdBalance !== 0 ? "text-blue-600 dark:text-blue-400" : "")}>
                      {fmtNumber(r.usdBalance ?? 0)}
                    </span>
                  )
                }
              ] as ReportColumn<GeneralReportRow>[]) : []),
              {
                key: "action",
                header: t(effectiveLang, "lgr.action", "Action"),
                align: "center",
                render: (row) => {
                  const phone = String((row as any).accountPhone || "").trim();
                  const email = String((row as any).accountEmail || "").trim();
                  const waDigits = phone.replace(/[^0-9]/g, "");
                  return (
                    <div className="flex items-center justify-center gap-0.5 no-print" onClick={(e) => e.stopPropagation()}>
                      {phone ? (
                        <a href={`tel:${phone}`} title={phone} className="flex h-6 w-6 items-center justify-center rounded text-sky-600 hover:bg-sky-50 dark:hover:bg-sky-950/40" aria-label={t(effectiveLang, "lgen.call", "Call")}>
                          <Phone className="h-3.5 w-3.5" aria-hidden />
                        </a>
                      ) : null}
                      {waDigits ? (
                        <a href={`/dashboard/messages/whatsapp?phone=${encodeURIComponent(waDigits)}`} title="WhatsApp" className="flex h-6 w-6 items-center justify-center rounded text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/40" aria-label="WhatsApp">
                          <MessageCircle className="h-3.5 w-3.5" aria-hidden />
                        </a>
                      ) : null}
                      {email ? (
                        <a href={`/dashboard/messages/email?compose=1&to=${encodeURIComponent(email)}`} title={email} className="flex h-6 w-6 items-center justify-center rounded text-violet-600 hover:bg-violet-50 dark:hover:bg-violet-950/40" aria-label={t(effectiveLang, "lgen.email", "Email")}>
                          <Mail className="h-3.5 w-3.5" aria-hidden />
                        </a>
                      ) : null}
                      <UnifiedActionMenu
                        ariaLabel={t(effectiveLang, "lgr.action", "Action")}
                        customItems={[
                          {
                            key: "view-report",
                            label: t(effectiveLang, "lgen.view_report", "View Report"),
                            variant: "primary",
                            icon: <Eye className="h-4 w-4" aria-hidden />,
                            onClick: () => void loadSelectedStatement(row.ledgerId),
                          },
                          {
                            key: "open-ledger",
                            label: t(effectiveLang, "lgen.open_ledger", "Open Ledger"),
                            icon: <Search className="h-4 w-4" aria-hidden />,
                            onClick: () => router.push(`/dashboard/ledger/new?account=${encodeURIComponent(row.accountCode || row.ledgerCode)}`),
                          },
                        ]}
                      />
                    </div>
                  );
                }
              }
            ];

            return (
              <>
                <HoverCellsArea className="w-full overflow-x-auto border-t border-slate-200 bg-white dark:border-slate-700 dark:bg-transparent" data-testid="ledger-report-table-area">
                  <table className="w-full min-w-[1100px] text-start text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50/80 dark:border-slate-700 dark:bg-slate-900/60">
                        <Th className="text-center">SR#</Th>
                        <Th>{t(effectiveLang, "lgr.start_date", "Starting Date")}<small className="block text-[10px] font-semibold normal-case text-slate-400">{t(effectiveLang, "lgr.last_date", "Last Date")}</small></Th>
                        <Th>{t(effectiveLang, "lgr.country", "Country")}<small className="block text-[10px] font-semibold normal-case text-slate-400">{t(effectiveLang, "lgr.branch", "Branch")}</small></Th>
                        <Th>{t(effectiveLang, "lgr.account_no", "Account No")}<small className="block text-[10px] font-semibold normal-case text-slate-400">{t(effectiveLang, "lgr.account_name", "Account Name")}</small></Th>
                        <Th>{t(effectiveLang, "lgen.col_category", "Category")}<small className="block text-[10px] font-semibold normal-case text-slate-400">{t(effectiveLang, "lgen.col_account_type", "Account type")}</small></Th>
                        <Th>{t(effectiveLang, "lgen.col_location", "Location")}<small className="block text-[10px] font-semibold normal-case text-slate-400">{t(effectiveLang, "lgr.entries", "Entries")}</small></Th>
                        <Th className="text-end">{t(effectiveLang, "lgr.debit", "Debit")}<small className="block text-[10px] font-semibold normal-case text-slate-400">{t(effectiveLang, "lgr.credit", "Credit")}</small></Th>
                        <Th className="text-end">{t(effectiveLang, "lgr.balance", "Balance")}<small className="block text-[10px] font-semibold normal-case text-slate-400">{t(effectiveLang, "lgr.orig_currency", "Original Currency")}</small></Th>
                        {canViewConversionColumns && <Th className="text-end">{t(effectiveLang, "lgr.debit_usd", "Debit (USD)")}<small className="block text-[10px] font-semibold normal-case text-slate-400">{t(effectiveLang, "lgr.credit_usd", "Credit (USD)")}</small></Th>}
                        {canViewConversionColumns && <Th className="text-end">{t(effectiveLang, "lgr.balance_usd", "Balance (USD)")}</Th>}
                        <Th className="text-center">{t(effectiveLang, "lgr.action", "Action")}</Th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {tableRows.map((row, idx) => {
                        const r = row as any;
                        const loc = [r.cityName, r.stateName].filter(Boolean).join(", ");
                        const pick = (k: string) => columns.find((c) => c.key === k);
                        const cell = (k: string) => { const c = pick(k); return c?.render ? c.render(row, idx) : r[k]; };
                        return (
                          <tr
                            key={row.ledgerId}
                            onClick={() => void loadSelectedStatement(row.ledgerId)}
                            className="cursor-pointer align-top transition-colors hover:bg-blue-50/50 dark:hover:bg-slate-800/70"
                            title={t(lang, "ledger.click_to_view_statement", "Click to view ledger statement")}
                          >
                            <Td className="text-center font-mono text-slate-500">{(page - 1) * pageSize + idx + 1}</Td>
                            <Td><b className="block font-mono text-slate-800 dark:text-slate-100">{formatDateString(fromDate)}</b><span className="block font-mono text-[11px] text-slate-500">{formatDateString(toDate)}</span></Td>
                            <Td><b className="block text-slate-800 dark:text-slate-100">{r.countryName || "—"}</b><span className="block text-[11px] text-slate-500">{buildBranchLabel(row)}</span></Td>
                            <Td><span className="block">{cell("accountCode")}</span><span className="block font-semibold text-slate-800 dark:text-slate-100">{cell("accountName")}</span></Td>
                            <Td><span className="block font-semibold">{cell("category")}</span><span className="block text-[11px] text-slate-500">{cell("accountType")}</span></Td>
                            <Td><span className="block">{loc ? <bdi dir="auto">{loc}</bdi> : <span className="text-slate-300 dark:text-slate-600">—</span>}</span><span className="block text-[11px] text-slate-500">{row.entries}</span></Td>
                            <Td className="text-end"><span className="block">{cell("debit")}</span><span className="block">{cell("credit")}</span></Td>
                            <Td className="text-end"><span className="block">{cell("balance")}</span><span className="block">{cell("ledgerCurrency")}</span></Td>
                            {canViewConversionColumns && <Td className="text-end"><span className="block">{cell("usdDebit")}</span><span className="block">{cell("usdCredit")}</span></Td>}
                            {canViewConversionColumns && <Td className="text-end">{cell("usdBalance")}</Td>}
                            <Td className="text-center">{cell("action")}</Td>
                          </tr>
                        );
                      })}
                      {tableRows.length === 0 && !loading && (
                        <tr>
                          <td className="bg-slate-50/50 py-12 text-center text-slate-500 dark:bg-slate-900/30" colSpan={canViewConversionColumns ? 11 : 9}>
                            <div className="flex flex-col items-center justify-center gap-1.5 py-4">
                              <span className="text-sm font-semibold text-slate-700 dark:text-slate-300">
                                {t(lang, "ledger.lgrv_no_entries_range", "No ledger entries found for the selected date range.")}
                              </span>
                              <span className="text-xs text-slate-400">
                                {t(lang, "ledger.lgrv_adjust_filters_msg", "Try adjusting your date range, scope, or search filters to view records.")}
                              </span>
                            </div>
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </HoverCellsArea>

                {printMode && typeof document !== 'undefined' && createPortal(
                  <div className="fixed inset-0 z-[100] bg-black/80 flex flex-col">
                    <div className="flex-1 overflow-hidden">
                      <ProfessionalReportViewer
                        lang={effectiveLang}
                        title={t(effectiveLang, "ledger.hub_general_report_title", "Ledger General Report")}
                        subtitle={
                          effectiveScope === "super_admin"
                            ? t(effectiveLang, "report.scope_global", "Global")
                            : effectiveScope === "country"
                              ? t(effectiveLang, "report.scope_country", "Country")
                              : effectiveScope === "branch"
                                ? t(effectiveLang, "report.scope_branch", "Branch")
                                : effectiveScope
                        }
                        data={displayRows}
                        columns={columns}
                        filters={{
                          Scope:
                            effectiveScope === "super_admin"
                              ? t(effectiveLang, "report.scope_global", "Global")
                              : effectiveScope === "country"
                                ? t(effectiveLang, "report.scope_country", "Country")
                                : effectiveScope === "branch"
                                  ? t(effectiveLang, "report.scope_branch", "Branch")
                                  : effectiveScope,
                          "Date From": fromDate,
                          "Date To": toDate,
                        }}
                        summary={
                          effectiveScope === "super_admin"
                            ? {
                                [t(effectiveLang, "lgr.total_entries", "Total Entries")]: summary?.entries || 0,
                                [`${t(effectiveLang, "lgr.total_credit", "Total Credit")} (USD)`]: summary?.usdCredit || 0,
                                [`${t(effectiveLang, "lgr.total_debit", "Total Debit")} (USD)`]: summary?.usdDebit || 0,
                                [`${t(effectiveLang, "lgr.balance", "Balance")} (USD)`]: summary?.usdBalance || 0,
                                [`${t(effectiveLang, "lgr.daily_credit", "Daily Credit")} (USD)`]: summary?.dailyUsdCredit || 0,
                                [`${t(effectiveLang, "lgr.daily_debit", "Daily Debit")} (USD)`]: summary?.dailyUsdDebit || 0,
                                [`${t(effectiveLang, "lgr.daily_balance", "Daily Balance")} (USD)`]: summary?.dailyUsdBalance || 0,
                              }
                            : {
                                [t(effectiveLang, "lgr.total_entries", "Total Entries")]: summary?.entries || 0,
                                [`${t(effectiveLang, "lgr.total_credit", "Total Credit")}${summary?.displayCurrency ? ` (${summary.displayCurrency})` : ""}`]: summary?.credit || 0,
                                [`${t(effectiveLang, "lgr.total_debit", "Total Debit")}${summary?.displayCurrency ? ` (${summary.displayCurrency})` : ""}`]: summary?.debit || 0,
                                [`${t(effectiveLang, "lgr.balance", "Balance")}${summary?.displayCurrency ? ` (${summary.displayCurrency})` : ""}`]: summary?.balance || 0,
                                [`${t(effectiveLang, "lgr.daily_credit", "Daily Credit")}`]: summary?.dailyCredit || 0,
                                [`${t(effectiveLang, "lgr.daily_debit", "Daily Debit")}`]: summary?.dailyDebit || 0,
                                [`${t(effectiveLang, "lgr.daily_balance", "Daily Balance")}`]: summary?.dailyBalance || 0,
                              }
                        }
                        rowsPerPage={pageSize}
                        onClose={() => setPrintMode(false)}
                      />
                    </div>
                  </div>,
                  document.body
                )}
              </>
            );
          })()}
        </div>
      </section>
      </div>

      <DetailDrawer
        isOpen={drawerOpen}
        onClose={() => {
          setDrawerOpen(false);
          setLedgerId("");
          setStatement(null);
          setSelectedLedger(null);
        }}
        title={`Ledger: ${selectedLedger?.accountName || selectedLedger?.ledgerName || "Details"}`}
        subtitle={`${t(effectiveLang, "ledger.ac_number", "A/c Number")}: ${selectedLedger?.accountCode || selectedLedger?.ledgerCode || "-"} · ${t(effectiveLang, "ledger.currency", "Currency")}: ${selectedLedger?.ledgerCurrency || "-"}`}
        actions={<ExportOptions lang={lang} onPrint={openPrint} onExportCsv={exportReportCsv} />}
      >
        {loadingStatement ? (
          <div className="flex items-center justify-center py-8">
            <div className="text-sm text-muted-foreground animate-pulse">{t(lang, "ledger.loading_ledger_statement_lines", "Loading ledger statement lines...")}</div>
          </div>
        ) : statement?.lines ? (
          <div className="space-y-6">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-0.5">
                <span className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider block">{t(lang, "report.branch", "Branch")}</span>
                <span className="text-xs font-bold text-slate-800 dark:text-slate-200 block">{selectedLedger ? buildBranchLabel(selectedLedger) : "-"}</span>
              </div>
              <div className="space-y-0.5">
                <span className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider block">{t(lang, "god.asset_category", "Category")}</span>
                <span className="text-xs font-bold text-slate-800 dark:text-slate-200 block">{fmtKind(selectedLedger?.accountKind)}</span>
              </div>
              <div className="space-y-0.5">
                <span className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider block">{t(lang, "log.tbl_status", "Status")}</span>
                <span className="text-xs font-bold text-slate-800 dark:text-slate-200 block">{selectedLedger?.status === "active" ? "Active" : "Inactive"}</span>
              </div>
              <div className="space-y-0.5">
                <span className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider block">{t(lang, "hr.pp_company", "Company")}</span>
                <span className="text-xs font-bold text-slate-800 dark:text-slate-200 block"><SavedText value={selectedLedger?.companyName} lang={effectiveLang} kind="name" fallback="-" /></span>
              </div>
            </div>

            <div className="space-y-2">
              <h3 className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider">{t(lang, "ledger.lgrv_statement_entries", "Statement Entries")}</h3>
              <HoverCellsArea className="overflow-x-auto rounded-lg border dark:border-slate-800" data-testid="ledger-statement-area">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-900 text-white dark:bg-slate-800">
                    <tr>
                      <th className="px-3 py-2">{t(lang, "bdash.col_date", "Date")}</th>
                      <th className="px-3 py-2">{t(lang, "ledger.lgrv_voucher_ref", "Voucher / Ref")}</th>
                      <th className="px-3 py-2">{t(lang, "common.description", "Description")}</th>
                      {canViewConversionColumns ? <th className="px-3 py-2 text-center">{t(effectiveLang, "lgr.orig_currency", "Original Currency")}</th> : null}
                      <th className="px-3 py-2 text-right">{t(lang, "cdash.col_debit", "Debit")}</th>
                      <th className="px-3 py-2 text-right">{t(lang, "cdash.col_credit", "Credit")}</th>
                      {canViewConversionColumns ? <th className="px-3 py-2 text-right">{t(effectiveLang, "lgr.exchange_rate", "Exchange Rate")}</th> : null}
                      {canViewConversionColumns ? <th className="px-3 py-2 text-right">{t(effectiveLang, "lgr.debit_usd", "Debit (USD)")}</th> : null}
                      {canViewConversionColumns ? <th className="px-3 py-2 text-right">{t(effectiveLang, "lgr.credit_usd", "Credit (USD)")}</th> : null}
                      <th className="px-3 py-2 text-right">{t(lang, "cdash.col_balance", "Balance")}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y dark:divide-slate-800">
                    {displayedLines.map((line, idx) => {
                      const lineBal = fmtBalance(line.runningBalance, selectedLedger?.normalBalance);
                      const lineRate = line.usdRate && line.usdRate > 0 ? line.usdRate : null;
                      const lineUsd = (v: number) => (line.usdAmount && line.usdAmount > 0 && v > 0 ? line.usdAmount : lineRate && v > 0 ? v * lineRate : 0);
                      return (
                        <tr key={idx} className={cn("hover:bg-slate-50/50 dark:hover:bg-slate-900/40", lineBal.color)}>
                          <td className="px-3 py-2 whitespace-nowrap">{line.entryDate}</td>
                          <td className="px-3 py-2 font-mono whitespace-nowrap">{line.referenceNo || line.sourceId.slice(0, 8)}</td>
                          <td className="px-3 py-2 max-w-[260px] break-words" title={line.description ?? undefined}>{line.description || "-"}</td>
                          {canViewConversionColumns ? <td className="px-3 py-2 text-center font-mono"><CurrencyName code={line.currency || selectedLedger?.ledgerCurrency || "-"} /></td> : null}
                          <td className="px-3 py-2 text-right font-mono">{line.debit ? fmtNumber(line.debit) : "-"}</td>
                          <td className="px-3 py-2 text-right font-mono">{line.credit ? fmtNumber(line.credit) : "-"}</td>
                          {canViewConversionColumns ? <td className="px-3 py-2 text-right font-mono">{lineRate ? fmtRate(lineRate) : "-"}</td> : null}
                          {canViewConversionColumns ? <td className="px-3 py-2 text-right font-mono">{line.debit > 0 ? fmtNumber(lineUsd(line.debit)) : "-"}</td> : null}
                          {canViewConversionColumns ? <td className="px-3 py-2 text-right font-mono">{line.credit > 0 ? fmtNumber(lineUsd(line.credit)) : "-"}</td> : null}
                          <td className="px-3 py-2 text-right font-mono font-bold">{lineBal.text}</td>
                        </tr>
                      );
                    })}
                    {displayedLines.length === 0 && (
                      <tr>
                        <td colSpan={canViewConversionColumns ? 10 : 6} className="px-3 py-4 text-center text-muted-foreground italic">{t(lang, "ledger.lgrv_no_entries_period", "No entries for this period.")}</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </HoverCellsArea>
            </div>

            <div className="grid grid-cols-3 gap-3 bg-slate-50 p-4 rounded-xl border dark:bg-slate-900/30 dark:border-slate-800">
              <div>
                <span className="text-[11px] font-bold text-muted-foreground uppercase">{t(lang, "ledger.lgrv_debit_total", "Debit Total")}</span>
                <div className="text-sm font-extrabold text-rose-600 mt-0.5"><CurrencyName code={selectedLedger?.ledgerCurrency} /> {fmtNumber(displayedLines.reduce((sum, r) => sum + r.debit, 0))}</div>
              </div>
              <div>
                <span className="text-[11px] font-bold text-muted-foreground uppercase">{t(lang, "ledger.lgrv_credit_total", "Credit Total")}</span>
                <div className="text-sm font-extrabold text-emerald-600 mt-0.5"><CurrencyName code={selectedLedger?.ledgerCurrency} /> {fmtNumber(displayedLines.reduce((sum, r) => sum + r.credit, 0))}</div>
              </div>
              <div>
                <span className="text-[11px] font-bold text-muted-foreground uppercase">{t(lang, "bankroz.closing_balance", "Closing Balance")}</span>
                <div className={cn("text-sm font-extrabold mt-0.5", fmtBalance(displayedLines.length ? displayedLines[displayedLines.length - 1]!.runningBalance : 0, selectedLedger?.normalBalance).color)}>
                  <CurrencyName code={selectedLedger?.ledgerCurrency} /> {fmtBalance(displayedLines.length ? displayedLines[displayedLines.length - 1]!.runningBalance : 0, selectedLedger?.normalBalance).text}
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="rounded-lg border bg-muted/20 p-4 text-sm text-muted-foreground">{t(effectiveLang, "ledger.select_account_hint")}</div>
        )}
      </DetailDrawer>
    </div>
  );
}

function ExportOptions({ lang, onPrint, onExportCsv }: { lang: string; onPrint: (isPrint: boolean) => void; onExportCsv: () => void }) {
  const [open, setOpen] = useState(false);

  if (!open) {
    return (
      <Button variant="outline" size="sm" onClick={() => setOpen(true)} className="gap-1">
        {t(lang, "ledger.lgrv_export_options", "Export Options")}
        <ChevronRight className="h-4 w-4" />
      </Button>
    );
  }

  return (
    <div className="flex items-center gap-2 animate-in fade-in slide-in-from-right-4 duration-200">
      <Button variant="outline" size="sm" onClick={() => setOpen(false)} className="px-2 text-muted-foreground hover:text-foreground">
        <ChevronRight className="h-4 w-4 rotate-180" />
      </Button>
      <Button type="button" variant="outline" size="sm" onClick={() => onPrint(false)}>
        {t(lang, "report.builder_pdf", "PDF")}
      </Button>
      <Button type="button" variant="outline" size="sm" onClick={onExportCsv}>
        {t(lang, "report.builder_excel", "Excel")}
      </Button>
      <Button type="button" variant="default" size="sm" className="bg-blue-600 hover:bg-blue-700" onClick={() => onPrint(true)}>
        <Printer className="mr-2 h-4 w-4" />
        {t(lang, "report.builder_print", "Print")}
      </Button>
    </div>
  );
}

function ReportHeader({
  title,
  scope,
  actions
}: {
  title: string;
  scope: LedgerReportScope;
  actions?: ReactNode;
}) {
  const lang = useHeaderLanguage();
  const th = (label: string) => translateHeader(lang, label);
  const roleTitle =
    scope === "super_admin"
      ? t(lang, "lgen.title_super", title || "Ledger General Report")
      : scope === "country"
        ? t(lang, "lgen.title_country", "Country Ledger Report")
        : t(lang, "lgen.title_branch", "Branch Ledger Report");
  const subtitle =
    scope === "super_admin"
      ? t(lang, "lgen.subtitle_super", "View and analyze ledger entries across all countries, branches and users (Super Admin)")
      : scope === "country"
        ? t(lang, "lgen.subtitle_country", "View and analyze ledger entries across users and branches in your country")
        : t(lang, "lgen.subtitle_branch", "View ledger entries and account activity for your branch, country or statement period.");
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-border bg-card px-4 py-3 shadow-xs lg:flex-row lg:items-center lg:justify-between">
      <div>
        <nav className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1" aria-label={translateHeader(lang, "Breadcrumb")}>
          <Link href="/dashboard" className="hover:text-blue-600 dark:hover:text-blue-400 hover:underline">
            {th("Dashboard")}
          </Link>
          <ChevronRight className="h-2.5 w-2.5 text-slate-300 dark:text-slate-700" aria-hidden />
          <span>{th("Ledgers")}</span>
          <ChevronRight className="h-2.5 w-2.5 text-slate-300 dark:text-slate-700" aria-hidden />
          <span className="text-slate-700 dark:text-slate-300">{roleTitle}</span>
        </nav>
        <h1 className="text-sm font-black tracking-tight text-foreground">{roleTitle}</h1>
        <p className="mt-0.5 text-[11px] text-muted-foreground max-w-xl">{subtitle}</p>
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

function MenuAction({
  icon,
  label,
  onClick
}: {
  icon: ReactNode;
  label: string;
  onClick: () => void;
}) {
  return (
    <button type="button" onClick={onClick} className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-muted">
      <span className="text-muted-foreground">{icon}</span>
      <span>{label}</span>
    </button>
  );
}

function StatCard({ label, value, tone }: { label: string; value: string; tone?: string }) {
  const isDebit = label.includes("Debit");
  const isCredit = label.includes("Credit");
  const isActive = label.includes("Active");
  const color = tone ? tone : isDebit ? "text-rose-600" : isCredit || isActive ? "text-emerald-600" : "text-slate-900";
  return (
    <div className="relative overflow-hidden rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition-all hover:shadow-md">
      <div className="text-[11px] font-bold uppercase tracking-widest text-slate-500">{label}</div>
      <div className={cn("mt-1 text-2xl font-black tabular-nums tracking-tighter", color)}>{value}</div>
    </div>
  );
}

function KeyValue({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <div className="grid grid-cols-[128px_1fr] gap-3 text-sm">
      <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500">{label}</div>
      <div className={cn("font-medium text-slate-700", tone)}>{value || "-"}</div>
    </div>
  );
}


function Th({ children, className }: { children: React.ReactNode; className?: string }) {
  const lang = useHeaderLanguage();
  const content = typeof children === "string" ? translateHeader(lang, children) : children;
  return (
    <th className={cn("whitespace-nowrap px-4 py-3 text-[11px] font-bold uppercase tracking-widest text-slate-500", className)}>
      {content}
    </th>
  );
}

function Td({ children, className, onClick }: { children: React.ReactNode; className?: string; onClick?: (e: React.MouseEvent) => void }) {
  return (
    <td onClick={onClick} className={cn("whitespace-nowrap px-4 py-3 align-middle text-[11px] font-medium text-slate-700", className)}>
      {children}
    </td>
  );
}


