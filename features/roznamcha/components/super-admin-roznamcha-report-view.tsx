"use client";

import { CurrencyName, CurrencyText } from "@/components/i18n/currency-name";
import { openScopedGenericReport } from "@/lib/reports/open-scoped-report";
import { pl } from "@/lib/reports/print-label";
import { openRoznamchaVoucherPrintReport } from "@/lib/reports/open-roznamcha-voucher-print-report";
import { DownloadActionIcon, PdfActionIcon } from "@/components/ui/download-action-icon";
import { Fragment, useEffect, useMemo, useState, useRef, Suspense } from "react";
import { createPortal } from "react-dom";
import { BookOpen, Download, Eye, FileText, Filter, Link2, Maximize2, MoreVertical, Printer, RefreshCcw, Search, Globe, Building2, ChevronDown } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ErpDatePicker } from "@/components/ui/erp-date-picker";
import { Label } from "@/components/ui/label";
import { SearchSelect, type SearchSelectOption } from "@/components/ui/search-select";
import { ReportTd, ReportTh } from "@/components/reports/report-primitives";
import { ProfessionalReportViewer, type ReportColumn } from "@/components/reports/professional-report-viewer";
import { CashReceiptViewer, type CashReceiptData } from "@/components/reports/cash-receipt-viewer";
import type { SupportedLanguage } from "@/lib/i18n/languages";
import { t } from "@/lib/i18n/ui";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { translateHeader } from "@/lib/i18n/table-headers";
import { apiGet } from "@/lib/api/client";
import { mapWithConcurrency } from "@/lib/utils/map-with-concurrency";
import { voucherLegsFromLines } from "@/lib/roznamcha/voucher-legs";
import { isEntryInDateRange } from "@/lib/roznamcha/entry-date-range";
import { cn } from "@/lib/utils";
import { openA4ReportWindow } from "@/lib/reports/open-a4-report-window";
import { DetailDrawer } from "@/components/ui/detail-drawer";
import {
  getRoznamchaEntry,
  listRoznamchaEntries,
  type RoznamchaEntryRow,
  type RoznamchaLineRow,
  type RoznamchaType
} from "@/features/roznamcha/roznamcha-api";
import { Th } from "@/components/ui/translated-th";

type SessionInfo = {
  user?: {
    id: string;
    email: string;
    fullName: string;
    preferredLanguage: string;
  };
  roles?: string[];
  permissions?: string[];
  scopes: {
    assignments?: any;
    countryIds: string[];
    countryBranchIds: string[];
    cityBranchIds: string[];
    isSuperAdmin: boolean;
    operationalDomains?: string[] | null;
  };
  isSuperAdmin?: boolean;
};

type SuperAdminRoznamchaRow = {
  id: string;
  type: RoznamchaType;
  typeLabel: string;
  countryId: string | null;
  countryName: string;
  countryCurrency: string;
  countryBranchId: string | null;
  countryBranchName: string;
  countryBranchCode: string;
  cityBranchId: string | null;
  cityBranchName: string;
  cityBranchCode: string;
  journalNo: string;
  voucherNo: string;
  entryDate: string;
  superAdminSerialNo: string;
  countrySerialNo: string;
  branchSerialNo: string;
  accountNo: string;
  accountCode: string;
  partyName: string;
  referenceNo: string;
  narration: string;
  status: string;
  createdBy: string;
  postedAt: string;
  approvedAt: string;
  accountParty: string;
  paymentAccountName?: string;
  accountDetails?: string;
  sourceModule?: string;
  sourceTransactionType?: string;
  sourceReferenceNo?: string;
  currency: string;
  debit: number;
  credit: number;
  usdRate: number;
  /** The real usd_rate stored on the line at entry time, before the
   * "default to 1 when missing" fallback baked into usdRate — null means
   * this historical transaction genuinely has no rate on record, and the
   * report must show "Rate Missing" rather than a fabricated 1:1 rate. */
  rawUsdRate: number | null;
  debitUsd: number;
  creditUsd: number;
  searchText: string;
  primaryLedgerId: string | null;
  primaryAccountId: string | null;
  lines: RoznamchaLineRow[];
  sourceEntry: RoznamchaEntryRow;
  remainingBalance?: number;
  balanceUsd?: number;
  operationalDomain: string | null;
};

type FilterState = {
  fromDate: string;
  toDate: string;
  countryId: string;
  branchId: string;
  userName: string;
  voucherType: string;
  partySearch: string;
  currency: string;
  domain: string;
};

type ReportMode = "daily_summary" | "branch_wise" | "user_wise";

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

function monthStartIso() {
  const d = new Date();
  d.setDate(1);
  return d.toISOString().slice(0, 10);
}

type QuickPeriod = "today" | "yesterday" | "last7" | "last30" | "month" | "year";

function isoDateFromOffset(offsetDays: number) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}

function yearStartIso() {
  const d = new Date();
  d.setMonth(0, 1);
  return d.toISOString().slice(0, 10);
}

function quickPeriodRange(period: QuickPeriod) {
  if (period === "today") return { fromDate: todayIso(), toDate: todayIso() };
  if (period === "yesterday") return { fromDate: isoDateFromOffset(-1), toDate: isoDateFromOffset(-1) };
  if (period === "last7") return { fromDate: isoDateFromOffset(-6), toDate: todayIso() };
  if (period === "last30") return { fromDate: isoDateFromOffset(-29), toDate: todayIso() };
  if (period === "year") return { fromDate: yearStartIso(), toDate: todayIso() };
  return { fromDate: monthStartIso(), toDate: todayIso() };
}

function safeText(value: string | null | undefined) {
  const v = (value ?? "").toString().trim();
  return v || "-";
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

function normalizeForSearch(value: string) {
  return value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function titleCase(value: string | null | undefined) {
  const v = (value ?? "").toString().trim();
  if (!v) return "-";
  return v
    .replace(/[_-]+/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part.slice(0, 1).toUpperCase() + part.slice(1).toLowerCase())
    .join(" ");
}

function formatCompact(val: number) {
  if (val >= 1000000) {
    return (val / 1000000).toFixed(1).replace(/\.0$/, "") + "M";
  }
  if (val >= 1000) {
    return (val / 1000).toFixed(1).replace(/\.0$/, "") + "K";
  }
  return val.toFixed(0);
}

function fmtNumber(value: number) {
  const n = Number.isFinite(value) ? value : 0;
  return n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function fmtCountryValue(value: number) {
  if (value === 0) return "0";
  return value.toLocaleString(undefined, { maximumFractionDigits: 0 });
}

function fmtRate(value: number) {
  if (value % 1 === 0) return value.toFixed(2);
  const str = value.toString();
  const decimals = str.split(".")[1]?.length ?? 2;
  return value.toFixed(Math.max(2, Math.min(4, decimals)));
}

function getEntryCountry(row: RoznamchaEntryRow) {
  return row.countries?.name ?? "-";
}

// Format type to title case
function getVoucherType(row: RoznamchaEntryRow) {
  return titleCase(row.type);
}

/**
 * Returns the primary (counterparty) line from the transaction's lines.
 * By convention, the API always inserts the counterparty line first (index 0)
 * and the cash/bank line second (index 1). We fall back to the first line if
 * a counterparty-looking line cannot be found.
 */
function getPrimaryLine(lines: RoznamchaLineRow[]): RoznamchaLineRow | null {
  if (!lines.length) return null;
  // The counterparty line is the first line that has a non-zero debit or credit.
  // The cash line is the opposing entry. We identify the counterparty line as the
  // first line in the array (per API insertion order).
  return lines[0] ?? null;
}

function buildAccountPartyLabel(lines: RoznamchaLineRow[]) {
  const primary = getPrimaryLine(lines);
  if (!primary) return "-";
  if (primary.accounts) return `${primary.accounts.code} - ${primary.accounts.name}`;
  if (primary.ledgers) return `${primary.ledgers.code} - ${primary.ledgers.name}`;
  return safeText(primary.description);
}

function buildAccountCode(lines: RoznamchaLineRow[]) {
  const primary = getPrimaryLine(lines);
  if (!primary) return "-";
  if (primary.accounts?.code) return primary.accounts.code;
  if (primary.ledgers?.code) return primary.ledgers.code;
  if (primary.account_number) return primary.account_number;
  return "-";
}

function buildPartyName(lines: RoznamchaLineRow[]) {
  const primary = getPrimaryLine(lines);
  if (!primary) return "-";
  if (primary.accounts?.name) return primary.accounts.name;
  if (primary.ledgers?.name) return primary.ledgers.name;
  return safeText(primary.description);
}

/**
 * Returns the label for the payment/cash/bank line.
 * By convention, the cash/bank line is at index 1 (the balancing entry).
 * Falls back to scanning for a line that looks like a payment account.
 */
function buildPaymentAccountLabel(lines: RoznamchaLineRow[]) {
  if (!lines.length) return "-";
  // The cash/bank line is typically the second line (index 1)
  const payLine = lines[1] ?? null;
  if (payLine) {
    if (payLine.accounts) return `${payLine.accounts.code} - ${payLine.accounts.name}`;
    if (payLine.ledgers) return `${payLine.ledgers.code} - ${payLine.ledgers.name}`;
    if (payLine.description) return safeText(payLine.description);
  }
  // Fallback: scan all lines for a payment_entry_type hint
  const found = lines.find(
    (l) => l.payment_entry_type && ["cash", "bank", "payment"].some((t) => l.payment_entry_type?.toLowerCase().includes(t))
  );
  if (found) {
    if (found.accounts) return `${found.accounts.code} - ${found.accounts.name}`;
    if (found.ledgers) return `${found.ledgers.code} - ${found.ledgers.name}`;
    return safeText(found.description);
  }
  return "-";
}

function buildPrimaryLedgerId(lines: RoznamchaLineRow[]) {
  for (const line of lines) {
    if (line.ledger_id) return line.ledger_id;
  }
  return null;
}

// Find primary account ID
function buildPrimaryAccountId(lines: RoznamchaLineRow[]) {
  for (const line of lines) {
    if (line.account_id) return line.account_id;
  }
  return null;
}

function getSourceDisplay(row: SuperAdminRoznamchaRow) {
  if (!row.sourceModule) return "-";
  const moduleLabel = titleCase(row.sourceModule);
  if (row.sourceReferenceNo) {
    return `${moduleLabel} (${row.sourceReferenceNo})`;
  }
  return moduleLabel;
}

function buildCountryOptions(rows: SuperAdminRoznamchaRow[]): SearchSelectOption[] {
  const seen = new Map<string, SearchSelectOption>();
  for (const row of rows) {
    if (!row.countryId) continue;
    if (!seen.has(row.countryId)) {
      seen.set(row.countryId, {
        value: row.countryId,
        label: row.countryName,
        keywords: `${row.countryName} ${row.countryCurrency}`
      });
    }
  }
  return Array.from(seen.values()).sort((a, b) => a.label.localeCompare(b.label));
}

type BranchOption = SearchSelectOption & { countryId?: string | null };

function buildBranchOptions(rows: SuperAdminRoznamchaRow[]): BranchOption[] {
  const seen = new Map<string, BranchOption>();
  for (const row of rows) {
    const key = row.cityBranchId ?? row.countryBranchId ?? "";
    if (!key) continue;
    if (!seen.has(key)) {
      const label = row.cityBranchId ? row.cityBranchName : row.countryBranchName;
      const keywords = [label, row.cityBranchCode, row.countryBranchCode, row.countryName].filter(Boolean).join(" ");
      seen.set(key, { value: key, label, keywords, countryId: row.countryId });
    }
  }
  return Array.from(seen.values()).sort((a, b) => a.label.localeCompare(b.label));
}

function buildVoucherTypeOptions(rows: SuperAdminRoznamchaRow[]): SearchSelectOption[] {
  const seen = new Map<string, SearchSelectOption>();
  for (const row of rows) {
    if (!seen.has(row.type)) {
      seen.set(row.type, { value: row.type, label: row.typeLabel, keywords: row.typeLabel });
    }
  }
  return Array.from(seen.values()).sort((a, b) => a.label.localeCompare(b.label));
}

function buildCurrencyOptions(rows: SuperAdminRoznamchaRow[]): SearchSelectOption[] {
  const seen = new Set<string>();
  for (const row of rows) {
    if (row.currency) {
      seen.add((row.currency || "").toUpperCase());
    }
  }
  return Array.from(seen).sort().map(cur => ({ value: cur, label: cur, keywords: cur }));
}

function buildSearchText(entry: RoznamchaEntryRow, lines: RoznamchaLineRow[]) {
  return normalizeForSearch(
    [
      entry.journal_no,
      entry.voucher_no,
      entry.entry_date,
      entry.reference_no,
      entry.narration,
      entry.status,
      entry.countries?.name,
      entry.countries?.currency_code,
      entry.country_branches?.name,
      entry.country_branches?.code,
      entry.city_branches?.name,
      entry.city_branches?.code,
      entry.profiles?.full_name,
      entry.type,
      lines
        .map((line) =>
          [
            line.payment_entry_type,
            line.description,
            line.currency,
            line.accounts?.code,
            line.accounts?.name,
            line.ledgers?.code,
            line.ledgers?.name
          ]
            .filter(Boolean)
            .join(" ")
        )
        .join(" ")
    ]
      .filter(Boolean)
      .join(" ")
  );
}

function toBaseRow(entry: RoznamchaEntryRow, lines: RoznamchaLineRow[]): SuperAdminRoznamchaRow {
  // Isolate the primary (counterparty) line - index 0 per API insertion order.
  // The cash/bank line (index 1) is the balancing entry and should NOT be shown
  // in the report summary row to avoid duplicate debit/credit display.
  const primaryLine = getPrimaryLine(lines);

  const debit = Number(primaryLine?.debit || 0);
  const credit = Number(primaryLine?.credit || 0);
  const rawUsdRate = Number(primaryLine?.usd_rate || 0) > 0 ? Number(primaryLine!.usd_rate) : null;
  const usdRate = rawUsdRate ?? 1;
  const debitUsd = debit > 0 ? Number(primaryLine?.usd_amount || 0) : 0;
  const creditUsd = credit > 0 ? Number(primaryLine?.usd_amount || 0) : 0;
  const currency = primaryLine?.currency ?? entry.countries?.currency_code ?? "-";
  const accountParty = buildAccountPartyLabel(lines);
  const accountCode = buildAccountCode(lines);
  const partyName = buildPartyName(lines);
  const primaryLedgerId = buildPrimaryLedgerId(lines);
  const primaryAccountId = buildPrimaryAccountId(lines);

  const paymentAccountName = buildPaymentAccountLabel(lines);
  const accountDetails = `${entry.payment_methods?.name || "-"}${entry.reference_no ? ` (Ref: ${entry.reference_no})` : ""}`;
  const sourceModule = entry.source_module ?? null;
  const sourceTransactionType = entry.source_transaction_type ?? null;
  const sourceReferenceNo = entry.source_reference_no ?? null;

  const superAdminSerialNo = entry.super_admin_serial_number ?? entry.journal_no ?? "-";
  const countrySerialNo = entry.country_transaction_serial_number ?? entry.journal_no ?? "-";
  const branchSerialNo = entry.branch_transaction_serial_number ?? entry.voucher_no ?? "-";
  const accountNo =
    primaryLine?.account_number ??
    primaryLine?.accounts?.code ??
    primaryLine?.ledgers?.code ??
    lines.find((l) => l.account_number)?.account_number ??
    lines.find((l) => l.accounts?.code)?.accounts?.code ??
    lines.find((l) => l.ledgers?.code)?.ledgers?.code ??
    "-";

  return {
    id: entry.id,
    type: entry.type,
    typeLabel: getVoucherType(entry),
    countryId: entry.country_id,
    countryName: getEntryCountry(entry),
    countryCurrency: entry.countries?.currency_code ?? "-",
    countryBranchId: entry.country_branch_id,
    countryBranchName: entry.country_branches?.name ?? lines[0]?.ledgers?.country_branches?.name ?? "-",
    countryBranchCode: entry.country_branches?.code ?? "-",
    cityBranchId: entry.city_branch_id,
    cityBranchName: entry.city_branches?.name ?? lines[0]?.ledgers?.city_branches?.name ?? "-",
    cityBranchCode: entry.city_branches?.code ?? "-",
    journalNo: entry.journal_no,
    voucherNo: entry.voucher_no,
    entryDate: entry.entry_date,
    superAdminSerialNo,
    countrySerialNo,
    branchSerialNo,
    accountNo,
    accountCode,
    partyName,
    referenceNo: safeText(entry.reference_no),
    narration: safeText(entry.narration),
    status: safeText(entry.status),
    createdBy: safeText(entry.profiles?.full_name),
    postedAt: safeText(entry.posted_at),
    approvedAt: safeText(entry.approved_at),
    accountParty,
    paymentAccountName,
    accountDetails,
    sourceModule: sourceModule ?? undefined,
    sourceTransactionType: sourceTransactionType ?? undefined,
    sourceReferenceNo: sourceReferenceNo ?? undefined,
    currency,
    debit,
    credit,
    usdRate,
    rawUsdRate,
    debitUsd,
    creditUsd,
    searchText: buildSearchText(entry, lines),
    primaryLedgerId,
    primaryAccountId,
    lines,
    sourceEntry: entry,
    operationalDomain: entry.operational_domain ?? null
  };
}

function lineToRow(
  entry: RoznamchaEntryRow,
  line: RoznamchaLineRow,
  allLines: RoznamchaLineRow[]
): SuperAdminRoznamchaRow {
  const debit = Number(line.debit || 0);
  const credit = Number(line.credit || 0);
  const rawUsdRate = Number(line.usd_rate || 0) > 0 ? Number(line.usd_rate) : null;
  const usdRate = rawUsdRate ?? 1;
  const debitUsd = debit > 0 ? Number(line.usd_amount || 0) : 0;
  const creditUsd = credit > 0 ? Number(line.usd_amount || 0) : 0;
  const currency = line.currency ?? entry.countries?.currency_code ?? "-";

  const accountParty = line.accounts
    ? `${line.accounts.code} - ${line.accounts.name}`
    : line.ledgers
      ? `${line.ledgers.code} - ${line.ledgers.name}`
      : safeText(line.description || entry.narration);

  const accountCode = line.accounts?.code ?? line.ledgers?.code ?? line.account_number ?? "-";
  const partyName = line.accounts?.name ?? line.ledgers?.name ?? safeText(line.description || entry.narration);

  const primaryLedgerId = line.ledger_id;
  const primaryAccountId = line.account_id;

  const paymentAccountName = buildPaymentAccountLabel(allLines);
  const accountDetails = `${entry.payment_methods?.name || "-"}${entry.reference_no ? ` (Ref: ${entry.reference_no})` : ""}`;
  const sourceModule = entry.source_module ?? null;
  const sourceTransactionType = entry.source_transaction_type ?? null;
  const sourceReferenceNo = entry.source_reference_no ?? null;

  const superAdminSerialNo = entry.super_admin_serial_number ?? entry.journal_no ?? "-";
  const countrySerialNo = entry.country_transaction_serial_number ?? entry.journal_no ?? "-";
  const branchSerialNo = entry.branch_transaction_serial_number ?? entry.voucher_no ?? "-";
  const accountNo = line.accounts?.code ?? line.ledgers?.code ?? line.account_number ?? "-";

  return {
    id: line.id,
    type: entry.type,
    typeLabel: getVoucherType(entry),
    countryId: entry.country_id,
    countryName: getEntryCountry(entry),
    countryCurrency: entry.countries?.currency_code ?? "-",
    countryBranchId: entry.country_branch_id,
    countryBranchName: entry.country_branches?.name ?? line.ledgers?.country_branches?.name ?? "-",
    countryBranchCode: entry.country_branches?.code ?? "-",
    cityBranchId: entry.city_branch_id,
    cityBranchName: entry.city_branches?.name ?? line.ledgers?.city_branches?.name ?? "-",
    cityBranchCode: entry.city_branches?.code ?? "-",
    journalNo: entry.journal_no,
    voucherNo: entry.voucher_no,
    entryDate: entry.entry_date,
    superAdminSerialNo,
    countrySerialNo,
    branchSerialNo,
    accountNo,
    accountCode,
    partyName,
    referenceNo: safeText(entry.reference_no),
    narration: safeText(line.description || entry.narration),
    status: safeText(entry.status),
    createdBy: safeText(entry.profiles?.full_name),
    postedAt: safeText(entry.posted_at),
    approvedAt: safeText(entry.approved_at),
    accountParty,
    paymentAccountName,
    accountDetails,
    sourceModule: sourceModule ?? undefined,
    sourceTransactionType: sourceTransactionType ?? undefined,
    sourceReferenceNo: sourceReferenceNo ?? undefined,
    currency,
    debit,
    credit,
    usdRate,
    rawUsdRate,
    debitUsd,
    creditUsd,
    searchText: buildSearchText(entry, [line]),
    primaryLedgerId,
    primaryAccountId,
    lines: allLines,
    sourceEntry: entry,
    operationalDomain: entry.operational_domain ?? null
  };
}

function filterRows(
  rows: SuperAdminRoznamchaRow[],
  filters: FilterState,
  getRateFn: (currency: string) => number
) {
  const q = normalizeForSearch(filters.partySearch);
  const filtered = rows
    .filter((row) => {
      if (filters.countryId !== "all" && row.countryId !== filters.countryId) return false;
      if (filters.branchId !== "all" && row.cityBranchId !== filters.branchId && row.countryBranchId !== filters.branchId) return false;
      if (filters.voucherType !== "all" && row.type !== filters.voucherType) return false;
      // Legacy/unclassified entries (operational_domain IS NULL, posted before this column
      // existed) always pass through a domain filter so historical data never disappears.
      if (filters.domain !== "all" && row.operationalDomain && row.operationalDomain !== filters.domain) return false;
      // Calendar-day comparison: the To date keeps its own last day (see lib/roznamcha/entry-date-range.ts).
      if (!isEntryInDateRange(row.entryDate, filters.fromDate, filters.toDate)) return false;
      if (filters.currency && filters.currency !== "all" && (row.currency || "").toUpperCase() !== filters.currency.toUpperCase()) return false;
      if (q && !row.searchText.includes(q)) return false;
      return true;
    })
    .sort((a, b) => {
      if (a.entryDate === b.entryDate) {
        if (a.voucherNo === b.voucherNo) {
          return b.debit - a.debit;
        }
        return a.voucherNo.localeCompare(b.voucherNo);
      }
      return a.entryDate.localeCompare(b.entryDate);
    });

  // Calculate country-wise running balance
  const countryBalances = new Map<string, number>();
  const countryBalancesUsd = new Map<string, number>();

  return filtered.map((row) => {
    const country = row.countryName || "Unknown";
    const currentBal = countryBalances.get(country) ?? 0;
    const currentBalUsd = countryBalancesUsd.get(country) ?? 0;

    const rowRate = getRateFn(row.currency);
    const debitVal = row.debit;
    const creditVal = row.credit;

    // Remaining Balance is Debit minus Credit in local currency
    const newBal = currentBal + debitVal - creditVal;

    // Remaining Balance USD is Debit USD minus Credit USD
    const debitUsd = debitVal > 0 ? debitVal / rowRate : 0;
    const creditUsd = creditVal > 0 ? creditVal / rowRate : 0;
    const newBalUsd = currentBalUsd + debitUsd - creditUsd;

    countryBalances.set(country, newBal);
    countryBalancesUsd.set(country, newBalUsd);

    return {
      ...row,
      remainingBalance: newBal,
      balanceUsd: newBalUsd
    };
  });
}

function countryStats(rows: SuperAdminRoznamchaRow[]) {
  const map = new Map<string, { name: string; currency: string; entries: number; debit: number; credit: number; balance: number }>();
  for (const row of rows || []) {
    if (!row) continue;
    const name = row.countryName && row.countryName !== "-" ? row.countryName : "Unknown Country";
    const currency = row.countryCurrency && row.countryCurrency !== "-" ? row.countryCurrency : row.currency || "-";
    const key = `${String(name || "").toLowerCase()}::${String(currency || "").toUpperCase()}`;
    const current = map.get(key) ?? { name, currency, entries: 0, debit: 0, credit: 0, balance: 0 };
    const debitVal = Number(row.debit || 0);
    const creditVal = Number(row.credit || 0);
    current.entries += 1;
    current.debit += debitVal;
    current.credit += creditVal;
    current.balance += debitVal - creditVal;
    map.set(key, current);
  }
  return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
}
type BranchSummaryRow = {
  key: string;
  branchName: string;
  branchCode: string;
  branchType: string;
  transactions: number;
  debit: number;
  credit: number;
  balance: number;
  status: string;
};

function branchStats(rows: SuperAdminRoznamchaRow[]): BranchSummaryRow[] {
  const map = new Map<string, BranchSummaryRow>();
  for (const row of rows) {
    const isCityBranch = Boolean(row.cityBranchId);
    const key = row.cityBranchId || row.countryBranchId || `${row.countryName}::main`;
    const current = map.get(key) ?? {
      key,
      branchName: isCityBranch ? (row.cityBranchName || "-") : (row.countryBranchName || row.countryName || "-"),
      branchCode: isCityBranch ? (row.cityBranchCode || "-") : (row.countryBranchCode || "-"),
      branchType: isCityBranch ? "City Branch" : "Main Branch",
      transactions: 0,
      debit: 0,
      credit: 0,
      balance: 0,
      status: "Active"
    };
    current.transactions += 1;
    current.debit += row.debit;
    current.credit += row.credit;
    current.balance += row.debit - row.credit;
    map.set(key, current);
  }
  return Array.from(map.values()).sort((a, b) => a.branchName.localeCompare(b.branchName));
}
type DailySummaryRow = {
  key: string;
  date: string;
  countryName: string;
  branchName: string;
  voucherTypes: Set<string>;
  transactions: number;
  debit: number;
  credit: number;
  balance: number;
  currency: string;
};

type UserSummaryRow = {
  key: string;
  userName: string;
  role: string;
  countryName: string;
  branchName: string;
  createdBy: string;
  firstEntry: string;
  lastEntry: string;
  transactions: number;
  debit: number;
  credit: number;
  balance: number;
};

function buildUserOptions(rows: SuperAdminRoznamchaRow[]): SearchSelectOption[] {
  const seen = new Map<string, SearchSelectOption>();
  for (const row of rows) {
    const user = row.createdBy && row.createdBy !== "-" ? row.createdBy : "Unknown User";
    const key = user.toLowerCase();
    if (!seen.has(key)) seen.set(key, { value: user, label: user, keywords: `${user} ${row.countryName} ${row.countryBranchName} ${row.cityBranchName}` });
  }
  return Array.from(seen.values()).sort((a, b) => a.label.localeCompare(b.label));
}

function dailyStats(rows: SuperAdminRoznamchaRow[]): DailySummaryRow[] {
  const map = new Map<string, DailySummaryRow>();
  for (const row of rows) {
    const branchName = row.cityBranchId ? row.cityBranchName : row.countryBranchName;
    const key = [row.entryDate, row.countryName, branchName, row.currency].join("::");
    const current = map.get(key) ?? {
      key,
      date: row.entryDate,
      countryName: row.countryName,
      branchName,
      voucherTypes: new Set<string>(),
      transactions: 0,
      debit: 0,
      credit: 0,
      balance: 0,
      currency: row.currency || row.countryCurrency || "-"
    };
    current.voucherTypes.add(row.typeLabel);
    current.transactions += 1;
    current.debit += row.debit;
    current.credit += row.credit;
    current.balance += row.debit - row.credit;
    map.set(key, current);
  }
  return Array.from(map.values()).sort((a, b) => `${a.date}${a.countryName}${a.branchName}`.localeCompare(`${b.date}${b.countryName}${b.branchName}`));
}

function userStats(rows: SuperAdminRoznamchaRow[]): UserSummaryRow[] {
  const map = new Map<string, UserSummaryRow>();
  for (const row of rows) {
    const userName = row.createdBy && row.createdBy !== "-" ? row.createdBy : "Unknown User";
    const branchName = row.cityBranchId ? row.cityBranchName : row.countryBranchName;
    const key = [userName, row.countryName, branchName].join("::");
    const current = map.get(key) ?? {
      key,
      userName,
      role: row.type === "super_admin" ? "Super Admin" : row.type === "country" ? "Country User" : "Branch User",
      countryName: row.countryName,
      branchName,
      createdBy: userName,
      firstEntry: row.entryDate,
      lastEntry: row.entryDate,
      transactions: 0,
      debit: 0,
      credit: 0,
      balance: 0
    };
    current.firstEntry = row.entryDate < current.firstEntry ? row.entryDate : current.firstEntry;
    current.lastEntry = row.entryDate > current.lastEntry ? row.entryDate : current.lastEntry;
    current.transactions += 1;
    current.debit += row.debit;
    current.credit += row.credit;
    current.balance += row.debit - row.credit;
    map.set(key, current);
  }
  return Array.from(map.values()).sort((a, b) => a.userName.localeCompare(b.userName));
}

async function fetchSessionInfo() {
  return apiGet<SessionInfo>("/api/erp/auth/session");
}

function SuperAdminRoznamchaSummary(props: Parameters<typeof SuperAdminRoznamchaSummaryBody>[0]) {
  // Guard before any hook: the body below may only mount when there is something to show.
  if (!props.rows || props.rows.length === 0) return null;
  return <SuperAdminRoznamchaSummaryBody {...props} />;
}

function SuperAdminRoznamchaSummaryBody({
  rows,
  ratesApplied,
  session,
  typeFilter = "super_admin"
}: {
  rows: SuperAdminRoznamchaRow[],
  ratesApplied: Record<string, number | string>,
  session: any,
  typeFilter?: RoznamchaType
}) {
  const [showAllCountries, setShowAllCountries] = useState(false);


  const now = new Date();
  const dateStr = now.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  const timeStr = now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true }).toUpperCase();

  // Data for Report #1
  const firstRow = rows[0];
  const scopedCountryNames = Array.from(new Set(rows.map((row) => row.countryName).filter((value): value is string => Boolean(value && value !== "-"))));
  const scopedBranchNames = Array.from(
    new Set(
      rows
        .map((row) => row.cityBranchName || row.countryBranchName)
        .filter((value): value is string => Boolean(value && value !== "-"))
    )
  );
  const isSuperAdminScope = Boolean(session?.scopes?.isSuperAdmin || session?.isSuperAdmin);
  const country =
    scopedCountryNames.length === 1
      ? scopedCountryNames[0]
      : isSuperAdminScope
        ? "All Countries"
        : session?.countryName || firstRow?.countryName || "Assigned Country";
  const branchName =
    typeFilter === "branch"
      ? scopedBranchNames[0] || session?.branchName || "Assigned Branch"
      : scopedBranchNames.length === 1
        ? scopedBranchNames[0]
        : isSuperAdminScope
          ? "All Branches"
          : session?.branchName || "Assigned Scope";
  const userName = session?.user?.fullName || session?.name || session?.username || "Authenticated User";
  const userId = session?.user?.id || session?.userId || "Session User";
  const role = session?.roles?.[0] ? titleCase(session.roles[0]) : session?.role ? titleCase(session.role) : (isSuperAdminScope ? "Super Admin" : "Assigned Role");

  // Data Aggregation
  const totalGlobalEntries = rows.length;
  let totalCreditUSD = 0;
  let totalDebitUSD = 0;

  const uniqueCountries = new Set<string>();
  const uniqueUsers = new Set<string>();
  const uniqueBranches = new Set<string>();

  let debitTrxCount = 0;
  let creditTrxCount = 0;
  let pendingCount = 0;
  let postedCount = 0;

  const countryDashboardMap = new Map<string, any>();

  const getRate = (cur: string) => {
    const key = (cur || '').toLowerCase();
    if (key === 'usd') return 1;
    return Number(ratesApplied[key as keyof typeof ratesApplied] || 1);
  };

  rows.forEach((report) => {
    const cName = report.countryName && report.countryName !== '-' ? report.countryName : 'Unknown';
    uniqueCountries.add(cName);

    if (report.createdBy && report.createdBy !== '-') uniqueUsers.add(report.createdBy);
    if (report.cityBranchId || report.countryBranchId) uniqueBranches.add(report.cityBranchId || report.countryBranchId || 'unknown');

    const rate = getRate(report.currency);
    const debitUsd = report.debit > 0 ? report.debit / rate : 0;
    const creditUsd = report.credit > 0 ? report.credit / rate : 0;

    totalDebitUSD += debitUsd;
    totalCreditUSD += creditUsd;

    if (report.debit > 0) debitTrxCount++;
    if (report.credit > 0) creditTrxCount++;

    if ((report.status || '').toLowerCase().includes('post')) postedCount++;
    else pendingCount++;

    // Country Dashboard Aggregation
    const current = countryDashboardMap.get(cName) || {
      name: cName,
      entries: 0,
      credit: 0,
      debit: 0,
      balance: 0,
      users: new Set<string>(),
      branches: new Set<string>(),
      currency: report.countryCurrency || report.currency || '-',
      branchData: new Map<string, any>()
    };

    current.entries++;
    current.credit += report.credit;
    current.debit += report.debit;
    current.balance += (report.debit - report.credit);
    if (report.createdBy && report.createdBy !== '-') current.users.add(report.createdBy);
    const branchNameLocal = report.cityBranchId ? report.cityBranchName : report.countryBranchName || 'Main Branch';
    const branchIdLocal = report.cityBranchId || report.countryBranchId || 'main';
    current.branches.add(branchIdLocal);

    const bData = current.branchData.get(branchIdLocal) || { name: branchNameLocal, entries: 0, credit: 0, debit: 0, balance: 0 };
    bData.entries++;
    bData.credit += report.credit;
    bData.debit += report.debit;
    bData.balance += (report.debit - report.credit);
    current.branchData.set(branchIdLocal, bData);

    countryDashboardMap.set(cName, current);
  });

  const activeCountriesCount = uniqueCountries.size;
  const activeUsersCount = uniqueUsers.size;
  const activeBranchesCount = uniqueBranches.size;
  const totalBalanceUSD = totalDebitUSD - totalCreditUSD;
  const scopeLabel = typeFilter === "branch" ? "Scoped Branches" : typeFilter === "country" ? "Scoped Country" : "Global Scope";

  const countryDashboardRows = Array.from(countryDashboardMap.values()).sort((a, b) => a.name.localeCompare(b.name));

  const lang = useActiveLanguage();
  const th = (label: string) => translateHeader(lang, label);
  const formatMoney = (val: number) => val.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const getFlag = (cName: string) => {
    if (cName.toLowerCase().includes('pakistan')) return '🇵🇰';
    if (cName.toLowerCase().includes('iran')) return '🇮🇷';
    if (cName.toLowerCase().includes('arab emirates') || cName.toLowerCase().includes('uae')) return '🇦🇪';
    if (cName.toLowerCase().includes('afghanistan')) return '🇦🇫';
    if (cName.toLowerCase().includes('india')) return '🇮🇳';
    if (cName.toLowerCase().includes('china')) return '🇨🇳';
    return '🏳️';
  };

  return (
    <div className="flex flex-col mb-6 space-y-4">
      {/* 4 Panels Container */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* Panel 1: Branch & User Details */}
        <div className="flex flex-col rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900 overflow-hidden">
          <div className="flex items-center gap-2 px-4 py-3 border-b border-slate-100 dark:border-slate-800 bg-blue-50/50 dark:bg-blue-900/10">
            <div className="bg-blue-600 p-1 rounded-full text-white">
              <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>
            </div>
            <h4 className="text-xs font-black uppercase tracking-wider text-blue-800 dark:text-blue-400">
              {th(typeFilter === "branch" ? "1. BRANCH & USER DETAILS" : typeFilter === "country" ? "1. COUNTRY & USER DETAILS" : "1. BRANCH & USER DETAILS")}
            </h4>
          </div>
          <div className="p-4 flex flex-col gap-2.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400 h-full">
            <div className="flex justify-between items-center">
              <span>{th("Country:")}</span>
              <span className="font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">{getFlag(country)} {country}</span>
            </div>
            <div className="flex justify-between items-center">
              <span>{th("Branch Name:")}</span>
              <span className="font-bold text-slate-800 dark:text-slate-200 uppercase">{branchName}</span>
            </div>
            <div className="flex justify-between items-center">
              <span>{th("User ID:")}</span>
              <span className="font-bold text-slate-800 dark:text-slate-200 uppercase">{userId}</span>
            </div>
            <div className="flex justify-between items-center">
              <span>{th("User Name:")}</span>
              <span className="font-bold text-slate-800 dark:text-slate-200 uppercase">{userName}</span>
            </div>
            <div className="flex justify-between items-center">
              <span>{th("Role:")}</span>
              <span className="font-bold text-slate-800 dark:text-slate-200 uppercase">{role}</span>
            </div>
            <div className="flex justify-between items-center">
              <span>{th("Date & Time:")}</span>
              <span className="font-bold text-slate-800 dark:text-slate-200">{dateStr}, {timeStr}</span>
            </div>
            <div className="flex justify-between items-center mt-auto">
              <span>{th("Scope:")}</span>
              <span className="font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-900/30 px-2 py-0.5 rounded text-[11px] whitespace-nowrap">{scopeLabel}</span>
            </div>
          </div>
        </div>

        {/* Panel 2: Global Financial Summary */}
        <div className="flex flex-col rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900 overflow-hidden">
          <div className="flex items-center gap-2 px-4 py-3 border-b border-slate-100 dark:border-slate-800 bg-emerald-50/50 dark:bg-emerald-900/10">
            <div className="bg-emerald-600 p-1 rounded-full text-white">
              <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><path d="M16 8h-6a2 2 0 1 0 0 4h4a2 2 0 1 1 0 4H8"/><path d="M12 18V6"/></svg>
            </div>
            <h4 className="text-xs font-black uppercase tracking-wider text-emerald-800 dark:text-emerald-400">
              {th(typeFilter === "branch" ? "2. BRANCH FINANCIAL SUMMARY" : typeFilter === "country" ? "2. COUNTRY FINANCIAL SUMMARY" : "2. GLOBAL FINANCIAL SUMMARY (USD)")}
            </h4>
          </div>
          <div className="p-4 flex flex-col gap-2.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400 h-full">
            <div className="flex justify-between items-center">
              <span>{th(typeFilter === "branch" ? "Total Branch Entries:" : typeFilter === "country" ? "Total Country Entries:" : "Total Global Entries:")}</span>
              <span className="font-black text-slate-800 dark:text-slate-200">{totalGlobalEntries}</span>
            </div>
            <div className="flex justify-between items-center">
              <span>{th("Debit / Credit Entries:")}</span>
              <span className="font-bold text-slate-800 dark:text-slate-200">{debitTrxCount} / {creditTrxCount}</span>
            </div>
            <div className="flex justify-between items-center">
              <span>{th("Posted / Pending:")}</span>
              <span className="font-bold text-slate-800 dark:text-slate-200"><span className="text-emerald-600">{postedCount}</span> / <span className="text-amber-600">{pendingCount}</span></span>
            </div>
            <div className="flex justify-between items-center mt-1 pt-2 border-t border-slate-100 dark:border-slate-800">
              <span>{th("Total Credit:")}</span>
              <span className="font-black text-emerald-700 dark:text-emerald-400 font-mono">{formatMoney(totalCreditUSD)}</span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-rose-600 dark:text-rose-500">{th("Total Debit:")}</span>
              <span className="font-black text-rose-700 dark:text-rose-400 font-mono">{formatMoney(totalDebitUSD)}</span>
            </div>
            <div className="flex justify-between items-center mt-auto pt-2 border-t border-slate-100 dark:border-slate-800">
              <span className="text-slate-600 dark:text-slate-400 uppercase font-bold">{th("Balance:")}</span>
              <span className="font-black text-slate-900 dark:text-slate-100 font-mono text-sm">{formatMoney(Math.abs(totalBalanceUSD))}</span>
            </div>
          </div>
        </div>

        {/* Panel 3: Scope Coverage Summary */}
        <div className="flex flex-col rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900 overflow-hidden">
          <div className="flex items-center gap-2 px-4 py-3 border-b border-slate-100 dark:border-slate-800 bg-purple-50/50 dark:bg-purple-900/10">
            <div className="bg-purple-600 p-1 rounded-full text-white">
              <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="8" cy="21" r="1"/><circle cx="19" cy="21" r="1"/><path d="M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12"/></svg>
            </div>
            <h4 className="text-xs font-black uppercase tracking-wider text-purple-800 dark:text-purple-400 truncate">{th("3. SCOPE COVERAGE SUMMARY")}</h4>
          </div>
          <div className="p-4 flex flex-col gap-2.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400 h-full">
            <div className="flex justify-between items-center">
              <span>{th("Countries in Scope:")}</span>
              <span className="font-black text-slate-800 dark:text-slate-200">{activeCountriesCount}</span>
            </div>
            <div className="flex justify-between items-center">
              <span>{th("Branches in Scope:")}</span>
              <span className="font-black text-slate-800 dark:text-slate-200">{activeBranchesCount}</span>
            </div>
            <div className="flex justify-between items-center">
              <span>{th("Users in Scope:")}</span>
              <span className="font-black text-slate-800 dark:text-slate-200">{activeUsersCount}</span>
            </div>
            <div className="flex justify-between items-center">
              <span>{th("Selected Currency Mode:")}</span>
              <span className="font-bold text-slate-800 dark:text-slate-200 uppercase">{showAllCountries ? "Expanded" : "Summary"}</span>
            </div>
            <div className="flex justify-between items-center mt-auto pt-2 border-t border-slate-100 dark:border-slate-800">
              <span>{th("Live Rows:")}</span>
              <span className="font-black text-purple-700 dark:text-purple-400">{rows.length}</span>
            </div>
          </div>
        </div>

        {/* Panel 4: All Countries Report Details Toggle */}
        <button
          onClick={() => setShowAllCountries(!showAllCountries)}
          className={cn(
            "flex flex-col rounded-xl border transition-all duration-200 text-left overflow-hidden h-full group",
            showAllCountries
              ? "border-orange-500 bg-orange-50/30 shadow-md dark:border-orange-500/50 dark:bg-orange-950/20"
              : "border-slate-200 bg-white shadow-sm hover:border-orange-300 hover:shadow-md dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700"
          )}
        >
          <div className={cn(
            "flex items-center justify-between px-4 py-3 border-b w-full transition-colors",
            showAllCountries
              ? "border-orange-200 bg-orange-100/50 dark:border-orange-900/50 dark:bg-orange-900/30"
              : "border-slate-100 bg-orange-50/50 dark:border-slate-800 dark:bg-orange-900/10"
          )}>
            <div className="flex items-center gap-2">
              <div className={cn(
                "p-1 rounded-full text-white transition-colors",
                showAllCountries ? "bg-orange-500" : "bg-orange-600"
              )}>
                <Globe className="h-3.5 w-3.5" />
              </div>
              <h4 className="text-xs font-black uppercase tracking-wider text-orange-800 dark:text-orange-400">
                {typeFilter === "country" ? "4. SCOPED BRANCHES REPORT DETAILS" : typeFilter === "branch" ? "4. BRANCH DETAILS BREAKDOWN" : "4. ALL COUNTRIES REPORT DETAILS"}
              </h4>
            </div>
            <div className={cn(
              "flex h-6 w-6 items-center justify-center rounded-full transition-all duration-300",
              showAllCountries ? "bg-orange-200 text-orange-700 rotate-180 dark:bg-orange-800/50 dark:text-orange-300" : "bg-slate-100 text-slate-500 group-hover:bg-orange-100 group-hover:text-orange-600 dark:bg-slate-800 dark:text-slate-400"
            )}>
              <ChevronDown className="h-3.5 w-3.5" />
            </div>
          </div>
          <div className="p-4 flex flex-col justify-center flex-1 w-full gap-2 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            <p className="leading-relaxed">
              Click to {showAllCountries ? "hide" : "view"} detailed breakdown for <span className="font-black text-slate-800 dark:text-slate-200">{activeCountriesCount}</span> {th("scoped countries and their branches.")}
            </p>
            <div className="mt-2 flex items-center gap-2">
              <span className="flex h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
              <span className="text-[11px] uppercase font-bold text-emerald-600 dark:text-emerald-400">{th("Live Updating")}</span>
            </div>
          </div>
        </button>
      </div>

      {/* Collapsible Country Dashboard Section */}
      {showAllCountries && (
        <div className="country-accordion-content block border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 shadow-sm overflow-hidden">
          <div className="p-4 bg-white dark:bg-slate-950">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {countryDashboardRows.map((item) => (
                <details key={item.name} className="group/card overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition-all hover:shadow-md dark:border-slate-800 dark:bg-slate-900">
                  <summary className="cursor-pointer list-none">
                    <div className="bg-gradient-to-r from-slate-900 to-slate-800 px-4 py-3 text-white flex justify-between items-center">
                      <span className="font-black tracking-wide text-sm flex items-center gap-2">
                        <span className="transition-transform group-open/card:rotate-90">
                          <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m9 18 6-6-6-6"/></svg>
                        </span>
                        {getFlag(item.name)} {item.name}
                      </span>
                      <span className="bg-white/20 text-[11px] font-bold px-2 py-0.5 rounded-full whitespace-nowrap">{item.entries} {th("Trx")}</span>
                    </div>
                    <div className="p-4 space-y-3 bg-white dark:bg-slate-950">
                      <div className="flex justify-between items-end border-b border-slate-100 dark:border-slate-800 pb-2">
                        <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">{th("Currency")}</span>
                        <span className="text-base font-black text-slate-800 dark:text-slate-200"><CurrencyName code={item.currency} /></span>
                      </div>
                      <div className="flex justify-between items-center">
                        <span className="text-xs font-bold text-slate-500">{th("Total Debit")}</span>
                        <span className="font-black text-rose-600">{formatMoney(item.debit)}</span>
                      </div>
                      <div className="flex justify-between items-center">
                        <span className="text-xs font-bold text-slate-500">{th("Total Credit")}</span>
                        <span className="font-black text-emerald-600">{formatMoney(item.credit)}</span>
                      </div>
                      <div className="flex justify-between items-center pt-2 border-t border-slate-100 dark:border-slate-800">
                        <span className="text-xs font-bold text-slate-500 uppercase">{th("Balance")}</span>
                        <span className="text-lg font-black text-slate-900 dark:text-slate-100">{formatMoney(Math.abs(item.balance))}</span>
                      </div>
                      <div className="flex justify-between items-center pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px]">
                        <span className="font-semibold text-slate-500">{item.users.size} {th("Users Login")}</span>
                        <span className="font-semibold text-slate-500">{item.branches.size} {th("Branches Login")}</span>
                      </div>
                    </div>
                  </summary>

                  {/* Branch Details Expanded Content */}
                  <div className="bg-slate-50 dark:bg-slate-900/50 p-3 border-t border-slate-100 dark:border-slate-800 max-h-[300px] overflow-y-auto space-y-2">
                    <div className="text-[11px] font-bold uppercase text-slate-500 mb-1 pl-1">{th("Branch Breakdown")}</div>
                    {Array.from(item.branchData.values()).map((b: any) => (
                      <div key={b.name} className="bg-white dark:bg-slate-950 rounded-lg p-2.5 border border-slate-200 dark:border-slate-800 shadow-sm">
                        <div className="flex justify-between items-center mb-2 pb-1.5 border-b border-slate-100 dark:border-slate-800">
                          <span className="text-[11px] font-black text-slate-800 dark:text-slate-200 uppercase truncate pr-2">{b.name}</span>
                          <span className="text-[11px] font-bold text-slate-500 bg-slate-100 dark:bg-slate-800 px-1.5 rounded">{b.entries} Trx</span>
                        </div>
                        <div className="flex justify-between items-center text-[11px] mb-1">
                          <span className="font-semibold text-slate-500">Debit:</span>
                          <span className="font-bold text-rose-600">{formatMoney(b.debit)}</span>
                        </div>
                        <div className="flex justify-between items-center text-[11px] mb-1">
                          <span className="font-semibold text-slate-500">Credit:</span>
                          <span className="font-bold text-emerald-600">{formatMoney(b.credit)}</span>
                        </div>
                        <div className="flex justify-between items-center text-[11px] pt-1 mt-1 border-t border-slate-50 dark:border-slate-800/50">
                          <span className="font-bold text-slate-600 dark:text-slate-400">Balance:</span>
                          <span className="font-black text-slate-900 dark:text-slate-100">{formatMoney(Math.abs(b.balance))}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </details>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function SuperAdminRoznamchaReportViewContent({
  lang,
  pageTitle,
  typeFilter,
  onTypeFilterChange
}: {
  lang: SupportedLanguage;
  pageTitle: string;
  typeFilter: RoznamchaType;
  onTypeFilterChange?: (type: RoznamchaType) => void;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const entryIdParam = searchParams.get("entryId") ?? "";

  const [loading, setLoading] = useState(true);
  const [activeDrawerEntry, setActiveDrawerEntry] = useState<SuperAdminRoznamchaRow | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [rows, setRows] = useState<SuperAdminRoznamchaRow[]>([]);
  const [sessionInfo, setSessionInfo] = useState<SessionInfo | null>(null);
  const [selectedId, setSelectedId] = useState<string>("");
  const [generatedAt, setGeneratedAt] = useState<string>(new Date().toISOString());
  const [menuOpen, setMenuOpen] = useState(false);
  const [reportRibbonOpen, setReportRibbonOpen] = useState(false);
  const [rowMenuOpenId, setRowMenuOpenId] = useState<string | null>(null);
  const [dateOpen, setDateOpen] = useState(false);
  const [exchangeOpen, setExchangeOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);

  const dateRef = useRef<HTMLDivElement | null>(null);
  const exchangeRef = useRef<HTMLDivElement | null>(null);
  const filtersRef = useRef<HTMLDivElement | null>(null);

  // Prefer the live client language over the (possibly stale) server-threaded `lang` prop —
  const activeLang = useActiveLanguage(lang);
  const effectiveLang = activeLang;
  const th = (label: string) => translateHeader(effectiveLang, label);
  const isRtl = ["ur", "ar", "fa", "ps"].includes(effectiveLang);

  const [draftFilters, setDraftFilters] = useState<FilterState>({
    fromDate: "",
    toDate: "",
    countryId: "all",
    branchId: "all",
    userName: "all",
    voucherType: "all",
    partySearch: "",
    currency: "all",
    domain: "all"
  });
  const [appliedFilters, setAppliedFilters] = useState<FilterState>({
    fromDate: "",
    toDate: "",
    countryId: "all",
    branchId: "all",
    userName: "all",
    voucherType: "all",
    partySearch: "",
    currency: "all",
    domain: "all"
  });

  // Exchange Rates State
  const [ratesDraft, setRatesDraft] = useState({
    pkr: 278.50,
    aed: 3.6725,
    afn: 72.30,
    inr: 83.10,
    showUsd: "Yes"
  });
  const [ratesApplied, setRatesApplied] = useState({
    pkr: 278.50,
    aed: 3.6725,
    afn: 72.30,
    inr: 83.10,
    showUsd: "Yes"
  });

  const [printMode, setPrintMode] = useState(false);
  const [receiptPrintMode, setReceiptPrintMode] = useState(false);

  const isSuperAdminOrCountryAdmin = useMemo(() => {
    return Boolean(
      sessionInfo?.scopes?.isSuperAdmin ||
      sessionInfo?.roles?.some((r) => r === "country_admin" || r === "accountant")
    );
  }, [sessionInfo]);

  const canViewConversionColumns = useMemo(() => {
    const roles = (sessionInfo?.roles ?? []).map((role) => String(role).toLowerCase());
    return Boolean(sessionInfo?.scopes?.isSuperAdmin || roles.includes("super_admin"));
  }, [sessionInfo]);

  // Business/Shipping domain toggle: only meaningful for users who can actually see both
  // domains at once (Super Admin, or a "both"-domain / Branch Operations Admin assignment).
  // Single-domain users are already server-side restricted to their own domain, so a
  // client toggle would be a no-op for them.
  const showDomainFilter = useMemo(() => {
    return Boolean(sessionInfo?.scopes?.isSuperAdmin || sessionInfo?.scopes?.operationalDomains?.includes("both"));
  }, [sessionInfo]);

  async function loadReport(rangeFilters: FilterState = appliedFilters) {
    setRefreshing(true);
    try {
      const session = await fetchSessionInfo();
      setSessionInfo(session);

      const selectedCountryId = rangeFilters.countryId !== "all" ? rangeFilters.countryId : null;
      const selectedBranchId = rangeFilters.branchId !== "all" ? rangeFilters.branchId : null;
      const selectedIsCityBranch = selectedBranchId
        ? session.scopes.cityBranchIds.includes(selectedBranchId)
        : false;
      const selectedIsCountryBranch = selectedBranchId
        ? session.scopes.countryBranchIds.includes(selectedBranchId)
        : false;

      const response = await listRoznamchaEntries({
        countryId: selectedCountryId,
        countryBranchId: selectedIsCountryBranch ? selectedBranchId : null,
        cityBranchId: selectedIsCityBranch ? selectedBranchId : null,
        fromDate: rangeFilters.fromDate,
        toDate: rangeFilters.toDate,
        search: rangeFilters.partySearch,
        limit: 500,
        lang: effectiveLang
      });

      // The list payload already carries each entry's lines (one batched server query), so rows are built
      // from it directly. A per-entry detail call is only a fallback for an entry without embedded lines,
      // and runs with a small concurrency limit so a long list never exhausts the database pool.
      const detailed = await mapWithConcurrency(response.entries ?? [], 3, async (entry) => {
        const embedded = (entry as RoznamchaEntryRow & { roznamcha_lines?: RoznamchaLineRow[] }).roznamcha_lines;
        if (Array.isArray(embedded)) {
          if (embedded.length === 0) return [toBaseRow(entry, [])];
          return embedded.map((line) => lineToRow(entry, line, embedded));
        }
        try {
          const res = await getRoznamchaEntry(entry.id, effectiveLang);
          if (!res.header) return [];
          const entryLines = res.lines ?? [];
          if (entryLines.length === 0) return [toBaseRow(res.header, [])];
          return entryLines.map((line) => lineToRow(res.header!, line, entryLines));
        } catch {
          return [toBaseRow(entry, [])];
        }
      });

      const cleanRows = detailed.flat();
      setRows(cleanRows);
      setGeneratedAt(new Date().toISOString());

      if (entryIdParam) {
        const match = cleanRows.find((r) => r.id === entryIdParam);
        if (match) setSelectedId(match.id);
      } else if (cleanRows.length) {
        setSelectedId((current) => cleanRows.some((row) => row.id === current) ? current : cleanRows[0]!.id);
      }

    } catch (err) {
      console.error("Roznamcha report failed to load", err);
    } finally {
      setRefreshing(false);
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadReport();

    const handleSaved = () => {
      void loadReport();
    };
    const handleVisibilityRefresh = () => {
      if (document.visibilityState === "visible") void loadReport();
    };

    window.addEventListener("erp:posting-saved", handleSaved);
    window.addEventListener("erp:posting-deleted", handleSaved);
    window.addEventListener("focus", handleSaved);
    document.addEventListener("visibilitychange", handleVisibilityRefresh);
    return () => {
      window.removeEventListener("erp:posting-saved", handleSaved);
      window.removeEventListener("erp:posting-deleted", handleSaved);
      window.removeEventListener("focus", handleSaved);
      document.removeEventListener("visibilitychange", handleVisibilityRefresh);
    };
    // effectiveLang: re-fetch so narration/description re-resolve in the newly selected language.
  }, [effectiveLang]);

  const effectiveTypeFilter = useMemo<RoznamchaType>(() => {
    if (!sessionInfo) return typeFilter;
    if (sessionInfo.scopes?.isSuperAdmin) return typeFilter;

    // Country level user permissions
    const isCountryAdmin = sessionInfo.roles?.some((r) => r === "country_admin" || r === "country_user" || r === "main_branch_admin");
    if (isCountryAdmin) {
      if (typeFilter === "super_admin") return "country";
      return typeFilter;
    }

    // Branch level user permissions (city_branch_admin, cashier, accountant, etc.)
    return "branch";
  }, [sessionInfo, typeFilter]);

  const scopedRows = useMemo(() => {
    return rows.filter((row) => {
      if (effectiveTypeFilter === "super_admin") {
        return true;
      }
      if (effectiveTypeFilter === "country") {
        return row.type === "country" || row.type === "branch";
      }
      return row.type === "branch";
    });
  }, [rows, effectiveTypeFilter]);
  const visibleRows = useMemo(() => {
    return filterRows(scopedRows, appliedFilters, (currency) => {
      const cur = (currency || "").toUpperCase();
      if (cur === "PKR") return ratesApplied.pkr;
      if (cur === "AED") return ratesApplied.aed;
      if (cur === "AFN") return ratesApplied.afn;
      if (cur === "INR") return ratesApplied.inr;
      return 1.0;
    });
  }, [appliedFilters, scopedRows, ratesApplied]);

  const countryOptions = useMemo(() => buildCountryOptions(scopedRows), [scopedRows]);
  const branchOptions = useMemo(() => buildBranchOptions(scopedRows), [scopedRows]);
  const filteredBranchOptions = useMemo(() => {
    if (draftFilters.countryId === "all") return branchOptions;
    return branchOptions.filter((opt) => opt.countryId === draftFilters.countryId);
  }, [branchOptions, draftFilters.countryId]);
  const voucherTypeOptions = useMemo(() => buildVoucherTypeOptions(scopedRows), [scopedRows]);
  const currencyOptions = useMemo(() => buildCurrencyOptions(scopedRows), [scopedRows]);
  const selectedRow = useMemo(() => visibleRows.find((row) => row.id === selectedId) ?? visibleRows[0] ?? null, [selectedId, visibleRows]);
  const countryOverview = useMemo(() => countryStats(visibleRows), [visibleRows]);
  const branchSummaryRows = useMemo(() => branchStats(visibleRows), [visibleRows]);
  const branchGrandTotal = useMemo(() => {
    return branchSummaryRows.reduce(
      (total, row) => ({
        transactions: total.transactions + row.transactions,
        debit: total.debit + row.debit,
        credit: total.credit + row.credit,
        balance: total.balance + row.balance
      }),
      { transactions: 0, debit: 0, credit: 0, balance: 0 }
    );
  }, [branchSummaryRows]);

  const isFilteredToSingleCountry = appliedFilters.countryId !== "all";
  const targetCurrency = useMemo(() => {
    if (appliedFilters.currency !== "all") {
      return appliedFilters.currency.toUpperCase();
    }
    if (isFilteredToSingleCountry) {
      const matchedRow = visibleRows.find(r => r.countryId === appliedFilters.countryId);
      return matchedRow?.currency ?? "PKR";
    }
    return "USD";
  }, [visibleRows, appliedFilters, isFilteredToSingleCountry]);

  const totalDebitSum = useMemo(() => {
    if (appliedFilters.currency !== "all" || isFilteredToSingleCountry) {
      return visibleRows.reduce((sum, r) => sum + r.debit, 0);
    } else {
      return visibleRows.reduce((sum, r) => {
        const rowRate = getRowRate(r.currency);
        return sum + (r.debit > 0 ? r.debit / rowRate : 0);
      }, 0);
    }
  }, [visibleRows, appliedFilters, isFilteredToSingleCountry, ratesApplied]);

  const totalCreditSum = useMemo(() => {
    if (appliedFilters.currency !== "all" || isFilteredToSingleCountry) {
      return visibleRows.reduce((sum, r) => sum + r.credit, 0);
    } else {
      return visibleRows.reduce((sum, r) => {
        const rowRate = getRowRate(r.currency);
        return sum + (r.credit > 0 ? r.credit / rowRate : 0);
      }, 0);
    }
  }, [visibleRows, appliedFilters, isFilteredToSingleCountry, ratesApplied]);

  const branchesIncludedCount = useMemo(() => {
    const branches = new Set<string>();
    for (const r of visibleRows) {
      const key = r.cityBranchId ?? r.countryBranchId;
      if (key) branches.add(key);
    }
    return branches.size;
  }, [visibleRows]);

  // Client session & OS details
  const [clientSession, setClientSession] = useState({
    printDate: "",
    printTime: "",
    system: "Windows 11"
  });

  useEffect(() => {
    const now = new Date();
    const printDate = now.toISOString().slice(0, 10);
    const printTime = now.toTimeString().slice(0, 5);
    let system = "Windows 11";
    if (typeof window !== "undefined" && window.navigator) {
      const ua = window.navigator.userAgent.toLowerCase();
      if (ua.includes("mac")) system = "macOS";
      else if (ua.includes("linux")) system = "Linux";
      else if (ua.includes("android")) system = "Android";
      else if (ua.includes("iphone") || ua.includes("ipad")) system = "iOS";
      else if (ua.includes("win")) system = "Windows 11";
    }
    setClientSession({ printDate, printTime, system });
  }, []);

  const [portalNode, setPortalNode] = useState<HTMLElement | null>(null);
  const [titlePortalNode, setTitlePortalNode] = useState<HTMLElement | null>(null);
  useEffect(() => {
    setPortalNode(document.getElementById("erp-page-actions-slot"));
    setTitlePortalNode(document.getElementById("erp-page-title-slot"));
  }, []);

  useEffect(() => {
    if (!visibleRows.length) {
      if (selectedId) setSelectedId("");
      return;
    }
    if (!visibleRows.some((row) => row.id === selectedId)) {
      setSelectedId(visibleRows[0]!.id);
    }
  }, [selectedId, visibleRows]);

  function applyFilters() {
    const nextFilters = { ...draftFilters };
    setAppliedFilters(nextFilters);
    setRatesApplied({ ...ratesDraft });
    void loadReport(nextFilters);
  }

  function resetFilters() {
    const reset = {
      fromDate: monthStartIso(),
      toDate: todayIso(),
      countryId: sessionInfo?.scopes.isSuperAdmin ? "all" : sessionInfo?.scopes.countryIds[0] ?? "all",
      branchId: sessionInfo?.scopes.isSuperAdmin
        ? "all"
        : sessionInfo?.scopes.cityBranchIds[0] ?? sessionInfo?.scopes.countryBranchIds[0] ?? "all",
      voucherType: "all",
      userName: "all",
      partySearch: "",
      currency: "all",
      domain: "all"
    };
    setDraftFilters(reset);
    setAppliedFilters(reset);
    void loadReport(reset);

    const ratesReset = {
      pkr: 278.50,
      aed: 3.6725,
      afn: 72.30,
      inr: 83.10,
      showUsd: "No"
    };
    setRatesDraft(ratesReset);
    setRatesApplied(ratesReset);
  }

  const getHeaderAlignment = (label: string) => {
    if (["Date", "Voucher Type", "Voucher No"].includes(label)) {
      return "text-center font-bold";
    }
    if (["Branch Name", "Account / Party", "Details / Narration"].includes(label)) {
      return "text-left font-bold";
    }
    return "text-right font-bold";
  };

  function exportCsv() {
    const headerRow = [
      "Date",
      "Country",
      "Branch Name",
      "Voucher Type",
      "Voucher No",
      "Account No",
      "Party Name",
      "Narration",
      "Currency",
      "Debit",
      "Credit",
      "Remaining Balance",
      "USD Rate",
      "Debit USD",
      "Credit USD",
      "Balance USD"
    ];

    const rowsCsv = [
      headerRow,
      ...visibleRows.map((row) => {
        const rowRate = getRowRate(row.currency);
        return [
          row.entryDate,
          row.countryName,
          row.cityBranchId ? row.cityBranchName : row.countryBranchName,
          row.typeLabel,
          row.voucherNo,
          row.accountCode,
          row.partyName,
          row.narration,
          row.currency,
          fmtNumber(row.debit),
          fmtNumber(row.credit),
          fmtNumber(row.remainingBalance ?? row.debit - row.credit),
          fmtRate(rowRate),
          fmtNumber(row.debit / rowRate),
          fmtNumber(row.credit / rowRate),
          fmtNumber((row.remainingBalance ?? 0) / rowRate)
        ];
      })
    ];

    const csv = rowsCsv
      .map((row) => row.map((value) => csvEscape(String(value ?? ""))).join(","))
      .join("\n");

    downloadTextFile(`super-admin-roznamcha_${new Date().toISOString().slice(0, 10)}.csv`, csv, "text/csv");
  }

  function getRowRate(currency: string) {
    const cur = (currency || "").toUpperCase();
    if (cur === "PKR") return ratesApplied.pkr;
    if (cur === "AED") return ratesApplied.aed;
    if (cur === "AFN") return ratesApplied.afn;
    if (cur === "INR") return ratesApplied.inr;
    return 1.0;
  }

  function buildSelectedRows(mode: "voucher" | "journal", row: SuperAdminRoznamchaRow | null = null) {
    const targetRow = row || selectedRow;
    if (!targetRow) return [];
    const rowRate = getRowRate(targetRow.currency);
    const rowsForPrint: { label: string; value: string }[] = [
      { label: th("Voucher Type"), value: targetRow.typeLabel },
      { label: th("Date"), value: targetRow.entryDate },
      { label: th("Country"), value: targetRow.countryName },
      { label: th("Branch"), value: targetRow.cityBranchId ? targetRow.cityBranchName : targetRow.countryBranchName },
      { label: th("Voucher No"), value: targetRow.voucherNo },
      { label: th("Journal No"), value: targetRow.journalNo },
      { label: th("Account / Party"), value: targetRow.accountParty },
      { label: th("Narration"), value: targetRow.narration },
      { label: th("Currency"), value: targetRow.currency },
      { label: th("Debit"), value: fmtNumber(targetRow.debit) },
      { label: th("Credit"), value: fmtNumber(targetRow.credit) },
      { label: th("Remaining Balance"), value: fmtNumber(targetRow.remainingBalance ?? 0) },
      { label: th("USD Rate"), value: fmtRate(rowRate) },
      { label: th("Debit USD"), value: fmtNumber(targetRow.debit / rowRate) },
      { label: th("Credit USD"), value: fmtNumber(targetRow.credit / rowRate) },
      { label: th("Balance USD"), value: fmtNumber((targetRow.remainingBalance ?? 0) / rowRate) },
      { label: th("Status"), value: targetRow.status }
    ];

    const maxLines = mode === "journal" ? 12 : 6;
    (targetRow.lines || []).slice(0, maxLines).forEach((line, index) => {
      const lineRate = getRowRate(line.currency);
      rowsForPrint.push({
        label: `Line ${index + 1}`,
        value: [
          line.payment_entry_type,
          line.ledgers ? `${line.ledgers.code} - ${line.ledgers.name}` : "",
          line.accounts ? `${line.accounts.code} - ${line.accounts.name}` : "",
          line.description,
          `Dr ${fmtNumber(line.debit)}`,
          `Cr ${fmtNumber(line.credit)}`,
          line.currency,
          `USD ${fmtNumber(line.debit > 0 ? line.debit / lineRate : line.credit > 0 ? line.credit / lineRate : 0)}`
        ]
          .filter(Boolean)
          .join("  |  ")
      });
    });

    return rowsForPrint;
  }

  // Journal register print on the shared standard (replaces the in-page ProfessionalReportViewer).
  async function printRoznamchaJournal() {
    const country = appliedFilters.countryId === "all" ? "" : (countryOptions.find((o) => o.value === appliedFilters.countryId)?.label || "");
    const branch = appliedFilters.branchId === "all" ? "" : (branchOptions.find((o) => o.value === appliedFilters.branchId)?.label || "");
    const currencies = new Set(visibleRows.map((r) => r.currency || r.countryCurrency || ""));
    const single = currencies.size === 1;
    const period = `${appliedFilters.fromDate || "…"} → ${appliedFilters.toDate || "…"}`;
    await openScopedGenericReport({
      title: `${pageTitle}`,
      lang: effectiveLang,
      orientation: "landscape",
      countryId: appliedFilters.countryId === "all" ? null : appliedFilters.countryId,
      countryName: country || null,
      branchName: branch || null,
      reportPeriod: period,
      filters: [
        { label: pl("Period"), value: period },
        ...(country ? [{ label: pl("Country"), value: country }] : []),
        ...(branch ? [{ label: pl("Branch"), value: branch }] : []),
      ],
      columns: [
        { key: "entryDate", label: pl("Date"), format: "date", align: "center" },
        { key: "voucherNo", label: pl("Voucher No"), align: "center" },
        { key: "countryName", label: pl("Country") },
        { key: "branchName", label: pl("Branch") },
        { key: "party", label: pl("Account / Party") },
        { key: "narration", label: pl("Narration") },
        { key: "currency", label: pl("Currency"), align: "center" },
        { key: "debit", label: pl("Debit"), format: "number", align: "right" },
        { key: "credit", label: pl("Credit"), format: "number", align: "right" },
        { key: "status", label: pl("Status"), format: "status", align: "center" },
      ],
      rows: visibleRows.map((r) => ({
        entryDate: r.entryDate,
        voucherNo: r.voucherNo || r.journalNo || "",
        countryName: r.countryName || "",
        branchName: r.cityBranchName || r.countryBranchName || "",
        party: `${r.accountNo ? r.accountNo + " - " : ""}${r.partyName || ""}`,
        narration: r.narration || "",
        currency: r.currency || r.countryCurrency || "",
        debit: Number(r.debit) || 0,
        credit: Number(r.credit) || 0,
        status: r.status || "",
      })),
      totalsRow: single ? { debit: totalDebitSum, credit: totalCreditSum } : undefined,
    });
  }

  useEffect(() => {
    if (!printMode) return;
    setPrintMode(false);
    void printRoznamchaJournal();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [printMode]);

  function openSelectedReport(autoPrint: boolean, mode: "voucher" | "journal", row: SuperAdminRoznamchaRow | null = null) {
    const targetRow = row || selectedRow;
    if (!targetRow) return;
    if (mode === "voucher") {
      // Preserve the entry's EXACT DR/CR split pattern: 1 DR vs many CR, 1 CR vs many DR, or flat journal - mirror the entry's own lines verbatim.
      const entry: any = (targetRow.sourceEntry as any) || {};
      const lines: any[] = (targetRow.lines || []) as any[];
      // A cash entry is stored with one line, so its voucher prints one side; a posting with two stored legs prints both.
      const { drLines, crLines } = voucherLegsFromLines(lines);
      const chequeType = String(entry.payment_methods?.name || entry.payment_method || entry.voucher_type || "").toLowerCase();
      const isCheque = /cheque|check/.test(chequeType) || Boolean(entry.cheque_no);
      openRoznamchaVoucherPrintReport({
        data: {
          receiptNo: targetRow.voucherNo || "-",
          date: targetRow.entryDate || new Date().toISOString(),
          accountNo: targetRow.accountNo || "-",
          accountName: targetRow.partyName || targetRow.voucherNo || "-",
          paidBy: targetRow.partyName || targetRow.voucherNo || "-",
          amount: targetRow.debit > 0 ? targetRow.debit : targetRow.credit > 0 ? targetRow.credit : 0,
          currency: targetRow.countryCurrency || "",
          narration: targetRow.narration || "",
          type: targetRow.debit > 0 ? "payment" : "receipt",
          branchName: targetRow.cityBranchName || targetRow.countryBranchName || "",
          countryName: targetRow.countryName || "",
          createdByName: (targetRow.sourceEntry as any)?.createdBy || "",
          drLines,
          crLines,
          drAccountCode: drLines[0]?.code ?? null,
          drAccountName: drLines[0]?.name ?? null,
          crAccountCode: crLines[0]?.code ?? null,
          crAccountName: crLines[0]?.name ?? null,
          chequeNo: entry.cheque_no || entry.cheque_number || null,
          chequeDate: entry.cheque_date || null,
          // a payment METHOD ("Cash", "Bank Transfer") is not a bank: only a real bank name is printed as Bank Name
          bankName: entry.bank_name || entry.bank?.name || null,
          bankBranchName: entry.bank_branch_name || entry.bank?.branch_name || null,
          referenceNo: entry.reference_no || null,
          // the entry's own payment method ticks its box on the voucher; nothing is guessed when it is absent
          paymentMethodName: entry.payment_methods?.name || entry.payment_method || null,
          chequeStatus: isCheque ? (targetRow.debit > 0 ? "issued" : "received") : null,
        },
        companyInfo: {
          branch: targetRow.cityBranchName || targetRow.countryBranchName || "",
          printedBy: ""
        },
        lang,
        autoPrint,
      });
      return;
    }

    openA4ReportWindow({
      title: `${pageTitle} Journal`,
      subtitle: `${targetRow.voucherNo} - ${targetRow.entryDate} - ${targetRow.countryName}`,
      rows: buildSelectedRows(mode, targetRow),
      autoPrint,
      lang
    });
  }

  function openSelectedLedger() {
    if (!selectedRow?.primaryLedgerId) return;
    router.push(`/dashboard/ledger/general-report?ledgerId=${encodeURIComponent(selectedRow.primaryLedgerId)}`);
  }

  function openSelectedAccount() {
    if (!selectedRow?.primaryAccountId) return;
    router.push(`/dashboard/new-entry/accounts/general-report?accountId=${encodeURIComponent(selectedRow.primaryAccountId)}`);
  }

  function openSelectedEntry() {
    const el = document.getElementById("super-admin-roznamcha-table");
    el?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function changeReportScope(nextType: RoznamchaType) {
    if (onTypeFilterChange) {
      onTypeFilterChange(nextType);
    } else {
      if (nextType === "super_admin") {
        router.push("/dashboard/roznamcha/super-admin");
      } else if (nextType === "country") {
        router.push("/dashboard/roznamcha/country");
      } else if (nextType === "branch") {
        router.push("/dashboard/roznamcha/branch");
      }
    }
    setMenuOpen(false);
  }

  function expandView() {
    setMenuOpen(false);
    document.getElementById("super-admin-roznamcha-table")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function openFullScreen() {
    setMenuOpen(false);
    if (!document.fullscreenElement) {
      void document.documentElement.requestFullscreen?.();
    }
  }

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setMenuOpen(false);
        setReportRibbonOpen(false);
        setRowMenuOpenId(null);
        setDateOpen(false);
        setExchangeOpen(false);
        setFiltersOpen(false);
      }
    }
    function onMouseDown(e: MouseEvent) {
      const el = document.getElementById("roznamcha-actions-menu");
      if (el && !el.contains(e.target as Node)) setMenuOpen(false);

      const ribbonEl = document.getElementById("report-ribbon-menu-container");
      if (ribbonEl && !ribbonEl.contains(e.target as Node)) setReportRibbonOpen(false);

      const target = e.target as HTMLElement;
      if (!target.closest(".row-action-menu-relative")) {
        setRowMenuOpenId(null);
      }

      if (dateRef.current && !dateRef.current.contains(e.target as Node)) {
        setDateOpen(false);
      }
      if (exchangeRef.current && !exchangeRef.current.contains(e.target as Node)) {
        setExchangeOpen(false);
      }
      if (filtersRef.current && !filtersRef.current.contains(e.target as Node)) {
        setFiltersOpen(false);
      }
    }
    if (menuOpen || reportRibbonOpen || rowMenuOpenId || dateOpen || exchangeOpen || filtersOpen) {
      document.addEventListener("keydown", onKeyDown);
      document.addEventListener("mousedown", onMouseDown);
      return () => {
        document.removeEventListener("keydown", onKeyDown);
        document.removeEventListener("mousedown", onMouseDown);
      };
    }
  }, [menuOpen, reportRibbonOpen, rowMenuOpenId, dateOpen, exchangeOpen, filtersOpen, dateRef, exchangeRef, filtersRef]);

  const selectedCountryLabel = appliedFilters.countryId === "all"
    ? "All"
    : countryOptions.find((option) => option.value === appliedFilters.countryId)?.label ?? "All";
  const selectedBranchLabel = appliedFilters.branchId === "all"
    ? "All"
    : branchOptions.find((option) => option.value === appliedFilters.branchId)?.label ?? "All";
  const reportDisplayTitle =
    effectiveTypeFilter === "branch"
      ? "Branch Journal Report"
      : effectiveTypeFilter === "country"
        ? "Country Roznamcha Report"
        : "Super Admin Roznamcha Report";

  const entryScopeTitle =
    effectiveTypeFilter === "super_admin"
      ? "Roznamcha Entries (Super Admin)"
      : effectiveTypeFilter === "country"
        ? "Roznamcha Entries (Country)"
        : "Branch Journal Entries";

  const showUsd = canViewConversionColumns && ratesApplied.showUsd === "Yes";

  const pakVal = rows.filter(r => (r.countryName || "").toLowerCase() === "pakistan").reduce((sum, r) => sum + r.debit - r.credit, 0);
  const uaeVal = rows.filter(r => (r.countryName || "").toLowerCase() === "uae").reduce((sum, r) => sum + r.debit - r.credit, 0);
  const afgVal = rows.filter(r => (r.countryName || "").toLowerCase() === "afghanistan").reduce((sum, r) => sum + r.debit - r.credit, 0);

  const pakStr = formatCompact(Math.abs(pakVal));
  const uaeStr = formatCompact(Math.abs(uaeVal));
  const afgStr = formatCompact(Math.abs(afgVal));

  const filtersContent = (
        <div className="flex flex-wrap items-center gap-1.5 ml-2 border-l pl-2 border-slate-200 dark:border-slate-800">
          {/* 1. Universal date-range picker */}
          <div className="w-56">
            <ErpDatePicker
              mode="range"
              lang={effectiveLang}
              size="sm"
              value={{ from: appliedFilters.fromDate || null, to: appliedFilters.toDate || null }}
              onApply={(v) => {
                const next = {
                  ...draftFilters,
                  fromDate: v.from ?? monthStartIso(),
                  toDate: v.to ?? todayIso(),
                };
                setDraftFilters(next);
                setAppliedFilters(next);
                void loadReport(next);
              }}
            />
          </div>

          <div className="relative" ref={(el) => { filtersRef.current = el; }}>
            <button
              type="button"
              onClick={() => setFiltersOpen(!filtersOpen)}
              className="h-7 rounded-md border border-slate-200 bg-white px-3 text-[11px] font-bold text-slate-700 shadow-sm flex items-center gap-2 hover:bg-slate-50 outline-none"
            >
              <Filter className="h-3 w-3" />
              <span>{th("Filters")}</span>
            </button>
            {filtersOpen && (
              <div className="absolute right-0 mt-1 w-64 rounded-xl bg-white border border-slate-200 shadow-2xl z-[80] p-4 space-y-3 text-left">
                <div className="space-y-1">
                  <Label className="text-[11px] text-slate-500 font-bold">{th("Country")}</Label>
                  <SearchSelect
                    label=""
                    value={draftFilters.countryId}
                    placeholder={th("All Countries")}
                    options={[{ value: "all", label: th("All Countries") }, ...countryOptions]}
                    disabled={loading || !sessionInfo?.scopes.isSuperAdmin}
                    onValueChange={(val) => {
                      setDraftFilters((cur) => ({ ...cur, countryId: val, branchId: "all" }));
                      setAppliedFilters((cur) => ({ ...cur, countryId: val, branchId: "all" }));
                    }}
                    triggerClassName="h-8 rounded-md border border-slate-200 bg-white px-2 text-[11px] font-semibold text-slate-700 outline-none w-full"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] text-slate-500 font-bold">{th("Branch")}</Label>
                  <SearchSelect
                    label=""
                    value={draftFilters.branchId}
                    placeholder={th("All Branches")}
                    options={[{ value: "all", label: th("All Branches") }, ...filteredBranchOptions]}
                    disabled={loading}
                    onValueChange={(val) => {
                      setDraftFilters((cur) => ({ ...cur, branchId: val }));
                      setAppliedFilters((cur) => ({ ...cur, branchId: val }));
                    }}
                    triggerClassName="h-8 rounded-md border border-slate-200 bg-white px-2 text-[11px] font-semibold text-slate-700 outline-none w-full"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] text-slate-500 font-bold">{th("Voucher Type")}</Label>
                  <SearchSelect
                    label=""
                    value={draftFilters.voucherType}
                    placeholder={th("All Vouchers")}
                    options={[{ value: "all", label: th("All Vouchers") }, ...voucherTypeOptions]}
                    disabled={loading}
                    onValueChange={(val) => {
                      setDraftFilters((cur) => ({ ...cur, voucherType: val }));
                      setAppliedFilters((cur) => ({ ...cur, voucherType: val }));
                    }}
                    triggerClassName="h-8 rounded-md border border-slate-200 bg-white px-2 text-[11px] font-semibold text-slate-700 outline-none w-full"
                  />
                </div>
                {showDomainFilter && (
                  <div className="space-y-1">
                    <Label className="text-[11px] text-slate-500 font-bold">{th("Domain")}</Label>
                    <SearchSelect
                      label=""
                      value={draftFilters.domain}
                      placeholder={th("All Domains")}
                      options={[
                        { value: "all", label: th("All Domains") },
                        { value: "business", label: th("Business") },
                        { value: "shipping", label: th("Shipping") }
                      ]}
                      disabled={loading}
                      onValueChange={(val) => {
                        setDraftFilters((cur) => ({ ...cur, domain: val }));
                        setAppliedFilters((cur) => ({ ...cur, domain: val }));
                      }}
                      triggerClassName="h-8 rounded-md border border-slate-200 bg-white px-2 text-[11px] font-semibold text-slate-700 outline-none w-full"
                    />
                  </div>
                )}
                <div className="space-y-1">
                  <Label className="text-[11px] text-slate-500 font-bold">{th("Account / Party")}</Label>
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-2 top-1/2 h-3 w-3 -translate-y-1/2 text-slate-400" />
                    <Input
                      className="h-8 pl-7 text-[11px] rounded-md border-slate-200 bg-white w-full"
                      value={draftFilters.partySearch}
                      onChange={(e) => {
                        const val = e.target.value;
                        setDraftFilters((cur) => ({ ...cur, partySearch: val }));
                        setAppliedFilters((cur) => ({ ...cur, partySearch: val }));
                      }}
                      placeholder={th("Search name / A/C")}
                    />
                  </div>
                </div>
                <div className="flex gap-2 pt-2 border-t border-slate-100">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 text-[11px] font-bold rounded-lg flex-1 border-slate-200 text-slate-700 bg-white hover:bg-slate-50"
                    onClick={() => {
                      resetFilters();
                      setFiltersOpen(false);
                    }}
                  >
                    {th("Reset All")}
                  </Button>
                </div>
              </div>
            )}
          </div>

          {/* Exchange Rates Dropdown Popover */}
          <div className="relative" ref={(el) => { exchangeRef.current = el; }}>
            <button
              type="button"
              onClick={() => setExchangeOpen(!exchangeOpen)}
              className="h-7 rounded-md border border-slate-200 bg-white px-2 text-[11px] font-bold text-blue-600 shadow-sm flex items-center gap-1 hover:bg-slate-50 outline-none"
            >
              <span>{th("Rates")}</span>
            </button>
            {exchangeOpen && (
              <div className="absolute right-0 mt-1 w-64 rounded-xl bg-white border border-slate-200 shadow-2xl z-[80] p-3 space-y-3 text-left">
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <Label className="text-[11px] text-slate-500 font-bold">{th("PKR / 1 USD")}</Label>
                    <Input
                      type="number"
                      step="0.01"
                      className="h-8 text-xs font-mono rounded-lg border-slate-200"
                      value={ratesDraft.pkr}
                      onChange={(e) => setRatesDraft((cur) => ({ ...cur, pkr: parseFloat(e.target.value) || 0 }))}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px] text-slate-500 font-bold">{th("AED / 1 USD")}</Label>
                    <Input
                      type="number"
                      step="0.0001"
                      className="h-8 text-xs font-mono rounded-lg border-slate-200"
                      value={ratesDraft.aed}
                      onChange={(e) => setRatesDraft((cur) => ({ ...cur, aed: parseFloat(e.target.value) || 0 }))}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px] text-slate-500 font-bold">{th("AFN / 1 USD")}</Label>
                    <Input
                      type="number"
                      step="0.01"
                      className="h-8 text-xs font-mono rounded-lg border-slate-200"
                      value={ratesDraft.afn}
                      onChange={(e) => setRatesDraft((cur) => ({ ...cur, afn: parseFloat(e.target.value) || 0 }))}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px] text-slate-500 font-bold">{th("INR / 1 USD")}</Label>
                    <Input
                      type="number"
                      step="0.01"
                      className="h-8 text-xs font-mono rounded-lg border-slate-200"
                      value={ratesDraft.inr}
                      onChange={(e) => setRatesDraft((cur) => ({ ...cur, inr: parseFloat(e.target.value) || 0 }))}
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <Label className="text-[11px] text-slate-500 font-bold">{th("Show USD Columns")}</Label>
                  <select
                    value={ratesDraft.showUsd}
                    onChange={(e) => setRatesDraft((cur) => ({ ...cur, showUsd: e.target.value }))}
                    className="flex h-8 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs outline-none focus:border-blue-500 font-semibold text-slate-800"
                  >
                    <option value="Yes">Yes</option>
                    <option value="No">No</option>
                  </select>
                </div>

                <div className="flex gap-2 pt-2 border-t border-slate-100">
                  <Button
                    type="button"
                    size="sm"
                    className="h-7 text-[11px] bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-lg flex-1"
                    onClick={() => {
                      applyFilters();
                      setExchangeOpen(false);
                    }}
                  >
                    {th("Apply")}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 text-[11px] font-bold rounded-lg flex-1 border-slate-200 text-slate-700 bg-white hover:bg-slate-50"
                    onClick={() => {
                      resetFilters();
                      setExchangeOpen(false);
                    }}
                  >
                    {th("Reset")}
                  </Button>
                </div>
              </div>
            )}
          </div>

          {/* 8. Action Menu Dropdown */}
          <div id="roznamcha-actions-menu" className="relative">
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="h-7 w-7 rounded-md bg-white border-slate-200 hover:bg-slate-50 shadow-sm flex items-center justify-center p-0"
              aria-label={th("Report actions")}
              onClick={() => setMenuOpen((v) => !v)}
            >
              <MoreVertical className="h-3 w-3" aria-hidden />
            </Button>
            {menuOpen ? (
              <div className="absolute right-0 top-full z-[60] mt-1 w-64 overflow-hidden rounded-xl border border-slate-200 bg-white py-1 shadow-xl text-left">
                {onTypeFilterChange ? (
                  <>
                    {sessionInfo?.scopes?.isSuperAdmin && (
                      <MenuAction icon={<Eye className="h-4 w-4" />} label={th("Super Admin View")} active={effectiveTypeFilter === "super_admin"} onClick={() => changeReportScope("super_admin")} />
                    )}
                    {(sessionInfo?.scopes?.isSuperAdmin || sessionInfo?.roles?.some(r => ["country_admin", "country_user", "main_branch_admin"].includes(r))) && (
                      <MenuAction icon={<Eye className="h-4 w-4" />} label={th("Country Admin View")} active={effectiveTypeFilter === "country"} onClick={() => changeReportScope("country")} />
                    )}
                    <MenuAction icon={<Eye className="h-4 w-4" />} label={th("City Admin View")} active={effectiveTypeFilter === "branch"} onClick={() => changeReportScope("branch")} />
                    <MenuDivider />
                  </>
                ) : null}
                <MenuAction icon={<Maximize2 className="h-4 w-4" />} label={th("Expand View")} onClick={expandView} />
                <MenuAction icon={<Maximize2 className="h-4 w-4" />} label={th("Full Screen")} onClick={openFullScreen} />
                <MenuAction icon={<RefreshCcw className={cn("h-4 w-4", refreshing ? "animate-spin" : "")} />} label={refreshing ? th("Refreshing") : th("Refresh")} onClick={() => void loadReport()} />
                <MenuDivider />
                <MenuAction icon={<PdfActionIcon className="h-4 w-4" />} label={th("Export PDF")} onClick={() => openSelectedReport(false, "journal")} />
                <MenuAction icon={<Printer className="h-4 w-4" />} label={th("Print Report Preview")} onClick={() => setPrintMode(true)} />
                <MenuAction icon={<DownloadActionIcon className="h-4 w-4" />} label={th("Excel Export")} onClick={exportCsv} />
                <MenuDivider />
                <MenuAction icon={<Eye className="h-4 w-4" />} label={th("View Voucher")} onClick={() => openSelectedReport(false, "voucher")} />
                <MenuAction icon={<BookOpen className="h-4 w-4" />} label={th("Open Ledger")} onClick={openSelectedLedger} />
                <MenuAction icon={<FileText className="h-4 w-4" />} label={th("View Journal")} onClick={() => openSelectedReport(true, "journal")} />
                <MenuAction icon={<Link2 className="h-4 w-4" />} label={th("Open Roznamcha Entry")} onClick={openSelectedEntry} />
                <MenuAction icon={<Search className="h-4 w-4" />} label={th("View Account")} onClick={openSelectedAccount} />
              </div>
            ) : null}
          </div>
        </div>
  );

  const titleContent = (
    <div className="flex items-center gap-2">
      <h1 className="text-xs font-black text-slate-900 dark:text-slate-100 uppercase tracking-wider">
        {reportDisplayTitle}
      </h1>
      <span className="text-[11px] text-slate-400">-</span>
      <span className="hidden lg:block text-[11px] text-slate-500 font-semibold truncate max-w-[400px]">
        {effectiveTypeFilter === "super_admin"
          ? "Daily journal details - USD rate used in table columns only (not in summary)"
          : effectiveTypeFilter === "country"
            ? "Country wise daily Roznamcha details with account, branch, debit and credit activity."
            : "Branch wise daily Roznamcha details with account, debit and credit activity."}
      </span>
    </div>
  );

  return (
    <div className="w-full max-w-none space-y-5 bg-[#f8fafc] px-4 py-4 text-[13px] md:px-6 xl:px-8">
      {portalNode ? createPortal(
        <div className="filters-portal-container flex items-center gap-2">
          {filtersContent}
        </div>
      , portalNode) : null}
      {titlePortalNode ? createPortal(titleContent, titlePortalNode) : null}

      <style>{`
        .erp-page-actions-container > button,
        .erp-page-actions-container > div > button:not(.filters-portal-container button) {
          display: none !important;
        }
      `}</style>

      {effectiveTypeFilter === "branch" ? (
        <BranchJournalGeneralStyleSummary
          rows={visibleRows}
          viewerName={sessionInfo?.user?.fullName || "Branch Admin"}
          generatedAt={new Date().toISOString()}
          selectedCountryLabel={selectedCountryLabel}
          selectedBranchLabel={selectedBranchLabel}
          totalDebit={totalDebitSum}
          totalCredit={totalCreditSum}
          onPrint={() => setPrintMode(true)}
          onPdf={() => openSelectedReport(false, "journal")}
          onRefresh={() => void loadReport()}
        />
      ) : (
        <SuperAdminRoznamchaSummary
          rows={visibleRows}
          ratesApplied={ratesApplied}
          session={sessionInfo}
          typeFilter={effectiveTypeFilter}
        />
      )}

      {(() => {
        const columns: ReportColumn<SuperAdminRoznamchaRow>[] = [
          { key: "entryDate", header: th("Date"), width: "85px", align: "center", render: (r) => (
            <span className="font-semibold text-slate-800 dark:text-slate-200 whitespace-nowrap">
              {r.entryDate ? String(r.entryDate).slice(0, 10) : "-"}
            </span>
          ) },
          { key: "journalSerial", header: th("RZ No."), width: "100px", align: "left", render: (r) => {
            const rzNo = r.sourceReferenceNo ? (r.sourceReferenceNo.startsWith("RZ-") ? r.sourceReferenceNo : `RZ-${r.sourceReferenceNo.slice(-6)}`) : (r.debit > 0 ? `DR-${r.id.slice(0, 6).toUpperCase()}` : `CR-${r.id.slice(0, 6).toUpperCase()}`);
            return (
              <span className="font-mono font-bold text-blue-700 dark:text-blue-400 whitespace-nowrap" title={r.id}>
                {rzNo}
              </span>
            );
          } },
          { key: "accountCodeName", header: th("Account Name"), render: (r) => (
            <span className="font-bold text-slate-900 dark:text-slate-100 line-clamp-2">
              {r.partyName || r.paymentAccountName || "—"}
            </span>
          ) },
          { key: "accountNo", header: th("Account No."), width: "110px", render: (r) => (
            <span className="font-mono font-semibold text-slate-700 dark:text-slate-300 whitespace-nowrap">
              {r.accountCode || r.accountNo || "—"}
            </span>
          ) },
          { key: "narration", header: th("Details"), render: (r) => (
            <span title={r.narration} className="line-clamp-2 leading-tight text-slate-600 dark:text-slate-400">
              {r.narration || "—"}
            </span>
          ) },
          { key: "debit", header: th("Debit"), align: "right", width: "95px", render: (r) => (
            r.debit > 0 ? (
              <span className="font-black text-rose-700 dark:text-rose-400 font-mono whitespace-nowrap">
                {fmtNumber(r.debit)}
              </span>
            ) : <span className="text-slate-300 dark:text-slate-700">—</span>
          ) },
          { key: "credit", header: th("Credit"), align: "right", width: "95px", render: (r) => (
            r.credit > 0 ? (
              <span className="font-black text-emerald-700 dark:text-emerald-400 font-mono whitespace-nowrap">
                {fmtNumber(r.credit)}
              </span>
            ) : <span className="text-slate-300 dark:text-slate-700">—</span>
          ) },
          { key: "countryCurrency", header: th("Currency"), align: "center", width: "65px", render: (r) => (
            <span className="font-bold text-slate-700 dark:text-slate-300 text-xs">
              <CurrencyName code={r.countryCurrency || "AED"} />
            </span>
          ) },
          { key: "usdRate", header: th("Exchange Rate"), align: "center", width: "100px", render: (r: SuperAdminRoznamchaRow) => (
            r.rawUsdRate == null ? (
              <span className="text-amber-600 dark:text-amber-400 font-semibold text-[11px] whitespace-nowrap">
                {th("Rate Missing")}
              </span>
            ) : (
              <span className="font-mono font-bold text-blue-700 dark:text-blue-400 text-xs whitespace-nowrap">
                {fmtRate(r.rawUsdRate)}
              </span>
            )
          ) },
          { key: "finalAmount", header: th("USD Equivalent"), align: "right", width: "110px", render: (r: SuperAdminRoznamchaRow) => {
            if (r.rawUsdRate == null) {
              return <span className="text-amber-600 dark:text-amber-400 font-semibold text-[11px] whitespace-nowrap">{th("Rate Missing")}</span>;
            }
            const usdVal = r.debit > 0 ? r.debitUsd : r.creditUsd;
            return (
              <span className={cn(
                "font-mono font-bold text-xs whitespace-nowrap",
                r.credit > 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"
              )}>
                ${fmtNumber(usdVal)}
              </span>
            );
          } }
        ];

        return (
          <div className="mt-4 rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-950">
            <div className="border-b bg-slate-50/80 px-4 py-3 dark:bg-slate-900/50 flex justify-between items-center">
              <div>
                <h3 className="text-sm font-black text-slate-950 dark:text-slate-100">
                  {reportDisplayTitle}
                </h3>
                <p className="text-[11px] font-semibold text-slate-500">{th("Detailed roznamcha transactions matching your filters")}</p>
              </div>
              <div className="flex items-center gap-4">
                <div className="text-xs text-muted-foreground dark:text-slate-500">
                  {th("Rows")}: <b className="text-foreground dark:text-slate-200">{visibleRows.length}</b>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="gap-2 bg-blue-50 text-blue-700 border-blue-200 hover:bg-blue-100 hover:text-blue-800 dark:bg-blue-900/20 dark:border-blue-800/50 dark:text-blue-300 dark:hover:bg-blue-900/40"
                  onClick={() => setPrintMode(true)}
                  data-testid="print-action"
                >
                  <Printer className="h-4 w-4" />
                  {th("Print Preview")}
                </Button>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1400px] border-collapse text-xs">
                <thead className="sticky top-0 z-10 bg-[#071327] text-white">
                  <tr className="whitespace-nowrap text-left">
                    {columns.map((c) => (
                      <Th key={c.key} className={cn("border border-slate-200 px-3 py-2.5 font-black dark:border-slate-800", c.align === "right" ? "text-right" : c.align === "center" ? "text-center" : "")} style={{ width: c.width }}>
                        {th(c.header)}
                      </Th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {visibleRows.length ? visibleRows.map((row, idx) => (
                    <tr
                      key={row.id + idx}
                      className={cn("hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer", idx % 2 === 0 ? "bg-white dark:bg-slate-950" : "bg-slate-50/50 dark:bg-slate-900/30")}
                      onClick={() => {
                        setSelectedId(row.id);
                        setActiveDrawerEntry(row);
                      }}
                    >
                      {columns.map((c, cIdx) => (
                        <td key={cIdx} className={cn("border border-slate-200 px-3 py-2.5 font-medium text-slate-700 dark:border-slate-800 dark:text-slate-300", c.align === "right" ? "text-right" : c.align === "center" ? "text-center" : "")}>
                          {c.render ? c.render(row, idx) : (row as any)[c.key]}
                        </td>
                      ))}
                    </tr>
                  )) : (
                    <tr>
                      <td colSpan={columns.length} className="border border-slate-200 px-3 py-8 text-center text-sm font-semibold text-slate-400 dark:border-slate-800">
                        {th("No entries found matching filters.")}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <div className="border-t bg-slate-50/80 px-4 py-3 dark:border-slate-800 dark:bg-slate-900/50 flex justify-between items-center text-xs text-slate-500">
              <span>Showing {visibleRows.length} entries</span>
            </div>
          </div>
        );
      })()}


      <DetailDrawer
        isOpen={activeDrawerEntry !== null}
        onClose={() => {
          setActiveDrawerEntry(null);
        }}
        title={`Voucher: ${activeDrawerEntry?.voucherNo || "Details"}`}
        subtitle={`Roznamcha entry - Date: ${activeDrawerEntry?.entryDate || "-"}`}
        actions={
          <div className="flex items-center gap-2">
            {(activeDrawerEntry?.typeLabel === "cash_payment" || activeDrawerEntry?.typeLabel === "cash_receipt" || (activeDrawerEntry?.sourceEntry?.type as string) === "cash_payment" || (activeDrawerEntry?.sourceEntry?.type as string) === "cash_receipt") && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="bg-blue-50 text-blue-700 border-blue-200 hover:bg-blue-100 hover:text-blue-800"
                onClick={() => setReceiptPrintMode(true)}
              >
                <Printer className="h-3.5 w-3.5 mr-1" /> {th("Print Receipt")}
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => activeDrawerEntry && openSelectedReport(false, "voucher", activeDrawerEntry)}
            >
              <Eye className="h-3.5 w-3.5 mr-1" /> {th("PDF Preview")}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => activeDrawerEntry && openSelectedReport(true, "voucher", activeDrawerEntry)}
            >
              <Printer className="h-3.5 w-3.5 mr-1" /> Print
            </Button>
          </div>
        }
      >
        {activeDrawerEntry && (
          <div className="space-y-6">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-0.5">
                <span className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider block">{th("Voucher No")}</span>
                <span className="text-xs font-bold text-slate-800 dark:text-slate-200 block">{activeDrawerEntry.voucherNo || "-"}</span>
              </div>
              <div className="space-y-0.5">
                <span className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider block">{th("Journal No")}</span>
                <span className="text-xs font-bold text-slate-800 dark:text-slate-200 block">{activeDrawerEntry.journalNo || "-"}</span>
              </div>
              <div className="space-y-0.5">
                <span className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider block">{th("Voucher Type")}</span>
                <span className="text-xs font-bold text-slate-800 dark:text-slate-200 block">{activeDrawerEntry.typeLabel || "-"}</span>
              </div>
              <div className="space-y-0.5">
                <span className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider block">{th("Entry Date")}</span>
                <span className="text-xs font-bold text-slate-800 dark:text-slate-200 block">{activeDrawerEntry.entryDate || "-"}</span>
              </div>
              <div className="space-y-0.5">
                <span className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider block">{th("Country")}</span>
                <span className="text-xs font-bold text-slate-800 dark:text-slate-200 block">{activeDrawerEntry.countryName || "-"}</span>
              </div>
              <div className="space-y-0.5">
                <span className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider block">{th("Branch Office")}</span>
                <span className="text-xs font-bold text-slate-800 dark:text-slate-200 block">
                  {activeDrawerEntry.cityBranchId ? activeDrawerEntry.cityBranchName : activeDrawerEntry.countryBranchName}
                </span>
              </div>
              <div className="space-y-0.5">
                <span className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider block">{th("Status")}</span>
                <span className="text-xs font-bold text-slate-800 dark:text-slate-200 block">{activeDrawerEntry.status || "-"}</span>
              </div>
              <div className="space-y-0.5">
                <span className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider block">{th("Created By")}</span>
                <span className="text-xs font-bold text-slate-800 dark:text-slate-200 block">{activeDrawerEntry.createdBy || "-"}</span>
              </div>
            </div>

            <div className="rounded-lg border p-4 bg-muted/20 space-y-1 dark:bg-slate-900/50 dark:border-slate-800">
              <span className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider">{th("Narration / Details")}</span>
              <p className="text-xs text-foreground font-medium leading-relaxed">{activeDrawerEntry.narration || "No narration provided."}</p>
            </div>

            <div className="space-y-2">
              <h3 className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider">{th("Transaction Ledger Postings")}</h3>
              <div className="overflow-x-auto rounded-lg border dark:border-slate-800">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-200 border-b border-slate-200 dark:border-slate-700">
                    <tr>
                      <Th className="px-3 py-2">{th("Type")}</Th>
                      <Th className="px-3 py-2">{th("Account Code & Name")}</Th>
                      <Th className="px-3 py-2 text-right">{th("Debit")}</Th>
                      <Th className="px-3 py-2 text-right">{th("Credit")}</Th>
                      <Th className="px-3 py-2 text-right">{th("USD Amount")}</Th>
                    </tr>
                  </thead>
                  <tbody className="divide-y dark:divide-slate-800">
                    {activeDrawerEntry.lines.map((line, idx) => {
                      const lineRate = getRowRate(line.currency);
                      return (
                        <tr key={idx} className="hover:bg-slate-50/50 dark:hover:bg-slate-900/40">
                          <td className="px-3 py-2 font-medium capitalize">{line.payment_entry_type}</td>
                          <td className="px-3 py-2">
                            <div className="font-bold text-slate-800 dark:text-slate-200">
                              {line.accounts ? `${line.accounts.code} - ${line.accounts.name}` : line.account_id}
                            </div>
                            {line.ledgers && (
                              <div className="text-[11px] text-muted-foreground">Ledger: {line.ledgers.code} - {line.ledgers.name}</div>
                            )}
                          </td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums text-rose-600">
                            <CurrencyText text={line.debit ? `${activeDrawerEntry.countryCurrency || "PKR"} ${fmtNumber(Number(line.debit))}` : "-"} />
                          </td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums text-emerald-600">
                            <CurrencyText text={line.credit ? `${activeDrawerEntry.countryCurrency || "PKR"} ${fmtNumber(Number(line.credit))}` : "-"} />
                          </td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            {line.usd_amount ? `$${fmtNumber(Number(line.usd_amount))}` : line.debit ? `$${fmtNumber(Number(line.debit) / lineRate)}` : line.credit ? `$${fmtNumber(Number(line.credit) / lineRate)}` : "-"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 bg-slate-50 p-4 rounded-xl border dark:bg-slate-900/30 dark:border-slate-800">
              <div>
                <span className="text-[11px] font-bold text-muted-foreground uppercase">{th("Debit Total")}</span>
                <div className="text-sm font-extrabold text-rose-600 mt-0.5">
                  <CurrencyName code={activeDrawerEntry.countryCurrency || "PKR"} /> {fmtNumber(activeDrawerEntry.debit)}
                </div>
              </div>
              <div>
                <span className="text-[11px] font-bold text-muted-foreground uppercase">{th("Credit Total")}</span>
                <div className="text-sm font-extrabold text-emerald-600 mt-0.5">
                  <CurrencyName code={activeDrawerEntry.countryCurrency || "PKR"} /> {fmtNumber(activeDrawerEntry.credit)}
                </div>
              </div>
            </div>
          </div>
        )}
      </DetailDrawer>

      {receiptPrintMode && activeDrawerEntry && typeof document !== 'undefined' && createPortal(
        <CashReceiptViewer
          data={{
            receiptNo: activeDrawerEntry.voucherNo,
            date: activeDrawerEntry.entryDate,
            accountNo: activeDrawerEntry.accountCode,
            accountName: activeDrawerEntry.partyName,
            paidBy: (activeDrawerEntry.sourceEntry as any)?.createdBy || activeDrawerEntry.sourceEntry?.created_by || "",
            amount: activeDrawerEntry.debit > 0 ? activeDrawerEntry.debit : activeDrawerEntry.credit,
            currency: activeDrawerEntry.countryCurrency || "PKR",
            narration: activeDrawerEntry.narration,
            mobileNumber: "",
            companyName: "DGT LLC",
            companyAddress: "123 Business Street, Trade Center, Dubai",
            companyPhone: "",
            companyEmail: "info@dgtllc.com",
            companyWebsite: "www.dgtllc.com",
            type: activeDrawerEntry.debit > 0 ? "payment" : "receipt"
          }}
          onClose={() => setReceiptPrintMode(false)}
        />,
        document.body
      )}
    </div>
  );
}

function BranchJournalGeneralStyleSummary({
  rows,
  viewerName,
  generatedAt,
  selectedCountryLabel,
  selectedBranchLabel,
  totalDebit,
  totalCredit,
  onPrint,
  onPdf,
  onRefresh
}: {
  rows: SuperAdminRoznamchaRow[];
  viewerName: string;
  generatedAt: string;
  selectedCountryLabel: string;
  selectedBranchLabel: string;
  totalDebit: number;
  totalCredit: number;
  onPrint: () => void;
  onPdf: () => void;
  onRefresh: () => void;
}) {
  const lang = useActiveLanguage();
  const th = (label: string) => translateHeader(lang, label);
  const uniqueCountries = new Set(rows.map((row) => row.countryId || row.countryName).filter(Boolean));
  const uniqueMainBranches = new Set(rows.map((row) => row.countryBranchId || row.countryBranchName).filter(Boolean));
  const uniqueCityBranches = new Set(rows.map((row) => row.cityBranchId || row.cityBranchName).filter(Boolean));
  const activeBranches = new Set(rows.map((row) => row.cityBranchId || row.countryBranchId || row.cityBranchName || row.countryBranchName).filter(Boolean));
  const currency = rows[0]?.countryCurrency || rows[0]?.currency || "-";
  const balance = totalDebit - totalCredit;
  const generated = new Date(generatedAt).toLocaleString();

  const statCards = [
    { title: th("Countries"), value: uniqueCountries.size || (selectedCountryLabel === "All" ? 0 : 1), subtitle: th("Scoped countries"), icon: <Globe className="h-5 w-5" /> },
    { title: th("Main Branches"), value: uniqueMainBranches.size || (selectedBranchLabel === "All" ? 0 : 1), subtitle: th("Country branches"), icon: <Building2 className="h-5 w-5" /> },
    { title: th("City Branches"), value: uniqueCityBranches.size, subtitle: th("City branch journals"), icon: <ChevronDown className="h-5 w-5" /> },
    { title: th("Transactions"), value: rows.length, subtitle: th("Journal rows"), icon: <BookOpen className="h-5 w-5" /> },
    { title: th("Active Branches"), value: activeBranches.size, subtitle: th("Branches with activity"), icon: <FileText className="h-5 w-5" /> }
  ];

  const infoCards = [
    { label: th("Report Viewer"), value: viewerName || "Branch Admin" },
    { label: th("Access Scope"), value: "City Branch - journal report" },
    { label: th("Country"), value: selectedCountryLabel },
    { label: th("Branch"), value: selectedBranchLabel },
    { label: th("Currency"), value: currency },
    { label: th("Generated"), value: generated }
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button type="button" variant="outline" size="sm" className="h-9 gap-2 rounded-lg border-slate-200 bg-white text-xs font-bold shadow-sm" onClick={onRefresh}>
          <RefreshCcw className="h-4 w-4" /> {th("Refresh")}
        </Button>
        <Button type="button" variant="outline" size="sm" className="h-9 gap-2 rounded-lg border-slate-200 bg-white text-xs font-bold shadow-sm" onClick={onPrint}>
          <Printer className="h-4 w-4" /> {th("Print")}
        </Button>
        <Button type="button" variant="outline" size="sm" className="h-9 gap-2 rounded-lg border-slate-200 bg-white text-xs font-bold shadow-sm" onClick={onPdf}>
          <PdfActionIcon className="h-4 w-4" /> PDF
        </Button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {statCards.map((card) => (
          <div key={card.title} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md">
            <div className="flex items-center gap-3">
              <div className="rounded-2xl bg-purple-50 p-3 text-purple-600 ring-1 ring-purple-100">{card.icon}</div>
              <div>
                <div className="text-[11px] font-black uppercase tracking-[0.18em] text-slate-400">{th(card.title)}</div>
                <div className="mt-1 text-2xl font-black text-slate-950">{card.value}</div>
                <div className="text-[11px] font-semibold text-slate-500">{card.subtitle}</div>
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          {infoCards.map((card) => (
            <div key={card.label} className="rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-[0_1px_0_rgba(15,23,42,0.03)]">
              <div className="text-[11px] font-black uppercase tracking-[0.16em] text-slate-400">{th(card.label)}</div>
              <div className="mt-1 text-sm font-black text-slate-950">{card.value || "-"}</div>
            </div>
          ))}
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-rose-100 bg-rose-50 px-4 py-3">
            <div className="text-[11px] font-black uppercase tracking-[0.16em] text-rose-500">{th("Total Debit")}</div>
            <div className="mt-1 text-lg font-black text-rose-700">{fmtNumber(totalDebit)}</div>
          </div>
          <div className="rounded-xl border border-emerald-100 bg-emerald-50 px-4 py-3">
            <div className="text-[11px] font-black uppercase tracking-[0.16em] text-emerald-600">{th("Total Credit")}</div>
            <div className="mt-1 text-lg font-black text-emerald-700">{fmtNumber(totalCredit)}</div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
            <div className="text-[11px] font-black uppercase tracking-[0.16em] text-slate-500">{th("Balance")}</div>
            <div className="mt-1 text-lg font-black text-slate-950">{fmtNumber(balance)}</div>
          </div>
        </div>
      </div>
    </div>
  );
}
function SummaryCard({ title, value, tone }: { title: string; value: string; tone: "blue" | "green" | "red" | "amber" | "slate" }) {
  const toneClass = {
    blue: "from-blue-50 to-blue-100/50 text-blue-800 border-blue-200 shadow-blue-900/5",
    green: "from-emerald-50 to-emerald-100/50 text-emerald-800 border-emerald-200 shadow-emerald-900/5",
    red: "from-rose-50 to-rose-100/50 text-rose-800 border-rose-200 shadow-rose-900/5",
    amber: "from-amber-50 to-amber-100/50 text-amber-800 border-amber-200 shadow-amber-900/5",
    slate: "from-slate-50 to-white text-slate-800 border-slate-200 shadow-slate-900/5"
  }[tone];

  return (
    <div className={cn("rounded-2xl border bg-gradient-to-br p-4 shadow-sm transition-transform hover:scale-[1.02]", toneClass)}>
      <div className="text-[11px] font-bold uppercase tracking-widest opacity-60 mb-1">{title}</div>
      <div className="truncate text-xl font-black tabular-nums">{value}</div>
    </div>
  );
}

function MenuAction({
  icon,
  label,
  onClick,
  active = false
}: {
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
  active?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-slate-50",
        active ? "bg-emerald-50 text-emerald-700 font-bold" : ""
      )}
    >
      <span className={cn("text-slate-400", active ? "text-emerald-600" : "")}>{icon}</span>
      <span>{label}</span>
    </button>
  );
}

function MenuDivider() {
  return <div className="my-1 border-t border-slate-100" />;
}

function RoznamchaPrintPreview({
  open,
  onClose,
  rows,
  scope,
  lang,
  title,
  summary,
  filters
}: {
  open: boolean;
  onClose: () => void;
  rows: SuperAdminRoznamchaRow[];
  scope: string;
  lang: any;
  title: string;
  summary: any;
  filters: any;
}) {
  if (!open || typeof document === "undefined") return null;

  const columns: ReportColumn<SuperAdminRoznamchaRow>[] = scope === "country" ? [
    { key: "index", header: "SR. NO.", width: "40px", align: "center", render: (_, i) => i + 1 },
    { key: "branchName", header: "BRANCH NAME", render: (r) => r.cityBranchName || r.countryBranchName || "-" },
    { key: "branchCode", header: "BRANCH CODE", render: (r) => r.cityBranchCode || r.countryBranchCode || "-" },
    { key: "transactions", header: "TOTAL TRANSACTIONS", align: "center", render: () => "1" },
    { key: "debit", header: "TOTAL DEBIT", align: "right", render: (r) => (Number(r.debit) || 0).toFixed(2) },
    { key: "credit", header: "TOTAL CREDIT", align: "right", render: (r) => (Number(r.credit) || 0).toFixed(2) },
    { key: "balance", header: "BALANCE", align: "right", render: (r) => ((Number(r.debit) || 0) - (Number(r.credit) || 0)).toFixed(2) },
    { key: "status", header: "STATUS", align: "center", render: (r) => r.status || "Active" },
  ] : [
    { key: "index", header: "SR.", width: "30px", align: "center", render: (_, i) => i + 1 },
    { key: "date", header: "DATE", width: "70px", align: "center", render: (r) => r.entryDate ? new Date(r.entryDate).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "2-digit" }) : "-" },
    { key: "voucherNo", header: "VOUCHER", align: "center", render: (r) => r.voucherNo || "-" },
    { key: "party", header: "ACCOUNT / PARTY", render: (r) => `${r.accountNo ? r.accountNo + " - " : ""}${r.partyName || "-"}` },
    { key: "narration", header: "NARRATION", render: (r) => r.narration || "-" },
    { key: "debit", header: "DEBIT", align: "right", render: (r) => (Number(r.debit) || 0).toFixed(2) },
    { key: "credit", header: "CREDIT", align: "right", render: (r) => (Number(r.credit) || 0).toFixed(2) },
    { key: "balance", header: "RUNNING BALANCE", align: "right", render: (r) => (Number(r.remainingBalance ?? ((Number(r.debit) || 0) - (Number(r.credit) || 0))) || 0).toFixed(2) },
    { key: "currency", header: "CURRENCY", align: "center", render: (r) => r.currency || r.countryCurrency || "-" },
  ];

  return createPortal(
    <ProfessionalReportViewer
      lang={lang}
      title={title}
      subtitle={translateHeader(lang, "Roznamcha journal report")}
      data={rows}
      columns={columns}
      summary={summary}
      filters={filters}
      onClose={onClose}
    />,
    document.body
  );
}

export function SuperAdminRoznamchaReportView(props: any) {
  return (
    <Suspense fallback={<div className="p-8 text-center text-sm font-semibold text-slate-500">{translateHeader("en", "Loading Roznamcha Report...")}</div>}>
      <SuperAdminRoznamchaReportViewContent {...props} />
    </Suspense>
  );
}
