"use client";

import { VoiceDictateButton } from "@/components/voice-dictate-button";
import { openCashVoucher } from "@/lib/reports/open-cash-voucher";
import { PageStripActions } from "@/components/layout/page-strip-actions";
import { CurrencyName } from "@/components/i18n/currency-name";
import { ReportViewModal } from "@/features/reports/components/report-view-modal";
import { canViewUsd as mayViewUsd } from "@/lib/roznamcha/can-view-usd";
import { cashDirectionRate } from "@/lib/currency/exact-daily-rate";
import { pl } from "@/lib/reports/print-label";
import { DownloadActionIcon } from "@/components/ui/download-action-icon";
/* eslint-disable @typescript-eslint/no-unused-vars, @typescript-eslint/no-explicit-any */

import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { RoznamchaEntryDialog } from "./roznamcha-entry-dialog";
import {
  ArrowLeft,
  Building2,
  CalendarDays,
  ChevronDown,
  Download,
  FileText,
  Menu,
  Printer,
  RefreshCw,
  Save,
  Search,
  User,
  X,
  MoreVertical,
  Globe,
  Clock,
  Eye,
  Send,
  CheckCircle,
  Share2,
  Plus,
  Paperclip,
  Trash2,
  Hash,
  Users,
  CircleDollarSign,
  Banknote,
  ArrowLeftRight,
  BarChart3,
  MapPin,
  CheckCircle2,
  Pencil,
  Mic,
  Calendar,
  AlertCircle,
  Lock,
  ShieldCheck,
  Globe2,
  ExternalLink,
  BookOpen,
  ArrowUp,
  ArrowDown,
  Equal,
  Crown,
  TrendingUp,
  Info,
  ChevronRight,
  Filter,
  MoreHorizontal,
  Table2,
  Calculator,
  Target,
  Layers,
  Coins,
  RotateCcw,
  Check,
  Phone,
  CreditCard,
  Landmark
} from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { translateNarrationText } from "@/lib/i18n/narration-translate";
import { printLabel } from "@/lib/i18n/print-label";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SearchSelect, type SearchSelectOption } from "@/components/ui/search-select";
import { SimpleModal } from "@/components/ui/simple-modal";
import { DemoTopBar } from "@/components/design/demo-kit";
import { listCountries, type LocationCountry } from "@/features/locations/location-api";
import {
  listLedgerReportLedgers,
  type LedgerLookupRow
} from "@/features/reports/ledger-report/ledger-report-api";
import { apiGet, apiPost } from "@/lib/api/client";
import type { RoznamchaType } from "@/lib/accounting/roznamcha-flow";
import type { SupportedLanguage } from "@/lib/i18n/languages";
import { t } from "@/lib/i18n/ui";
import { cn } from "@/lib/utils";
import { ErpDatePicker } from "@/components/ui/erp-date-picker";
import { RoznamchaDateNav } from "@/features/roznamcha/components/roznamcha-date-nav";
import { useIntakeDraft } from "@/lib/document-intelligence/use-intake-draft";
import { LocationBackdrop } from "@/components/location-backdrop";
import { VoiceFormFill } from "@/components/voice-form-fill";
import { openA4ReportWindow } from "@/lib/reports/open-a4-report-window";
import { openScopedGenericReport } from "@/lib/reports/open-scoped-report";
import { RoznamchaReportsDropdown } from "@/features/roznamcha/components/roznamcha-reports-dropdown";
import {
  CjActionsMenu, CjFiltersButton, CjFiltersDialog, CjHeading, CjPagination, CjSummaryCard,
  cjActiveFilterCount
} from "@/features/roznamcha/components/cash-journal-design";
import { TransferDetailsSection } from "@/features/roznamcha/components/transfer-details-section";

import {
  EMPTY_JOURNAL_FILTERS, entriesWithLines, localPurchaseDetails, filterJournalEntries, journalFilterOptions, pageSlice, summarizeJournalUsd,
  type JournalFilters
} from "@/features/roznamcha/lib/journal-view";
import { Th } from "@/components/ui/translated-th";
import { resolveVerifiedTranslation } from "@/lib/i18n/verified-record-translations";
import { translateNarrationBlock, translateHeader } from "@/lib/i18n/table-headers";
import { translateValue } from "@/lib/i18n/table-values";
import { localizeCountryName } from "@/lib/i18n/country-names";
import { autoLocalizeName, localizeTerm } from "@/lib/i18n/transliteration";

function getRoznamchaCategoryLabel(row: any) {
  const sm = (row.source_module || "").toLowerCase();
  const stt = (row.source_transaction_type || "").toLowerCase();
  const t = (row.type || "").toLowerCase();
  const pet = (row.roznamcha_lines?.[0]?.payment_entry_type || "").toLowerCase();

  if (sm === "purchase" || sm === "purchase_bill" || t === "purchase_bill" || pet.includes("purchase") || stt.includes("purchase")) return "Business Roznamcha";
  if (sm === "advance_payment" || t === "advance_payment") {
    if (t.includes("bank") || pet.includes("bank")) return "Advance (Bank)";
    if (t.includes("cash") || pet.includes("cash")) return "Advance (Cash)";
    return "Advance";
  }
  if (t === "bank_payment" || t === "bank_receipt" || t.includes("bank") || pet.includes("bank")) return "Bank";
  if (t === "cash_payment" || t === "cash_receipt" || t.includes("cash") || pet.includes("cash")) return "Cash";
  if (t === "journal_voucher" || t === "contra_voucher" || t.includes("journal") || pet.includes("journal") || t === "business") return "Business Roznamcha";
  
  if (t === "invoice" || t.includes("invoice") || sm.includes("invoice")) return "Purchase Booking";
  
  let label = t ? t.replace(/_/g, ' ').replace(/\b\w/g, (l: string) => l.toUpperCase()) : "-";
  if (label.includes("Invoice")) label = label.replace("Invoice", "Purchase Booking");
  return label;
}

function getCountryFlag(name?: string) {
  if (!name) return "🏳️";
  const lower = name.trim().toLowerCase();
  if (lower === "pk" || lower === "pak" || lower.includes("pakistan")) return "🇵🇰";
  if (lower === "af" || lower === "afg" || lower.includes("afghanistan")) return "🇦🇫";
  if (lower === "ir" || lower === "irn" || lower.includes("iran")) return "🇮🇷";
  if (lower === "ae" || lower === "uae" || lower.includes("emirates") || lower.includes("uae") || lower.includes("dubai") || lower.includes("abu dhabi")) return "🇦🇪";
  if (lower === "sa" || lower === "ksa" || lower.includes("saudi") || lower.includes("riyadh")) return "🇸🇦";
  if (lower === "in" || lower === "ind" || lower.includes("india")) return "🇮🇳";
  if (lower === "cn" || lower === "chn" || lower.includes("china")) return "🇨🇳";
  if (lower === "tr" || lower === "tur" || lower.includes("turkey")) return "🇹🇷";
  if (lower === "om" || lower.includes("oman")) return "🇴🇲";
  if (lower === "kw" || lower.includes("kuwait")) return "🇰🇼";
  if (lower === "qa" || lower.includes("qatar")) return "🇶🇦";
  if (lower === "bh" || lower.includes("bahrain")) return "🇧🇭";
  return "🏳️";
}

function formatDisplayDateShort(isoDate: string) {
  if (!isoDate) return "";
  const parts = isoDate.slice(0, 10).split("-").map(Number);
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) return isoDate;
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}


function formatDisplayDateWithDay(isoDate: string) {
  if (!isoDate) return "";
  const parts = isoDate.slice(0, 10).split("-").map(Number);
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) return isoDate;
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  return d.toLocaleDateString("en-GB", { weekday: "short", day: "2-digit", month: "short", year: "numeric" });
}

const SAVED_BANKS_KEY = "erp_saved_banks_v1";
const SAVED_METHODS_KEY = "erp_saved_payment_methods_v1";

// Display-only currency full names for the "Selected Account" bar and Exchange Rate card
const CURRENCY_FULL_NAMES: Record<string, string> = {
  USD: "United States Dollar",
  PKR: "Pakistani Rupee",
  AED: "UAE Dirham",
  AFN: "Afghan Afghani",
  EUR: "Euro",
  GBP: "British Pound",
  SAR: "Saudi Riyal",
  INR: "Indian Rupee",
  CNY: "Chinese Yuan",
  TRY: "Turkish Lira",
  IRR: "Iranian Rial",
  OMR: "Omani Rial",
  KWD: "Kuwaiti Dinar",
  QAR: "Qatari Riyal",
  BHD: "Bahraini Dinar"
};

// NOTE: the free-text COUNTRY_BANKS list this used to hold was removed —
// Bank details use the existing scoped Settings Bank and Transfer Mode masters.
// (see "RULE: Always use BankPicker — never create a free-text bank input"
// in features/banks/components/bank-picker.tsx).

type SessionResponse = {
  user: { id: string; email: string | null; fullName: string | null };
  roles: string[];
  scopes: {
    countryIds: string[];
    countryBranchIds: string[];
    cityBranchIds: string[];
    isSuperAdmin: boolean;
  };
};

type CountryBranchRow = {
  id: string;
  country_id: string;
  name: string;
  code: string;
  local_currency: string;
  is_main: boolean;
};

type CityBranchRow = {
  id: string;
  country_id: string;
  country_branch_id: string;
  city_name: string;
  name: string;
  code: string;
  local_currency: string;
};

type RoznamchaPostResponse = {
  mode: "post" | "validate";
  balanced: boolean;
  entryId?: string;
  superAdminSerialNumber?: string | null;
  countryTransactionSerialNumber?: string | null;
  branchTransactionSerialNumber?: string | null;
};

type AccountLookupResponse = {
  found: boolean;
  account: LedgerLookupRow | null;
  query: string;
};

type LatestRateResponse = {
  rate: number;
  buyRate?: number;
  sellRate?: number;
  creditRate?: number;
  debitRate?: number;
  effectiveDate?: string | null;
  source: string;
};

type CashEntryScopeMode = "auto" | "super_admin" | "country" | "branch";
type CashEntryViewScope = Exclude<CashEntryScopeMode, "auto">;

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

function generateCode(prefix: string) {
  const d = new Date();
  const ymd = d.toISOString().slice(0, 10).replace(/-/g, "");
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `${prefix}-${ymd}-${rand}`;
}

function toLedgerOption(row: LedgerLookupRow): SearchSelectOption {
  const account = row.accountName || row.ledgerName || "";
  const accountNo = row.accountCode || row.ledgerCode || "";
  const manualRef = row.manualReferenceNumber || "";
  const customerNo = row.customerNumber || "";
  const branch = row.cityBranchName || row.countryBranchName || "";
  const country = row.countryName || "";
  const city = row.cityName || "";
  const company = row.companyName || "";

  const label = `${accountNo} - ${account}${branch ? ` (${branch})` : ""}`;
  const keywords = [accountNo, manualRef, customerNo, account, company, branch, city, country, row.ledgerCode, row.ledgerName]
    .filter(Boolean)
    .join(" ");

  return { value: row.ledgerId, label, keywords };
}

function fmtAmount(value: number) {
  const n = Number.isFinite(value) ? value : 0;
  return n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function readLocalList(key: string): string[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? parsed.map((v) => String(v)).filter(Boolean) : [];
  } catch {
    return [];
  }
}

function writeLocalList(key: string, values: string[]) {
  try {
    localStorage.setItem(key, JSON.stringify(values));
  } catch {
    // ignore
  }
}

export type SavedBankItem = { name: string; address?: string };

function readLocalBankList(key: string): SavedBankItem[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalBankList(key: string, values: SavedBankItem[]) {
  try {
    localStorage.setItem(key, JSON.stringify(values));
  } catch {
    // ignore
  }
}

/**
 * A small panel anchored to a list cell, drawn in a layer above the page (portal, fixed position) so the table's
 * scroll box never clips it. Opens downward, or upward when there is no room below.
 */
function FloatingPanel({ anchor, open, children, className, onMouseEnter, onMouseLeave, testId }: {
  anchor: HTMLElement | null; open: boolean; children: React.ReactNode; className?: string;
  onMouseEnter?: () => void; onMouseLeave?: () => void; testId?: string;
}) {
  const [pos, setPos] = useState<{ top: number; left: number; up: boolean } | null>(null);
  useEffect(() => {
    if (!open || !anchor) { setPos(null); return; }
    const place = () => {
      const r = anchor.getBoundingClientRect();
      const up = window.innerHeight - r.bottom < 240 && r.top > 240;
      const left = Math.min(Math.max(8, r.left), Math.max(8, window.innerWidth - 320));
      setPos({ top: up ? r.top - 6 : r.bottom + 6, left, up });
    };
    place();
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    return () => { window.removeEventListener("scroll", place, true); window.removeEventListener("resize", place); };
  }, [open, anchor]);
  if (!open || !pos || typeof document === "undefined") return null;
  return createPortal(
    <div role="tooltip" data-testid={testId} onMouseEnter={onMouseEnter} onMouseLeave={onMouseLeave}
      style={{ position: "fixed", top: pos.top, left: pos.left, transform: pos.up ? "translateY(-100%)" : undefined, zIndex: 120 }}
      className={cn("min-w-[230px] max-w-[320px] rounded-xl border border-slate-200 bg-white p-2.5 text-xs text-slate-800 shadow-2xl dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100", className)}>
      {children}
    </div>,
    document.body
  );
}

/** Hover (or tap) a cell to see its details in a FloatingPanel. */
function useHoverPanel() {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [open, setOpen] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const show = () => { if (timer.current) clearTimeout(timer.current); setOpen(true); };
  const hide = () => { if (timer.current) clearTimeout(timer.current); timer.current = setTimeout(() => setOpen(false), 120); };
  return { anchor, setAnchor, open, setOpen, show, hide };
}

function SerialRows({ rows }: { rows: Array<[string, string, string]> }) {
  return (
    <div className="space-y-1.5 text-[11px]">
      {rows.map(([label, value, tone]) => (
        <div key={label} className="flex items-center justify-between gap-3">
          <span className="font-semibold text-slate-500">{label}</span>
          <span className={cn("rounded border px-1.5 py-0.5 font-mono text-[10px] font-bold", tone)} dir="ltr">{value || "—"}</span>
        </div>
      ))}
    </div>
  );
}

/** Branch name; hover shows its code and main branch (the country column is gone — the main branch says it). */
function RoznamchaBranchCell({ name, code, mainBranch, mainCode, country, tr }: {
  name: string; code?: string | null; mainBranch?: string | null; mainCode?: string | null; country?: string | null;
  tr: (key: string, def: string) => string;
}) {
  const p = useHoverPanel();
  return (
    <div ref={p.setAnchor} className="inline-block" onMouseEnter={p.show} onMouseLeave={p.hide}>
      <button type="button" onClick={() => p.setOpen((v) => !v)} className="text-start font-semibold text-slate-800 hover:text-blue-600 dark:text-slate-200" data-testid="roz-branch-cell">
        <span className="block leading-tight">{name}</span>
        {mainBranch && mainBranch !== name ? <span className="block text-[10px] font-medium text-slate-500">{mainBranch}</span> : null}
      </button>
      <FloatingPanel anchor={p.anchor} open={p.open} onMouseEnter={p.show} onMouseLeave={p.hide} testId="roz-branch-panel">
        <div className="mb-1.5 border-b border-slate-100 pb-1.5 text-[11.5px] font-bold text-blue-700 dark:border-slate-800 dark:text-blue-300">{name}</div>
        <SerialRows rows={[
          [tr("cj.branchCode", "Branch code"), code || "—", "border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300"],
          [tr("cj.mainBranch", "Main branch"), [mainBranch, mainCode].filter(Boolean).join(" · ") || "—", "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"],
          [tr("cj.colCountry", "Country"), country || "—", "border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"],
        ]} />
      </FloatingPanel>
    </div>
  );
}

/** Roznamcha type (BRZ / Cash / Bank …) and ONE number — the bill's own serial or the manual number; hover shows the four serials. */
function RoznamchaRefCell({ typeCode, typeName, isBank, number, serials, tr, part }: {
  typeCode: string; typeName: string; isBank: boolean; number: string; part?: "name" | "number";
  serials: { superAdmin: string; country: string; branch: string; bill: string; voucher: string };
  tr: (key: string, def: string) => string;
}) {
  const p = useHoverPanel();
  if (part === "name") {
    return (
      <div className="inline-flex items-center gap-1.5" data-testid="roz-name-cell">
        <span className={cn("inline-flex h-5 min-w-[34px] items-center justify-center rounded px-1.5 text-[10px] font-black text-white", isBank ? "bg-blue-600" : typeCode === "BRZ" ? "bg-violet-600" : "bg-emerald-600")}>{typeCode}</span>
        <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">{typeName}</span>
      </div>
    );
  }
  return (
    <div ref={p.setAnchor} className="inline-flex items-center gap-1.5" onMouseEnter={p.show} onMouseLeave={p.hide} data-testid="roz-ref-cell">
      {part === "number" ? null : <span className={cn("inline-flex h-5 min-w-[34px] items-center justify-center rounded px-1.5 text-[10px] font-black text-white", isBank ? "bg-blue-600" : typeCode === "BRZ" ? "bg-violet-600" : "bg-emerald-600")} title={typeName}>
        {typeCode}
      </span>}
      <button type="button" onClick={() => p.setOpen((v) => !v)} className="rounded border border-slate-200 bg-slate-100 px-1.5 py-0.5 font-mono text-[10.5px] font-bold text-slate-700 hover:border-blue-300 hover:text-blue-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200" dir="ltr">
        {number || "—"}
      </button>
      <FloatingPanel anchor={p.anchor} open={p.open} onMouseEnter={p.show} onMouseLeave={p.hide} testId="roz-ref-panel">
        <div className="mb-1.5 flex items-center justify-between gap-2 border-b border-slate-100 pb-1.5 dark:border-slate-800">
          <span className="text-[11px] font-bold text-slate-500">{typeName}</span>
          <span className="font-mono text-[10px] font-bold text-blue-600" dir="ltr">{serials.voucher}</span>
        </div>
        <SerialRows rows={[
          [tr("cj.superAdminSerialLabel", "Super Admin"), serials.superAdmin, "border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-300"],
          [tr("cj.countrySerialLabel", "Country"), serials.country, "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"],
          [tr("cj.branchSerialLabel", "Branch"), serials.branch, "border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300"],
          [tr("cj.billSerialLabel", "Bill serial"), serials.bill, "border-orange-300 bg-orange-100 text-orange-950 dark:border-orange-700 dark:bg-orange-900/60 dark:text-orange-100"],
        ]} />
      </FloatingPanel>
    </div>
  );
}

function RoznamchaSerialCell({
  rowNo,
  entrySerial,
  superAdminSerial,
  countrySerial,
  branchSerial,
  tr,
}: {
  rowNo: number;
  entrySerial: string;
  superAdminSerial: string;
  countrySerial: string;
  branchSerial: string;
  tr: (key: string, def: string) => string;
}) {
  const p = useHoverPanel();

  return (
    <div ref={p.setAnchor} className="inline-block" onMouseEnter={p.show} onMouseLeave={p.hide}>
      <button
        type="button"
        onClick={() => p.setOpen((prev) => !prev)}
        className="flex cursor-pointer flex-col items-start font-mono font-bold text-slate-800 hover:text-blue-600 dark:text-slate-200"
        dir="ltr"
        title={tr("cj.viewSerials", "View Serials")}
        data-testid="roz-serial-cell"
      >
        <span>{rowNo}</span>
        {entrySerial && entrySerial !== "—" ? <span className="text-[9.5px] font-semibold text-slate-500">{entrySerial}</span> : null}
      </button>

      <FloatingPanel anchor={p.anchor} open={p.open} onMouseEnter={p.show} onMouseLeave={p.hide} testId="roz-serial-panel">
        <div className="mb-1.5 flex items-center justify-between border-b border-slate-100 pb-1.5 text-[11px] font-bold text-slate-500 dark:border-slate-800">
          <span>{tr("cj.viewSerials", "View Serials")}</span>
        </div>
        <SerialRows rows={[
          [tr("cj.superAdminSerialLabel", "Super Admin"), superAdminSerial, "border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-300"],
          [tr("cj.countrySerialLabel", "Country"), countrySerial, "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"],
          [tr("cj.branchSerialLabel", "Branch"), branchSerial, "border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300"],
          [tr("cj.currentBranchEntrySerial", "Entry Serial"), entrySerial, "border-orange-300 bg-orange-100 text-orange-950 dark:border-orange-700 dark:bg-orange-900/60 dark:text-orange-100"],
        ]} />
      </FloatingPanel>
    </div>
  );
}

function RoznamchaAccountCell({
  name,
  code,
  country,
  branch,
  currency,
  accountKind,
}: {
  name: string;
  code: string;
  country?: string;
  branch?: string;
  currency?: string;
  accountKind?: string;
}) {
  const p = useHoverPanel();
  const row = (label: string, value?: string, mono = false) => value ? (
    <div className="flex items-center justify-between gap-3">
      <span className="font-medium text-slate-500">{label}</span>
      <span className={cn("text-end font-semibold text-slate-700 dark:text-slate-300", mono && "font-mono font-bold")} dir={mono ? "ltr" : undefined}>{value}</span>
    </div>
  ) : null;

  return (
    <div ref={p.setAnchor} className="inline-block max-w-[220px]">
      <button type="button" className="flex min-w-0 cursor-pointer flex-col text-start leading-tight" onClick={() => p.setOpen((prev) => !prev)} data-testid="roz-account-cell">
        <span className="truncate font-bold text-slate-800 hover:text-blue-600 dark:text-slate-200" title={name}>{name}</span>
        {code && <span className="truncate font-mono text-[10.5px] font-semibold text-slate-500 dark:text-slate-400" dir="ltr">{code}</span>}
      </button>
      <FloatingPanel anchor={p.anchor} open={p.open} className="min-w-[260px]" testId="roz-account-panel">
        <div className="mb-1.5 flex items-start justify-between gap-2 border-b border-slate-100 pb-1.5 dark:border-slate-800">
          <span className="text-[12px] font-bold text-blue-700 dark:text-blue-300">{name}</span>
          <button type="button" onClick={() => p.setOpen(false)} className="text-slate-400 hover:text-slate-700" aria-label="Close">×</button>
        </div>
        <div className="space-y-1 text-[11px]">
          {row("Code", code, true)}
          {row("Branch", branch)}
          {row("Country", country)}
          {row("Currency", currency, true)}
          {row("Kind / Type", accountKind)}
        </div>
      </FloatingPanel>
    </div>
  );
}

export function CashEntryForm({
  lang,
  pageTitle,
  postingType = "branch",
  scopeMode = "auto",
  onSaved
}: {
  lang: SupportedLanguage;
  pageTitle: string;
  postingType?: RoznamchaType;
  // auto: infer visibility from session roles; super_admin/country/branch: force scope rules for dedicated pages.
  scopeMode?: CashEntryScopeMode;
  onSaved?: (entryId: string | null) => void;
}) {
  const router = useRouter();

  const tr = (key: string, defaultEn?: string): string => {
    return t(lang, key as any, defaultEn);
  };

  // When we auto-derive scope from the selected account/ledger, avoid wiping selections
  // in the "country changed" reset effect.
  const suppressScopeResetRef = useRef(false);
  const savingRef = useRef(false);

  const [loadingScope, setLoadingScope] = useState(true);
  const [headerMenuOpen, setHeaderMenuOpen] = useState(false);
  const [session, setSession] = useState<SessionResponse | null>(null);
  const [manualViewScope, setManualViewScope] = useState<CashEntryViewScope | null>(null);
  const [loginTimeText, setLoginTimeText] = useState("-");

  const [portalNode, setPortalNode] = useState<HTMLElement | null>(null);
  useEffect(() => {
    setPortalNode(document.getElementById("erp-page-actions-slot"));
  }, []);

  const [countries, setCountries] = useState<LocationCountry[]>([]);
  const [loadingCountries, setLoadingCountries] = useState(false);

  const [countryId, setCountryId] = useState("");
  const [branchCategory, setBranchCategory] = useState<"business" | "agent">("business");
  const [countryBranchId, setCountryBranchId] = useState("");
  const [cityBranchId, setCityBranchId] = useState("");
  const [showScopeModal, setShowScopeModal] = useState(false);

  const [mainBranches, setMainBranches] = useState<CountryBranchRow[]>([]);
  const [cityBranches, setCityBranches] = useState<CityBranchRow[]>([]);

  // Cross-branch recipient lookup state
  const [accountSearchMode, setAccountSearchMode] = useState<"same_branch" | "cross_branch">("same_branch");
  const [crossBranchQuery, setCrossBranchQuery] = useState("");
  const [crossBranchResults, setCrossBranchResults] = useState<Array<{
    id: string;
    code: string;
    name: string;
    accountNumber: string;
    customerName: string;
    owningBranchName: string;
    owningBranchCode: string;
    cityName: string;
    ledgerId: string;
    currency: string;
    isOwnBranch: boolean;
    operationalDomain?: string;
  }>>([]);
  const [loadingCrossBranch, setLoadingCrossBranch] = useState(false);
  const [selectedCrossBranchAccount, setSelectedCrossBranchAccount] = useState<{
    id: string;
    code: string;
    name: string;
    accountNumber: string;
    customerName: string;
    owningBranchName: string;
    owningBranchCode: string;
    cityName: string;
    ledgerId: string;
    currency: string;
    isOwnBranch: boolean;
    operationalDomain?: string;
  } | null>(null);
  const [crossBranchDropdownOpen, setCrossBranchDropdownOpen] = useState(false);

  // Load Countries (Only countries with active branches)
  useEffect(() => {
    let cancelled = false;
    setLoadingCountries(true);
    fetch("/api/erp/locations/countries?withBranchesOnly=true")
      .then((r) => r.json())
      .then((res) => {
        if (cancelled) return;
        const list = res?.countries || res?.data?.countries || [];
        setCountries(list);
        // Functional update: never overwrite a country the user (or the session scope) already selected
        // while this request was in flight (the closure's countryId is the stale mount-time value).
        if (list.length > 0) {
          setCountryId((current) => current || list[0].id);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoadingCountries(false);
      });
    return () => { cancelled = true; };
  }, []);

  // Load Main Branches when Country changes
  useEffect(() => {
    if (!countryId) {
      setMainBranches([]);
      return;
    }
    let cancelled = false;
    fetch(`/api/erp/locations/branches/main?countryId=${encodeURIComponent(countryId)}`)
      .then((r) => r.json())
      .then((res) => {
        if (cancelled) return;
        const list = res?.data?.branches || res?.branches || [];
        setMainBranches(list);
        // Keep the selected main branch only if it belongs to the newly loaded country; otherwise take the
        // first branch of this country (or clear it). The closure's countryBranchId is stale here.
        setCountryBranchId((current) =>
          list.some((b: any) => b.id === current) ? current : (list[0]?.id ?? "")
        );
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [countryId]);

  // Load City Branches when Country, Main Branch, or Category changes
  useEffect(() => {
    if (!countryId) {
      setCityBranches([]);
      return;
    }
    let cancelled = false;
    const qp = new URLSearchParams({ countryId, scope: branchCategory });
    if (countryBranchId) qp.set("countryBranchId", countryBranchId);
    fetch(`/api/erp/locations/branches/city?${qp.toString()}`)
      .then((r) => r.json())
      .then((res) => {
        if (cancelled) return;
        const list = res?.data?.cityBranches || res?.data?.branches || res?.cityBranches || [];
        setCityBranches(list);
        setCityBranchId((current) =>
          list.some((b: any) => b.id === current) ? current : (list[0]?.id ?? "")
        );
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [countryId, countryBranchId, branchCategory]);

  const [ledgers, setLedgers] = useState<LedgerLookupRow[]>([]);
  const [loadingLedgers, setLoadingLedgers] = useState(false);
  const [cashLedgerId, setCashLedgerId] = useState("");
  const [counterLedgerId, setCounterLedgerId] = useState("");
  const [selectedLookupLedger, setSelectedLookupLedger] = useState<LedgerLookupRow | null>(null);
  const [accountNoInput, setAccountNoInput] = useState("");
  const [accountLookupError, setAccountLookupError] = useState<string | null>(null);

  const [entryDate, setEntryDate] = useState(todayIso());
  const [roznamchaBookType, setRoznamchaBookType] = useState("branch_payment_voucher");
  const [referenceNo, setReferenceNo] = useState("");
  const [narration, setNarration] = useState("");
  const [remarks, setRemarks] = useState("");

  const [currency, setCurrency] = useState("");
  const [exchangeRate, setExchangeRate] = useState("1");
  const [exchangeRateSource, setExchangeRateSource] = useState("default");
  const [exchangeRateEffectiveAt, setExchangeRateEffectiveAt] = useState<string | null>(null);
  const [currencyError, setCurrencyError] = useState(false);
  const [dailyUsdRates, setDailyUsdRates] = useState<{
    buyingRate?: number;
    sellingRate?: number;
    creditRate?: number;
    debitRate?: number;
  } | null>(null);

  const [countryRate, setCountryRate] = useState<{
    buyRate?: number;
    sellRate?: number;
    creditRate?: number;
    debitRate?: number;
    effectiveDate?: string | null;
    lastUpdatedBy?: string;
  } | null>(null);

  const [activeCreator, setActiveCreator] = useState<string>("");
  const [activeApprover, setActiveApprover] = useState<string>("");
  const [activeStatus, setActiveStatus] = useState<string>("");

  const [paymentType, setPaymentType] = useState<"" | "bank" | "business" | "invoice" | "cash" | "transfer">("cash");
  const [paymentMode, setPaymentMode] = useState<"" | "DEBIT" | "CREDIT">("DEBIT");
  const [finalPayment, setFinalPayment] = useState("");
  const [attachmentFile, setAttachmentFile] = useState<File | null>(null);

  // Payment-type details (clean initial state)
  const [typeDetails, setTypeDetails] = useState<Record<string, string>>({});

  // Financial snapshot state for Selected Account (live statement query)
  const [accountSnapshot, setAccountSnapshot] = useState<{
    loading: boolean;
    oldBalance: number;
    totalCredit: number;
    totalDebit: number;
    currentBalance: number;
    lastTransactionDate: string | null;
    transactionCount: number;
  }>({
    loading: false,
    oldBalance: 0,
    totalCredit: 0,
    totalDebit: 0,
    currentBalance: 0,
    lastTransactionDate: null,
    transactionCount: 0,
  });

  // Drilldown dialog state for Daily Cash Position
  const [drilldownBranch, setDrilldownBranch] = useState<{
    branchName: string;
    branchCode: string;
    currency: string;
    totalCredit: number;
    totalDebit: number;
    balance: number;
    balanceType: string;
    entryCount: number;
    transactions: any[];
  } | null>(null);

  // Currency calculation panel
  const [calcAmount, setCalcAmount] = useState("");
  const [calcPrice, setCalcPrice] = useState("");
  // The operation is derived from the entry currency (see derivedCalcOp below). The override is set only when a
  // saved entry is loaded (its stored operation) or an admin uses "divide this entry"; a currency change clears it.
  const [calcOpOverride, setCalcOpOverride] = useState<"mul" | "div" | null>(null);

  // Local cache for Bank/Method quick add (until centralized management tables are wired in).
  const [savedBanks, setSavedBanks] = useState<SavedBankItem[]>([]);
  const [savedMethods, setSavedMethods] = useState<string[]>([]);
  const [addOptionOpen, setAddOptionOpen] = useState(false);
  const [addOptionType, setAddOptionType] = useState<"bank" | "method">("bank");
  const [addOptionValue, setAddOptionValue] = useState("");
  const [addOptionAddress, setAddOptionAddress] = useState("");

  const [saving, setSaving] = useState(false);
  const [actionMenuOpen, setActionMenuOpen] = useState(false);
  const [message, setMessageText] = useState<string | null>(null);
  // notices are shown in the selected language, so the tone is kept with them instead of being guessed from English words
  const [messageIsError, setMessageIsError] = useState(false);
  const setMessage = (text: string | null, isError = false) => {
    setMessageIsError(isError);
    setMessageText(text);
  };
  const [lastEntryId, setLastEntryId] = useState<string | null>(null);
  const [savedSerials, setSavedSerials] = useState<{
    superAdmin?: string | null;
    country?: string | null;
    branch?: string | null;
    mainBranch?: string | null;
    cityBranch?: string | null;
    entrySerial?: string | null;
  } | null>(null);

  const [recentEntries, setRecentEntries] = useState<any[]>([]);
  const [tableSearchQuery, setTableSearchQuery] = useState("");
  // Cash Journal design: Filters dialog (client-side, over the rows the scoped API already returned) and journal table paging
  const [journalFilters, setJournalFilters] = useState<JournalFilters>(EMPTY_JOURNAL_FILTERS);
  const [showJournalFilters, setShowJournalFilters] = useState(false);
  const [journalPage, setJournalPage] = useState(1);
  const [journalPageSize, setJournalPageSize] = useState(10);
  const [showFormSection, setShowFormSection] = useState(true);

  // ── AI Document Intake → Cash Entry bridge ──
  // When the reviewer chose "Continue Saved Draft" for a roznamcha document, the
  // reviewed values arrive here. We prefill only the safe scalar fields; the
  // human still picks the counter ledger and confirms before the form's own
  // save posts the balanced DR/CR through /api/erp/roznamcha. AI never posts.
  const intakeDraft = useIntakeDraft("roznamcha_entries");
  const [intakeApplied, setIntakeApplied] = useState(false);
  const [intakeBannerDismissed, setIntakeBannerDismissed] = useState(false);
  const intakeSuggestedParty = (intakeDraft.payload?.counterpartyName as string) || null;

  useEffect(() => {
    if (!intakeDraft.draft || intakeApplied) return;
    const p = intakeDraft.payload || {};
    if (p.finalAmount != null && p.finalAmount !== "") setCalcAmount(String(p.finalAmount));
    if (typeof p.originalCurrency === "string" && p.originalCurrency) setCurrency(String(p.originalCurrency).toUpperCase());
    if (p.exchangeRate != null && Number(p.exchangeRate) > 0) setExchangeRate(String(p.exchangeRate));
    if (typeof p.entryDate === "string" && /^\d{4}-\d{2}-\d{2}/.test(p.entryDate)) setEntryDate(p.entryDate.slice(0, 10));
    const ref = (p.billNumber || p.manualBillNumber || p.sourceReference) as string | undefined;
    if (ref) setReferenceNo(String(ref));
    const narrationBits = [
      p.counterpartyName ? `Party: ${p.counterpartyName}` : null,
      ref ? `Ref: ${ref}` : null,
      intakeDraft.draftNo ? `(from document ${intakeDraft.draftNo})` : null,
    ].filter(Boolean);
    if (narrationBits.length) setNarration((prev) => prev || narrationBits.join(" · "));
    // direction: "debit" (cash received) → Receipt = DEBIT ; "credit" (cash paid) → Payment = CREDIT
    if (p.transactionType === "debit") setPaymentMode("DEBIT");
    else if (p.transactionType === "credit") setPaymentMode("CREDIT");
    setIntakeApplied(true);
  }, [intakeDraft.draft, intakeDraft.payload, intakeDraft.draftNo, intakeApplied]);

  // Branch-wise cash summary (Total Credit / Debit / Balance / Entry count) for the
  // selected country + branch + date. Sourced from the DB function get_branch_cash_summary
  // via /api/erp/roznamcha/cash-summary so totals are accurate across ALL entries, not just
  // the recent 100 loaded into the table.
  type CashSummary = {
    totalDebit: number;
    totalCredit: number;
    balance: number;
    balanceType: string;
    entryCount: number;
  };
  const [cashSummary, setCashSummary] = useState<CashSummary | null>(null);
  const [loadingSummary, setLoadingSummary] = useState(false);

  // Daily exchange rate (buying / selling / debit / credit) for the selected country + branch
  // + date, entered in the Daily Exchange Rate module. Auto-displayed; never manually set here.
  type DailyRate = {
    found: boolean;
    buyingRate: number | null;
    sellingRate: number | null;
    creditRate: number | null;
    debitRate: number | null;
    rateDate: string | null;
    isExactDate: boolean | null;
    isBranchSpecific: boolean | null;
  };
  const [dailyRate, setDailyRate] = useState<DailyRate | null>(null);
  const [loadingDailyRate, setLoadingDailyRate] = useState(false);
  const dailyRateRequest = useRef(0);
  const [dailyRateError, setDailyRateError] = useState("");

  type SummaryOverviewBranch = {
    branchId: string;
    branchName: string;
    branchCode: string;
    localCurrency: string;
    totalCredit: number;
    totalDebit: number;
    balance: number;
    balanceRaw: number;
    balanceType: string;
    entryCount: number;
  };

  type SummaryOverviewCountry = {
    countryId: string;
    countryName: string;
    iso2: string;
    currencyCode: string;
    totalCredit: number;
    totalDebit: number;
    balance: number;
    balanceRaw: number;
    balanceType: string;
    entryCount: number;
    rates: {
      buyingRate: number | null;
      sellingRate: number | null;
      creditRate: number | null;
      debitRate: number | null;
    };
    branches: SummaryOverviewBranch[];
  };

  const [summaryOverview, setSummaryOverview] = useState<{
    isSuperAdmin: boolean;
    date: string;
    countries: SummaryOverviewCountry[];
  } | null>(null);
  const [loadingOverview, setLoadingOverview] = useState(false);
  const [expandedCountryId, setExpandedCountryId] = useState<string | null>(null);

  // Top-bar Country & Branch view filters for Super Admin / Country Admin dashboard
  const [topCountryFilter, setTopCountryFilter] = useState<string>("all");
  const [topBranchFilter, setTopBranchFilter] = useState<string>("all");

  // Connected Daily Exchange Rate module state (/api/erp/currency/daily-rates)
  const [exchangeRateSearchQuery, setExchangeRateSearchQuery] = useState("");
  const [dailyExchangeModuleRates, setDailyExchangeModuleRates] = useState<any[]>([]);
  const [dailyExchangeCountriesStatus, setDailyExchangeCountriesStatus] = useState<any[]>([]);
  const [loadingExchangeModule, setLoadingExchangeModule] = useState(false);

  // Entry table date filtering state: defaults to 1 day ("day") as required
  const [tableDateMode, setTableDateMode] = useState<"day" | "range" | "all">("day");
  const [tableDate, setTableDate] = useState(todayIso());
  const [tableFromDate, setTableFromDate] = useState(todayIso());
  const [tableToDate, setTableToDate] = useState(todayIso());

  const fetchSummaryOverview = async () => {
    try {
      setLoadingOverview(true);
      const targetDate = tableDateMode === "day" ? (tableDate || entryDate) : entryDate;
      const res = await apiGet<any>(`/api/erp/roznamcha/summary-overview?date=${targetDate}`);
      if (res && Array.isArray(res.countries)) {
        setSummaryOverview(res);
      }
    } catch (err) {
      console.error("Failed to fetch summary overview", err);
    } finally {
      setLoadingOverview(false);
    }
  };

  const fetchAllDailyExchangeRates = async (overrideDate?: string) => {
    try {
      setLoadingExchangeModule(true);
      const targetDate = overrideDate || (tableDateMode === "day" ? (tableDate || entryDate || todayIso()) : (entryDate || todayIso()));
      const res = await apiGet<any>(`/api/erp/currency/daily-rates?date=${targetDate}`);
      if (res) {
        const ratesList = Array.isArray(res)
          ? res
          : Array.isArray(res?.rates)
          ? res.rates
          : Array.isArray(res?.data?.rates)
          ? res.data.rates
          : Array.isArray(res?.data)
          ? res.data
          : [];
        const statusList = Array.isArray(res?.countriesStatus)
          ? res.countriesStatus
          : Array.isArray(res?.data?.countriesStatus)
          ? res.data.countriesStatus
          : [];
        setDailyExchangeModuleRates(ratesList);
        setDailyExchangeCountriesStatus(statusList);
      }
    } catch (err) {
      console.error("Failed to fetch daily exchange rates from module", err);
    } finally {
      setLoadingExchangeModule(false);
    }
  };

  useEffect(() => {
    fetchSummaryOverview();
    fetchAllDailyExchangeRates();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entryDate, tableDate, tableDateMode]);

  const selectedCountry = useMemo(
    () => countries.find((c) => c.id === countryId) ?? null,
    [countries, countryId]
  );

  const selectedMainBranch = useMemo(
    () => mainBranches.find((b) => b.id === countryBranchId) ?? null,
    [countryBranchId, mainBranches]
  );

  const selectedCityBranch = useMemo(
    () => cityBranches.find((b) => b.id === cityBranchId) ?? null,
    [cityBranchId, cityBranches]
  );

  const activeCountryIso = useMemo(() => {
    return ((selectedCountry as any)?.iso2 || (selectedCountry as any)?.code || "AE").toUpperCase();
  }, [selectedCountry]);

  const backdropSelection = useMemo(() => ({
    iso2: (selectedCountry as { iso2?: string } | null)?.iso2 ?? null,
    countryName: (selectedCountry as { name?: string } | null)?.name ?? null,
    cityName: (selectedCityBranch as { city_name?: string; name?: string } | null)?.city_name
      ?? (selectedCityBranch as { name?: string } | null)?.name ?? null,
    branchName: (selectedCityBranch as { branch_name?: string; name?: string } | null)?.branch_name
      ?? (selectedMainBranch as { name?: string } | null)?.name ?? null,
  }), [selectedCountry, selectedCityBranch, selectedMainBranch]);

  const liveSerials = useMemo(() => {
    const latestEntry = recentEntries[0] || null;
    const nextSeq = recentEntries.length + 1;
    const year = (entryDate || todayIso()).slice(0, 4) || "2026";
    const cIso = selectedCountry?.iso2 || (selectedCountry?.name ? (selectedCountry.name.toLowerCase().includes("emirates") || selectedCountry.name.toLowerCase().includes("uae") ? "UAE" : selectedCountry.name.slice(0, 3).toUpperCase()) : "UAE");
    const mCode = selectedMainBranch?.code || "MB";
    const cityCode = selectedCityBranch?.code || selectedMainBranch?.code || "DB";

    return {
      superAdmin: latestEntry?.super_admin_serial_number || `SA-${year}-${String(nextSeq).padStart(6, "0")}`,
      country: latestEntry?.country_transaction_serial_number || `${cIso}-${year}-${String(nextSeq).padStart(6, "0")}`,
      branch: latestEntry?.branch_transaction_serial_number || `${cityCode}-${year}-${String(nextSeq).padStart(6, "0")}`,
      mainBranch: latestEntry?.main_branch_transaction_serial || `${mCode}-${year}-${String(nextSeq).padStart(6, "0")}`,
      cityBranch: latestEntry?.city_branch_transaction_serial || `${cityCode}-${year}-${String(nextSeq).padStart(6, "0")}`,
      entrySerial: latestEntry?.entry_serial_number || latestEntry?.roznamcha_lines?.[0]?.entry_serial_number || `EN-${year}-${String(nextSeq).padStart(6, "0")}`
    };
  }, [recentEntries, entryDate, selectedCountry, selectedMainBranch, selectedCityBranch]);
  const [loadingEntries, setLoadingEntries] = useState(false);
  const [editEntryId, setEditEntryId] = useState<string | null>(null);
  const [activeRowMenuId, setActiveRowMenuId] = useState<string | null>(null);
  const [rowMenuAnchor, setRowMenuAnchor] = useState<HTMLElement | null>(null);
  // EX Rate column: "÷ rate" (local ÷ rate = USD) or "× 1/rate"; display only, nothing saved.
  const [rateView, setRateView] = useState<"div" | "mul">("div");
  useEffect(() => {
    if (!activeRowMenuId) return;
    const close = (e: MouseEvent) => {
      const el = e.target as HTMLElement | null;
      if (el?.closest?.('[data-testid="roz-row-menu"]') || (rowMenuAnchor && rowMenuAnchor.contains(el as Node))) return;
      setActiveRowMenuId(null);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [activeRowMenuId, rowMenuAnchor]);
  const [viewEntry, setViewEntry] = useState<any>(null);
  const [ledgerRefreshCount, setLedgerRefreshCount] = useState(0);
  const [showPaymentWorkReport, setShowPaymentWorkReport] = useState(false);
  const [showNewRoznamchaEntryCard, setShowNewRoznamchaEntryCard] = useState(true);
  const [mounted, setMounted] = useState(false);
  const entryTypeDropdownRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    setMounted(true);
    const handleOutside = (e: MouseEvent) => {
      if (entryTypeDropdownRef.current && !entryTypeDropdownRef.current.contains(e.target as Node)) {
        setEntryTypeDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);
  const [registerType, setRegisterType] = useState("Cash Register");
  const [registerNumber, setRegisterNumber] = useState("000134");
  const [entryTypeSelection, setEntryTypeSelection] = useState("Cash");
  const [entryTypeDropdownOpen, setEntryTypeDropdownOpen] = useState(false);
  // Paper book the reference number belongs to (Roznamcha / Cash / Bank book): written into the remarks only.
  const [categoryType, setCategoryType] = useState("Roznamcha Book");
  const [entryClock, setEntryClock] = useState("");
  const [partyDialCode, setPartyDialCode] = useState("+971");
  const [accountDropdownOpen, setAccountDropdownOpen] = useState(false);
  const [accountSearchQuery, setAccountSearchQuery] = useState("");
  const [transferDestScope, setTransferDestScope] = useState<"same_branch" | "other_branch">("same_branch");
  const [destCountryId, setDestCountryId] = useState<string>("");
  const [destMainBranchId, setDestMainBranchId] = useState<string>("");
  const [destCityBranchId, setDestCityBranchId] = useState<string>("");
  const [destAccountId, setDestAccountId] = useState<string>("");

  const [destMainBranches, setDestMainBranches] = useState<CountryBranchRow[]>([]);
  const [destCityBranches, setDestCityBranches] = useState<CityBranchRow[]>([]);
  const [destAccounts, setDestAccounts] = useState<any[]>([]);
  const [loadingDestBranches, setLoadingDestBranches] = useState(false);
  const [loadingDestAccounts, setLoadingDestAccounts] = useState(false);

  useEffect(() => {
    if (!destCountryId) {
      setDestMainBranches([]);
      setDestCityBranches([]);
      setDestAccounts([]);
      return;
    }
    let cancelled = false;
    setLoadingDestBranches(true);
    fetch(`/api/branch-management/country-branches?countryId=${encodeURIComponent(destCountryId)}`)
      .then((r) => r.json())
      .then((res) => {
        if (cancelled) return;
        const list = Array.isArray(res?.countryBranches) ? res.countryBranches : [];
        setDestMainBranches(list);
        if (list.length > 0 && (!destMainBranchId || !list.some((b: any) => b.id === destMainBranchId))) {
          setDestMainBranchId(list[0].id);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoadingDestBranches(false);
      });
    return () => { cancelled = true; };
  }, [destCountryId]);

  useEffect(() => {
    if (!destCountryId || !destMainBranchId) {
      setDestCityBranches([]);
      return;
    }
    let cancelled = false;
    fetch(`/api/branch-management/city-branches?countryId=${encodeURIComponent(destCountryId)}&countryBranchId=${encodeURIComponent(destMainBranchId)}`)
      .then((r) => r.json())
      .then((res) => {
        if (cancelled) return;
        const list = Array.isArray(res?.cityBranches) ? res.cityBranches : [];
        setDestCityBranches(list);
        if (list.length > 0 && (!destCityBranchId || !list.some((b: any) => b.id === destCityBranchId))) {
          setDestCityBranchId(list[0].id);
        }
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [destCountryId, destMainBranchId]);

  useEffect(() => {
    if (!destCountryId) return;
    let cancelled = false;
    setLoadingDestAccounts(true);
    listLedgerReportLedgers({
      reportScope: "branch",
      countryId: destCountryId,
      countryBranchId: destMainBranchId || null,
      cityBranchId: destCityBranchId || null,
      limit: 500,
    })
      .then((res) => {
        if (cancelled) return;
        const list = Array.isArray(res?.ledgers) ? res.ledgers : [];
        setDestAccounts(list);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoadingDestAccounts(false);
      });
    return () => { cancelled = true; };
  }, [destCountryId, destMainBranchId, destCityBranchId]);



  // Serial Numbers states
  const [serialRoleFilter, setSerialRoleFilter] = useState("Super Admin");
  const [showSerialsDropdown, setShowSerialsDropdown] = useState(false);

  // Roznamcha Bank & Transfer Mode Master connected directly to DB tables (public.banks, public.transfer_modes)

  // Daily Cash Position states
  const [cashPositionRoleFilter, setCashPositionRoleFilter] = useState("Super Admin");
  const [cashPositionCountryFilter, setCashPositionCountryFilter] = useState("all");
  const [cashPositionsList] = useState<any[]>([]);

  const isSuperAdmin = session?.scopes?.isSuperAdmin ?? false;

  const assignedCountryCurrency = useMemo(() => {
    const cid = countryId || session?.scopes?.countryIds?.[0] || (session?.scopes as any)?.summary?.branchCountryId;
    const c = countries.find((x) => x.id === cid);
    return c?.currency_code || null;
  }, [countryId, session, countries]);

  const branchCurrency =
    selectedCityBranch?.local_currency ||
    selectedMainBranch?.local_currency ||
    selectedCountry?.currency_code ||
    assignedCountryCurrency ||
    (selectedCountry?.iso2 === "PK" || (countries.find((c) => c.id === countryId)?.iso2 === "PK") ? "PKR" : "AED");


  const userRoleLevel: "operator" | "branch" | "country" | "super_admin" = useMemo(() => {
    if (isSuperAdmin || session?.scopes?.isSuperAdmin) return "super_admin";
    const roles = session?.roles || [];
    if (roles.includes("country_admin") || (session?.scopes?.countryIds && session.scopes.countryIds.length > 0 && (!session.scopes.countryBranchIds || session.scopes.countryBranchIds.length === 0))) {
      return "country";
    }
    if (roles.includes("branch_admin") || roles.includes("manager") || (session?.scopes?.countryBranchIds && session.scopes.countryBranchIds.length > 0)) {
      return "branch";
    }
    return "operator";
  }, [isSuperAdmin, session]);

  const isCountryAdmin = useMemo(() => {
    if (isSuperAdmin) return false;
    return Boolean(
      session?.roles?.includes("country_admin") ||
      userRoleLevel === "country" ||
      (!session?.scopes?.isSuperAdmin && session?.scopes?.countryIds && session.scopes.countryIds.length > 0 && (!session.scopes.countryBranchIds || session.scopes.countryBranchIds.length === 0))
    );
  }, [isSuperAdmin, session, userRoleLevel]);

  const canViewUsd = useMemo(() => mayViewUsd(session), [session]);

  const userRoleLabel = useMemo(() => {
    if (session?.scopes?.isSuperAdmin) return tr("cj.roleSuperAdmin", "Super Admin");
    const primaryRole = session?.roles?.[0] || "";
    if (primaryRole === "country_admin") return tr("cj.roleCountryAdmin", "Country Admin");
    if (primaryRole === "city_branch_admin" || primaryRole === "branch_admin" || primaryRole === "main_branch_admin") {
      return tr("cj.roleBranchAdmin", "Branch Admin");
    }
    if (primaryRole) {
      return translateHeader(lang, primaryRole.replace(/_/g, " ").replace(/\b\w/g, (l) => l.toUpperCase()));
    }
    return tr("role.staff_user", "Staff User");
  }, [session, tr, lang]);

  const currentSerialDisplay = useMemo(() => {
    if (isSuperAdmin) {
      return savedSerials?.superAdmin || liveSerials.superAdmin;
    }
    if (isCountryAdmin) {
      return savedSerials?.country || liveSerials.country;
    }
    if (userRoleLevel === "branch" || session?.roles?.includes("city_branch_admin") || session?.roles?.includes("main_branch_admin")) {
      return (savedSerials as any)?.cityBranch || liveSerials.cityBranch || savedSerials?.branch || liveSerials.branch;
    }
    return (savedSerials as any)?.entrySerial || liveSerials.entrySerial || (savedSerials as any)?.cityBranch || liveSerials.cityBranch;
  }, [isSuperAdmin, isCountryAdmin, userRoleLevel, session, savedSerials, liveSerials]);

  const canCrossBranchLookup = useMemo(() => {
    if (isSuperAdmin) return true;
    const roles = session?.roles || [];
    return roles.some((r) => ["country_admin", "main_branch_admin", "city_branch_admin", "accountant", "cashier"].includes(r));
  }, [isSuperAdmin, session]);

  // Debounced search for same-country cross-branch recipient
  useEffect(() => {
    if (accountSearchMode !== "cross_branch") return;
    const q = crossBranchQuery.trim();
    if (q.length < 2) {
      setCrossBranchResults([]);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        setLoadingCrossBranch(true);
        const params = new URLSearchParams({ q });
        if (countryId) params.set("countryId", countryId);
        const res = await apiGet<{ ok: boolean; accounts: any[] }>(`/api/erp/accounts/cross-branch-lookup?${params.toString()}`);
        if (!cancelled) {
          setCrossBranchResults(res?.accounts || []);
          setCrossBranchDropdownOpen(true);
        }
      } catch (err) {
        console.error("Failed cross-branch account lookup", err);
        if (!cancelled) setCrossBranchResults([]);
      } finally {
        if (!cancelled) setLoadingCrossBranch(false);
      }
    }, 300);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [crossBranchQuery, accountSearchMode, countryId]);

  function handleSelectCrossBranchAccount(acc: (typeof crossBranchResults)[0]) {
    setSelectedCrossBranchAccount(acc);
    setCounterLedgerId(acc.ledgerId);
    setAccountNoInput(acc.accountNumber || acc.code);
    setAccountLookupError(null);
    setCrossBranchDropdownOpen(false);

    // Provide synthetic ledger row for payment calculation without touching originating countryBranchId / cityBranchId
    const syntheticLedger: LedgerLookupRow = {
      accountId: acc.id,
      ledgerId: acc.ledgerId,
      accountName: acc.name || acc.customerName,
      accountCode: acc.code || acc.accountNumber,
      customerNumber: acc.accountNumber,
      ledgerName: acc.name,
      ledgerCode: acc.code,
      ledgerCurrency: acc.currency || branchCurrency,
      countryBranchName: acc.owningBranchName,
      cityBranchName: acc.owningBranchName,
      cityName: acc.cityName,
      countryId: countryId,
      scope: "branch",
      currentBalance: 0,
      debitTotal: 0,
      creditTotal: 0,
      normalBalance: "debit",
      countryName: selectedCountry?.name || "",
      countryBranchId: countryBranchId,
      cityBranchId: cityBranchId || "",
    } as unknown as LedgerLookupRow;
    setSelectedLookupLedger(syntheticLedger);
    const nextCur = (acc.currency || branchCurrency).trim();
    if (nextCur.length === 3) setCurrency(nextCur.toUpperCase());
    setRoznamchaBookType((current) => current || "branch_payment_voucher");
  }

  const recentEntriesSummary = useMemo(() => {
    let totalCredit = 0;
    let totalDebit = 0;

    recentEntries.forEach(row => {
      const firstLine = row.roznamcha_lines?.[0];
      const debitVal = Number(firstLine?.debit || 0);
      const creditVal = Number(firstLine?.credit || 0);

      if (debitVal > 0) totalDebit += debitVal;
      else if (creditVal > 0) totalCredit += creditVal;
    });

    const balance = Math.abs(totalCredit - totalDebit);
    const balanceType = totalCredit > totalDebit ? "Cr" : (totalDebit > totalCredit ? "Dr" : "-");

    return {
      count: recentEntries.length,
      totalCredit,
      totalDebit,
      balance,
      balanceType
    };
  }, [recentEntries]);

  // Compact top-bar search — client-side filter over the already-loaded entries
  // (no new API call), matching against whatever's already visible in the table.
  // Top-bar search + Filters dialog, over the rows the scoped API already returned (pure helpers: features/roznamcha/lib/journal-view.ts)
  const filteredRecentEntries = useMemo(
    () => filterJournalEntries(recentEntries, tableSearchQuery, journalFilters),
    [recentEntries, tableSearchQuery, journalFilters]
  );

  // Options for the Filters dialog come from the rows already loaded for this scope (never a fixed list).
  const journalFilterChoices = useMemo(() => journalFilterOptions(recentEntries), [recentEntries]);

  // Active countries & exchange rates connected to the Daily Exchange Rate module (/api/erp/currency/daily-rates)
  const activeExchangeRatesList = useMemo(() => {
    const targetDate = tableDateMode === "day" ? (tableDate || entryDate || todayIso()) : (entryDate || todayIso());
    const userCountryIds = session?.scopes?.countryIds || [];

    // Country Admin and Branch Admin only see their assigned countries; Super Admin sees all active countries
    const scopedCountries = (isSuperAdmin || userCountryIds.length === 0)
      ? countries
      : countries.filter((c) => userCountryIds.includes(c.id));

    const list = scopedCountries.map((c) => {
      const code = (c.currency_code || "AED").toUpperCase();
      const isUsd = code === "USD";

      // Base currency USD is always 1.0000 and Approved
      if (isUsd) {
        return {
          countryId: c.id,
          countryName: c.name,
          iso2: (c as any).iso2 || c.name.slice(0, 2).toUpperCase(),
          currencyCode: "USD",
          currencyFullName: CURRENCY_FULL_NAMES["USD"] || "US Dollar",
          rate: 1.0,
          creditRate: 1.0,
          debitRate: 1.0,
          rateDate: targetDate,
          status: "APPROVED" as const,
          statusLabel: "Approved",
          rateTime: null,
          enteredBy: null,
        };
      }

      // Check exact matching record for targetDate in dailyExchangeCountriesStatus
      const statusEntry = dailyExchangeCountriesStatus.find(
        (cs) => cs.countryId === c.id && cs.rateDate === targetDate && cs.status === "APPROVED"
      );

      // Check exact matching record for targetDate in dailyExchangeModuleRates
      // STRICT: Must match targetDate, never silently substitute an older rate
      const exactRow = dailyExchangeModuleRates.find(
        (r) => r.country_id === c.id && r.rate_date === targetDate && !r.superseded_at
      );

      const creditRate = exactRow?.credit_rate ?? exactRow?.selling_rate ?? statusEntry?.creditRate ?? null;
      const debitRate = exactRow?.debit_rate ?? exactRow?.buying_rate ?? statusEntry?.debitRate ?? null;
      const rateVal = creditRate ?? debitRate ?? null;
      const isApproved = rateVal != null && Number(rateVal) > 0;

      return {
        countryId: c.id,
        countryName: c.name,
        iso2: (c as any).iso2 || c.name.slice(0, 2).toUpperCase(),
        currencyCode: code,
        currencyFullName: CURRENCY_FULL_NAMES[code] || code,
        rate: isApproved ? Number(rateVal) : null,
        creditRate: creditRate != null ? Number(creditRate) : null,
        debitRate: debitRate != null ? Number(debitRate) : null,
        rateDate: targetDate,
        status: isApproved ? ("APPROVED" as const) : ("PENDING_MISSING" as const),
        statusLabel: isApproved ? "Approved" : "Rate Not Entered",
        rateTime: exactRow?.rate_time ?? statusEntry?.rateTime ?? null,
        enteredBy: exactRow?.user_name ?? statusEntry?.enteredBy ?? null,
      };
    });

    const q = exchangeRateSearchQuery.trim().toLowerCase();
    if (!q) return list;
    return list.filter((it) =>
      it.countryName.toLowerCase().includes(q) ||
      it.iso2.toLowerCase().includes(q) ||
      it.currencyCode.toLowerCase().includes(q) ||
      it.currencyFullName.toLowerCase().includes(q)
    );
  }, [countries, isSuperAdmin, session, dailyExchangeCountriesStatus, dailyExchangeModuleRates, entryDate, tableDate, tableDateMode, exchangeRateSearchQuery]);

  // Fast currency -> rate map from Daily Exchange Rate module
  const currencyRateLookup = useMemo(() => {
    const m: Record<string, number> = { USD: 1 };
    for (const r of dailyExchangeModuleRates) {
      const cur = String(r.currency_code || r.countries?.currency_code || "").toUpperCase();
      const val = Number(r.credit_rate ?? r.debit_rate ?? r.selling_rate ?? r.buying_rate ?? 0);
      if (cur && val > 0 && !m[cur]) m[cur] = val;
    }
    for (const sc of summaryOverview?.countries || []) {
      const cur = String(sc.currencyCode || "").toUpperCase();
      const val = Number(sc.rates?.creditRate ?? sc.rates?.debitRate ?? sc.rates?.buyingRate ?? sc.rates?.sellingRate ?? 0);
      if (cur && val > 0 && !m[cur]) m[cur] = val;
    }
    return m;
  }, [dailyExchangeModuleRates, summaryOverview]);

  // "Amount & Payment" card: plain sums of the same USD figures the table's USD Credit / USD Debit columns display.
  const journalSummary = useMemo(() => summarizeJournalUsd(filteredRecentEntries), [filteredRecentEntries]);

  // Primary display lines helper: excludes internal auto-generated "Offset - Source Cash/Bank" duplicate leg
  const getDisplayLinesForEntry = (row: any): any[] => {
    const lines: any[] = row?.roznamcha_lines || [];
    if (lines.length <= 1) return lines;
    const nonOffset = lines.filter((l) => !String(l?.description || "").startsWith("Offset - Source Cash/Bank"));
    return nonOffset.length > 0 ? nonOffset : [lines[0]];
  };

  // USD Position card totals (Total Credit, Total Debit, Net Balance in one USD card)
  const usdCardPosition = useMemo(() => {
    let credit = 0;
    let debit = 0;
    for (const row of filteredRecentEntries) {
      const lines = getDisplayLinesForEntry(row);
      for (const line of lines) {
        const c = Number(line.credit || 0);
        const d = Number(line.debit || 0);
        const cur = String(line.currency || row.countries?.currency_code || branchCurrency || "AED").toUpperCase();
        const rate = Number(line.exchange_rate ?? line.usd_rate ?? row.exchange_rate ?? currencyRateLookup[cur] ?? 0);
        if (c > 0) {
          const usd = line.usd_amount != null && Number(line.usd_amount) > 0
            ? Number(line.usd_amount)
            : cur === "USD"
            ? c
            : rate > 0
            ? c / rate
            : 0;
          credit += usd;
        }
        if (d > 0) {
          const usd = line.usd_amount != null && Number(line.usd_amount) > 0
            ? Number(line.usd_amount)
            : cur === "USD"
            ? d
            : rate > 0
            ? d / rate
            : 0;
          debit += usd;
        }
      }
    }
    return {
      credit,
      debit,
      balance: credit - debit,
    };
  }, [filteredRecentEntries, currencyRateLookup, branchCurrency]);

  // Country Position (Own Currency) rows — each country in its own currency, without extra combined total
  const countryPositionRows = useMemo(() => {
    const ovCountries = summaryOverview?.countries || [];
    // Compute non-offset per-country totals from loaded entries if available, falling back to summaryOverview
    const entryStatsByCountry = new Map<string, { credit: number; debit: number; count: number }>();
    for (const row of recentEntries) {
      const cid = row.country_id || "";
      if (!cid) continue;
      const curStats = entryStatsByCountry.get(cid) || { credit: 0, debit: 0, count: 0 };
      curStats.count += 1;
      for (const line of getDisplayLinesForEntry(row)) {
        curStats.credit += Number(line.credit || 0);
        curStats.debit += Number(line.debit || 0);
      }
      entryStatsByCountry.set(cid, curStats);
    }

    const baseList = ovCountries.length > 0
      ? ovCountries.map((c) => {
          const fromEntries = entryStatsByCountry.get(c.countryId);
          // If summaryOverview had equal credit/debit due to double-entry offset legs, prefer primary entry stats
          const useEntryStats = fromEntries && (c.totalCredit === c.totalDebit && fromEntries.credit !== fromEntries.debit);
          const credit = useEntryStats ? fromEntries.credit : c.totalCredit;
          const debit = useEntryStats ? fromEntries.debit : c.totalDebit;
          const net = credit - debit;
          return {
            ...c,
            totalCredit: credit,
            totalDebit: debit,
            balance: Math.abs(net),
            balanceRaw: net,
            balanceType: net > 0 ? "Cr" : net < 0 ? "Dr" : "-",
          };
        })
      : countries.map((c) => {
          const st = entryStatsByCountry.get(c.id) || { credit: 0, debit: 0, count: 0 };
          const net = st.credit - st.debit;
          return {
            countryId: c.id,
            countryName: c.name,
            iso2: (c as any).iso2 || c.name.slice(0, 2).toUpperCase(),
            currencyCode: c.currency_code || "AED",
            totalCredit: st.credit,
            totalDebit: st.debit,
            balance: Math.abs(net),
            balanceRaw: net,
            balanceType: net > 0 ? "Cr" : net < 0 ? "Dr" : "-",
            entryCount: st.count,
            rates: { buyingRate: null, sellingRate: null, creditRate: null, debitRate: null },
            branches: [],
          };
        });

    if (topCountryFilter !== "all") {
      return baseList.filter((c) => c.countryId === topCountryFilter || c.iso2?.toLowerCase() === topCountryFilter.toLowerCase());
    }
    return baseList;
  }, [summaryOverview, recentEntries, countries, topCountryFilter]);

  // All available branches for the top-bar "All Branches" dropdown
  const allFilterBranches = useMemo(() => {
    const ovCountries = summaryOverview?.countries || [];
    const filteredC = topCountryFilter === "all"
      ? ovCountries
      : ovCountries.filter((c) => c.countryId === topCountryFilter);
    const list: Array<{ id: string; name: string; code: string; countryId: string; countryName: string }> = [];
    for (const c of filteredC) {
      for (const b of c.branches || []) {
        list.push({
          id: b.branchId,
          name: b.branchName,
          code: b.branchCode,
          countryId: c.countryId,
          countryName: c.countryName,
        });
      }
    }
    if (list.length === 0) {
      for (const b of cityBranches) {
        list.push({
          id: b.id,
          name: b.name,
          code: b.code,
          countryId: b.country_id,
          countryName: selectedCountry?.name || "",
        });
      }
    }
    return list;
  }, [summaryOverview, topCountryFilter, cityBranches, selectedCountry]);

  // The table prints one row per posted line, so paging runs over the entries that actually carry lines.
  const journalRowEntries = useMemo(() => entriesWithLines(filteredRecentEntries), [filteredRecentEntries]);
  const journalPaged = useMemo(() => pageSlice(journalRowEntries, journalPage, journalPageSize), [journalRowEntries, journalPage, journalPageSize]);
  const journalPageSafe = journalPaged.page;
  const pagedRecentEntries = journalPaged.rows;

  const [showRoznamcha, setShowRoznamcha] = useState(false);
  const [roznamchaType, setRoznamchaType] = useState("Cash Book No.");
  const [roznamchaBook, setRoznamchaBook] = useState("CB-001 - Main Cash Book");
  const [roznamchaNumber, setRoznamchaNumber] = useState("000123");


  // Back to the first page whenever the visible set changes (search, filters, date scope, page size).
  useEffect(() => {
    setJournalPage(1);
  }, [tableSearchQuery, journalFilters, tableDateMode, tableDate, tableFromDate, tableToDate, journalPageSize]);

  const shiftTableDay = (delta: number) => {
    const base = tableDate || entryDate || todayIso();
    const parts = base.split("-").map(Number);
    const d = new Date(parts[0], parts[1] - 1, parts[2]);
    d.setDate(d.getDate() + delta);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    const nextStr = `${yyyy}-${mm}-${dd}`;
    setTableDate(nextStr);
    setEntryDate(nextStr);
  };

  /** The one Roznamcha date control (calendar, Previous / Next day, Today, Day | From – To), used in the header and in the Serial & Date card. */
  const renderDateNav = () => (
    <RoznamchaDateNav
      lang={lang}
      mode={tableDateMode}
      day={tableDate || entryDate}
      from={tableFromDate}
      to={tableToDate}
      onDay={(iso) => { setTableDateMode("day"); setTableDate(iso); setEntryDate(iso); }}
      onRange={(f, t2) => { setTableFromDate(f); setTableToDate(t2); }}
      onMode={(m) => {
        setTableDateMode(m);
        if (m === "day") { const d = tableDate || entryDate || todayIso(); setTableDate(d); setEntryDate(d); }
        else if (!tableFromDate || !tableToDate) { const d = tableDate || entryDate || todayIso(); setTableFromDate(d); setTableToDate(d); }
      }}
    />
  );

  const setTableDatePreset = (preset: "today" | "yesterday" | "this_week" | "this_month" | "last_30_days") => {
    const now = new Date();
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, "0");
    const dd = String(now.getDate()).padStart(2, "0");
    const todayStr = `${yyyy}-${mm}-${dd}`;

    if (preset === "today") {
      setTableDateMode("day");
      setTableDate(todayStr);
      setEntryDate(todayStr);
    } else if (preset === "yesterday") {
      const y = new Date(now);
      y.setDate(y.getDate() - 1);
      const yStr = `${y.getFullYear()}-${String(y.getMonth() + 1).padStart(2, "0")}-${String(y.getDate()).padStart(2, "0")}`;
      setTableDateMode("day");
      setTableDate(yStr);
      setEntryDate(yStr);
    } else if (preset === "this_week") {
      const startOfWeek = new Date(now);
      startOfWeek.setDate(now.getDate() - now.getDay());
      const startStr = `${startOfWeek.getFullYear()}-${String(startOfWeek.getMonth() + 1).padStart(2, "0")}-${String(startOfWeek.getDate()).padStart(2, "0")}`;
      setTableDateMode("range");
      setTableFromDate(startStr);
      setTableToDate(todayStr);
    } else if (preset === "this_month") {
      const startStr = `${yyyy}-${mm}-01`;
      setTableDateMode("range");
      setTableFromDate(startStr);
      setTableToDate(todayStr);
    } else if (preset === "last_30_days") {
      const start30 = new Date(now);
      start30.setDate(now.getDate() - 30);
      const startStr = `${start30.getFullYear()}-${String(start30.getMonth() + 1).padStart(2, "0")}-${String(start30.getDate()).padStart(2, "0")}`;
      setTableDateMode("range");
      setTableFromDate(startStr);
      setTableToDate(todayStr);
    }
  };

  useEffect(() => {
    setLoginTimeText(new Date().toLocaleString());
  }, []);

  const fetchRecentEntries = async () => {
    try {
      setLoadingEntries(true);
      const params = new URLSearchParams({ limit: "500" });
      params.set("language", lang);
      const effectiveFilterCountry = isSuperAdmin
        ? (topCountryFilter !== "all" ? topCountryFilter : "")
        : countryId;
      const effectiveFilterCityBranch = (isSuperAdmin || isCountryAdmin)
        ? (topBranchFilter !== "all" ? topBranchFilter : "")
        : cityBranchId;

      if (effectiveFilterCountry) params.set("countryId", effectiveFilterCountry);
      if (!isSuperAdmin && !isCountryAdmin && countryBranchId) params.set("countryBranchId", countryBranchId);
      if (effectiveFilterCityBranch) params.set("cityBranchId", effectiveFilterCityBranch);

      // Apply 1-day (default) or date-range filtering as requested
      if (tableDateMode === "day") {
        const targetDate = tableDate || entryDate || todayIso();
        params.set("fromDate", targetDate);
        params.set("toDate", targetDate);
      } else if (tableDateMode === "range") {
        if (tableFromDate) params.set("fromDate", tableFromDate);
        if (tableToDate) params.set("toDate", tableToDate);
      }
      // "all" mode does not set fromDate/toDate

      const res = await apiGet<{ entries: any[] }>(`/api/erp/roznamcha?${params.toString()}`);
      setRecentEntries(res.entries || []);
    } catch (err) {
      console.error("Failed to fetch recent entries", err);
    } finally {
      setLoadingEntries(false);
    }
  };

  const fetchCashSummary = async () => {
    if (!countryId) {
      setCashSummary(null);
      return;
    }
    try {
      setLoadingSummary(true);
      const params = new URLSearchParams({ countryId });
      if (countryBranchId) params.set("countryBranchId", countryBranchId);
      const effectiveDate = tableDateMode === "day" ? (tableDate || entryDate) : entryDate;
      if (effectiveDate) params.set("date", effectiveDate);
      const res = await apiGet<CashSummary>(`/api/erp/roznamcha/cash-summary?${params.toString()}`);
      setCashSummary(res);
    } catch (err) {
      console.error("Failed to fetch cash summary", err);
      setCashSummary(null);
    } finally {
      setLoadingSummary(false);
    }
  };

  const fetchDailyRate = async () => {
    const requestId = ++dailyRateRequest.current;
    if (!countryId) {
      setLoadingDailyRate(false); setExchangeRate(""); setDailyRateError("");
      setDailyRate(null);
      setDailyUsdRates(null);
      return;
    }
    try {
      setLoadingDailyRate(true);
      setDailyRate(null); setDailyUsdRates(null); setDailyRateError("");
      // The entry rate is applied by the currency rate effect below (isLocalCurrency block).
      const params = new URLSearchParams({ countryId, currency: currency.trim().toUpperCase() });
      if (cityBranchId) params.set("cityBranchId", cityBranchId);
      if (countryBranchId) params.set("countryBranchId", countryBranchId);
      const effectiveDate = entryDate || todayIso();
      if (effectiveDate) params.set("date", effectiveDate);
      const res = await apiGet<DailyRate>(`/api/erp/currency/daily-rate?${params.toString()}`);
      if (requestId !== dailyRateRequest.current) return;
      setDailyRate(res);
      if (res && res.found) {
        setDailyUsdRates({
          buyingRate: res.buyingRate ?? undefined,
          sellingRate: res.sellingRate ?? undefined,
          creditRate: res.creditRate ?? undefined,
          debitRate: res.debitRate ?? undefined,
        });
      } else {
        setDailyUsdRates(null);
      }
    } catch (err) {
      if (requestId !== dailyRateRequest.current) return;
      console.error("Failed to fetch daily rate", err);
      setDailyRateError(err instanceof Error ? err.message : "");
      setDailyRate(null);
      setDailyUsdRates(null);
    } finally {
      if (requestId === dailyRateRequest.current) setLoadingDailyRate(false);
    }
  };

  const normalizedCurrency = currency.trim().toUpperCase();

  useEffect(() => {
    const refresh = () => { void fetchDailyRate(); };
    const visible = () => { if (document.visibilityState === "visible") refresh(); };
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", visible);
    return () => {
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", visible);
    };
    // Refresh the approved rate after returning from the existing Daily Exchange Rate page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [countryId, countryBranchId, cityBranchId, entryDate, currency]);

  // Entry rate: see the isLocalCurrency block below.

  useEffect(() => {
    fetchRecentEntries();
    fetchCashSummary();
    fetchDailyRate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [countryId, countryBranchId, cityBranchId, topCountryFilter, topBranchFilter, isSuperAdmin, isCountryAdmin, tableDateMode, tableDate, tableFromDate, tableToDate, entryDate, currency]);

  const ledgerRowsWithAccount = useMemo(
    () => ledgers.filter((row) => Boolean(row.accountId && row.ledgerId)),
    [ledgers]
  );
  const cashBankLedgerRows = useMemo(
    () =>
      ledgerRowsWithAccount.filter((row) => {
        const text = [
          row.ledgerName,
          row.ledgerCode,
          row.accountName,
          row.accountCode,
          row.accountKind,
          row.scope
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        return text.includes("cash") || text.includes("bank");
      }),
    [ledgerRowsWithAccount]
  );

  const cashBankLedgerOptions = useMemo(
    () => cashBankLedgerRows.map(toLedgerOption),
    [cashBankLedgerRows]
  );

  const selectedCashLedger = useMemo(
    () => {
      // Exclude the selected counterparty ledger from cash/bank selection to prevent duplicate ledger posting
      const validRows = ledgerRowsWithAccount.filter((row) => row.ledgerId !== counterLedgerId);

      const match = validRows.find((row) => row.ledgerId === cashLedgerId);
      if (match) return match;

      // Fallback: pick the first "cash" or "bank" ledger
      const cashFallback = validRows.find((r) => {
        const txt = [r.ledgerName, r.accountName].filter(Boolean).join(" ").toLowerCase();
        return txt.includes("cash") || txt.includes("bank");
      });
      if (cashFallback) return cashFallback;

      return null;
    },
    [ledgerRowsWithAccount, cashLedgerId, counterLedgerId]
  );

  const selectedCounterLedger = useMemo(() => {
    if (selectedLookupLedger?.ledgerId === counterLedgerId) return selectedLookupLedger;
    const match = ledgers.find((row) => row.ledgerId === counterLedgerId);
    if (match) return match;
    return ledgerRowsWithAccount.find((row) => row.ledgerId === counterLedgerId) ?? null;
  }, [ledgers, ledgerRowsWithAccount, counterLedgerId, selectedLookupLedger]);

  const isSamePostingLedger = Boolean(
    selectedCashLedger?.ledgerId &&
      selectedCounterLedger?.ledgerId &&
      selectedCashLedger.ledgerId === selectedCounterLedger.ledgerId
  );

  const cashBalanceText = useMemo(() => {
    if (!selectedCashLedger) return "—";
    const bal = selectedCashLedger.currentBalance ?? 0;
    const isCreditNormal = selectedCashLedger.normalBalance === "credit";
    let isDebit = bal >= 0;
    if (isCreditNormal) {
      isDebit = bal < 0;
    }
    const label = isDebit ? t(lang, "roz.balance_dr_banam", "Dr (Banam)") : t(lang, "roz.balance_cr_jama", "Cr (Jama)");
    return `${fmtAmount(Math.abs(bal))} ${selectedCashLedger.ledgerCurrency || branchCurrency} ${label}`;
  }, [selectedCashLedger, branchCurrency]);

  const targetAccountCurrency =
    selectedCounterLedger?.ledgerCurrency ||
    branchCurrency;

  const allowedCurrencies = useMemo(() => {
    const list = [
      branchCurrency,
      targetAccountCurrency,
      "USD",
      "AED", "PKR", "AFN", "INR", "IRR"
    ]
      .map((v) => (v ?? "").toString().trim().toUpperCase())
      .filter(Boolean);
    return new Set(list);
  }, [branchCurrency, targetAccountCurrency, canViewUsd]);

  const isLocalCurrency = normalizedCurrency === targetAccountCurrency.toUpperCase();

  // The entry currency decides the operation. A foreign quantity (USD) posted to a local-currency account is
  // multiplied by the rate (USD x rate = local). A local quantity posted to a foreign-currency account is divided
  // by the rate (local / rate = foreign). Same-currency entries carry no rate.
  const derivedCalcOp: "mul" | "div" =
    targetAccountCurrency.trim().toUpperCase() !== branchCurrency.trim().toUpperCase() &&
    normalizedCurrency === branchCurrency.trim().toUpperCase()
      ? "div"
      : "mul";
  const calcOp: "mul" | "div" = calcOpOverride ?? derivedCalcOp;

  // A base-currency entry needs no exchange rate at all. USD is converted with the country's approved daily
  // rate (units of the local currency per 1 USD, DR or CR side as the entry is). Any other foreign currency has
  // no approved rate in the Daily Exchange Rate module, so its rate is typed inline for this entry (manual).
  const approvedRateForEntry = !isLocalCurrency && normalizedCurrency === "USD" && Boolean(dailyRate?.found);
  const approvedRateValue = dailyRate?.found ? cashDirectionRate(dailyRate, paymentMode) : null;
  const lastRateCurrencyRef = useRef("");
  useEffect(() => {
    if (!normalizedCurrency) return;
    // While the Daily Exchange Rate is being re-read, keep the current rate and source (no flip to "manual" mid-fetch).
    if (!isLocalCurrency && loadingDailyRate) return;
    const currencyChanged = lastRateCurrencyRef.current !== normalizedCurrency;
    lastRateCurrencyRef.current = normalizedCurrency;
    if (isLocalCurrency) {
      setExchangeRate("1");
      setExchangeRateSource("base");
      setExchangeRateEffectiveAt(null);
      return;
    }
    if (normalizedCurrency === "USD" && dailyRate?.found) {
      setExchangeRate(approvedRateValue ? String(approvedRateValue) : "");
      setExchangeRateSource("approved");
      setExchangeRateEffectiveAt(dailyRate.rateDate ?? null);
      return;
    }
    // No approved rate for this currency on the entry date: keep the rate typed for this entry.
    if (currencyChanged) setExchangeRate("");
    setExchangeRateSource("manual");
    setExchangeRateEffectiveAt(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [normalizedCurrency, isLocalCurrency, loadingDailyRate, paymentMode, dailyRate?.found, dailyRate?.debitRate, dailyRate?.creditRate, dailyRate?.rateDate]);

  // Switching the entry currency keeps the same money: the account-currency amount is re-expressed as the
  // quantity of the new currency at the approved USD rate (or kept as the local amount when switching back).
  function changeEntryCurrency(nextRaw: string) {
    const nextCurrency = String(nextRaw || "").trim().toUpperCase();
    const localAmountNow = calcFinal;
    const nextIsLocal = nextCurrency === targetAccountCurrency.trim().toUpperCase();
    setCurrency(nextCurrency);
    setCalcOpOverride(null);
    if (localAmountNow === null || !(localAmountNow > 0)) return;
    if (nextIsLocal) {
      setCalcAmount(String(Math.round(localAmountNow * 100) / 100));
      return;
    }
    if (nextCurrency === "USD" && approvedRateValue && approvedRateValue > 0) {
      setCalcAmount(String(Math.round((localAmountNow / approvedRateValue) * 10000) / 10000));
      return;
    }
    setCalcAmount("");
  }

  const showCalcPanel =
    Boolean(currency) &&
    ["USD", "AED", "AFN", "INR", "IRR", "PKR"].includes(currency.toUpperCase());

  const calcFinal = useMemo(() => {
    const cleanAmt = String(calcAmount || "").replace(/,/g, "").trim();
    const a = Number(cleanAmt);
    if (!Number.isFinite(a) || a <= 0) return null;
    if (isLocalCurrency) return a;

    // A foreign entry is never converted at a guessed rate: no rate (approved or typed) means no converted amount.
    const cleanRate = String(exchangeRate || "").replace(/,/g, "").trim();
    const p = Number(cleanRate);
    if (!Number.isFinite(p) || p <= 0) return null;
    const v = calcOp === "mul" ? a * p : a / p;
    return Number.isFinite(v) ? Math.round(v * 100) / 100 : null;
  }, [calcAmount, calcOp, exchangeRate, isLocalCurrency]);

  const amount = useMemo(() => {
    if (!isLocalCurrency && calcFinal === null) return 0;
    if (calcFinal !== null) return calcFinal;
    const cleanAmt = String(calcAmount || "").replace(/,/g, "").trim();
    const a = Number(cleanAmt);
    if (Number.isFinite(a) && a > 0) return a;
    return Number(finalPayment || 0);
  }, [calcFinal, calcAmount, finalPayment, isLocalCurrency]);

  // New-entry card: the clock in the info strip, and the "Manual Book:" / "Amount Details:" lines that keep the
  // remarks self-explanatory (currency, amount, rate and total). Only text in the remarks; posting is unchanged.
  useEffect(() => {
    if (!showNewRoznamchaEntryCard) return;
    const tick = () => setEntryClock(new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false }));
    tick();
    const id = window.setInterval(tick, 30000);
    return () => window.clearInterval(id);
  }, [showNewRoznamchaEntryCard]);

  const manualBookLine = useMemo(() => {
    const no = referenceNo.trim();
    return no ? `Book: ${categoryType} No. ${no}` : "";
  }, [categoryType, referenceNo]);

  const amountDetailsLine = useMemo(() => {
    const qty = Number(String(calcAmount || "").replace(/,/g, "").trim());
    if (!Number.isFinite(qty) || qty <= 0 || !(amount > 0)) return "";
    const fmt = (v: number) => v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const local = (targetAccountCurrency || branchCurrency || "").toUpperCase();
    if (isLocalCurrency) return `Amount Details: Amount: ${fmt(amount)} ${local}`;
    const rate = String(exchangeRate || "").replace(/,/g, "").trim();
    return `Amount Details: Amount: ${fmt(qty)} ${normalizedCurrency} | Rate: ${calcOp === "mul" ? "×" : "÷"} ${rate} | Total: ${fmt(amount)} ${local}`;
  }, [calcAmount, amount, exchangeRate, calcOp, isLocalCurrency, normalizedCurrency, targetAccountCurrency, branchCurrency]);

  useEffect(() => {
    if (!showNewRoznamchaEntryCard) return;
    setRemarks((prev) => {
      const kept = prev.split("\n").filter((l) => !l.trim().startsWith("Book:") && !l.trim().startsWith("Amount Details:"));
      const auto = [manualBookLine, amountDetailsLine].filter(Boolean);
      // Auto lines sit right after the details line (if any), before the user's own words.
      const detailsIdx = kept.findIndex((l) => /^(Bank|Cash|Transfer|Invoice\/Business|Invoice) Details:/.test(l.trim()));
      const out = detailsIdx >= 0 ? [...kept.slice(0, detailsIdx + 1), ...auto, ...kept.slice(detailsIdx + 1)] : [...auto, ...kept];
      const next = out.filter((l, i) => l.trim() || i === out.length - 1).join("\n");
      return next === prev ? prev : next;
    });
  }, [manualBookLine, amountDetailsLine, showNewRoznamchaEntryCard]);

  const txAmount = useMemo(() => {
    if (calcAmount) {
      const cleanAmt = String(calcAmount).replace(/,/g, "").trim();
      const a = Number(cleanAmt);
      if (Number.isFinite(a)) return a;
    }
    const rate = Number(String(exchangeRate || "1").replace(/,/g, ""));
    if (rate > 0) return amount / rate;
    return amount;
  }, [calcAmount, exchangeRate, amount]);

  useEffect(() => {
    if (!selectedCounterLedger) return;
    const code = selectedCounterLedger.accountCode || selectedCounterLedger.manualReferenceNumber || selectedCounterLedger.ledgerCode || "";
    setAccountNoInput(code);
    setAccountLookupError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedCounterLedger?.ledgerId]);

  useEffect(() => {
    if (!cashLedgerId) return;
    if (selectedCounterLedger?.ledgerId && cashLedgerId === selectedCounterLedger.ledgerId) {
      setCashLedgerId("");
      return;
    }
    if (ledgerRowsWithAccount.some((row) => row.ledgerId === cashLedgerId)) return;
    setCashLedgerId("");
  }, [ledgerRowsWithAccount, cashLedgerId, selectedCounterLedger?.ledgerId]);

  useEffect(() => {
    if (selectedCrossBranchAccount) {
      setAccountSnapshot({
        loading: false,
        oldBalance: 0,
        totalCredit: 0,
        totalDebit: 0,
        currentBalance: 0,
        lastTransactionDate: null,
        transactionCount: 0,
      });
      return;
    }
    const lId = selectedCounterLedger?.ledgerId;
    if (!lId) {
      setAccountSnapshot({
        loading: false,
        oldBalance: 0,
        totalCredit: 0,
        totalDebit: 0,
        currentBalance: 0,
        lastTransactionDate: null,
        transactionCount: 0,
      });
      return;
    }
    let cancelled = false;
    setAccountSnapshot((prev) => ({ ...prev, loading: true }));
    (async () => {
      try {
        const res = await apiGet<any>(`/api/erp/accounting/reports/ledger/statement?ledgerId=${lId}`);
        if (cancelled) return;
        if (res && res.found) {
          const lines = Array.isArray(res.lines) ? res.lines : [];
          const lastLine = lines.length > 0 ? lines[lines.length - 1] : null;
          setAccountSnapshot({
            loading: false,
            oldBalance: Number(res.openingBalance || 0),
            totalCredit: Number(res.totals?.credit || 0),
            totalDebit: Number(res.totals?.debit || 0),
            currentBalance: Number(res.totals?.balance ?? res.openingBalance ?? 0),
            lastTransactionDate: lastLine?.entryDate || (lines.length > 0 ? lines[0]?.entryDate : null),
            transactionCount: lines.length,
          });
        } else {
          setAccountSnapshot({
            loading: false,
            oldBalance: 0,
            totalCredit: 0,
            totalDebit: 0,
            currentBalance: 0,
            lastTransactionDate: null,
            transactionCount: 0,
          });
        }
      } catch (err) {
        if (!cancelled) {
          setAccountSnapshot({
            loading: false,
            oldBalance: 0,
            totalCredit: 0,
            totalDebit: 0,
            currentBalance: 0,
            lastTransactionDate: null,
            transactionCount: 0,
          });
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [selectedCounterLedger?.ledgerId]);

  const computedDetails = useMemo(() => {
    if (!paymentType) return "";
    let base = "";
    if (paymentType === "bank") {
      const bankName = typeDetails.bankName || "";
      const bankAccount = typeDetails.bankAccount || "";
      const transferType = typeDetails.method || typeDetails.transferType || "Bank Transfer";
      const transferNumber = typeDetails.transferReferenceNumber || typeDetails.refNo || typeDetails.ref || "";
      const attachment = attachmentFile?.name || typeDetails.bankAttachmentName || "";
      base = `Bank: ${bankName || "-"}${bankAccount ? ` (A/C: ${bankAccount})` : ""} | Transfer Type: ${transferType} | Transfer Number: ${transferNumber || "-"} | Attachment: ${attachment || "-"}`;
    } else if (paymentType === "cash") {
      const debitAcc = paymentMode === "DEBIT" 
        ? (selectedCounterLedger?.ledgerName || selectedCounterLedger?.accountName || "-")
        : (selectedCashLedger?.ledgerName || selectedCashLedger?.accountName || "-");
      const creditAcc = paymentMode === "CREDIT"
        ? (selectedCounterLedger?.ledgerName || selectedCounterLedger?.accountName || "-")
        : (selectedCashLedger?.ledgerName || selectedCashLedger?.accountName || "-");
      const receiverSender = typeDetails.receiverSenderName || typeDetails.receiver || "";
      const mobile = typeDetails.mobileNumber || "";
      base = `Debit Account: ${debitAcc} | Credit Account: ${creditAcc} | Amount: ${amount || 0} ${currency || ""} | Receiver/Sender: ${receiverSender || "-"} | Mobile: ${mobile || "-"}`;
    } else if (paymentType === "business" || paymentType === "invoice") {
      const invoiceNumber = typeDetails.invoiceNumber || "";
      const purchaseInfo = typeDetails.purchaseInfo || typeDetails.businessName || "";
      const transferInfo = typeDetails.transferInfo || typeDetails.receiptNumber || "";
      base = `Invoice Number: ${invoiceNumber || "-"} | Purchase Info: ${purchaseInfo || "-"} | Transfer Info: ${transferInfo || "-"}`;
    } else if (paymentType === "transfer") {
      const fromAcc = typeDetails.from || "";
      const toAcc = typeDetails.to || "";
      const ref = typeDetails.ref || "";
      base = `From: ${fromAcc || "-"} | To: ${toAcc || "-"} | Reference: ${ref || "-"}`;
    }

    return base;
  }, [
    paymentType,
    paymentMode,
    selectedCounterLedger,
    selectedCashLedger,
    amount,
    currency,
    typeDetails,
    attachmentFile
  ]);

  // The calculation (quantity, rate, operation, converted amount, rate source) is recorded in the posted audit
  // trail (see save()). Remarks / Notes stay exactly what the user typed, so the 1000-character limit is theirs.

  const detailsString = useMemo(() => {
    if (!paymentType) return "";
    if (paymentType === "bank") {
      const bName = typeDetails.bankName || "";
      const method = typeDetails.method || typeDetails.transferType || "";
      const refNo = typeDetails.receiptNumber || typeDetails.refNo || typeDetails.transferReferenceNumber || referenceNo || "";
      const payDate = typeDetails.payDate || entryDate;
      const formattedDate = payDate ? payDate.split("-").reverse().join("/") : "";
      const attachment = attachmentFile?.name || typeDetails.bankAttachmentName || "";

      if (!bName && !method && !refNo && !attachment) return "";

      const parts = [
        bName && `Bank: ${bName}`,
        method && `Transfer: ${method}`,
        refNo && `Receipt #: ${refNo}`,
        formattedDate && `Date: ${formattedDate}`,
        attachment && `Attachment: ${attachment}`
      ].filter(Boolean);

      return parts.length ? `Bank Details: ${parts.join(" | ")}` : "";
    }
    if (paymentType === "cash") {
      const receiver = typeDetails.receiverSenderName || "";
      const mobile = typeDetails.mobileNumber || "";
      const whatsapp = typeDetails.whatsappNumber || "";
      const docType = typeDetails.idDocumentType || "";
      const docFile = attachmentFile?.name || typeDetails.idCardCopyName || "";
      
      const dial = selectedCountry?.iso2 === "PK" ? "+92" : "+971";
      const parts = [
        receiver && `Party: ${receiver}`,
        mobile && `Mobile: ${mobile.trim().startsWith("+") ? mobile.trim() : `${dial} ${mobile.trim()}`}`,
        whatsapp && `WhatsApp: ${whatsapp}`,
        docType && `ID: ${docType}`,
        docFile && `Document: ${docFile}`
      ].filter(Boolean);
      
      return parts.length ? `Cash Details: ${parts.join(" | ")}` : "";
    }
    if (paymentType === "transfer") {
      const fromVal = typeDetails.from || "";
      const toVal = typeDetails.to || "";
      const refVal = typeDetails.ref || "";
      
      const parts = [
        fromVal && `From: ${fromVal}`,
        toVal && `To: ${toVal}`,
        refVal && `Ref: ${refVal}`
      ].filter(Boolean);
      
      return parts.length ? `Transfer Details: ${parts.join(" | ")}` : "";
    }
    if (paymentType === "business" || paymentType === "invoice") {
      const invNo = typeDetails.invoiceNumber || "";
      const purInfo = typeDetails.invoiceName || typeDetails.purchaseInfo || typeDetails.businessName || "";
      const invFile = attachmentFile?.name || "";
      
      const parts = [
        purInfo && `Invoice: ${purInfo}`,
        invNo && `Invoice #: ${invNo}`,
        invFile && `File: ${invFile}`
      ].filter(Boolean);
      
      return parts.length ? `Invoice/Business Details: ${parts.join(" | ")}` : "";
    }
    return "";
  }, [paymentType, typeDetails, entryDate, attachmentFile, referenceNo, selectedCountry?.iso2]);

  // Sync category details directly to remarks textarea dynamically
  useEffect(() => {
    setRemarks((prev) => {
      const lines = prev.split("\n").map((l) => l.trim()).filter((l) => {
        return !l.startsWith("Bank Details:") &&
               !l.startsWith("Cash Details:") &&
               !l.startsWith("Transfer Details:") &&
               !l.startsWith("Invoice/Business Details:") &&
               !l.startsWith("Invoice Details:");
      });
      
      if (detailsString) {
        lines.push(detailsString);
      }
      return lines.filter(Boolean).join("\n");
    });
  }, [detailsString]);




  const computed = useMemo(() => {
    if (!selectedCounterLedger) return null;
    if (!amount || !(amount > 0)) return null;
    if (!paymentMode) return null;

    const entryType =
      paymentType === "bank"
        ? paymentMode === "DEBIT"
          ? "bank_deposit"
          : "bank_cheque"
        : (paymentType === "business" || paymentType === "invoice")
          ? paymentMode === "DEBIT"
            ? "debit"
            : "credit"
          : paymentMode === "DEBIT"
            ? "cash_receipt"
            : "cash_payment";

    const counter = {
      ledgerId: selectedCounterLedger.ledgerId,
      enterpriseAccountId: selectedCounterLedger.accountId!,
      debit: paymentMode === "DEBIT" ? amount : 0,
      credit: paymentMode === "CREDIT" ? amount : 0
    };

    return { entryType, counter };
  }, [
    amount,
    paymentMode,
    paymentType,
    selectedCounterLedger
  ]);

  // Load session + countries + global accounts once.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoadingScope(true);
      try {
        const sessionRes = await apiGet<any>("/api/erp/auth/session");
        if (!cancelled) {
          setSession(sessionRes as SessionResponse);
        }
      } finally {
        if (!cancelled) setLoadingScope(false);
      }
    })();

    (async () => {
      setLoadingCountries(true);
      try {
        const rows = await listCountries({ withBranchesOnly: true });
        if (!cancelled) setCountries(rows);
      } finally {
        if (!cancelled) setLoadingCountries(false);
      }
    })();

    // Ledgers are now only fetched when the branch scope is selected (in the second useEffect).
    // This prevents global ledgers from overwriting branch-specific ledgers.

    return () => {
      cancelled = true;
    };
  }, []);

  // Fetch selected country daily USD rates
  useEffect(() => {
    if (!countries.length || !countryId) return;
    const currentCountry = countries.find(c => c.id === countryId);
    if (!currentCountry) return;
    (async () => {
      try {
        const params = new URLSearchParams({
          countryId: currentCountry.id,
          currency: "USD",
          branchCurrency: branchCurrency
        });
        const res = await apiGet<any>(`/api/erp/currency/latest-rate?${params.toString()}`);
        setCountryRate(res);
      } catch (err) {
        console.error("Failed to fetch country exchange rates", err);
      }
    })();
  }, [countries, countryId, branchCurrency]);

  // Load saved bank/method options (local cache until management setup tables are wired in).
  useEffect(() => {
    setSavedBanks(readLocalBankList(SAVED_BANKS_KEY));
    setSavedMethods(readLocalList(SAVED_METHODS_KEY));
  }, []);

  const inferredScopeMode = useMemo<CashEntryViewScope>(() => {
    if (session?.scopes?.isSuperAdmin) return "super_admin";
    // Country-level users can choose main/city within their assigned country (if multiple).
    if (session?.roles?.some((r) => r === "country_admin" || r === "main_branch_admin")) return "country";
    return "branch";
  }, [session]);

  const effectiveScopeMode = useMemo<CashEntryViewScope>(() => {
    if (scopeMode !== "auto") return scopeMode;
    return manualViewScope ?? inferredScopeMode;
  }, [inferredScopeMode, manualViewScope, scopeMode]);

  useEffect(() => {
    if (scopeMode !== "auto") return;
    setManualViewScope((current) => current ?? inferredScopeMode);
  }, [inferredScopeMode, scopeMode]);

  // If the user is not Super Admin, their country scope is fixed from login/session.
  useEffect(() => {
    if (!session) return;
    if (session.scopes.isSuperAdmin) return;

    // Country is fixed. If multiple are assigned, pick the first deterministically.
    // Branch-scoped users have no countryIds — fall back to their branch's own
    // country (branchCountryId, display/pre-fill only; scope stays server-enforced).
    const fixedCountryId =
      session.scopes.countryIds?.[0] ?? (session.scopes as any)?.summary?.branchCountryId ?? null;
    if (!countryId && fixedCountryId) {
      suppressScopeResetRef.current = true;
      setCountryId(fixedCountryId);
    }

    const branchIds = session.scopes.countryBranchIds ?? [];
    const cityIds = session.scopes.cityBranchIds ?? [];

    // For branch-level pages/users we must pick a concrete branch automatically.
    const forcePickBranch = effectiveScopeMode === "branch";

    // Country-level users can choose when multiple exist.
    if (!countryBranchId && branchIds.length) {
      if (forcePickBranch || branchIds.length === 1 || !session.scopes.isSuperAdmin) setCountryBranchId(branchIds[0]!);
    }

    if (!cityBranchId && cityIds.length) {
      if (forcePickBranch || cityIds.length === 1 || !session.scopes.isSuperAdmin) setCityBranchId(cityIds[0]!);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session, effectiveScopeMode]);

  // When country changes, reset branch scope and currency.
  useEffect(() => {
    const suppress = suppressScopeResetRef.current;
    suppressScopeResetRef.current = false;

    if (!suppress) {
      setCountryBranchId("");
      setCityBranchId("");
      setCashLedgerId("");
      setCounterLedgerId("");
      setSelectedLookupLedger(null);
    }
    setMainBranches([]);
    setCityBranches([]);

    // Keep currency empty until an account is selected (matches reference UX).
    if (!suppress) setCurrency("");
    setCurrencyError(false);
    setExchangeRate("1");
     
  }, [countryId]);

  // Load main branches for selected country.
  useEffect(() => {
    let cancelled = false;
    if (!countryId) return;

    (async () => {
      const res = await fetch(`/api/branch-management/country-branches?countryId=${encodeURIComponent(countryId)}`, {
        cache: "no-store"
      });
      if (!res.ok) return;
      const json = (await res.json()) as { countryBranches?: CountryBranchRow[] };
      const list = Array.isArray(json.countryBranches) ? json.countryBranches : [];
      const mains = list.filter((b) => b.is_main);
      if (!cancelled) {
        setMainBranches(mains);
        const assignedBranchIds = session?.scopes?.countryBranchIds ?? [];
        const assignedBranch = assignedBranchIds.length
          ? mains.find((branch) => assignedBranchIds.includes(branch.id))
          : null;
        if (!countryBranchId && assignedBranch) setCountryBranchId(assignedBranch.id);
        else if (!countryBranchId && mains.length === 1) setCountryBranchId(mains[0]!.id);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [countryId, countryBranchId, session]);

  // Load city branches for selected main branch.
  useEffect(() => {
    let cancelled = false;
    if (!countryId || !countryBranchId) return;

    (async () => {
      const res = await fetch(
        `/api/branch-management/city-branches?countryId=${encodeURIComponent(countryId)}&countryBranchId=${encodeURIComponent(
          countryBranchId
        )}`,
        { cache: "no-store" }
      );
      if (!res.ok) return;
      const json = (await res.json()) as { cityBranches?: CityBranchRow[] };
      const list = Array.isArray(json.cityBranches) ? json.cityBranches : [];
      if (!cancelled) {
        setCityBranches(list);
        const assignedCityIds = session?.scopes?.cityBranchIds ?? [];
        const assignedCity = assignedCityIds.length
          ? list.find((branch) => assignedCityIds.includes(branch.id))
          : null;
        if (!cityBranchId && assignedCity) setCityBranchId(assignedCity.id);
        else if (!cityBranchId && list.length === 1) setCityBranchId(list[0]!.id);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [countryId, countryBranchId, session]);

  // Load ledgers once the branch scope is selected.
  useEffect(() => {
    let cancelled = false;

    (async () => {
      setLoadingLedgers(true);
      try {
        const res = await listLedgerReportLedgers({
          reportScope: cityBranchId || countryBranchId ? "branch" : countryId ? "country" : "super_admin",
          countryId: countryId || null,
          countryBranchId: countryBranchId || null,
          cityBranchId: cityBranchId || null,
          limit: 3000,
          language: lang
        });
        if (!cancelled) {
          const rows = Array.isArray(res.ledgers) ? res.ledgers : [];
          
          // Ensure selected lookup ledger is kept in the list
          const selectedRow = selectedLookupLedger || ledgers.find(r => r.ledgerId === counterLedgerId);
          const finalRows = [...rows];
          if (selectedRow && !finalRows.some(r => r.ledgerId === selectedRow.ledgerId)) {
            finalRows.unshift(selectedRow);
          }

          setLedgers(finalRows);

          // Sensible defaults: pick cash ledger matching the current branch and country.
          // Never default to a cross-country cash ledger (e.g. PK ledger in UAE session).
          const scopedRows = finalRows.filter((row) => {
            if (countryId && row.countryId && row.countryId !== countryId) return false;
            if (cityBranchId && row.cityBranchId && row.cityBranchId !== cityBranchId) return false;
            if (countryBranchId && row.countryBranchId && row.countryBranchId !== countryBranchId) return false;
            return true;
          });
          const candidateList = scopedRows.length > 0 ? scopedRows : finalRows;
          const validRows = candidateList.filter((row) => Boolean(row.accountId && row.ledgerId));
          const listToSearch = validRows.length > 0 ? validRows : candidateList;
          const cashGuess =
            listToSearch.find((r) => (r.ledgerName ?? "").toLowerCase().includes("cash")) ??
            listToSearch.find((r) => (r.accountName ?? "").toLowerCase().includes("cash")) ??
            listToSearch.find((r) => (r.ledgerCurrency ?? "").toUpperCase() === (branchCurrency || "").toUpperCase()) ??
            listToSearch[0] ??
            null;
          if (cashGuess?.ledgerId) setCashLedgerId(cashGuess.ledgerId);
        }
      } finally {
        if (!cancelled) setLoadingLedgers(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [cityBranchId, countryId, countryBranchId, ledgerRefreshCount, branchCurrency]);

  // Keep currency aligned with branch currency or counter ledger currency
  useEffect(() => {
    if (selectedCounterLedger?.ledgerCurrency) {
      setCurrency(selectedCounterLedger.ledgerCurrency.toUpperCase());
    } else if (branchCurrency) {
      setCurrency(branchCurrency.toUpperCase());
    }
  }, [selectedCounterLedger, branchCurrency]);

  // When country or branch changes, re-sync currency to local branch currency
  useEffect(() => {
    if (branchCurrency) {
      setCurrency(branchCurrency.toUpperCase());
    }
  }, [countryId, countryBranchId, cityBranchId, branchCurrency]);

  // Pending = a foreign entry with no approved rate for the date (USD) or any non-USD foreign entry; the user types its rate inline.
  const isRatePending = !isLocalCurrency && !approvedRateForEntry && !loadingDailyRate;

  const canSave =
    Boolean(countryId && (countryBranchId || cityBranchId)) &&
    Boolean(counterLedgerId || selectedCrossBranchAccount) &&
    Boolean(paymentMode) &&
    Boolean(paymentType) &&
    Boolean(amount && amount > 0) &&
    currency.trim().length === 3 &&
    Number(exchangeRate) > 0 &&
    !saving;

  // Why the entry cannot be posted yet. Shown next to the Post button, on phones too.
  const postBlockReason: string | null = saving ? null
    : !(countryId && (countryBranchId || cityBranchId)) ? tr("cef.msg_need_country_branch", "Please select a Country and Branch before posting.")
    : !(counterLedgerId || selectedCrossBranchAccount) ? tr("cef.msg_need_account", "Please select an Account (Step 2).")
    : !paymentType ? tr("cj.mNeedCategory", "Choose a Roznamcha Category (Cash, Bank, Business, Invoice or Transfer) in Roznamcha Details.")
    : !paymentMode ? tr("cef.msg_need_payment_mode", "Please select Payment Mode (Debit or Credit).")
    : (!isLocalCurrency && Boolean(calcAmount) && !(Number(exchangeRate) > 0))
      ? tr("cj.mRateNeededBlock", "Enter the {cur} rate for this entry to post (no approved rate on {date}).").replace("{cur}", normalizedCurrency).replace("{date}", String(entryDate))
    : !(amount > 0) ? tr("cef.msg_need_amount", "Please enter a valid Amount greater than 0.")
    : currency.trim().length !== 3 ? tr("cef.msg_need_currency", "Please select a valid 3-letter currency.")
    : null;

  // Line currency (account currency) and the USD equivalent shown on the rate line: the approved USD rate for
  // the entry direction, or the typed USD rate for a USD entry without one.
  const lineCurrencyCode = (targetAccountCurrency || branchCurrency || "AED").toUpperCase();
  const usdRateForDisplay = dailyRate?.found
    ? cashDirectionRate(dailyRate, paymentMode)
    : (normalizedCurrency === "USD" && Number(exchangeRate) > 0 ? Number(exchangeRate) : null);
  const usdEquivalentDisplay = lineCurrencyCode === "USD"
    ? amount
    : (usdRateForDisplay && usdRateForDisplay > 0 ? amount / usdRateForDisplay : null);

  useEffect(() => {
    console.log("canSave check details:", {
      countryBranch: Boolean(countryId && (countryBranchId || cityBranchId)),
      selectedCounter: Boolean(selectedCounterLedger?.ledgerId || selectedCrossBranchAccount),
      paymentMode: Boolean(paymentMode),
      paymentType: Boolean(paymentType),
      amountVal: Boolean(amount && amount > 0),
      currencyLen: (currency || "").trim().length === 3,
      exchangeRateVal: Number(exchangeRate) > 0,
      saving: !saving,
      amount,
      currency,
      exchangeRate,
      selectedCounterLedger,
      selectedCrossBranchAccount
    });
  }, [countryId, countryBranchId, cityBranchId, selectedCounterLedger, selectedCrossBranchAccount, paymentMode, paymentType, amount, currency, exchangeRate, saving]);

  const canEditOrDelete = useMemo(() => {
    if (!session) return false;
    if (session.scopes?.isSuperAdmin || (session as any).isSuperAdmin) return true;
    const perms = (session as any).permissions || [];
    if (perms.includes("*:*") || perms.includes("roznamcha:*") || perms.includes("roznamcha:update") || perms.includes("roznamcha:delete")) {
      return true;
    }
    const allowedRoles = ["super_admin", "country_admin", "main_branch_admin", "city_branch_admin", "branch_admin", "admin", "accountant"];
    return session.roles?.some((role) => allowedRoles.includes(role)) ?? false;
  }, [session]);

  function applyScopeFromLedger(row: LedgerLookupRow) {
    if (accountSearchMode === "cross_branch" || selectedCrossBranchAccount) return;
    if (!row.countryId || !row.countryBranchId) return;

    const needsCountry = row.countryId !== countryId;
    const needsMain = row.countryBranchId !== countryBranchId;
    const nextCityBranchId = row.cityBranchId ?? "";
    const needsCity = nextCityBranchId !== cityBranchId;

    suppressScopeResetRef.current = true;
    if (needsCountry && isSuperAdmin) setCountryId(row.countryId);
    if (needsMain && isSuperAdmin) setCountryBranchId(row.countryBranchId);
    if (needsCity && isSuperAdmin) setCityBranchId(nextCityBranchId);
  }

  function applyPostingLedger(row: LedgerLookupRow) {
    setLedgers((current) => {
      if (current.some((item) => item.ledgerId === row.ledgerId)) return current;
      return [row, ...current];
    });
    const code = row.accountCode || row.manualReferenceNumber || row.customerNumber || row.ledgerCode || "";
    setSelectedLookupLedger(row);
    setCounterLedgerId(row.ledgerId);
    setAccountNoInput(code);
    setAccountLookupError(null);
    applyScopeFromLedger(row);

    const nextCur = (row.ledgerCurrency || "").trim();
    if (nextCur.length === 3) setCurrency(nextCur.toUpperCase());
    setRoznamchaBookType((current) => current || "branch_payment_voucher");
  }

  function handleCounterLedgerChange(nextId: string) {
    setCounterLedgerId(nextId);
    const row = ledgers.find((r) => r.ledgerId === nextId) ?? null;
    setSelectedLookupLedger(row);
    if (!row) return;

    applyPostingLedger(row);
  }

  function clearSelectedAccount() {
    setCounterLedgerId("");
    setSelectedLookupLedger(null);
    setSelectedCrossBranchAccount(null);
    setCrossBranchQuery("");
    setCrossBranchResults([]);
    setCrossBranchDropdownOpen(false);
    setAccountNoInput("");
    setAccountLookupError(null);
    // Roznamcha Category defaults to Cash and the mode to Debit (the page's own defaults), so an account pick never
    // leaves the required category empty.
    setPaymentType("cash");
    setPaymentMode("DEBIT");
    setFinalPayment("");
    setTypeDetails({});
    setDestAccountId(""); setTransferDestScope("same_branch");
    setCurrency("");
    setCurrencyError(false);
    setCalcAmount("");
    setCalcPrice("");
    setCalcOpOverride(null);
    setExchangeRate("1");
    setAttachmentFile(null);
    setActiveCreator("");
    setActiveApprover("");
    setActiveStatus("");
  }

  function resetPaymentDraft() {
    clearSelectedAccount();
    setRoznamchaBookType("branch_payment_voucher");
    setRoznamchaType("Cash Book No.");
    setRoznamchaNumber("");
    setEntryDate(todayIso());
    setReferenceNo("");
    setNarration("");
    setRemarks("");
    setAttachmentFile(null);
    setMessage(null);
    setActionMenuOpen(false);
    setLedgerRefreshCount((c) => c + 1);
  }

  async function lookupAccountNo() {
    const queryValue = accountNoInput;
    const needle = queryValue.trim().toLowerCase();
    if (!needle) return;

    const match =
      ledgerRowsWithAccount.find((row) => {
        const exactKeys = [
          row.accountCode,
          row.rawAccountCode,
          row.ledgerCode,
          row.manualReferenceNumber,
          row.customerNumber
        ]
          .filter(Boolean)
          .map((value) => String(value).toLowerCase());
        if (exactKeys.includes(needle)) return true;

        const fuzzy = [row.accountName, row.ledgerName, row.countrySerialNumber, row.branchSerialNumber]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        return fuzzy.includes(needle);
      }) ?? null;

    if (match?.ledgerId) {
      applyPostingLedger(match);
      return;
    }

    try {
      setAccountLookupError(null);
      const params = new URLSearchParams({ q: queryValue.trim(), limit: "500" });
      if (!isSuperAdmin) {
        if (countryId) params.set("countryId", countryId);
        if (countryBranchId) params.set("countryBranchId", countryBranchId);
        if (cityBranchId) params.set("cityBranchId", cityBranchId);
      }
      const res = await apiGet<AccountLookupResponse>(`/api/erp/accounting/accounts/lookup?${params.toString()}`);
      if (res.found && res.account?.ledgerId) {
        applyPostingLedger(res.account);
        return;
      }
      setAccountLookupError(t(lang, "cef.account_not_found", "Account not found in Account Master. Check Account Number, Manual Reference, Customer Number, or Account Name."));
    } catch (error) {
      setAccountLookupError(error instanceof Error ? error.message : t(lang, "cef.account_lookup_failed", "Account lookup failed."));
    }
  }

  function openAddOption(type: "bank" | "method") {
    setAddOptionType(type);
    setAddOptionValue("");
    setAddOptionAddress("");
    setAddOptionOpen(true);
  }

  function commitAddOption() {
    const value = addOptionValue.trim();
    if (!value) return;

    if (addOptionType === "bank") {
      const exists = savedBanks.some((b) => b.name.toLowerCase() === value.toLowerCase());
      if (!exists) {
        const next = [...savedBanks, { name: value, address: addOptionAddress.trim() }];
        setSavedBanks(next);
        writeLocalBankList(SAVED_BANKS_KEY, next);
      }
      setTypeDetails((prev) => ({ ...prev, bankName: value }));
    } else {
      const exists = savedMethods.some((m) => m.toLowerCase() === value.toLowerCase());
      if (!exists) {
        const next = [...savedMethods, value];
        setSavedMethods(next);
        writeLocalList(SAVED_METHODS_KEY, next);
      }
      setTypeDetails((prev) => ({ ...prev, method: value }));
    }

    setAddOptionOpen(false);
  }

  function renameCustomMethod(oldName: string, newName: string) {
    const cleanedNew = newName.trim();
    if (!cleanedNew) return;
    const next = savedMethods.map((m) => (m === oldName ? cleanedNew : m));
    setSavedMethods(next);
    writeLocalList(SAVED_METHODS_KEY, next);
    if (typeDetails.method === oldName) {
      setTypeDetails((prev) => ({ ...prev, method: cleanedNew }));
    }
  }

  function deleteCustomMethod(name: string) {
    const next = savedMethods.filter((m) => m !== name);
    setSavedMethods(next);
    writeLocalList(SAVED_METHODS_KEY, next);
    if (typeDetails.method === name) {
      setTypeDetails((prev) => ({ ...prev, method: "" }));
    }
  }

  function parseNarrationRemarks(narration: string | null | undefined) {
    if (!narration) return "";
    const lines = narration.split("\n").filter(l => 
      !l.trim().startsWith("[Audit Trail") &&
      !l.trim().startsWith("Calculation:") &&
      !l.trim().startsWith("Bank Details:") &&
      !l.trim().startsWith("Cash Details:") &&
      !l.trim().startsWith("Transfer Details:") &&
      !l.trim().startsWith("Invoice/Business Details:") &&
      !l.trim().startsWith("Invoice Details:") &&
      !l.trim().startsWith("Amount Details:") &&
      !l.trim().startsWith("Book:")
    );
    if (lines.length === 0) return "";
    
    const firstLine = lines[0];
    const hasDetails = firstLine.includes(" | ") || 
                       /^(Bank|Debit Account|Invoice Number|From):/i.test(firstLine);
                       
    const remarksLines = hasDetails ? lines.slice(1) : lines;
    return remarksLines.join("\n").trim();
  }

  function parseAuditTrail(narration: string | null | undefined) {
    if (!narration) return null;
    const match = narration.match(/\[Audit Trail - Qty:\s*([0-9.,]+)\s*\|\s*Currency:\s*([A-Z]{3})\s*\|\s*Rate:\s*([0-9.,]+)\s*\|\s*Op:\s*([×÷*\/])\s*\|\s*Converted:\s*[0-9.,]+\s*[A-Z]{3}\]/i);
    if (match) {
      return {
        qty: match[1].replace(/,/g, ""),
        currency: match[2].toUpperCase(),
        rate: match[3].replace(/,/g, ""),
        op: match[4] === "÷" || match[4] === "/" ? ("div" as const) : ("mul" as const)
      };
    }
    return null;
  }

  function parseNarrationDetails(narration: string | null | undefined) {
    const details: Record<string, string> = {};
    if (!narration) return details;
    
    const lines = narration.split("\n").filter(l => !l.trim().startsWith("[Audit Trail"));
    if (lines.length === 0) return details;

    const detailsLine = lines.find(l => 
      l.startsWith("Bank Details:") || 
      l.startsWith("Cash Details:") || 
      l.startsWith("Transfer Details:") || 
      l.startsWith("Invoice/Business Details:") ||
      l.startsWith("Invoice Details:")
    );

    let lineToParse = lines[0];
    if (detailsLine) {
      const colonIdx = detailsLine.indexOf(":");
      lineToParse = detailsLine.slice(colonIdx + 1).trim();
    }

    const parts = lineToParse.split(" | ");
    
    for (const part of parts) {
      const colonIdx = part.indexOf(":");
      if (colonIdx === -1) continue;
      const rawKey = part.slice(0, colonIdx).trim().toLowerCase();
      let val = part.slice(colonIdx + 1).trim();
      if (val === "-") val = "";
      
      if (rawKey === "bank") {
        const acMatch = val.match(/^(.*?)\s*\(A\/C:\s*(.*?)\)$/);
        if (acMatch) {
          details.bankName = acMatch[1].trim() === "-" ? "" : acMatch[1].trim();
          details.bankAccount = acMatch[2].trim() === "-" ? "" : acMatch[2].trim();
        } else {
          details.bankName = val;
        }
      } else if (rawKey === "transfer type" || rawKey === "method") {
        details.method = val;
        details.transferType = val;
      } else if (rawKey === "transfer number" || rawKey === "reference" || rawKey === "transfer info" || rawKey === "ref") {
        details.transferReferenceNumber = val;
        details.refNo = val;
        details.ref = val;
      } else if (rawKey === "attachment") {
        details.bankAttachmentName = val;
      } else if (rawKey === "receiver/sender" || rawKey === "receiver") {
        details.receiverSenderName = val;
        details.receiver = val;
      } else if (rawKey === "mobile") {
        details.mobileNumber = val;
      } else if (rawKey === "whatsapp") {
        details.whatsappNumber = val;
      } else if (rawKey === "invoice number" || rawKey === "invoice #") {
        details.invoiceNumber = val;
      } else if (rawKey === "purchase info" || rawKey === "business name" || rawKey === "info") {
        details.purchaseInfo = val;
        details.businessName = val;
      } else if (rawKey === "from") {
        details.from = val;
      } else if (rawKey === "to") {
        details.to = val;
      } else if (rawKey === "date") {
        if (val.includes("/")) {
          const dParts = val.split("/");
          if (dParts.length === 3) {
            details.payDate = `${dParts[2]}-${dParts[1]}-${dParts[0]}`;
          }
        } else {
          details.payDate = val;
        }
      }
    }
    return details;
  }

  const buildA4RowsForEntry = (data: any) => {
    const header = data.header || {};
    const lines = data.lines || [];
    const firstLine = lines[0];
    const secondLine = lines[1];
    
    const isDebit = Number(firstLine?.debit || 0) > 0;
    const entrySerial = firstLine?.entry_serial_number || (isDebit ? `DR-${header.id?.slice(0, 6)?.toUpperCase()}` : `CR-${header.id?.slice(0, 6)?.toUpperCase()}`);

    const rowsForPrint: { label: string; value: string }[] = [
      ...(canViewUsd ? [{ label: t(lang, "cef.print_global_serial", "Global Serial (Super Admin)"), value: header.super_admin_serial_number || "-" }] : []),
      ...((canViewUsd || isCountryAdmin) ? [{ label: t(lang, "cef.print_country_serial", "Country Serial"), value: header.country_transaction_serial_number || "-" }] : []),
      { label: t(lang, "cef.print_branch_serial", "Branch Serial"), value: header.branch_transaction_serial_number || "-" },
      { label: t(lang, "cef.print_entry_serial", "Entry Serial (DR/CR)"), value: entrySerial || "-" },
      { label: t(lang, "cef.print_date", "Date"), value: header.entry_date || "-" },
      { label: t(lang, "cef.print_voucher_no", "Voucher No"), value: header.voucher_no || "-" },
      { label: t(lang, "cef.print_journal_no", "Journal No"), value: header.journal_no || "-" },
      { label: t(lang, "cef.print_narration", "Narration"), value: resolveVerifiedTranslation(header.translations?.narration, lang) || translateNarrationBlock(header.narration, lang) || "-" },
      { label: t(lang, "cef.print_status", "Status"), value: header.status || "-" }
    ];

    if (firstLine) {
      const lineAmt = Number(firstLine.debit || 0) > 0 ? Number(firstLine.debit) : Number(firstLine.credit || 0);
      const isLineDebit = Number(firstLine.debit || 0) > 0;
      rowsForPrint.push({
        label: t(lang, "cef.print_counterparty_account", "Counterparty Account"),
        value: `${firstLine.account_number || firstLine.ledgers?.code || "-"} | ${firstLine.ledgers?.name || "-"} | ${isLineDebit ? t(lang, "cef.print_debit_receive", "Debit (Receive)") : t(lang, "cef.print_credit_pay", "Credit (Pay)")} ${fmtAmount(lineAmt)} ${firstLine.currency || header.countries?.currency_code || branchCurrency || "PKR"}`
      });
    }
    if (secondLine) {
      const lineAmt = Number(secondLine.debit || 0) > 0 ? Number(secondLine.debit) : Number(secondLine.credit || 0);
      const isLineDebit = Number(secondLine.debit || 0) > 0;
      rowsForPrint.push({
        label: t(lang, "cef.print_cash_bank_account", "Cash/Bank Account"),
        value: `${secondLine.account_number || secondLine.ledgers?.code || "-"} | ${secondLine.ledgers?.name || "-"} | ${isLineDebit ? t(lang, "cef.print_debit_receive", "Debit (Receive)") : t(lang, "cef.print_credit_pay", "Credit (Pay)")} ${fmtAmount(lineAmt)} ${secondLine.currency || header.countries?.currency_code || branchCurrency || "PKR"}`
      });
    }
    return rowsForPrint;
  };

  const handleViewA4ById = async (id: string) => {
    try {
      const res = await apiGet<any>(`/api/erp/roznamcha/${id}`);
      if (res.found && res.header) {
        const header = res.header;
        const lines = res.lines || [];

        const counterpartyLine = lines.find((l: any) => l.ledger_id && l.ledger_id === header.counter_ledger_id) || lines[0];
        const cashBankLine = lines.find((l: any) => l.id !== counterpartyLine?.id) || lines[1];

        const financialLines = lines.map((l: any) => {
          const deb = Number(l.debit || 0);
          const cred = Number(l.credit || 0);
          const rate = canViewUsd ? Number(l.usd_rate || header.exchange_rate || 1.0) : 0;
          const conv = canViewUsd ? Number(l.usd_amount || (deb ? deb / (rate || 1) : cred / (rate || 1)) || 0) : 0;
          return {
            description: l.description || header.narration || "Cash Entry",
            accountCode: l.account_number || l.ledgers?.code || "-",
            accountName: l.ledgers?.name || l.accounts?.name || "-",
            currency: l.currency || header.countries?.currency_code || branchCurrency || "PKR",
            debit: deb,
            credit: cred,
            exchangeRate: rate,
            convertedAmount: conv
          };
        });

        const totalDebit = financialLines.reduce((s: number, l: any) => s + l.debit, 0);
        const totalCredit = financialLines.reduce((s: number, l: any) => s + l.credit, 0);
        const diff = totalDebit - totalCredit;
        const balDir: "DR" | "CR" | "—" = diff > 0 ? "DR" : diff < 0 ? "CR" : "—";

        openA4ReportWindow({
          title: t(lang, "cef.print_title", "Roznamcha Cash Entry"),
          subtitle: `${res.header.voucher_no || ""} · ${res.header.entry_date || ""}`,
          rows: buildA4RowsForEntry(res),
          cashEntryData: {
            companyName: "DGT LLC",
            voucherNo: header.voucher_no || "-",
            journalNo: header.journal_no || "-",
            entrySerial: counterpartyLine?.entry_serial_number || header.super_admin_serial_number || header.entry_serial_number || "-",
            entryDate: header.entry_date || "-",
            status: header.status || "posted",
            counterpartyName: counterpartyLine?.ledgers?.name || counterpartyLine?.accounts?.name || "-",
            counterpartyCode: counterpartyLine?.ledgers?.code || counterpartyLine?.account_number || "-",
            accountNo: counterpartyLine?.account_number || "-",
            country: header.countries?.name || "-",
            branch: header.city_branches?.name || header.country_branches?.name || "-",
            bankName: cashBankLine?.ledgers?.name || "-",
            paymentMethod: header.payment_method_id || header.source_transaction_type || "Cash",
            financialLines,
            totalDebit,
            totalCredit,
            balanceDirection: balDir,
            finalBalance: Math.abs(diff) || totalDebit || totalCredit,
            currency: financialLines[0]?.currency || header.countries?.currency_code || branchCurrency || "PKR",
            narration: resolveVerifiedTranslation(header.translations?.narration, lang) || translateNarrationBlock(header.narration, lang) || header.narration || "-",
            createdBy: header.profiles?.full_name || header.created_by || "User",
            approvedBy: header.approver_profile?.full_name || header.approved_by || "System",
            showUsdReporting: canViewUsd
          },
          autoPrint: false,
          lang
        });
      }
    } catch (err) {
      console.error(err);
    }
  };

  // Compact top-bar Print/PDF — print the currently-loaded/filtered register as
  // one A4 report (reuses the same openA4ReportWindow print engine as the
  // per-row "Print A4" action; autoPrint controls whether the browser print
  // dialog opens immediately or the user picks "Save as PDF" themselves).
  const handlePrintRegister = (_autoPrint: boolean) => {
    // One journal-register row per posted line, using the shared journal print standard.
    const rows: Record<string, unknown>[] = [];
    filteredRecentEntries.forEach((row) => {
      (row.roznamcha_lines || []).forEach((line: any) => {
        rows.push({
          date: row.entry_date || row.created_at,
          voucher: row.voucher_no || row.journal_no || row.reference_no || "-",
          user: row.profiles?.full_name || row.created_by || "-",
          account: line.ledgers?.name || "-",
          accountNo: line.account_number || "-",
          narration: row.narration || "-",
          currency: line.currency || branchCurrency,
          debit: Number(line.debit || 0),
          credit: Number(line.credit || 0),
        });
      });
    });
    const totalDebit = rows.reduce((sum, r) => sum + Number(r.debit || 0), 0);
    const totalCredit = rows.reduce((sum, r) => sum + Number(r.credit || 0), 0);
    const period =
      tableDateMode === "day"
        ? (tableDate || entryDate || todayIso())
        : tableDateMode === "range"
          ? `${tableFromDate || "…"} → ${tableToDate || "…"}`
          : t(lang, "common.all", "All");
    // The print speaks for the list on screen (owner 25-Dec-2026): the list's own country / branch filter, the same one the
    // entries were loaded with — not the entry form's branch. "All countries" prints under the group, not one branch's company.
    const listCountryId = isSuperAdmin ? (topCountryFilter !== "all" ? topCountryFilter : "") : countryId;
    const listCityId = (isSuperAdmin || isCountryAdmin) ? (topBranchFilter !== "all" ? topBranchFilter : "") : cityBranchId;
    const listCountry = countries.find((c) => c.id === listCountryId) || null;
    const listCity = cityBranches.find((b) => b.id === listCityId) || null;
    void openScopedGenericReport({
      title: t(lang, "roz.cef_backdrop_title", "Cash / Roznamcha Entry"),
      subtitle: listCountry || listCity
        ? [listCountry?.name, listCity?.name].filter(Boolean).join(" · ")
        : t(lang, "roz.all_countries", "All Countries"),
      lang,
      orientation: "landscape",
      countryId: listCountryId || null,
      countryBranchId: !isSuperAdmin && !isCountryAdmin ? countryBranchId || null : null,
      cityBranchId: listCityId || null,
      countryName: listCountry?.name,
      branchName: listCity?.name,
      reportPeriod: period,
      filters: [
        { label: pl("Period"), value: period },
        ...(tableSearchQuery.trim() ? [{ label: pl("Search"), value: tableSearchQuery.trim() }] : []),
      ],
      columns: [
        { key: "date", label: pl("Date"), format: "date", align: "center" },
        { key: "voucher", label: pl("Voucher No"), align: "center" },
        { key: "user", label: pl("User") },
        { key: "account", label: pl("Account") },
        { key: "accountNo", label: pl("Account No"), align: "center" },
        { key: "narration", label: pl("Narration") },
        { key: "currency", label: pl("Currency"), align: "center" },
        { key: "debit", label: pl("Debit"), format: "number", align: "right" },
        { key: "credit", label: pl("Credit"), format: "number", align: "right" },
      ],
      rows,
      totalsRow: { debit: totalDebit, credit: totalCredit },
    });
  };

  const handleExportCsv = () => {
    try {
      const headers = [
        "Entry Serial",
        "Super Admin Serial",
        "Country Serial",
        "Branch Serial",
        "Date & Time",
        "Branch",
        "Country",
        "Account Code",
        "Account Name",
        "Roznamcha",
        "Details",
        "Currency",
        "Credit (Local)",
        "Debit (Local)",
        "Exchange Rate",
        "Credit (USD)",
        "Debit (USD)"
      ];
      const csvRows = [headers.join(",")];
      filteredRecentEntries.forEach((row) => {
        const lines = getDisplayLinesForEntry(row);
        lines.forEach((line) => {
          const isDebit = Number(line.debit || 0) > 0;
          const isCredit = Number(line.credit || 0) > 0;
          const creditLocal = isCredit ? Number(line.credit || 0) : 0;
          const debitLocal = isDebit ? Number(line.debit || 0) : 0;
          const amountVal = isDebit ? debitLocal : creditLocal;
          const lineCurr = String(line.currency || row.countries?.currency_code || branchCurrency || "AED").toUpperCase();
          const rawRate = line.exchange_rate ?? line.usd_rate ?? row.exchange_rate ?? currencyRateLookup[lineCurr] ?? (lineCurr === "USD" ? 1 : null);
          const rateNum = rawRate != null && Number(rawRate) > 0 ? Number(rawRate) : null;
          const lineUsdVal = line.usd_amount != null && Number(line.usd_amount) > 0
            ? Number(line.usd_amount)
            : lineCurr === "USD"
            ? amountVal
            : rateNum
            ? amountVal / rateNum
            : 0;
          const creditUsdVal = isCredit ? lineUsdVal : 0;
          const debitUsdVal = isDebit ? lineUsdVal : 0;

          const matchedLedger = line.ledger_id ? ledgers.find((l) => l.ledgerId === line.ledger_id || (l as any).id === line.ledger_id) : null;
          const accName = (line.accounts?.name || matchedLedger?.accountName || matchedLedger?.ledgerName || line.ledgers?.name || line.description || "").replace(/"/g, '""');
          const accCode = (line.accounts?.code || matchedLedger?.accountCode || matchedLedger?.ledgerCode || line.ledgers?.code || line.account_number || matchedLedger?.manualReferenceNumber || "").replace(/"/g, '""');
          const ctry = (row.countries?.name || selectedCountry?.name || "UAE").replace(/"/g, '""');
          const br = (row.city_branches?.name || row.country_branches?.name || "Main Branch").replace(/"/g, '""');
          const narration = (line.description || row.narration || "").replace(/"/g, '""');

          const dateStr = row.entry_date ? formatDisplayDateShort(String(row.entry_date).slice(0, 10)) : "";
          const timeStr = row.created_at ? new Date(row.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false }) : "";

          const rowVals = [
            `"${line.entry_serial_number || row.entry_serial_number || ""}"`,
            `"${row.super_admin_serial_number || ""}"`,
            `"${row.country_transaction_serial_number || ""}"`,
            `"${row.branch_transaction_serial_number || row.main_branch_transaction_serial || row.city_branch_transaction_serial || ""}"`,
            `"${dateStr} ${timeStr}"`,
            `"${br}"`,
            `"${ctry}"`,
            `"${accCode}"`,
            `"${accName}"`,
            `"${getRoznamchaCategoryLabel(row)} ${row.reference_no || row.journal_no || row.voucher_no || ""}"`,
            `"${narration}"`,
            `"${lineCurr}"`,
            `"${creditLocal}"`,
            `"${debitLocal}"`,
            `"${rateNum ? rateNum.toFixed(4) : "—"}"`,
            `"${creditUsdVal}"`,
            `"${debitUsdVal}"`
          ];
          csvRows.push(rowVals.join(","));
        });
      });
      const blob = new Blob([csvRows.join("\n")], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.setAttribute("href", url);
      link.setAttribute("download", `cash_roznamcha_entries_${todayIso()}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (e) {
      console.error("Export CSV error", e);
    }
  };

  const handleEditEntry = (row: any) => {
    const h = row.header || row;
    const lines = row.roznamcha_lines || row.lines || [];
    // A posting made by another module is corrected in that module, which updates this same entry.
    const sourceId = h.source_transaction_id ? encodeURIComponent(h.source_transaction_id) : "";
    if (sourceId && h.source_module === "local_purchase") {
      router.push(`/dashboard/purchase/local-purchase?edit=${sourceId}` as any);
      return;
    }
    if (sourceId && h.source_transaction_type === "purchase_booking_transfer") {
      router.push(`/dashboard/purchase/new-purchase-booking-order?id=${sourceId}&purchaseOrderNo=${encodeURIComponent(h.source_reference_no || "")}` as any);
      return;
    }
    // A booking adjustment stores its own entry id, so the order is found by its number.
    if (h.source_transaction_type === "purchase_booking_adjustment" && h.source_reference_no) {
      router.push(`/dashboard/purchase/new-purchase-booking-order?purchaseOrderNo=${encodeURIComponent(h.source_reference_no)}` as any);
      return;
    }
    // A sales receipt belongs to its sales bill; the Sales Payment Journal corrects both together.
    if (h.source_module === "sales" && h.source_transaction_type === "sales_payment") {
      router.push("/dashboard/journal/sales-order-payment/history" as any);
      return;
    }
    if (sourceId && h.source_transaction_type === "sales_transfer_to_payment") {
      router.push(`/dashboard/sales/new-sales-booking-order?id=${sourceId}` as any);
      return;
    }
    setEditEntryId(h.id || row.id);
    setShowPaymentWorkReport(true);
    suppressScopeResetRef.current = true;
    if (h.country_id) setCountryId(h.country_id);
    if (h.country_branch_id) setCountryBranchId(h.country_branch_id);
    if (h.city_branch_id) setCityBranchId(h.city_branch_id);
    
    setEntryDate(h.entry_date);
    setReferenceNo(h.reference_no || "");
    
    const narration = h.narration || "";
    setRemarks(parseNarrationRemarks(narration));
    
    const firstLine = lines[0];
    const secondLine = lines[1];
    
    if (firstLine) {
      setCounterLedgerId(firstLine.ledger_id);
      
      const type = firstLine.payment_entry_type || "";
      const isDebit = Number(firstLine.debit || 0) > 0 || ["cash_receipt", "bank_deposit", "debit"].includes(type);
      
      setPaymentMode(isDebit ? "DEBIT" : "CREDIT");
      
      let cat = "";
      if (["cash_receipt", "cash_payment"].includes(type)) {
        cat = "cash";
      } else if (["bank_deposit", "bank_cheque"].includes(type)) {
        cat = "bank";
      } else if (["debit", "credit"].includes(type)) {
        if (narration.includes("From:") && narration.includes("To:")) {
          cat = "transfer";
        } else if (narration.includes("Invoice Number:")) {
          cat = "invoice";
        } else {
          cat = "business";
        }
      }
      setPaymentType(cat as any);
      
      setTypeDetails(parseNarrationDetails(narration));
      
      const audit = parseAuditTrail(narration);
      if (audit) {
        setCurrency(audit.currency);
        setCalcAmount(audit.qty);
        setExchangeRate(audit.rate);
        setCalcOpOverride(audit.op);
        const amt = Number(firstLine.debit || firstLine.credit || 0);
        setFinalPayment(String(amt));
      } else {
        setCurrency(firstLine.currency || "");
        const amt = Number(firstLine.debit || firstLine.credit || 0);
        setFinalPayment(String(amt));
        setCalcAmount("");
        setExchangeRate("1");
        setCalcOpOverride(null);
      }
    }
    
    if (secondLine) {
      setCashLedgerId(secondLine.ledger_id);
    }
    
    setSavedSerials({
      superAdmin: h.super_admin_serial_number || row.super_admin_serial_number,
      country: h.country_transaction_serial_number || row.country_transaction_serial_number,
      branch: h.branch_transaction_serial_number || row.branch_transaction_serial_number
    });

    setActiveCreator(h.profiles?.full_name || row.profiles?.full_name || "System User");
    setActiveApprover(h.approver_profile?.full_name || row.approver_profile?.full_name || (h.status === "approved" ? tr("cef.approved", "Approved") : tr("cj.pending", "Pending")));
    setActiveStatus(h.status || row.status || "posted");
    
    setMessage(tr("cef.msg_editing_serials", "Editing entry — serials: {serials}").replace("{serials}", [h.super_admin_serial_number || row.super_admin_serial_number, h.country_transaction_serial_number || row.country_transaction_serial_number, h.branch_transaction_serial_number || row.branch_transaction_serial_number].filter(Boolean).join(" / ")));
    
    const formElement = document.querySelector("h3")?.closest(".Card") || document.querySelector(".Payment-Work-Entry-card");
    formElement?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  // Admin-only: "divide this entry" opens a saved entry for correction with the operation set to divide.
  const canUseDivideEntry = useMemo(() => {
    if (!session) return false;
    if (session.scopes?.isSuperAdmin || (session as any).isSuperAdmin) return true;
    return session.roles?.some((role) => role === "admin" || role.endsWith("_admin")) ?? false;
  }, [session]);

  const handleDivideEntry = (row: any) => {
    if (!canUseDivideEntry) return;
    handleEditEntry(row);
    setCalcOpOverride("div");
  };

  const handleEditLastEntry = async () => {
    if (!lastEntryId) return;
    try {
      const res = await apiGet<any>(`/api/erp/roznamcha/${lastEntryId}`);
      if (res.found && res.header) {
        handleEditEntry(res);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const searchParams = useSearchParams();
  const urlEntryId = searchParams.get("entryId") || searchParams.get("id");

  useEffect(() => {
    if (!urlEntryId) return;
    let alive = true;
    apiGet<any>(`/api/erp/roznamcha/${encodeURIComponent(urlEntryId)}`)
      .then((res) => {
        if (!alive) return;
        if (res?.found && res?.header) {
          handleEditEntry(res);
        }
      })
      .catch((err) => {
        console.error("Failed to auto-load roznamcha entry for edit:", err);
      });
    return () => { alive = false; };
  }, [urlEntryId]);

  const handleDeleteEntry = async (entryId: string) => {
    if (!entryId || !canEditOrDelete) return;
    const confirmed = window.confirm(t(lang, "roz.cef_confirm_delete_reversal", "Delete this entry by creating a reversal record?"));
    if (!confirmed) return;

    try {
      setMessage(null);
      const res = await fetch(`/api/erp/roznamcha/${entryId}`, { method: "DELETE" });
      if (!res.ok) {
        const errText = await res.text();
        setMessage(tr("cef.msg_delete_failed", "Failed to delete entry: {error}").replace("{error}", errText), true);
        return;
      }
      setMessage(tr("cef.msg_deleted", "Entry deleted successfully."));
      setActiveRowMenuId(null);
      fetchRecentEntries();
      fetchCashSummary();
    } catch (error: any) {
      setMessage(tr("cef.msg_delete_failed", "Failed to delete entry: {error}").replace("{error}", error?.message || tr("cef.msg_unknown_error", "Unknown error")), true);
    }
  };
  // Switching the entry currency keeps the same money (see changeEntryCurrency above).
  async function save() {
    if (savingRef.current) return null;
    savingRef.current = true;
    setMessage(null);
    setLastEntryId(null);

    if (!canSave) {
      // Bring the field the reason names onto the screen (it sits in Roznamcha Details, above the footer on phones).
      if (!paymentType) document.getElementById("cash-entry-roz-category")?.scrollIntoView({ block: "center" });
      setMessage(postBlockReason ?? tr("cef.msg_need_all", "Please select account, Debit/Credit transaction type, currency, and amount."), true);
      savingRef.current = false;
      return null;
    }


    // A save reverses an existing entry only when the user is correcting it (edit mode) and confirms it.
    // A plain save never reverses anything: it posts exactly one new entry.
    const correctingEntryId = editEntryId;
    if (correctingEntryId && !window.confirm(tr("cef.confirm_correct_entry", "Save this correction? The saved entry will be reversed (kept in the ledger and audit trail) and this corrected entry will replace it in the list. Cancel keeps the saved entry unchanged."))) {
      savingRef.current = false;
      return null;
    }

    // Voucher / Journal numbers are generated automatically; do not ask the user to enter them.
    const effectiveVoucher = generateCode("V");
    const effectiveJournal = generateCode("J");

    setSaving(true);
    try {
      let auditTrail = "";
      const auditCurrency = (targetAccountCurrency || branchCurrency || "").toUpperCase();
      if (!isLocalCurrency && calcFinal !== null) {
        const opSymbol = calcOp === "mul" ? "×" : "÷";
        const rateSourceLabel = exchangeRateSource === "approved" ? "Approved daily rate" : "Manual rate (no approved rate for this date)";
        auditTrail = `[Audit Trail - Qty: ${calcAmount} | Currency: ${currency.toUpperCase()} | Rate: ${exchangeRate} | Op: ${opSymbol} | Converted: ${amount.toFixed(2)} ${auditCurrency} | Rate Source: ${rateSourceLabel}${exchangeRateEffectiveAt ? ` ${exchangeRateEffectiveAt}` : ""}]`;
      } else {
        auditTrail = `[Audit Trail - Final Amount: ${amount.toFixed(2)} ${auditCurrency} (Local Currency Entry)]`;
      }
      const combinedNarration = remarks.trim();
      const finalNarration = `${combinedNarration.trim()}\n${auditTrail}`;
      
      const isCrossBranch = Boolean(selectedCrossBranchAccount) || Boolean(
        selectedLookupLedger && (
          (selectedLookupLedger.cityBranchId && cityBranchId && selectedLookupLedger.cityBranchId !== cityBranchId) ||
          (selectedLookupLedger.countryBranchId && countryBranchId && selectedLookupLedger.countryBranchId !== countryBranchId)
        )
      );

      let effectivePostingType = postingType || "branch";
      if (!isCrossBranch) {
        if (selectedCounterLedger?.scope === "super_admin") effectivePostingType = "super_admin";
        else if (selectedCounterLedger?.scope === "country") effectivePostingType = "country";
        else if (selectedCounterLedger?.scope === "main_branch" || selectedCounterLedger?.scope === "city_branch" || selectedCounterLedger?.scope === "country_branch" || selectedCounterLedger?.scope === "branch") effectivePostingType = "branch";
      }

      // Preserve Branch A as originating branch (never allow recipient branch to overwrite)
      const effectiveCountryId = countryId || null;
      const effectiveCountryBranchId = countryBranchId || null;
      const effectiveCityBranchId = cityBranchId || null;

      const lineRateSource = isLocalCurrency ? "base" : (exchangeRateSource === "approved" ? "approved" : "manual");
      const postingLines: any[] = [
        {
          paymentEntryType: roznamchaBookType === "bank" ? (paymentMode === "DEBIT" ? "bank_cheque" : "bank_deposit") : (paymentMode === "DEBIT" ? "cash_payment" : "cash_receipt"),
          enterpriseAccountId: selectedCrossBranchAccount?.id || selectedCounterLedger?.accountId || null,
          ledgerId: counterLedgerId || "",
          description: finalNarration.trim() ? finalNarration.trim() : undefined,
          debit: paymentMode === "DEBIT" ? amount : 0,
          credit: paymentMode === "CREDIT" ? amount : 0,
          currency: targetAccountCurrency.trim().toUpperCase(),
          exchangeRate: Number(exchangeRate),
          rateSource: lineRateSource,
          entryCurrency: normalizedCurrency || null,
          accountNumber: selectedCrossBranchAccount?.accountNumber || selectedCrossBranchAccount?.code || selectedCounterLedger?.accountCode || selectedCounterLedger?.rawAccountCode || null,
          manualReferenceNumber: selectedCounterLedger?.manualReferenceNumber || null,
          customerNumber: selectedCrossBranchAccount?.accountNumber || selectedCounterLedger?.customerNumber || null,
          countrySerialNumber: selectedCounterLedger?.countrySerialNumber || null,
          branchSerialNumber: selectedCounterLedger?.branchSerialNumber || null
        }
      ];

      // Manual Cash Roznamcha entries post ONE visible line on the side the user selected (DR or CR). No
      // automatic opposite-side offset line is added here; the other side is entered later as its own entry.
      // Automatic transfers from other ERP modules post their own legs through their own routes.

      const payload = {
        mode: "post" as const,
        type: effectivePostingType,
        countryId: effectivePostingType === "super_admin" ? null : effectiveCountryId,
        countryBranchId: (effectivePostingType === "super_admin" || effectivePostingType === "country") ? null : effectiveCountryBranchId,
        cityBranchId: (effectivePostingType === "super_admin" || effectivePostingType === "country") ? null : effectiveCityBranchId,
        entryDate,
        roznamchaBookType,
        journalNo: effectiveJournal,
        voucherNo: effectiveVoucher,
        paymentMethodId: null,
        referenceNo: referenceNo.trim() ? referenceNo.trim() : undefined,
        narration: finalNarration.trim() ? finalNarration.trim() : undefined,
        originalLanguage: lang,
        sourceModule: "cash_entry",
        sourceTransactionType: roznamchaType,
        sourceReferenceNo: roznamchaNumber,
        paymentDetails: {
          roznamchaBookType,
          paymentType: paymentMode === "DEBIT" ? "money_paid" : "money_received",
          roznamchaCategory: paymentType || null,
          paymentMode,
          quantity: 1,
          finalAmount: amount,
          currency,
          exchangeRate: Number(exchangeRate),
          exchangeRateSource,
          exchangeRateEffectiveAt,
          counterLedgerId,
          receiverSenderName: typeDetails.receiverSenderName ?? typeDetails.receiver ?? null,
          mobileNumber: typeDetails.mobileNumber ?? null,
          whatsappNumber: typeDetails.whatsappNumber ?? null,
          idCardCopyName: typeDetails.idCardCopyName ?? null,
          bankId: typeDetails.bankId ?? null,
          bankName: typeDetails.bankName ?? null,
          bankAccount: typeDetails.bankAccount ?? null,
          transferReferenceNumber: typeDetails.transferReferenceNumber ?? typeDetails.refNo ?? typeDetails.ref ?? null,
          paymentReference: typeDetails.transferReferenceNumber ?? typeDetails.refNo ?? typeDetails.ref ?? null,
          paymentDate: typeDetails.payDate ?? null,
          bankAttachmentName: typeDetails.bankAttachmentName ?? null,
          receiver: typeDetails.receiverSenderName ?? typeDetails.receiver ?? null,
          purpose: typeDetails.purpose ?? null,
          transferFrom: typeDetails.from ?? null,
          transferTo: typeDetails.to ?? null,
          businessName: typeDetails.businessName ?? typeDetails.bizName ?? null,
          invoiceNumber: typeDetails.invoiceNumber ?? null,
          invoiceName: typeDetails.invoiceName ?? null,
          receiptNumber: typeDetails.receiptNumber ?? null,
          attachmentName: attachmentFile?.name ?? null,
          transferType: typeDetails.transferType ?? null,
          invoiceType: typeDetails.invoiceType ?? null,
          purchaseInfo: typeDetails.purchaseInfo ?? null,
          transferInfo: typeDetails.transferInfo ?? null
        },
        lines: postingLines
      };

      const res = await apiPost<RoznamchaPostResponse>("/api/erp/roznamcha", payload);
      // The corrected entry is posted first, so a failed save never reverses the original. Only then is the
      // confirmed correction's original reversed; the reversal stays in the ledger and audit trail and is hidden
      // from the active list, so the corrected entry is the only active row.
      let reverseError: string | null = null;
      if (correctingEntryId) {
        try {
          const delRes = await fetch(`/api/erp/roznamcha/${correctingEntryId}`, { method: "DELETE" });
          if (!delRes.ok) reverseError = await delRes.text();
        } catch (e: any) {
          reverseError = String(e?.message || "");
        }
      }
      setLastEntryId(res.entryId ?? null);
      setEditEntryId(null);
      const incrementSerial = (serial: string | null | undefined) => {
        if (!serial) return null;
        const parts = serial.split("-");
        if (parts.length === 2) {
          const num = parseInt(parts[1], 10);
          if (!isNaN(num)) {
            return `${parts[0]}-${(num + 1).toString().padStart(parts[1].length, "0")}`;
          }
        }
        return serial;
      };

      setSavedSerials({
        superAdmin: incrementSerial(res.superAdminSerialNumber),
        country: incrementSerial(res.countryTransactionSerialNumber),
        branch: incrementSerial(res.branchTransactionSerialNumber),
        mainBranch: incrementSerial((res as any).mainBranchTransactionSerialNumber),
        cityBranch: incrementSerial((res as any).cityBranchTransactionSerialNumber),
        entrySerial: incrementSerial((res as any).entrySerialNumber)
      });
      const roleName = session?.roles?.[0] ? session.roles[0].replace(/_/g, " ").replace(/\b\w/g, l => l.toUpperCase()) : "User";
      setActiveCreator(`${session?.user?.fullName || "System User"} | ${roleName}`);
      setActiveApprover(res.balanced ? tr("cef.auto_approved", "System / Auto Approved") : tr("cj.pending", "Pending"));
      setActiveStatus("posted");
      const serialText = [res.superAdminSerialNumber, res.countryTransactionSerialNumber, res.branchTransactionSerialNumber, (res as any).mainBranchTransactionSerialNumber, (res as any).cityBranchTransactionSerialNumber, (res as any).entrySerialNumber]
        .filter(Boolean)
        .join(" / ");
      if (reverseError) {
        setMessage(tr("cef.msg_reverse_pending", "Corrected entry saved, but the old entry could not be reversed: {error}. Reverse the old entry from the list.").replace("{error}", reverseError), true);
      } else {
        setMessage(tr("cef.msg_saved_serials", "Saved successfully. Serials: {serials}").replace("{serials}", serialText || res.entryId || "—"));
      }
      window.dispatchEvent(
        new CustomEvent("erp:posting-saved", {
          detail: { source: "roznamcha", entryId: res.entryId ?? null }
        })
      );
      onSaved?.(res.entryId ?? null);
      // Link the AI intake document to the real roznamcha entry it produced
      // (job → 'linked', draft → 'consumed'). Never fails the user's save.
      if (intakeDraft.draft && res.entryId) {
        void intakeDraft.consume(res.entryId);
        setIntakeApplied(false);
        setIntakeBannerDismissed(true);
      }
      fetchRecentEntries();
      fetchCashSummary();
      // Auto-clear form fields for next entry and close modal
      setShowPaymentWorkReport(false);
      setEditEntryId(null);
      setCounterLedgerId("");
      setSelectedLookupLedger(null);
      setCalcAmount("");
      setCalcPrice("");
      setReferenceNo("");
      setRemarks("");
      setTypeDetails({});
      setDestAccountId(""); setTransferDestScope("same_branch");
      setAttachmentFile(null);
      setFinalPayment("");

      return res.entryId ?? null;
    } catch (e: any) {
      setMessage(e?.message || tr("cef.msg_save_failed", "Save failed"), true);
      return null;
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  const countryOptions: SearchSelectOption[] = useMemo(
    () => countries.map((c) => ({ value: c.id, label: `${c.name} (${c.currency_code})` })),
    [countries]
  );

  const mainBranchOptions: SearchSelectOption[] = useMemo(
    () => mainBranches.map((b) => ({ value: b.id, label: `${b.name} (${b.code})` })),
    [mainBranches]
  );

  const cityBranchOptions: SearchSelectOption[] = useMemo(
    () => cityBranches.map((b) => ({ value: b.id, label: `${b.city_name} - ${b.name} (${b.code})` })),
    [cityBranches]
  );

  // (branchCurrency / isLocalCurrency / targetAccountCurrency are already declared earlier in this
  //  component near the top; the duplicate re-declarations that were here caused a build failure.)

  const actionButtons = (
    <div id="erp-page-actions-portal-content" className="flex flex-wrap items-center gap-1.5 sm:gap-2">
      {/* 1. General Roznamcha Reports */}
      <RoznamchaReportsDropdown lang={lang} />

      {/* 2. Date: calendar, Previous / Next day, Today and From – To (all three Roznamcha views share this control) */}
      {renderDateNav()}

      {/* 3. Serial Info */}
      <div className="relative inline-block">
        <button
          type="button"
          onClick={() => setShowSerialsDropdown((prev) => !prev)}
          className={cn(
            "inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-bold transition cursor-pointer shadow-2xs",
            showSerialsDropdown
              ? "border-blue-400 bg-blue-100 text-blue-800 dark:border-blue-600 dark:bg-blue-900/60 dark:text-blue-200"
              : "border-blue-200 bg-blue-50/80 text-blue-700 hover:bg-blue-100/80 dark:border-blue-800 dark:bg-blue-950/50 dark:text-blue-300"
          )}
          title={tr("cj.serialInfoBtn", "Serial Info")}
        >
          <Info className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
          <span className="whitespace-nowrap">{tr("cj.serialInfoBtn", "Serial Info")}</span>
        </button>
        {showSerialsDropdown && (
          <div
            className="absolute start-0 top-full z-50 mt-1.5 w-72 rounded-xl border border-slate-200 bg-white p-3 shadow-xl dark:border-slate-800 dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800 mb-2 font-bold text-slate-800 dark:text-slate-200">
              <span className="flex items-center gap-1.5">
                <Info className="h-3.5 w-3.5 text-blue-600" />
                <span>{tr("cj.currentRunningNumbers", "Current Running Numbers")}</span>
              </span>
              <button
                type="button"
                onClick={() => setShowSerialsDropdown(false)}
                className="text-slate-400 hover:text-slate-600 text-xs cursor-pointer"
              >
                ✕
              </button>
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 font-semibold">{tr("cj.superAdminSerialLabel", "Super Admin Serial")}</span>
                <span className="font-mono font-bold text-blue-700 bg-blue-50 dark:bg-blue-950/50 px-2 py-0.5 rounded border border-blue-200 dark:border-blue-800 text-[11px]" dir="ltr">
                  {savedSerials?.superAdmin || liveSerials.superAdmin || "—"}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 font-semibold">{tr("cj.countrySerialLabel", "Country Serial")}</span>
                <span className="font-mono font-bold text-emerald-700 bg-emerald-50 dark:bg-emerald-950/50 px-2 py-0.5 rounded border border-emerald-200 dark:border-emerald-800 text-[11px]" dir="ltr">
                  {savedSerials?.country || liveSerials.country || "—"}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 font-semibold">{tr("cj.branchSerialLabel", "Branch Serial")}</span>
                <span className="font-mono font-bold text-indigo-700 bg-indigo-50 dark:bg-indigo-950/50 px-2 py-0.5 rounded border border-indigo-200 dark:border-indigo-800 text-[11px]" dir="ltr">
                  {(savedSerials as any)?.cityBranch || savedSerials?.branch || liveSerials.cityBranch || liveSerials.branch || "—"}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-100 dark:border-slate-800">
                <span className="text-slate-700 dark:text-slate-300 font-bold">{tr("cj.currentBranchEntrySerial", "Entry Serial")}</span>
                <span className="font-mono font-black text-orange-950 dark:text-orange-100 bg-orange-100 dark:bg-orange-950/60 px-2 py-0.5 rounded border border-orange-300 dark:border-orange-700 text-[11px]" dir="ltr">
                  {(savedSerials as any)?.entrySerial || liveSerials.entrySerial || "—"}
                </span>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* 4. All Countries */}
      <div className="relative inline-flex h-8 items-center rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 shadow-2xs">
        <Globe className="h-3.5 w-3.5 text-slate-500 me-1.5 shrink-0" />
        <select
          value={isSuperAdmin ? topCountryFilter : countryId}
          disabled={loadingCountries || (!isSuperAdmin && effectiveScopeMode !== "super_admin")}
          onChange={(e) => {
            const val = e.target.value;
            if (isSuperAdmin) {
              setTopCountryFilter(val);
              setTopBranchFilter("all");
              if (val !== "all") {
                setCountryId(val);
                const cObj = countries.find((c) => c.id === val);
                setCashPositionCountryFilter((cObj as any)?.iso2 || val);
              } else {
                setCashPositionCountryFilter("all");
              }
            } else {
              setCountryId(val);
            }
          }}
          className="bg-transparent pr-4 text-xs font-bold text-slate-800 dark:text-slate-200 outline-none appearance-none cursor-pointer max-w-[130px] truncate"
        >
          {isSuperAdmin && (
            <option value="all" className="text-slate-900">
              {t(lang, "roz.all_countries", "All Countries")}
            </option>
          )}
          {countries.map((c) => (
            <option key={c.id} value={c.id} className="text-slate-900">
              {c.name}
            </option>
          ))}
        </select>
        <ChevronDown className="pointer-events-none absolute right-1.5 h-3 w-3 text-slate-400" />
      </div>

      {/* 5. All Branches */}
      <div className="relative inline-flex h-8 items-center rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 shadow-2xs">
        <Building2 className="h-3.5 w-3.5 text-slate-500 me-1.5 shrink-0" />
        <select
          value={(isSuperAdmin || isCountryAdmin) ? topBranchFilter : cityBranchId}
          onChange={(e) => {
            const val = e.target.value;
            if (isSuperAdmin || isCountryAdmin) {
              setTopBranchFilter(val);
              if (val !== "all") {
                const matched = allFilterBranches.find((b) => b.id === val);
                if (matched?.countryId && matched.countryId !== countryId) {
                  setCountryId(matched.countryId);
                }
                setCityBranchId(val);
              }
            } else {
              setCityBranchId(val);
            }
          }}
          className="bg-transparent pr-4 text-xs font-bold text-slate-800 dark:text-slate-200 outline-none appearance-none cursor-pointer max-w-[140px] truncate"
        >
          {(isSuperAdmin || isCountryAdmin) && (
            <option value="all" className="text-slate-900">
              {tr("cj.fAllBranches", "All Branches")}
            </option>
          )}
          {allFilterBranches.map((b) => (
            <option key={b.id} value={b.id} className="text-slate-900">
              {b.name} {b.code ? `(${b.code})` : ""}
            </option>
          ))}
        </select>
        <ChevronDown className="pointer-events-none absolute right-1.5 h-3 w-3 text-slate-400" />
      </div>

      {/* 6. Refresh */}
      <button
        type="button"
        onClick={() => {
          fetchRecentEntries();
          fetchCashSummary();
          fetchSummaryOverview();
          fetchDailyRate();
          fetchAllDailyExchangeRates();
        }}
        title={t(lang, "common.refresh", "Refresh")}
        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-blue-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 transition cursor-pointer shadow-2xs"
      >
        <RefreshCw className={cn("h-3.5 w-3.5", (loadingEntries || loadingOverview || loadingExchangeModule) ? "animate-spin text-blue-600" : "")} />
      </button>

      {/* 7. Filters */}
      <CjFiltersButton lang={lang} count={cjActiveFilterCount(journalFilters)} onClick={() => setShowJournalFilters(true)} />

      {/* 8. Search */}
      <div className="relative">
        <Search className="pointer-events-none absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
        <input
          value={tableSearchQuery}
          onChange={(e) => setTableSearchQuery(e.target.value)}
          placeholder={t(lang, "roz.search_entries_placeholder", "Search entries...")}
          aria-label={t(lang, "roz.search_entries_placeholder", "Search entries...")}
          className="h-8 w-[150px] sm:w-[170px] rounded-lg border border-slate-200 bg-white ps-8 pe-2.5 text-xs text-slate-900 placeholder:text-slate-400 outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100 shadow-2xs"
        />
      </div>

      {/* 9. New Entry */}
      <Button
        type="button"
        size="sm"
        className="h-8 gap-1.5 rounded-lg px-3.5 text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white shadow-2xs transition-all"
        onClick={() => {
          resetPaymentDraft();
          setEditEntryId(null);
          setShowNewRoznamchaEntryCard(true);
          setShowPaymentWorkReport(false);
          const el = document.getElementById("new-roznamcha-entry-card");
          if (el) el.scrollIntoView({ behavior: "smooth" });
        }}
      >
        <Plus className="h-4 w-4" />
        {t(lang, "roz.new_entry", "New Entry")}
      </Button>

      {/* 10. Actions (⋮) — shown in the white page strip next to Back (owner, 25 Dec 2026) */}
      <PageStripActions testId="cj-strip-actions">
      <CjActionsMenu
        lang={lang}
        items={[
          {
            key: "print",
            label: t(lang, "common.print", "Print"),
            icon: <Printer className="h-4 w-4" />,
            onClick: () => handlePrintRegister(true)
          },
          {
            key: "pdf",
            label: t(lang, "urs.a_download_pdf", "Download PDF"),
            icon: <Download className="h-4 w-4" />,
            onClick: () => handlePrintRegister(false)
          },
          {
            key: "export",
            label: t(lang, "common.export", "Export CSV"),
            icon: <Download className="h-4 w-4" />,
            onClick: () => handleExportCsv()
          },
          // Branch Admin only (prototype r5): the user's OWN password, changed through the existing secure profile flow
          // (email-link reset). Nothing is read, shown or sent from here.
          ...(effectiveScopeMode === "branch" && !isSuperAdmin ? [{
            key: "change-password",
            label: t(lang, "roz2.change_password", "Change Password"),
            icon: <Lock className="h-4 w-4" />,
            onClick: () => { window.location.assign("/dashboard/settings/profile"); }
          }] : [])
        ]}
      />
      </PageStripActions>
    </div>
  );


  const viewScopeLabel =
    effectiveScopeMode === "super_admin" ? tr("cj.roleSuperAdmin", "Super Admin") : effectiveScopeMode === "country" ? translateHeader(lang, "Country") : translateHeader(lang, "City");
  const hasFixedCityScope = Boolean(!isSuperAdmin && session?.scopes?.cityBranchIds?.length);
  const showScopeSelectors = effectiveScopeMode !== "branch" || isSuperAdmin || !hasFixedCityScope;
  const showCountrySelector = effectiveScopeMode === "super_admin" || isSuperAdmin;

  const saUsdRate = useMemo(() => {
    if (!dailyUsdRates) return null;
    return paymentMode === "DEBIT"
      ? (dailyUsdRates.debitRate || dailyUsdRates.buyingRate)
      : (dailyUsdRates.creditRate || dailyUsdRates.sellingRate);
  }, [dailyUsdRates, paymentMode]);

  const saUsdAmount = useMemo(() => {
    if (!saUsdRate || saUsdRate <= 0) return null;
    return amount / saUsdRate;
  }, [amount, saUsdRate]);

  // Enforce currency rules and keep derived fields in sync with the reference behavior.
  useEffect(() => {
    const selected = normalizedCurrency;

    if (!selected) {
      setCurrencyError(false);
      setCalcAmount("");
      setCalcPrice("");
      setFinalPayment("");
      setExchangeRate("1");
      setExchangeRateSource("default");
      setExchangeRateEffectiveAt(null);
      return;
    }

    if (!allowedCurrencies.has(selected)) {
      setCurrencyError(true);
      setCalcAmount("");
      setCalcPrice("");
      setFinalPayment("");
      setExchangeRate("1");
      setExchangeRateSource("default");
      setExchangeRateEffectiveAt(null);
      return;
    }

    setCurrencyError(false);
     
  }, [allowedCurrencies, normalizedCurrency]);

  // Authoritative daily rate is managed by fetchDailyRate() via /api/erp/currency/daily-rate
  useEffect(() => {
    if (!normalizedCurrency || !allowedCurrencies.has(normalizedCurrency)) return;
    if (!countryId) return;
  }, [branchCurrency, countryBranchId, countryId, isLocalCurrency, normalizedCurrency]);

  const branchFullName = [
    selectedCountry?.name ? `${selectedCountry.name} (${branchCurrency})` : null,
    selectedMainBranch?.name ? `${selectedMainBranch.name} (${selectedMainBranch.code})` : null,
    selectedCityBranch?.name ? `${selectedCityBranch.city_name} - ${selectedCityBranch.name} (${selectedCityBranch.code})` : null
  ]
    .filter(Boolean)
    .join(" | ");

  const scopeTitle = `${viewScopeLabel} Scope`;
  const scopeAccessText =
    effectiveScopeMode === "super_admin"
      ? "Global cash entry access across countries, branches, cities, reports, and audit."
      : effectiveScopeMode === "country"
        ? "Country-level cash entry access filtered to assigned country, branches, cities, approvals, and reports."
        : "City-level cash entry access filtered to assigned city branch operations and transactions.";

  const accountOptions = useMemo(() => {
    // Authorized country account codes across PK, AE, AF, IN
    const ALLOWED_COUNTRY_ACCOUNT_CODES = new Set([
      "PAK-CORP-GEN-001", "CT-INTER-PK",
      "UAE-CORP-GEN-001", "CT-INTER-AE",
      "AFG-CORP-GEN-001", "CT-INTER-AF",
      "IND-CORP-GEN-001", "0005-IND-HUB", "CT-INTER-IN"
    ]);

    // Filter user accounts: Include user-created accounts and all 4 authorized Country Accounts
    const userAccounts = ledgers.filter((row) => {
      const code = (row.accountCode || row.ledgerCode || "").toUpperCase();
      const rawCode = (row.rawAccountCode || "").toUpperCase();
      const name = (row.accountName || row.ledgerName || "").toLowerCase();

      // Explicitly allow authorized Country Accounts
      const isCountryAcc =
        ALLOWED_COUNTRY_ACCOUNT_CODES.has(code) ||
        ALLOWED_COUNTRY_ACCOUNT_CODES.has(rawCode) ||
        (row as any).isCountryAccount === true ||
        (row as any).branchType === "Country" ||
        code.startsWith("CT-INTER-") ||
        code.startsWith("PAK-CORP-") ||
        code.startsWith("UAE-CORP-") ||
        code.startsWith("AFG-CORP-") ||
        code.startsWith("IND-CORP-");

      if (isCountryAcc) return true;

      // Exclude automatic internal branch system ledgers
      if (
        code.startsWith("BR-BANK") ||
        code.startsWith("BR-CASH") ||
        code.startsWith("CT-MAIN") ||
        code.startsWith("CT-INVEST") ||
        // Name-based rules only hit auto-generated system ledgers. A real,
        // user-created account (it has an account id) such as an investment
        // account must stay selectable for DR/CR entries.
        (!row.accountId &&
          (name.includes("main branch cash") ||
            name.includes("main branch bank") ||
            name.includes("investment account") ||
            name.includes("inter-city branch clearing") ||
            name.includes("investment clearing")))
      ) {
        return false;
      }

      // Must be an actual user-created account or ledger
      return Boolean(row.accountId || row.accountCode || row.ledgerId);
    });

    // Sort A to Z by account code and name
    const sorted = [...userAccounts].sort((a, b) => {
      const codeA = (a.accountCode || a.ledgerCode || "").toLowerCase();
      const codeB = (b.accountCode || b.ledgerCode || "").toLowerCase();
      if (codeA && codeB) return codeA.localeCompare(codeB, undefined, { numeric: true, sensitivity: "base" });
      const nameA = (a.accountName || a.ledgerName || "").toLowerCase();
      const nameB = (b.accountName || b.ledgerName || "").toLowerCase();
      return nameA.localeCompare(nameB);
    });

    return sorted.map((row) => {
      const code = row.accountCode || row.ledgerCode || "";
      const rawCode = row.rawAccountCode || "";
      const name = row.accountName || row.ledgerName || "";
      const manualRef = row.manualReferenceNumber ? ` [Ref: ${row.manualReferenceNumber}]` : "";
      const branchName = row.cityBranchName || row.countryBranchName || "";
      const country = row.countryName || "";
      const locPart = branchName ? ` (${branchName})` : country ? ` (${country})` : "";
      const curr = row.ledgerCurrency ? ` • ${row.ledgerCurrency}` : "";
      const kind = row.accountKind ? ` [${row.accountKind.toUpperCase()}]` : "";
      // The picker reads in the viewer's language: account / branch names and the account kind follow it (the saved codes do not).
      const shownName = autoLocalizeName(name, lang).text;
      const shownLoc = branchName ? ` (${autoLocalizeName(branchName, lang).text})` : country ? ` (${localizeCountryName(country, lang)})` : "";
      const shownKind = row.accountKind ? ` [${printLabel(String(row.accountKind).charAt(0).toUpperCase() + String(row.accountKind).slice(1).toLowerCase(), lang)}]` : "";
      const label = `${code ? `${code} — ` : ""}${shownName}${manualRef}${shownLoc}${curr}${shownKind}`;

      // Country keywords matching for searches like "Pakistan", "Afghanistan", "India", "Dubai", "UAE", "PK", "AF", "IN", "AE"
      const upperCode = (code || "").toUpperCase();
      const lowerName = (name || "").toLowerCase();
      const lowerCtry = (country || "").toLowerCase();

      const isPak = upperCode.includes("PAK") || upperCode.includes("-PK") || lowerCtry.includes("pakistan") || lowerName.includes("pakistan");
      const isUae = upperCode.includes("UAE") || upperCode.includes("-AE") || lowerCtry.includes("emirates") || lowerCtry.includes("uae") || lowerName.includes("dubai") || lowerName.includes("emirates");
      const isAfg = upperCode.includes("AFG") || upperCode.includes("-AF") || lowerCtry.includes("afghanistan") || lowerName.includes("afghanistan") || lowerName.includes("kabul");
      const isInd = upperCode.includes("IND") || upperCode.includes("-IN") || lowerCtry.includes("india") || lowerName.includes("india") || lowerName.includes("delhi") || lowerName.includes("mumbai");

      const countrySynonyms = [
        isPak ? "Pakistan Pakistani Pak PK" : "",
        isUae ? "UAE United Arab Emirates Emirates Dubai Abu Dhabi AE" : "",
        isAfg ? "Afghanistan Afghan Kabul AF" : "",
        isInd ? "India Indian Bharat IN" : "",
        upperCode.startsWith("CT-INTER-") || (row as any).isCountryAccount ? "Country Account Inter Country Inter-Country" : ""
      ].filter(Boolean).join(" ");

      const keywords = `${code} ${rawCode} ${row.manualReferenceNumber || ""} ${row.customerNumber || ""} ${name} ${row.companyName || ""} ${branchName} ${country} ${countrySynonyms} ${row.ledgerCurrency || ""} ${row.accountKind || ""}`;

      return {
        value: row.ledgerId,
        label,
        keywords,
        primaryText: name,
        secondaryText: `${locPart ? `${locPart} • ` : ""}${manualRef ? `${manualRef} • ` : ""}${curr || ""}`.trim(),
        code: code,
        country: country || (isPak ? "Pakistan" : isUae ? "United Arab Emirates" : isAfg ? "Afghanistan" : isInd ? "India" : undefined),
        branch: branchName
      };
    });
  }, [ledgers, lang]);

  return (
    <div className="dgt-cj mx-auto w-full bg-[#f8fbff] dark:bg-slate-950/40 text-slate-950 dark:text-slate-50 min-h-screen">
      {/* Page header — the demo kit's thin blue top bar carrying the same toolbar (reports, date, serial info, filters, search, new entry) */}
      <DemoTopBar className="mx-2 mt-2.5 mb-2.5 sm:mx-4" icon={<Table2 />} title={pageTitle}>
        {/* Owner 26-Dec-2026: the toolbar sits in the white strip next to Back (stays here when the strip is not on screen) */}
        <PageStripActions testId="cj-strip-toolbar"><div className="text-slate-900">{actionButtons}</div></PageStripActions>
      </DemoTopBar>
      <CjFiltersDialog
        lang={lang}
        open={showJournalFilters}
        onClose={() => setShowJournalFilters(false)}
        value={journalFilters}
        onApply={setJournalFilters}
        currencies={journalFilterChoices.currencies}
        branches={journalFilterChoices.branches}
      />

      {/* Super Admin Scope Modal */}
      {isSuperAdmin && showScopeModal && (
        <SimpleModal
          onClose={() => setShowScopeModal(false)}
          title={t(lang, "roz.select_working_scope_title", "Super Admin: Select Working Scope")}
          className="max-w-md"
        >
          <div className="space-y-4 p-2">
            <p className="text-xs text-slate-600 dark:text-slate-400">
              {t(lang, "roz.select_scope_subtitle", "Please select the Country and Branch you want to work in for Cash Entry.")}
            </p>
            <div className="space-y-3">
              <div>
                <Label className="text-xs font-black">{t(lang, "common.country", "Country")}</Label>
                <select
                  value={countryId}
                  onChange={(e) => setCountryId(e.target.value)}
                  className="mt-1 h-10 w-full rounded-md border border-input bg-background px-3 text-xs font-semibold outline-none"
                >
                  <option value="">{t(lang, "roz.select_country_placeholder", "Select Country...")}</option>
                  {countries.map((c) => (
                    <option key={c.id} value={c.id}>{c.name} ({c.currency_code})</option>
                  ))}
                </select>
              </div>
              <div>
                <Label className="text-xs font-black">{t(lang, "roz.branch_category", "Branch Category")}</Label>
                <select
                  value={branchCategory}
                  onChange={(e) => {
                    setBranchCategory(e.target.value as "business" | "agent");
                    setCityBranchId("");
                  }}
                  className="mt-1 h-10 w-full rounded-md border border-input bg-background px-3 text-xs font-semibold outline-none"
                >
                  <option value="business">🏢 {t(lang, "roz.business_branch", "Business Branch")}</option>
                  <option value="agent">🚢 {t(lang, "roz.clearing_agent_branch", "Clearing Agent")}</option>
                </select>
              </div>
              <div>
                <Label className="text-xs font-black">{t(lang, "common.branch", "Branch")}</Label>
                <select
                  value={countryBranchId}
                  onChange={(e) => setCountryBranchId(e.target.value)}
                  disabled={!countryId}
                  className="mt-1 h-10 w-full rounded-md border border-input bg-background px-3 text-xs font-semibold outline-none"
                >
                  <option value="">{t(lang, "roz.select_branch_placeholder", "Select Branch...")}</option>
                  {(cityBranches.length > 0 ? cityBranches : mainBranches).map((b) => (
                    <option key={b.id} value={b.id}>{b.name} ({(b as any).code || ""})</option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        </SimpleModal>
      )}

      {/* ============================================================
          Branch-Wise Cash Summary (mandatory, always visible at top).
          Totals for the selected Country + Branch + Date, sourced from the
          get_branch_cash_summary DB function; auto-refreshes after each save.
      ============================================================ */}


      {/* ============================================================
          NEW ROZNAMCHA ENTRY MODAL (MATCHING EXACT REFERENCE IMAGE)
          Centered modal dialog with backdrop blur, max-w-5xl, and tight layout
      ============================================================ */}
      {mounted && showNewRoznamchaEntryCard && (
        <RoznamchaEntryDialog
          title={translateHeader(lang, "New Roznamcha Entry")}
          description="Record Cash/Bank/Business transaction in Roznamcha"
          closeLabel={tr("utask.close", "Close")}
          busy={saving}
          onClose={() => {
            setShowNewRoznamchaEntryCard(false);
            setEditEntryId(null);
          }}
        >
          {/* Validation or Result Notice */}
          {message && (
            <div
              className={`mt-4 rounded-xl border px-4 py-2.5 text-xs font-semibold flex items-center gap-2 ${
                messageIsError
                  ? "border-rose-200 bg-rose-50 text-rose-900 dark:bg-rose-950/20 dark:border-rose-800 dark:text-rose-400"
                  : "border-emerald-200 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/20 dark:border-emerald-800 dark:text-emerald-400"
              }`}
            >
              <CheckCircle className={`h-4 w-4 ${messageIsError ? "text-rose-600" : "text-emerald-600"}`} />
              <span>{message}</span>
            </div>
          )}

          {/* ── TOP SECTION: ENTRY SCOPE & BRANCH ── */}
          <div className="mt-2.5 rounded-xl border border-slate-200 p-3 dark:border-slate-800 bg-gradient-to-b from-white to-slate-50 dark:from-slate-900 dark:to-slate-900 shadow-[inset_0_1px_0_#fff,0_12px_28px_-14px_rgba(15,23,42,0.30),0_2px_5px_rgba(15,23,42,0.06)] dark:shadow-none">
            <div className="flex items-center gap-2 mb-3">
              <Target className="h-4 w-4 text-blue-600 dark:text-blue-400 stroke-[2.5]" />
              <span className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100">
                Entry Scope & Branch
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
              {/* Country */}
              <div>
                <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 mb-0.5">
                  Country <span className="text-rose-500">*</span>
                </label>
                <div className="relative">
                  <select
                    value={countryId}
                    onChange={(e) => setCountryId(e.target.value)}
                    disabled={!isSuperAdmin}
                    className="w-full appearance-none rounded-lg border border-slate-200 bg-white px-2 h-8 text-[11px] font-semibold text-slate-800 shadow-xs focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 disabled:opacity-80 pr-8"
                  >
                    {countries.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.iso2 === "AE" ? "🇦🇪 " : c.iso2 === "PK" ? "🇵🇰 " : c.iso2 === "US" ? "🇺🇸 " : "🌐 "}
                        {c.name}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="pointer-events-none absolute right-2 top-2 h-4 w-4 text-slate-400" />
                </div>
              </div>

              {/* Branch */}
              <div>
                <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 mb-0.5">
                  Branch <span className="text-rose-500">*</span>
                </label>
                <div className="relative">
                  <select
                    value={cityBranchId || countryBranchId || ""}
                    onChange={(e) => {
                      const val = e.target.value;
                      const cityMatch = cityBranches.find((b) => b.id === val);
                      if (cityMatch) {
                        setCityBranchId(val);
                      } else {
                        setCountryBranchId(val);
                      }
                    }}
                    disabled={!isSuperAdmin && !isCountryAdmin}
                    className="w-full appearance-none rounded-lg border border-slate-200 bg-white px-2 h-8 text-[11px] font-semibold text-slate-800 shadow-xs focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 disabled:opacity-80 pr-8"
                  >
                    {cityBranches.length > 0
                      ? cityBranches.map((b) => (
                          <option key={b.id} value={b.id}>
                            🏛️ {b.name || "Branch"}
                          </option>
                        ))
                      : mainBranches.map((b) => (
                          <option key={b.id} value={b.id}>
                            🏛️ {b.name || "Main Branch"}
                          </option>
                        ))}
                  </select>
                  <ChevronDown className="pointer-events-none absolute right-2 top-2 h-4 w-4 text-slate-400" />
                </div>
              </div>

              {/* City / Location */}
              <div>
                <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 mb-0.5">
                  City / Location
                </label>
                <div className="relative">
                  <select
                    value={cityBranchId || ""}
                    onChange={(e) => setCityBranchId(e.target.value)}
                    disabled={!isSuperAdmin && !isCountryAdmin}
                    className="disabled:opacity-80 w-full appearance-none rounded-lg border border-slate-200 bg-white px-2 h-8 text-[11px] font-semibold text-slate-800 shadow-xs focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 pr-8"
                  >
                    {cityBranches.map((b) => (
                      <option key={b.id} value={b.id}>
                        📍 {b.city_name || b.name || "Location"}
                      </option>
                    ))}
                    {cityBranches.length === 0 && (
                      <option value="">—</option>
                    )}
                  </select>
                  <ChevronDown className="pointer-events-none absolute right-2 top-2 h-4 w-4 text-slate-400" />
                </div>
              </div>

              {/* Entry Date */}
              <div>
                <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 mb-0.5">
                  Entry Date <span className="text-rose-500">*</span>
                </label>
                <div className="relative">
                  <input
                    type="date"
                    value={entryDate}
                    onChange={(e) => setEntryDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 bg-white px-2 h-8 text-[11px] font-semibold text-slate-800 shadow-xs focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* ── TWO-COLUMN MAIN BODY ── */}
          <div className="mt-2 grid grid-cols-1 lg:grid-cols-12 gap-2.5 items-start">
            {/* ══ LEFT COLUMN: STEPS 1 TO 6 (8 cols) ══ */}
            <div className="lg:col-span-8 space-y-2">
              {/* ── 1. CATEGORY & ENTRY SETUP ── */}
              <section className="rounded-xl border border-slate-200 p-3 dark:border-slate-800 bg-gradient-to-b from-white to-slate-50 dark:from-slate-900 dark:to-slate-900 shadow-[inset_0_1px_0_#fff,0_12px_28px_-14px_rgba(15,23,42,0.30),0_2px_5px_rgba(15,23,42,0.06)] dark:shadow-none">
                <div className="mb-2 flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-100">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-gradient-to-b from-blue-500 to-blue-900 text-[11px] font-bold text-white shadow-[0_4px_8px_rgba(30,58,138,0.35),inset_0_1px_0_rgba(255,255,255,0.4)]">1</span>
                  <Layers className="h-4 w-4 text-blue-600 dark:text-blue-400 stroke-[2.2]" />
                  <span>{tr("cef.step1_entry_setup", "Entry Setup")}</span>
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1.35fr_1.25fr_0.8fr]">
                  {/* Book (Roznamcha / Cash / Bank) + its reference number — one field */}
                  <div>
                    <label className="mb-0.5 block text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                      {tr("cef.book_reference", "Book & Reference No.")}
                    </label>
                    <div className="flex gap-1">
                      <div className="relative min-w-0 flex-1">
                        <Layers className="pointer-events-none absolute left-2 top-2 h-3.5 w-3.5 text-slate-400" />
                        <select
                          data-testid="roz-book"
                          value={categoryType}
                          onChange={(e) => setCategoryType(e.target.value)}
                          className="h-8 w-full appearance-none rounded-lg border border-slate-200 bg-white pl-7 pr-6 text-[11px] font-semibold text-slate-800 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                        >
                          <option value="Roznamcha Book">{tr("cef.book_roznamcha", "Roznamcha Book")}</option>
                          <option value="Cash Book">{tr("cef.book_cash", "Cash Book")}</option>
                          <option value="Bank Book">{tr("cef.book_bank", "Bank Book")}</option>
                        </select>
                        <ChevronDown className="pointer-events-none absolute right-2 top-2 h-3.5 w-3.5 text-slate-400" />
                      </div>
                      <input
                        data-testid="roz-reference"
                        dir="ltr"
                        value={referenceNo}
                        onChange={(e) => setReferenceNo(e.target.value)}
                        placeholder={tr("cef.book_no_ph", "e.g. 125")}
                        aria-label={tr("cef.reference_voucher", "Reference / Voucher No.")}
                        className="h-8 w-[4.5rem] shrink-0 rounded-lg border border-slate-200 bg-white px-2 text-center text-[11px] font-bold text-slate-800 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      />
                    </div>
                  </div>

                  {/* Entry Type */}
                  <div>
                    <label className="mb-0.5 block text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                      {tr("cef.entry_type", "Entry Type")} <span className="text-rose-500">*</span>
                    </label>
                    <div className="relative" ref={entryTypeDropdownRef}>
                      <button
                        type="button"
                        onClick={() => setEntryTypeDropdownOpen((v) => !v)}
                        className="flex h-8 w-full items-center justify-between rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-slate-800 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      >
                        <div className="flex items-center gap-1.5 truncate">
                          {paymentType === "cash" && <Banknote className="h-3.5 w-3.5 text-emerald-600 shrink-0" />}
                          {paymentType === "bank" && <CreditCard className="h-3.5 w-3.5 text-emerald-600 shrink-0" />}
                          {(paymentType === "business" || paymentType === "invoice") && <FileText className="h-3.5 w-3.5 text-blue-600 shrink-0" />}
                          {paymentType === "transfer" && <ArrowLeftRight className="h-3.5 w-3.5 text-blue-600 shrink-0" />}
                          <span className="truncate">
                            {paymentType === "cash" ? tr("cef.et_cash_roz", "Cash Roznamcha")
                              : paymentType === "bank" ? tr("cef.et_bank_roz", "Bank Roznamcha")
                              : paymentType === "transfer" ? tr("cef.et_transfer_roz", "Transfer Roznamcha")
                              : tr("cef.et_invoice_business", "Invoice / Business")}
                          </span>
                        </div>
                        <ChevronDown className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                      </button>

                      {entryTypeDropdownOpen && (
                        <div className="absolute left-0 top-full z-50 mt-1 min-w-full w-max rounded-xl border border-slate-200 bg-white py-1 shadow-xl dark:border-slate-700 dark:bg-slate-900 animate-in fade-in duration-100">
                          {/* Cash */}
                          <button
                            type="button"
                            onClick={() => {
                              setPaymentType("cash");
                              setRoznamchaBookType("branch_payment_voucher");
                              setEntryTypeDropdownOpen(false);
                            }}
                            className={cn(
                              "flex w-full items-center justify-between gap-3 whitespace-nowrap px-3 py-1.5 text-[11px] font-semibold transition-colors",
                              paymentType === "cash"
                                ? "bg-blue-600 text-white"
                                : "text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800"
                            )}
                          >
                            <div className="flex items-center gap-2">
                              <span className={cn("grid h-5 w-5 place-items-center rounded-md", paymentType === "cash" ? "bg-white/20 text-white" : "bg-emerald-100 text-emerald-600 dark:bg-emerald-950 dark:text-emerald-400")}>
                                <Banknote className="h-3.5 w-3.5" />
                              </span>
                              <span>{tr("cef.et_cash_roz", "Cash Roznamcha")}</span>
                            </div>
                            {paymentType === "cash" && <Check className="h-3.5 w-3.5 text-white" />}
                          </button>

                          {/* Cheque */}
                          <button
                            type="button"
                            onClick={() => {
                              setPaymentType("bank");
                              setRoznamchaBookType("branch_payment_voucher");
                              setEntryTypeDropdownOpen(false);
                            }}
                            className={cn(
                              "flex w-full items-center justify-between gap-3 whitespace-nowrap px-3 py-1.5 text-[11px] font-semibold transition-colors",
                              paymentType === "bank"
                                ? "bg-blue-600 text-white"
                                : "text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800"
                            )}
                          >
                            <div className="flex items-center gap-2">
                              <span className={cn("grid h-5 w-5 place-items-center rounded-md", paymentType === "bank" ? "bg-white/20 text-white" : "bg-emerald-100 text-emerald-600 dark:bg-emerald-950 dark:text-emerald-400")}>
                                <CreditCard className="h-3.5 w-3.5" />
                              </span>
                              <span>{tr("cef.et_bank_roz", "Bank Roznamcha")}</span>
                            </div>
                            {paymentType === "bank" && <Check className="h-3.5 w-3.5 text-white" />}
                          </button>

                          {/* Invoice */}
                          <button
                            type="button"
                            onClick={() => {
                              setPaymentType("business");
                              setRoznamchaBookType("branch_payment_voucher");
                              setEntryTypeDropdownOpen(false);
                            }}
                            className={cn(
                              "flex w-full items-center justify-between gap-3 whitespace-nowrap px-3 py-1.5 text-[11px] font-semibold transition-colors",
                              (paymentType === "business" || paymentType === "invoice")
                                ? "bg-blue-600 text-white"
                                : "text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800"
                            )}
                          >
                            <div className="flex items-center gap-2">
                              <span className={cn("grid h-5 w-5 place-items-center rounded-md", (paymentType === "business" || paymentType === "invoice") ? "bg-white/20 text-white" : "bg-blue-100 text-blue-600 dark:bg-blue-950 dark:text-blue-400")}>
                                <FileText className="h-3.5 w-3.5" />
                              </span>
                              <span>{tr("cef.et_invoice_business", "Invoice / Business")}</span>
                            </div>
                            {(paymentType === "business" || paymentType === "invoice") && <Check className="h-3.5 w-3.5 text-white" />}
                          </button>

                          {/* Transfer — back for new entries (owner, 28 Dec); posts one line like the others, destination in the remarks */}
                          <button
                            type="button"
                            onClick={() => {
                              setPaymentType("transfer");
                              setRoznamchaBookType("branch_payment_voucher");
                              setEntryTypeDropdownOpen(false);
                            }}
                            className={cn(
                              "flex w-full items-center justify-between gap-3 whitespace-nowrap px-3 py-1.5 text-[11px] font-semibold transition-colors",
                              paymentType === "transfer"
                                ? "bg-blue-600 text-white"
                                : "text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800"
                            )}
                          >
                            <div className="flex items-center gap-2">
                              <span className={cn("grid h-5 w-5 place-items-center rounded-md", paymentType === "transfer" ? "bg-white/20 text-white" : "bg-blue-100 text-blue-600 dark:bg-blue-950 dark:text-blue-400")}>
                                <ArrowLeftRight className="h-3.5 w-3.5" />
                              </span>
                              <span>{tr("cef.et_transfer_roz", "Transfer Roznamcha")}</span>
                            </div>
                            {paymentType === "transfer" && <Check className="h-3.5 w-3.5 text-white" />}
                          </button>
                        </div>
                      )}

                      <select
                        id="cash-entry-roz-category"
                        value={paymentType === "invoice" ? "business" : paymentType}
                        onChange={(e) => {
                          const val = e.target.value as any;
                          setPaymentType(val);
                          setRoznamchaBookType(val ? "branch_payment_voucher" : "");
                        }}
                        className="sr-only"
                        aria-hidden="true"
                        tabIndex={-1}
                      >
                        <option value="cash">{tr("cef.opt_cash", "Cash")}</option>
                        <option value="bank">{tr("cef.opt_cheque", "Cheque")}</option>
                        <option value="business">{tr("cef.opt_invoice", "Invoice")}</option>
                        <option value="transfer">{tr("cef.opt_transfer", "Transfer")}</option>
                      </select>
                    </div>
                  </div>

                  {/* Currency */}
                  <div>
                    <label className="mb-0.5 block text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                      {tr("cj.mCurrency", "Currency")} <span className="text-rose-500">*</span>
                    </label>
                    <div className="relative">
                      <Coins className="pointer-events-none absolute left-2 top-2 h-3.5 w-3.5 text-slate-400" />
                      <select
                        value={currency || branchCurrency}
                        onChange={(e) => changeEntryCurrency(e.target.value)}
                        className="h-8 w-full appearance-none rounded-lg border border-slate-200 bg-white pl-7 pr-6 text-[11px] font-semibold text-slate-800 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      >
                        {Array.from(new Set([targetAccountCurrency.toUpperCase(), branchCurrency.toUpperCase(), "USD", "AED", "PKR", "AFN", "INR", "SAR"])).filter(Boolean).map((c) => (
                          <option key={c} value={c}>
                            {c}{c === targetAccountCurrency.toUpperCase() ? ` · ${tr("cj.mLocal", "local")}` : ""}
                          </option>
                        ))}
                      </select>
                      <ChevronDown className="pointer-events-none absolute right-2 top-2 h-3.5 w-3.5 text-slate-400" />
                    </div>
                  </div>
                </div>
              </section>

              {/* ── 2. ACCOUNT SELECTION ── */}
              <section className="rounded-xl border border-slate-200 p-3 dark:border-slate-800 bg-gradient-to-b from-white to-slate-50 dark:from-slate-900 dark:to-slate-900 shadow-[inset_0_1px_0_#fff,0_12px_28px_-14px_rgba(15,23,42,0.30),0_2px_5px_rgba(15,23,42,0.06)] dark:shadow-none">
                <div className="mb-2 flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-100">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-gradient-to-b from-blue-500 to-blue-900 text-[11px] font-bold text-white shadow-[0_4px_8px_rgba(30,58,138,0.35),inset_0_1px_0_rgba(255,255,255,0.4)]">2</span>
                  <Users className="h-4 w-4 text-blue-600 dark:text-blue-400 stroke-[2.2]" />
                  <span>{tr("cef.account_selection", "Account Selection")}</span>
                </div>
                <div>
                  <label className="mb-0.5 block text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                    {tr("cef.search_account_ph", "Account (Search by Name / No.)")} <span className="text-rose-500">*</span>
                  </label>
                  <SearchSelect
                    label=""
                    value={counterLedgerId}
                    placeholder={tr("cef.search_account_ph", "Search account by name or number...")}
                    options={accountOptions}
                    disabled={loadingLedgers}
                    onValueChange={handleCounterLedgerChange}
                    onSearchValueChange={setAccountNoInput}
                  />
                </div>
              </section>

              {/* ── 3. PARTY DETAILS / DYNAMIC DETAILS ── */}
              <section className="rounded-xl border border-slate-200 p-3 dark:border-slate-800 bg-gradient-to-b from-white to-slate-50 dark:from-slate-900 dark:to-slate-900 shadow-[inset_0_1px_0_#fff,0_12px_28px_-14px_rgba(15,23,42,0.30),0_2px_5px_rgba(15,23,42,0.06)] dark:shadow-none">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-1.5">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-100">
                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-gradient-to-b from-blue-500 to-blue-900 text-[11px] font-bold text-white shadow-[0_4px_8px_rgba(30,58,138,0.35),inset_0_1px_0_rgba(255,255,255,0.4)]">3</span>
                    <Users className="h-4 w-4 text-blue-600 dark:text-blue-400 stroke-[2.2]" />
                    <span>
                      {paymentType === "bank"
                        ? tr("cj.mBankDetails", "Bank Details")
                        : paymentType === "business" || paymentType === "invoice"
                        ? tr("cj.mBusinessDetails", "Business Roznamcha")
                        : paymentType === "transfer"
                        ? tr("cj.mTransferDetails", "Transfer Details")
                        : tr("rvp.party_details", "Party Details")}
                    </span>
                  </div>
                  {(paymentType === "business" || paymentType === "invoice") && (
                    <span className="rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[9px] font-semibold text-indigo-700 dark:border-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-300">
                      Purchase · Sales · Daily Payment
                    </span>
                  )}
                </div>

                {paymentType === "bank" ? (
                  /* Bank Details */
                  <TransferDetailsSection
                    bankName={typeDetails.bankName || ""}
                    onBankNameChange={(bankName) => setTypeDetails((p) => ({ ...p, bankName }))}
                    onBankRecordChange={(bank) => setTypeDetails((p) => ({ ...p, bankId: bank?.id || "", bankName: bank?.bank_name || p.bankName }))}
                    transferMode={typeDetails.method || typeDetails.transferType || ""}
                    onTransferModeChange={(method) => setTypeDetails((p) => ({ ...p, method, transferType: method }))}
                    transactionReference={typeDetails.receiptNumber || typeDetails.transferReferenceNumber || typeDetails.refNo || ""}
                    onTransactionReferenceChange={(refNo) => setTypeDetails((p) => ({ ...p, refNo, ref: refNo, receiptNumber: refNo, transferReferenceNumber: refNo }))}
                    attachmentFile={attachmentFile}
                    onAttachmentChange={setAttachmentFile}
                    countryId={countryId || selectedCountry?.id || session?.scopes?.countryIds?.[0] || undefined}
                    countryIso={activeCountryIso}
                    showAttachment={true}
                    compact
                    trailing={
                      <div className="w-full sm:w-[8.5rem] shrink-0">
                        <label className="mb-1 block text-[11px] font-bold text-slate-800 dark:text-slate-200">{tr("cef.transfer_date", "Transfer Date")}</label>
                        <input
                          type="date"
                          data-testid="roz-bank-date"
                          value={typeDetails.payDate || entryDate}
                          onChange={(e) => setTypeDetails((p) => ({ ...p, payDate: e.target.value }))}
                          className="h-8.5 w-full rounded-xl border border-slate-300 bg-white px-2 text-[11px] font-semibold text-slate-800 outline-none focus:ring-2 focus:ring-blue-300 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                        />
                      </div>
                    }
                    lang={lang as SupportedLanguage}
                  />
                ) : paymentType === "business" || paymentType === "invoice" ? (
                  /* Business Roznamcha */
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    <div>
                      <label className="mb-0.5 block text-[10px] font-semibold text-slate-500">{"Invoice Name"}</label>
                      <input
                        value={typeDetails.invoiceName || typeDetails.purchaseInfo || ""}
                        onChange={(e) => setTypeDetails((p) => ({ ...p, invoiceName: e.target.value, purchaseInfo: e.target.value, businessName: e.target.value }))}
                        placeholder={t(lang, "cef.supplier_ph", "Supplier LLC")}
                        className="h-8 w-full rounded-lg border border-slate-200 bg-white px-2 text-[11px] font-semibold text-slate-800 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      />
                    </div>
                    <div>
                      <label className="mb-0.5 block text-[10px] font-semibold text-slate-500">{tr("cj.mInvoiceNumber", "Invoice / Bill Number")}</label>
                      <input
                        value={typeDetails.invoiceNumber || ""}
                        onChange={(e) => setTypeDetails((p) => ({ ...p, invoiceNumber: e.target.value }))}
                        placeholder={tr("cj.mInvoicePh", "Invoice number")}
                        className="h-8 w-full rounded-lg border border-slate-200 bg-white px-2 font-mono text-[11px] font-semibold text-slate-800 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      />
                    </div>
                    <div>
                      <label className="mb-0.5 block text-[10px] font-semibold text-slate-500">{tr("common.view", "View")} / {tr("common.download", "Download")}</label>
                      <div className="flex h-8 items-center gap-1">
                        <label className="flex h-8 min-w-0 flex-1 cursor-pointer items-center gap-1 rounded-lg border border-dashed border-indigo-300 bg-indigo-50/50 px-2 text-[11px] font-semibold text-indigo-700 dark:border-indigo-800 dark:bg-indigo-950/30 dark:text-indigo-300">
                          <Paperclip className="h-3 w-3 shrink-0" />
                          <span className="truncate">{attachmentFile ? attachmentFile.name : tr("cj.mAttach", "Attach File")}</span>
                          <input type="file" className="hidden" onChange={(e) => setAttachmentFile(e.target.files?.[0] ?? null)} />
                        </label>
                        {attachmentFile && (
                          <button
                            type="button"
                            title={`${tr("common.view", "View")} / ${tr("common.download", "Download")}`}
                            onClick={() => {
                              const url = URL.createObjectURL(attachmentFile);
                              window.open(url, "_blank", "noopener");
                              setTimeout(() => URL.revokeObjectURL(url), 60000);
                            }}
                            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-indigo-200 text-indigo-700 hover:bg-indigo-50 dark:border-indigo-800 dark:text-indigo-300"
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ) : paymentType === "transfer" ? (
                  /* Transfer Details (Same Branch / Other Branch) */
                  <div className="space-y-2">
                    <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[10px] font-bold dark:border-slate-700 dark:bg-slate-900">
                      {(["same_branch", "other_branch"] as const).map((scope) => (
                        <button
                          key={scope}
                          type="button"
                          onClick={() => {
                            setTransferDestScope(scope);
                            setDestAccountId("");
                            setTypeDetails((p) => ({ ...p, to: "", transferTo: "", transferInfo: "" }));
                            if (scope === "other_branch" && !destCountryId) setDestCountryId(countryId || countries[0]?.id || "");
                          }}
                          className={cn(
                            "rounded-md px-2.5 py-1 transition",
                            transferDestScope === scope ? "bg-blue-600 text-white shadow-2xs" : "text-slate-600 hover:text-slate-900 dark:text-slate-400"
                          )}
                        >
                          {scope === "same_branch" ? tr("cef.same_branch_accounts", "Same Branch") : "Other Branch"}
                        </button>
                      ))}
                    </div>

                    <div className={cn("grid grid-cols-1 gap-2", transferDestScope === "same_branch" ? "sm:grid-cols-2" : "sm:grid-cols-2 md:grid-cols-4")}>
                      {transferDestScope === "other_branch" && (
                        <>
                          <div>
                            <label className="mb-0.5 block text-[10px] font-semibold text-slate-500">{tr("common.country", "Country")} <span className="text-rose-500">*</span></label>
                            <select
                              value={destCountryId}
                              onChange={(e) => { setDestCountryId(e.target.value); setDestMainBranchId(""); setDestCityBranchId(""); setDestAccountId(""); }}
                              className="h-8 w-full rounded-lg border border-slate-200 bg-white px-2 text-[11px] font-semibold text-slate-800 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                            >
                              <option value="">—</option>
                              {countries.map((c) => (
                                <option key={c.id} value={c.id}>{c.iso2 ? `${c.iso2} · ` : ""}{c.name}</option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="mb-0.5 block text-[10px] font-semibold text-slate-500">{tr("crm.main_branch", "Main Branch")} <span className="text-rose-500">*</span></label>
                            <select
                              value={destMainBranchId}
                              disabled={!destCountryId || loadingDestBranches}
                              onChange={(e) => { setDestMainBranchId(e.target.value); setDestCityBranchId(""); setDestAccountId(""); }}
                              className="h-8 w-full rounded-lg border border-slate-200 bg-white px-2 text-[11px] font-semibold text-slate-800 outline-none focus:border-blue-500 disabled:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                            >
                              <option value="">—</option>
                              {destMainBranches.map((b) => (
                                <option key={b.id} value={b.id}>{b.name}{b.code ? ` (${b.code})` : ""}</option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="mb-0.5 block text-[10px] font-semibold text-slate-500">{tr("crm.city_branch", "City Branch")} <span className="text-rose-500">*</span></label>
                            <select
                              value={destCityBranchId}
                              disabled={!destMainBranchId}
                              onChange={(e) => { setDestCityBranchId(e.target.value); setDestAccountId(""); }}
                              className="h-8 w-full rounded-lg border border-slate-200 bg-white px-2 text-[11px] font-semibold text-slate-800 outline-none focus:border-blue-500 disabled:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                            >
                              <option value="">—</option>
                              {destCityBranches.map((b) => (
                                <option key={b.id} value={b.id}>{b.name}{(b as any).code ? ` (${(b as any).code})` : ""}</option>
                              ))}
                            </select>
                          </div>
                        </>
                      )}
                      <div className={transferDestScope === "same_branch" ? "sm:col-span-1" : ""}>
                        <label className="mb-0.5 block text-[10px] font-semibold text-slate-500">{"Destination Account"} <span className="text-rose-500">*</span></label>
                        <select
                          value={destAccountId}
                          disabled={transferDestScope === "other_branch" && (!destCityBranchId || loadingDestAccounts)}
                          onChange={(e) => {
                            const accId = e.target.value;
                            setDestAccountId(accId);
                            const pool: any[] = transferDestScope === "same_branch" ? ledgerRowsWithAccount : destAccounts;
                            const acc = pool.find((a: any) => a.ledgerId === accId || a.id === accId);
                            if (!acc) { setTypeDetails((p) => ({ ...p, to: "", transferTo: "", transferInfo: "" })); return; }
                            const name = acc.accountName || acc.ledgerName || acc.name || "";
                            const code = acc.accountCode || acc.rawAccountCode || acc.code || "";
                            const where = transferDestScope === "same_branch"
                              ? ""
                              : [
                                  destCityBranches.find((b) => b.id === destCityBranchId)?.name,
                                  destMainBranches.find((b) => b.id === destMainBranchId)?.name,
                                  countries.find((c) => c.id === destCountryId)?.name,
                                ].filter(Boolean).join(", ");
                            const label = `${name}${code ? ` (${code})` : ""}${where ? ` @ ${where}` : ""}`;
                            setTypeDetails((p) => ({ ...p, to: label, transferTo: label, transferInfo: transferDestScope === "same_branch" ? "Same branch transfer" : "Other branch transfer" }));
                          }}
                          className="h-8 w-full rounded-lg border border-slate-200 bg-white px-2 text-[11px] font-semibold text-slate-800 outline-none focus:border-blue-500 disabled:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                        >
                          <option value="">{loadingDestAccounts && transferDestScope === "other_branch" ? "…" : "—"}</option>
                          {(transferDestScope === "same_branch"
                            ? ledgerRowsWithAccount.filter((a) => a.ledgerId !== counterLedgerId)
                            : destAccounts
                          ).slice(0, 300).map((a: any) => (
                            <option key={a.ledgerId || a.id} value={a.ledgerId || a.id}>
                              {(a.accountName || a.ledgerName || a.name) ?? ""} ({a.accountCode || a.rawAccountCode || a.code || "—"})
                            </option>
                          ))}
                        </select>
                      </div>
                      {transferDestScope === "same_branch" && (
                        <div>
                          <label className="mb-0.5 block text-[10px] font-semibold text-slate-500">{tr("report.col_reference", "Reference")}</label>
                          <input
                            value={typeDetails.ref || ""}
                            onChange={(e) => setTypeDetails((p) => ({ ...p, ref: e.target.value, refNo: e.target.value, transferReferenceNumber: e.target.value }))}
                            className="h-8 w-full rounded-lg border border-slate-200 bg-white px-2 text-[11px] font-semibold text-slate-800 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                          />
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  /* Cash: Party Name → Mobile No. → Download ID */
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <div>
                      <label className="mb-0.5 block text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                        {tr("cef.party_name", "Party Name")} <span className="text-rose-500">*</span>
                      </label>
                      <div className="relative">
                        <User className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
                        <input
                          value={typeDetails.receiverSenderName || ""}
                          onChange={(e) => setTypeDetails((p) => ({ ...p, receiverSenderName: e.target.value }))}
                          placeholder={tr("cef.enter_name_ph", "Enter name")}
                          className="h-8 w-full rounded-lg border border-slate-200 bg-white pl-8 pr-2 text-[11px] font-semibold text-slate-800 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="mb-0.5 block text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                        {tr("cef.mobile_no", "Mobile No.")} <span className="text-rose-500">*</span>
                      </label>
                      <div className="flex h-8 rounded-lg border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-950 overflow-hidden focus-within:border-blue-500">
                        <div className="flex items-center gap-1 bg-slate-50 dark:bg-slate-800 px-2 border-r border-slate-200 dark:border-slate-700 text-[10px] font-bold text-slate-700 dark:text-slate-300">
                          <Phone className="h-3 w-3 text-slate-400" />
                          <span>{selectedCountry?.iso2 === "PK" ? "+92" : "+971"}</span>
                          <ChevronDown className="h-3 w-3 text-slate-400" />
                        </div>
                        <input
                          dir="ltr"
                          inputMode="tel"
                          value={typeDetails.mobileNumber || ""}
                          onChange={(e) => setTypeDetails((p) => ({ ...p, mobileNumber: e.target.value }))}
                          placeholder={selectedCountry?.iso2 === "PK" ? "300 1234567" : "50 123 4567"}
                          className="w-full bg-transparent px-2 font-mono text-[11px] font-semibold text-slate-800 outline-none dark:text-slate-100"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="mb-0.5 block text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                        {tr("cef.id_no", "ID No.")}
                      </label>
                      <div className="relative">
                        <CreditCard className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
                        <input
                          value={typeDetails.idDocumentType || ""}
                          onChange={(e) => setTypeDetails((p) => ({ ...p, idDocumentType: e.target.value }))}
                          placeholder={tr("cef.enter_id_ph", "Enter ID (Optional)")}
                          className="h-8 w-full rounded-lg border border-slate-200 bg-white pl-8 pr-8 text-[11px] font-semibold text-slate-800 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                        />
                      
                        <label
                          title={tr("cef.attach_id", "Attach ID copy (PDF or photo)")}
                          aria-label={tr("cef.attach_id", "Attach ID copy (PDF or photo)")}
                          className="absolute end-1 top-1 grid h-6 w-6 cursor-pointer place-items-center rounded-md border border-slate-200 bg-gradient-to-b from-white to-slate-100 text-slate-600 shadow-xs hover:text-blue-700 dark:border-slate-700 dark:from-slate-800 dark:to-slate-900"
                        >
                          <Paperclip className="h-3.5 w-3.5" />
                          <input
                            type="file"
                            accept=".pdf,image/*"
                            className="sr-only"
                            data-testid="roz-id-attach"
                            onChange={(e) => setAttachmentFile(e.target.files?.[0] || null)}
                          />
                        </label>
                      </div>
                    </div>
                  </div>
                )}
              </section>

              {/* ── 4. AMOUNT & POSTING ── */}
              <section className="rounded-xl border border-slate-200 p-3 dark:border-slate-800 bg-gradient-to-b from-white to-slate-50 dark:from-slate-900 dark:to-slate-900 shadow-[inset_0_1px_0_#fff,0_12px_28px_-14px_rgba(15,23,42,0.30),0_2px_5px_rgba(15,23,42,0.06)] dark:shadow-none">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-1.5">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-100">
                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-gradient-to-b from-blue-500 to-blue-900 text-[11px] font-bold text-white shadow-[0_4px_8px_rgba(30,58,138,0.35),inset_0_1px_0_rgba(255,255,255,0.4)]">4</span>
                    <Coins className="h-4 w-4 text-blue-600 dark:text-blue-400 stroke-[2.2]" />
                    <span>{tr("cef.amount_posting", "Amount & Posting")}</span>
                  </div>
                  {!isLocalCurrency && (
                    <span className="rounded-md border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[9px] font-bold text-amber-700 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
                      <CurrencyName code={normalizedCurrency} /> → {targetAccountCurrency.toUpperCase()}
                      {exchangeRateSource === "approved" ? " · Daily Board" : " · Manual"}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-center">
                  {/* Left inputs */}
                  <div className="md:col-span-8 space-y-2">
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                      <div className={isLocalCurrency ? "sm:col-span-4" : "sm:col-span-6"}>
                        <label className="mb-0.5 block text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                          {isLocalCurrency ? `${tr("cj.mAmount", "Amount")} (${targetAccountCurrency.toUpperCase()})` : `${tr("cj.mQuantity", "Quantity (Foreign Amount)")} (${normalizedCurrency})`} <span className="text-rose-500">*</span>
                        </label>
                        <div className="relative">
                          <Coins className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
                          <input
                            inputMode="decimal"
                            value={calcAmount}
                            onChange={(e) => setCalcAmount(e.target.value)}
                            placeholder="0.00"
                            className="h-9 w-full rounded-lg border border-slate-200 bg-white pl-8 pr-2 font-mono text-[12px] font-bold text-slate-800 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                          />
                        </div>
                      </div>

                      {!isLocalCurrency && (
                        <div className="sm:col-span-6">
                          <label className="mb-0.5 block text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                            {tr("cj.mRate", "Transaction Rate")} <span className="text-rose-500">*</span>
                          </label>
                          <div className="flex gap-1">
                          <div className="flex shrink-0 gap-1" role="group" aria-label={tr("cef.rate_op", "Divide or multiply")}>
                            {(["div", "mul"] as const).map((op) => (
                              <button
                                key={op}
                                type="button"
                                data-testid={`roz-op-${op}`}
                                aria-pressed={calcOp === op}
                                title={op === "div" ? tr("cef.op_divide", "Divide") : tr("cef.op_multiply", "Multiply")}
                                onClick={() => setCalcOpOverride(op)}
                                className={cn(
                                  "h-9 w-9 rounded-lg border text-base font-black transition-colors",
                                  calcOp === op
                                    ? "border-blue-900 bg-gradient-to-b from-blue-500 to-blue-900 text-white shadow-[0_4px_10px_-4px_rgba(30,58,138,0.6)]"
                                    : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                                )}
                              >
                                {op === "div" ? "÷" : "×"}
                              </button>
                            ))}
                          </div>
                          <input
                            inputMode="decimal"
                            value={exchangeRate}
                            onChange={(e) => { setExchangeRate(e.target.value); setExchangeRateSource("manual"); }}
                            readOnly={approvedRateForEntry}
                            placeholder="0.0000"
                            className={cn(
                              "h-9 w-full rounded-lg border px-2 font-mono text-[12px] font-bold outline-none focus:border-blue-500 dark:text-slate-100",
                              approvedRateForEntry ? "border-emerald-200 bg-emerald-50/60 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/30" : "border-slate-200 bg-white text-slate-800 dark:border-slate-700 dark:bg-slate-950"
                            )}
                          />
                          </div>
                        </div>
                      )}

                      <div className={isLocalCurrency ? "sm:col-span-8" : "sm:col-span-12"}>
                        <label className="mb-0.5 block text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                          {tr("cef.posting_side", "Posting Side")} <span className="text-rose-500">*</span>
                        </label>
                        <div className="grid grid-cols-2 gap-1.5 p-1 rounded-lg border border-slate-200 bg-slate-100/80 dark:border-slate-700 dark:bg-slate-950/70 h-9">
                          <button
                            type="button"
                            onClick={() => setPaymentMode("DEBIT")}
                            className={cn(
                              "flex items-center justify-center gap-1.5 rounded-md px-2 py-1 text-[11px] font-bold whitespace-nowrap transition-all cursor-pointer",
                              paymentMode === "DEBIT"
                                ? "bg-sky-600 text-white shadow-xs dark:bg-sky-500"
                                : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
                            )}
                          >
                            <span className={cn("h-2 w-2 rounded-full shrink-0", paymentMode === "DEBIT" ? "bg-white" : "bg-slate-300 dark:bg-slate-600")} />
                            <span>{tr("cef.debit_dr", "Debit (DR)")}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setPaymentMode("CREDIT")}
                            className={cn(
                              "flex items-center justify-center gap-1.5 rounded-md px-2 py-1 text-[11px] font-bold whitespace-nowrap transition-all cursor-pointer",
                              paymentMode === "CREDIT"
                                ? "bg-emerald-600 text-white shadow-xs dark:bg-emerald-500"
                                : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
                            )}
                          >
                            <span className={cn("h-2 w-2 rounded-full shrink-0", paymentMode === "CREDIT" ? "bg-white" : "bg-slate-300 dark:bg-slate-600")} />
                            <span>{tr("cef.credit_cr", "Credit (CR)")}</span>
                          </button>
                        </div>
                      </div>
                    </div>

                    {!isLocalCurrency && (
                      <div className="rounded-md bg-slate-50 px-2 py-1 font-mono text-[10px] font-semibold text-slate-600 dark:bg-slate-900 dark:text-slate-300" dir="ltr">
                        {fmtAmount(Number(String(calcAmount || "0").replace(/,/g, "")) || 0)} <CurrencyName code={normalizedCurrency} /> {calcOp === "mul" ? "×" : "÷"} {exchangeRate || "—"} = {calcFinal !== null ? fmtAmount(calcFinal) : "—"} {targetAccountCurrency.toUpperCase()}
                        <span className="ml-1 text-slate-400">· {paymentMode === "CREDIT" ? "CR" : "DR"} {targetAccountCurrency.toUpperCase()} {calcFinal !== null ? fmtAmount(calcFinal) : "0.00"}</span>
                      </div>
                    )}
                  </div>

                  {/* Right Final Amount Card */}
                  <div className="md:col-span-4">
                    <div className={cn(
                      "flex h-[72px] flex-col justify-between rounded-xl border p-2.5 text-right transition-colors",
                      paymentMode === "CREDIT"
                        ? "border-emerald-200 bg-emerald-50/80 dark:border-emerald-800 dark:bg-emerald-950/30"
                        : "border-sky-200 bg-sky-50/80 dark:border-sky-800 dark:bg-sky-950/30"
                    )}>
                      <div className="flex items-center justify-between">
                        <span className={cn(
                          "rounded-full px-2 py-0.5 text-[9px] font-black uppercase tracking-wider",
                          paymentMode === "CREDIT"
                            ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-200"
                            : "bg-sky-100 text-sky-800 dark:bg-sky-900/60 dark:text-sky-200"
                        )}>
                          {paymentMode === "CREDIT" ? "CR · Credit" : "DR · Debit"}
                        </span>
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                          {tr("cj.mFinalAmount", "Final Amount")}
                        </span>
                      </div>
                      <span className={cn(
                        "font-mono text-xl sm:text-2xl font-black leading-tight",
                        paymentMode === "CREDIT" ? "text-emerald-600 dark:text-emerald-400" : "text-sky-600 dark:text-sky-400"
                      )} dir="ltr">
                        {targetAccountCurrency.toUpperCase()} {fmtAmount(amount || 0)}
                      </span>
                    </div>
                  </div>
                </div>
              </section>

              {/* ── 5. REMARKS ── */}
              <section className="rounded-xl border border-slate-200 p-3 dark:border-slate-800 bg-gradient-to-b from-white to-slate-50 dark:from-slate-900 dark:to-slate-900 shadow-[inset_0_1px_0_#fff,0_12px_28px_-14px_rgba(15,23,42,0.30),0_2px_5px_rgba(15,23,42,0.06)] dark:shadow-none">
                <div className="mb-2 flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-100">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-gradient-to-b from-blue-500 to-blue-900 text-[11px] font-bold text-white shadow-[0_4px_8px_rgba(30,58,138,0.35),inset_0_1px_0_rgba(255,255,255,0.4)]">5</span>
                  <Pencil className="h-4 w-4 text-blue-600 dark:text-blue-400 stroke-[2.2]" />
                  <span>{tr("rvp.remarks", "Remarks")}</span>
                </div>
                <p className="mb-1 text-[10px] font-medium text-emerald-700 dark:text-emerald-400">{tr("cef.remarks_auto_hint", "Details, amount, rate and total are written here automatically; add your own words after them.")}</p>
                <div className="relative">
                  <textarea
                    rows={3}
                    maxLength={1000}
                    value={remarks}
                    onChange={(e) => setRemarks(e.target.value)}
                    placeholder={tr("cef.remarks_optional_ph", "Enter remarks / details (optional)")}
                    className="w-full resize-none rounded-lg border border-slate-200 bg-white p-2 pr-14 text-[11px] font-medium text-slate-800 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                  <span className="absolute bottom-1.5 right-2 text-[9px] font-medium text-slate-400">{remarks.length} / 1000</span>
                  <span className="absolute top-1.5 end-2"><VoiceDictateButton context="roznamcha" value={remarks} onChange={(v) => setRemarks(v.slice(0, 1000))} /></span>
                </div>
              </section>
            </div>

            {/* ══ RIGHT COLUMN: 3 SMALL REPORT CARDS (4 cols) ══ */}
            <div className="lg:col-span-4 space-y-2" data-testid="roz-entry-side">
              {([
                {
                  key: "entry",
                  head: "from-indigo-700 to-violet-600",
                  title: tr("cef.side_entry_branch", "Entry & Branch"),
                  badge: null as null | { text: string; tone: string },
                  rows: [
                    [tr("cef.info_serial", "Serial No."), tr("cef.info_serial_new", "Given on save"), ""],
                    [tr("cef.info_date", "Date"), entryDate ? entryDate.split("-").reverse().join("/") : "—", ""],
                    [tr("cef.info_time", "Time"), entryClock || "—", ""],
                    [tr("cef.info_user", "User"), session?.user?.fullName || "—", ""],
                    [tr("common.country", "Country"), selectedCountry?.name || "—", ""],
                    [tr("crm.main_branch", "Main Branch"), (selectedMainBranch as any)?.name || "—", ""],
                    [tr("crm.city_branch", "City Branch"), (selectedCityBranch as any)?.branch_name || (selectedCityBranch as any)?.name || "—", ""],
                  ],
                },
                {
                  key: "account",
                  head: "from-blue-800 to-blue-600",
                  title: tr("cef.side_account", "Account"),
                  badge: counterLedgerId ? { text: paymentMode === "CREDIT" ? "CR" : "DR", tone: "bg-white/20" } : null,
                  rows: [
                    [tr("cj.mAccountName", "Account Name"), selectedCounterLedger?.accountName || "—", ""],
                    [tr("cj.mAccountNoDot", "Account No."), selectedCounterLedger?.accountCode || selectedCounterLedger?.rawAccountCode || "—", "font-mono"],
                    [tr("asr.col_parent_account", "Parent Account"), (selectedCounterLedger as any)?.parentAccountName || "—", ""],
                    [tr("bank.account_type", "Account Type"), selectedCounterLedger?.accountKind || "—", "capitalize"],
                    [tr("cef.side_this_entry", "This Entry"), amount > 0 ? `${paymentMode === "CREDIT" ? "CR" : "DR"} ${(targetAccountCurrency || branchCurrency || "").toUpperCase()} ${fmtAmount(amount)}` : "—", paymentMode === "CREDIT" ? "font-mono text-emerald-700 dark:text-emerald-400" : "font-mono text-rose-700 dark:text-rose-400"],
                  ],
                },
                {
                  key: "balance",
                  head: "from-emerald-700 to-emerald-500",
                  title: tr("cj.mSnapshot", "Financial Snapshot"),
                  badge: null,
                  rows: [
                    [tr("bankroz.opening_balance", "Opening Balance"), `${(branchCurrency || "AED").toUpperCase()} ${fmtAmount(accountSnapshot.oldBalance)}`, "font-mono"],
                    [tr("bankroz.total_debit", "Total Debit"), `${(branchCurrency || "AED").toUpperCase()} ${fmtAmount(accountSnapshot.totalDebit)}`, "font-mono text-rose-700 dark:text-rose-400"],
                    [tr("bankroz.total_credit", "Total Credit"), `${(branchCurrency || "AED").toUpperCase()} ${fmtAmount(accountSnapshot.totalCredit)}`, "font-mono text-emerald-700 dark:text-emerald-400"],
                    [tr("roz.current_balance", "Current Balance"), `${(branchCurrency || "AED").toUpperCase()} ${fmtAmount(accountSnapshot.currentBalance)}`, "font-mono font-black"],
                  ],
                },
              ]).map((card) => (
                <div key={card.key} className="overflow-hidden rounded-xl border border-slate-200 bg-gradient-to-b from-white to-slate-50 shadow-[inset_0_1px_0_#fff,0_12px_28px_-14px_rgba(15,23,42,0.30),0_2px_5px_rgba(15,23,42,0.06)] dark:border-slate-800 dark:from-slate-900 dark:to-slate-900 dark:shadow-none">
                  <div className={cn("flex items-center justify-between bg-gradient-to-r px-3 py-1.5 text-[12px] font-bold text-white", card.head)}>
                    <span>{card.title}</span>
                    {card.badge && <span className={cn("rounded-md px-2 text-[11px]", card.badge.tone)}>{card.badge.text}</span>}
                  </div>
                  <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 px-3 py-2 text-[11.5px]">
                    {card.rows.map(([label, value, cls]) => (
                      <Fragment key={label}>
                        <dt className="text-slate-500 dark:text-slate-400">{label}</dt>
                        <dd className={cn("truncate text-end font-bold text-slate-800 dark:text-slate-200", cls)}><bdi dir="auto">{value}</bdi></dd>
                      </Fragment>
                    ))}
                  </dl>
                </div>
              ))}
            </div>
          </div>

          {/* ── BOTTOM ACTION BAR ── */}
          <div className="sticky bottom-0 z-20 -mx-4 -mb-4 sm:-mx-5 sm:-mb-5 mt-3 flex flex-col sm:flex-row items-center justify-between gap-3 rounded-b-2xl border-t border-slate-200 bg-white/95 px-4 py-2.5 sm:px-5 backdrop-blur dark:border-slate-800 dark:bg-slate-900/95">
            <div className="flex items-center gap-2.5 w-full sm:w-auto">
              <button
                type="button"
                onClick={resetPaymentDraft}
                className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 shadow-xs hover:bg-slate-50 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 transition-colors"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                {tr("common.clear", "Clear")}
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowNewRoznamchaEntryCard(false);
                  setEditEntryId(null);
                }}
                className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 shadow-xs hover:bg-slate-50 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 transition-colors"
              >
                <X className="h-3.5 w-3.5" />
                {tr("common.cancel", "Cancel")}
              </button>
            </div>

            <div className="flex items-center gap-2.5 w-full sm:w-auto">
              <button
                type="button"
                disabled={saving}
                onClick={async () => {
                  const id = await save();
                  if (id) {
                    resetPaymentDraft();
                    setShowNewRoznamchaEntryCard(true);
                  }
                }}
                className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 rounded-xl border-2 border-blue-600 bg-white px-5 py-2.5 text-xs font-bold text-blue-600 shadow-xs hover:bg-blue-50/50 dark:border-blue-500 dark:bg-slate-900 dark:text-blue-400 dark:hover:bg-blue-950/30 transition-colors"
              >
                <Plus className="h-3.5 w-3.5" />
                {tr("common.save_and_new", "+ Save & New")}
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={async () => {
                  const id = await save();
                  if (id) {
                    setShowNewRoznamchaEntryCard(false);
                  }
                }}
                className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-6 py-2.5 text-xs font-bold text-white shadow-md shadow-blue-500/20 hover:bg-blue-700 disabled:opacity-50 transition-colors"
              >
                <Save className="h-3.5 w-3.5" />
                {tr("cef.save_entry", "Save Entry")}
              </button>
            </div>
          </div>
        </RoznamchaEntryDialog>
      )}

      {/* ============================================================
          4 TOP SUMMARY CARDS (APPROVED DESIGN)
          1. Super Admin – USD Position (Total Credit, Debit, Balance in one USD card)
          2. Country Position (Own Currency) (Per-country figures without extra combined total)
          3. Serial & Date Information (Highlighted Current Branch Entry Serial)
          4. Exchange Rate (USD Base) (Connected to Daily Exchange Rate module)
      ============================================================ */}
      {showFormSection && isSuperAdmin && (
        <div className="mx-2 sm:mx-4 mt-2.5 mb-4 grid grid-cols-1 md:grid-cols-3 gap-3.5 items-stretch rounded-[18px] border border-slate-200 bg-white p-3 shadow-[0_14px_34px_-18px_rgba(15,23,42,0.3)] dark:border-slate-800 dark:bg-slate-900">

          {/* ════════ CARD 1: SUPER ADMIN – USD POSITION ════════ */}
          <div className="flex min-w-0 flex-col justify-between rounded-2xl border border-t-[3px] border-slate-200 border-t-[#2563eb] bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.05),0_10px_24px_-18px_rgba(15,23,42,0.3)] dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center gap-3 mb-3.5">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-100/90 text-blue-600 font-black text-lg shrink-0 dark:bg-blue-950 dark:text-blue-400">
                $
              </span>
              <div className="min-w-0">
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-white break-words">
                  {canViewUsd
                    ? tr("cj.superAdminUsdPosition", "Super Admin – USD Position")
                    : `${userRoleLabel} – ${branchCurrency} Position`}
                </h3>
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 break-words">
                  {isSuperAdmin && topCountryFilter === "all"
                    ? tr("cj.allCountries", "All Countries")
                    : (countries.find((c) => c.id === (isSuperAdmin ? topCountryFilter : countryId))?.name || selectedCountry?.name || tr("cj.allCountries", "All Countries"))}
                  {" | "}
                  {(isSuperAdmin || isCountryAdmin) && topBranchFilter === "all"
                    ? tr("cj.fAllBranches", "All Branches")
                    : (allFilterBranches.find((b) => b.id === topBranchFilter)?.name || selectedCityBranch?.name || selectedMainBranch?.name || tr("cj.fAllBranches", "All Branches"))}
                </p>
              </div>
            </div>

            {/* Flat USD position (owner-approved design): net balance first, credit | debit side by side, share bar — no boxes inside the card */}
            {(() => {
              const cr = canViewUsd ? usdCardPosition.credit : recentEntriesSummary.totalCredit;
              const dr = canViewUsd ? usdCardPosition.debit : recentEntriesSummary.totalDebit;
              const bal = canViewUsd ? usdCardPosition.balance : (recentEntriesSummary.totalCredit - recentEntriesSummary.totalDebit);
              const cur = canViewUsd ? "USD" : branchCurrency;
              const tot = Math.abs(cr) + Math.abs(dr);
              const crPct = tot ? Math.round((Math.abs(cr) / tot) * 100) : 0;
              return (
                <div className="flex flex-1 flex-col">
                  <span className="text-[11px] font-extrabold uppercase tracking-wide text-slate-500">{tr("cj.colNetBalance", "Net Balance")}</span>
                  <span className={cn("font-mono text-2xl font-black tracking-tight", bal < 0 ? "text-rose-600 dark:text-rose-400" : "text-blue-600 dark:text-blue-400")} dir="ltr">{cur} {fmtAmount(bal)}</span>
                  <div className="mt-3 grid grid-cols-2 divide-x divide-slate-200 border-t border-slate-100 pt-3 text-center dark:divide-slate-800 dark:border-slate-800 rtl:divide-x-reverse">
                    <div>
                      <span className="block text-[11px] font-extrabold uppercase text-slate-500">{tr("cj.totalCredit", "Total Credit")}</span>
                      <span className="block font-mono text-base font-black text-emerald-600 dark:text-emerald-400" dir="ltr">{fmtAmount(cr)}</span>
                      <span className="block text-[10px] font-bold text-slate-400">{cur}</span>
                    </div>
                    <div>
                      <span className="block text-[11px] font-extrabold uppercase text-slate-500">{tr("cj.totalDebit", "Total Debit")}</span>
                      <span className="block font-mono text-base font-black text-rose-600 dark:text-rose-400" dir="ltr">{fmtAmount(dr)}</span>
                      <span className="block text-[10px] font-bold text-slate-400">{cur}</span>
                    </div>
                  </div>
                  <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-rose-100 dark:bg-rose-950/40"><div className="h-full rounded-full bg-emerald-500" style={{ width: `${crPct}%` }} /></div>
                  <div className="mt-1 flex justify-between text-[10px] font-bold text-slate-500"><span>{tr("cj.totalCredit", "Total Credit")} {crPct}%</span><span>{tr("cj.totalDebit", "Total Debit")} {tot ? 100 - crPct : 0}%</span></div>
                </div>
              );
            })()}
          </div>

          {/* ════════ CARD 2: COUNTRY POSITION (OWN CURRENCY) ════════ */}
          <div className="flex min-w-0 flex-col justify-between rounded-2xl border border-t-[3px] border-slate-200 border-t-[#7c3aed] bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.05),0_10px_24px_-18px_rgba(15,23,42,0.3)] dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-3 min-w-0">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-purple-100/90 text-purple-600 shrink-0 dark:bg-purple-950 dark:text-purple-400">
                  <Globe2 className="h-5 w-5" />
                </span>
                <div className="min-w-0">
                  <h3 className="text-sm font-extrabold text-slate-900 dark:text-white break-words">
                    {tr("cj.countryPositionOwnCurr", "Country Position (Own Currency)")}
                  </h3>
                  <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 break-words">
                    {tr("cj.creditDebitBalancePerCountry", "Credit / Debit / Balance per Country")}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  const firstWithBranch = countryPositionRows.find((c) => c.branches && c.branches.length > 0);
                  if (firstWithBranch?.branches?.[0]) {
                    const b = firstWithBranch.branches[0];
                    setDrilldownBranch({
                      branchName: `${firstWithBranch.countryName} - ${b.branchName}`,
                      branchCode: b.branchCode,
                      currency: firstWithBranch.currencyCode,
                      totalCredit: b.totalCredit,
                      totalDebit: b.totalDebit,
                      balance: b.balance,
                      balanceType: b.balanceType,
                      entryCount: b.entryCount,
                      transactions: (b as any).transactions || [],
                    });
                  }
                }}
                className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-500 hover:bg-slate-50 hover:text-purple-600 dark:border-slate-700 dark:bg-slate-800 cursor-pointer shrink-0"
                title={tr("cj.viewTxTip", "Click to view transactions")}
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* Clean Per-Country Table (Own Currency Only — No Extra Combined Total) */}
            <div className="flex-1 overflow-x-auto rounded-xl border border-slate-100 dark:border-slate-800">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/80 text-[10.5px] font-bold text-slate-500 dark:border-slate-800 dark:bg-slate-800/60">
                    <th className="py-2 px-2.5">{tr("cj.colCountry", "Country")}</th>
                    <th className="py-2 px-2">{tr("cj.fCurrency", "Currency")}</th>
                    <th className="py-2 px-2 text-right">{tr("cj.colCredit", "Credit")}</th>
                    <th className="py-2 px-2 text-right">{tr("cj.colDebit", "Debit")}</th>
                    <th className="py-2 px-2.5 text-right">{tr("cj.balanceCol", "Balance")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {countryPositionRows.length > 0 ? (
                    countryPositionRows.map((pos) => {
                      const netVal = pos.totalCredit - pos.totalDebit;
                      return (
                        <tr
                          key={pos.countryId}
                          onClick={() => {
                            if (pos.branches?.[0]) {
                              setDrilldownBranch({
                                branchName: `${pos.countryName} - ${pos.branches[0].branchName}`,
                                branchCode: pos.branches[0].branchCode,
                                currency: pos.currencyCode,
                                totalCredit: pos.branches[0].totalCredit,
                                totalDebit: pos.branches[0].totalDebit,
                                balance: pos.branches[0].balance,
                                balanceType: pos.branches[0].balanceType,
                                entryCount: pos.branches[0].entryCount,
                                transactions: (pos.branches[0] as any).transactions || [],
                              });
                            }
                          }}
                          className="hover:bg-purple-50/40 dark:hover:bg-slate-800/40 cursor-pointer transition-colors"
                          title={tr("cj.viewTxTip", "Click to view transactions")}
                        >
                          <td className="py-2 px-2.5 font-bold text-slate-800 dark:text-slate-100 whitespace-nowrap">
                            <span className="inline-flex items-center gap-1.5">
                              <span>{getCountryFlag(pos.countryName || pos.iso2)}</span>
                              <span>{pos.iso2 === "AE" ? "UAE" : localizeCountryName(pos.countryName, lang)}</span>
                            </span>
                          </td>
                          <td className="py-2 px-2 font-mono text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                            <CurrencyName code={pos.currencyCode} />
                          </td>
                          <td className="py-2 px-2 text-right font-mono text-[11px] font-bold text-emerald-600 dark:text-emerald-400" dir="ltr">
                            {fmtAmount(pos.totalCredit)}
                          </td>
                          <td className="py-2 px-2 text-right font-mono text-[11px] font-bold text-rose-600 dark:text-rose-400" dir="ltr">
                            {fmtAmount(pos.totalDebit)}
                          </td>
                          <td className="py-2 px-2.5 text-right font-mono text-[11px] font-bold text-blue-600 dark:text-blue-400" dir="ltr">
                            {fmtAmount(netVal)}
                          </td>
                        </tr>
                      );
                    })
                  ) : (
                    <tr>
                      <td colSpan={5} className="py-6 text-center text-xs text-slate-400">
                        {tr("cj.noBranchEntries", "No country entries found for selected date.")}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Serial & Date information is shown by the "Serial Info" button in the toolbar (same numbers) */}
          {false && (
          <>
          {/* ════════ CARD 3: SERIAL & DATE INFORMATION ════════ */}
          <div className="flex flex-col justify-between rounded-2xl border border-orange-200/80 bg-gradient-to-b from-orange-50/45 via-white to-white p-4 shadow-xs dark:border-slate-800 dark:from-slate-900 dark:to-slate-900">
            <div>
              <div className="flex items-center gap-3 mb-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-orange-500 text-white shadow-xs shrink-0">
                  <Hash className="h-5 w-5" />
                </span>
                <div className="min-w-0">
                  <h3 className="text-sm font-extrabold text-slate-900 dark:text-white break-words">
                    {tr("cj.serialDateInfoTitle", "Serial & Date Information")}
                  </h3>
                  <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 break-words">
                    {tr("cj.currentRunningNumbers", "Current Running Numbers")}
                  </p>
                </div>
              </div>

              {/* Highlighted Current Branch Entry Serial Box */}
              <div className="rounded-xl border border-orange-200/90 bg-orange-50/70 p-2.5 mb-3 dark:border-orange-900/50 dark:bg-orange-950/25">
                <div className="flex items-center justify-between text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="inline-flex h-4 w-4 items-center justify-center rounded bg-orange-500 text-white text-[9px] font-black">
                      #
                    </span>
                    <span>{tr("cj.currentBranchEntrySerial", "Current Branch Entry Serial")}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowSerialsDropdown((prev) => !prev)}
                    className="text-slate-400 hover:text-orange-600 cursor-pointer"
                    title={tr("cj.viewSerials", "View Serials")}
                  >
                    <Info className="h-3.5 w-3.5" />
                  </button>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-1.5 min-w-0">
                    <span className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-blue-600 text-white shrink-0">
                      <Building2 className="h-3.5 w-3.5" />
                    </span>
                    <span className="text-xs font-extrabold text-slate-900 dark:text-white break-words">
                      {selectedCityBranch?.name || selectedMainBranch?.name || "Dubai Main"} ({selectedCountry?.iso2 || activeCountryIso})
                    </span>
                  </div>
                  <span
                    className="inline-flex items-center rounded-lg bg-orange-200/85 border border-orange-300 px-2.5 py-1 font-mono text-xs font-black text-orange-950 dark:bg-orange-900/70 dark:border-orange-700 dark:text-orange-100 shrink-0 shadow-2xs"
                    dir="ltr"
                  >
                    {(savedSerials as any)?.entrySerial || liveSerials.entrySerial}
                  </span>
                </div>
              </div>

              {/* 3 Running Serial Rows */}
              <div className="space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 font-semibold text-slate-600 dark:text-slate-300">
                    <Crown className="h-3.5 w-3.5 text-amber-500 shrink-0" />
                    <span>{tr("cj.superAdminSerialLabel", "Super Admin Serial")}</span>
                  </span>
                  <span className="rounded-md border border-blue-200 bg-blue-50/80 px-2 py-0.5 font-mono text-[11px] font-bold text-blue-700 dark:border-blue-800 dark:bg-blue-950/50 dark:text-blue-300" dir="ltr">
                    {savedSerials?.superAdmin || liveSerials.superAdmin}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 font-semibold text-slate-600 dark:text-slate-300 break-words">
                    <Globe className="h-3.5 w-3.5 text-blue-600 shrink-0" />
                    <span className="break-words">
                      {tr("cj.countrySerialLabel", "Country Serial")} ({selectedCountry?.iso2 || activeCountryIso})
                    </span>
                  </span>
                  <span className="rounded-md border border-emerald-200 bg-emerald-50/80 px-2 py-0.5 font-mono text-[11px] font-bold text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300 shrink-0" dir="ltr">
                    {savedSerials?.country || liveSerials.country}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 font-semibold text-slate-600 dark:text-slate-300 break-words">
                    <Building2 className="h-3.5 w-3.5 text-purple-600 shrink-0" />
                    <span className="break-words">
                      {tr("cj.branchSerialLabel", "Branch Serial")} ({selectedCityBranch?.name || selectedMainBranch?.name || "Main"})
                    </span>
                  </span>
                  <span className="rounded-md border border-indigo-200 bg-indigo-50/80 px-2 py-0.5 font-mono text-[11px] font-bold text-indigo-700 dark:border-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-300 shrink-0" dir="ltr">
                    {(savedSerials as any)?.cityBranch || savedSerials?.branch || liveSerials.cityBranch || liveSerials.branch}
                  </span>
                </div>
              </div>
            </div>

            {/* Footer: Selected Date */}
            <div className="mt-3 flex items-center justify-between border-t border-orange-200/60 pt-2.5 text-xs dark:border-slate-800">
              <span className="inline-flex items-center gap-1.5 font-semibold text-slate-600 dark:text-slate-300">
                <Calendar className="h-3.5 w-3.5 text-slate-500" />
                <span>{tr("cj.selectedDate", "Selected Date")}</span>
              </span>
              {renderDateNav()}
            </div>
          </div>

          </>
          )}
          {/* ════════ CARD 4: EXCHANGE RATE (USD BASE) — CONNECTED TO DAILY EXCHANGE MODULE ════════ */}
          <div className="flex min-w-0 flex-col justify-between rounded-2xl border border-t-[3px] border-slate-200 border-t-[#059669] bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.05),0_10px_24px_-18px_rgba(15,23,42,0.3)] dark:border-slate-800 dark:bg-slate-900">
            <div>
              <div className="flex items-center justify-between gap-2 mb-3">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-100/90 text-emerald-600 shrink-0 dark:bg-emerald-950 dark:text-emerald-400">
                    <ArrowLeftRight className="h-5 w-5" />
                  </span>
                  <div className="min-w-0">
                    <h3 className="text-sm font-extrabold text-slate-900 dark:text-white break-words">
                      {tr("cj.exchangeRateUsdBase", "Exchange Rate (USD Base)")}
                    </h3>
                    <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 break-words">
                      {tr("cj.activeCountriesFromDailyExchange", "Active Countries (From Daily Exchange)")}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => router.push("/dashboard/reports/exchange-rate" as any)}
                  className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-500 hover:bg-slate-50 hover:text-emerald-600 dark:border-slate-700 dark:bg-slate-800 cursor-pointer shrink-0"
                  title={tr("cj.viewAllExchangeRates", "View All Exchange Rates")}
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>

              {/* Search Country or Currency */}
              <div className="relative mb-2.5">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={exchangeRateSearchQuery}
                  onChange={(e) => setExchangeRateSearchQuery(e.target.value)}
                  placeholder={tr("cj.searchCountryOrCurrency", "Search Country or currency...")}
                  className="h-8 w-full rounded-lg border border-slate-200 bg-white pl-8 pr-2.5 text-xs text-slate-800 placeholder:text-slate-400 outline-none focus:border-emerald-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </div>

              {/* Active Country Rates List from Daily Exchange Rate Module */}
              <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[160px] overflow-y-auto pr-0.5">
                {activeExchangeRatesList.length > 0 ? (
                  activeExchangeRatesList.map((item) => (
                    <div
                      key={item.countryId}
                      onClick={() => {
                        setCountryId(item.countryId);
                        if (isSuperAdmin) setTopCountryFilter(item.countryId);
                      }}
                      className={cn(
                        "flex items-center justify-between py-1.5 px-1.5 rounded-lg cursor-pointer transition-colors text-xs border border-transparent hover:border-emerald-200 hover:bg-emerald-50/50 dark:hover:bg-slate-800/60",
                        countryId === item.countryId && "bg-emerald-50/80 border-emerald-300 dark:bg-slate-800/80 dark:border-emerald-600"
                      )}
                      title={`${item.countryName} (${item.currencyCode}): ${item.rate != null ? `1 USD = ${item.rate.toFixed(4)} ${item.currencyCode}` : 'Rate Not Entered'} ${item.creditRate ? `(Credit: ${item.creditRate.toFixed(4)}, Debit: ${item.debitRate?.toFixed(4) ?? '—'})` : ''}`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-base shrink-0">{getCountryFlag(item.countryName || item.iso2)}</span>
                        <div className="min-w-0 flex flex-col">
                          <div className="flex items-center gap-1.5">
                            <span className="font-extrabold text-slate-900 dark:text-white">
                              <CurrencyName code={item.currencyCode} />
                            </span>
                            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 break-words max-w-[110px]" title={item.countryName}>
                              {item.countryName}
                            </span>
                          </div>
                          <span className="text-[9.5px] font-mono text-slate-400 dark:text-slate-500">
                            {item.rateDate}
                          </span>
                        </div>
                      </div>
                      <div className="flex flex-col items-end gap-0.5 shrink-0">
                        {item.rate != null && item.rate > 0 ? (
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono text-xs font-black text-slate-900 dark:text-white" dir="ltr">
                              {item.rate.toFixed(4)}
                            </span>
                            <span className="inline-flex items-center px-1.5 py-0.2 rounded text-[9.5px] font-bold bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400">
                              Approved
                            </span>
                          </div>
                        ) : (
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-950/50 dark:text-amber-400 dark:border-amber-800">
                            Rate Not Entered
                          </span>
                        )}
                        {item.rate != null && (item.creditRate != null || item.debitRate != null) && (
                          <span className="text-[9px] font-mono text-slate-400">
                            CR {item.creditRate ? item.creditRate.toFixed(4) : "—"} / DR {item.debitRate ? item.debitRate.toFixed(4) : "—"}
                          </span>
                        )}
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="py-4 text-center text-xs text-slate-400">
                    {tr("cj.noMatchingRates", "No matching currencies found.")}
                  </div>
                )}
              </div>
            </div>

            {/* Footer Link to Daily Exchange Rate Module */}
            <button
              type="button"
              onClick={() => router.push("/dashboard/reports/exchange-rate" as any)}
              className="mt-2.5 flex w-full items-center justify-between border-t border-emerald-100 pt-2.5 text-xs font-bold text-blue-600 hover:text-blue-700 dark:border-slate-800 dark:text-blue-400 cursor-pointer"
            >
              <span className="inline-flex items-center gap-1.5">
                <BarChart3 className="h-3.5 w-3.5" />
                <span>{tr("cj.viewAllExchangeRates", "View All Exchange Rates")}</span>
              </span>
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>

        </div>
      )}

      {/* ════════ COUNTRY ADMIN CARDS (prototype r4): Country Position + Branch-Wise Position — own currency, no USD ════════ */}
      {showFormSection && isCountryAdmin && (
        <div className="mx-2 sm:mx-4 mt-2.5 mb-4 grid grid-cols-1 xl:grid-cols-3 gap-3.5 items-stretch rounded-[18px] border border-slate-200 bg-white p-3 shadow-[0_14px_34px_-18px_rgba(15,23,42,0.3)] dark:border-slate-800 dark:bg-slate-900">
          {/* Country Position (own currency) */}
          <div className="xl:col-span-1 flex min-w-0 flex-col rounded-2xl border border-t-[3px] border-slate-200 border-t-[#2563eb] bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.05),0_10px_24px_-18px_rgba(15,23,42,0.3)] dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center gap-3 mb-3.5">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-100/90 text-blue-600 font-black text-xs shrink-0 dark:bg-blue-950 dark:text-blue-400"><CurrencyName code={branchCurrency} /></span>
              <div className="min-w-0">
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-white break-words">{t(lang, "roz2.country_position", "Country Position")}{selectedCountry?.name ? ` – ${selectedCountry.name}` : ""}</h3>
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 break-words">{t(lang, "roz2.all_branches_in_country", "All branches in your country")} · <CurrencyName code={branchCurrency} /></p>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2.5 flex-1 items-stretch">
              <div className="flex flex-col items-center justify-center rounded-xl border border-emerald-100 bg-emerald-50/60 px-2 py-3.5 text-center dark:border-emerald-900/50 dark:bg-emerald-950/25">
                <span className="mb-1.5 inline-flex h-6 w-6 items-center justify-center rounded-full bg-emerald-100/80 text-emerald-600 dark:bg-emerald-900/60 dark:text-emerald-400"><ArrowUp className="h-3.5 w-3.5 stroke-[2.5]" /></span>
                <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">{tr("cj.totalCredit", "Total Credit")}</span>
                <span className="mt-1 font-mono text-sm sm:text-base font-black text-emerald-600 dark:text-emerald-400 tracking-tight" dir="ltr">{fmtAmount(recentEntriesSummary.totalCredit)}</span>
                <span className="mt-0.5 text-[10px] font-bold uppercase text-slate-400"><CurrencyName code={branchCurrency} /></span>
              </div>
              <div className="flex flex-col items-center justify-center rounded-xl border border-rose-100 bg-rose-50/60 px-2 py-3.5 text-center dark:border-rose-900/50 dark:bg-rose-950/25">
                <span className="mb-1.5 inline-flex h-6 w-6 items-center justify-center rounded-full bg-rose-100/80 text-rose-600 dark:bg-rose-900/60 dark:text-rose-400"><ArrowDown className="h-3.5 w-3.5 stroke-[2.5]" /></span>
                <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">{tr("cj.totalDebit", "Total Debit")}</span>
                <span className="mt-1 font-mono text-sm sm:text-base font-black text-rose-600 dark:text-rose-400 tracking-tight" dir="ltr">{fmtAmount(recentEntriesSummary.totalDebit)}</span>
                <span className="mt-0.5 text-[10px] font-bold uppercase text-slate-400"><CurrencyName code={branchCurrency} /></span>
              </div>
              <div className="flex flex-col items-center justify-center rounded-xl border border-blue-100 bg-blue-50/60 px-2 py-3.5 text-center dark:border-blue-900/50 dark:bg-blue-950/25">
                <span className="mb-1.5 inline-flex h-6 w-6 items-center justify-center rounded-full bg-blue-100/80 text-blue-600 dark:bg-blue-900/60 dark:text-blue-400"><Equal className="h-3.5 w-3.5 stroke-[2.5]" /></span>
                <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">{tr("lgr.balance", "Balance")}</span>
                <span className="mt-1 font-mono text-sm sm:text-base font-black text-blue-600 dark:text-blue-400 tracking-tight" dir="ltr">{fmtAmount(recentEntriesSummary.totalCredit - recentEntriesSummary.totalDebit)}</span>
                <span className="mt-0.5 text-[10px] font-bold uppercase text-slate-400"><CurrencyName code={branchCurrency} /></span>
              </div>
            </div>
          </div>
          {/* Branch-Wise Position */}
          <div className="xl:col-span-2 flex min-w-0 flex-col rounded-2xl border border-t-[3px] border-slate-200 border-t-[#7c3aed] bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.05),0_10px_24px_-18px_rgba(15,23,42,0.3)] dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center gap-3 mb-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-purple-100/90 text-purple-600 shrink-0 dark:bg-purple-950 dark:text-purple-400"><Globe2 className="h-5 w-5" /></span>
              <div className="min-w-0">
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-white break-words">{t(lang, "roz2.branch_wise_position", "Branch-Wise Position")}</h3>
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 break-words">{t(lang, "roz2.credit_debit_balance_per_branch", "Credit / Debit / Balance per branch")} · <CurrencyName code={branchCurrency} /></p>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-[10px] uppercase tracking-wider text-slate-400 dark:text-slate-500 border-b border-slate-100 dark:border-slate-800">
                    <th className="text-start font-bold pb-1.5">{tr("lgr.branch", "Branch")}</th>
                    <th className="text-end font-bold pb-1.5">{tr("lgr.credit", "Credit")}</th>
                    <th className="text-end font-bold pb-1.5">{tr("lgr.debit", "Debit")}</th>
                    <th className="text-end font-bold pb-1.5">{tr("lgr.balance", "Balance")}</th>
                  </tr>
                </thead>
                <tbody>
                  {(() => {
                    const row = countryPositionRows.find((c) => c.countryId === countryId) || countryPositionRows[0];
                    const branches = (row?.branches ?? []) as Array<{ branchName: string; branchCode?: string; totalCredit: number; totalDebit: number; balance: number }>;
                    const tot = branches.reduce((a, b) => ({ c: a.c + (b.totalCredit || 0), d: a.d + (b.totalDebit || 0), b: a.b + (b.balance || 0) }), { c: 0, d: 0, b: 0 });
                    if (branches.length === 0) {
                      return <tr><td colSpan={4} className="py-6 text-center text-slate-400">{t(lang, "roz2.no_branch_rows", "No branch activity for the selected day.")}</td></tr>;
                    }
                    return (
                      <>
                        {branches.map((b, k) => (
                          <tr key={k} className="border-b border-slate-100 dark:border-slate-800/70">
                            <td className="py-1.5 pe-2 font-bold text-slate-800 dark:text-slate-200">{b.branchCode ? <span className="font-mono text-[11px] text-slate-400 me-1">{b.branchCode}</span> : null}<bdi dir="auto">{b.branchName}</bdi></td>
                            <td className="py-1.5 text-end font-semibold text-emerald-600 dark:text-emerald-400">{fmtAmount(b.totalCredit)}</td>
                            <td className="py-1.5 text-end font-semibold text-rose-500">{fmtAmount(b.totalDebit)}</td>
                            <td className="py-1.5 text-end font-black text-slate-900 dark:text-slate-100">{fmtAmount(b.balance)}</td>
                          </tr>
                        ))}
                        <tr className="border-t-2 border-slate-200 dark:border-slate-700 font-black">
                          <td className="py-1.5 pe-2 text-slate-900 dark:text-slate-100">{t(lang, "roz2.all_branches", "All branches")}</td>
                          <td className="py-1.5 text-end text-emerald-600 dark:text-emerald-400">{fmtAmount(tot.c)}</td>
                          <td className="py-1.5 text-end text-rose-500">{fmtAmount(tot.d)}</td>
                          <td className="py-1.5 text-end text-slate-900 dark:text-slate-100">{fmtAmount(tot.b)}</td>
                        </tr>
                      </>
                    );
                  })()}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ════════ BRANCH ADMIN CARDS (prototype r5): Branch Position + Branch Details + User Details — own currency, no USD ════════ */}
      {showFormSection && !isSuperAdmin && !isCountryAdmin && (
        <div className="mx-2 sm:mx-4 mt-2.5 mb-4 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5 items-stretch rounded-[18px] border border-slate-200 bg-white p-3 shadow-[0_14px_34px_-18px_rgba(15,23,42,0.3)] dark:border-slate-800 dark:bg-slate-900">
          {/* Branch Position */}
          <div className="flex min-w-0 flex-col rounded-2xl border border-t-[3px] border-slate-200 border-t-[#2563eb] bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.05),0_10px_24px_-18px_rgba(15,23,42,0.3)] dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center gap-3 mb-3.5">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-100/90 text-blue-600 font-black text-xs shrink-0 dark:bg-blue-950 dark:text-blue-400"><CurrencyName code={branchCurrency} /></span>
              <div className="min-w-0">
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-white break-words">{t(lang, "roz2.branch_position", "Branch Position – Today")}</h3>
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 break-words">{entryDate} · <CurrencyName code={branchCurrency} /></p>
              </div>
            </div>
            <div className="flex flex-col gap-2.5 flex-1">
              <div className="flex items-center justify-between rounded-xl border border-emerald-100 bg-emerald-50/60 px-3 py-3 dark:border-emerald-900/50 dark:bg-emerald-950/25">
                <span className="flex items-center gap-2 text-[11px] font-semibold text-slate-600 dark:text-slate-300"><span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-emerald-100/80 text-emerald-600 dark:bg-emerald-900/60 dark:text-emerald-400"><ArrowUp className="h-3.5 w-3.5 stroke-[2.5]" /></span>{tr("cj.totalCredit", "Total Credit")}</span>
                <span className="font-mono text-base font-black text-emerald-600 dark:text-emerald-400" dir="ltr">{fmtAmount(recentEntriesSummary.totalCredit)}</span>
              </div>
              <div className="flex items-center justify-between rounded-xl border border-rose-100 bg-rose-50/60 px-3 py-3 dark:border-rose-900/50 dark:bg-rose-950/25">
                <span className="flex items-center gap-2 text-[11px] font-semibold text-slate-600 dark:text-slate-300"><span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-rose-100/80 text-rose-600 dark:bg-rose-900/60 dark:text-rose-400"><ArrowDown className="h-3.5 w-3.5 stroke-[2.5]" /></span>{tr("cj.totalDebit", "Total Debit")}</span>
                <span className="font-mono text-base font-black text-rose-600 dark:text-rose-400" dir="ltr">{fmtAmount(recentEntriesSummary.totalDebit)}</span>
              </div>
              <div className="flex items-center justify-between rounded-xl border border-blue-100 bg-blue-50/60 px-3 py-3 dark:border-blue-900/50 dark:bg-blue-950/25">
                <span className="flex items-center gap-2 text-[11px] font-semibold text-slate-600 dark:text-slate-300"><span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-blue-100/80 text-blue-600 dark:bg-blue-900/60 dark:text-blue-400"><Equal className="h-3.5 w-3.5 stroke-[2.5]" /></span>{t(lang, "roz2.balance_difference", "Balance Difference (Credit − Debit)")}</span>
                <span className="font-mono text-base font-black text-blue-600 dark:text-blue-400" dir="ltr">{fmtAmount(recentEntriesSummary.totalCredit - recentEntriesSummary.totalDebit)}</span>
              </div>
            </div>
          </div>
          {/* Branch Details */}
          <div className="min-w-0 rounded-2xl border border-t-[3px] border-slate-200 border-t-[#7c3aed] bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.05),0_10px_24px_-18px_rgba(15,23,42,0.3)] dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center gap-3 mb-3 border-b border-slate-100 pb-2.5 dark:border-slate-800">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-slate-600 shrink-0 dark:bg-slate-800 dark:text-slate-300"><Globe2 className="h-5 w-5" /></span>
              <div className="min-w-0">
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">{t(lang, "roz2.branch_details", "Branch Details")}</h3>
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 break-words">{t(lang, "roz2.your_branch_info", "Your branch information")}</p>
              </div>
            </div>
            <div className="space-y-1.5 text-xs">
              <div className="flex justify-between gap-2"><span className="text-slate-400 font-medium">{t(lang, "roz2.branch_name", "Branch Name")}</span><span className="font-bold text-slate-800 dark:text-slate-200 text-end break-words"><bdi dir="auto">{(selectedCityBranch as any)?.branch_name || (selectedCityBranch as any)?.name || (selectedMainBranch as any)?.name || "—"}</bdi></span></div>
              <div className="flex justify-between gap-2"><span className="text-slate-400 font-medium">{t(lang, "roz2.branch_code", "Branch Code")}</span><span className="font-mono font-bold text-slate-700 dark:text-slate-300"><bdi dir="ltr">{(selectedCityBranch as any)?.code || (selectedMainBranch as any)?.code || "—"}</bdi></span></div>
              <div className="flex justify-between gap-2"><span className="text-slate-400 font-medium">{tr("lgr.country", "Country")}</span><span className="font-medium text-slate-700 dark:text-slate-300 text-end"><bdi dir="auto">{selectedCountry?.name || "—"}</bdi></span></div>
              {((selectedCityBranch as any)?.city_name) ? (
                <div className="flex justify-between gap-2"><span className="text-slate-400 font-medium">{t(lang, "roz2.city", "City")}</span><span className="font-medium text-slate-700 dark:text-slate-300 text-end"><bdi dir="auto">{(selectedCityBranch as any).city_name}</bdi></span></div>
              ) : null}
              <div className="flex justify-between gap-2"><span className="text-slate-400 font-medium">{t(lang, "roz2.branch_currency", "Branch Currency")}</span><span className="font-bold text-slate-700 dark:text-slate-300"><CurrencyName code={branchCurrency} /></span></div>
              {((selectedCityBranch as any)?.address) ? (
                <div className="flex justify-between gap-2 pt-1 border-t border-slate-100 dark:border-slate-800"><span className="text-slate-400 font-medium shrink-0">{t(lang, "roz2.address", "Address")}</span><span className="font-medium text-slate-700 dark:text-slate-300 text-end text-[11px] break-words">{(selectedCityBranch as any).address}</span></div>
              ) : null}
            </div>
          </div>
          {/* User Details (viewer's own real profile; only fields that exist) */}
          <div className="min-w-0 rounded-2xl border border-t-[3px] border-slate-200 border-t-[#0891b2] bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.05),0_10px_24px_-18px_rgba(15,23,42,0.3)] dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center gap-3 mb-3 border-b border-slate-100 pb-2.5 dark:border-slate-800">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-slate-600 shrink-0 dark:bg-slate-800 dark:text-slate-300"><Users className="h-5 w-5" /></span>
              <div className="min-w-0">
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">{t(lang, "roz2.user_details", "User Details")}</h3>
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 break-words">{t(lang, "roz2.your_login_profile", "Your login and profile")}</p>
              </div>
            </div>
            <div className="flex items-center gap-2.5 mb-2.5">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-violet-500 to-indigo-600 text-sm font-black text-white">{((session?.user?.fullName || "?").trim().split(/\s+/).map((w) => w[0]).slice(0, 2).join("") || "?").toUpperCase()}</span>
              <div className="min-w-0">
                <div className="font-black text-slate-900 dark:text-slate-100 text-sm break-words"><bdi dir="auto">{session?.user?.fullName || "—"}</bdi></div>
                <div className="text-[11px] font-semibold text-slate-400 break-words">{userRoleLabel}</div>
              </div>
            </div>
            <div className="space-y-1.5 text-xs border-t border-slate-100 pt-2 dark:border-slate-800">
              {session?.user?.email ? (
                <div className="flex justify-between gap-2"><span className="text-slate-400 font-medium">{t(lang, "roz2.email", "Email")}</span><span className="font-medium text-slate-700 dark:text-slate-300 text-[11px] break-words">{session.user.email}</span></div>
              ) : null}
              <div className="flex justify-between gap-2"><span className="text-slate-400 font-medium">{t(lang, "roz2.role", "Role")}</span><span className="font-semibold text-slate-700 dark:text-slate-300">{userRoleLabel}</span></div>
              {/* Password is never shown: dots only, and the change flow is the existing profile page (prototype r5). */}
              <div className="flex items-center justify-between gap-2" data-testid="branch-admin-password-row">
                <span className="text-slate-400 font-medium">{t(lang, "roz2.password", "Password")}</span>
                <span className="font-black tracking-widest text-slate-700 dark:text-slate-300" aria-hidden="true">••••••••••</span>
              </div>
            </div>
            <a href="/dashboard/settings/profile" data-testid="branch-admin-change-password" className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"><Lock className="h-3.5 w-3.5" />{t(lang, "roz2.change_password", "Change Password")}</a>
          </div>
        </div>
      )}

      {/* Selected Account bar — shown when counter ledger is picked */}
      {selectedCounterLedger && (
        <div className="mx-4 mb-3 rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900 overflow-hidden">
          <div className="flex items-center gap-2 px-4 py-2 border-b border-slate-100 dark:border-slate-800 bg-purple-50/50 dark:bg-purple-900/10">
            <div className="bg-purple-600 p-1 rounded-full text-white">
              <Users className="h-3.5 w-3.5" />
            </div>
            <h4 className="text-xs font-black uppercase tracking-wider text-purple-800 dark:text-purple-400">
              {t(lang, "roz.selected_account", "Selected Account")}
            </h4>
          </div>
          <div data-testid="roz-selected-account-bar" className="grid grid-cols-2 gap-x-4 gap-y-2 px-4 py-2.5 sm:grid-cols-3 lg:grid-cols-6">
            {(() => {
              const acctName = selectedCounterLedger.accountName || selectedCounterLedger.ledgerName || "-";
              const ownerCode = selectedCounterLedger.customerNumber || "";
              const label = "block truncate text-[9.5px] font-black uppercase tracking-wider text-slate-400";
              const value = "block min-w-0 truncate text-xs font-extrabold text-slate-800 dark:text-slate-100";
              return (
                <>
                  <div className="min-w-0">
                    <span className={label}>{t(lang, "rozrep.account_no", "Account No")}</span>
                    <span className={`${value} font-mono`} title={selectedCounterLedger.accountCode || selectedCounterLedger.ledgerCode || "-"}>
                      {selectedCounterLedger.accountCode || selectedCounterLedger.ledgerCode || "-"}
                    </span>
                  </div>
                  <div className="min-w-0 sm:col-span-2 lg:col-span-2">
                    <span className={label}>{t(lang, "roz.account_name", "Account Name")}</span>
                    <span className={value} title={acctName}>{acctName}</span>
                  </div>
                  <div className="min-w-0">
                    <span className={label}>{t(lang, "common.category", "Category")}</span>
                    {selectedCounterLedger.accountKind ? (
                      <span className="mt-0.5 inline-flex max-w-full items-center truncate rounded-full border border-purple-200 bg-purple-50 px-2 py-0.5 text-[10px] font-bold text-purple-700 dark:border-purple-800 dark:bg-purple-950/40 dark:text-purple-300">
                        {localizeTerm(selectedCounterLedger.accountKind, lang)}
                      </span>
                    ) : (
                      <span className={value}>-</span>
                    )}
                  </div>
                  <div className="min-w-0">
                    <span className={label}>{t(lang, "roz.owner_customer", "Owner / Customer")}</span>
                    <span className="flex min-w-0 items-center gap-1 text-xs font-extrabold text-slate-800 dark:text-slate-100" title={ownerCode ? `${acctName} (${ownerCode})` : acctName}>
                      <User className="h-3 w-3 shrink-0 text-slate-400" />
                      {ownerCode ? (
                        <span className="truncate font-mono text-[10.5px]">{ownerCode}</span>
                      ) : (
                        <span className="truncate">{acctName}</span>
                      )}
                    </span>
                  </div>
                  <div className="min-w-0">
                    <span className={label}>{t(lang, "hr.f_currency", "Currency")}</span>
                    <span className="flex min-w-0 items-center gap-1 text-xs font-extrabold text-slate-800 dark:text-slate-100" title={selectedCounterLedger.ledgerCurrency ? CURRENCY_FULL_NAMES[selectedCounterLedger.ledgerCurrency] || selectedCounterLedger.ledgerCurrency : "-"}>
                      <CircleDollarSign className="h-3 w-3 shrink-0 text-slate-400" />
                      <span className="truncate"><CurrencyName code={selectedCounterLedger.ledgerCurrency || "-"} /></span>
                    </span>
                  </div>
                  {selectedCounterLedger.companyName && (
                    <div className="min-w-0 col-span-2 sm:col-span-3 lg:col-span-6">
                      <span className={label}>{t(lang, "hr.pp_company", "Company")}</span>
                      <span className={value} title={selectedCounterLedger.companyName}>{selectedCounterLedger.companyName}</span>
                    </div>
                  )}
                </>
              );
            })()}
          </div>
        </div>
      )}

      <div className="space-y-4 px-4 pb-4">

        {intakeDraft.draft && !intakeBannerDismissed ? (
          <div className="rounded-lg border border-violet-200 bg-violet-50 px-4 py-3 text-xs dark:border-violet-800 dark:bg-violet-950/20">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <p className="font-bold text-violet-900 dark:text-violet-300">
                  {t(lang, "roz.cef_intake_banner_title", "Prefilled from reviewed document")} {intakeDraft.draftNo ? `· ${intakeDraft.draftNo}` : ""}
                </p>
                <p className="text-violet-700 dark:text-violet-400">
                  {t(lang, "roz.cef_intake_banner_body", "Amount, currency, date and reference were carried over from the AI document review. Verify every field and choose the counter ledger before saving — nothing posts until you confirm.")}
                </p>
                {intakeSuggestedParty ? (
                  <p className="font-semibold text-violet-800 dark:text-violet-300">
                    {t(lang, "roz.cef_intake_suggested_party", "Suggested party")}: {intakeSuggestedParty}
                  </p>
                ) : null}
              </div>
              <button
                type="button"
                onClick={() => setIntakeBannerDismissed(true)}
                className="shrink-0 rounded p-1 text-violet-500 hover:bg-violet-100 dark:hover:bg-violet-900"
                aria-label={t(lang, "roz.cef_dismiss", "Dismiss")}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        ) : null}
        {message ? (
          <div className={cn(
            "rounded-lg border px-4 py-2.5 text-xs font-semibold flex items-center gap-2",
            messageIsError
              ? "border-rose-200 bg-rose-50 text-rose-900 dark:bg-rose-950/20 dark:border-rose-800 dark:text-rose-400"
              : "border-emerald-200 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/20 dark:border-emerald-800 dark:text-emerald-400"
          )}>
            <CheckCircle className={cn(
              "h-4 w-4",
              messageIsError ? "text-rose-600 hidden" : "text-emerald-600"
            )} />
            <span>{message}</span>
          </div>
        ) : null}





        {/* ── NEW CASH ENTRY MODAL (MATCHING REFERENCE DESIGN IMAGE 2) ── */}
        {showPaymentWorkReport && (
          <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-950/70 p-2 sm:p-4 overflow-y-auto backdrop-blur-xs font-sans">
            <div className="dgt-cj-modal relative w-full max-w-[1220px] rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 shadow-2xl my-auto flex flex-col max-h-[calc(100dvh-2rem)] overflow-hidden" role="dialog" aria-modal="true">
              
              {/* ── MODAL HEADER ── */}
              <div className="flex shrink-0 items-center justify-between border-b border-slate-200 dark:border-slate-800 px-6 py-3.5 bg-white dark:bg-slate-950">
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-xs shrink-0">
                    <Banknote className="h-5 w-5" />
                  </span>
                  <div>
                    <h2 className="text-base font-black text-slate-900 dark:text-white leading-tight">
                      {tr("cj.mTitle", "New Cash Entry")}
                    </h2>
                    <p className="text-xs text-slate-500 font-medium">
                      {tr("cj.mSubtitle", "Record cash transaction in Roznamcha")}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setShowPaymentWorkReport(false);
                    setEditEntryId(null);
                  }}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 dark:hover:text-slate-200 transition cursor-pointer"
                  aria-label={tr("cj.close", "Close")}
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              {/* ── MODAL BODY (TWO COLUMNS: LEFT 7 COLS, RIGHT 5 COLS) ── */}
              <div className="flex-1 overflow-y-auto p-5 space-y-4">
                {message ? (
                  <div
                    className={cn(
                      "rounded-xl border p-3 text-xs font-semibold flex items-center justify-between gap-2 shadow-xs",
                      messageIsError
                        ? "border-rose-200 bg-rose-50 text-rose-900 dark:bg-rose-950/30 dark:border-rose-800 dark:text-rose-300"
                        : "border-emerald-200 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/30 dark:border-emerald-800 dark:text-emerald-300"
                    )}
                  >
                    <div className="flex items-center gap-2">
                      {messageIsError ? (
                        <AlertCircle className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
                      ) : (
                        <CheckCircle className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                      )}
                      <span>{message}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setMessage(null)}
                      className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-0.5"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                ) : null}

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                  
                  {/* ════════ LEFT COLUMN: MAIN ENTRY FLOW (STEPS 1 TO 6) ════════ */}
                  <div className="lg:col-span-7 space-y-4">
                    
                    {/* Step 1: Entry Scope & Branch */}
                    <div className="space-y-2.5 p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-blue-600 text-white text-xs font-black shrink-0">
                            1
                          </span>
                          <div>
                            <h4 className="text-xs font-black text-slate-900 dark:text-white">
                              {tr("cj.mStep1", "Entry Scope & Branch")}
                            </h4>
                            <p className="text-[10px] text-slate-400 font-medium">
                              {tr("cj.mStep1Sub", "Select the operating branch for this entry")}
                            </p>
                          </div>
                        </div>

                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50/70 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 text-[10px] font-black uppercase">
                          <Building2 className="h-3 w-3" />
                          <span>
                            {selectedCountry ? `${selectedCountry.name.toUpperCase()} - ${selectedCityBranch?.name?.toUpperCase() || selectedMainBranch?.name?.toUpperCase() || tr("cj.mSelectBranchU", "SELECT BRANCH")}` : tr("cj.mSelectCountryBranchU", "SELECT COUNTRY & BRANCH")}
                          </span>
                          {isCountryAdmin && (
                            <span className="inline-flex items-center gap-0.5 bg-amber-500 text-white rounded px-1.5 py-0.5 text-[8px] font-black tracking-wider">
                              <Lock className="h-2 w-2" />
                              {tr("cj.mLockedU", "LOCKED")}
                            </span>
                          )}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                        <div className="space-y-1">
                          <div className="flex items-center justify-between">
                            <Label className="text-[10px] font-bold text-slate-500 uppercase">{t(lang, "common.country", "Country")}</Label>
                            {isCountryAdmin && (
                              <span className="text-[8px] font-black text-amber-700 dark:text-amber-400 flex items-center gap-0.5">
                                <Lock className="h-2 w-2" />
                                {tr("cj.mLocked", "Locked")}
                              </span>
                            )}
                          </div>
                          <select
                            value={countryId}
                            disabled={loadingCountries || isCountryAdmin || (!isSuperAdmin && effectiveScopeMode !== "super_admin")}
                            onChange={(e) => {
                              setCountryId(e.target.value);
                              setCountryBranchId("");
                              setCityBranchId("");
                              setCounterLedgerId("");
                              setSelectedLookupLedger(null);
                            }}
                            className="h-8.5 w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 px-2 text-[11px] font-bold text-slate-800 dark:text-slate-200 outline-none"
                          >
                            <option value="">{t(lang, "roz.all_countries", "All Countries")}</option>
                            {countries.map((c) => (
                              <option key={c.id} value={c.id}>
                                {getCountryFlag(c.name)} {c.name}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="space-y-1">
                          <Label className="text-[10px] font-bold text-slate-500 uppercase">{t(lang, "roz.branch_name", "Main Branch")}</Label>
                          <select
                            value={countryBranchId}
                            disabled={!countryId}
                            onChange={(e) => {
                              setCountryBranchId(e.target.value);
                              setCityBranchId("");
                            }}
                            className="h-8.5 w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 px-2 text-[11px] font-bold text-slate-800 dark:text-slate-200 outline-none"
                          >
                            <option value="">{t(lang, "cef.select_branch_ellipsis", "Select Branch...")}</option>
                            {mainBranches.map((b) => (
                              <option key={b.id} value={b.id}>
                                {b.name}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="space-y-1">
                          <Label className="text-[10px] font-bold text-slate-500 uppercase">{t(lang, "cef.branch_category", "Branch Category")}</Label>
                          <select
                            value={branchCategory}
                            onChange={(e) => {
                              setBranchCategory(e.target.value as "business" | "agent");
                              setCityBranchId("");
                            }}
                            className="h-8.5 w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 px-2 text-[11px] font-bold text-slate-800 dark:text-slate-200 outline-none"
                          >
                            <option value="business">{t(lang, "cef.business_branch", "Business Branch")}</option>
                            <option value="agent">{t(lang, "cef.clearing_agent", "Clearing Agent")}</option>
                          </select>
                        </div>

                        <div className="space-y-1">
                          <Label className="text-[10px] font-bold text-slate-500 uppercase">{t(lang, "cef.city_branch_label", "City / Branch")}</Label>
                          <select
                            value={cityBranchId}
                            disabled={!countryBranchId && cityBranches.length === 0}
                            onChange={(e) => setCityBranchId(e.target.value)}
                            className="h-8.5 w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 px-2 text-[11px] font-bold text-slate-800 dark:text-slate-200 outline-none truncate"
                          >
                            <option value="">{t(lang, "cef.select_city_ellipsis", "Select City...")}</option>
                            {cityBranches.map((b) => (
                              <option key={b.id} value={b.id}>
                                {b.name}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    </div>

                    {/* Step 2: Search & Select Account */}
                    <div className="space-y-2.5 p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-blue-600 text-white text-xs font-black shrink-0">
                            2
                          </span>
                          <div>
                            <h4 className="text-xs font-black text-slate-900 dark:text-white">
                              {tr("cef.step2_title", "Search & Select Account")}
                            </h4>
                            <p className="text-[10px] text-slate-400 font-medium">
                              {tr("cef.step2_subtitle", "Choose recipient customer or account for payment posting")}
                            </p>
                          </div>
                        </div>

                        {/* Search Mode Toggle */}
                        {canCrossBranchLookup && (
                          <div className="flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] font-bold">
                            <button
                              type="button"
                              onClick={() => {
                                setAccountSearchMode("same_branch");
                                clearSelectedAccount();
                              }}
                              className={cn(
                                "px-2.5 py-1 rounded-md transition cursor-pointer flex items-center gap-1",
                                accountSearchMode === "same_branch"
                                  ? "bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-300 shadow-2xs font-black"
                                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900"
                              )}
                            >
                              <Building2 className="h-3 w-3" />
                              <span>{tr("cef.same_branch_accounts", "Same Branch")}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setAccountSearchMode("cross_branch");
                                clearSelectedAccount();
                              }}
                              className={cn(
                                "px-2.5 py-1 rounded-md transition cursor-pointer flex items-center gap-1.5",
                                accountSearchMode === "cross_branch"
                                  ? "bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 shadow-2xs font-black"
                                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900"
                              )}
                            >
                              <Globe className="h-3 w-3" />
                              <span>{tr("cef.cross_branch_recipient", "Cross-Branch Recipient")}</span>
                              <span className="text-[8px] bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 px-1 rounded font-black">
                                {tr("cef.same_country_badge", "Same Country")}
                              </span>
                            </button>
                          </div>
                        )}
                      </div>

                      {accountSearchMode === "same_branch" ? (
                        <SearchSelect
                          label=""
                          value={counterLedgerId}
                          placeholder={t(lang, "cef.search_account_ph", "Search account code or name...")}
                          options={accountOptions}
                          disabled={loadingLedgers}
                          onValueChange={handleCounterLedgerChange}
                          onSearchValueChange={setAccountNoInput}
                        />
                      ) : (
                        /* Restricted Cross-Branch Recipient Lookup */
                        <div className="relative space-y-1.5">
                          <div className="relative">
                            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                            <Input
                              value={crossBranchQuery}
                              onChange={(e) => {
                                setCrossBranchQuery(e.target.value);
                                setCrossBranchDropdownOpen(true);
                              }}
                              onFocus={() => {
                                if (crossBranchResults.length > 0) setCrossBranchDropdownOpen(true);
                              }}
                              placeholder={tr("cef.cross_branch_search_ph", "Search recipient by account number or customer name in other branches...")}
                              className="h-10 pl-9 pr-8 text-xs font-semibold bg-white dark:bg-slate-950 border-indigo-200 dark:border-indigo-800 focus:border-indigo-500"
                            />
                            {loadingCrossBranch && (
                              <RefreshCw className="h-3.5 w-3.5 animate-spin absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" />
                            )}
                          </div>

                          <div className="flex items-center gap-1.5 text-[10px] text-slate-500 font-semibold px-1">
                            <ShieldCheck className="h-3 w-3 text-indigo-600 shrink-0" />
                            <span>{tr("cef.restricted_lookup_hint", "Restricted Lookup: Displays only account number, customer name and branch. Ledger balances and history remain isolated.")}</span>
                          </div>

                          {crossBranchDropdownOpen && crossBranchResults.length > 0 && (
                            <div className="absolute left-0 right-0 top-full z-50 mt-1 max-h-64 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl p-1 space-y-1">
                              {crossBranchResults.map((acc) => (
                                <button
                                  key={acc.id}
                                  type="button"
                                  onClick={() => handleSelectCrossBranchAccount(acc)}
                                  className="w-full text-left p-2.5 rounded-lg hover:bg-indigo-50/70 dark:hover:bg-indigo-950/40 border border-transparent hover:border-indigo-100 transition cursor-pointer flex items-center justify-between gap-3"
                                >
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-2">
                                      <span className="font-mono font-bold text-xs text-indigo-700 dark:text-indigo-400">
                                        {acc.accountNumber || acc.code}
                                      </span>
                                      <span className="font-bold text-xs text-slate-900 dark:text-white truncate">
                                        {acc.name || acc.customerName}
                                      </span>
                                    </div>
                                    <div className="text-[10px] text-slate-500 flex items-center gap-2 mt-0.5">
                                      <span>🏢 {acc.owningBranchName} ({acc.owningBranchCode})</span>
                                      <span className="font-bold text-indigo-700 dark:text-indigo-300">{acc.operationalDomain === "shipping" ? tr("accw.shipping", "Shipping Line") : tr("accw.business", "Business")}</span>
                                      {acc.cityName && <span>• {acc.cityName}</span>}
                                      {acc.currency && <span className="font-mono font-bold">• <CurrencyName code={acc.currency} /></span>}
                                    </div>
                                  </div>
                                  <span className="shrink-0 text-[9px] font-black uppercase px-2 py-0.5 rounded bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 border border-indigo-200">
                                    {tr("cef.select_recipient", "Select Recipient")}
                                  </span>
                                </button>
                              ))}
                            </div>
                          )}

                          {crossBranchDropdownOpen && !loadingCrossBranch && crossBranchQuery.trim().length >= 2 && crossBranchResults.length === 0 && (
                            <div className="p-3 text-center text-xs text-slate-500 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                              {tr("cef.no_cross_branch_account", "No recipient accounts found in other branches matching your search.")}
                            </div>
                          )}
                        </div>
                      )}

                      {/* Recipient Confirmation Card */}
                      {(selectedCounterLedger || selectedCrossBranchAccount) && (
                        <div className={cn(
                          "p-3 rounded-xl border text-xs shadow-2xs space-y-2 transition-all",
                          selectedCrossBranchAccount
                            ? "bg-indigo-50/80 dark:bg-indigo-950/30 border-indigo-200 dark:border-indigo-800"
                            : "bg-emerald-50/90 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800"
                        )}>
                          <div className="flex items-center justify-between flex-wrap gap-2">
                            <div className="flex items-center gap-2 flex-wrap">
                              <CheckCircle className={cn(
                                "h-4 w-4 shrink-0",
                                selectedCrossBranchAccount ? "text-indigo-600 dark:text-indigo-400" : "text-emerald-600 dark:text-emerald-400"
                              )} />
                              <span className={cn(
                                "font-extrabold uppercase text-[10px] tracking-wide",
                                selectedCrossBranchAccount ? "text-indigo-900 dark:text-indigo-200" : "text-emerald-900 dark:text-emerald-200"
                              )}>
                                {selectedCrossBranchAccount ? tr("cef.cross_branch_confirmed", "Cross-Branch Recipient Confirmed") : tr("cef.account_selected", "Account Selected")}
                              </span>
                              <span className="font-mono font-bold text-slate-800 dark:text-slate-200">
                                {selectedCrossBranchAccount?.accountNumber || selectedCrossBranchAccount?.code || selectedCounterLedger?.accountCode || selectedCounterLedger?.ledgerCode}
                              </span>
                              <span className="font-black text-slate-950 dark:text-white">
                                {selectedCrossBranchAccount?.name || selectedCrossBranchAccount?.customerName || selectedCounterLedger?.accountName || selectedCounterLedger?.ledgerName}
                              </span>
                            </div>
                            <span className={cn(
                              "px-2 py-0.5 rounded-full text-[10px] font-black border",
                              selectedCrossBranchAccount
                                ? "bg-indigo-100 dark:bg-indigo-900/60 text-indigo-800 dark:text-indigo-200 border-indigo-300 dark:border-indigo-700"
                                : "bg-emerald-100 dark:bg-emerald-900/60 text-emerald-800 dark:text-emerald-200 border-emerald-300 dark:border-emerald-700"
                            )}>
                              {selectedCrossBranchAccount ? tr("cef.cross_branch_badge", "Cross-Branch Authorized") : tr("cef.verified_badge", "Verified ✓")}
                            </span>
                          </div>

                          {/* Recipient Details & Owning Branch Confirmation */}
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-slate-200/60 dark:border-slate-800 text-[11px]">
                            <div>
                              <span className="text-slate-500 font-semibold">{tr("cef.owning_branch", "Recipient Owning Branch")}: </span>
                              <strong className="text-slate-900 dark:text-slate-150">
                                {selectedCrossBranchAccount ? `${selectedCrossBranchAccount.owningBranchName} (${selectedCrossBranchAccount.owningBranchCode})` : (selectedCounterLedger?.cityBranchName || selectedCounterLedger?.countryBranchName || selectedMainBranch?.name || "Same Branch")}
                              </strong>
                            </div>
                            <div>
                              <span className="text-slate-500 font-semibold">{tr("cef.originating_branch", "Originating Paying Branch")}: </span>
                              <strong className="text-slate-900 dark:text-slate-150">
                                {selectedCityBranch?.name || selectedMainBranch?.name || "Active Branch"} ({selectedMainBranch?.code || "MB"})
                              </strong>
                            </div>
                          </div>

                          {selectedCrossBranchAccount && (
                            <div className="flex items-center gap-1.5 text-[10px] font-semibold text-indigo-700 dark:text-indigo-300 bg-indigo-100/50 dark:bg-indigo-900/30 p-2 rounded-lg">
                              <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                              <span>{tr("cef.isolated_ledger_notice", "Confidential Isolation Active: Recipient ledger records and balances remain restricted. Payment will post with inter-branch settlement audit trail.")}</span>
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Step 3: Roznamcha Details */}
                    <div className="space-y-2.5 p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-blue-600 text-white text-xs font-black shrink-0">
                            3
                          </span>
                          <div>
                            <h4 className="text-xs font-black text-slate-900 dark:text-white">
                              {tr("cj.mStep3", "Roznamcha Details")}
                            </h4>
                            <p className="text-[10px] text-slate-400 font-medium">
                              {tr("cj.mStep3Sub", "Transaction type, category and reference information")}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          <Label className="text-[10px] font-black text-slate-500 uppercase">
                            {tr("cj.mDailyDate", "Daily Payment Date")} <span className="text-red-500">*</span>
                          </Label>
                          <div className="relative">
                            <Input
                              type="date"
                              value={entryDate}
                              onChange={(e) => setEntryDate(e.target.value)}
                              className="h-8 text-xs font-bold w-36 bg-white dark:bg-slate-950"
                            />
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                        <div className="space-y-1">
                          <Label className="text-[10px] font-bold text-slate-500 uppercase">
                            {tr("cj.mRozType", "Roznamcha Type")} <span className="text-red-500">*</span>
                          </Label>
                          <select
                            value={roznamchaType}
                            onChange={(e) => setRoznamchaType(e.target.value)}
                            className="h-8.5 w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 px-2 text-[11px] font-bold text-slate-800 dark:text-slate-200 outline-none"
                          >
                            <option value="Cash Book No.">{tr("cj.mOptCashBook", "Cash Book No.")}</option>
                            <option value="Roznamcha Book No.">{tr("cj.mOptRozBook", "Roznamcha Book No.")}</option>
                            <option value="Receipt No.">{tr("cj.mOptReceiptNo", "Receipt No.")}</option>
                          </select>
                        </div>

                        <div className="space-y-1">
                          <Label className="text-[10px] font-bold text-slate-500 uppercase">
                            {tr("cj.mRozNumber", "Roznamcha Number")} <span className="text-red-500">*</span>
                          </Label>
                          <Input
                            value={roznamchaNumber}
                            onChange={(e) => setRoznamchaNumber(e.target.value)}
                            placeholder={tr("cj.mRozNumberPh", "Number")}
                            className="h-8.5 text-xs font-mono font-bold bg-white dark:bg-slate-950"
                          />
                        </div>

                        <div className="space-y-1">
                          <Label className="text-[10px] font-bold text-slate-500 uppercase">
                            {tr("cj.mRozCategory", "Roznamcha Category")} <span className="text-red-500">*</span>
                          </Label>
                          <select
                            id="cash-entry-roz-category"
                            value={paymentType}
                            onChange={(e) => {
                              const val = e.target.value as any;
                              setPaymentType(val);
                              setRoznamchaBookType(val ? "branch_payment_voucher" : "");
                            }}
                            className="h-8.5 w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 px-2 text-[11px] font-bold text-slate-800 dark:text-slate-200 outline-none"
                          >
                            <option value="cash">{t(lang, "cef.opt_cash_roznamcha", "Cash Roznamcha")}</option>
                            <option value="bank">{t(lang, "cef.opt_bank_roznamcha", "Bank Roznamcha")}</option>
                            <option value="business">{t(lang, "cef.opt_business_roznamcha", "Business Roznamcha")}</option>
                            <option value="invoice">{t(lang, "cef.opt_invoice_journal", "Invoice Journal")}</option>
                            <option value="transfer">{t(lang, "cef.opt_transfer", "Transfer")}</option>
                          </select>
                        </div>

                        <div className="space-y-1">
                          <Label className="text-[10px] font-bold text-slate-500 uppercase">
                            {tr("cj.mCurrencyType", "Currency Type")} <span className="text-red-500">*</span>
                          </Label>
                          <select
                            value={currency || branchCurrency}
                            onChange={(e) => changeEntryCurrency(e.target.value)}
                            className="h-8.5 w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 px-2 text-[11px] font-bold text-slate-800 dark:text-slate-200 outline-none"
                          >
                            <option value="USD">USD</option>
                            <option value="PKR">PKR</option>
                            <option value="AED">AED</option>
                            <option value="INR">INR</option>
                            <option value="SAR">SAR</option>
                            <option value="AFN">AFN</option>
                          </select>
                        </div>
                      </div>
                    </div>

                    {/* Step 4: Category Details (Dynamic based on Roznamcha Category) */}
                    <div className="space-y-2.5 p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs">
                      <div className="flex items-center gap-2">
                        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-blue-600 text-white text-xs font-black shrink-0">
                          4
                        </span>
                        <div>
                          <h4 className="text-xs font-black text-slate-900 dark:text-white">
                            {paymentType === "bank"
                              ? tr("cj.mBankDetails", "Bank Details")
                              : paymentType === "business" || paymentType === "invoice"
                              ? tr("cj.mBusinessDetails", "Business / Invoice Details")
                              : paymentType === "transfer"
                              ? tr("cj.mTransferDetails", "Transfer Details")
                              : tr("cj.mCashDetails", "Cash Details")}
                          </h4>
                          <p className="text-[10px] text-slate-400 font-medium">
                            {paymentType === "bank"
                              ? tr("cj.mBankSub", "Bank account, method and reference for {c} banking").replace("{c}", activeCountryIso || tr("cj.mLocal", "local"))
                              : paymentType === "transfer"
                              ? "Compact three-field layout · Add new names inside dropdowns"
                              : tr("cj.mCashSub", "Receiver / Sender identification and contact information")}
                          </p>
                        </div>
                      </div>

                      {paymentType === "bank" ? (
                        <TransferDetailsSection
                          bankName={typeDetails.bankName || ""}
                          onBankNameChange={(bankName) => setTypeDetails(p => ({ ...p, bankName }))}
                          onBankRecordChange={(bank) => setTypeDetails(p => ({ ...p, bankId: bank?.id || "", bankName: bank?.bank_name || p.bankName }))}
                          transferMode={typeDetails.method || typeDetails.transferType || ""}
                          onTransferModeChange={(method) => setTypeDetails(p => ({ ...p, method, transferType: method }))}
                          transactionReference={typeDetails.transferReferenceNumber || typeDetails.refNo || typeDetails.chequeNo || ""}
                          onTransactionReferenceChange={(refNo) => setTypeDetails(p => ({ ...p, refNo, ref: refNo, transferReferenceNumber: refNo, chequeNo: refNo }))}
                          attachmentFile={attachmentFile} onAttachmentChange={setAttachmentFile}
                          countryId={selectedCountry?.id || session?.scopes?.countryIds?.[0] || undefined}
                          showAttachment={true} lang={lang as SupportedLanguage}
                        />
                      ) : paymentType === "business" || paymentType === "invoice" ? (
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                          <div className="space-y-1">
                            <Label className="text-[10px] font-bold text-slate-500 uppercase">{tr("cj.mInvoiceNumber", "Invoice / Bill Number")}</Label>
                            <Input
                              value={typeDetails.invoiceNumber || ""}
                              onChange={(e) => setTypeDetails((p) => ({ ...p, invoiceNumber: e.target.value }))}
                              placeholder={tr("cj.mInvoicePh", "Invoice number")}
                              className="h-8.5 text-xs font-mono font-bold bg-white dark:bg-slate-950"
                            />
                          </div>

                          <div className="space-y-1">
                            <Label className="text-[10px] font-bold text-slate-500 uppercase">{t(lang, "cef.business_vendor_name", "Business / Vendor Name")}</Label>
                            <Input
                              value={typeDetails.purchaseInfo || typeDetails.businessName || ""}
                              onChange={(e) => setTypeDetails((p) => ({ ...p, purchaseInfo: e.target.value, businessName: e.target.value }))}
                              placeholder={t(lang, "cef.supplier_ph", "Supplier LLC")}
                              className="h-8.5 text-xs font-bold bg-white dark:bg-slate-950"
                            />
                          </div>

                          <div className="space-y-1">
                            <Label className="text-[10px] font-bold text-slate-500 uppercase">{t(lang, "cef.contact_person", "Contact Person")}</Label>
                            <Input
                              value={typeDetails.receiverSenderName || ""}
                              onChange={(e) => setTypeDetails((p) => ({ ...p, receiverSenderName: e.target.value }))}
                              placeholder={t(lang, "cef.representative_name_ph", "Representative name")}
                              className="h-8.5 text-xs font-bold bg-white dark:bg-slate-950"
                            />
                          </div>

                          <div className="space-y-1">
                            <Label className="text-[10px] font-bold text-slate-500 uppercase">{t(lang, "cef.invoice_copy_upload", "Invoice Copy Upload")}</Label>
                            <label className="flex items-center justify-center gap-1.5 h-8.5 px-3 rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50/60 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 hover:bg-blue-100 text-xs font-bold cursor-pointer transition">
                              <Paperclip className="h-3.5 w-3.5" />
                              <span>{attachmentFile ? attachmentFile.name.slice(0, 12) : t(lang, "cef.attach_file", "Attach File")}</span>
                              <input
                                type="file"
                                className="hidden"
                                onChange={(e) => {
                                  const file = e.target.files?.[0] ?? null;
                                  setAttachmentFile(file);
                                }}
                              />
                            </label>
                          </div>
                        </div>
                      ) : paymentType === "transfer" ? (
                        <TransferDetailsSection
                          bankName={typeDetails.bankName || ""}
                          onBankNameChange={(name) => setTypeDetails((p) => ({ ...p, bankName: name }))}
                          transferMode={typeDetails.method || typeDetails.transferType || "Bank Transfer"}
                          onTransferModeChange={(mode) => setTypeDetails((p) => ({ ...p, method: mode, transferType: mode }))}
                          transactionReference={typeDetails.transferReferenceNumber || typeDetails.refNo || typeDetails.ref || ""}
                          onTransactionReferenceChange={(ref) => setTypeDetails((p) => ({ ...p, transferReferenceNumber: ref, refNo: ref, ref }))}
                          attachmentFile={attachmentFile}
                          onAttachmentChange={(file) => setAttachmentFile(file)}
                          countryId={countryId}
                          countryIso={activeCountryIso}
                          showAttachment={true}
                          lang={lang}
                        />
                      ) : (
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                          <div className="space-y-1">
                            <Label className="text-[10px] font-bold text-slate-500 uppercase">{t(lang, "cef.receiver_sender_name", "Receiver / Sender Name")}</Label>
                            <Input
                              value={typeDetails.receiverSenderName || ""}
                              onChange={(e) => setTypeDetails((p) => ({ ...p, receiverSenderName: e.target.value }))}
                              placeholder={t(lang, "cef.full_name_ph", "Full name")}
                              className="h-8.5 text-xs font-bold bg-white dark:bg-slate-950"
                            />
                          </div>

                          <div className="space-y-1">
                            <Label className="text-[10px] font-bold text-slate-500 uppercase">{tr("cj.mMobile", "Mobile Number")}</Label>
                            <Input
                              value={typeDetails.mobileNumber || ""}
                              onChange={(e) => setTypeDetails((p) => ({ ...p, mobileNumber: e.target.value }))}
                              placeholder={tr("cj.mMobilePh", "Mobile number")}
                              className="h-8.5 text-xs font-mono font-bold bg-white dark:bg-slate-950"
                              dir="ltr"
                            />
                          </div>

                          <div className="space-y-1">
                            <Label className="text-[10px] font-bold text-slate-500 uppercase">{tr("cj.mWhatsapp", "WhatsApp Number")}</Label>
                            <Input
                              value={typeDetails.whatsappNumber || ""}
                              onChange={(e) => setTypeDetails((p) => ({ ...p, whatsappNumber: e.target.value }))}
                              placeholder={tr("cj.mWhatsappPh", "WhatsApp number")}
                              className="h-8.5 text-xs font-mono font-bold bg-white dark:bg-slate-950"
                              dir="ltr"
                            />
                          </div>

                          <div className="space-y-1">
                            <Label className="text-[10px] font-bold text-slate-500 uppercase">{tr("cj.mIdCard", "ID Card Copy Upload")}</Label>
                            <label className="flex items-center justify-center gap-1.5 h-8.5 px-3 rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50/60 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 hover:bg-blue-100 text-xs font-bold cursor-pointer transition">
                              <Paperclip className="h-3.5 w-3.5" />
                              <span>{attachmentFile ? attachmentFile.name.slice(0, 12) : tr("cj.mAttach", "Attach File")}</span>
                              <input
                                type="file"
                                className="hidden"
                                onChange={(e) => {
                                  const file = e.target.files?.[0] ?? null;
                                  setAttachmentFile(file);
                                }}
                              />
                            </label>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Step 5: Transaction Conversion (Local Calculation) */}
                    <div className="space-y-2.5 p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs">
                      <div className="flex items-center gap-2">
                        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-blue-600 text-white text-xs font-black shrink-0">
                          5
                        </span>
                        <div>
                          <h4 className="text-xs font-black text-slate-900 dark:text-white">
                            {tr("cj.mStep5", "Transaction Conversion (Local Calculation)")}
                          </h4>
                          <p className="text-[10px] text-slate-400 font-medium">
                            {tr("cj.mStep5Sub", "Enter amount and conversion rate")} (1 <CurrencyName code={currency || "—"} /> = {exchangeRate || "—"})
                          </p>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                        <div className={cn("space-y-1", isLocalCurrency ? "sm:col-span-6" : "sm:col-span-3")}>
                          <Label className="text-[10px] font-bold text-slate-500 uppercase">
                            {isLocalCurrency ? tr("cj.mAmount", "Amount") : tr("cj.mQuantity", "Quantity (Foreign Amount)")} <span className="text-red-500">*</span>
                          </Label>
                          <Input
                            value={calcAmount}
                            onChange={(e) => setCalcAmount(e.target.value)}
                            placeholder="0.00"
                            className="h-9 text-xs font-mono font-bold bg-white dark:bg-slate-950"
                          />
                        </div>

                        {/* Rate / operation toggle only apply to a real currency conversion —
                            a same-currency entry has no rate, so hide them and free the space
                            for the Amount and Converted Amount fields. */}
                        {!isLocalCurrency && (
                          <>
                            <div className="sm:col-span-3 space-y-1">
                              <Label className="text-[10px] font-bold text-slate-500 uppercase">
                                {tr("cj.mRate", "Transaction Rate")} (<CurrencyName code={branchCurrency || "—"} />) <span className="text-red-500">*</span>
                              </Label>
                              <Input
                                value={exchangeRate}
                                onChange={(e) => { setExchangeRate(e.target.value); setExchangeRateSource("manual"); }}
                                readOnly={approvedRateForEntry}
                                inputMode="decimal"
                                placeholder="0.0000"
                                className="h-9 text-xs font-mono font-bold bg-white dark:bg-slate-950"
                              />
                            </div>

                            {/* The operation follows the entry currency (derivedCalcOp); it is shown, not chosen. */}
                            <div className="sm:col-span-3 space-y-1">
                              <Label className="text-[10px] font-bold text-slate-500 uppercase">{tr("cj.mOperation", "Operation")}</Label>
                              <div className="h-9 flex items-center rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 px-3 text-xs font-bold text-slate-700 dark:text-slate-200">
                                {calcOp === "mul" ? "× " : "÷ "}{calcOp === "mul" ? tr("cj.mMultiply", "Multiply (x)") : tr("cj.mDivide", "Divide (/)")}
                              </div>
                            </div>
                          </>
                        )}

                        <div className={cn(isLocalCurrency ? "sm:col-span-6" : "sm:col-span-3")}>
                          <div className="p-2 rounded-xl bg-emerald-50/90 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-right">
                            <span className="text-[9px] font-bold uppercase tracking-wider text-slate-500 block">
                              {isLocalCurrency ? tr("cj.mFinalAmount", "Final Amount") : tr("cj.mConverted", "Converted Amount")}
                            </span>
                            <span className="font-mono font-black text-sm text-emerald-700 dark:text-emerald-300">
                              {calcFinal !== null ? fmtAmount(calcFinal) : (finalPayment ? fmtAmount(Number(finalPayment)) : fmtAmount(0))} <CurrencyName code={branchCurrency || "AED"} />
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Step 6: Debit / Credit Entry */}
                    <div className="space-y-3 p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs">
                      <div className="flex items-center gap-2">
                        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-blue-600 text-white text-xs font-black shrink-0">
                          6
                        </span>
                        <div>
                          <h4 className="text-xs font-black text-slate-900 dark:text-white">
                            {tr("cj.mStep6", "Debit / Credit Entry")}
                          </h4>
                          <p className="text-[10px] text-slate-400 font-medium">
                            {tr("cj.mStep6Sub", "Select transaction nature and confirm amount")}
                          </p>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
                        <div className="sm:col-span-7 flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setPaymentMode("DEBIT");
                              setRoznamchaBookType("branch_payment_voucher");
                            }}
                            className={cn(
                              "flex-1 flex items-center justify-center gap-2 h-10 px-4 rounded-xl text-xs font-bold transition shadow-xs cursor-pointer",
                              paymentMode === "DEBIT" || !paymentMode
                                ? "bg-red-600 hover:bg-red-700 text-white"
                                : "border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50"
                            )}
                          >
                            <span className="h-2 w-2 rounded-full bg-white animate-pulse" />
                            <span>{tr("cj.mDebitBtn", "Debit (Money Paid)")}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setPaymentMode("CREDIT");
                              setRoznamchaBookType("branch_payment_voucher");
                            }}
                            className={cn(
                              "flex-1 flex items-center justify-center gap-2 h-10 px-4 rounded-xl text-xs font-bold transition cursor-pointer",
                              paymentMode === "CREDIT"
                                ? "bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs"
                                : "border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50"
                            )}
                          >
                            <span className="h-2 w-2 rounded-full border border-current" />
                            <span>{tr("cj.mCreditBtn", "Credit (Money Received)")}</span>
                          </button>
                        </div>

                        <div className="sm:col-span-5 p-2 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 flex items-center justify-between">
                          <span className="text-[10px] font-bold text-slate-500 uppercase">{tr("cj.mFinalAmount", "Final Amount")}</span>
                          <span className="font-mono font-black text-sm text-slate-900 dark:text-white">
                            <CurrencyName code={branchCurrency || "AED"} /> {calcFinal !== null ? fmtAmount(calcFinal) : (finalPayment ? fmtAmount(Number(finalPayment)) : fmtAmount(0))}
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-wrap justify-between gap-2 text-[11px] font-mono">
                        <span>{tr("cj.drRate", "DR Rate (Buying)")}: {dailyRate?.found && dailyRate.debitRate ? Number(dailyRate.debitRate).toFixed(4) : "—"}</span>
                        <span>{tr("cj.crRate", "CR Rate (Selling)")}: {dailyRate?.found && dailyRate.creditRate ? Number(dailyRate.creditRate).toFixed(4) : "—"}{dailyRate?.found && dailyRate.rateDate ? ` · ${dailyRate.rateDate}` : ""}</span>
                        <span>{lineCurrencyCode} {fmtAmount(Number(amount) || 0)} · USD {usdEquivalentDisplay == null ? "—" : fmtAmount(usdEquivalentDisplay)}</span>
                        {dailyRateError && <span className="text-red-600">{dailyRateError}</span>}
                      </div>
                      {/* Remarks / Notes Textarea */}
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <Label className="text-[10px] font-bold text-slate-500 uppercase">{tr("cj.mRemarks", "Remarks / Notes")}</Label>
                          <VoiceDictateButton context="roznamcha" value={remarks} onChange={(v) => setRemarks(v.slice(0, 1000))} />
                        </div>
                        <textarea
                          rows={6}
                          maxLength={1000}
                          style={{ height: "120px", minHeight: "120px" }}
                          value={remarks}
                          onChange={(e) => setRemarks(e.target.value)}
                          placeholder={tr("cj.mRemarksPh", "Enter transaction details...")}
                          className="w-full h-[120px] min-h-[120px] p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-xs font-semibold outline-none focus:ring-2 focus:ring-blue-500 resize-y"
                        />
                        <div className="text-right text-[10px] font-mono text-slate-400">
                          {remarks.length}/1000
                        </div>
                      </div>

                      {/* Inline rate for a foreign entry that has no approved rate on the entry date */}
                      {isRatePending && (
                        <div className="flex flex-col gap-3 p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-800 dark:text-amber-200 text-xs">
                          <div className="flex items-start gap-2">
                            <AlertCircle className="h-4 w-4 shrink-0 text-amber-600 mt-0.5" />
                            <div>
                              <span className="font-bold">{tr("cj.mNeedRateTitle", "No approved exchange rate for {cur} on {date}.").replace("{cur}", normalizedCurrency).replace("{date}", String(entryDate))}</span>{" "}
                              {tr("cj.mNeedRateBody", "Enter the rate for this entry below. It is saved on this entry as a manual rate. The Country Admin can approve the daily rate in Daily Exchange Rate.")}
                            </div>
                          </div>
                          <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                            <span className="font-bold">{tr("cj.mNeedRateInput", "1 {cur} = ? {local}").replace("{cur}", normalizedCurrency).replace("{local}", lineCurrencyCode)}</span>
                            <Input
                              value={exchangeRate}
                              onChange={(e) => { setExchangeRate(e.target.value); setExchangeRateSource("manual"); }}
                              inputMode="decimal"
                              placeholder="0.0000"
                              className="h-9 w-40 text-xs font-mono font-bold bg-white dark:bg-slate-950"
                            />
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => router.push("/dashboard/reports/exchange-rate")}
                              className="shrink-0 h-8 px-3 rounded-lg text-xs font-bold gap-1.5 border-amber-300 dark:border-amber-700 bg-white/80 dark:bg-slate-900 hover:bg-amber-100/50 text-amber-900 dark:text-amber-100 cursor-pointer"
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                              <span>{t(lang, "nav.super_admin_exchange_rate", "Daily Exchange Rate")}</span>
                            </Button>
                          </div>
                        </div>
                      )}

                      {/* Footer Actions */}
                      <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => {
                            resetPaymentDraft();
                            setMessage(t(lang, "cef.form_reset_msg", "Form reset."));
                          }}
                          className="h-10 px-4 rounded-xl text-xs font-bold gap-1.5 border-slate-200 dark:border-slate-700"
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                          <span>{t(lang, "common.reset", "Reset")}</span>
                        </Button>

                        <div className="flex flex-wrap items-center justify-end gap-3">
                          {postBlockReason && (
                            <span role="status" className="text-[11px] font-semibold text-amber-700 dark:text-amber-400 text-right max-w-[22rem]">
                              {postBlockReason}
                            </span>
                          )}
                          <Button
                            type="button"
                            disabled={saving}
                            onClick={save}
                            className={cn(
                              "h-10 px-6 rounded-xl text-xs font-black gap-2 shadow-xs cursor-pointer",
                              "dgt-cj-post",
                              isRatePending || !canSave
                                ? "dgt-cj-post-pending bg-amber-600 hover:bg-amber-700 text-white"
                                : "bg-blue-600 hover:bg-blue-700 text-white"
                            )}
                          >
                            <Send className="h-4 w-4" />
                            <span>
                              {saving
                                ? tr("cj.mPosting", "Posting...")
                                : tr("cj.mPost", "Save Entry")}
                            </span>
                          </Button>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* ════════ RIGHT COLUMN: SELECTED ACCOUNT DETAILS & FINANCIAL SNAPSHOT ════════ */}
                  <div className="lg:col-span-5 space-y-4">
                    
                    {/* Card 1: Selected Account Details */}
                    <Card className="border-slate-200 dark:border-slate-800 shadow-2xs rounded-2xl overflow-hidden bg-white dark:bg-slate-900">
                      <CardHeader className="bg-slate-50/70 dark:bg-slate-800/40 border-b border-slate-100 dark:border-slate-800 p-3.5">
                        <div className="flex items-center gap-2">
                          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-blue-50 text-blue-600 dark:bg-blue-950 dark:text-blue-300">
                            <Building2 className="h-4 w-4" />
                          </span>
                          <div>
                            <CardTitle className="text-xs font-black text-slate-900 dark:text-white">
                              {tr("cj.mAcctDetails", "Selected Account Details")}
                            </CardTitle>
                            <p className="text-[10px] text-slate-400 font-medium">
                              {tr("cj.mAcctDetailsSub", "Complete information for the selected account")}
                            </p>
                          </div>
                        </div>
                      </CardHeader>

                      <CardContent className="p-4 space-y-4">
                        {/* Account Name Header Card */}
                        <div className="flex items-center gap-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800">
                          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600 text-white font-black shadow-xs shrink-0">
                            <Building2 className="h-5 w-5" />
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <h4 className="text-xs font-black text-slate-900 dark:text-white truncate">
                                {selectedCrossBranchAccount
                                  ? (selectedCrossBranchAccount.name || selectedCrossBranchAccount.customerName)
                                  : (selectedCounterLedger?.accountName || selectedCounterLedger?.ledgerName || t(lang, "ledger.select_account_ph", "Select account"))}
                              </h4>
                              {selectedCrossBranchAccount ? (
                                <span className="px-2 py-0.5 rounded-full text-[9px] font-bold bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300 border border-indigo-200">
                                  {tr("cj.mCrossRecipient", "Cross-Branch Recipient")}
                                </span>
                              ) : selectedCounterLedger?.accountKind ? (
                                <span className="px-2 py-0.5 rounded-full text-[9px] font-bold bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300 border border-blue-200">
                                  {localizeTerm(selectedCounterLedger.accountKind, lang)}
                                </span>
                              ) : null}
                              <span className={cn(
                                "px-2 py-0.5 rounded-full text-[9px] font-bold border",
                                (selectedCrossBranchAccount || selectedCounterLedger)
                                  ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300 border-emerald-200"
                                  : "bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300 border-amber-200"
                              )}>
                                {(selectedCrossBranchAccount || selectedCounterLedger) ? tr("cj.mActive", "Active") : t(lang, "common.pending", "Pending")}
                              </span>
                            </div>
                            <p className="text-[11px] font-mono text-slate-500 font-bold mt-0.5">
                              {tr("cj.mAccountNoDot", "Account No.")}{" "}
                              {selectedCrossBranchAccount
                                ? (selectedCrossBranchAccount.accountNumber || selectedCrossBranchAccount.code)
                                : (selectedCounterLedger?.accountCode || selectedCounterLedger?.ledgerCode || "—")}
                            </p>
                          </div>
                        </div>

                        {/* Identity & Location Details */}
                        <div className="space-y-2">
                          <div className="flex items-center gap-1.5 text-xs font-black text-slate-800 dark:text-slate-200">
                            <MapPin className="h-3.5 w-3.5 text-blue-600" />
                            <span>{tr("cj.mIdentity", "Identity & Location Details")}</span>
                          </div>

                          <div className="space-y-1.5 text-xs">
                            <div className="grid grid-cols-[110px_1fr] py-1 border-b border-slate-100 dark:border-slate-800">
                              <span className="text-slate-500 font-semibold">{tr("cj.mAccountName", "Account Name")}</span>
                              <span className="font-bold text-slate-900 dark:text-white">
                                {selectedCrossBranchAccount
                                  ? (selectedCrossBranchAccount.name || selectedCrossBranchAccount.customerName)
                                  : (selectedCounterLedger?.accountName || selectedCounterLedger?.ledgerName || "—")}
                              </span>
                            </div>

                            <div className="grid grid-cols-[110px_1fr] py-1 border-b border-slate-100 dark:border-slate-800">
                              <span className="text-slate-500 font-semibold">{tr("cj.mAccountNoDot", "Account No.")}</span>
                              <span className="font-mono font-bold text-slate-900 dark:text-white">
                                {selectedCrossBranchAccount
                                  ? (selectedCrossBranchAccount.accountNumber || selectedCrossBranchAccount.code)
                                  : (selectedCounterLedger?.accountCode || selectedCounterLedger?.ledgerCode || "—")}
                              </span>
                            </div>

                            <div className="grid grid-cols-[110px_1fr] py-1 border-b border-slate-100 dark:border-slate-800">
                              <span className="text-slate-500 font-semibold">{tr("cj.mCountry", "Country")}</span>
                              <span className="font-bold text-slate-800 dark:text-slate-200">
                                {selectedCountry?.name || "—"}
                              </span>
                            </div>

                            <div className="grid grid-cols-[110px_1fr] py-1 border-b border-slate-100 dark:border-slate-800">
                              <span className="text-slate-500 font-semibold">{tr("cj.mCity", "City")}</span>
                              <span className="font-bold text-slate-800 dark:text-slate-200">
                                {selectedCrossBranchAccount ? (selectedCrossBranchAccount.cityName || "—") : (selectedCounterLedger?.cityName || "—")}
                              </span>
                            </div>

                            <div className="grid grid-cols-[110px_1fr] py-1 border-b border-slate-100 dark:border-slate-800">
                              <span className="text-slate-500 font-semibold">{tr("cj.mOwningBranch", "Owning Branch")}</span>
                              <span className="font-bold text-slate-800 dark:text-slate-200">
                                {selectedCrossBranchAccount ? `${selectedCrossBranchAccount.owningBranchName} (${selectedCrossBranchAccount.owningBranchCode})` : (selectedCounterLedger?.cityBranchName || selectedCounterLedger?.countryBranchName || selectedCityBranch?.name || selectedMainBranch?.name || "—")}
                              </span>
                            </div>

                            <div className="grid grid-cols-[110px_1fr] py-1 border-b border-slate-100 dark:border-slate-800">
                              <span className="text-slate-500 font-semibold">{tr("cj.mAddress", "Address")}</span>
                              <span className="font-medium text-slate-700 dark:text-slate-300 text-[11px] leading-snug">
                                {selectedCrossBranchAccount ? `🔒 ${tr("cj.mRestricted", "Restricted under enterprise privacy policy")}` : (selectedCounterLedger?.address || "—")}
                              </span>
                            </div>

                            <div className="grid grid-cols-[110px_1fr] py-1">
                              <span className="text-slate-500 font-semibold">{tr("cj.mCurrency", "Currency")}</span>
                              <span className="font-mono font-bold text-slate-900 dark:text-white">
                                {selectedCrossBranchAccount ? (selectedCrossBranchAccount.currency || branchCurrency || "AED") : (selectedCounterLedger?.ledgerCurrency || branchCurrency || "AED")}
                              </span>
                            </div>
                          </div>
                        </div>
                      </CardContent>
                    </Card>

                    {/* Card 2: Financial Snapshot */}
                    <Card className="border-slate-200 dark:border-slate-800 shadow-2xs rounded-2xl overflow-hidden bg-white dark:bg-slate-900">
                      <CardHeader className="bg-slate-50/70 dark:bg-slate-800/40 border-b border-slate-100 dark:border-slate-800 p-3.5">
                        <div className="flex items-center gap-2">
                          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-blue-50 text-blue-600 dark:bg-blue-950 dark:text-blue-300">
                            <BarChart3 className="h-4 w-4" />
                          </span>
                          <CardTitle className="text-xs font-black text-slate-900 dark:text-white">
                            {tr("cj.mSnapshot", "Financial Snapshot")}
                          </CardTitle>
                          {accountSnapshot.loading && (
                            <span className="text-[10px] text-blue-500 animate-pulse ms-auto">{tr("cj.mUpdating", "Updating...")}</span>
                          )}
                        </div>
                      </CardHeader>

                      {selectedCrossBranchAccount ? (
                        <CardContent className="p-4 space-y-3 text-xs">
                          <div className="flex items-start gap-2.5 p-3 rounded-xl bg-indigo-50/80 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 text-indigo-900 dark:text-indigo-200">
                            <ShieldCheck className="h-5 w-5 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" />
                            <div>
                              <div className="font-black text-xs">{tr("cj.mIsolation", "Ledger Isolation Policy Enforced")}</div>
                              <div className="text-[11px] text-indigo-700 dark:text-indigo-300 mt-0.5">
                                {tr("cj.mIsolationBody1", "Recipient balances, ledger statements, and historical transactions belong to")} <strong>{selectedCrossBranchAccount.owningBranchName}</strong> {tr("cj.mIsolationBody2", "and are strictly isolated.")}
                              </div>
                            </div>
                          </div>

                          <div className="space-y-2 text-xs pt-1">
                            <div className="flex items-center justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                              <span className="text-slate-500 font-semibold">{tr("cj.mLedgerVisibility", "Ledger Visibility")}</span>
                              <span className="font-bold text-amber-600 dark:text-amber-400 flex items-center gap-1">
                                <Lock className="h-3 w-3" />
                                {tr("cj.mRestrictedIso", "Restricted / Isolated")}
                              </span>
                            </div>

                            <div className="flex items-center justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                              <span className="text-slate-500 font-semibold">{tr("cj.mRecipientBranch", "Recipient Branch")}</span>
                              <span className="font-bold text-slate-800 dark:text-slate-200">
                                {selectedCrossBranchAccount.owningBranchName}
                              </span>
                            </div>

                            <div className="flex items-center justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                              <span className="text-slate-500 font-semibold">{tr("cj.mOriginatingBranch", "Originating Branch")}</span>
                              <span className="font-bold text-slate-800 dark:text-slate-200">
                                {selectedCityBranch?.name || selectedMainBranch?.name}
                              </span>
                            </div>

                            <div className="flex items-center justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                              <span className="text-slate-500 font-semibold">{tr("cj.mSourceAccount", "Source Account")}</span>
                              <span className="font-bold text-slate-800 dark:text-slate-200 truncate max-w-[170px]" title={selectedCashLedger?.accountName || "Bank/Cash"}>
                                {selectedCashLedger?.accountName || "Branch Cash/Bank"}
                              </span>
                            </div>

                            <div className="flex items-center justify-between py-1">
                              <span className="text-slate-500 font-semibold">{tr("cj.mInterBranch", "Inter-Branch Settlement")}</span>
                              <span className="font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                                <CheckCircle className="h-3 w-3" />
                                {tr("cj.mAuditLogging", "Automatic Audit Logging")}
                              </span>
                            </div>
                          </div>
                        </CardContent>
                      ) : (
                        <CardContent className="p-4 space-y-2 text-xs">
                          <div className="flex items-center justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                            <span className="text-slate-500 font-semibold">{tr("cj.mOldBalance", "Old Balance")}</span>
                            <span className="font-mono font-bold text-slate-800 dark:text-slate-200">
                              {accountSnapshot.loading ? "..." : fmtAmount(accountSnapshot.oldBalance)}
                            </span>
                          </div>

                          <div className="flex items-center justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                            <span className="text-slate-500 font-semibold">{tr("cj.totalCredit", "Total Credit")}</span>
                            <span className="font-mono font-bold text-slate-800 dark:text-slate-200">
                              {accountSnapshot.loading ? "..." : fmtAmount(accountSnapshot.totalCredit)}
                            </span>
                          </div>

                          <div className="flex items-center justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                            <span className="text-slate-500 font-semibold">{tr("cj.totalDebit", "Total Debit")}</span>
                            <span className="font-mono font-bold text-slate-800 dark:text-slate-200">
                              {accountSnapshot.loading ? "..." : fmtAmount(accountSnapshot.totalDebit)}
                            </span>
                          </div>

                          <div className="flex items-center justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                            <span className="text-slate-800 dark:text-slate-200 font-black text-xs">{tr("cj.mCurrentBalance", "Current Balance")}</span>
                            <span className={cn(
                              "font-mono font-black text-base",
                              accountSnapshot.currentBalance >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"
                            )}>
                              {accountSnapshot.loading ? "..." : fmtAmount(accountSnapshot.currentBalance)}
                            </span>
                          </div>

                          <div className="flex items-center justify-between py-1">
                            <span className="text-slate-500 font-semibold">{tr("cj.mLastTxDate", "Last Transaction Date")}</span>
                            <span className="font-bold text-slate-800 dark:text-slate-200">
                              {accountSnapshot.loading
                                ? "..."
                                : accountSnapshot.lastTransactionDate
                                ? new Date(accountSnapshot.lastTransactionDate).toLocaleDateString()
                                : "—"}
                            </span>
                          </div>
                        </CardContent>
                      )}
                    </Card>

                    {/* Drill-down Modal for Daily Cash Position */}
                    <SimpleModal
                      isOpen={Boolean(drilldownBranch)}
                      onClose={() => setDrilldownBranch(null)}
                      title={`${tr("cj.mDrillTitle", "Branch Cash Position Drill-Down")} — ${drilldownBranch?.branchName || ""} (${drilldownBranch?.branchCode || ""})`}
                    >
                      <div className="space-y-4 text-xs">
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                          <div className="p-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                            <span className="text-[9px] font-bold text-slate-400 uppercase block">{tr("cj.colCredit", "Credit")}</span>
                            <span className="text-xs font-black text-emerald-600 font-mono">
                              <CurrencyName code={drilldownBranch?.currency} /> {fmtAmount(drilldownBranch?.totalCredit || 0)}
                            </span>
                          </div>
                          <div className="p-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                            <span className="text-[9px] font-bold text-slate-400 uppercase block">{tr("cj.colDebit", "Debit")}</span>
                            <span className="text-xs font-black text-rose-600 font-mono">
                              <CurrencyName code={drilldownBranch?.currency} /> {fmtAmount(drilldownBranch?.totalDebit || 0)}
                            </span>
                          </div>
                          <div className="p-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                            <span className="text-[9px] font-bold text-slate-400 uppercase block">{tr("cj.colNetBalance", "Net Balance")}</span>
                            <span className="text-xs font-black text-slate-900 dark:text-white font-mono">
                              <CurrencyName code={drilldownBranch?.currency} /> {fmtAmount(drilldownBranch?.balance || 0)} ({drilldownBranch?.balanceType || "—"})
                            </span>
                          </div>
                          <div className="p-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                            <span className="text-[9px] font-bold text-slate-400 uppercase block">{tr("cj.mTotalEntries", "Total Entries")}</span>
                            <span className="text-xs font-black text-blue-600 font-mono">
                              {drilldownBranch?.entryCount || 0}
                            </span>
                          </div>
                        </div>

                        <div className="rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden">
                          <div className="px-3 py-2 bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 font-black text-[10px] uppercase text-slate-600 dark:text-slate-300">
                            {tr("cj.mScopedTx", "Relevant Scoped Transactions")}
                          </div>
                          <div className="max-h-64 overflow-y-auto">
                            <table className="w-full text-left text-xs">
                              <thead>
                                <tr className="bg-slate-100 dark:bg-slate-800 text-[10px] font-bold uppercase text-slate-500 border-b border-slate-200 dark:border-slate-700">
                                  <th className="py-2 px-2.5">{tr("cj.mVoucher", "Voucher")}</th>
                                  <th className="py-2 px-2.5">{tr("cj.mTime", "Time")}</th>
                                  <th className="py-2 px-2.5">{tr("cj.mParty", "Party / Account")}</th>
                                  <th className="py-2 px-2.5">{tr("cj.mNarration", "Narration")}</th>
                                  <th className="py-2 px-2.5 text-end">{tr("cj.colDebit", "Debit")}</th>
                                  <th className="py-2 px-2.5 text-end">{tr("cj.colCredit", "Credit")}</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                                {drilldownBranch?.transactions && drilldownBranch.transactions.length > 0 ? (
                                  drilldownBranch.transactions.map((tx: any) => (
                                    <tr key={tx.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40">
                                      <td className="py-1.5 px-2.5 font-mono font-bold text-blue-600">{tx.voucherNo}</td>
                                      <td className="py-1.5 px-2.5 text-slate-400 font-mono text-[10px]">{tx.time}</td>
                                      <td className="py-1.5 px-2.5 font-bold text-slate-800 dark:text-slate-200">{tx.partyName}</td>
                                      <td className="py-1.5 px-2.5 text-slate-500 text-[11px] truncate max-w-[150px]" title={tx.narration}>{tx.narration}</td>
                                      <td className="py-1.5 px-2.5 text-right font-mono text-rose-600 font-bold">
                                        {tx.debit > 0 ? fmtAmount(tx.debit) : "—"}
                                      </td>
                                      <td className="py-1.5 px-2.5 text-right font-mono text-emerald-600 font-bold">
                                        {tx.credit > 0 ? fmtAmount(tx.credit) : "—"}
                                      </td>
                                    </tr>
                                  ))
                                ) : (
                                  <tr>
                                    <td colSpan={6} className="py-6 text-center text-slate-400 font-medium">
                                      {tr("cj.mNoTx", "No transactions recorded for this branch today.")}
                                    </td>
                                  </tr>
                                )}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      </div>
                    </SimpleModal>

                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

    {/* ============================================================
        ROZNAMCHA ENTRIES TABLE CARD (APPROVED DESIGN)
    ============================================================ */}
    <Card className="overflow-hidden rounded-[18px] border border-slate-200 bg-white shadow-[0_14px_34px_-18px_rgba(15,23,42,0.3)] dark:border-slate-800 dark:bg-slate-950">
      {/* Header Toolbar: Roznamcha Entries | Search... | Filter | Export | ... */}
      <div className="border-b border-slate-200/80 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => router.back()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            data-testid="roz-entries-back"
          >
            <ArrowLeft className="h-3.5 w-3.5 rtl:rotate-180" />
            {tr("common.back", "Back")}
          </button>
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200">
              <Table2 className="h-4 w-4" />
            </span>
            <h3 className="text-base font-extrabold text-slate-900 dark:text-white tracking-tight">
              {tr("cj.roznamchaEntriesTitle", "Roznamcha Entries")}
            </h3>
          </div>

        </div>

        {/* Table Header Bar: Clean title & entry count */}
        <div className="flex items-center gap-2.5">
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            {filteredRecentEntries.length} {filteredRecentEntries.length === 1 ? "entry" : "entries"}
          </span>
        </div>
      </div>

      <CardContent className="p-0">
        <div className="overflow-x-auto">
          <table data-no-cards className="w-full min-w-[1240px] border-collapse text-xs [&_td]:border [&_td]:border-slate-300 [&_th]:border [&_th]:border-slate-300 dark:[&_td]:border-slate-700 dark:[&_th]:border-slate-700">
            <thead>
              <tr className="border-b border-slate-200/80 bg-slate-50/90 text-left text-[11px] font-bold text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
                <Th className="py-2.5 px-3 font-bold whitespace-nowrap min-w-[70px]">Serial No.</Th>
                <Th className="py-2.5 px-3 font-bold whitespace-nowrap">Entry Date &amp; Time</Th>
                <Th className="py-2.5 px-3 font-bold whitespace-nowrap">Branch</Th>
                <Th className="py-2.5 px-3 font-bold whitespace-nowrap min-w-[160px]">Account</Th>
                <Th className="py-2.5 px-3 font-bold whitespace-nowrap min-w-[130px]">{tr("cj.roznamchaNameCol", "Roznamcha Name")}</Th>
                <Th className="py-2.5 px-3 font-bold whitespace-nowrap min-w-[110px]">{tr("cj.roznamchaNoCol", "Roznamcha No.")}</Th>
                <Th className="py-2.5 px-3 font-bold min-w-[300px]">Details</Th>
                <Th className="py-2.5 px-1.5 font-bold text-center whitespace-nowrap text-[10.5px]">Currency</Th>
                <Th className="py-2.5 px-3 font-bold text-right whitespace-nowrap">Credit (Local)</Th>
                <Th className="py-2.5 px-3 font-bold text-right whitespace-nowrap">Debit (Local)</Th>
                {canViewUsd && (
                  <th className="py-2.5 px-2.5 font-bold text-right whitespace-nowrap">
                    <span className="inline-flex items-center gap-1.5">
                      {tr("cj.exRateShort", "EX Rate")}
                      {/* × / ÷ switch: show the rate as "local ÷ rate = USD" or "local × (1/rate) = USD" */}
                      <button type="button" data-testid="roz-rate-op" onClick={() => setRateView((v) => (v === "div" ? "mul" : "div"))}
                        className="inline-flex h-5 items-center rounded border border-slate-300 bg-white px-1.5 font-mono text-[11px] font-black text-slate-700 hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                        title={tr("cj.exRateToggle", "Switch multiply / divide")}>
                        {rateView === "div" ? "÷" : "×"}
                      </button>
                    </span>
                  </th>
                )}
                {canViewUsd && (
                  <Th className="py-2.5 px-3 font-bold text-right whitespace-nowrap">Credit (USD)</Th>
                )}
                {canViewUsd && (
                  <Th className="py-2.5 px-3 font-bold text-right whitespace-nowrap">Debit (USD)</Th>
                )}
                <Th className="py-2.5 px-3 font-bold text-center whitespace-nowrap">Actions</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {loadingEntries ? (
                <tr>
                  <td colSpan={canViewUsd ? 14 : 11} className="p-8 text-center text-slate-400 font-medium italic">
                    {t(lang, "roz.loading_entries", "Loading entries...")}
                  </td>
                </tr>
              ) : filteredRecentEntries.length === 0 ? (
                <tr>
                  <td colSpan={canViewUsd ? 14 : 11} className="p-12 text-center text-slate-400 font-medium">
                    <div className="flex flex-col items-center justify-center gap-2">
                      <FileText className="h-8 w-8 text-slate-300 dark:text-slate-600" />
                      <span>{t(lang, "roz.no_entries_found", "No Roznamcha journal entries found for the selected filter / date.")}</span>
                    </div>
                  </td>
                </tr>
              ) : (
                (() => {
                  // Plain running number down the list (continues across pages); the saved serials show on hover.
                  let serialNo = journalRowEntries
                    .slice(0, (journalPageSafe - 1) * journalPageSize)
                    .reduce((count, entry) => count + getDisplayLinesForEntry(entry).length, 0);
                  const lpLabels = {
                    bill: t(lang, "cj.lpBill", "Local Purchase Bill"), goods: t(lang, "cj.lpGoods", "Goods"), supplier: t(lang, "cj.lpSupplier", "Supplier"),
                    qty: t(lang, "cj.lpQty", "Qty"), gross: t(lang, "cj.lpGross", "Gross WT"), net: t(lang, "cj.lpNet", "Net WT"),
                    price: t(lang, "cj.lpPrice", "Price"), total: t(lang, "cj.lpTotal", "Total with tax"),
                  };
                  return pagedRecentEntries.flatMap((row) => {
                    const displayLines = getDisplayLinesForEntry(row);
                    return displayLines.map((line: any, idx: number) => {
                      const isDebit = Number(line.debit || 0) > 0;
                      const isCredit = Number(line.credit || 0) > 0;
                      const creditLocal = isCredit ? Number(line.credit || 0) : 0;
                      const debitLocal = isDebit ? Number(line.debit || 0) : 0;
                      const amountVal = isDebit ? debitLocal : creditLocal;

                      const lineCurr = String(line.currency || row.countries?.currency_code || branchCurrency || "AED").toUpperCase();
                      const rawRate = line.exchange_rate ?? line.usd_rate ?? row.exchange_rate ?? currencyRateLookup[lineCurr] ?? (lineCurr === "USD" ? 1 : null);
                      const rateNum = rawRate != null && Number(rawRate) > 0 ? Number(rawRate) : null;

                      const lineUsdVal = line.usd_amount != null && Number(line.usd_amount) > 0
                        ? Number(line.usd_amount)
                        : lineCurr === "USD"
                        ? amountVal
                        : rateNum
                        ? amountVal / rateNum
                        : 0;

                      const creditUsdVal = isCredit ? lineUsdVal : 0;
                      const debitUsdVal = isDebit ? lineUsdVal : 0;

                      const categoryLabel = getRoznamchaCategoryLabel(row);
                      const isBankType = categoryLabel.toLowerCase().includes("bank");
                      const roznamchaName = isBankType ? tr("cj.mBank", "Bank") : categoryLabel;
                      const roznamchaRef = row.reference_no || row.journal_no || row.voucher_no || row.journal_number || "";
                      // One number per entry: a manual number the user typed, else the bill's own serial (first part of
                      // "AE-001-0005 / DUBAI-0005"), else the voucher / journal number.
                      const roznamchaNumber = String(line.manual_reference_number || String(row.reference_no || "").split(" / ")[0] || row.voucher_no || row.journal_no || "").trim();
                      const sourceModule = String(row.source_module || "").toLowerCase();
                      const roznamchaTypeCode = isBankType ? tr("cj.typeBankShort", "Bank")
                        : categoryLabel === "Cash" || categoryLabel.startsWith("Advance (Cash") ? tr("cj.typeCashShort", "Cash")
                        : ["purchase", "sales", "local_purchase", "local_sales"].includes(sourceModule) || categoryLabel === "Business Roznamcha" || row.local_purchase ? "BRZ"
                        : (categoryLabel.split(" ").map((w: string) => w[0]).join("").slice(0, 4).toUpperCase() || "RZ");

                      const dateStr = row.entry_date ? formatDisplayDateShort(String(row.entry_date).slice(0, 10)) : new Date(row.created_at).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
                      const timeStr = row.created_at ? new Date(row.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false }) : "";

                      const branchDisplay = row.city_branches?.name || row.country_branches?.name || row.city_branches?.code || row.country_branches?.code || "Main Branch";
                      const countryNameRaw = row.countries?.name || selectedCountry?.name || "UAE";
                      const countryDisplay = countryNameRaw.toLowerCase().includes("emirates") ? "UAE" : localizeCountryName(countryNameRaw, lang);

                      const rawNarration = resolveVerifiedTranslation(row.translations?.[`lines.${idx}.description`] || row.translations?.narration, lang) || translateNarrationText(line.description || row.narration, lang) || line.ledgers?.name || "-";
                      const cleanNarration = localPurchaseDetails(row, lpLabels, (name) => autoLocalizeName(name, lang).text) || String(rawNarration).split("\n").filter((l) => !l.trim().startsWith("[Audit Trail")).join(" · ").trim() || line.ledgers?.name || "-";

                      // Sourced from actual saved transaction / ledger lookup
                      const matchedLedger = line.ledger_id ? ledgers.find((l) => l.ledgerId === line.ledger_id || (l as any).id === line.ledger_id) : null;
                      const accountName = line.accounts?.name || matchedLedger?.accountName || matchedLedger?.ledgerName || line.ledgers?.name || line.description || "—";
                      const accountCode = line.accounts?.code || matchedLedger?.accountCode || matchedLedger?.ledgerCode || line.ledgers?.code || line.account_number || matchedLedger?.manualReferenceNumber || "";
                      const accountBranch = matchedLedger?.cityBranchName || matchedLedger?.countryBranchName || line.ledgers?.city_branches?.name || line.ledgers?.country_branches?.name || branchDisplay;
                      const accountCountry = matchedLedger?.countryName || countryDisplay;
                      const accountCurrency = matchedLedger?.ledgerCurrency || lineCurr;
                      const accountKind = matchedLedger?.accountKind || (matchedLedger as any)?.accountCategory || "";

                      // Original saved serial numbers
                      const entrySerial = line.entry_serial_number || row.entry_serial_number || (row.voucher_no ? String(row.voucher_no) : "—");
                      const superAdminSerial = row.super_admin_serial_number || line.super_admin_serial_number || "—";
                      const countrySerial = row.country_transaction_serial_number || line.country_transaction_serial_number || line.country_serial_number || "—";
                      const branchSerial = row.branch_transaction_serial_number || row.main_branch_transaction_serial || row.city_branch_transaction_serial || line.branch_transaction_serial_number || line.branch_serial_number || "—";

                      return (
                        <tr key={`${row.id}-${line.id || idx}`} className="hover:bg-slate-50/70 dark:hover:bg-slate-900/50 transition-colors">
                          {/* Column 1 – Entry Serial Number */}
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <RoznamchaSerialCell
                              rowNo={++serialNo}
                              entrySerial={entrySerial}
                              superAdminSerial={superAdminSerial}
                              countrySerial={countrySerial}
                              branchSerial={branchSerial}
                              tr={tr}
                            />
                          </td>

                          {/* Column 2 – Entry Date & Time */}
                          {/* Lists show the short date ("03 Dec") with the time small underneath; reports / PDF / CSV keep the full date with year. */}
                          <td className="py-2.5 px-3 font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap" dir="ltr" title={`${dateStr} ${timeStr}`.trim()} data-testid="roz-list-date">
                            <b className="font-bold">{dateStr}</b>
                            {timeStr ? <div className="text-[10px] font-medium text-slate-400">{timeStr}</div> : null}
                          </td>

                          {/* Column 3 – Branch (hover: branch code and main branch; no separate country column) */}
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <RoznamchaBranchCell
                              name={autoLocalizeName(branchDisplay, lang).text}
                              code={row.city_branches?.code || row.country_branches?.code || null}
                              mainBranch={row.country_branches?.name ? autoLocalizeName(row.country_branches.name, lang).text : null}
                              mainCode={row.country_branches?.code || null}
                              country={`${getCountryFlag(countryNameRaw)} ${countryDisplay}`}
                              tr={tr}
                            />
                          </td>

                          {/* Column 5 – Account */}
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <RoznamchaAccountCell
                              name={autoLocalizeName(accountName, lang).text}
                              code={accountCode}
                              branch={autoLocalizeName(accountBranch, lang).text}
                              country={accountCountry}
                              currency={accountCurrency}
                              accountKind={accountKind}
                            />
                          </td>

                          {/* Column 6 – Roznamcha name (type code + name) */}
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <RoznamchaRefCell
                              part="name"
                              typeCode={roznamchaTypeCode}
                              typeName={row.local_purchase ? t(lang, "cj.lpBill", "Local Purchase Bill") : translateHeader(lang, roznamchaName)}
                              isBank={isBankType}
                              number={roznamchaNumber}
                              serials={{ superAdmin: superAdminSerial, country: countrySerial, branch: branchSerial, bill: roznamchaRef || "—", voucher: String(row.voucher_no || row.journal_no || "") }}
                              tr={tr}
                            />
                          </td>

                          {/* Column 7 – Roznamcha number (ONE number: bill serial or manual number); hover = 4 serials */}
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <RoznamchaRefCell
                              part="number"
                              typeCode={roznamchaTypeCode}
                              typeName={row.local_purchase ? t(lang, "cj.lpBill", "Local Purchase Bill") : translateHeader(lang, roznamchaName)}
                              isBank={isBankType}
                              number={roznamchaNumber}
                              serials={{ superAdmin: superAdminSerial, country: countrySerial, branch: branchSerial, bill: roznamchaRef || "—", voucher: String(row.voucher_no || row.journal_no || "") }}
                              tr={tr}
                            />
                          </td>

                          {/* Remaining: Details */}
                          <td className="py-2.5 px-3 text-slate-700 dark:text-slate-300 font-medium min-w-[340px] max-w-[460px] whitespace-normal break-words leading-snug" title={cleanNarration}>
                            <span>{cleanNarration}</span>
                          </td>

                          {/* Remaining: Currency */}
                          <td className="py-2.5 px-1.5 text-center font-mono text-[10px] font-semibold text-slate-600 dark:text-slate-300 whitespace-nowrap">
                            {lineCurr}
                          </td>

                          {/* 8. Credit (Local) */}
                          <td className={cn(
                            "py-2.5 px-3 text-right font-mono whitespace-nowrap",
                            creditLocal > 0 ? "font-bold text-emerald-600 dark:text-emerald-400" : "font-medium text-slate-400 dark:text-slate-600"
                          )} dir="ltr">
                            {fmtAmount(creditLocal)}
                          </td>

                          {/* Remaining: Debit (Local) */}
                          <td className={cn(
                            "py-2.5 px-3 text-right font-mono whitespace-nowrap",
                            debitLocal > 0 ? "font-bold text-rose-600 dark:text-rose-400" : "font-medium text-slate-400 dark:text-slate-600"
                          )} dir="ltr">
                            {fmtAmount(debitLocal)}
                          </td>

                          {/* 9. Exchange Rate, shown with the operation that links the CR amount and the USD amount */}
                          {canViewUsd && (
                            <td className="py-2.5 px-2.5 text-right font-mono font-semibold text-slate-700 dark:text-slate-300 whitespace-nowrap" dir="ltr">
                              {rateNum ? (rateView === "div" ? `÷ ${rateNum.toFixed(4)}` : `× ${(1 / rateNum).toFixed(6)}`) : "—"}
                            </td>
                          )}

                          {/* 10. Credit (USD) */}
                          {canViewUsd && (
                            <td className={cn(
                              "py-2.5 px-3 text-right font-mono whitespace-nowrap",
                              creditUsdVal > 0 ? "font-semibold text-slate-800 dark:text-slate-200" : "font-medium text-slate-400 dark:text-slate-600"
                            )} dir="ltr">
                              {fmtAmount(creditUsdVal)}
                            </td>
                          )}

                          {/* Debit (USD) */}
                          {canViewUsd && (
                              <td className={cn(
                                "py-2.5 px-3 text-right font-mono whitespace-nowrap",
                                debitUsdVal > 0 ? "font-semibold text-slate-800 dark:text-slate-200" : "font-medium text-slate-400 dark:text-slate-600"
                              )} dir="ltr">
                                {fmtAmount(debitUsdVal)}
                              </td>
                          )}

                          {/* Remaining: Actions */}
                          <td className="py-2.5 px-3 text-center whitespace-nowrap">
                            {idx === 0 ? (
                              <div className="relative inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={(e) => { setRowMenuAnchor(e.currentTarget); setActiveRowMenuId(activeRowMenuId === row.id ? null : row.id); }}
                                  className="inline-flex h-6 w-8 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-500 hover:bg-slate-50 hover:text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 cursor-pointer"
                                  aria-label={tr("common.actions", "Actions")}
                                >
                                  <MoreHorizontal className="h-3.5 w-3.5" />
                                </button>

                                {activeRowMenuId === row.id && (
                                  <FloatingPanel anchor={rowMenuAnchor} open className="w-44 min-w-0 p-1" testId="roz-row-menu">
                                    {canEditOrDelete && (
                                      <button
                                        type="button"
                                        className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                                        onClick={() => {
                                          setActiveRowMenuId(null);
                                          handleEditEntry(row);
                                        }}
                                      >
                                        <Pencil className="h-3.5 w-3.5 text-blue-600" />
                                        {t(lang, "common.edit", "Edit")}
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                                      onClick={() => {
                                        setActiveRowMenuId(null);
                                        setViewEntry(row);
                                      }}
                                    >
                                      <Eye className="h-3.5 w-3.5 text-blue-600" />
                                      {t(lang, "common.view", "View")}
                                    </button>
                                    {canUseDivideEntry && (
                                      <button
                                        type="button"
                                        className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-semibold text-amber-700 hover:bg-slate-50 dark:text-amber-300 dark:hover:bg-slate-800 cursor-pointer"
                                        onClick={() => {
                                          setActiveRowMenuId(null);
                                          handleDivideEntry(row);
                                        }}
                                      >
                                        <ArrowLeftRight className="h-3.5 w-3.5" />
                                        {tr("cef.divide_entry", "Divide this entry")}
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-semibold text-blue-600 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                                      onClick={() => {
                                        setActiveRowMenuId(null);
                                        handleViewA4ById(row.id);
                                      }}
                                    >
                                      <Printer className="h-3.5 w-3.5" />
                                      {t(lang, "roz.cef_print_a4", "Print A4")}
                                    </button>
                                    <button
                                      type="button"
                                      data-testid="cash-voucher-print"
                                      className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-semibold text-emerald-700 hover:bg-slate-50 dark:text-emerald-300 dark:hover:bg-slate-800 cursor-pointer"
                                      onClick={() => {
                                        setActiveRowMenuId(null);
                                        void openCashVoucher(row.id).catch((err) => console.error(err));
                                      }}
                                    >
                                      <Printer className="h-3.5 w-3.5" />
                                      {t(lang, "roz.cef_print_voucher", "Receipt / Voucher (2 copies)")}
                                    </button>
                                    {canEditOrDelete && (
                                      <button
                                        type="button"
                                        className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-semibold text-rose-600 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                                        onClick={() => {
                                          setActiveRowMenuId(null);
                                          handleDeleteEntry(row.id);
                                        }}
                                      >
                                        <Trash2 className="h-3.5 w-3.5" />
                                        {t(lang, "common.delete", "Delete")}
                                      </button>
                                    )}
                                  </FloatingPanel>
                                )}
                              </div>
                            ) : null}
                          </td>
                        </tr>
                      );
                    });
                  });
                })()
              )}
            </tbody>
          </table>
        </div>
            <CjPagination
              lang={lang}
              page={journalPageSafe}
              pageSize={journalPageSize}
              total={journalRowEntries.length}
              onPage={setJournalPage}
              onPageSize={setJournalPageSize}
            />
          </CardContent>
        </Card>
      </div>

      {viewEntry ? (
        <ReportViewModal
          lang={lang}
          target={{ table: "roznamcha_entries", id: viewEntry.id, entryNo: viewEntry.reference_no || viewEntry.voucher_no || viewEntry.journal_no || String(viewEntry.id).slice(0, 8) }}
          onClose={() => setViewEntry(null)}
          onEdit={canEditOrDelete ? () => { const row = viewEntry; setViewEntry(null); handleEditEntry(row); } : undefined}
        />
      ) : null}

      {addOptionOpen ? (
        <SimpleModal
          title={addOptionType === "bank" ? "Add New Bank" : "Payment Method Manager"}
          onClose={() => setAddOptionOpen(false)}
          className="max-w-md"
        >
          {addOptionType === "bank" ? (
            <div className="space-y-3">
              <div className="space-y-1">
                <Label className="text-xs font-black">{t(lang, "bank.bank_name", "Bank Name")}</Label>
                <Input
                  className="text-xs font-semibold"
                  value={addOptionValue}
                  onChange={(e) => setAddOptionValue(e.target.value)}
                  placeholder={t(lang, "roz.cef_bank_branch_example_ph", "e.g. HBL Karachi Branch")}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-black">{t(lang, "roz.cef_bank_address", "Bank Address")}</Label>
                <textarea
                  rows={2}
                  className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                  value={addOptionAddress}
                  onChange={(e) => setAddOptionAddress(e.target.value)}
                  placeholder={t(lang, "roz.cef_bank_address_ph", "Enter bank physical branch address...")}
                />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t">
                <Button type="button" variant="outline" onClick={() => setAddOptionOpen(false)}>
                  {t(lang, "common.cancel", "Cancel")}
                </Button>
                <Button type="button" className="bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs" onClick={commitAddOption}>
                  {t(lang, "bank.save_bank", "Save Bank")}
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="space-y-2 pb-3 border-b">
                <Label className="text-xs font-black">{t(lang, "roz.cef_add_new_payment_method", "Add New Payment Method")}</Label>
                <div className="flex gap-2">
                  <Input
                    className="text-xs font-semibold"
                    value={addOptionValue}
                    onChange={(e) => setAddOptionValue(e.target.value)}
                    placeholder={t(lang, "roz.cef_method_example_ph", "e.g. EasyPaisa / JazzCash")}
                  />
                  <Button type="button" className="bg-blue-700 hover:bg-blue-800 text-white font-bold text-xs" onClick={commitAddOption}>
                    {t(lang, "company_form.add_button", "Add")}
                  </Button>
                </div>
              </div>

              {savedMethods.length > 0 ? (
                <div className="space-y-2">
                  <Label className="text-xs font-black">{t(lang, "roz.cef_custom_methods_list", "Custom Methods List (Click text to rename, or Blur to save)")}</Label>
                  <div className="max-h-[180px] overflow-y-auto space-y-2 pr-1">
                    {savedMethods.map((m) => (
                      <div key={m} className="flex items-center gap-2">
                        <Input
                          defaultValue={m}
                          className="h-8 text-xs font-semibold"
                          onBlur={(e) => {
                            const val = e.target.value.trim();
                            if (val && val !== m) {
                              renameCustomMethod(m, val);
                            }
                          }}
                        />
                        <Button
                          type="button"
                          variant="ghost"
                          className="h-8 px-2 text-red-600 hover:text-red-700 hover:bg-red-50 text-[11px] font-bold"
                          onClick={() => deleteCustomMethod(m)}
                        >
                          {t(lang, "common.delete", "Delete")}
                        </Button>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <p className="text-xs font-semibold text-slate-400 italic text-center py-2">
                  {t(lang, "roz.cef_no_custom_methods", "No custom payment methods added yet.")}
                </p>
              )}

              <div className="flex justify-end pt-2 border-t">
                <Button type="button" variant="outline" onClick={() => setAddOptionOpen(false)}>
                  {t(lang, "purchase.close_btn", "Close")}
                </Button>
              </div>
            </div>
          )}
        </SimpleModal>
      ) : null}
    </div>
  );
}

function AddressLine({
  icon,
  label,
  value,
  strong = false
}: {
  icon: string;
  label?: string;
  value: string;
  strong?: boolean;
}) {
  return (
    <div className="grid grid-cols-[18px_1fr] items-start gap-1.5 text-[11px] text-slate-900 dark:text-slate-100">
      <span className="text-center text-xs text-blue-600 dark:text-blue-300">{icon}</span>
      <div className={strong ? "text-sm font-extrabold" : ""}>
        {label ? <>{label}: </> : null}
        <b>{value || "-"}</b>
      </div>
    </div>
  );
}

function AddressContact({ icon, label, value }: { icon: string; label: string; value: string }) {
  return (
    <div className="grid grid-cols-[18px_72px_8px_1fr] items-center gap-1.5 text-[11px] text-slate-900 dark:text-slate-100">
      <span className="text-center text-xs text-blue-600 dark:text-blue-300">{icon}</span>
      <span>{label}</span>
      <span>:</span>
      <b className="min-w-0 break-words">{value || "-"}</b>
    </div>
  );
}

function HeaderSelect({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block min-w-0">
      <span className="mb-1.5 block text-xs font-black text-white/95">{label}</span>
      {children}
    </label>
  );
}

function ProfilePanel({
  title,
  icon,
  badge,
  rows,
  tone
}: {
  title: string;
  icon: ReactNode;
  badge?: string;
  rows: Array<[string, string]>;
  tone: "blue" | "purple";
}) {
  const toneClass =
    tone === "purple"
      ? "text-purple-700 bg-purple-50 dark:text-purple-300 dark:bg-purple-950/40"
      : "text-blue-700 bg-blue-50 dark:text-blue-300 dark:bg-blue-950/40";

  return (
    <Card className="overflow-hidden rounded-lg border-slate-200 shadow-sm dark:border-slate-800">
      <CardHeader className="flex flex-row items-center justify-between border-b bg-white py-2 dark:bg-slate-950">
        <CardTitle className="flex items-center gap-2 text-sm font-black uppercase">
          <span className={cn("grid h-8 w-8 place-items-center rounded-lg", toneClass)}>{icon}</span>
          {title}
        </CardTitle>
        {badge ? <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-black text-emerald-700">{badge}</span> : null}
      </CardHeader>
      <CardContent className="p-3">
        <div className="grid gap-x-4 gap-y-1.5 sm:grid-cols-2">
          {rows.map(([label, value]) => (
            <div key={`${label}-${value}`} className="grid grid-cols-[105px_8px_1fr] items-start gap-1.5 text-[11px]">
              <span className="font-black text-slate-700 dark:text-slate-300">{label}</span>
              <span>:</span>
              <span className="break-words font-semibold text-slate-950 dark:text-slate-50">{value || "-"}</span>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

function MiniMetric({ label, value, tone }: { label: string; value: string; tone: "red" | "green" | "blue" }) {
  const toneClass =
    tone === "red"
      ? "text-red-600"
      : tone === "green"
        ? "text-emerald-700"
        : "text-blue-700";

  return (
    <div className="rounded-lg border bg-white p-2 text-center shadow-sm dark:bg-slate-950">
      <div className="text-[10px] font-black text-slate-700 dark:text-slate-300">{label}</div>
      <div className={cn("mt-2 text-base font-black", toneClass)}>{value}</div>
    </div>
  );
}

function FieldBlock({ label, required, children, className }: { label: string; required?: boolean; children: ReactNode; className?: string }) {
  return (
    <label className={cn("block min-w-0", className)}>
      <span className="mb-1 block text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
        {label}
        {required ? <span className="text-red-600"> *</span> : null}
      </span>
      {children}
    </label>
  );
}

function ReportBox({ title, rows }: { title?: string; rows: Array<[string, string]> }) {
  return (
    <div className="min-h-[96px] rounded-lg border bg-white p-3 text-xs shadow-sm dark:bg-slate-950">
      {title ? <div className="mb-2 text-[11px] font-black uppercase text-blue-800 dark:text-blue-300">{title}</div> : null}
      <div className="space-y-2">
        {rows.map(([label, value], index) => (
          <div key={`${label}-${index}`} className={cn("grid gap-1.5", label ? "grid-cols-[92px_8px_1fr]" : "grid-cols-1")}>
            {label ? (
              <>
                <span className="font-black">{label}</span>
                <span>:</span>
              </>
            ) : null}
            <span className="break-words font-semibold">{value || "-"}</span>
          </div>
          ))}
      </div>
    </div>
  );
}


