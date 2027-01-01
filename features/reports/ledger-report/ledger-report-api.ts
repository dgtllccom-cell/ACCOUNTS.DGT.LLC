"use client";

import type { PostingView } from "@/lib/roznamcha/posting-view";
import type { LedgerBill } from "@/lib/reports/detailed-ledger-source";

import { apiFetch, apiGet } from "@/lib/api/client";

export type LedgerReportScope = "super_admin" | "country" | "branch";

export type LedgerLookupRow = {
  /** WhatsApp, phone and e-mail of the holder */
  accountReach?: import("@/lib/accounts/account-contact").AccountReach | null;
  ledgerId: string;
  ledgerCode: string;
  ledgerName: string;
  ledgerCurrency: string;
  normalBalance: "debit" | "credit";
  currentBalance: number;
  debitTotal: number;
  creditTotal: number;
  scope: string;
  countryId: string | null;
  countryName: string | null;
  countryBranchId: string | null;
  countryBranchName: string | null;
  cityBranchId: string | null;
  cityBranchName: string | null;
  accountId: string | null;
  accountCode: string | null;
  rawAccountCode?: string | null;
  manualReferenceNumber?: string | null;
  customerNumber?: string | null;
  countrySerialNumber?: string | null;
  branchSerialNumber?: string | null;
  accountName: string | null;
  accountKind: string | null;
  companyId: string | null;
  companyName: string | null;
  stateName: string | null;
  cityName: string | null;
  address: string | null;
  contacts?: any;
  isActive?: boolean;
  /** Shared account card: the account's own saved phone / e-mail / address, else its linked customer's; the account status. */
  accountPhone?: string | null;
  accountEmail?: string | null;
  accountAddress?: string | null;
  accountStatus?: string | null;
  createdAt?: string | null;
};

export type LedgerStatementLine = {
  category?: "purchase_booking" | "local_purchase" | "sales" | "cash" | "bank" | "opening" | "other";
  billNo?: string | null;
  entryDate: string;
  sourceTable: "ledger_posting_batches" | "roznamcha_entries";
  sourceId: string;
  referenceNo: string | null;
  description: string | null;
  createdById: string | null;
  createdByName: string | null;
  debit: number;
  credit: number;
  currency: string;
  usdRate: number;
  usdAmount: number;
  createdAt: string;
  runningBalance: number;
  superAdminSerialNo?: string | null;
  countrySerialNo?: string | null;
  branchSerialNo?: string | null;
  branchName?: string | null;
  branchCode?: string | null;
  createdByCode?: string | null;
  entrySerialNo?: string | null;
  bill?: LedgerBill | null;
  posting?: PostingView | null;
};

export async function listLedgerReportLedgers(params: {
  reportScope: LedgerReportScope;
  q?: string | null;
  scope?: string | null;
  countryId?: string | null;
  countryBranchId?: string | null;
  cityBranchId?: string | null;
  limit?: number;
  language?: string | null;
}) {
  const qp = new URLSearchParams();
  qp.set("reportScope", params.reportScope);
  if (params.q) qp.set("q", params.q);
  if (params.scope) qp.set("scope", params.scope);
  if (params.countryId) qp.set("countryId", params.countryId);
  if (params.countryBranchId) qp.set("countryBranchId", params.countryBranchId);
  if (params.cityBranchId) qp.set("cityBranchId", params.cityBranchId);
  if (params.limit) qp.set("limit", String(params.limit));
  if (params.language) qp.set("language", params.language);

  return apiFetch<{
    reportScope: LedgerReportScope;
    filters: {
      scope: string | null;
      countryId: string | null;
      countryBranchId: string | null;
      cityBranchId: string | null;
    };
    ledgers: LedgerLookupRow[];
    limit: number;
  }>(`/api/erp/accounting/reports/ledger/ledgers?${qp.toString()}`, { cache: "no-store" });
}

export async function getLedgerStatement(params: {
  ledgerId: string | string[];
  fromDate?: string;
  toDate?: string;
  limit?: number;
  language?: string;
  includeBillDetails?: boolean;
}) {
  const qp = new URLSearchParams();
  if (Array.isArray(params.ledgerId)) {
    qp.set("ledgerId", params.ledgerId.join(","));
  } else {
    qp.set("ledgerId", params.ledgerId);
  }
  if (params.fromDate) qp.set("fromDate", params.fromDate);
  if (params.toDate) qp.set("toDate", params.toDate);
  if (params.limit) qp.set("limit", String(params.limit));
  if (params.language) qp.set("language", params.language);
  if (params.includeBillDetails) qp.set("includeBillDetails", "1");

  return apiFetch<{
    found: boolean;
    ledgerId: string;
    fromDate: string;
    toDate: string;
    header: LedgerLookupRow | null;
    lines: LedgerStatementLine[];
    totals: {
      entries: number;
      debit: number;
      credit: number;
      /** balance of the account before fromDate, on its normal side */
      openingBalance?: number;
      balance: number;
      usdDebit: number;
      usdCredit: number;
    };
  }>(`/api/erp/accounting/reports/ledger/statement?${qp.toString()}`);
}

