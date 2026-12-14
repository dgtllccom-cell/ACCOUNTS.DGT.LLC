"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createPortal } from "react-dom";
import {
  Printer,
  Search,
  MoreVertical,
  RefreshCcw,
  SlidersHorizontal,
  Globe2,
  Users,
  DollarSign,
  Receipt,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  X
} from "lucide-react";
import { DownloadActionIcon } from "@/components/ui/download-action-icon";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SearchSelect, type SearchSelectOption } from "@/components/ui/search-select";
import { ErpDatePicker } from "@/components/ui/erp-date-picker";
import { ReportTd, ReportTh } from "@/components/reports/report-primitives";
import { ReportPagination } from "@/features/reports/components/report-pagination";
import type { SupportedLanguage } from "@/lib/i18n/languages";
import { apiGet } from "@/lib/api/client";
import { BillTypeChip, purchaseBillType } from "./bill-type-chip";
import { cn } from "@/lib/utils";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { t } from "@/lib/i18n/ui";
import { openJournalReportWindow } from "@/lib/reports/open-journal-report-window";
import { openUniversalPrintReport } from "@/lib/reports/universal-print-engine";
import { resolveLedgerBranding } from "@/lib/reports/resolve-ledger-branding";
import { Th } from "@/components/ui/translated-th";
import { HEADER_TRANSLATIONS } from "@/lib/i18n/table-headers";

function translateHeader(key: string, lang: SupportedLanguage): string {
  if (lang === "en") return key;
  return HEADER_TRANSLATIONS[key]?.[lang as "ur" | "ar" | "fa" | "ps"] || key;
}

export type RoznamchaEntryCategory = "business" | "bank" | "cash" | "invoice" | "transfer";

function getCategoryLabel(cat: RoznamchaEntryCategory | null, lang: SupportedLanguage) {
  if (!cat) return "-";
  switch (cat) {
    case "business": return t(lang, "nav.business_report", "Business");
    case "bank": return t(lang, "nav.bank_report_roz", "Bank");
    case "cash": return t(lang, "nav.cash_entry_report", "Cash Entry");
    case "invoice": return t(lang, "nav.invoice_report", "Invoice");
    case "transfer": return t(lang, "roz.transfer_report", "Transfer");
    default: return cat;
  }
}

function formatStatus(status: string | null | undefined, lang: SupportedLanguage): string {
  if (!status) return "-";
  const s = status.toLowerCase();
  if (s === "posted") return t(lang, "status.posted", "Posted");
  if (s === "draft") return t(lang, "status.draft", "Draft");
  if (s === "transferred") return t(lang, "status.transferred", "Transferred");
  if (s === "cancelled") return t(lang, "status.cancelled", "Cancelled");
  return status;
}

function formatEntryType(val: string | null | undefined, lang: SupportedLanguage): string {
  if (!val) return "-";
  const norm = val.toLowerCase().replace(/[\s_-]+/g, "_");
  if (norm.includes("purchase_booking_transfer") || norm.includes("purchase_transfer") || norm.includes("booking_transfer")) {
    return t(lang, "roz.entry_type_po_transfer", "Purchase Booking Transfer");
  }
  if (norm.includes("purchase_advance") || norm.includes("po_advance")) {
    return t(lang, "roz.entry_type_po_adv", "Purchase Advance Payment");
  }
  if (norm.includes("purchase_remaining") || norm.includes("po_remaining")) {
    return t(lang, "roz.entry_type_po_rem", "Purchase Remaining Payment");
  }
  if (norm.includes("journal") || norm.includes("general_journal")) {
    return t(lang, "roz.entry_type_journal", "Journal Entry");
  }
  if (norm.includes("bank_deposit") || norm.includes("bank_cheque") || norm.includes("cheque")) {
    return t(lang, "roz.entry_type_bank_dep", "Bank Deposit");
  }
  if (norm.includes("cash_payment") || norm.includes("cash_out")) {
    return t(lang, "roz.entry_type_cash_pay", "Cash Payment");
  }
  if (norm.includes("cash_receipt") || norm.includes("cash_in") || norm.includes("cash_entry")) {
    return t(lang, "roz.entry_type_cash_rec", "Cash Receipt");
  }
  if (norm.includes("expense") || norm.includes("bill_expense")) {
    return t(lang, "roz.entry_type_expense", "Expense Entry");
  }
  if (norm.includes("exchange") || norm.includes("currency_exchange") || norm.includes("fx")) {
    return t(lang, "roz.entry_type_fx", "Exchange Rate Gain / Loss");
  }
  return val.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

function entryTypeText(row: { source_module?: string | null; source_transaction_type?: string | null; type?: string | null }, lang: SupportedLanguage) {
  const bill = purchaseBillType(row);
  return bill ? `${bill.code} ${bill.billNo}` : formatEntryType(row.source_transaction_type || row.type, lang);
}

type ReportLine = {
  id: string;
  payment_entry_type: string | null;
  description?: string | null;
  debit: number | null;
  credit: number | null;
  currency: string | null;
  account_number?: string | null;
  ledger_id: string | null;
  ledgers?: { name: string; code: string } | null;
};

type ReportRow = {
  id: string;
  type: string;
  entry_category: RoznamchaEntryCategory | null;
  super_admin_serial_number?: string | null;
  entry_serial_number?: string | null;
  country_transaction_serial_number?: string | null;
  branch_transaction_serial_number?: string | null;
  country_id: string | null;
  countries?: { name: string; currency_code?: string } | null;
  country_branch_id: string | null;
  country_branches?: { name: string; code?: string } | null;
  city_branch_id: string | null;
  city_branches?: { name: string; code?: string } | null;
  journal_no: string;
  voucher_no: string;
  entry_date: string;
  posted_at: string | null;
  reference_no: string | null;
  source_reference_no: string | null;
  source_module: string | null;
  source_transaction_type: string | null;
  narration: string | null;
  status: string;
  created_by: string | null;
  profiles?: { full_name: string } | null;
  created_at: string;
  roznamcha_lines: ReportLine[];
};

const usdCells = (line: any) => {
  const usd = Number(line?.usd_amount || 0);
  return {
    rate: Number(line?.usd_rate || 0) > 0 ? Number(line.usd_rate).toFixed(4) : "-",
    creditUsd: Number(line?.credit || 0) > 0 ? usd : 0,
    debitUsd: Number(line?.debit || 0) > 0 ? usd : 0
  };
};

type ReportResponse = {
  entries: ReportRow[];
  totalCount: number;
  page: number;
  pageSize: number;
  totalDebit: number;
  totalCredit: number;
  netBalance: number;
  canViewUsd?: boolean;
  postedCount: number;
  pendingCount: number;
};

type SessionInfo = {
  user?: {
    id: string;
    email: string;
    fullName?: string;
  };
  roles?: string[];
  scopes: {
    countryIds: string[];
    countryBranchIds: string[];
    cityBranchIds: string[];
    isSuperAdmin: boolean;
    summary?: {
      countryName?: string;
      branchDisplayName?: string;
      branchName?: string;
    };
  };
};

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

function monthStartIso() {
  const d = new Date();
  d.setDate(1);
  return d.toISOString().slice(0, 10);
}

function cleanDate(val: string | null | undefined): string {
  if (!val) return "-";
  if (val.includes("T")) return val.split("T")[0];
  if (val.includes(" ")) return val.split(" ")[0];
  return val;
}

function entrySerial(row: ReportRow): string {
  return (
    row.super_admin_serial_number ||
    row.entry_serial_number ||
    row.country_transaction_serial_number ||
    row.branch_transaction_serial_number ||
    row.voucher_no ||
    "-"
  );
}

function fmtNumber(value: number | string | null | undefined) {
  const n = Number(value);
  if (!Number.isFinite(n)) return "0.00";
  return n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function csvEscape(value: string) {
  const v = (value ?? "").toString();
  if (/[",\r\n]/.test(v)) return `"${v.replace(/"/g, '""')}"`;
  return v;
}

function downloadTextFile(filename: string, contents: string, mime = "text/plain") {
  const blob = new Blob([(mime.includes("csv") ? "\uFEFF" : "") + contents], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function branchName(row: ReportRow) {
  return row.city_branches?.name ?? row.country_branches?.name ?? "-";
}

function billNumber(row: ReportRow) {
  return row.source_reference_no || row.reference_no || "-";
}

function primaryLine(row: ReportRow): ReportLine | undefined {
  return row.roznamcha_lines?.[0];
}

function getLineRoznamchaType(row: ReportRow, line: ReportLine | undefined | null, lang: SupportedLanguage): { code: string; label: string; badgeClass: string } {
  const d = Number(line?.debit || 0);
  const c = Number(line?.credit || 0);
  const ledgerName = (line?.ledgers?.name || "").toLowerCase();
  const ledgerCode = (line?.account_number || line?.ledgers?.code || "").toLowerCase();
  const jrn = (row.journal_no || "").toUpperCase();
  const vch = (row.voucher_no || "").toUpperCase();
  const txType = (row.source_transaction_type || "").toLowerCase();

  const isCash = ledgerName.includes("cash") || ledgerCode.includes("csh") || jrn.startsWith("CSH-") || vch.startsWith("CSH-") || row.entry_category === "cash" || row.source_module === "cash_entry";
  const isBank = ledgerName.includes("bank") || ledgerCode.includes("bnk") || ledgerCode.includes("bank") || jrn.startsWith("BNK-") || vch.startsWith("BR-") || vch.startsWith("BP-") || row.entry_category === "bank";

  if (isCash) {
    if (d > 0) {
      return { code: "CR", label: translateHeader("CASH RECEIPT (CR)", lang), badgeClass: "bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950 dark:text-emerald-300" };
    }
    if (c > 0) {
      return { code: "CP", label: translateHeader("CASH PAYMENT (CP)", lang), badgeClass: "bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950 dark:text-amber-300" };
    }
    return { code: "CR", label: translateHeader("CASH RECEIPT (CR)", lang), badgeClass: "bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950 dark:text-emerald-300" };
  }

  if (isBank) {
    if (d > 0) {
      return { code: "BR", label: translateHeader("BANK RECEIPT (BR)", lang), badgeClass: "bg-blue-100 text-blue-800 border-blue-300 dark:bg-blue-950 dark:text-blue-300" };
    }
    if (c > 0) {
      return { code: "BP", label: translateHeader("BANK PAYMENT (BP)", lang), badgeClass: "bg-purple-100 text-purple-800 border-purple-300 dark:bg-purple-950 dark:text-purple-300" };
    }
    return { code: "BR", label: translateHeader("BANK RECEIPT (BR)", lang), badgeClass: "bg-blue-100 text-blue-800 border-blue-300 dark:bg-blue-950 dark:text-blue-300" };
  }

  if (txType.includes("transfer")) {
    return { code: "TR", label: t(lang, "roz.transfer_report", "Transfer"), badgeClass: "bg-cyan-100 text-cyan-800 border-cyan-300 dark:bg-cyan-950 dark:text-cyan-300" };
  }

  if (d > 0 && c === 0) {
    return { code: "DR", label: translateHeader("DEBIT", lang), badgeClass: "bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-950 dark:text-rose-300" };
  }
  if (c > 0 && d === 0) {
    return { code: "CR", label: translateHeader("CREDIT", lang), badgeClass: "bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950 dark:text-emerald-300" };
  }

  const catLabel = getCategoryLabel(row.entry_category, lang);
  return { code: "JV", label: catLabel !== "-" ? catLabel : translateHeader("JOURNAL VOUCHER (JV)", lang), badgeClass: "bg-slate-100 text-slate-800 border-slate-300 dark:bg-slate-800 dark:text-slate-300" };
}



export function RoznamchaTypeReportView({
  lang,
  pageTitle,
  entryCategory
}: {
  lang: SupportedLanguage;
  pageTitle: string;
  entryCategory: RoznamchaEntryCategory | "all";
}) {
  const router = useRouter();
  const activeLang = useActiveLanguage();
  const currentLang = activeLang || lang;
  const isRtl = ["ur", "ar", "fa", "ps"].includes(currentLang);
  // Central i18n shorthand (keys live in lib/i18n/ui.ts with all 5 languages).
  const tt = (key: string, fallback: string) => t(currentLang, key as never, fallback);

  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<ReportResponse | null>(null);
  const [sessionInfo, setSessionInfo] = useState<SessionInfo | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [showAllCategories, setShowAllCategories] = useState(false);
  const [actionsMenuOpen, setActionsMenuOpen] = useState(false);
  const [actionsSlot, setActionsSlot] = useState<HTMLElement | null>(null);
  const [titleSlot, setTitleSlot] = useState<HTMLElement | null>(null);

  const [fromDate, setFromDate] = useState(monthStartIso());
  const [toDate, setToDate] = useState(todayIso());
  const [countryId, setCountryId] = useState<string>("all");
  const [branchId, setBranchId] = useState<string>("all");
  const [debitCredit, setDebitCredit] = useState<string>("all");
  const [currency, setCurrency] = useState<string>("all");
  const [referenceNo, setReferenceNo] = useState("");
  const [billNo, setBillNo] = useState("");
  const [status, setStatus] = useState<string>("all");
  const [selectedCategory, setSelectedCategory] = useState<RoznamchaEntryCategory | "all">(entryCategory);
  const [q, setQ] = useState("");
  const [sortBy, setSortBy] = useState("entry_date");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  useEffect(() => {
    setActionsSlot(document.getElementById("erp-page-actions-slot"));
    setTitleSlot(document.getElementById("erp-page-title-slot"));
  }, []);

  async function fetchSessionInfo() {
    return apiGet<SessionInfo>("/api/erp/auth/session");
  }

  function buildParams(info: SessionInfo | null | undefined, pg: number, size: number) {
    const params = new URLSearchParams();
    if (selectedCategory !== "all") params.set("entryCategory", selectedCategory);
    if (fromDate) params.set("fromDate", fromDate);
    if (toDate) params.set("toDate", toDate);
    if (!info?.scopes?.isSuperAdmin) {
      if (info?.scopes?.countryIds?.[0]) params.set("countryId", info.scopes.countryIds[0]);
      if (info?.scopes?.cityBranchIds?.[0]) params.set("cityBranchId", info.scopes.cityBranchIds[0]);
      else if (info?.scopes?.countryBranchIds?.[0]) params.set("countryBranchId", info.scopes.countryBranchIds[0]);
    } else {
      if (countryId !== "all") params.set("countryId", countryId);
      if (branchId !== "all") params.set("branchId", branchId);
    }
    if (debitCredit !== "all") params.set("debitCredit", debitCredit);
    if (currency !== "all") params.set("currency", currency);
    if (referenceNo.trim()) params.set("referenceNo", referenceNo.trim());
    if (billNo.trim()) params.set("billNo", billNo.trim());
    if (status !== "all") params.set("status", status);
    if (q.trim()) params.set("q", q.trim());
    params.set("sortBy", sortBy);
    params.set("sortDir", sortDir);
    params.set("page", String(pg));
    params.set("pageSize", String(size));
    return params;
  }

  async function loadData() {
    setLoading(true);
    try {
      let info = sessionInfo;
      if (!info) {
        info = await fetchSessionInfo();
        setSessionInfo(info);
      }

      const params = buildParams(info, page, pageSize);

      const res = await apiGet<ReportResponse>(`/api/erp/roznamcha/reports?${params.toString()}`);
      setData(res);
    } catch (err) {
      console.error("Failed to load Roznamcha report data:", err);
      setData(null);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, pageSize, sortBy, sortDir, selectedCategory]);

  const currencyOptions = useMemo<SearchSelectOption[]>(() => {
    const list = ["AED", "USD", "PKR", "AFN", "EUR", "GBP", "SAR", "INR", "CAD", "AUD"];
    return list.map((c) => ({ value: c, label: c }));
  }, []);

  const rows = data?.entries ?? [];

  const displayRows = useMemo(() => {
    if (!rows || rows.length === 0) return [];
    return rows.flatMap((row) => {
      const lines = row.roznamcha_lines && row.roznamcha_lines.length > 0 ? row.roznamcha_lines : [null];
      return lines.map((line, lineIndex) => ({
        row,
        line,
        lineIndex,
        totalLines: lines.length,
      }));
    });
  }, [rows]);

  function applySearch() {
    setPage(1);
    loadData();
  }

  function resetFilters() {
    setFromDate(monthStartIso());
    setToDate(todayIso());
    setCountryId("all");
    setBranchId("all");
    setDebitCredit("all");
    setCurrency("all");
    setReferenceNo("");
    setBillNo("");
    setStatus("all");
    setSelectedCategory(entryCategory);
    setQ("");
    setPage(1);
    setTimeout(loadData, 20);
  }

  const localizedPageTitle = useMemo(() => {
    switch (entryCategory) {
      case "all": return tt("nav.all_roznamcha_report", "All Roznamcha Report");
      case "business": return tt("nav.business_report", "Business Roznamcha Report");
      case "bank": return tt("nav.bank_report_roz", "Bank Roznamcha Report");
      case "cash": return tt("nav.cash_entry_report", "Cash Roznamcha Report");
      case "invoice": return tt("nav.invoice_report", "Invoice Roznamcha Report");
      case "transfer": return tt("roz.transfer_report", "Transfer Roznamcha Report");
      default: return pageTitle;
    }
  }, [entryCategory, pageTitle, currentLang]);

  function exportCsv() {
    const headers = [
      tt("rozrep.sno", "S.No"),
      tt("rozrep.date", "Date"),
      tt("rozrep.entry_serial", "Entry Serial"),
      tt("rozrep.country", "Country"),
      tt("rozrep.branch", "Branch"),
      tt("rozrep.user", "User"),
      tt("rozrep.entry_type", "Entry Type"),
      tt("rozrep.roznamcha_type", "Roznamcha Type"),
      tt("rozrep.account_no", "Account No"),
      tt("rozrep.account_name", "Account Name"),
      tt("rozrep.narration", "Narration / Remarks"),
      tt("rozrep.currency", "Currency"),
      tt("rozrep.credit", "Credit"),
      tt("rozrep.debit", "Debit"),
      ...(data?.canViewUsd ? [tt("lgr.exchange_rate", "Exchange Rate"), tt("lgr.credit_usd", "Credit (USD)"), tt("lgr.debit_usd", "Debit (USD)")] : []),
      tt("rozrep.balance", "Balance"),
      tt("tax_einv.rep_direction", "Direction"),
      tt("rozrep.bill_ref", "Bill/Ref No"),
      tt("rozrep.status", "Status")
    ];

    let csvIdx = 1;
    const lines = rows.flatMap((row) => {
      const lineList = row.roznamcha_lines && row.roznamcha_lines.length > 0 ? row.roznamcha_lines : [null];
      return lineList.map((line) => {
        const debit = Number(line?.debit || 0);
        const credit = Number(line?.credit || 0);
        const netDiff = Math.abs(debit - credit);
        const balDir = debit > credit ? "DR" : credit > debit ? "CR" : "—";
        const rType = getLineRoznamchaType(row, line, currentLang);
        return [
          csvIdx++,
          cleanDate(row.entry_date || row.created_at),
          entrySerial(row),
          row.countries?.name ?? "-",
          branchName(row),
          row.profiles?.full_name ?? "-",
          entryTypeText(row, currentLang),
          `${rType.code} · ${rType.label}`,
          line?.account_number || line?.ledgers?.code || "-",
          line?.ledgers?.name ?? "-",
          line?.description || row.narration || "-",
          line?.currency ?? row.countries?.currency_code ?? "-",
          credit ? credit.toFixed(2) : "0.00",
          debit ? debit.toFixed(2) : "0.00",
          ...(data?.canViewUsd ? [usdCells(line).rate, usdCells(line).creditUsd.toFixed(2), usdCells(line).debitUsd.toFixed(2)] : []),
          netDiff.toFixed(2),
          balDir,
          billNumber(row),
          formatStatus(row.status, currentLang)
        ].map(String).map(csvEscape).join(",");
      });
    });

    const csvContent = "\uFEFF" + [headers.map(csvEscape).join(","), ...lines].join("\r\n");
    downloadTextFile(`roznamcha-${selectedCategory}-${todayIso()}.csv`, csvContent, "text/csv");
  }

  async function fetchAllRowsForPrint(): Promise<typeof rows> {
    // Print every row matching the applied filters (all pages), not only the visible page.
    const size = 200;
    const collected: typeof rows = [];
    let pg = 1;
    for (;;) {
      const res = await apiGet<ReportResponse>(`/api/erp/roznamcha/reports?${buildParams(sessionInfo, pg, size).toString()}`);
      const batch = (res?.entries ?? []) as typeof rows;
      collected.push(...batch);
      const total = res?.totalCount ?? collected.length;
      if (batch.length < size || collected.length >= total || pg >= 100) break;
      pg += 1;
    }
    return collected;
  }

  async function printReport() {
    const printRows = await fetchAllRowsForPrint();
    let totDr = 0;
    let totCr = 0;
    for (const r of printRows) {
      for (const l of r.roznamcha_lines ?? []) {
        totDr += Number(l.debit || 0);
        totCr += Number(l.credit || 0);
      }
    }

    const sc = sessionInfo?.scopes;
    const brand = await resolveLedgerBranding(
      {
        countryId: sc?.countryIds?.[0] ?? null,
        countryBranchId: sc?.countryBranchIds?.[0] ?? null,
        cityBranchId: sc?.cityBranchIds?.[0] ?? null,
        countryName: sc?.summary?.countryName ?? null,
        cityBranchName: sc?.summary?.branchDisplayName ?? sc?.summary?.branchName ?? null,
      },
      currentLang,
      sessionInfo?.user?.fullName,
    );

    let printIdx = 1;
    openUniversalPrintReport({
      title: localizedPageTitle,
      subtitle: `From: ${fromDate || "Start"} | To: ${toDate || "Today"} | Total Entries: ${data?.totalCount ?? printRows.length}`,
      lang: currentLang,
      moduleType: "roznamcha",
      orientation: "landscape",
      companyInfo: brand.companyInfo,
      scope: {
        company: brand.entityName || undefined,
        country: brand.countryName || sessionInfo?.scopes?.summary?.countryName || "",
        branch: brand.branchName || sessionInfo?.scopes?.summary?.branchDisplayName || sessionInfo?.scopes?.summary?.branchName || "Main Branch",
        currency: brand.companyInfo.currency || "",
        dateRange: `${fromDate || "Start"} → ${toDate || "Today"}`,
        userName: sessionInfo?.user?.fullName || "ERP User",
      },
      columns: [
        { key: "srNo", label: tt("rozrep.sno", "S.No"), width: "4%", align: "center" },
        { key: "entryDate", label: tt("rozrep.date", "Date"), format: "date", width: "8%" },
        { key: "entrySerial", label: tt("rozrep.entry_serial", "Entry Serial"), align: "center", width: "9%" },
        { key: "countryName", label: tt("rozrep.country", "Country"), width: "8%" },
        { key: "branchName", label: tt("rozrep.branch", "Branch"), width: "9%" },
        { key: "userName", label: tt("rozrep.user", "User"), width: "8%" },
        { key: "entryType", label: tt("rozrep.entry_type", "Entry Type"), width: "8%" },
        { key: "roznamchaType", label: tt("rozrep.roznamcha_type", "Roznamcha Type"), width: "10%" },
        { key: "accountNo", label: tt("rozrep.account_no", "Account No"), width: "8%" },
        { key: "accountName", label: tt("rozrep.account_name", "Account Name"), width: "12%" },
        { key: "narration", label: tt("rozrep.narration", "Narration / Remarks"), width: "12%" },
        { key: "credit", label: tt("rozrep.credit", "Credit"), format: "currency", align: "right", width: "7%" },
        { key: "debit", label: tt("rozrep.debit", "Debit"), format: "currency", align: "right", width: "7%" },
        ...(data?.canViewUsd ? [
          { key: "rate", label: tt("lgr.exchange_rate", "Exchange Rate"), align: "right" as const, width: "6%" },
          { key: "creditUsd", label: tt("lgr.credit_usd", "Credit (USD)"), format: "currency" as const, align: "right" as const, width: "7%" },
          { key: "debitUsd", label: tt("lgr.debit_usd", "Debit (USD)"), format: "currency" as const, align: "right" as const, width: "7%" },
        ] : []),
        { key: "balance", label: tt("rozrep.balance", "Balance"), align: "right", width: "8%" },
      ],
      rows: printRows.flatMap((row) => {
        const lineList = row.roznamcha_lines && row.roznamcha_lines.length > 0 ? row.roznamcha_lines : [null];
        return lineList.map((line) => {
          const debit = Number(line?.debit || 0);
          const credit = Number(line?.credit || 0);
          const netDiff = Math.abs(debit - credit);
          const balDir = debit > credit ? "DR" : credit > debit ? "CR" : "—";
          const rType = getLineRoznamchaType(row, line, currentLang);
          return {
            srNo: printIdx++,
            entryDate: cleanDate(row.entry_date || row.created_at),
            entrySerial: entrySerial(row),
            countryName: row.countries?.name ?? "-",
            branchName: branchName(row),
            userName: row.profiles?.full_name ?? "-",
            entryType: entryTypeText(row, currentLang),
            roznamchaType: `${rType.code} · ${rType.label}`,
            ...usdCells(line),
            accountNo: line?.account_number || line?.ledgers?.code || "-",
            accountName: line?.ledgers?.name ?? "-",
            narration: line?.description || row.narration || "-",
            debit,
            credit,
            balance: `${fmtNumber(netDiff)} ${balDir}`,
          };
        });
      }),
      totals: {
        debit: totDr,
        credit: totCr,
      },
      autoPrint: false,
    });
  }

  function toggleSort(column: string) {
    if (sortBy === column) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortBy(column);
      setSortDir("desc");
    }
  }

  return (
    <div dir={isRtl ? "rtl" : "ltr"} lang={currentLang} className="w-full space-y-3 text-foreground animate-in fade-in duration-200">
      {/* Top Standard ERP Report Toolbar Strip (Matches exact UI design) */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-white/95 px-3 py-1.5 shadow-xs transition-all dark:border-slate-800 dark:bg-slate-900/90">
        <div className="flex flex-wrap items-center gap-2">
          {/* Back Button */}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => router.back()}
            className="h-7 gap-1 rounded-lg border-slate-200 bg-slate-50 px-2.5 text-[11px] font-bold text-slate-700 hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            {isRtl ? <ChevronRight className="h-3 w-3" /> : <ChevronLeft className="h-3 w-3" />}
            {tt("rozrep.back", "Back")}
          </Button>

          {/* Filter Drawer Toggle */}
          <Button
            type="button"
            variant={filtersOpen ? "default" : "outline"}
            size="sm"
            className="h-7 gap-1 rounded-lg px-2 text-[11px] font-bold"
            onClick={() => setFiltersOpen((v) => !v)}
          >
            <SlidersHorizontal className="h-3 w-3" aria-hidden />
            {filtersOpen ? tt("rozrep.hide_filters", "Hide Filters") : tt("rozrep.search_filters", "Search / Filters")}
          </Button>

          {/* Live Search Input */}
          <div className="relative min-w-[140px] sm:min-w-[180px]">
            <Search className={cn("pointer-events-none absolute top-1/2 h-3 w-3 -translate-y-1/2 text-muted-foreground", isRtl ? "right-2" : "left-2")} />
            <Input
              type="text"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") applySearch();
              }}
              placeholder={tt("rozrep.filter_entries_ph", "Filter entries...")}
              className={cn("h-7 text-[11px] rounded-lg border-slate-200 bg-slate-50 focus-visible:bg-white dark:border-slate-700 dark:bg-slate-800 dark:focus-visible:bg-slate-900", isRtl ? "pr-7 pl-6" : "pl-7 pr-6")}
            />
            {q && (
              <button
                type="button"
                onClick={() => {
                  setQ("");
                  setTimeout(applySearch, 50);
                }}
                className={cn("absolute top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600", isRtl ? "left-2" : "right-2")}
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>

          {/* Reload / Refresh Button */}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={loadData}
            disabled={loading}
            className="h-7 gap-1 rounded-lg border-slate-200 bg-slate-50 px-2 text-[11px] font-bold text-slate-700 hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <RefreshCcw className={cn("h-3 w-3", loading && "animate-spin")} />
            {tt("rozrep.reload", "Reload")}
          </Button>
        </div>

        {/* Visible Print action (journal register print standard) — prints ALL matching rows */}
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => void printReport()}
          data-testid="print-action"
          className="h-7 gap-1 rounded-lg px-2.5 text-[11px] font-bold"
        >
          <Printer className="h-3 w-3" />
          {tt("report.print", "Print")}
        </Button>

        {/* Action Dropdown Menu */}
        <div className="relative">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setActionsMenuOpen((v: boolean) => !v)}
            className="h-7 gap-1 rounded-lg border-blue-200 bg-blue-50/50 px-2.5 text-[11px] font-bold text-blue-700 hover:bg-blue-100 dark:border-blue-900/50 dark:bg-blue-950/30 dark:text-blue-400"
          >
            <MoreVertical className="h-3 w-3" />
            {tt("rozrep.actions", "Actions")}
          </Button>
          {actionsMenuOpen && (
            <>
              <div
                className="fixed inset-0 z-40"
                onClick={() => setActionsMenuOpen(false)}
              />
              <div className={cn("absolute top-full mt-1 z-50 min-w-[170px] rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl animate-in fade-in zoom-in-95 dark:border-slate-800 dark:bg-slate-900", isRtl ? "left-0" : "right-0")}>
                <button
                  type="button"
                  onClick={() => {
                    setActionsMenuOpen(false);
                    void printReport();
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-start text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <Printer className="h-3.5 w-3.5 text-blue-600" />
                  {tt("report.print_pdf_document", "Print / PDF")}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActionsMenuOpen(false);
                    exportCsv();
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-start text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <DownloadActionIcon className="h-3.5 w-3.5 text-emerald-600" />
                  {tt("report.export_csv", "Export CSV")}
                </button>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Top 4 KPI Analytics Cards (Matches exact ERP screenshot layout) */}
      <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
        {/* Card 1: Branch & User Details */}
        <div className="flex flex-col rounded-xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900 overflow-hidden">
          <div className="flex items-center gap-2 px-3 py-2 border-b border-slate-100 dark:border-slate-800 bg-blue-50/60 dark:bg-blue-900/15">
            <div className="bg-blue-600 p-1 rounded-full text-white flex-shrink-0">
              <Users className="h-3 w-3" />
            </div>
            <h4 className="text-[11px] font-black uppercase tracking-wider text-blue-800 dark:text-blue-400">
              1. {tt("rozrep.branch_user_details", "BRANCH & USER DETAILS")}
            </h4>
          </div>
          <div className="p-3 flex flex-col gap-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400 h-full">
            <div className="flex justify-between items-center">
              <span>{tt("rozrep.country_label", "COUNTRY:")}</span>
              <span className="font-black text-slate-800 dark:text-slate-200">
                {sessionInfo?.scopes?.summary?.countryName ?? "—"}
              </span>
            </div>
            <div className="flex justify-between items-center">
              <span>{tt("rozrep.branch_name_label", "BRANCH NAME:")}</span>
              <span className="font-black text-slate-800 dark:text-slate-200">
                {sessionInfo?.scopes?.summary?.branchDisplayName ?? sessionInfo?.scopes?.summary?.branchName ?? "UNITED ARAB EMIRATES MAIN BRANCH"}
              </span>
            </div>
            <div className="flex justify-between items-center">
              <span>{tt("rozrep.user_id_label", "USER ID:")}</span>
              <span className="font-mono text-[11px] text-slate-700 dark:text-slate-300">
                {sessionInfo?.user?.id ?? "90902409-5512-47d1-8612-3095f2285406"}
              </span>
            </div>
            <div className="flex justify-between items-center">
              <span>{tt("rozrep.user_name_label", "USER NAME:")}</span>
              <span className="font-black text-slate-800 dark:text-slate-200">
                {sessionInfo?.user?.fullName ?? "SUPER ADMIN"}
              </span>
            </div>
            <div className="flex justify-between items-center">
              <span>{tt("rozrep.role_label", "ROLE:")}</span>
              <span className="font-black text-blue-600 dark:text-blue-400 uppercase">
                {sessionInfo?.roles?.[0] ? formatStatus(sessionInfo.roles[0], currentLang) : "SUPER ADMIN"}
              </span>
            </div>
            <div className="flex justify-between items-center">
              <span>{tt("rozrep.datetime_label", "DATE & TIME:")}</span>
              <span className="font-bold text-slate-700 dark:text-slate-300" suppressHydrationWarning>
                {new Date().toLocaleDateString(currentLang === "en" ? "en-GB" : currentLang, { day: "2-digit", month: "short", year: "numeric" })},{" "}
                {new Date().toLocaleTimeString(currentLang === "en" ? "en-US" : currentLang, { hour: "2-digit", minute: "2-digit", hour12: true })}
              </span>
            </div>
            <div className="flex justify-between items-center mt-auto pt-1.5 border-t border-slate-100 dark:border-slate-800 text-[11px]">
              <span>{tt("rozrep.status_label", "STATUS:")}</span>
              <span className="font-bold text-emerald-600 dark:text-emerald-400">{tt("rozrep.active", "ACTIVE")}</span>
            </div>
          </div>
        </div>

        {/* Card 2: Global Financial Summary */}
        <div className="flex flex-col rounded-xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900 overflow-hidden">
          <div className="flex items-center gap-2 px-3 py-2 border-b border-slate-100 dark:border-slate-800 bg-emerald-50/60 dark:bg-emerald-900/15">
            <div className="bg-emerald-600 p-1 rounded-full text-white flex-shrink-0">
              <DollarSign className="h-3 w-3" />
            </div>
            <h4 className="text-[11px] font-black uppercase tracking-wider text-emerald-800 dark:text-emerald-400">
              2. {tt("rozrep.global_financial_summary", "GLOBAL FINANCIAL SUMMARY")}
            </h4>
          </div>
          <div className="p-3 flex flex-col gap-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400 h-full">
            <div className="flex justify-between items-center">
              <span>{tt("rozrep.total_global_entries", "TOTAL GLOBAL ENTRIES:")}</span>
              <span className="font-black text-slate-800 dark:text-slate-200">{data?.totalCount ?? 0}</span>
            </div>
            <div className="flex justify-between items-center">
              <span>{tt("bankroz.total_credit", "Total Credit")} (AED):</span>
              <span className="font-black text-emerald-600 dark:text-emerald-400 font-mono">{fmtNumber(data?.totalCredit ?? 0)}</span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-rose-600 dark:text-rose-400">{tt("bankroz.total_debit", "Total Debit")} (AED):</span>
              <span className="font-black text-rose-600 dark:text-rose-400 font-mono">{fmtNumber(data?.totalDebit ?? 0)}</span>
            </div>
            <div className="flex justify-between items-center mt-auto pt-1.5 border-t border-slate-100 dark:border-slate-800">
              <span className="text-slate-700 dark:text-slate-300 font-bold">{tt("jrn.net_balance", "Net Balance")} (AED):</span>
              <div className="flex items-center gap-1.5">
                <span className="font-black text-blue-600 dark:text-blue-400 font-mono text-sm">{fmtNumber(Math.abs(data?.netBalance ?? 0))}</span>
                {data?.netBalance ? (
                  <span className={cn(
                    "rounded px-1.5 py-0.2 text-[11px] font-black uppercase border tracking-wider",
                    data.netBalance > 0
                      ? "bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300 border-rose-300/40"
                      : "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300 border-emerald-300/40"
                  )}>
                    {data.netBalance > 0 ? "DR" : "CR"}
                  </span>
                ) : (
                  <span className="text-[11px] text-slate-400 font-mono">—</span>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Card 3: Bill Entries Summary */}
        <div className="flex flex-col rounded-xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900 overflow-hidden">
          <div className="flex items-center gap-2 px-3 py-2 border-b border-slate-100 dark:border-slate-800 bg-purple-50/60 dark:bg-purple-900/15">
            <div className="bg-purple-600 p-1 rounded-full text-white flex-shrink-0">
              <Receipt className="h-3 w-3" />
            </div>
            <h4 className="text-[11px] font-black uppercase tracking-wider text-purple-800 dark:text-purple-400">
              3. {tt("report.bill_entries_summary", "BILL ENTRIES SUMMARY")}
            </h4>
          </div>
          <div className="p-3 flex flex-col gap-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400 h-full">
            <div className="flex justify-between items-center">
              <span>{tt("rozrep.total_bill_entries", "TOTAL BILL ENTRIES:")}</span>
              <span className="font-black text-slate-800 dark:text-slate-200">{data?.totalCount ?? 0}</span>
            </div>
            <div className="flex justify-between items-center">
              <span>{tt("rozrep.cleared_entries", "CLEARED ENTRIES:")}</span>
              <span className="font-black text-emerald-600 dark:text-emerald-400">{data?.postedCount ?? 0}</span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-rose-600">{tt("rozrep.remaining_entries", "REMAINING ENTRIES:")}</span>
              <span className="font-black text-rose-600">{data?.pendingCount ?? 0}</span>
            </div>
            <div className="flex justify-between items-center mt-auto pt-1.5 border-t border-slate-100 dark:border-slate-800 text-[11px]">
              <span>{tt("rozrep.system_status", "SYSTEM STATUS:")}</span>
              <span className="font-bold text-emerald-600 dark:text-emerald-400">{tt("rozrep.online_synced", "ONLINE & SYNCED")}</span>
            </div>
          </div>
        </div>

        {/* Card 4: All Categories Breakdown */}
        <button
          type="button"
          onClick={() => setShowAllCategories(!showAllCategories)}
          className={cn(
            "flex flex-col rounded-xl border transition-all duration-200 text-start overflow-hidden h-full group cursor-pointer",
            showAllCategories
              ? "border-orange-500 bg-orange-50/30 shadow-md dark:border-orange-500/50 dark:bg-orange-950/20"
              : "border-slate-200 bg-white shadow-xs hover:border-orange-300 hover:shadow-md dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700"
          )}
        >
          <div className={cn(
            "flex items-center justify-between px-3 py-2 border-b w-full transition-colors",
            showAllCategories
              ? "border-orange-200 bg-orange-100/50 dark:border-orange-900/50 dark:bg-orange-900/30"
              : "border-slate-100 bg-orange-50/60 dark:border-slate-800 dark:bg-orange-900/15"
          )}>
            <div className="flex items-center gap-2">
              <div className="bg-orange-600 p-1 rounded-full text-white flex-shrink-0">
                <Globe2 className="h-3 w-3" />
              </div>
              <h4 className="text-[11px] font-black uppercase tracking-wider text-orange-800 dark:text-orange-400">
                4. {tt("report.all_countries_report", "ALL COUNTRIES REPORT")}
              </h4>
            </div>
            <ChevronDown className={cn("h-3.5 w-3.5 text-orange-600 transition-transform duration-200", showAllCategories ? "rotate-180" : "")} />
          </div>
          <div className="p-3 flex flex-col justify-between h-full w-full">
            <div className="space-y-1">
              <div className="text-[11px] font-bold text-slate-700 dark:text-slate-300">
                {tt("report.active_types", "Active Types")}: <span className="font-extrabold text-orange-600">{tt("report.all_categories", "All Categories")}</span>
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                {tt("report.current_filter", "Current Filter")}: <span className="font-semibold text-slate-700 dark:text-slate-300">{selectedCategory === "all" ? tt("report.all_categories", "All Categories") : getCategoryLabel(selectedCategory, currentLang)}</span>
              </div>
            </div>
            <div className="mt-2.5 flex items-center justify-between pt-1.5 border-t border-slate-100 dark:border-slate-800">
              <span className="text-[11px] font-bold text-orange-600 group-hover:underline">
                {showAllCategories ? tt("report.hide_details", "Hide Details") : tt("report.show_details", "Show Details")}
              </span>
              <span className="text-[11px] font-bold text-orange-600 bg-orange-100/80 dark:bg-orange-950/60 px-1.5 py-0.5 rounded whitespace-nowrap">
                {tt("report.explore", "EXPLORE")} {isRtl ? "←" : "→"}
              </span>
            </div>
          </div>
        </button>
      </div>

      {/* Expanded Breakdown Directory */}
      {showAllCategories ? (
        <div className="rounded-xl border border-orange-200 bg-orange-50/40 p-3.5 dark:border-orange-900/50 dark:bg-orange-950/20 animate-in fade-in slide-in-from-top-2">
          <div className="flex items-center justify-between mb-2.5">
            <h3 className="text-xs font-black uppercase tracking-wider text-orange-900 dark:text-orange-300">
              {tt("rozrep.category_directory", "Roznamcha Entry Category Directory")}
            </h3>
            <span className="text-[11px] text-orange-700 dark:text-orange-400">
              {tt("rozrep.category_directory_hint", "Click a category to filter instantly")}
            </span>
          </div>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
            {(["cash", "bank", "invoice", "transfer", "business"] as RoznamchaEntryCategory[]).map((cat) => (
              <div
                key={cat}
                onClick={() => {
                  setSelectedCategory(cat);
                  setPage(1);
                }}
                className={cn(
                  "cursor-pointer rounded-xl border p-2.5 transition-all hover:shadow-md",
                  selectedCategory === cat
                    ? "border-orange-500 bg-orange-100/70 dark:border-orange-400 dark:bg-orange-900/40 font-bold"
                    : "border-white/80 bg-white/90 dark:border-slate-800 dark:bg-slate-900/80"
                )}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black text-slate-800 dark:text-slate-200 uppercase">{getCategoryLabel(cat, currentLang)}</span>
                  <span className="text-[11px] font-mono text-slate-400">#{cat}</span>
                </div>
                <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                  {selectedCategory === cat ? tt("rozrep.active_view", "Active View") : tt("rozrep.click_to_view", "Click to view")}
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {/* Collapsible Search & Filter Panel */}
      {filtersOpen ? (
        <Card className="border-slate-200/80 shadow-xs animate-in fade-in slide-in-from-top-2">
          <CardContent className="p-3.5 space-y-3">
            <div className="grid gap-3 md:grid-cols-4 xl:grid-cols-6">
              <div className="space-y-1 md:col-span-2">
                <Label className="text-[11px] text-muted-foreground">{tt("datepick.date_range", "Date Range")}</Label>
                <ErpDatePicker
                  mode="range"
                  lang={activeLang}
                  size="sm"
                  value={{ from: fromDate || null, to: toDate || null }}
                  onApply={(v) => {
                    setFromDate(v.from ?? monthStartIso());
                    setToDate(v.to ?? todayIso());
                  }}
                />
              </div>
              {entryCategory === "all" ? (
                <div className="space-y-1">
                  <Label className="text-[11px] text-muted-foreground">{tt("rozrep.entry_type", "Entry Type")}</Label>
                  <select
                    className="h-8 w-full rounded-md border border-input bg-background px-2 text-xs"
                    value={selectedCategory}
                    onChange={(e) => setSelectedCategory(e.target.value as RoznamchaEntryCategory | "all")}
                  >
                    <option value="all">{tt("rozrep.all_types", "All Types")}</option>
                    {(["business", "bank", "cash", "invoice", "transfer"] as RoznamchaEntryCategory[]).map((value) => (
                      <option key={value} value={value}>{getCategoryLabel(value, currentLang)}</option>
                    ))}
                  </select>
                </div>
              ) : null}
              <div className="space-y-1">
                <Label className="text-[11px] text-muted-foreground">{tt("rozrep.debit_credit", "Debit / Credit")}</Label>
                <select
                  className="h-8 w-full rounded-md border border-input bg-background px-2 text-xs"
                  value={debitCredit}
                  onChange={(e) => setDebitCredit(e.target.value)}
                >
                  <option value="all">{tt("rozrep.all", "All")}</option>
                  <option value="debit">{tt("rozrep.debit", "Debit")}</option>
                  <option value="credit">{tt("rozrep.credit", "Credit")}</option>
                </select>
              </div>
              <SearchSelect
                label={tt("rozrep.currency_label", "Currency")}
                value={currency}
                placeholder={tt("rozrep.all", "All")}
                options={[{ value: "all", label: tt("rozrep.all", "All") }, ...currencyOptions]}
                onValueChange={setCurrency}
              />
              <div className="space-y-1">
                <Label className="text-[11px] text-muted-foreground">{tt("rozrep.status", "Status")}</Label>
                <select
                  className="h-8 w-full rounded-md border border-input bg-background px-2 text-xs"
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                >
                  <option value="all">{tt("rozrep.all", "All")}</option>
                  <option value="draft">{tt("rozrep.draft", "Draft")}</option>
                  <option value="posted">{tt("rozrep.posted", "Posted")}</option>
                  <option value="transferred">{tt("rozrep.transferred", "Transferred")}</option>
                  <option value="cancelled">{tt("rozrep.cancelled", "Cancelled")}</option>
                </select>
              </div>
              <div className="space-y-1">
                <Label className="text-[11px] text-muted-foreground">{tt("rozrep.reference_no", "Reference No")}</Label>
                <Input className="h-8 text-xs" value={referenceNo} onChange={(e) => setReferenceNo(e.target.value)} placeholder={tt("rozrep.reference_ph", "Reference number")} />
              </div>
              <div className="space-y-1">
                <Label className="text-[11px] text-muted-foreground">{tt("rozrep.bill_no", "Bill No")}</Label>
                <Input className="h-8 text-xs" value={billNo} onChange={(e) => setBillNo(e.target.value)} placeholder={tt("rozrep.bill_no_ph", "Bill number")} />
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" className="h-7 text-xs" onClick={applySearch} disabled={loading}>
                {tt("rozrep.apply_filter", "Apply")}
              </Button>
              <Button type="button" size="sm" variant="secondary" className="h-7 text-xs" onClick={resetFilters} disabled={loading}>
                {tt("rozrep.reset_filter", "Reset")}
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {/* Data Table */}
      <Card className="border-slate-200/80 shadow-xs">
        <CardHeader className="py-2 px-3 flex flex-row items-center justify-between border-b border-slate-100 dark:border-slate-800">
          <CardTitle className="text-xs font-bold text-slate-700 dark:text-slate-300">
            {tt("rozrep.total_entries", "Total Entries")}: <span className="font-extrabold text-blue-600 dark:text-blue-400">{data?.totalCount ?? 0}</span>
            {displayRows.length > (rows.length || 0) && (
              <span className="ms-2 text-slate-400 font-normal">
                ({displayRows.length} lines)
              </span>
            )}
          </CardTitle>
          <div className="text-[11px] font-semibold text-slate-500">
            {tt("rozrep.showing_page", "Showing Page")} {page} {tt("rozrep.of", "of")} {Math.ceil((data?.totalCount ?? 0) / pageSize) || 1}
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1400px] border-collapse text-xs">
              <thead className="bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-200 border-b border-slate-200 dark:border-slate-700">
                <tr>
                  <ReportTh className="text-center">{tt("rozrep.sno", "S.No")}</ReportTh>
                  <Th
                    className="p-2.5 text-center font-bold cursor-pointer select-none hover:bg-slate-200 dark:hover:bg-slate-700 whitespace-nowrap"
                    onClick={() => toggleSort("entry_date")}
                  >
                    {tt("rozrep.date", "Date")}{sortBy === "entry_date" ? (sortDir === "asc" ? " ↑" : " ↓") : ""}
                  </Th>
                  <ReportTh className="text-center">{tt("rozrep.entry_serial", "Entry Serial")}</ReportTh>
                  <ReportTh className="text-center">{tt("rozrep.country", "Country")}</ReportTh>
                  <ReportTh className="text-center">{tt("rozrep.branch", "Branch")}</ReportTh>
                  <ReportTh className="text-center">{tt("rozrep.user", "User")}</ReportTh>
                  <ReportTh className="text-center">{tt("rozrep.entry_type", "Entry Type")}</ReportTh>
                  <ReportTh className="text-center">{tt("rozrep.roznamcha_type", "Roznamcha Type")}</ReportTh>
                  <ReportTh className="text-center">{tt("rozrep.account_no", "Account No")}</ReportTh>
                  <ReportTh className="text-start">{tt("rozrep.account_name", "Account Name")}</ReportTh>
                  <ReportTh className="text-start">{tt("rozrep.narration", "Narration / Remarks")}</ReportTh>
                  <ReportTh className="text-center">{tt("rozrep.currency", "Currency")}</ReportTh>
                  <ReportTh className="text-end">{tt("rozrep.credit", "Credit")}</ReportTh>
                  <ReportTh className="text-end">{tt("rozrep.debit", "Debit")}</ReportTh>
                  {data?.canViewUsd && (
                    <>
                      <ReportTh className="text-end">{tt("lgr.exchange_rate", "Exchange Rate")}</ReportTh>
                      <ReportTh className="text-end">{tt("lgr.credit_usd", "Credit (USD)")}</ReportTh>
                      <ReportTh className="text-end">{tt("lgr.debit_usd", "Debit (USD)")}</ReportTh>
                    </>
                  )}
                  <ReportTh className="text-end">{tt("rozrep.balance", "Balance")}</ReportTh>
                  <ReportTh className="text-center">{tt("rozrep.bill_ref", "Bill/Ref No")}</ReportTh>
                  <ReportTh className="text-center">{tt("rozrep.status", "Status")}</ReportTh>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan={data?.canViewUsd ? 20 : 17} className="p-8 text-center text-sm text-muted-foreground">{tt("rozrep.loading_entries", "Loading Entries...")}</td></tr>
                ) : displayRows.length ? (
                  displayRows.map(({ row, line, lineIndex, totalLines }, idx) => {
                    const debit = Number(line?.debit || 0);
                    const credit = Number(line?.credit || 0);
                    const netDiff = Math.abs(debit - credit);
                    const balDirection = debit > credit ? "DR" : credit > debit ? "CR" : "—";
                    const rType = getLineRoznamchaType(row, line, currentLang);
                    const isEven = idx % 2 === 0;

                    return (
                      <tr key={`${row.id}-${line?.id || lineIndex}`} className={cn("border-t hover:bg-muted/40 transition-colors", isEven ? "bg-background" : "bg-muted/10")}>
                        <ReportTd className="text-center font-mono text-[11px] text-slate-500">{idx + 1 + (page - 1) * pageSize}</ReportTd>
                        <ReportTd className="text-center font-mono whitespace-nowrap font-medium text-[11px]">
                          {cleanDate(row.entry_date || row.created_at)}
                        </ReportTd>
                        <ReportTd className="text-center font-mono font-bold text-blue-600 dark:text-blue-400 whitespace-nowrap text-[11px]">
                          {entrySerial(row)}
                          {totalLines > 1 && (
                            <span className="ms-1 text-[11px] font-normal text-slate-400">
                              ({lineIndex + 1}/{totalLines})
                            </span>
                          )}
                        </ReportTd>
                        <ReportTd className="text-center whitespace-nowrap text-[11px] font-medium">{row.countries?.name ?? "-"}</ReportTd>
                        <ReportTd className="text-center whitespace-nowrap text-[11px] font-medium">{branchName(row)}</ReportTd>
                        <ReportTd className="text-center whitespace-nowrap text-[11px] text-slate-600 dark:text-slate-300">{row.profiles?.full_name ?? "-"}</ReportTd>
                        <ReportTd className="text-center whitespace-nowrap font-medium text-[11px]">
                          {purchaseBillType(row) ? <BillTypeChip row={row} lang={currentLang} /> : formatEntryType(row.source_transaction_type || row.type, currentLang)}
                        </ReportTd>
                        <ReportTd className="text-center whitespace-nowrap">
                          <span className={cn("inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-bold border", rType.badgeClass)}>
                            <span className="font-mono font-black">{rType.code}</span>
                            <span className="hidden sm:inline font-medium">· {rType.label}</span>
                          </span>
                        </ReportTd>
                        <ReportTd className="text-center font-mono font-bold text-slate-700 dark:text-slate-300 whitespace-nowrap text-[11px]">
                          {line?.account_number || line?.ledgers?.code || "-"}
                        </ReportTd>
                        <ReportTd className="text-start font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap text-[11px]">
                          {line?.ledgers?.name ?? "-"}
                        </ReportTd>
                        <ReportTd className="text-start max-w-[240px] truncate text-slate-600 dark:text-slate-300 text-[11px]">
                          <span title={line?.description || row.narration || ""}>{line?.description || row.narration || "-"}</span>
                        </ReportTd>
                        <ReportTd className="text-center font-mono font-bold text-slate-700 dark:text-slate-300 text-[11px]">
                          {line?.currency ?? row.countries?.currency_code ?? "-"}
                        </ReportTd>
                        <ReportTd className="text-end font-mono font-bold text-emerald-600 text-[11px]">{credit ? fmtNumber(credit) : "-"}</ReportTd>
                        <ReportTd className="text-end font-mono font-bold text-rose-600 text-[11px]">{debit ? fmtNumber(debit) : "-"}</ReportTd>
                        {data?.canViewUsd && (
                          <>
                            <ReportTd className="text-end font-mono text-[11px] text-slate-600 dark:text-slate-300 whitespace-nowrap"><bdi dir="ltr">{usdCells(line).rate}</bdi></ReportTd>
                            <ReportTd className="text-end font-mono text-[11px]">{usdCells(line).creditUsd ? fmtNumber(usdCells(line).creditUsd) : "-"}</ReportTd>
                            <ReportTd className="text-end font-mono text-[11px]">{usdCells(line).debitUsd ? fmtNumber(usdCells(line).debitUsd) : "-"}</ReportTd>
                          </>
                        )}
                        <ReportTd className="text-end whitespace-nowrap">
                          {netDiff > 0 ? (
                            <div className="inline-flex items-center gap-1 font-mono font-bold justify-end text-[11px]">
                              <span className={balDirection === "DR" ? "text-rose-600 dark:text-rose-400" : "text-emerald-600 dark:text-emerald-400"}>
                                {fmtNumber(netDiff)}
                              </span>
                              <span className={cn(
                                "rounded px-1.5 py-0.2 text-[11px] font-black uppercase tracking-wider border",
                                balDirection === "DR"
                                  ? "bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300 border-rose-300/40"
                                  : "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300 border-emerald-300/40"
                              )}>
                                {balDirection}
                              </span>
                            </div>
                          ) : (
                            <span className="text-slate-400 font-mono font-medium text-[11px]">0.00 —</span>
                          )}
                        </ReportTd>
                        <ReportTd className="text-center font-mono text-[11px] whitespace-nowrap text-slate-600 dark:text-slate-400">{billNumber(row)}</ReportTd>
                        <ReportTd className="text-center whitespace-nowrap">
                          <span className={cn(
                            "rounded-full px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider",
                            row.status === "posted"
                              ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300 border border-emerald-300/40"
                              : "bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300 border border-amber-300/40"
                          )}>
                            {formatStatus(row.status, currentLang)}
                          </span>
                        </ReportTd>
                      </tr>
                    );
                  })
                ) : (
                  <tr><td colSpan={data?.canViewUsd ? 20 : 17} className="p-8 text-center text-sm text-muted-foreground">{tt("rozrep.no_entries_found", "No entries found for the selected filters.")}</td></tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="p-2.5 border-t border-slate-100 dark:border-slate-800">
            <ReportPagination
              page={page}
              pageSize={pageSize}
              totalCount={data?.totalCount ?? 0}
              onPageChange={setPage}
              onPageSizeChange={(sz) => {
                setPageSize(sz);
                setPage(1);
              }}
            />
          </div>
        </CardContent>
      </Card>
    </div>
  );
}