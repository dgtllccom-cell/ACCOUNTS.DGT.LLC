"use client";

import { CurrencyName } from "@/components/i18n/currency-name";
import { DownloadActionIcon, PdfActionIcon } from "@/components/ui/download-action-icon";
import type { ReactNode } from "react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useCellHoverTitles } from "@/lib/ui/use-cell-hover-titles";
import { createPortal } from "react-dom";
import { Download, Expand, Eye, FileSpreadsheet, FileText, MoreVertical, PencilLine, Printer, Search, Trash2, CalendarDays, RefreshCw, SlidersHorizontal, Landmark, CheckCircle2, ChevronDown, ChevronRight, PackageCheck, FileCheck2, Building, Building2, MapPin, Phone, MessageCircle, Mail, Plus, X, Globe, User, Coins, DollarSign, Wallet, Truck } from "lucide-react";
import type { Route } from "next";
import { useRouter } from "next/navigation";

const getFlag = (countryName: string) => {
  if (!countryName) return "🌍";
  const c = countryName.toUpperCase();
  if (c.includes("PAKISTAN") || c === "PK") return "🇵🇰";
  if (c.includes("UNITED ARAB") || c === "UAE" || c.includes("EMIRATES") || c.includes("DUBAI")) return "🇦🇪";
  if (c.includes("AFGHANISTAN") || c === "AF") return "🇦🇫";
  if (c.includes("SAUDI") || c === "SA") return "🇸🇦";
  if (c.includes("UNITED STATES") || c === "USA" || c === "US") return "🇺🇸";
  if (c.includes("CHINA") || c === "CN") return "🇨🇳";
  if (c.includes("INDIA") || c === "IN") return "🇮🇳";
  if (c.includes("IRAN") || c === "IR") return "🇮🇷";
  if (c.includes("OMAN") || c === "OM") return "🇴🇲";
  if (c.includes("UNITED KINGDOM") || c === "UK" || c === "GB") return "🇬🇧";
  return "🌍";
};
import { apiDelete, apiGet } from "@/lib/api/client";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { localizeCountryName } from "@/lib/i18n/country-names";
import { ErpDatePicker } from "@/components/ui/erp-date-picker";
import { translateHeader } from "@/lib/i18n/table-headers";
import { t } from "@/lib/i18n/ui";
import { openA4ReportWindow } from "@/lib/reports/open-a4-report-window";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SearchSelect, type SearchSelectOption } from "@/components/ui/search-select";
import { SimpleModal } from "@/components/ui/simple-modal";
import { ReportFilterMenu } from "@/components/reports/report-filter-menu";
import { ReportPageHeader } from "@/components/reports/report-page-header";
import { ReportTd, ReportTh } from "@/components/reports/report-primitives";
import { cn } from "@/lib/utils";
import type { SupportedLanguage } from "@/lib/i18n/languages";
import { Th } from "@/components/ui/translated-th";
import { localizeTerm, localizeName } from "@/lib/i18n/transliteration";
import { SavedText } from "@/components/i18n/saved-text";
import { KycLinkButton } from "@/features/accounts/components/kyc-link-button";

type AccountGeneralReportRow = {
  accountId: string;
  accountCode: string;
  rawAccountCode?: string;
  customerNumber?: string;
  countrySerialNumber?: string;
  branchSerialNumber?: string;
  manualReferenceNumber?: string | null;
  accountName: string;
  journalCode: string;
  ledgerId: string | null;
  ledgerName: string | null;
  ledgerStatus: string;
  ledgerCurrency: string;
  branchType: string;
  branchName: string;
  mainBranchName?: string;
  cityBranchName?: string;
  branchCode: string;
  creatorName?: string;
  creatorCode?: string;
  createdBy?: string;
  countryId: string | null;
  countryName: string;
  countryCode: string;
  stateName: string;
  stateCode: string;
  cityId: string | null;
  cityName: string;
  cityCode: string;
  currency: string;
  accountCategory: string;
  categoryCode?: string;
  subType: string;
  status: string;
  createdAt: string;
  openingBalance: number;
  debitTotal: number;
  creditTotal: number;
  currentBalance: number;
  linkedLedgerCount: number;
  journalActivityCount: number;
  latestJournalNo: string | null;
  latestActivityAt: string | null;
  companyId?: string | null;
  companyName: string;
  companyCode: string;
  companyOwner: string;
  bankId?: string | null;
  bankName?: string;
  warehouseName?: string;
  ownerName?: string;
  mobile?: string;
  whatsapp?: string;
  email?: string;
  contacts?: Array<{ type: string; value: string }>;
  isCountryAccount?: boolean;
  recentActivityLabel: string | null;
  recentActivityAt: string | null;
  accountSerialNumber?: number;
  serialLevels?: Array<{ level: number; key: "account" | "branch" | "country" | "super_admin"; value: string }>;
  branchAccountSequence?: number;
  recentMovements: Array<{
    source: "ledger" | "roznamcha";
    referenceNo: string | null;
    entryDate: string;
    debit: number;
    credit: number;
    currency: string;
    usdRate: number;
    usdAmount: number;
  }>;
};

type AccountGeneralReportResponse = {
  summary: {
    totalAccounts: number;
    activeAccounts: number;
    countryAccounts: number;
    branchAccounts: number;
    adminAccounts: number;
    totalLedgers: number;
    activeLedgers: number;
    openingBalanceTotal: number;
    debitTotal: number;
    creditTotal: number;
    currentBalanceTotal: number;
    journalActivityTotal: number;
    recentUpdates: number;
  };
  workspace: {
    companyId: string | null;
    companyName: string;
    companyCode: string;
    companyOwner: string;
  };
  rows: AccountGeneralReportRow[];
  generatedAt: string;
  userScope?: {
    isSuperAdmin: boolean;
    roles: string[];
    countryIds: string[];
    countryBranchIds: string[];
    cityBranchIds: string[];
    operationalDomains: string[];
    isShippingDomainOnly: boolean;
  };
};

type SessionInfo = {
  id?: string;
  userId?: string;
  fullName?: string;
  email?: string;
  user?: {
    id?: string;
    email?: string;
    fullName?: string;
    preferredLanguage?: string;
  };
  roles: string[];
  permissions: string[];
  countryName?: string | null;
  countryBranchName?: string | null;
  cityBranchName?: string | null;
  branchDisplayName?: string | null;
  scopes?: {
    countryIds: string[];
    countryBranchIds: string[];
    cityBranchIds: string[];
    isSuperAdmin: boolean;
    operationalDomains?: string[];
  };
};

type AccountDashboardScope = "super_admin" | "country" | "branch";

function normalizeSearch(value: string) {
  return value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function titleCase(value: string) {
  return value
    .split(/[\s_-]+/g)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function fmtNumber(value: number) {
  return (Number.isFinite(value) ? value : 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function ContactIconPopup({ row }: { row: AccountGeneralReportRow }) {
  const [activeTab, setActiveTab] = useState<"mobile" | "whatsapp" | "email" | null>(null);

  const mobile = row.mobile || row.contacts?.find(c => c.type?.toLowerCase().includes("mobile") || c.type?.toLowerCase().includes("phone"))?.value || "";
  const whatsapp = row.whatsapp || row.contacts?.find(c => c.type?.toLowerCase().includes("whatsapp") || c.type?.toLowerCase().includes("wa"))?.value || mobile;
  const email = row.email || row.contacts?.find(c => c.type?.toLowerCase().includes("email"))?.value || "";

  return (
    <div className="relative inline-flex items-center justify-center gap-1" dir="ltr" onClick={(e) => e.stopPropagation()}>
      {mobile && mobile !== "-" ? (
        <a
          href={`tel:${mobile.replace(/[^0-9+]/g, "")}`}
          title={`Call: ${mobile}`}
          className="h-6 w-6 rounded-md border border-blue-200 bg-blue-50/80 text-blue-600 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-400 flex items-center justify-center hover:scale-105 hover:bg-blue-100 transition shadow-2xs cursor-pointer"
        >
          <Phone className="h-2.5 w-2.5" />
        </a>
      ) : null}

      {whatsapp && whatsapp !== "-" ? (
        <a
          href={`https://wa.me/${whatsapp.replace(/[^0-9]/g, "")}`}
          target="_blank"
          rel="noreferrer"
          title={`WhatsApp: ${whatsapp}`}
          className="h-6 w-6 rounded-md border border-emerald-200 bg-emerald-50/80 text-emerald-600 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-400 flex items-center justify-center hover:scale-105 hover:bg-emerald-100 transition shadow-2xs cursor-pointer"
        >
          <MessageCircle className="h-2.5 w-2.5" />
        </a>
      ) : null}

      {email && email !== "-" ? (
        <a
          href={`mailto:${email}`}
          title={`Email: ${email}`}
          className="h-6 w-6 rounded-md border border-amber-200 bg-amber-50/80 text-amber-600 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-400 flex items-center justify-center hover:scale-105 hover:bg-amber-100 transition shadow-2xs cursor-pointer"
        >
          <Mail className="h-2.5 w-2.5" />
        </a>
      ) : null}

      {!mobile && !whatsapp && !email && (
        <span className="text-slate-400 text-[11px]">—</span>
      )}
    </div>
  );
}

function fmtDateTime(value: string | null | undefined) {
  if (!value) return "-";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "-";
  return new Intl.DateTimeFormat(undefined, {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit"
  }).format(d);
}

function csvEscape(value: string) {
  if (/[",\r\n]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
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

function getCategoryBadgeClass(category?: string | null) {
  const cat = (category || "").toLowerCase();
  if (cat.includes("customer") || cat.includes("client") || cat.includes("debtor")) {
    return "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800";
  }
  if (cat.includes("supplier") || cat.includes("vendor") || cat.includes("creditor")) {
    return "bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950/60 dark:text-purple-300 dark:border-purple-800";
  }
  if (cat.includes("bank") || cat.includes("cash")) {
    return "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800";
  }
  if (cat.includes("expense")) {
    return "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800";
  }
  if (cat.includes("asset")) {
    return "bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800";
  }
  if (cat.includes("liabilit")) {
    return "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800";
  }
  if (cat.includes("income") || cat.includes("revenue") || cat.includes("sale")) {
    return "bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-950/60 dark:text-teal-300 dark:border-teal-800";
  }
  return "bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700";
}

const SERIAL_LEVEL_LABEL_KEYS = {
  account: "acct.serial_level_account",
  branch: "acct.serial_level_branch",
  country: "acct.serial_level_country",
  super_admin: "acct.serial_level_super_admin",
} as const;

function buildAccountOption(row: AccountGeneralReportRow): SearchSelectOption {
  return {
    value: row.accountId,
    label: `${row.accountCode} - ${row.accountName}`,
    keywords: [
      row.accountCode,
      row.rawAccountCode ?? "",
      row.customerNumber ?? "",
      row.countrySerialNumber ?? "",
      row.branchSerialNumber ?? "",
      row.manualReferenceNumber ?? "",
      row.accountName,
      row.journalCode,
      row.branchName,
      row.branchCode,
      row.countryName,
      row.countryCode,
      row.cityName,
      row.cityCode,
      row.currency,
      row.companyName
    ]
      .filter(Boolean)
      .join(" ")
  };
}

function buildBranchOption(row: AccountGeneralReportRow) {
  return {
    value: row.branchCode,
    label: `${row.branchName} (${row.branchCode})`,
    keywords: [row.branchName, row.branchCode, row.countryName, row.cityName].filter(Boolean).join(" ")
  };
}

const ALLOWED_COUNTRY_CODES_FRONTEND = new Set([
  "PAK-CORP-GEN-001", "CT-INTER-PK",
  "UAE-CORP-GEN-001", "CT-INTER-AE",
  "AFG-CORP-GEN-001", "CT-INTER-AF",
  "IND-CORP-GEN-001", "0005-IND-HUB", "CT-INTER-IN"
]);

function isCountryAccountRow(row: AccountGeneralReportRow): boolean {
  if (row.isCountryAccount) return true;
  const code = (row.rawAccountCode || row.accountCode || "").toUpperCase();
  return ALLOWED_COUNTRY_CODES_FRONTEND.has(code);
}

function safeRowText(row: AccountGeneralReportRow) {
  return normalizeSearch(
    [
      row.accountCode,
      row.rawAccountCode ?? "",
      row.customerNumber ?? "",
      row.countrySerialNumber ?? "",
      row.branchSerialNumber ?? "",
      row.manualReferenceNumber ?? "",
      row.accountName,
      row.journalCode,
      row.ledgerName,
      row.branchName,
      row.branchCode,
      row.countryName,
      row.countryCode,
      row.cityName,
      row.cityCode,
      row.currency,
      row.accountCategory,
      row.subType,
      row.status,
      row.companyName,
      row.companyOwner,
      row.latestJournalNo ?? "",
      row.recentActivityLabel ?? "",
      isCountryAccountRow(row) ? "inter-country country clearing global central account بین ملکی" : ""
    ]
      .filter(Boolean)
      .join(" ")
  );
}

function rowTone(balance: number) {
  if (!Number.isFinite(balance) || balance === 0) return "text-foreground";
  return balance < 0 ? "text-red-600" : "text-emerald-600";
}

function uniqueCount(values: Array<string | null | undefined>) {
  return new Set(values.filter((value): value is string => Boolean(value) && value !== "-")).size;
}

function groupCounts(rows: AccountGeneralReportRow[], getKey: (row: AccountGeneralReportRow) => string) {
  const map = new Map<string, number>();
  for (const row of rows) {
    const key = getKey(row) || "-";
    map.set(key, (map.get(key) ?? 0) + 1);
  }
  return [...map.entries()]
    .map(([label, value]) => ({ label, value }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 6);
}

function groupSums(
  rows: AccountGeneralReportRow[],
  getKey: (row: AccountGeneralReportRow) => string,
  getValue: (row: AccountGeneralReportRow) => number
) {
  const map = new Map<string, number>();
  for (const row of rows) {
    const key = getKey(row) || "-";
    map.set(key, (map.get(key) ?? 0) + getValue(row));
  }
  return [...map.entries()]
    .map(([label, value]) => ({ label, value }))
    .sort((a, b) => Math.abs(b.value) - Math.abs(a.value))
    .slice(0, 6);
}

function MiniChart({
  title,
  rows,
  formatValue,
  lang = "en"
}: {
  title: string;
  rows: Array<{ label: string; value: number }>;
  formatValue?: (value: number) => string;
  lang?: SupportedLanguage;
}) {
  const max = Math.max(1, ...rows.map((row) => Math.abs(row.value)));

  return (
    <Card className="rounded-lg">
      <CardHeader className="pb-2">
        <CardTitle className="text-sm">{title}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        {rows.length ? (
          rows.map((row) => (
            <div key={`${title}-${row.label}`} className="space-y-1">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="truncate font-medium">{row.label}</span>
                <span className="font-mono text-muted-foreground">{formatValue ? formatValue(row.value) : row.value}</span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-muted">
                <div className="h-full rounded-full bg-blue-600 dark:bg-blue-400" style={{ width: `${Math.max(8, (Math.abs(row.value) / max) * 100)}%` }} />
              </div>
            </div>
          ))
        ) : (
          <div className="rounded-lg border border-dashed p-3 text-xs text-muted-foreground">{t(lang, "acct.agrv_no_chart_data", "No chart data available.")}</div>
        )}
      </CardContent>
    </Card>
  );
}

function AccountRowActionsMenu({
  row,
  lang,
  disabled,
  onView,
  onEdit,
  onOpenAccount,
  onOpenLedger,
  onViewJournal,
  onPrint,
  onPdf,
  onExcel,
  onDelete
}: {
  row: AccountGeneralReportRow;
  lang: SupportedLanguage;
  disabled?: boolean;
  onView: () => void;
  onEdit: () => void;
  onOpenAccount: () => void;
  onOpenLedger: () => void;
  onViewJournal: () => void;
  onPrint: () => void;
  onPdf: () => void;
  onExcel: () => void;
  onDelete?: () => void;
}) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    function onMouseDown(event: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }

    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousedown", onMouseDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mousedown", onMouseDown);
    };
  }, [open]);

  function item(
    label: string,
    icon: ReactNode,
    action: () => void,
    tone?: "danger",
    hidden = false
  ) {
    if (hidden) return null;
    return (
      <button
        type="button"
        className={cn(
          "flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-muted",
          tone === "danger" ? "text-red-600 hover:bg-red-50" : ""
        )}
        onClick={() => {
          setOpen(false);
          action();
        }}
      >
        {icon}
        {label}
      </button>
    );
  }

  return (
    <div ref={rootRef} className="relative inline-flex items-center justify-center">
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((value) => !value)}
        className="h-7 w-7 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:hover:bg-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-300 shadow-2xs transition hover:scale-105 cursor-pointer disabled:opacity-50"
      >
        <MoreVertical className="h-3.5 w-3.5" aria-hidden />
      </button>

      {open ? (
        <div className="absolute right-0 top-full z-30 mt-2 w-56 overflow-hidden rounded-lg border bg-background shadow-lg">
          {item(t(lang, "common.view", "View"), <Eye className="h-4 w-4" aria-hidden />, onView)}
          {item(t(lang, "common.edit", "Edit"), <PencilLine className="h-4 w-4" aria-hidden />, onEdit)}
          {item(t(lang, "roz.ledger", "Ledger"), <FileText className="h-4 w-4" aria-hidden />, onOpenLedger)}
          {item(t(lang, "utask.mod_journal", "Journal"), <Printer className="h-4 w-4" aria-hidden />, onViewJournal)}
          {item(t(lang, "report.builder_print", "Print"), <Printer className="h-4 w-4" aria-hidden />, onPrint)}
          {item(t(lang, "report.builder_pdf", "PDF"), <PdfActionIcon className="h-4 w-4" aria-hidden />, onPdf)}
          {item(t(lang, "report.builder_excel", "Excel"), <FileSpreadsheet className="h-4 w-4" aria-hidden />, onExcel)}
          {onDelete
            ? item(t(lang, "common.delete", "Delete"), <Trash2 className="h-4 w-4" aria-hidden />, onDelete, "danger")
            : null}
        </div>
      ) : null}
    </div>
  );
}

export function AccountGeneralReportView({
  lang: initialLang,
  pageTitle,
  subtitle,
  initialAccountId,
  highlightCreated = false,
  showProfilePanel = true
}: {
  lang: SupportedLanguage;
  pageTitle: string;
  subtitle?: string | null;
  initialAccountId?: string | null;
  highlightCreated?: boolean;
  showProfilePanel?: boolean;
}) {
  const lang = useActiveLanguage() || initialLang;
  const tr = (label: string) => translateHeader(lang, label);

  // An open account-number levels popover closes when the user clicks anywhere outside it.
  useEffect(() => {
    function closeOutside(event: MouseEvent) {
      document.querySelectorAll<HTMLDetailsElement>("details[data-serial-popover][open]").forEach((d) => {
        if (!d.contains(event.target as Node)) d.open = false;
      });
    }
    document.addEventListener("mousedown", closeOutside);
    return () => document.removeEventListener("mousedown", closeOutside);
  }, []);
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [loadingDeleting, setLoadingDeleting] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [datePickerOpen, setDatePickerOpen] = useState(false);
  const datePickerRef = useRef<HTMLDivElement | null>(null);
  // Hover any registry cell to see its complete data (account no., full name, branch + created by …).
  const registryTableRef = useRef<HTMLTableElement | null>(null);
  useCellHoverTitles(registryTableRef);
  const [expandedView, setExpandedView] = useState(false);
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [data, setData] = useState<AccountGeneralReportResponse | null>(null);
  const [selectedCountryForSummary, setSelectedCountryForSummary] = useState<string | null>(null);
  const [selectedUserBranchOnly, setSelectedUserBranchOnly] = useState<boolean>(false);
  const [expandedCountries, setExpandedCountries] = useState<Record<string, boolean>>({});
  const [showAllCountries, setShowAllCountries] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [draftQuery, setDraftQuery] = useState("");
  const [draftAccountId, setDraftAccountId] = useState("all");
  const [draftCountryName, setDraftCountryName] = useState("all");
  const [draftBranchCode, setDraftBranchCode] = useState("all");
  const [draftStatus, setDraftStatus] = useState("all");
  const [draftCategory, setDraftCategory] = useState("all");
  const [draftCompanyName, setDraftCompanyName] = useState("all");
  const [draftBankName, setDraftBankName] = useState("all");
  const [draftWarehouseFilter, setDraftWarehouseFilter] = useState("all");
  const [draftCurrencyFilter, setDraftCurrencyFilter] = useState("all");
  const [draftFromDate, setDraftFromDate] = useState("");
  const [draftToDate, setDraftToDate] = useState("");
  const [query, setQuery] = useState("");
  const [accountId, setAccountId] = useState("all");
  const [countryName, setCountryName] = useState("all");
  const [branchCode, setBranchCode] = useState("all");
  const [status, setStatus] = useState("all");
  const [category, setCategory] = useState("all");
  const [companyName, setCompanyNameFilter] = useState("all");
  const [bankName, setBankNameFilter] = useState("all");
  const [warehouseFilter, setWarehouseFilter] = useState("all");
  const [currencyFilter, setCurrencyFilter] = useState("all");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [dashboardScope, setDashboardScope] = useState<AccountDashboardScope>("super_admin");
  const [selectedAccountId, setSelectedAccountId] = useState<string | null>(initialAccountId ?? null);
  const [detailModalAccount, setDetailModalAccount] = useState<AccountGeneralReportRow | null>(null);
  const [detailModalCompany, setDetailModalCompany] = useState<AccountGeneralReportRow | null>(null);
  const [accountToDelete, setAccountToDelete] = useState<AccountGeneralReportRow | null>(null);
  const [actionsPortal, setActionsPortal] = useState<HTMLElement | null>(null);

  useEffect(() => {
    const el = document.getElementById("erp-page-actions-slot");
    if (el) {
      setActionsPortal(el);
      return;
    }
    const timer = setInterval(() => {
      const target = document.getElementById("erp-page-actions-slot");
      if (target) {
        setActionsPortal(target);
        clearInterval(timer);
      }
    }, 50);
    return () => clearInterval(timer);
  }, []);

  const [reportDropdownOpen, setReportDropdownOpen] = useState(false);
  const reportDropdownRef = useRef<HTMLDivElement | null>(null);

  // Close report dropdown on outside click
  useEffect(() => {
    if (!reportDropdownOpen) return;
    function onMouseDown(e: MouseEvent) {
      if (reportDropdownRef.current && !reportDropdownRef.current.contains(e.target as Node)) {
        setReportDropdownOpen(false);
      }
    }
    document.addEventListener("mousedown", onMouseDown);
    return () => document.removeEventListener("mousedown", onMouseDown);
  }, [reportDropdownOpen]);

  // Close date picker on outside click
  useEffect(() => {
    if (!datePickerOpen) return;
    function onMouseDown(e: MouseEvent) {
      if (datePickerRef.current && !datePickerRef.current.contains(e.target as Node)) {
        setDatePickerOpen(false);
      }
    }
    document.addEventListener("mousedown", onMouseDown);
    return () => document.removeEventListener("mousedown", onMouseDown);
  }, [datePickerOpen]);

  useEffect(() => {
    let cancelled = false;

    apiGet<SessionInfo>("/api/erp/auth/session")
      .then((info) => {
        if (!cancelled) setSession(info);
      })
      .catch(() => null);

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        setLoading(true);
        setError(null);
        const res = await apiGet<AccountGeneralReportResponse>(`/api/erp/accounting/reports/accounts/general?limit=2000&language=${lang}`);
        if (!cancelled) {
          setData(res);
          if (initialAccountId) setSelectedAccountId(initialAccountId);
        }
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : t(lang, "acct.agrv_failed_load_account_report", "Failed to load account report"));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [initialAccountId, lang]);

  const rows = useMemo(() => data?.rows ?? [], [data]);
  const userScope = data?.userScope;
  const isSuperAdmin = userScope?.isSuperAdmin ?? session?.scopes?.isSuperAdmin ?? session?.roles.includes("super_admin") ?? false;
  const isDomainSuperAdmin = Boolean(
    session?.roles?.includes("business_super_admin") ||
    session?.roles?.includes("shipping_super_admin") ||
    userScope?.roles?.includes("business_super_admin") ||
    userScope?.roles?.includes("shipping_super_admin")
  );
  const isAllAccess = isSuperAdmin || isDomainSuperAdmin;
  const isShippingUser = userScope?.isShippingDomainOnly ?? (
    (session?.scopes?.operationalDomains?.length ?? 0) > 0 &&
    session?.scopes?.operationalDomains?.every((d: string) => d === "shipping_line")
  );
  const isCountryAdmin = !isAllAccess && (
    (session?.roles.some((r: string) => r.includes("country"))) ||
    ((session?.scopes?.countryIds?.length ?? 0) > 0 && (session?.scopes?.cityBranchIds?.length ?? 0) === 0)
  );
  const isBranchAdmin = !isAllAccess && !isCountryAdmin && (
    (session?.roles.some((r: string) => r.includes("branch"))) ||
    ((session?.scopes?.cityBranchIds?.length ?? 0) > 0)
  );

  useEffect(() => {
    if (!session) return;
    if (isAllAccess) return;
    if (session.scopes?.cityBranchIds?.length) setDashboardScope("branch");
    else setDashboardScope("country");
  }, [isAllAccess, session]);

  const accountOptions = useMemo(() => rows.map(buildAccountOption), [rows]);
  const countryOptions = useMemo(() => {
    const map = new Map<string, SearchSelectOption>();
    for (const row of rows) {
      if (!row.countryName || row.countryName === "-") continue;
      if (!map.has(row.countryName)) {
        const localizedName = localizeTerm(row.countryName, lang);
        map.set(row.countryName, {
          value: row.countryName,
          label: `${localizedName}${row.countryCode && row.countryCode !== "-" ? ` (${row.countryCode})` : ""}`,
          keywords: [row.countryName, localizedName, row.countryCode].filter(Boolean).join(" ")
        });
      }
    }
    if (!isAllAccess) {
      return [...map.values()];
    }
    return [{ value: "all", label: tr("ALL COUNTRIES"), keywords: "all countries" }, ...map.values()];
  }, [rows, isAllAccess, tr]);

  // Ensure Country/Branch Admin filter defaults to their authorized country
  useEffect(() => {
    if (!isAllAccess && countryOptions.length > 0) {
      if (countryName === "all" || !countryOptions.some((c) => c.value === countryName)) {
        setCountryName(countryOptions[0].value);
        setDraftCountryName(countryOptions[0].value);
      }
    }
  }, [isAllAccess, countryOptions, countryName]);

  const branchOptions = useMemo(() => {
    const map = new Map<string, { value: string; label: string; keywords: string }>();
    for (const row of rows) {
      if (draftCountryName !== "all" && row.countryName !== draftCountryName) continue;
      if (!map.has(row.branchCode)) {
        const option = buildBranchOption(row);
        map.set(row.branchCode, option);
      }
    }
    return [{ value: "all", label: tr("ALL BRANCHES"), keywords: "all branches" }, ...map.values()];
  }, [rows, draftCountryName]);

  const companyFilterOptions = useMemo(() => {
    const map = new Map<string, SearchSelectOption>();
    for (const row of rows) {
      if (!row.companyName || row.companyName === "-") continue;
      if (!map.has(row.companyName)) {
        map.set(row.companyName, { value: row.companyName, label: row.companyName, keywords: row.companyName });
      }
    }
    return [{ value: "all", label: tr("ALL COMPANIES"), keywords: "all companies" }, ...map.values()];
  }, [rows]);

  const bankFilterOptions = useMemo(() => {
    const map = new Map<string, SearchSelectOption>();
    for (const row of rows) {
      if (!row.bankName || row.bankName === "-") continue;
      if (!map.has(row.bankName)) {
        map.set(row.bankName, { value: row.bankName, label: row.bankName, keywords: row.bankName });
      }
    }
    return [{ value: "all", label: tr("ALL BANKS"), keywords: "all banks" }, ...map.values()];
  }, [rows]);

  const warehouseFilterOptions = useMemo(
    () => [
      { value: "all", label: tr("ALL"), keywords: "all" },
      { value: "yes", label: t(lang, "common.yes", "Yes"), keywords: "yes" },
      { value: "no", label: t(lang, "common.no", "No"), keywords: "no" }
    ],
    [lang]
  );

  const currencyFilterOptions = useMemo(() => {
    const set = new Set<string>();
    for (const row of rows) {
      if (row.currency) set.add(row.currency);
    }
    return [{ value: "all", label: tr("ALL CURRENCIES"), keywords: "all currencies" }, ...Array.from(set).sort().map((c) => ({ value: c, label: c, keywords: c }))];
  }, [rows]);

  // Sync draft states when active states change
  useEffect(() => {
    setDraftCountryName(countryName);
  }, [countryName]);

  useEffect(() => {
    setDraftBranchCode(branchCode);
  }, [branchCode]);

  useEffect(() => {
    setDraftCategory(category);
  }, [category]);

  useEffect(() => {
    setDraftCompanyName(companyName);
  }, [companyName]);

  useEffect(() => {
    setDraftBankName(bankName);
  }, [bankName]);

  useEffect(() => {
    setDraftWarehouseFilter(warehouseFilter);
  }, [warehouseFilter]);

  useEffect(() => {
    setDraftCurrencyFilter(currencyFilter);
  }, [currencyFilter]);

  // Reset draftBranchCode if it is no longer valid in the selected country's branches list
  useEffect(() => {
    const validCodes = branchOptions.map(opt => opt.value);
    if (draftBranchCode !== "all" && !validCodes.includes(draftBranchCode)) {
      setDraftBranchCode("all");
    }
  }, [branchOptions, draftBranchCode]);

  const [showCountryAccountsOnly, setShowCountryAccountsOnly] = useState(false);
  const countryAccountsCount = useMemo(() => rows.filter(isCountryAccountRow).length, [rows]);

  const scopedRows = useMemo(() => {
    return rows
      .filter((row) => {
        if (isCountryAccountRow(row)) return true;
        if (dashboardScope === "super_admin") return true;
        if (dashboardScope === "country") return row.branchType === "Country" || row.branchType === "Main Branch" || row.branchType === "City Branch";
        return row.branchType === "Main Branch" || row.branchType === "City Branch";
      })
      .filter((row) => {
        if (isCountryAccountRow(row) && countryName === "all") return true;
        if (countryName !== "all") return row.countryName === countryName;
        return true;
      });
  }, [countryName, dashboardScope, rows]);

  const allFilteredRows = useMemo(() => {
    const q = normalizeSearch(query);
    return scopedRows
      .filter((row) => (accountId !== "all" ? row.accountId === accountId : true))
      .filter((row) => (branchCode !== "all" ? row.branchCode === branchCode : true))
      .filter((row) => (status !== "all" ? row.status === status : true))
      .filter((row) => {
        if (category === "all") return true;
        const cat = (row.accountCategory || "").toLowerCase();
        const sub = (row.subType || "").toLowerCase();
        const target = category.toLowerCase();
        return cat.includes(target) || sub.includes(target);
      })
      .filter((row) => (companyName !== "all" ? row.companyName === companyName : true))
      .filter((row) => (bankName !== "all" ? row.bankName === bankName : true))
      .filter((row) => {
        if (warehouseFilter === "all") return true;
        const hasWarehouse = !!row.warehouseName && row.warehouseName !== "-";
        return warehouseFilter === "yes" ? hasWarehouse : !hasWarehouse;
      })
      .filter((row) => (currencyFilter !== "all" ? row.currency === currencyFilter : true))
      .filter((row) => {
        if (fromDate && row.createdAt.slice(0, 10) < fromDate) return false;
        if (toDate && row.createdAt.slice(0, 10) > toDate) return false;
        if (!q) return true;
        return safeRowText(row).includes(q);
      });
  }, [accountId, bankName, branchCode, category, companyName, currencyFilter, fromDate, query, scopedRows, status, toDate, warehouseFilter]);

  const userBranchRows = useMemo(() => {
    const cityBranchIds = session?.scopes?.cityBranchIds || [];
    const countryBranchIds = session?.scopes?.countryBranchIds || [];
    
    let matched = allFilteredRows.filter(row => {
      if (isCountryAccountRow(row)) return true;
      if (row.cityId && cityBranchIds.includes(row.cityId)) return true;
      return false;
    });

    // Fallback: if super admin or no matches, use the first row's branch or default branch
    if (matched.length === 0 && allFilteredRows.length > 0) {
      const firstBranchCode = allFilteredRows[0].branchCode;
      matched = allFilteredRows.filter(row => row.branchCode === firstBranchCode || isCountryAccountRow(row));
    }
    
    return matched;
  }, [allFilteredRows, session]);

  const filteredRows = useMemo(() => {
    if (showCountryAccountsOnly) return allFilteredRows.filter(isCountryAccountRow);
    if (selectedUserBranchOnly) return userBranchRows;
    if (!selectedCountryForSummary) return allFilteredRows;
    return allFilteredRows.filter((row) => row.countryName === selectedCountryForSummary);
  }, [allFilteredRows, selectedUserBranchOnly, selectedCountryForSummary, userBranchRows, showCountryAccountsOnly]);

  const sortedRows = useMemo(() => {
    return [...filteredRows].sort((a, b) => {
      const aNonZero = a.currentBalance !== 0;
      const bNonZero = b.currentBalance !== 0;
      
      if (aNonZero && !bNonZero) return -1;
      if (!aNonZero && bNonZero) return 1;
      
      // If both are non-zero or both are zero, sort by absolute currentBalance descending
      return Math.abs(b.currentBalance) - Math.abs(a.currentBalance);
    });
  }, [filteredRows]);

  const countrySummaries = useMemo(() => {
    const groups: Record<string, {
      countryName: string;
      countryCode: string;
      totalAccounts: number;
      activeAccounts: number;
      debitTotal: number;
      creditTotal: number;
      netBalance: number;
      currency: string;
      branches: Record<string, {
        branchName: string;
        branchCode: string;
        totalAccounts: number;
        debitTotal: number;
        creditTotal: number;
        netBalance: number;
      }>;
    }> = {};

    allFilteredRows.forEach(row => {
      const country = row.countryName || t(lang, "acct.agrv_unknown_country", "Unknown Country");
      const branch = row.branchName || t(lang, "report.scope_main_branch", "Main Branch");
      const branchCode = row.branchCode || "all";
      
      if (!groups[country]) {
        groups[country] = {
          countryName: country,
          countryCode: row.countryCode || "",
          totalAccounts: 0,
          activeAccounts: 0,
          debitTotal: 0,
          creditTotal: 0,
          netBalance: 0,
          currency: row.currency || "USD",
          branches: {}
        };
      }

      const g = groups[country];
      g.totalAccounts += 1;
      if (row.status === "active") g.activeAccounts += 1;
      g.debitTotal += row.debitTotal;
      g.creditTotal += row.creditTotal;
      g.netBalance += row.currentBalance;

      if (!g.branches[branchCode]) {
        g.branches[branchCode] = {
          branchName: branch,
          branchCode,
          totalAccounts: 0,
          debitTotal: 0,
          creditTotal: 0,
          netBalance: 0
        };
      }

      const b = g.branches[branchCode];
      b.totalAccounts += 1;
      b.debitTotal += row.debitTotal;
      b.creditTotal += row.creditTotal;
      b.netBalance += row.currentBalance;
    });

    return Object.values(groups).map(g => ({
      ...g,
      branches: Object.values(g.branches).sort((a, b) => a.branchName.localeCompare(b.branchName))
    })).sort((a, b) => a.countryName.localeCompare(b.countryName));
  }, [allFilteredRows, lang]);

  useEffect(() => {
    if (!selectedAccountId && sortedRows.length) {
      setSelectedAccountId(sortedRows[0]!.accountId);
    }
  }, [sortedRows, selectedAccountId]);

  useEffect(() => {
    if (!selectedAccountId) return;
    if (sortedRows.some((row) => row.accountId === selectedAccountId)) return;
    if (sortedRows.length) {
      setSelectedAccountId(sortedRows[0]!.accountId);
    } else {
      setSelectedAccountId(null);
    }
  }, [sortedRows, selectedAccountId]);

  const selectedRow = useMemo(
    () => sortedRows.find((row) => row.accountId === selectedAccountId) ?? sortedRows[0] ?? null,
    [sortedRows, selectedAccountId]
  );
  const highlightedAccountId = highlightCreated ? initialAccountId ?? null : null;

  // Centralized A4 Account Master Profile (real row data + dynamic branding).
  const printAccountRow = async (row: AccountGeneralReportRow | null) => {
    if (!row) return;
    const { openMasterProfile } = await import("@/lib/reports/master-profiles");
    void openMasterProfile({
      entity: "account",
      lang: lang as never,
      autoPrint: true,
      scope: { countryId: row.countryId, countryName: row.countryName, branchName: row.cityBranchName || row.branchName },
      record: {
        accountId: row.accountId, accountCode: row.accountCode, accountName: row.accountName,
        accountCategory: row.accountCategory, subType: row.subType, status: row.status,
        currency: row.currency, createdAt: row.createdAt, manualReferenceNumber: row.manualReferenceNumber,
        customerNumber: row.customerNumber, countrySerialNumber: row.countrySerialNumber,
        branchSerialNumber: row.branchSerialNumber, countryName: row.countryName, countryId: row.countryId,
        mainBranchName: row.mainBranchName, cityBranchName: row.cityBranchName, branchName: row.branchName,
        branchCode: row.branchCode, cityName: row.cityName, companyName: row.companyName,
        companyCode: row.companyCode, companyOwner: row.companyOwner,
        openingBalance: row.openingBalance, debitTotal: row.debitTotal, creditTotal: row.creditTotal,
        currentBalance: row.currentBalance, linkedLedgerCount: row.linkedLedgerCount,
        journalActivityCount: row.journalActivityCount, latestJournalNo: row.latestJournalNo,
        latestActivityAt: row.latestActivityAt, ledgerName: row.ledgerName,
        ledgerStatus: row.ledgerStatus, ledgerCurrency: row.ledgerCurrency,
      } as never,
    });
  };

  const visibleSummary = useMemo(() => {
    const totalAccounts = filteredRows.length;
    const activeAccounts = filteredRows.filter((row) => row.status === "active").length;
    const totalLedgers = filteredRows.reduce((sum, row) => sum + row.linkedLedgerCount, 0);
    const activeLedgers = filteredRows.filter((row) => row.ledgerStatus === "active").length;
    const totalCountries = uniqueCount(filteredRows.map((row) => row.countryName));
    const totalBranches = uniqueCount(filteredRows.map((row) => row.branchCode));
    const debitTotal = filteredRows.reduce((sum, row) => sum + row.debitTotal, 0);
    const creditTotal = filteredRows.reduce((sum, row) => sum + row.creditTotal, 0);
    const totalBalance = filteredRows.reduce((sum, row) => sum + row.currentBalance, 0);
    const totalJournalActivity = filteredRows.reduce((sum, row) => sum + row.journalActivityCount, 0);
    const categoryCount = (category: string) =>
      filteredRows.filter((row) => row.accountCategory.toLowerCase() === category).length;

    return {
      totalAccounts,
      activeAccounts,
      totalLedgers,
      activeLedgers,
      totalCountries,
      totalBranches,
      debitTotal,
      creditTotal,
      totalBalance,
      totalJournalActivity,
      assetAccounts: categoryCount("asset"),
      expenseAccounts: categoryCount("expense"),
      incomeAccounts: categoryCount("income"),
      liabilityAccounts: categoryCount("liability")
    };
  }, [filteredRows]);

  const dashboardCards = useMemo(() => {
    if (dashboardScope === "branch") {
      return [
        { label: tr("TOTAL ACCOUNTS"), value: visibleSummary.totalAccounts },
        { label: tr("ASSET ACCOUNTS"), value: visibleSummary.assetAccounts },
        { label: tr("EXPENSE ACCOUNTS"), value: visibleSummary.expenseAccounts },
        { label: tr("INCOME ACCOUNTS"), value: visibleSummary.incomeAccounts },
        { label: tr("LIABILITY ACCOUNTS"), value: visibleSummary.liabilityAccounts }
      ];
    }

    if (dashboardScope === "country") {
      return [
        { label: tr("TOTAL ACCOUNTS"), value: visibleSummary.totalAccounts },
        { label: tr("TOTAL DEBIT"), value: fmtNumber(visibleSummary.debitTotal) },
        { label: tr("TOTAL CREDIT"), value: fmtNumber(visibleSummary.creditTotal) },
        { label: tr("NET BALANCE"), value: fmtNumber(visibleSummary.totalBalance) },
        { label: tr("ACTIVE ACCOUNTS"), value: visibleSummary.activeAccounts }
      ];
    }

    return [
      { label: tr("TOTAL ACCOUNTS"), value: visibleSummary.totalAccounts },
      { label: tr("TOTAL COUNTRIES"), value: visibleSummary.totalCountries },
      { label: tr("TOTAL BRANCHES"), value: visibleSummary.totalBranches },
      { label: tr("TOTAL DEBIT"), value: fmtNumber(visibleSummary.debitTotal) },
      { label: tr("TOTAL CREDIT"), value: fmtNumber(visibleSummary.creditTotal) },
      { label: tr("TOTAL BALANCE (USD)"), value: fmtNumber(visibleSummary.totalBalance) }
    ];
  }, [dashboardScope, visibleSummary]);

  const chartGroups = useMemo(() => {
    if (dashboardScope === "branch") {
      return [
        { title: tr("ACCOUNTS BY CATEGORY"), rows: groupCounts(filteredRows, (row) => row.accountCategory) },
        { title: tr("ACCOUNTS BY CURRENCY"), rows: groupCounts(filteredRows, (row) => row.currency) },
        { title: tr("ACCOUNTS BY STATUS"), rows: groupCounts(filteredRows, (row) => titleCase(row.status)) },
        {
          title: tr("BRANCH FINANCIAL SUMMARY"),
          rows: [
            { label: tr("DEBIT"), value: visibleSummary.debitTotal },
            { label: tr("CREDIT"), value: visibleSummary.creditTotal },
            { label: tr("BALANCE"), value: visibleSummary.totalBalance }
          ],
          formatValue: fmtNumber
        }
      ];
    }

    if (dashboardScope === "country") {
      return [
        { title: tr("MAIN BRANCH-WISE SUMMARY"), rows: groupCounts(filteredRows, (row) => row.mainBranchName ?? row.branchName) },
        { title: tr("CITY BRANCH-WISE SUMMARY"), rows: groupCounts(filteredRows, (row) => row.cityBranchName ?? row.cityName) },
        {
          title: tr("DEBIT / CREDIT SUMMARY"),
          rows: [
            { label: tr("DEBIT"), value: visibleSummary.debitTotal },
            { label: tr("CREDIT"), value: visibleSummary.creditTotal }
          ],
          formatValue: fmtNumber
        },
        {
          title: tr("BALANCE SUMMARY"),
          rows: [{ label: tr("NET BALANCE"), value: visibleSummary.totalBalance }],
          formatValue: fmtNumber
        }
      ];
    }

    return [
      { title: tr("COUNTRY-WISE SUMMARY"), rows: groupSums(filteredRows, (row) => row.countryName, (row) => row.currentBalance), formatValue: fmtNumber },
      { title: tr("CURRENCY-WISE SUMMARY"), rows: groupSums(filteredRows, (row) => row.currency, (row) => row.currentBalance), formatValue: fmtNumber },
      { title: tr("ACCOUNTS BY CATEGORY"), rows: groupCounts(filteredRows, (row) => row.accountCategory) },
      { title: tr("ACCOUNTS BY STATUS"), rows: groupCounts(filteredRows, (row) => titleCase(row.status)) }
    ];
  }, [dashboardScope, filteredRows, visibleSummary.creditTotal, visibleSummary.debitTotal, visibleSummary.totalBalance]);

  const canDelete = Boolean(session?.permissions.includes("accounts:delete") || session?.roles.includes("super_admin"));

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (query.trim()) count++;
    if (countryName !== "all") count++;
    if (branchCode !== "all") count++;
    if (status !== "all") count++;
    if (category !== "all") count++;
    if (companyName !== "all") count++;
    if (bankName !== "all") count++;
    if (warehouseFilter !== "all") count++;
    if (currencyFilter !== "all") count++;
    if (fromDate) count++;
    if (toDate) count++;
    return count;
  }, [query, countryName, branchCode, status, category, companyName, bankName, warehouseFilter, currencyFilter, fromDate, toDate]);

  function resetFilters() {
    setDraftQuery("");
    setDraftAccountId("all");
    setDraftCountryName("all");
    setDraftBranchCode("all");
    setDraftStatus("all");
    setDraftCategory("all");
    setDraftCompanyName("all");
    setDraftBankName("all");
    setDraftWarehouseFilter("all");
    setDraftCurrencyFilter("all");
    setDraftFromDate("");
    setDraftToDate("");
    setQuery("");
    setAccountId("all");
    setCountryName("all");
    setBranchCode("all");
    setStatus("all");
    setCategory("all");
    setCompanyNameFilter("all");
    setBankNameFilter("all");
    setWarehouseFilter("all");
    setCurrencyFilter("all");
    setFromDate("");
    setToDate("");
    setSelectedCountryForSummary(null);
    setSelectedUserBranchOnly(false);
    setShowCountryAccountsOnly(false);
    setExpandedCountries({});
    setFiltersOpen(false);
    setDatePickerOpen(false);
  }

  function applyFilters() {
    setQuery(draftQuery);
    setAccountId(draftAccountId);
    setCountryName(draftCountryName);
    setBranchCode(draftBranchCode);
    setStatus(draftStatus);
    setCategory(draftCategory);
    setCompanyNameFilter(draftCompanyName);
    setBankNameFilter(draftBankName);
    setWarehouseFilter(draftWarehouseFilter);
    setCurrencyFilter(draftCurrencyFilter);
    setFromDate(draftFromDate);
    setToDate(draftToDate);
    setSelectedCountryForSummary(null);
    setSelectedUserBranchOnly(false);
    setExpandedCountries({});
    setFiltersOpen(false);
  }

  function openPrint(autoPrint: boolean) {
    const selectedRow = rows.find((r) => r.accountId === selectedAccountId) ?? null;
    const activeBranchName = branchCode !== "all" ? branchCode : tr(session?.scopes?.isSuperAdmin ? "GLOBAL ADMIN" : session?.roles?.[0] ?? "MAIN BRANCH");
    openA4ReportWindow({
      title: t(lang, "acct.agrv_account_register_report", "Account Register Report"),
      subtitle: `${t(lang, "acct.agrv_account_master_registry_search", "Account Master Registry & Search Report")} - Generated ${new Date().toLocaleString()}`,
      rows: [
        { label: tr("REPORT SCOPE"), value: dashboardScope === "super_admin" ? tr("SUPER ADMIN") : dashboardScope === "country" ? tr("COUNTRY SCOPE") : tr("BRANCH SCOPE") },
        { label: `${tr("BRANCH NAME")} ${tr("DETAILS")}`, value: activeBranchName },
        { label: tr("TOTAL ACCOUNTS"), value: `${visibleSummary.totalAccounts.toLocaleString()} (${visibleSummary.activeAccounts} ${tr("ACTIVE")})` },
        { label: `${tr("TOTAL DEBIT")} (DR)`, value: fmtNumber(visibleSummary.debitTotal) },
        { label: `${tr("TOTAL CREDIT")} (CR)`, value: fmtNumber(visibleSummary.creditTotal) },
        { label: tr("NET BALANCE"), value: fmtNumber(visibleSummary.totalBalance) },
        { label: tr("SELECTED ACCOUNT"), value: selectedRow ? `${selectedRow.accountName} (${selectedRow.accountCode})` : t(lang, "purchase.card_none_label", "None") },
        { label: tr("COMPANY NAME"), value: selectedRow?.companyName || "-" },
        { label: tr("BANK NAME"), value: selectedRow?.bankName || "-" },
        { label: tr("WAREHOUSE NAME"), value: selectedRow?.warehouseName || "-" },
        { label: tr("OWNER NAME"), value: selectedRow?.ownerName || "-" },
        { label: tr("COUNTRY"), value: selectedRow?.countryName || "-" }
      ],
      autoPrint,
      lang
    });
  }

  function exportCsv(scope: "filtered" | "selected" = "filtered") {
    const exportRows = scope === "selected" && selectedRow ? [selectedRow] : filteredRows;
    const yesLabel = t(lang, "common.yes", "Yes");
    const noLabel = t(lang, "common.no", "No");
    const csvRows: string[][] = [
      [
        tr("Account No."),
        tr("Account Name"),
        tr("Country"),
        tr("Country Code"),
        tr("Branch Name"),
        tr("Branch Code"),
        tr("Created By"),
        tr("Company"),
        tr("Linked Companies"),
        tr("Bank"),
        tr("Warehouse"),
        tr("Currency"),
        tr("Phone"),
        tr("WhatsApp"),
        tr("Email"),
        tr("Status")
      ]
    ];

    for (const row of exportRows) {
      const hasCompany = !!row.companyName && row.companyName !== "-";
      const hasWarehouse = !!row.warehouseName && row.warehouseName !== "-";
      csvRows.push([
        row.accountCode,
        row.accountName,
        row.countryName,
        row.countryCode ?? "",
        row.branchName ?? "",
        row.branchCode,
        row.creatorName || row.createdBy || "",
        hasCompany ? yesLabel : noLabel,
        hasCompany ? row.companyName : "",
        row.bankName && row.bankName !== "-" ? row.bankName : "",
        hasWarehouse ? yesLabel : noLabel,
        row.currency,
        row.mobile ?? "",
        row.whatsapp ?? "",
        row.email ?? "",
        row.status
      ]);
    }

    const csv = csvRows.map((row) => row.map((cell) => csvEscape(cell)).join(",")).join("\r\n");
    downloadTextFile(`accounts-general-register-export_${new Date().toISOString().slice(0, 10)}.csv`, csv, "text/csv");
  }

  async function deleteAccount(row: AccountGeneralReportRow) {
    if (!canDelete) return;
    if (!window.confirm(`Delete account ${row.accountCode} - ${row.accountName}?`)) return;
    setLoadingDeleting(true);
    try {
      await apiDelete(`/api/erp/accounting/accounts/${row.accountId}`);
      setData((current) =>
        current
          ? {
              ...current,
              rows: current.rows.filter((item) => item.accountId !== row.accountId),
              summary: {
                ...current.summary,
                totalAccounts: Math.max(0, current.summary.totalAccounts - 1)
              }
            }
          : current
      );
      if (selectedAccountId === row.accountId) {
        const next = filteredRows.find((item) => item.accountId !== row.accountId) ?? null;
        setSelectedAccountId(next?.accountId ?? null);
      }
    } finally {
      setLoadingDeleting(false);
    }
  }

  function openFullScreen() {
    if (typeof document === "undefined") return;
    if (!document.fullscreenElement) {
      void document.documentElement.requestFullscreen().catch(() => {
        setExpandedView((current) => !current);
      });
    } else {
      void document.exitFullscreen().catch(() => {
        setExpandedView((current) => !current);
      });
    }
  }

  const containerClassName = expandedView ? "fixed inset-0 z-50 overflow-auto bg-slate-50 dark:bg-slate-900 p-3 md:p-4" : "space-y-2.5 text-slate-900 dark:text-slate-100 max-w-none mx-auto p-2 sm:p-3 bg-slate-50/30 dark:bg-slate-900/30 rounded-2xl";

  const reportViewOptions = useMemo(() => [
    {
      id: "user_branch",
      label: tr("USER & BRANCH REPORTS"),
      subtitle: tr("Active Operator & Local Branch"),
      icon: User,
      color: "blue",
      badge: null,
      active: dashboardScope === "branch" && selectedUserBranchOnly && !showCountryAccountsOnly,
      select: () => {
        setDashboardScope("branch");
        setSelectedUserBranchOnly(true);
        setShowCountryAccountsOnly(false);
        setReportDropdownOpen(false);
      }
    },
    {
      id: "super_admin",
      label: tr("SUPER ADMIN REPORTS"),
      subtitle: tr("Multi-Country & Global Capital"),
      icon: Landmark,
      color: "indigo",
      badge: null,
      active: dashboardScope === "super_admin" && !selectedUserBranchOnly && !showCountryAccountsOnly && !query.toLowerCase().includes("shipping"),
      select: () => {
        setDashboardScope("super_admin");
        setSelectedUserBranchOnly(false);
        setShowCountryAccountsOnly(false);
        setCountryName("all");
        setBranchCode("all");
        setReportDropdownOpen(false);
      }
    },
    {
      id: "4_country",
      label: tr("4 COUNTRY ACCOUNTS"),
      subtitle: tr("Pakistan • Dubai • Afghanistan • India"),
      icon: Globe,
      color: "teal",
      badge: countryAccountsCount || 4,
      active: showCountryAccountsOnly,
      select: () => {
        setShowCountryAccountsOnly(true);
        setSelectedUserBranchOnly(false);
        setCountryName("all");
        setBranchCode("all");
        setCategory("all");
        setReportDropdownOpen(false);
      }
    },
    {
      id: "country",
      label: tr("COUNTRY REPORTS"),
      subtitle: tr("National & Regional Hubs"),
      icon: Globe,
      color: "emerald",
      badge: null,
      active: dashboardScope === "country" && !selectedUserBranchOnly && !showCountryAccountsOnly,
      select: () => {
        setDashboardScope("country");
        setSelectedUserBranchOnly(false);
        setShowCountryAccountsOnly(false);
        setReportDropdownOpen(false);
      }
    },
    {
      id: "branch",
      label: tr("BRANCH REPORTS"),
      subtitle: tr("Local Branch Ledgers"),
      icon: Building,
      color: "purple",
      badge: null,
      active: dashboardScope === "branch" && !selectedUserBranchOnly && !showCountryAccountsOnly,
      select: () => {
        setDashboardScope("branch");
        setSelectedUserBranchOnly(false);
        setShowCountryAccountsOnly(false);
        setReportDropdownOpen(false);
      }
    },
    {
      id: "shipping",
      label: tr("SHIPPING & CLEARING"),
      subtitle: tr("Shipping Line & Freight Ledgers"),
      icon: Truck,
      color: "amber",
      badge: null,
      active: query.toLowerCase().includes("shipping") && !showCountryAccountsOnly,
      select: () => {
        setShowCountryAccountsOnly(false);
        setDraftQuery("shipping");
        setQuery("shipping");
        setReportDropdownOpen(false);
      }
    }
  ], [countryAccountsCount, dashboardScope, lang, query, selectedUserBranchOnly, showCountryAccountsOnly]);

  const activeReportView = reportViewOptions.find((r) => r.active) || reportViewOptions[1];

  const pageActionsContent = (
    <div className="flex flex-wrap items-center gap-1.5">
      {/* Report View Dropdown (Replaces the 6 horizontal pills) */}
      <div className="relative" ref={reportDropdownRef}>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => setReportDropdownOpen((prev) => !prev)}
          className={cn(
            "h-7 rounded-lg font-black text-[11px] px-2.5 shadow-2xs transition-all flex items-center gap-1.5 cursor-pointer border",
            activeReportView.id === "super_admin" && "border-indigo-300 bg-indigo-50/80 text-indigo-900 hover:bg-indigo-100 dark:bg-indigo-950/50 dark:border-indigo-800 dark:text-indigo-200",
            activeReportView.id === "user_branch" && "border-blue-300 bg-blue-50/80 text-blue-900 hover:bg-blue-100 dark:bg-blue-950/50 dark:border-blue-800 dark:text-blue-200",
            activeReportView.id === "4_country" && "border-teal-300 bg-teal-50/80 text-teal-900 hover:bg-teal-100 dark:bg-teal-950/50 dark:border-teal-800 dark:text-teal-200",
            activeReportView.id === "country" && "border-emerald-300 bg-emerald-50/80 text-emerald-900 hover:bg-emerald-100 dark:bg-emerald-950/50 dark:border-emerald-800 dark:text-emerald-200",
            activeReportView.id === "branch" && "border-purple-300 bg-purple-50/80 text-purple-900 hover:bg-purple-100 dark:bg-purple-950/50 dark:border-purple-800 dark:text-purple-200",
            activeReportView.id === "shipping" && "border-amber-300 bg-amber-50/80 text-amber-900 hover:bg-amber-100 dark:bg-amber-950/50 dark:border-amber-800 dark:text-amber-200"
          )}
        >
          <activeReportView.icon className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate max-w-[140px] sm:max-w-none">{activeReportView.label}</span>
          {activeReportView.badge && (
            <span className="ml-0.5 px-1.5 py-0.2 rounded-full text-[11px] font-black bg-teal-600 text-white">
              {activeReportView.badge}
            </span>
          )}
          <ChevronDown className={cn("h-3 w-3 text-slate-500 transition-transform duration-200", reportDropdownOpen && "rotate-180")} />
        </Button>

        {reportDropdownOpen && (
          <div className="absolute left-0 top-full z-50 mt-1.5 w-72 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-slate-800 dark:bg-slate-900 animate-in fade-in slide-in-from-top-1">
            <div className="px-2 py-1 text-[11px] font-black uppercase tracking-wider text-slate-400 border-b border-slate-100 dark:border-slate-800 mb-1 flex items-center justify-between">
              <span>{tr("SELECT REPORT VIEW")}</span>
              <span className="text-[11px] font-mono text-slate-400">6 {tr("VIEWS")}</span>
            </div>
            <div className="space-y-0.5">
              {reportViewOptions.map((opt) => {
                const Icon = opt.icon;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={opt.select}
                    className={cn(
                      "w-full flex items-center justify-between p-2 rounded-lg text-left transition-colors cursor-pointer group",
                      opt.active
                        ? "bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white font-bold"
                        : "hover:bg-slate-50 dark:hover:bg-slate-800/60 text-slate-700 dark:text-slate-300"
                    )}
                  >
                    <div className="flex items-center gap-2.5">
                      <div className={cn(
                        "p-1.5 rounded-md shrink-0",
                        opt.id === "user_branch" && "bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300",
                        opt.id === "super_admin" && "bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300",
                        opt.id === "4_country" && "bg-teal-100 text-teal-700 dark:bg-teal-950 dark:text-teal-300",
                        opt.id === "country" && "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300",
                        opt.id === "branch" && "bg-purple-100 text-purple-700 dark:bg-purple-950 dark:text-purple-300",
                        opt.id === "shipping" && "bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300"
                      )}>
                        <Icon className="h-3.5 w-3.5" />
                      </div>
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-[11px] font-bold tracking-tight">{opt.label}</span>
                          {opt.badge && (
                            <span className="px-1.5 py-0.2 rounded-full text-[11px] font-black bg-teal-600 text-white">
                              {opt.badge}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-400 group-hover:text-slate-500 dark:text-slate-400 line-clamp-1">
                          {opt.subtitle}
                        </p>
                      </div>
                    </div>
                    {opt.active && <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Search Input */}
      <div className="relative min-w-[160px] sm:min-w-[190px]">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
        <input
          value={draftQuery}
          onChange={(e) => { setDraftQuery(e.target.value); setQuery(e.target.value); }}
          placeholder={tr("Search account, name, branch...")}
          className="h-7 w-full rounded-lg border border-slate-200 bg-white pl-8 pr-2.5 text-[11px] text-slate-900 placeholder:text-slate-400 outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 shadow-2xs"
        />
      </div>

      <Button
        type="button"
        size="sm"
        variant="outline"
        onClick={() => setFiltersOpen(true)}
        className={cn(
          "h-7 rounded-lg font-bold text-[11px] px-2 shadow-2xs transition-all flex items-center gap-1 cursor-pointer",
          activeFilterCount > 0
            ? "bg-indigo-50 border-indigo-300 text-indigo-700 hover:bg-indigo-100 dark:bg-indigo-950/60 dark:border-indigo-700 dark:text-indigo-300"
            : "border-slate-200 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
        )}
      >
        <SlidersHorizontal className="h-3 w-3" />
        <span>{tr("FILTER")}</span>
        {activeFilterCount > 0 && (
          <span className="ml-1 inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-indigo-600 px-1 text-[11px] font-extrabold text-white leading-none whitespace-nowrap">
            {activeFilterCount}
          </span>
        )}
      </Button>

      <Button type="button" size="sm" variant="outline" onClick={resetFilters} className="h-7 rounded-lg border-slate-200 font-bold text-[11px] px-2 shadow-2xs cursor-pointer hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
        <RefreshCw className={loading ? "mr-1 h-3 w-3 animate-spin" : "mr-1 h-3 w-3"} /> {tr("RESET")}
      </Button>

      {/* Universal date-range picker */}
      <div className="w-[12.5rem] sm:w-[13.5rem]">
        <ErpDatePicker
          mode="range"
          lang={lang}
          size="sm"
          value={{ from: fromDate || null, to: toDate || null }}
          onApply={(v) => {
            setFromDate(v.from ?? "");
            setToDate(v.to ?? "");
            setDraftFromDate(v.from ?? "");
            setDraftToDate(v.to ?? "");
          }}
        />
      </div>

      <Button
        type="button"
        size="sm"
        onClick={() => router.push("/dashboard/accounts/setup")}
        className="h-7 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold text-[11px] shadow-xs px-2.5 gap-1 shrink-0 cursor-pointer"
      >
        <Plus className="h-3 w-3" /> {tr("NEW ACCOUNT")}
      </Button>

      <Button
        type="button"
        size="sm"
        variant="outline"
        onClick={() => exportCsv("filtered")}
        className="h-7 rounded-lg border-slate-200 font-bold text-[11px] px-2 shadow-2xs gap-1 cursor-pointer text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:border-slate-700 dark:bg-slate-800 dark:hover:bg-emerald-950/40"
      >
        <FileSpreadsheet className="h-3 w-3 text-emerald-600" /> {tr("EXPORT EXCEL / CSV")}
      </Button>

      <Button
        type="button"
        size="sm"
        variant="outline"
        onClick={() => openPrint(true)}
        className="h-7 rounded-lg border-slate-200 font-bold text-[11px] px-2 shadow-2xs gap-1 cursor-pointer dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
      >
        <Printer className="h-3 w-3" /> {tr("PRINT")}
      </Button>

      <Button
        type="button"
        size="sm"
        variant="outline"
        onClick={() => openPrint(false)}
        className="h-7 rounded-lg border-slate-200 font-bold text-[11px] px-2 shadow-2xs gap-1 cursor-pointer dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
      >
        <Download className="h-3 w-3" /> {tr("EXPORT PDF")}
      </Button>
    </div>
  );

  return (
    <div className={containerClassName}>
      {actionsPortal && createPortal(pageActionsContent, actionsPortal)}

      {/* Scope Subtitle Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold text-slate-500 dark:text-slate-400 px-1 py-1">
        <div className="flex flex-wrap items-center gap-3 text-[11px] font-black uppercase tracking-wider">
          <span className="flex items-center gap-1.5">
            <span className="text-slate-400 dark:text-slate-500">{tr("VIEW:")}</span>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
              <activeReportView.icon className="h-3 w-3" />
              {activeReportView.label}
            </span>
          </span>
          <span className="text-slate-300 dark:text-slate-700">•</span>
          <span>{tr("BRANCH SCOPE:")} <strong className="text-blue-600 dark:text-blue-400">{isSuperAdmin ? tr("GLOBAL ADMIN") : isCountryAdmin ? tr("COUNTRY") : isShippingUser ? tr("SHIPPING LINE") : tr("BRANCH")}</strong></span>
          <span className="text-slate-300 dark:text-slate-700">•</span>
          <span>{tr("SESSION ROLE:")} <strong className="text-emerald-600 dark:text-emerald-400">{isSuperAdmin ? tr("SUPER ADMIN") : isShippingUser ? tr("SHIPPING LINE USER") : ((session as any)?.roles?.[0]?.replace(/_/g, " ").toUpperCase() || "ADMIN")}</strong></span>
          <span className="text-slate-300 dark:text-slate-700">•</span>
          <span>{tr("TOTAL LEDGERS:")} <strong className="text-slate-800 dark:text-slate-200">{filteredRows.length}</strong></span>
        </div>
        {isSuperAdmin && selectedCountryForSummary && (
          <button
            type="button"
            onClick={() => {
              setSelectedCountryForSummary(null);
              setCountryName("all");
            }}
            className="text-[11px] font-bold text-rose-600 hover:underline uppercase cursor-pointer"
          >
            Clear Filter ({selectedCountryForSummary})
          </button>
        )}
      </div>

      {/* 4 Unified Executive Summary Panels */}
      <div className="summary-cards-container grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-2.5">
        {/* Panel 1: Branch & User Details */}
        <div className="flex flex-col rounded-xl border border-slate-200 bg-white shadow-2xs dark:border-slate-800 dark:bg-slate-900 overflow-hidden">
          <div className="flex items-center gap-2 px-3 py-1.5 border-b border-slate-100 dark:border-slate-800 bg-blue-50/60 dark:bg-blue-900/15">
            <div className="bg-blue-600 p-1 rounded-md text-white">
              <User className="h-3 w-3" />
            </div>
            <h4 className="text-[11px] font-black uppercase tracking-wider text-blue-800 dark:text-blue-400">
              {isAllAccess
                ? tr("1. BRANCH & USER DETAILS")
                : isCountryAdmin
                ? `${filteredRows[0]?.countryName?.toUpperCase() || "REGIONAL"} & USER DETAILS`
                : isShippingUser
                ? "1. SHIPPING & USER DETAILS"
                : tr("1. BRANCH & USER DETAILS")}
            </h4>
          </div>
          <div className="p-2.5 flex flex-col gap-1.5 text-[11px] sm:text-[11px] font-semibold text-slate-500 dark:text-slate-400 h-full">
            <div className="flex justify-between items-center">
              <span>{tr("COUNTRY:")}</span>
              <span className="font-bold text-slate-800 dark:text-slate-200">
                {isAllAccess
                  ? (selectedCountryForSummary || tr("All Countries"))
                  : (filteredRows[0]?.countryName || (session as any)?.countryName || "Authorized Country")}
              </span>
            </div>
            <div className="flex justify-between items-center">
              <span>{tr("BRANCH NAME:")}</span>
              <span className="font-bold text-slate-800 dark:text-slate-200 uppercase">
                {branchCode !== "all"
                  ? branchCode
                  : isAllAccess
                  ? t(lang, "acct.all_network_branches", "ALL NETWORK BRANCHES")
                  : isCountryAdmin
                  ? `${filteredRows[0]?.countryName ? localizeTerm(filteredRows[0].countryName, lang) : t(lang, "acct.regional", "REGIONAL")} ${t(lang, "acct.all_branches_suffix", "ALL BRANCHES")}`
                  : <SavedText value={filteredRows[0]?.branchName || (session as any)?.branchDisplayName || t(lang, "acct.main_branch", "MAIN BRANCH")} lang={lang} kind="name" />}
              </span>
            </div>
            <div className="flex justify-between items-center">
              <span>{tr("USER ID:")}</span>
              <span className="font-bold text-slate-800 dark:text-slate-200 uppercase text-[11px] font-mono">
                {(session as any)?.user?.id || (session as any)?.userId || (session as any)?.id || "—"}
              </span>
            </div>
            <div className="flex justify-between items-center">
              <span>{tr("USER NAME:")}</span>
              <span className="font-bold text-slate-800 dark:text-slate-200 uppercase">
                <SavedText value={(session as any)?.user?.fullName || (session as any)?.fullName || (session as any)?.user?.email || (session as any)?.email} lang={lang} kind="name" />
              </span>
            </div>
            <div className="flex justify-between items-center">
              <span>{tr("ROLE:")}</span>
              <span className="font-bold text-slate-800 dark:text-slate-200 uppercase">
                {isSuperAdmin
                  ? "GLOBAL SUPER ADMIN"
                  : isDomainSuperAdmin
                  ? "BUSINESS SUPER ADMIN"
                  : isShippingUser
                  ? "SHIPPING LINE USER"
                  : ((session as any)?.roles?.[0]?.replace(/_/g, " ").toUpperCase() || "BRANCH ADMIN")}
              </span>
            </div>
            <div className="flex justify-between items-center">
              <span>{tr("DATE & TIME:")}</span>
              <span className="font-bold text-slate-800 dark:text-slate-200">
                <span suppressHydrationWarning>{new Date().toLocaleDateString(`${lang}-u-ca-gregory-nu-latn`, { calendar: "gregory", numberingSystem: "latn", day: "2-digit", month: "short", year: "numeric" })}, {new Date().toLocaleTimeString(`${lang}-u-nu-latn`, { numberingSystem: "latn", hour: "2-digit", minute: "2-digit", hour12: true })}</span>
              </span>
            </div>
            <div className="flex justify-between items-center mt-auto pt-1.5 border-t border-slate-100 dark:border-slate-800">
              <span>{tr("STATUS:")}</span>
              <span className="font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-900/30 px-1.5 py-0.5 rounded text-[11px] whitespace-nowrap">
                {tr("ACTIVE")}
              </span>
            </div>
          </div>
        </div>

        {/* Panel 2: Accounts & Registry Summary */}
        <div className="flex flex-col rounded-xl border border-slate-200 bg-white shadow-2xs dark:border-slate-800 dark:bg-slate-900 overflow-hidden">
          <div className="flex items-center gap-2 px-3 py-1.5 border-b border-slate-100 dark:border-slate-800 bg-emerald-50/60 dark:bg-emerald-900/15">
            <div className="bg-emerald-600 p-1 rounded-md text-white">
              <Building2 className="h-3 w-3" />
            </div>
            <h4 className="text-[11px] font-black uppercase tracking-wider text-emerald-800 dark:text-emerald-400">
              {isSuperAdmin
                ? tr("2. ACCOUNTS & REGISTRY SUMMARY")
                : isCountryAdmin
                ? `${filteredRows[0]?.countryName?.toUpperCase() || "REGIONAL"} ACCOUNTS & REGISTRY`
                : isShippingUser
                ? "2. SHIPPING ACCOUNTS & REGISTRY"
                : "2. BRANCH ACCOUNTS & REGISTRY"}
            </h4>
          </div>
          <div className="p-2.5 flex flex-col gap-1.5 text-[11px] sm:text-[11px] font-semibold text-slate-500 dark:text-slate-400 h-full">
            <div className="flex justify-between items-center">
              <span>{tr("TOTAL ACCOUNTS:")}</span>
              <span className="font-bold text-slate-800 dark:text-slate-200">
                {filteredRows.length} ({filteredRows.filter(r => r.status === "active").length} {tr("Active")})
              </span>
            </div>
            <div className="flex justify-between items-center">
              <span>{tr("ACTIVE ACCOUNTS:")}</span>
              <span className="font-bold text-emerald-600 dark:text-emerald-400">
                {filteredRows.filter(r => r.status === "active").length}
              </span>
            </div>
            <div className="flex justify-between items-center">
              <span>{tr("INACTIVE / PENDING:")}</span>
              <span className="font-bold text-slate-600 dark:text-slate-300">
                {filteredRows.filter(r => r.status !== "active").length}
              </span>
            </div>
            <div className="flex justify-between items-center">
              <span>{tr("INTER-COUNTRY ACCOUNTS:")}</span>
              <span className="font-bold text-teal-600 dark:text-teal-400">
                {filteredRows.filter(isCountryAccountRow).length}
              </span>
            </div>
            <div className="flex justify-between items-center">
              <span>{tr("LOCAL / BRANCH ACCOUNTS:")}</span>
              <span className="font-bold text-blue-600 dark:text-blue-400">
                {filteredRows.filter(r => !isCountryAccountRow(r)).length}
              </span>
            </div>
            <div className="flex justify-between items-center">
              <span>{tr("BASE CURRENCY:")}</span>
              <span className="font-bold text-slate-800 dark:text-slate-200">
                {isSuperAdmin
                  ? "AED (Global Multi-Currency Base)"
                  : (() => {
                      const firstCur = filteredRows.find((r) => r.currency)?.currency || "AED";
                      const firstCountry = filteredRows.find((r) => r.countryName)?.countryName;
                      return firstCountry ? `${firstCur} (${firstCountry})` : firstCur;
                    })()}
              </span>
            </div>
            <div className="flex justify-between items-center mt-auto pt-1.5 border-t border-slate-100 dark:border-slate-800">
              <span className="font-bold text-slate-700 dark:text-slate-300">{tr("REGISTRY STATUS:")}</span>
              <span className="font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-900/30 px-1.5 py-0.5 rounded text-[11px] whitespace-nowrap">
                {tr("VERIFIED ACTIVE")}
              </span>
            </div>
          </div>
        </div>

        {/* Panel 3: Account Categories & Status Summary */}
        <div className="flex flex-col rounded-xl border border-slate-200 bg-white shadow-2xs dark:border-slate-800 dark:bg-slate-900 overflow-hidden">
          <div className="flex items-center gap-2 px-3 py-1.5 border-b border-slate-100 dark:border-slate-800 bg-purple-50/60 dark:bg-purple-900/15">
            <div className="bg-purple-600 p-1 rounded-md text-white">
              <FileText className="h-3 w-3" />
            </div>
            <h4 className="text-[11px] font-black uppercase tracking-wider text-purple-800 dark:text-purple-400">
              {isSuperAdmin
                ? tr("3. CATEGORIES & LEDGERS")
                : isCountryAdmin
                ? `${filteredRows[0]?.countryName?.toUpperCase() || "REGIONAL"} CATEGORIES & LEDGERS`
                : isShippingUser
                ? "3. SHIPPING CATEGORIES & LEDGERS"
                : "3. BRANCH CATEGORIES & LEDGERS"}
            </h4>
          </div>
          <div className="p-2.5 flex flex-col gap-1.5 text-[11px] sm:text-[11px] font-semibold text-slate-500 dark:text-slate-400 h-full">
            <div className="flex justify-between items-center">
              <span>{tr("TOTAL LEDGERS:")}</span>
              <span className="font-bold text-slate-800 dark:text-slate-200">{filteredRows.reduce((sum, r) => sum + r.linkedLedgerCount, 0)}</span>
            </div>
            <div className="flex justify-between items-center">
              <span>{tr("ASSET ACCOUNTS:")}</span>
              <span className="font-bold text-blue-600 dark:text-blue-400">{filteredRows.filter(r => (r.accountCategory || "").toLowerCase().includes("asset")).length}</span>
            </div>
            <div className="flex justify-between items-center">
              <span>{tr("LIABILITY ACCOUNTS:")}</span>
              <span className="font-bold text-amber-600 dark:text-amber-400">{filteredRows.filter(r => (r.accountCategory || "").toLowerCase().includes("liability")).length}</span>
            </div>
            <div className="flex justify-between items-center">
              <span>{tr("INCOME / EXPENSES:")}</span>
              <span className="font-bold text-slate-700 dark:text-slate-300">
                {filteredRows.filter(r => (r.accountCategory || "").toLowerCase().includes("income")).length} / {filteredRows.filter(r => (r.accountCategory || "").toLowerCase().includes("expense")).length}
              </span>
            </div>
            <div className="flex justify-between items-center">
              <span>{tr("CATEGORIES ACTIVE:")}</span>
              <span className="font-bold text-slate-800 dark:text-slate-200">
                {new Set(filteredRows.map(r => r.accountCategory).filter(Boolean)).size} Types
              </span>
            </div>
            <div className="flex justify-between items-center mt-auto pt-1.5 border-t border-slate-100 dark:border-slate-800">
              <span className="font-bold text-slate-700 dark:text-slate-300">{tr("SYSTEM STATUS:")}</span>
              <span className="font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-900/30 px-1.5 py-0.5 rounded text-[11px] whitespace-nowrap">{tr("ALL CLEAR")}</span>
            </div>
          </div>
        </div>

        {/* Panel 4: All Countries Report & Regional Hubs */}
        <div className="flex flex-col rounded-xl border border-slate-200 bg-white shadow-2xs dark:border-slate-800 dark:bg-slate-900 overflow-hidden">
          <div className="flex items-center justify-between px-3 py-1.5 border-b border-slate-100 dark:border-slate-800 bg-amber-50/60 dark:bg-amber-900/15">
            <div className="flex items-center gap-2">
              <div className="bg-amber-600 p-1 rounded-md text-white">
                <Globe className="h-3 w-3" />
              </div>
              <h4 className="text-[11px] font-black uppercase tracking-wider text-amber-800 dark:text-amber-400">
                {isAllAccess
                  ? tr("4. ALL COUNTRIES REPORT")
                  : isCountryAdmin
                  ? `${filteredRows[0]?.countryName?.toUpperCase() || "REGIONAL"} BRANCHES & HUBS`
                  : isShippingUser
                  ? "4. SHIPPING PORTS & AGENTS"
                  : isBranchAdmin
                  ? "4. BRANCH & SUB-OFFICE REGISTRY"
                  : "4. REGIONAL HUBS"}
              </h4>
            </div>
            <button
              onClick={() => setShowAllCountries(!showAllCountries)}
              className="text-[11px] font-bold text-amber-700 dark:text-amber-400 hover:underline inline-flex items-center gap-0.5 cursor-pointer"
            >
              {showAllCountries ? tr("Hide List") : tr("View List")}
              <ChevronDown className={cn("h-3 w-3 transition-transform", showAllCountries ? "rotate-180" : "")} />
            </button>
          </div>
          <div className="p-2.5 flex flex-col gap-1.5 text-[11px] sm:text-[11px] font-semibold text-slate-500 dark:text-slate-400 h-full">
            {isAllAccess ? (
              <>
                <div className="flex justify-between items-center">
                  <span>{tr("TOTAL COUNTRIES:")}</span>
                  <span className="font-bold text-slate-800 dark:text-slate-200">{countrySummaries.length || 1}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span>{tr("TOTAL BRANCHES:")}</span>
                  <span className="font-bold text-slate-800 dark:text-slate-200">{countrySummaries.reduce((sum, c) => sum + c.branches.length, 0) || 1}</span>
                </div>
                
                {/* Quick Country Pill Selector */}
                <div className="flex flex-wrap gap-1 py-0.5">
                  {countrySummaries.slice(0, 5).map((c) => {
                    const isSelected = selectedCountryForSummary === c.countryName;
                    return (
                      <button
                        key={c.countryName}
                        type="button"
                        onClick={() => {
                          setSelectedCountryForSummary(isSelected ? null : c.countryName);
                          setCountryName(isSelected ? "all" : c.countryName);
                        }}
                        className={cn(
                          "px-1.5 py-0.5 rounded text-[11px] font-bold transition flex items-center gap-1 cursor-pointer",
                          isSelected
                            ? "bg-amber-600 text-white shadow-2xs"
                            : "bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-200"
                        )}
                      >
                        <span>{getFlag(c.countryName)}</span>
                        <span>{localizeCountryName(c.countryName, lang)}</span>
                      </button>
                    );
                  })}
                </div>
              </>
            ) : (
              <>
                <div className="flex justify-between items-center">
                  <span>{tr("AUTHORIZED REGION:")}</span>
                  <span className="font-bold text-slate-800 dark:text-slate-200">
                    {filteredRows[0]?.countryName || (session as any)?.countryName || t(lang, "cj.authorizedScope", "Authorized Scope")}
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span>{tr("ACTIVE BRANCHES:")}</span>
                  <span className="font-bold text-slate-800 dark:text-slate-200">
                    {countrySummaries[0]?.branches.length || 1}
                  </span>
                </div>
                {/* Quick Branch Pills for Scoped Roles */}
                <div className="flex flex-wrap gap-1 py-0.5">
                  {(countrySummaries[0]?.branches || []).slice(0, 5).map((b) => {
                    const isSelected = branchCode === b.branchCode;
                    return (
                      <button
                        key={b.branchCode}
                        type="button"
                        onClick={() => {
                          setBranchCode(isSelected ? "all" : b.branchCode);
                        }}
                        className={cn(
                          "px-1.5 py-0.5 rounded text-[11px] font-bold transition flex items-center gap-1 cursor-pointer uppercase",
                          isSelected
                            ? "bg-amber-600 text-white shadow-2xs"
                            : "bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-200"
                        )}
                      >
                        <span>{b.branchName}</span>
                      </button>
                    );
                  })}
                </div>
              </>
            )}

            <div className="flex justify-between items-center mt-auto pt-1.5 border-t border-slate-100 dark:border-slate-800">
              <span className="font-bold text-slate-700 dark:text-slate-300">{tr("COVERAGE:")}</span>
              <span className="font-bold text-blue-600 dark:text-blue-400">
                {isAllAccess
                  ? tr("GLOBAL NETWORK")
                  : `${filteredRows[0]?.countryName?.toUpperCase() || "REGIONAL"} NETWORK`}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Accordion Expandable Detailed Countries Drawer */}
      {showAllCountries && (
        <div className="rounded-xl border border-amber-200 bg-amber-50/20 p-4 dark:border-amber-900/40 dark:bg-amber-950/10 space-y-3 animate-in fade-in slide-in-from-top-2 duration-200">
          <div className="flex items-center justify-between border-b border-amber-200/60 pb-2 dark:border-amber-900/60">
            <h5 className="text-xs font-black uppercase text-amber-900 dark:text-amber-300 flex items-center gap-1.5">
              <Globe className="h-4 w-4 text-amber-600" />
              {isSuperAdmin
                ? t(lang, "ledger.orlv_global_breakdown", "GLOBAL BREAKDOWN BY COUNTRY & BRANCH")
                : `${filteredRows[0]?.countryName?.toUpperCase() || "REGIONAL"} BREAKDOWN BY BRANCH`}
            </h5>
            <div className="flex items-center gap-3">
              {isSuperAdmin && selectedCountryForSummary && (
                <button
                  type="button"
                  onClick={() => setSelectedCountryForSummary(null)}
                  className="text-[11px] font-bold text-rose-600 hover:underline uppercase cursor-pointer"
                >
                  Clear Selection (Show All Countries)
                </button>
              )}
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                {countrySummaries.length} active region(s)
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {countrySummaries.map((c) => {
              const isSelected = selectedCountryForSummary === c.countryName;
              return (
                <details
                  key={c.countryName}
                  open={isSelected}
                  className={cn(
                    "group rounded-lg border bg-white p-3 shadow-xs dark:bg-slate-900 transition-all",
                    isSelected ? "border-blue-500 ring-1 ring-blue-500" : "border-slate-200 dark:border-slate-800"
                  )}
                >
                  <summary
                    className="flex cursor-pointer items-center justify-between text-xs font-bold text-slate-800 dark:text-slate-200"
                    onClick={(e) => {
                      if ((e.target as HTMLElement).tagName !== "DETAILS") {
                        setSelectedCountryForSummary(isSelected ? null : c.countryName);
                      }
                    }}
                  >
                    <span className="flex items-center gap-2">
                      <span className="text-base">{getFlag(c.countryName)}</span>
                      <span className="hover:text-blue-600 transition">{c.countryName}</span>
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-400 whitespace-nowrap">
                        {c.totalAccounts} {tr("accounts")}
                      </span>
                      {isSelected && (
                        <span className="rounded bg-blue-100 text-blue-700 px-1.5 py-0.5 text-[11px] font-black uppercase whitespace-nowrap">
                          {tr("FILTERED")}
                        </span>
                      )}
                    </span>
                    <div className="flex items-center gap-3">
                      <span className={cn("font-mono text-xs font-bold", c.netBalance < 0 ? "text-rose-600" : "text-blue-600")}>
                        <CurrencyName code={c.currency} /> {fmtNumber(c.netBalance)}
                      </span>
                      <ChevronDown className="h-3.5 w-3.5 transition-transform group-open:rotate-180 text-slate-400" />
                    </div>
                  </summary>

                  <div className="mt-3 space-y-2 border-t border-slate-100 pt-2 text-[11px] dark:border-slate-800">
                    <div className="grid grid-cols-3 gap-2 text-center text-[11px] font-bold">
                      <div className="rounded bg-rose-50 p-1.5 text-rose-700 dark:bg-rose-950/30 dark:text-rose-300">
                        {tr("DR:")} {fmtNumber(c.debitTotal)}
                      </div>
                      <div className="rounded bg-emerald-50 p-1.5 text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-300">
                        {tr("CR:")} {fmtNumber(c.creditTotal)}
                      </div>
                      <div className="rounded bg-blue-50 p-1.5 text-blue-700 dark:bg-blue-950/30 dark:text-blue-300">
                        {tr("NET:")} {fmtNumber(c.netBalance)}
                      </div>
                    </div>

                    <div className="space-y-1 pt-1">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">{tr("Branches")}</div>
                      {c.branches.map((b) => (
                        <div
                          key={b.branchCode}
                          onClick={() => {
                            setBranchCode(b.branchCode);
                            setSelectedCountryForSummary(c.countryName);
                          }}
                          className={cn(
                            "flex items-center justify-between rounded px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800/40 text-slate-700 dark:text-slate-300 hover:bg-blue-50 hover:text-blue-700 cursor-pointer transition",
                            branchCode === b.branchCode ? "border border-blue-400 bg-blue-50/80 text-blue-700 font-bold" : ""
                          )}
                        >
                          <span className="font-semibold text-[11px] uppercase">{b.branchName} ({b.totalAccounts} accs)</span>
                          <div className="flex items-center gap-2 font-mono text-[11px]">
                            <span className="text-rose-600">Dr: {fmtNumber(b.debitTotal)}</span>
                            <span className="text-emerald-600">Cr: {fmtNumber(b.creditTotal)}</span>
                            <span className={cn("font-bold", b.netBalance < 0 ? "text-rose-600" : "text-emerald-600")}>
                              Bal: {fmtNumber(b.netBalance)}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </details>
              );
            })}
          </div>
        </div>
      )}

      {/* REPORT-3: SEARCH & TRANSACTION REPORT */}
      {/* Note: the actual Filter UI is the single canonical `SimpleModal` below
          (also gated on `filtersOpen`) — a second inline drawer used to render
          here at the same time, which was a real duplicate-UI bug; removed. */}
      <section className="bg-white border border-slate-200 dark:border-slate-800 dark:bg-slate-950 p-3 sm:p-6 rounded-2xl shadow-sm space-y-4 sm:space-y-6">
        {error ? <div className="rounded border border-red-300 bg-red-50 px-4 py-3 text-xs text-red-900 dark:border-red-900/50 dark:bg-red-950/20 dark:text-red-200">{error}</div> : null}
        
        {highlightCreated && selectedRow ? (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/90 dark:border-emerald-900/50 dark:bg-emerald-950/30 p-4 text-xs text-emerald-900 dark:text-emerald-200 flex items-center gap-3 shadow-xs">
            <CheckCircle2 className="h-5 w-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <div>
              <span className="font-bold text-sm">{t(lang, "acct.created_success_title", "Account Created Successfully!")}</span>
              <span className="block mt-0.5 font-medium">
                {t(lang, "roz.account", "Account")} <span className="font-mono font-black text-emerald-800 dark:text-emerald-200">{selectedRow.accountCode}</span> {t(lang, "acct.in_country_selected", "in")} <span className="font-bold">{localizeTerm(selectedRow.countryName, lang)}</span> {t(lang, "acct.has_been_selected", "has been selected.")}
              </span>
            </div>
            <div className="ms-auto flex flex-wrap items-center gap-2">
              <KycLinkButton accountId={selectedRow.accountId} lang={lang} />
            </div>
          </div>
        ) : null}

        <div className={cn("grid gap-4 sm:gap-6 items-start", showProfilePanel ? "xl:grid-cols-[minmax(0,1fr)_420px]" : "xl:grid-cols-1")}>
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950 shadow-sm">
            {/* Table Header Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 bg-slate-50/90 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="h-7 w-7 rounded-lg bg-blue-600 text-white flex items-center justify-center shadow-xs">
                  <Building2 className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="text-xs font-black uppercase tracking-wider text-slate-900 dark:text-white flex items-center gap-2">
                    {tr("ACCOUNT MASTER REGISTRY")}
                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-black bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300 border border-blue-200 dark:border-blue-800 whitespace-nowrap">
                      {sortedRows.length} {sortedRows.length === 1 ? tr("ACCOUNT") : tr("ACCOUNTS")}
                    </span>
                  </h2>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">
                    {tr("Enterprise Multi-Country General Ledger Directory & Live Balances")}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setExpandedView((prev) => !prev)}
                  className="h-7 rounded-lg border-slate-200 dark:border-slate-700 text-[11px] font-bold px-2.5 gap-1.5 shadow-2xs cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <Expand className="h-3 w-3 text-slate-500" />
                  <span>{expandedView ? tr("COLLAPSE VIEW") : tr("EXPAND VIEW")}</span>
                </Button>
              </div>
            </div>

            <div className="no-print lg:hidden flex items-center justify-center gap-1.5 px-4 py-1.5 text-[11px] font-semibold text-slate-400 dark:text-slate-500 border-b border-slate-100 dark:border-slate-800/60">
              <span aria-hidden>↔</span>
              <span>{t(lang, "acct.swipe_cols", "Swipe sideways to see all columns")}</span>
            </div>
            <div className={cn("overflow-auto", expandedView ? "max-h-[85vh]" : "max-h-[calc(100vh-340px)] min-h-[380px]")}>
              <table ref={registryTableRef} data-testid="account-registry-table" className="min-w-[1700px] w-full text-xs text-left border-collapse">
                <thead className="sticky top-0 z-10 border-b border-slate-200 dark:border-slate-800 shadow-xs">
                  <tr>
                    {[
                      { label: "MASTER REFERENCE & ACCOUNT OVERVIEW", span: 4, cls: "bg-slate-900 text-white dark:bg-slate-950 dark:text-slate-100 border-r border-slate-700 dark:border-slate-800" },
                      { label: "BRANCH & LOCATION", span: 2, cls: "bg-indigo-900 text-white dark:bg-indigo-950 dark:text-indigo-200 border-r border-indigo-800 dark:border-indigo-800" },
                      { label: "COMPANY & MASTER LINKS", span: 4, cls: "bg-purple-900 text-white dark:bg-purple-950 dark:text-purple-200 border-r border-purple-800 dark:border-purple-800" },
                      { label: "CONTACT DETAILS", span: 1, cls: "bg-emerald-800 text-white dark:bg-emerald-950 dark:text-emerald-200 border-r border-emerald-700 dark:border-emerald-800" },
                      { label: "CURRENCY & STATUS", span: 2, cls: "bg-amber-800 text-white dark:bg-amber-950 dark:text-amber-200 border-r border-amber-700 dark:border-amber-800" },
                      { label: "ACTIONS", span: 1, cls: "bg-slate-800 text-white dark:bg-slate-900 dark:text-slate-200" },
                    ].map((group) => (
                      <Th
                        key={group.label}
                        colSpan={group.span}
                        className={`${group.cls} px-3 py-2 text-[11px] font-black uppercase tracking-wider text-center`}
                      >
                        {tr(group.label)}
                      </Th>
                    ))}
                  </tr>
                  <tr className="bg-slate-100/90 dark:bg-slate-900 text-[11px] font-black uppercase tracking-wider text-slate-700 dark:text-slate-200 border-b-2 border-slate-300 dark:border-slate-700">
                    {[
                      { label: "ACCOUNT NO.", align: "text-center", width: "min-w-[130px]" },
                      { label: "ACCOUNT NAME", align: "text-left", width: "min-w-[210px]" },
                      { label: "CATEGORY", align: "text-center", width: "min-w-[120px]" },
                      { label: "SUB TYPE", align: "text-center", width: "min-w-[130px]" },
                      { label: "COUNTRY", align: "text-center", width: "min-w-[130px]" },
                      { label: "BRANCH & CREATED BY", align: "text-left", width: "min-w-[190px]" },
                      { label: "COMPANY", align: "text-center", width: "min-w-[90px]" },
                      { label: "LINKED COMPANIES", align: "text-left", width: "min-w-[160px]" },
                      { label: "BANK", align: "text-left", width: "min-w-[140px]" },
                      { label: "WAREHOUSE", align: "text-center", width: "min-w-[100px]" },
                      { label: "CONTACTS", align: "text-center", width: "min-w-[95px]" },
                      { label: "CURRENCY", align: "text-center", width: "min-w-[85px]" },
                      { label: "STATUS", align: "text-center", width: "min-w-[95px]" },
                      { label: "ACTIONS", align: "text-center", width: "min-w-[65px]" }
                    ].map((col, i) => (
                      <Th
                        key={i}
                        className={cn(
                          "px-3 py-2.5 border-r border-slate-200 dark:border-slate-800 last:border-r-0 whitespace-nowrap align-middle",
                          col.align,
                          col.width
                        )}
                      >
                        {tr(col.label)}
                      </Th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-850">
                  {loading ? (
                    <tr>
                      <td colSpan={14} className="px-5 py-12 text-center text-sm text-slate-500 font-medium">
                        <RefreshCw className="h-6 w-6 animate-spin mx-auto mb-2 text-blue-500" />
                        {t(lang, "acct.agrv_loading_accounts_registry", "Loading accounts registry...")}
                      </td>
                    </tr>
                  ) : sortedRows.length ? (
                    sortedRows.map((row, idx) => {
                      const active = row.accountId === selectedRow?.accountId;
                      const highlighted = row.accountId === highlightedAccountId;

                      return (
                        <tr
                          key={row.accountId}
                          onClick={() => setSelectedAccountId(row.accountId)}
                          className={cn(
                            "cursor-pointer transition-colors duration-150 text-[11px] font-medium border-b border-slate-200/70 dark:border-slate-800/70 group",
                            idx % 2 === 0 ? "bg-white dark:bg-slate-950" : "bg-slate-50/50 dark:bg-slate-900/30",
                            "hover:bg-blue-50/60 dark:hover:bg-blue-950/25",
                            active && "!bg-blue-50 dark:!bg-blue-950/40 ring-1 ring-inset ring-blue-500/30",
                            highlighted && "!bg-emerald-50 dark:!bg-emerald-950/30"
                          )}
                        >
                          {/* 1. Account No. (with 4-serial speech bubble popover) */}
                          <td className="px-3 py-2.5 border-r border-slate-200/60 dark:border-slate-800/60 text-center align-middle">
                            <details className="relative inline-block text-left" data-serial-popover onClick={(e) => e.stopPropagation()}>
                              <summary className="list-none cursor-pointer inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 font-mono font-black text-[11px] shadow-2xs group-hover:border-blue-400 dark:group-hover:border-blue-600 transition-colors whitespace-nowrap [&::-webkit-details-marker]:hidden">
                                <span className="h-1.5 w-1.5 rounded-full bg-blue-500 shrink-0" />
                                <span>{row.accountCode}</span>
                              </summary>
                              <div className="absolute start-0 z-40 mt-1.5 w-64 rounded-xl border border-blue-200 bg-white p-3 shadow-2xl dark:border-slate-700 dark:bg-slate-900 text-start font-mono text-[11px] text-slate-700 dark:text-slate-200 animate-in fade-in zoom-in-95">
                                <div className="flex items-center justify-between pb-1.5 mb-2 border-b border-slate-100 dark:border-slate-800 font-sans">
                                  <span className="font-black text-[11px] uppercase tracking-wider text-blue-700 dark:text-blue-400 flex items-center gap-1.5">
                                    <Landmark className="h-3 w-3" />
                                    {t(lang, "acct.serial_breakdown_title", "4-Serial Number Levels")}
                                  </span>
                                  <span className="text-[10px] text-slate-400 font-mono font-bold">L1-L4</span>
                                </div>
                                <div className="space-y-1.5 font-sans">
                                  <div className="flex items-center justify-between gap-2 p-1.5 rounded-lg bg-indigo-50/60 dark:bg-indigo-950/40 border border-indigo-100 dark:border-indigo-900/50">
                                    <span className="text-[10px] font-bold text-indigo-700 dark:text-indigo-300">1. {tr("GLOBAL SERIAL") || "Global Serial"}:</span>
                                    <span className="font-mono font-black text-indigo-900 dark:text-indigo-200 text-[11px]">{row.serialLevels?.find(s => s.key === "super_admin")?.value || `GBL-${row.accountCode}`}</span>
                                  </div>
                                  <div className="flex items-center justify-between gap-2 p-1.5 rounded-lg bg-teal-50/60 dark:bg-teal-950/40 border border-teal-100 dark:border-teal-900/50">
                                    <span className="text-[10px] font-bold text-teal-700 dark:text-teal-300">2. {tr("COUNTRY SERIAL") || "Country Serial"}:</span>
                                    <span className="font-mono font-black text-teal-900 dark:text-teal-200 text-[11px]">{row.countrySerialNumber && row.countrySerialNumber !== "-" ? row.countrySerialNumber : (row.serialLevels?.find(s => s.key === "country")?.value || "-")}</span>
                                  </div>
                                  <div className="flex items-center justify-between gap-2 p-1.5 rounded-lg bg-purple-50/60 dark:bg-purple-950/40 border border-purple-100 dark:border-purple-900/50">
                                    <span className="text-[10px] font-bold text-purple-700 dark:text-purple-300">3. {tr("BRANCH SERIAL") || "Branch Serial"}:</span>
                                    <span className="font-mono font-black text-purple-900 dark:text-purple-200 text-[11px]">{row.branchSerialNumber && row.branchSerialNumber !== "-" ? row.branchSerialNumber : (row.serialLevels?.find(s => s.key === "branch")?.value || "-")}</span>
                                  </div>
                                  <div className="flex items-center justify-between gap-2 p-1.5 rounded-lg bg-blue-50/60 dark:bg-blue-950/40 border border-blue-100 dark:border-blue-900/50">
                                    <span className="text-[10px] font-bold text-blue-700 dark:text-blue-300">4. {tr("ACCOUNT NO.") || "Account No"}:</span>
                                    <span className="font-mono font-black text-blue-900 dark:text-blue-200 text-[11px]">{row.accountCode} {row.manualReferenceNumber ? `[${row.manualReferenceNumber}]` : ""}</span>
                                  </div>
                                </div>
                              </div>
                            </details>
                            {row.manualReferenceNumber ? (
                              <div className="mt-0.5 font-mono text-[10px] font-medium text-slate-400 dark:text-slate-500">{row.manualReferenceNumber}</div>
                            ) : null}
                          </td>

                          {/* 2. Account Name (with message-style detail popover & click modal) — keeps its own detail card, no extra bubble */}
                          <td data-no-hover-title className="px-3 py-2.5 border-r border-slate-200/60 dark:border-slate-800/60 text-left align-middle">
                            <div
                              className="group/name relative inline-block cursor-pointer text-left"
                              onClick={(e) => {
                                e.stopPropagation();
                                setDetailModalAccount(row);
                              }}
                            >
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="font-bold text-[11.5px] text-blue-700 dark:text-blue-400 group-hover/name:underline underline-offset-2 flex items-center gap-1 leading-snug">
                                  <SavedText value={localizeName(row.accountName, lang)} lang={lang} kind="name" />
                                  <Eye className="h-3 w-3 text-slate-400 group-hover/name:text-blue-600 transition-colors opacity-0 group-hover/name:opacity-100" />
                                </span>
                                {isCountryAccountRow(row) && (
                                  <span className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded-md bg-teal-50 dark:bg-teal-950/60 border border-teal-200 dark:border-teal-800 text-teal-700 dark:text-teal-300 font-mono font-bold text-[10px] uppercase tracking-wider">
                                    <Globe className="h-2.5 w-2.5" />
                                    {tr("INTER-COUNTRY")}
                                  </span>
                                )}
                              </div>
                              {row.journalCode && row.journalCode !== "-" ? (
                                <span className="text-[10px] font-mono font-medium text-slate-400 dark:text-slate-500 mt-0.5 block">
                                  {row.journalCode}
                                </span>
                              ) : null}

                              {/* Message-style speech-bubble popover on hover */}
                              <div className="pointer-events-none opacity-0 group-hover/name:opacity-100 group-hover/name:pointer-events-auto transition-all duration-200 absolute start-0 top-full z-40 mt-1.5 w-72 rounded-xl border border-blue-200 bg-white p-3 shadow-2xl dark:border-slate-700 dark:bg-slate-900 text-start font-sans text-xs text-slate-800 dark:text-slate-100">
                                <div className="flex items-center justify-between pb-1.5 mb-2 border-b border-slate-100 dark:border-slate-800">
                                  <div className="flex items-center gap-1.5">
                                    <MessageCircle className="h-3.5 w-3.5 text-blue-600 shrink-0" />
                                    <span className="font-black text-[11px] uppercase tracking-wider text-blue-700 dark:text-blue-400">{tr("ACCOUNT DETAILS")}</span>
                                  </div>
                                  <span className="text-[10px] font-mono text-slate-400">{row.accountCode}</span>
                                </div>
                                <div className="space-y-1.5 text-[11px]">
                                  <div className="font-bold text-slate-900 dark:text-white text-xs">{localizeName(row.accountName, lang)}</div>
                                  <div className="flex items-center justify-between text-slate-600 dark:text-slate-300">
                                    <span className="text-slate-400">{tr("CATEGORY")}:</span>
                                    <span className="font-semibold">{tr(row.accountCategory || "General")}</span>
                                  </div>
                                  <div className="flex items-center justify-between text-slate-600 dark:text-slate-300">
                                    <span className="text-slate-400">{tr("SUB TYPE")}:</span>
                                    <span className="font-semibold">{tr(row.subType || "Business Account")}</span>
                                  </div>
                                  <div className="flex items-center justify-between text-slate-600 dark:text-slate-300">
                                    <span className="text-slate-400">{tr("BALANCE") || "Balance"}:</span>
                                    <span className={cn("font-bold font-mono", row.currentBalance < 0 ? "text-rose-600" : "text-emerald-600")}>
                                      <CurrencyName code={row.currency} /> {fmtNumber(row.currentBalance)}
                                    </span>
                                  </div>
                                  <div className="flex items-center justify-between text-slate-600 dark:text-slate-300">
                                    <span className="text-slate-400">{tr("LOCATION") || "Location"}:</span>
                                    <span className="font-semibold">{localizeTerm(row.countryName, lang)} • {row.branchName}</span>
                                  </div>
                                </div>
                                <div className="mt-2.5 pt-1.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[10px] text-blue-600 dark:text-blue-400 font-bold">
                                  <span>{t(lang, "common.view_details", "View Details")}</span>
                                  <ChevronRight className="h-3 w-3" />
                                </div>
                              </div>
                            </div>
                          </td>

                          {/* 3. Category */}
                          <td className="px-3 py-2.5 border-r border-slate-200/60 dark:border-slate-800/60 text-center align-middle">
                            <div className="inline-flex flex-col items-center gap-0.5">
                              <span className={cn(
                                "inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-bold border shadow-2xs whitespace-nowrap",
                                getCategoryBadgeClass(row.accountCategory)
                              )}>
                                {tr(row.accountCategory || "General")}
                              </span>
                              {row.categoryCode && row.categoryCode !== "-" && (
                                <span className="font-mono text-[9.5px] font-bold text-slate-400 dark:text-slate-500 uppercase">
                                  {row.categoryCode}
                                </span>
                              )}
                            </div>
                          </td>

                          {/* 4. Sub Type */}
                          <td className="px-3 py-2.5 border-r border-slate-200/60 dark:border-slate-800/60 text-center align-middle">
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 text-[10.5px] font-medium whitespace-nowrap">
                              {tr(row.subType || "Business Account")}
                            </span>
                          </td>

                          {/* 5. Country */}
                          <td className="px-3 py-2.5 border-r border-slate-200/60 dark:border-slate-800/60 text-center align-middle">
                            <div className="inline-flex flex-col items-center gap-0.5">
                              <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-[11px] font-bold shadow-2xs whitespace-nowrap">
                                <span>{getFlag(row.countryName)}</span>
                                <span>{localizeTerm(row.countryName, lang)}</span>
                              </div>
                              {row.countryCode && row.countryCode !== "-" && (
                                <span className="font-mono text-[11px] font-black text-slate-400 dark:text-slate-500 uppercase">
                                  ({row.countryCode})
                                </span>
                              )}
                            </div>
                          </td>

                          {/* 6. Branch & Created By */}
                          <td className="px-3 py-2 border-r border-slate-200/60 dark:border-slate-800/60 text-left align-middle">
                            <div className="flex flex-col gap-0.5">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="font-bold text-[11px] text-slate-900 dark:text-slate-100">
                                  {localizeName(row.cityBranchName || row.branchName || "—", lang)}
                                </span>
                                {(row.cityCode && row.cityCode !== "-") ? (
                                  <span className="inline-block px-1.5 py-0.2 rounded bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 font-mono font-bold text-[10px] text-indigo-700 dark:text-indigo-300">
                                    {row.cityCode}
                                  </span>
                                ) : (row.branchCode && row.branchCode !== "—") ? (
                                  <span className="inline-block px-1.5 py-0.2 rounded bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 font-mono font-bold text-[10px] text-indigo-700 dark:text-indigo-300">
                                    {row.branchCode}
                                  </span>
                                ) : null}
                              </div>
                              {row.mainBranchName && row.mainBranchName !== (row.cityBranchName || row.branchName) && (
                                <div className="text-[10px] text-slate-500 dark:text-slate-400 font-medium">
                                  {localizeName(row.mainBranchName, lang)}
                                </div>
                              )}
                              <div className="flex items-center gap-1 text-[10px] text-slate-500 dark:text-slate-400 font-medium mt-0.5">
                                <User className="h-2.5 w-2.5 text-blue-500 shrink-0" />
                                <span>{tr("By:")}</span>
                                <span className="font-bold text-slate-700 dark:text-slate-300">
                                  {row.creatorName || row.createdBy ? localizeName(row.creatorName || row.createdBy, lang) : tr("Super Admin")}
                                </span>
                              </div>
                            </div>
                          </td>

                          {/* 7. Company (Yes/No with popover & modal) */}
                          <td className="px-3 py-2.5 border-r border-slate-200/60 dark:border-slate-800/60 text-center align-middle">
                            <div 
                              className="group/comp relative inline-block cursor-pointer text-center"
                              onClick={(e) => {
                                e.stopPropagation();
                                if (row.companyName && row.companyName !== "-") {
                                  setDetailModalCompany(row);
                                }
                              }}
                            >
                              {row.companyName && row.companyName !== "-" ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800 text-[11px] font-black uppercase whitespace-nowrap hover:scale-105 transition-transform">
                                  <Building2 className="h-2.5 w-2.5 text-emerald-600" />
                                  {t(lang, "common.yes", "Yes")}
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 text-slate-500 border border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700 text-[11px] font-black uppercase whitespace-nowrap">
                                  {t(lang, "common.no", "No")}
                                </span>
                              )}

                              {/* Speech bubble popover on hover if company is linked */}
                              {row.companyName && row.companyName !== "-" && (
                                <div className="pointer-events-none opacity-0 group-hover/comp:opacity-100 group-hover/comp:pointer-events-auto transition-all duration-200 absolute start-1/2 -translate-x-1/2 top-full z-40 mt-1.5 w-60 rounded-xl border border-emerald-200 bg-white p-3 shadow-2xl dark:border-slate-700 dark:bg-slate-900 text-start font-sans text-xs text-slate-800 dark:text-slate-100">
                                  <div className="flex items-center justify-between pb-1.5 mb-2 border-b border-slate-100 dark:border-slate-800">
                                    <span className="font-black text-[11px] uppercase tracking-wider text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                                      <Building2 className="h-3 w-3" />
                                      {tr("COMPANY DETAILS")}
                                    </span>
                                    <span className="text-[10px] font-mono text-emerald-600 font-bold">{t(lang, "common.yes", "Yes")}</span>
                                  </div>
                                  <div className="space-y-1.5 text-[11px]">
                                    <div>
                                      <span className="text-slate-400 block text-[10px] uppercase">{tr("COMPANY")}:</span>
                                      <span className="font-bold text-slate-900 dark:text-white">{localizeName(row.companyName, lang)}</span>
                                    </div>
                                    {(row.companyOwner || row.ownerName) && (
                                      <div>
                                        <span className="text-slate-400 block text-[10px] uppercase">{tr("Owner / Contact")}:</span>
                                        <span className="font-semibold text-slate-700 dark:text-slate-300">{row.companyOwner || row.ownerName}</span>
                                      </div>
                                    )}
                                    <div className="flex items-center justify-between text-slate-600 dark:text-slate-300 pt-1 border-t border-slate-100 dark:border-slate-800">
                                      <span className="text-slate-400">{tr("CURRENCY")}:</span>
                                      <span className="font-mono font-bold text-slate-800 dark:text-slate-200"><CurrencyName code={row.currency} /></span>
                                    </div>
                                  </div>
                                  <div className="mt-2 pt-1 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[10px] text-emerald-600 font-bold">
                                    <span>{t(lang, "common.view_details", "View Details")}</span>
                                    <ChevronRight className="h-3 w-3" />
                                  </div>
                                </div>
                              )}
                            </div>
                          </td>

                          {/* 8. Linked Companies (Strictly genuine company name or '—', never Super Admin) */}
                          <td className="px-3 py-2.5 border-r border-slate-200/60 dark:border-slate-800/60 text-left align-middle">
                            <span className="font-semibold text-slate-800 dark:text-slate-200 text-[11px] block truncate max-w-[160px]">
                              {row.companyName && row.companyName !== "-" ? localizeName(row.companyName, lang) : "—"}
                            </span>
                          </td>

                          {/* 9. Bank (clickable -> existing Bank Registry) */}
                          <td className="px-3 py-2.5 border-r border-slate-200/60 dark:border-slate-800/60 text-left align-middle">
                            {row.bankName && row.bankName !== "-" ? (
                              <button
                                type="button"
                                title={t(lang, "acct.agrv_open_bank_registry", "Open Bank Registry")}
                                onClick={(e) => { e.stopPropagation(); router.push("/dashboard/settings/bank" as Route); }}
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border border-emerald-200/60 dark:border-emerald-800 text-[11px] font-bold hover:border-emerald-400 dark:hover:border-emerald-600 hover:underline cursor-pointer transition-colors whitespace-nowrap"
                              >
                                <Landmark className="h-2.5 w-2.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                                <span className="truncate max-w-[120px]">{localizeName(row.bankName, lang)}</span>
                              </button>
                            ) : (
                              <span className="text-slate-300 dark:text-slate-600 font-mono text-xs">—</span>
                            )}
                          </td>

                          {/* 10. Warehouse (Yes/No) */}
                          <td className="px-3 py-2.5 border-r border-slate-200/60 dark:border-slate-800/60 text-center align-middle">
                            {row.warehouseName && row.warehouseName !== "-" ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800 text-[11px] font-black uppercase whitespace-nowrap">
                                {t(lang, "common.yes", "Yes")}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 text-slate-500 border border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700 text-[11px] font-black uppercase whitespace-nowrap">
                                {t(lang, "common.no", "No")}
                              </span>
                            )}
                          </td>

                          {/* 11. Contacts */}
                          <td className="px-3 py-2.5 border-r border-slate-200/60 dark:border-slate-800/60 text-center align-middle">
                            <ContactIconPopup row={row} />
                          </td>

                          {/* 12. Currency */}
                          <td className="px-3 py-2.5 border-r border-slate-200/60 dark:border-slate-800/60 text-center align-middle">
                            <span className="inline-block px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono font-black text-[11px] text-slate-700 dark:text-slate-300 whitespace-nowrap">
                              <CurrencyName code={row.currency} />
                            </span>
                          </td>

                          {/* 13. Status */}
                          <td className="px-3 py-2.5 border-r border-slate-200/60 dark:border-slate-800/60 text-center align-middle">
                            <span className={cn(
                              "inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-black uppercase tracking-wide border shadow-2xs",
                              row.status === "active"
                                ? "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800"
                                : "bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700"
                            )}>
                              <span className={cn("h-1.5 w-1.5 rounded-full", row.status === "active" ? "bg-emerald-500 animate-pulse" : "bg-slate-400")} />
                              {row.status === "active" ? t(lang, "god.active", "Active") : t(lang, "god.inactive", "Inactive")}
                            </span>
                          </td>

                          {/* 14. Actions */}
                          <td className="px-3 py-2.5 text-center align-middle" onClick={(e) => e.stopPropagation()}>
                            <AccountRowActionsMenu
                              row={row}
                              lang={lang}
                              disabled={loadingDeleting}
                              onView={() => {
                                setDetailModalAccount(row);
                              }}
                              onEdit={() => router.push(`/dashboard/accounts/setup?accountId=${row.accountId}` as Route)}
                              onOpenAccount={() => {
                                setDetailModalAccount(row);
                              }}
                              onOpenLedger={() => {
                                if (row.ledgerId) router.push(`/dashboard/ledger/general-report?ledgerId=${row.ledgerId}` as Route);
                              }}
                              onViewJournal={() => setSelectedAccountId(row.accountId)}
                              onPrint={() => printAccountRow(row)}
                              onPdf={() => printAccountRow(row)}
                              onExcel={() => exportCsv("selected")}
                              onDelete={canDelete ? () => void deleteAccount(row) : undefined}
                            />
                          </td>
                        </tr>
                      );
                    })
                  ) : (
                    <tr>
                      <td colSpan={14} className="px-5 py-12 text-center text-sm text-slate-500">
                        {tr("NO ACCOUNTS MATCH THE SELECTED FILTERS")}
                      </td>
                    </tr>
                  )}
                </tbody>
                <tfoot className="sticky bottom-0 z-10 bg-slate-100/95 dark:bg-slate-900/95 border-t-2 border-slate-300 dark:border-slate-700 backdrop-blur-xs font-bold text-[11px] text-slate-800 dark:text-slate-200 shadow-md">
                  <tr>
                    <td colSpan={14} className="px-4 py-2.5 text-left uppercase tracking-wider font-extrabold text-slate-700 dark:text-slate-300">
                      <div className="flex items-center gap-3">
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-blue-600 text-white text-[11px] font-black whitespace-nowrap">
                          {sortedRows.length} {sortedRows.length === 1 ? tr("ACCOUNT") : tr("TOTAL ACCOUNTS")}
                        </span>
                        <span className="text-[11px] text-slate-600 dark:text-slate-300 font-extrabold">
                          {tr("Debit / Credit / Balance totals are available in Ledger and Financial Reports")}
                        </span>
                      </div>
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>

          {showProfilePanel && (
            <div className="w-full shrink-0 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl shadow-lg flex flex-col h-fit overflow-y-auto xl:sticky xl:top-24 max-h-[calc(100vh-140px)]">
              <div className="p-3 sm:p-5 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 sticky top-0 z-10 shadow-sm">
                <h3 className="text-base font-black text-[#0f2942] dark:text-white uppercase tracking-widest flex items-center gap-2">
                  <FileCheck2 className="h-5 w-5 text-blue-600" />
                  {t(lang, "acct.agrv_account_verification", "Account Verification")}
                </h3>
                <p className="text-[11px] text-slate-500 mt-1 uppercase tracking-wider font-bold">{t(lang, "acct.agrv_review_account_details_sub", "Review account details and balances")}</p>
              </div>

              <div className="p-3 sm:p-5 space-y-4 sm:space-y-6 flex-1 bg-slate-50/50 dark:bg-slate-900/20">
                {selectedRow ? (
                  <>
                    <div className="space-y-3">
                      <div className="bg-slate-50 dark:bg-slate-900/40 p-3 rounded-lg border border-slate-100 dark:border-slate-800">
                        <div className="text-[11px] font-black uppercase tracking-wider text-slate-500 mb-2 flex items-center gap-1.5"><Building2 className="h-3 w-3" /> {t(lang, "acct.agrv_account_info", "Account Info")}</div>
                        <div className="grid grid-cols-2 gap-2 text-xs">
                          <div className="col-span-2"><span className="text-slate-400 block text-[11px] uppercase">{t(lang, "purchase.f_account_name", "Account Name")}</span><span className="font-bold truncate">{selectedRow.accountName}</span></div>
                          <div><span className="text-slate-400 block text-[11px] uppercase">{t(lang, "common.code", "Code")}</span><span className="font-bold font-mono text-blue-700 dark:text-blue-400">{selectedRow.accountCode}</span></div>
                          <div><span className="text-slate-400 block text-[11px] uppercase">{t(lang, "god.asset_category", "Category")}</span><span className="font-bold uppercase text-[11px]">{selectedRow.accountCategory}</span></div>
                          <div><span className="text-slate-400 block text-[11px] uppercase">{t(lang, "report.col_created", "Created")}</span><span className="font-bold font-mono text-[11px]">{fmtDateTime(selectedRow.createdAt)}</span></div>
                          <div><span className="text-slate-400 block text-[11px] uppercase">{t(lang, "log.tbl_status", "Status")}</span><span className={cn("font-black uppercase text-[11px]", selectedRow.status === 'active' ? 'text-emerald-600' : 'text-slate-500')}>{selectedRow.status}</span></div>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        <div className="bg-slate-50 dark:bg-slate-900/40 p-3 rounded-lg border border-slate-100 dark:border-slate-800">
                          <div className="text-[11px] font-black uppercase tracking-wider text-slate-500 mb-2 flex items-center gap-1.5"><MapPin className="h-3 w-3" /> {t(lang, "company_form.section_location", "Location")}</div>
                          <div><span className="text-slate-400 block text-[11px] uppercase">{t(lang, "report.country", "Country")}</span><span className="font-bold text-xs truncate block">{localizeTerm(selectedRow.countryName, lang)}</span></div>
                          <div className="mt-1"><span className="text-slate-400 block text-[11px] uppercase">{t(lang, "report.branch", "Branch")}</span><span className="font-bold text-xs">{selectedRow.branchName}</span></div>
                        </div>
                        <div className="bg-slate-50 dark:bg-slate-900/40 p-3 rounded-lg border border-slate-100 dark:border-slate-800">
                          <div className="text-[11px] font-black uppercase tracking-wider text-slate-500 mb-2">{t(lang, "acct.agrv_workspace", "Workspace")}</div>
                          <div><span className="text-slate-400 block text-[11px] uppercase">{t(lang, "hr.pp_company", "Company")}</span><span className="font-bold text-[11px] truncate block leading-tight">{data?.workspace.companyName ?? "-"}</span></div>
                          <div className="mt-1"><span className="text-slate-400 block text-[11px] uppercase">{t(lang, "branch.owner_label", "Owner")}</span><span className="font-bold text-[11px] leading-tight">{data?.workspace.companyOwner ?? "-"}</span></div>
                        </div>
                      </div>
                    </div>

                    <div className="bg-blue-50/50 dark:bg-blue-950/20 p-3 rounded-lg border border-blue-100 dark:border-blue-900/50">
                      <div className="text-[11px] font-black uppercase tracking-wider text-blue-700 dark:text-blue-400 mb-2 flex items-center gap-1.5"><Landmark className="h-3 w-3" /> {t(lang, "lp.financial_summary", "Financial Summary")}</div>
                      <div className="space-y-2 text-xs">
                        <div className="flex justify-between items-center border-b border-blue-100 dark:border-blue-900/30 pb-1">
                          <span className="text-slate-500 font-bold uppercase text-[11px]">{t(lang, "bankroz.opening_balance", "Opening Balance")}</span>
                          <span className="font-mono font-bold text-[11px] text-slate-700 dark:text-slate-300">{fmtNumber(selectedRow.openingBalance)} <CurrencyName code={selectedRow.currency} /></span>
                        </div>
                        <div className="flex justify-between items-center border-b border-blue-100 dark:border-blue-900/30 pb-1">
                          <span className="text-rose-600 font-bold uppercase text-[11px]">{tr("TOTAL DEBIT")}</span>
                          <span className="font-mono font-bold text-[11px] text-rose-700 dark:text-rose-400">{fmtNumber(selectedRow.debitTotal)} <CurrencyName code={selectedRow.currency} /></span>
                        </div>
                        <div className="flex justify-between items-center border-b border-blue-100 dark:border-blue-900/30 pb-1">
                          <span className="text-emerald-600 font-bold uppercase text-[11px]">{tr("TOTAL CREDIT")}</span>
                          <span className="font-mono font-bold text-[11px] text-emerald-700 dark:text-emerald-400">{fmtNumber(selectedRow.creditTotal)} <CurrencyName code={selectedRow.currency} /></span>
                        </div>
                        <div className="flex justify-between items-center pt-1">
                          <span className="text-blue-700 dark:text-blue-400 font-black uppercase text-[11px]">{t(lang, "acct.current_balance", "Current Balance")}</span>
                          <span className={cn("font-mono font-black text-sm", rowTone(selectedRow.currentBalance))}>{fmtNumber(selectedRow.currentBalance)} <CurrencyName code={selectedRow.currency} /></span>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2 pt-2">
                      <Button type="button" variant="outline" className="flex-1 h-9 font-bold text-[11px] uppercase tracking-wider shadow-sm" onClick={() => router.push(`/dashboard/accounts/setup?accountId=${selectedRow.accountId}` as Route)}>
                        <PencilLine className="h-3.5 w-3.5 mr-1.5" /> {t(lang, "acct.asr_edit_account", "Edit Account")}
                      </Button>
                      <Button type="button" variant="outline" className="flex-1 h-9 font-bold text-[11px] uppercase tracking-wider shadow-sm" onClick={() => printAccountRow(selectedRow)}>
                        <Printer className="h-3.5 w-3.5 mr-1.5" /> {t(lang, "acct.agrv_print_info", "Print Info")}
                      </Button>
                    </div>
                  </>
                ) : (
                  <div className="flex flex-col items-center justify-center py-12 text-slate-400">
                    <FileCheck2 className="h-12 w-12 mb-3 opacity-20" />
                    <p className="text-xs font-bold uppercase tracking-widest text-center">{t(lang, "acct.agrv_no_account_selected", "No Account Selected")}</p>
                    <p className="text-[11px] text-center mt-1 w-2/3">{t(lang, "acct.agrv_click_account_registry_msg", "Click on any account in the registry to view its details here.")}</p>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </section>

      {filtersOpen && (
        <SimpleModal
          title={tr("Filter Account Master Registry")}
          isOpen={filtersOpen}
          onClose={() => setFiltersOpen(false)}
          maxWidth="max-w-xl"
        >
          <div className="space-y-4 text-xs">
            <div>
              <Label className="text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5 block">
                {tr("Account Name / Number / Keyword")}
              </Label>
              <Input
                value={draftQuery}
                onChange={(e) => setDraftQuery(e.target.value)}
                placeholder={tr("Search by account name, code, ref no, etc.")}
                className="h-9 rounded-xl text-xs"
              />
            </div>

            <div>
              <Label className="text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5 block">
                {tr("Country")}
              </Label>
              <SearchSelect
                value={draftCountryName}
                options={countryOptions}
                onValueChange={(val: string) => setDraftCountryName(val)}
                placeholder={tr("ALL COUNTRIES")}
              />
            </div>

            <div>
              <Label className="text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5 block">
                {tr("Branch")}
              </Label>
              <SearchSelect
                value={draftBranchCode}
                options={branchOptions}
                onValueChange={(val: string) => setDraftBranchCode(val)}
                placeholder={tr("ALL BRANCHES")}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Label className="text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5 block">
                  {tr("Account Status")}
                </Label>
                <select
                  value={draftStatus}
                  onChange={(e) => setDraftStatus(e.target.value)}
                  className="w-full h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 outline-none"
                >
                  <option value="all">{tr("ALL STATUSES")}</option>
                  <option value="active">{tr("Active")}</option>
                  <option value="inactive">{tr("Inactive")}</option>
                </select>
              </div>

              <div>
                <Label className="text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5 block">
                  {tr("Account Category / Type")}
                </Label>
                <select
                  value={draftCategory}
                  onChange={(e) => setDraftCategory(e.target.value)}
                  className="w-full h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 outline-none"
                >
                  <option value="all">{tr("ALL CATEGORIES")}</option>
                  <option value="asset">{tr("Asset / Bank")}</option>
                  <option value="liability">{tr("Liability / Vendor")}</option>
                  <option value="income">{tr("Income / Sales")}</option>
                  <option value="expense">{tr("Expense")}</option>
                  <option value="customer">{tr("Customer")}</option>
                  <option value="company">{tr("Company")}</option>
                  <option value="employee">{tr("Employee")}</option>
                  <option value="personal">{tr("Personal")}</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Label className="text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5 block">
                  {tr("Company")}
                </Label>
                <SearchSelect
                  value={draftCompanyName}
                  options={companyFilterOptions}
                  onValueChange={(val: string) => setDraftCompanyName(val)}
                  placeholder={tr("ALL COMPANIES")}
                />
              </div>
              <div>
                <Label className="text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5 block">
                  {tr("Bank")}
                </Label>
                <SearchSelect
                  value={draftBankName}
                  options={bankFilterOptions}
                  onValueChange={(val: string) => setDraftBankName(val)}
                  placeholder={tr("ALL BANKS")}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Label className="text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5 block">
                  {tr("Warehouse Linked")}
                </Label>
                <select
                  value={draftWarehouseFilter}
                  onChange={(e) => setDraftWarehouseFilter(e.target.value)}
                  className="w-full h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 outline-none"
                >
                  {warehouseFilterOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
              </div>
              <div>
                <Label className="text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5 block">
                  {tr("Currency")}
                </Label>
                <select
                  value={draftCurrencyFilter}
                  onChange={(e) => setDraftCurrencyFilter(e.target.value)}
                  className="w-full h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 outline-none"
                >
                  {currencyFilterOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
              </div>
            </div>

            <div>
              <Label className="text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5 block">
                {tr("Creation Date Range")}
              </Label>
              <ErpDatePicker
                mode="range"
                lang={lang}
                value={{ from: draftFromDate || null, to: draftToDate || null }}
                onApply={(v) => {
                  setDraftFromDate(v.from ?? "");
                  setDraftToDate(v.to ?? "");
                }}
                applyLabel="update"
              />
            </div>

            <div className="flex items-center justify-between pt-4 border-t border-slate-100 dark:border-slate-800">
              <Button
                type="button"
                variant="outline"
                onClick={resetFilters}
                className="h-9 rounded-xl font-bold text-xs cursor-pointer"
              >
                <RefreshCw className="mr-1.5 h-3.5 w-3.5" /> {tr("Reset All")}
              </Button>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setFiltersOpen(false)}
                  className="h-9 rounded-xl text-xs cursor-pointer"
                >
                  {tr("Cancel")}
                </Button>
                <Button
                  type="button"
                  onClick={applyFilters}
                  className="h-9 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs px-5 cursor-pointer"
                >
                  {tr("Apply Filters")}
                </Button>
              </div>
            </div>
          </div>
        </SimpleModal>
      )}

      {/* Account Details Modal */}
      {detailModalAccount && (
        <SimpleModal
          isOpen={Boolean(detailModalAccount)}
          onClose={() => setDetailModalAccount(null)}
          title={`${tr("ACCOUNT DETAILS")}: ${detailModalAccount.accountCode} - ${detailModalAccount.accountName}`}
          maxWidth="max-w-2xl"
        >
          <div className="space-y-4 text-xs">
            {/* Top Banner with Badges */}
            <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="h-9 w-9 rounded-lg bg-blue-600 text-white flex items-center justify-center font-bold text-xs shadow-xs">
                  <CurrencyName code={detailModalAccount.currency || "AED"} />
                </div>
                <div>
                  <h4 className="font-black text-sm text-slate-900 dark:text-white">{detailModalAccount.accountName}</h4>
                  <div className="flex items-center gap-2 text-[11px] font-mono text-slate-500">
                    <span>{detailModalAccount.accountCode}</span>
                    {detailModalAccount.manualReferenceNumber && <span>• Ref: {detailModalAccount.manualReferenceNumber}</span>}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <span className={cn("px-2 py-0.5 rounded-full text-[11px] font-bold border", getCategoryBadgeClass(detailModalAccount.accountCategory))}>
                  {detailModalAccount.accountCategory}
                </span>
                <span className={cn("px-2 py-0.5 rounded-full text-[11px] font-bold border", detailModalAccount.status === "active" ? "bg-emerald-50 text-emerald-700 border-emerald-200" : "bg-slate-100 text-slate-600 border-slate-200")}>
                  {detailModalAccount.status === "active" ? t(lang, "god.active", "Active") : t(lang, "god.inactive", "Inactive")}
                </span>
              </div>
            </div>

            {/* Grid of Details */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Box 1: Classification & Scopes */}
              <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2">
                <div className="font-black text-[11px] uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                  <Building2 className="h-3 w-3 text-blue-500" />
                  {tr("CLASSIFICATION & SCOPE") || "Classification & Scope"}
                </div>
                <div className="space-y-1 text-[11px]">
                  <div className="flex justify-between">
                    <span className="text-slate-400">{tr("CATEGORY")}:</span>
                    <span className="font-bold text-slate-800 dark:text-slate-200">{detailModalAccount.accountCategory} ({detailModalAccount.categoryCode || "-"})</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">{tr("SUB TYPE")}:</span>
                    <span className="font-bold text-slate-800 dark:text-slate-200">{detailModalAccount.subType}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">{tr("COUNTRY") || "Country"}:</span>
                    <span className="font-bold text-slate-800 dark:text-slate-200">{getFlag(detailModalAccount.countryName)} {localizeTerm(detailModalAccount.countryName, lang)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">{tr("BRANCH") || "Branch"}:</span>
                    <span className="font-bold text-slate-800 dark:text-slate-200">{detailModalAccount.cityBranchName || detailModalAccount.branchName}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">{tr("By:") || "Created By"}:</span>
                    <span className="font-bold text-slate-800 dark:text-slate-200">{detailModalAccount.creatorName || detailModalAccount.createdBy || "Super Admin"}</span>
                  </div>
                </div>
              </div>

              {/* Box 2: Financial Balances */}
              <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2">
                <div className="font-black text-[11px] uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                  <Coins className="h-3 w-3 text-emerald-500" />
                  {tr("FINANCIAL BALANCES") || "Financial Balances"}
                </div>
                <div className="space-y-1 text-[11px]">
                  <div className="flex justify-between">
                    <span className="text-slate-400">{t(lang, "acct.opening_balance", "Opening Balance")}:</span>
                    <span className="font-mono font-bold"><CurrencyName code={detailModalAccount.currency} /> {fmtNumber(detailModalAccount.openingBalance)}</span>
                  </div>
                  <div className="flex justify-between text-rose-600">
                    <span>{tr("DR:") || "Debit"}:</span>
                    <span className="font-mono font-bold">{fmtNumber(detailModalAccount.debitTotal)}</span>
                  </div>
                  <div className="flex justify-between text-emerald-600">
                    <span>{tr("CR:") || "Credit"}:</span>
                    <span className="font-mono font-bold">{fmtNumber(detailModalAccount.creditTotal)}</span>
                  </div>
                  <div className="flex justify-between pt-1 border-t border-slate-100 dark:border-slate-800 font-bold">
                    <span>{tr("CURRENT BALANCE") || "Current Balance"}:</span>
                    <span className={cn("font-mono text-sm", detailModalAccount.currentBalance < 0 ? "text-rose-600" : "text-blue-600")}>
                      <CurrencyName code={detailModalAccount.currency} /> {fmtNumber(detailModalAccount.currentBalance)}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Box 3: 4-Serial Numbers */}
            <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40 space-y-2">
              <div className="font-black text-[11px] uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <Landmark className="h-3 w-3 text-indigo-500" />
                {t(lang, "acct.serial_breakdown_title", "4-Serial Number Levels")}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono text-center">
                <div className="p-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                  <span className="text-[10px] text-slate-400 font-sans block">{tr("GLOBAL SERIAL") || "1. Global"}</span>
                  <span className="font-black text-indigo-700 dark:text-indigo-300 text-xs">{detailModalAccount.serialLevels?.find(s => s.key === "super_admin")?.value || `GBL-${detailModalAccount.accountCode}`}</span>
                </div>
                <div className="p-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                  <span className="text-[10px] text-slate-400 font-sans block">{tr("COUNTRY SERIAL") || "2. Country"}</span>
                  <span className="font-black text-teal-700 dark:text-teal-300 text-xs">{detailModalAccount.countrySerialNumber && detailModalAccount.countrySerialNumber !== "-" ? detailModalAccount.countrySerialNumber : (detailModalAccount.serialLevels?.find(s => s.key === "country")?.value || "-")}</span>
                </div>
                <div className="p-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                  <span className="text-[10px] text-slate-400 font-sans block">{tr("BRANCH SERIAL") || "3. Branch"}</span>
                  <span className="font-black text-purple-700 dark:text-purple-300 text-xs">{detailModalAccount.branchSerialNumber && detailModalAccount.branchSerialNumber !== "-" ? detailModalAccount.branchSerialNumber : (detailModalAccount.serialLevels?.find(s => s.key === "branch")?.value || "-")}</span>
                </div>
                <div className="p-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                  <span className="text-[10px] text-slate-400 font-sans block">{tr("ACCOUNT NO.") || "4. Account"}</span>
                  <span className="font-black text-blue-700 dark:text-blue-300 text-xs">{detailModalAccount.accountCode}</span>
                </div>
              </div>
            </div>

            {/* Modal Actions */}
            <div className="flex items-center justify-between pt-3 border-t border-slate-100 dark:border-slate-800">
              <div className="flex flex-wrap items-center gap-2">
                {detailModalAccount.ledgerId && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      router.push(`/dashboard/ledger/general-report?ledgerId=${detailModalAccount.ledgerId}` as Route);
                    }}
                    className="text-xs font-bold gap-1 cursor-pointer"
                  >
                    <FileSpreadsheet className="h-3.5 w-3.5 text-blue-600" />
                    {tr("Open Ledger") || "Open Ledger"}
                  </Button>
                )}
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    router.push(`/dashboard/accounts/setup?accountId=${detailModalAccount.accountId}` as Route);
                  }}
                  className="text-xs font-bold gap-1 cursor-pointer"
                >
                  <PencilLine className="h-3.5 w-3.5 text-amber-600" />
                  {tr("Edit Account") || "Edit Account"}
                </Button>
                <KycLinkButton accountId={detailModalAccount.accountId} lang={lang} />
              </div>
              <Button
                type="button"
                onClick={() => setDetailModalAccount(null)}
                className="bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 text-xs font-bold px-4 cursor-pointer"
              >
                {tr("Cancel") || "Close"}
              </Button>
            </div>
          </div>
        </SimpleModal>
      )}

      {/* Company Details Modal */}
      {detailModalCompany && (
        <SimpleModal
          isOpen={Boolean(detailModalCompany)}
          onClose={() => setDetailModalCompany(null)}
          title={`${tr("COMPANY DETAILS")}: ${detailModalCompany.companyName}`}
          maxWidth="max-w-lg"
        >
          <div className="space-y-4 text-xs">
            <div className="flex items-center gap-3 p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800">
              <div className="h-10 w-10 rounded-lg bg-emerald-600 text-white flex items-center justify-center shadow-xs">
                <Building2 className="h-5 w-5" />
              </div>
              <div>
                <h4 className="font-black text-sm text-emerald-950 dark:text-emerald-100">{detailModalCompany.companyName}</h4>
                <span className="text-[11px] text-emerald-700 dark:text-emerald-300 font-medium">
                  {tr("Associated with Account") || "Associated with Account"}: <span className="font-mono font-bold">{detailModalCompany.accountCode}</span>
                </span>
              </div>
            </div>

            <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2">
              <div className="space-y-1.5 text-[11px]">
                <div className="flex justify-between">
                  <span className="text-slate-400">{tr("COMPANY")}:</span>
                  <span className="font-bold text-slate-800 dark:text-slate-200">{detailModalCompany.companyName}</span>
                </div>
                {(detailModalCompany.companyOwner || detailModalCompany.ownerName) && (
                  <div className="flex justify-between">
                    <span className="text-slate-400">{tr("Owner / Contact") || "Owner"}:</span>
                    <span className="font-semibold text-slate-800 dark:text-slate-200">{detailModalCompany.companyOwner || detailModalCompany.ownerName}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-slate-400">{tr("COUNTRY") || "Country"}:</span>
                  <span className="font-bold text-slate-800 dark:text-slate-200">{getFlag(detailModalCompany.countryName)} {localizeTerm(detailModalCompany.countryName, lang)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">{tr("CURRENCY")}:</span>
                  <span className="font-mono font-bold text-slate-800 dark:text-slate-200"><CurrencyName code={detailModalCompany.currency} /></span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">{tr("STATUS")}:</span>
                  <span className="font-bold text-emerald-600 uppercase">{tr("ACTIVE")}</span>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end pt-3 border-t border-slate-100 dark:border-slate-800">
              <Button
                type="button"
                onClick={() => setDetailModalCompany(null)}
                className="bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 text-xs font-bold px-4 cursor-pointer"
              >
                {tr("Cancel") || "Close"}
              </Button>
            </div>
          </div>
        </SimpleModal>
      )}
    </div>
  );
}

function PreviewRow({ label, value, tone }: { label: string; value?: string | null; tone?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-dashed py-1.5 text-sm last:border-b-0">
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      <span className={cn("text-right font-semibold", tone ?? "text-foreground")}>{value || "-"}</span>
    </div>
  );
}
