"use client";

import { DemoCard, DemoTopBar, DEMO_CARD_COLORS, demoGhostBtn, demoWhiteBtn } from "@/components/design/demo-kit";
import { ContactCell, contactTd, contactTh, entryMessage } from "@/components/ledger/contact-cell";
import { DrCrMark, EntryNoCell, NarrationCell, entryKind, ledgerTd, ledgerTh, narrationHover, serialOf } from "@/components/ledger/ledger-cells";
import { dayOf, localDay, narrationLine } from "@/lib/reports/narration";
import { DemoCardsGrid } from "@/components/design/sl-demo-extras";
import { SavedText } from "@/components/i18n/saved-text";
import { localizeName } from "@/lib/i18n/transliteration";
import { useEffect, useMemo, useState } from "react";
import {
  Download,
  FileText,
  Loader2,
  Printer,
  Search,
  BookOpen,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ErpDatePicker } from "@/components/ui/erp-date-picker";
import { apiGet } from "@/lib/api/client";
import { cn } from "@/lib/utils";
import { openGenericErpReport } from "@/lib/reports/open-generic-erp-report";
import { openUniversalPrintReport } from "@/lib/reports/universal-print-engine";
import { resolveLedgerBranding } from "@/lib/reports/resolve-ledger-branding";
import {
  getLedgerStatement,
  listLedgerReportLedgers,
  type LedgerLookupRow,
  type LedgerStatementLine
} from "@/features/reports/ledger-report/ledger-report-api";
import { SearchSelect, type SearchSelectOption } from "@/components/ui/search-select";
import { HoverCellsArea } from "@/components/ui/hover-cells-area";
import { Th } from "@/components/ui/translated-th";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { translateHeader } from "@/lib/i18n/table-headers";
import { t } from "@/lib/i18n/ui";

type LookupResponse = {
  found: boolean;
  account: LedgerLookupRow | null;
  query: string;
};

type SessionInfo = {
  user?: {
    id?: string;
    email?: string | null;
    fullName?: string | null;
  };
  roles?: string[];
  scopes?: any;
};

// the user's own calendar day (toISOString() is a day behind in the first hours of a Dubai day)
const todayIso = () => localDay(new Date());
const monthStartIso = () => { const d = new Date(); return localDay(new Date(d.getFullYear(), d.getMonth(), 1)); };
const yearStartIso = () => localDay(new Date(new Date().getFullYear(), 0, 1));

function fmtNumber(value: number | null | undefined) {
  const n = Number(value ?? 0);
  return Number.isFinite(n)
    ? n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    : "0.00";
}

function fmtBalance(balance: number, normalBalance?: "debit" | "credit") {
  if (Math.abs(balance) < 0.005) return { text: "0.00", isDr: false, isCr: false, color: "text-slate-500" };
  const isCredit = normalBalance === "credit" ? balance > 0 : balance < 0;
  const absBal = Math.abs(balance);
  return {
    text: `${fmtNumber(absBal)} ${isCredit ? "CR" : "DR"}`,
    isDr: !isCredit,
    isCr: isCredit,
    color: isCredit ? "text-emerald-600 dark:text-emerald-400" : "text-rose-500"
  };
}

const fmtDate = (value: string | null | undefined) => dayOf(value) || "-";

function safeText(value: string | null | undefined) {
  const v = (value ?? "").trim();
  return v || "-";
}

function branchLabel(row: LedgerLookupRow | null) {
  if (!row) return "-";
  return row.cityBranchName || row.countryBranchName || row.countryName || "-";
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

export function NewLedgerDashboard({ initialAccount = "" }: { initialAccount?: string }) {
  const activeLang = useActiveLanguage();
  const th = (label: string) => translateHeader(activeLang, label);
  const [query, setQuery] = useState(initialAccount);
  const [fromDate, setFromDate] = useState(yearStartIso());
  const [toDate, setToDate] = useState(todayIso());
  const [account, setAccount] = useState<LedgerLookupRow | null>(null);
  const [lines, setLines] = useState<LedgerStatementLine[]>([]);
  const [totals, setTotals] = useState<{ entries: number; debit: number; credit: number; balance: number; openingBalance?: number }>({ entries: 0, debit: 0, credit: 0, balance: 0, openingBalance: 0 });
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingLedgers, setLoadingLedgers] = useState(false);
  const [ledgerId, setLedgerId] = useState("");
  const [rawLedgers, setRawLedgers] = useState<LedgerLookupRow[]>([]);
  const [selectedCountry, setSelectedCountry] = useState("");
  const [selectedBranch, setSelectedBranch] = useState("");
  const [selectedUser, setSelectedUser] = useState("");
  const [error, setError] = useState<string | null>(null);

  const isSuperAdmin = useMemo(() => session ? (session.scopes?.isSuperAdmin || session.roles?.includes("super_admin")) : true, [session]);

  const openingBalance = useMemo(() => {
    if (totals.openingBalance !== undefined) return totals.openingBalance;
    const first = lines[0];
    if (!first) return account?.currentBalance ?? 0;
    const creditNormal = account?.normalBalance === "credit";
    return creditNormal ? first.runningBalance - first.credit + first.debit : first.runningBalance - first.debit + first.credit;
  }, [account?.normalBalance, account?.currentBalance, lines, totals.openingBalance]);

  const countryOptions = useMemo(() => {
    const seen = new Map<string, string>();
    for (const option of rawLedgers) {
      if (option.countryId && option.countryName) {
        seen.set(option.countryId, option.countryName);
      }
    }
    const list = Array.from(seen.entries()).map(([value, label]) => ({ value, label }));
    return [{ value: "", label: translateHeader(activeLang, "All Countries") }, ...list];
  }, [rawLedgers, activeLang]);

  const branchOptions = useMemo(() => {
    const seen = new Map<string, string>();
    for (const option of rawLedgers) {
      const branchId = option.cityBranchId || option.countryBranchId;
      const branchName = option.cityBranchName || option.countryBranchName;
      if (branchId && branchName) {
        seen.set(branchId, branchName);
      }
    }
    const list = Array.from(seen.entries()).map(([value, label]) => ({ value, label }));
    return [{ value: "", label: translateHeader(activeLang, "All Branches") }, ...list];
  }, [rawLedgers, activeLang]);

  const userOptions = useMemo(() => {
    const seen = new Set<string>();
    for (const line of lines) {
      if (line.createdByName) seen.add(line.createdByName);
    }
    const list = Array.from(seen).map((u) => ({ value: u, label: u }));
    return [{ value: "", label: translateHeader(activeLang, "All Users") }, ...list];
  }, [lines, activeLang]);

  const filteredLedgers = useMemo(() => {
    let list = rawLedgers;
    if (selectedCountry) {
      list = list.filter((l) => l.countryId === selectedCountry);
    }
    if (selectedBranch) {
      list = list.filter((l) => l.cityBranchId === selectedBranch || l.countryBranchId === selectedBranch);
    }
    return list;
  }, [rawLedgers, selectedCountry, selectedBranch]);

  const ledgerOptions = useMemo(() => filteredLedgers.map((row) => buildLedgerOption(row, activeLang)), [filteredLedgers, activeLang]);

  const linesWithRunningUsd = useMemo(() => {
    let runningUsd = 0;
    const creditNormal = account?.normalBalance === "credit";
    return lines.map((line) => {
      const usdDebit = line.debit > 0 ? line.usdAmount : 0;
      const usdCredit = line.credit > 0 ? line.usdAmount : 0;
      runningUsd += creditNormal ? usdCredit - usdDebit : usdDebit - usdCredit;
      return {
        ...line,
        runningBalanceUsd: runningUsd
      };
    });
  }, [lines, account?.normalBalance]);

  const displayedLines = useMemo(() => {
    let list = linesWithRunningUsd;
    if (selectedUser) {
      list = list.filter((l) => l.createdByName === selectedUser);
    }
    return list;
  }, [linesWithRunningUsd, selectedUser]);

  async function loadAccountById(id: string, nextFromDate = fromDate, nextToDate = toDate) {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const statement = await getLedgerStatement({
        ledgerId: id,
        fromDate: nextFromDate,
        toDate: nextToDate,
        limit: 5000,
        includeBillDetails: true
      });
      if (statement.header) {
        setAccount(statement.header);
        setLedgerId(id);
        setQuery(statement.header.accountCode || statement.header.ledgerCode || "");
      }
      setLines(statement.lines);
      setTotals({
        entries: statement.totals.entries,
        debit: statement.totals.debit,
        credit: statement.totals.credit,
        openingBalance: (statement.totals as any).openingBalance ?? 0,
        balance: statement.totals.balance ?? 0
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load ledger statement.");
    } finally {
      setLoading(false);
    }
  }

  async function loadAccount(searchValue = query) {
    const q = searchValue.trim();
    if (!q) {
      setError("Please select an Account.");
      return;
    }
    const option = ledgerOptions.find((o) => (o.keywords ?? "").toLowerCase().includes(q.toLowerCase()) || o.value === q);
    if (option) {
      void loadAccountById(option.value);
    } else {
      setError("Account not found.");
    }
  }

  function clearSearch() {
    setQuery("");
    setLedgerId("");
    setSelectedCountry("");
    setSelectedBranch("");
    setSelectedUser("");
    setAccount(null);
    setLines([]);
    setTotals({ entries: 0, debit: 0, credit: 0, balance: 0, openingBalance: 0 });
    setError(null);
  }

  async function printLedger(asPdf = false) {
    const tr = (label: string) => translateHeader(activeLang, label);

    // No account selected yet — still produce a proper (empty) statement so the
    // Print action always gives feedback instead of silently doing nothing.
    if (!account) {
      openGenericErpReport({
        title: tr("Account Ledger Statement"),
        subtitle: tr("Select an account to view its ledger transactions"),
        lang: activeLang,
        orientation: "landscape",
        filters: [
          { label: tr("Country"), value: selectedCountry || tr("All Countries") },
          { label: tr("Branch"), value: selectedBranch || tr("All Branches") },
          { label: tr("Period"), value: `${fromDate || tr("Start")} → ${toDate || tr("Today")}` },
        ],
        columns: [
          { key: "entryDate", label: tr("Date") },
          { key: "referenceNo", label: tr("Roznamcha No.") },
          { key: "description", label: tr("Details / Narration") },
          { key: "debit", label: tr("Debit"), align: "right" },
          { key: "credit", label: tr("Credit"), align: "right" },
          { key: "runningBalance", label: tr("Balance"), align: "right" },
        ],
        rows: [],
      });
      return;
    }

    const curr = account.ledgerCurrency || "AED";

    const openBal = openingBalance || 0;
    const totDr = totals.debit || 0;
    const totCr = totals.credit || 0;
    const closeBal = totals.balance ?? (openBal + totDr - totCr);

    const printedBy = session?.user?.fullName || session?.user?.email || "ERP User";
    const brand = await resolveLedgerBranding(account as any, activeLang, printedBy);
    const entity = brand.entityName || account.companyName || undefined;

    openUniversalPrintReport({
      title: tr("Account Ledger Statement"),
      subtitle: `${account.accountCode || account.ledgerCode || "Ledger"} · ${account.accountName || account.ledgerName || "Account Statement"}`,
      lang: activeLang,
      moduleType: "ledger",
      orientation: "landscape",
      documentNo: account.accountCode || account.ledgerCode || "LEDGER-STMT",
      companyInfo: {
        ...brand.companyInfo,
        printedBy,
      },
      scope: {
        scopeLevel: "Account Ledger Statement",
        userName: printedBy,
        company: entity,
        country: brand.countryName || account.countryName || selectedCountry || "Global Scope",
        branch: brand.branchName || account.cityBranchName || account.countryBranchName || selectedBranch || "Main Branch",
        currency: curr,
        dateRange: `${fromDate || "Start"} → ${toDate || "Today"}`
      },
      ledgerSummary: {
        accountName: account.accountName || account.ledgerName || "Account",
        accountCode: account.accountCode || account.ledgerCode || "-",
        accountOpenDate: account.createdAt ? account.createdAt.split("T")[0] : undefined,
        currency: curr,
        status: "Active",
        manualReference: account.manualReferenceNumber || undefined,
        customerReference: account.customerNumber || undefined,
        accountType: account.accountKind || "Standard Account",
        taxNo: (account as any).taxNo || brand.taxNumber || brand.registrationNumber || "",
        companyName: entity,
        countryName: brand.countryName || account.countryName || selectedCountry || "Global Scope",
        mainBranch: account.countryBranchName || "Main Branch",
        cityBranch: account.cityBranchName || selectedBranch || "City Branch",
        branchCode: lines.find((l) => l.branchCode)?.branchCode || "-",
        address: account.address || `${account.cityBranchName || ""}, ${account.countryName || ""}`.replace(/^[\s,]+|[\s,]+$/g, "") || undefined,
        openingBalance: Math.abs(openBal),
        openingDcType: fmtBalance(openBal, account.normalBalance).isCr ? "Cr" : "Dr",
        totalDebit: totDr,
        totalCredit: totCr,
        closingBalance: Math.abs(closeBal),
        closingDcType: fmtBalance(closeBal, account.normalBalance).isCr ? "Cr" : "Dr",
        datePeriod: `${fromDate || "Start"} → ${toDate || "Today"}`,
      },
      partyDetails: {
        type: "entity",
        name: account.accountName || account.ledgerName || "Account",
        code: account.accountCode || account.ledgerCode || undefined,
        address: account.address || undefined,
        departmentOrBranch: account.cityBranchName || account.countryBranchName || account.countryName || undefined,
      },
      columns: [
        { key: "entryDate", label: t(activeLang, "ltab.date", "Date") },
        { key: "entrySerial", label: t(activeLang, "ltab.serial", "Serial") },
        { key: "branchCode", label: t(activeLang, "ltab.branch", "Branch") },
        { key: "createdById", label: t(activeLang, "ltab.user", "User") },
        { key: "referenceNo", label: t(activeLang, "ltab.no", "No.") },
        { key: "description", label: t(activeLang, "ltab.details", "Details"), width: "38%" },
        { key: "debit", label: tr("Debit"), format: "currency", align: "right" },
        { key: "credit", label: tr("Credit"), format: "currency", align: "right" },
        { key: "runningBalance", label: tr("Balance"), format: "currency", align: "right" },
      ],
      rows: displayedLines.map((line) => ({
        entryDate: fmtDate(line.entryDate),
        entrySerial: serialOf(line).shown,
        branchCode: line.branchCode || line.branchName || "-",
        createdById: line.createdByCode || line.createdByName || "-",
        referenceNo: [line.referenceNo || "-", entryKind(line, activeLang)].filter(Boolean).join("\n"),
        description: narrationLine(line.description) || "-",
        debit: line.debit || 0,
        credit: line.credit || 0,
        runningBalance: Math.abs(line.runningBalance || 0),
        dcType: fmtBalance(line.runningBalance, account.normalBalance).isCr ? "Cr" : fmtBalance(line.runningBalance, account.normalBalance).isDr ? "Dr" : "",
      })),
      totals: {
        debit: totDr,
        credit: totCr,
        runningBalance: Math.abs(closeBal),
      },
      showSignatures: true,
      signatureBlocks: [
        { title: tr("Prepared By"), subtitle: session?.user?.fullName || "Accounts Officer" },
        { title: tr("Verified & Audited"), subtitle: "Internal Audit" },
        { title: tr("Authorized Signature"), subtitle: "Finance Director" },
      ],
      autoPrint: asPdf,
    });
  };

  function downloadCsv() {
    let runningUsd = 0;
    const creditNormal = account?.normalBalance === "credit";
    const headers = [
      "Date",
      "Super Admin Serial",
      "Country Serial",
      "Branch Serial",
      "Branch Code",
      "User Name",
      "No.",
      "Details",
      "Dr.",
      "Cr.",
      "Total"
    ];

    if (isSuperAdmin) {
      headers.push("Ex. Rate", "Dr. (USD)", "Cr. (USD)", "Total (USD)");
    }

    exportCsv("new-ledger-statement.csv", [
      headers,
      ...lines.map((line) => {
        const usdDebit = line.debit > 0 ? line.usdAmount : 0;
        const usdCredit = line.credit > 0 ? line.usdAmount : 0;
        runningUsd += creditNormal ? usdCredit - usdDebit : usdDebit - usdCredit;
        const rowData = [
          line.entryDate,
          line.superAdminSerialNo || "-",
          line.countrySerialNo || "-",
          line.branchSerialNo || "-",
          line.branchCode || line.branchName || "-",
          line.createdByCode || line.createdByName || "-",
          line.referenceNo || "-",
          line.description || "-",
          fmtNumber(line.debit),
          fmtNumber(line.credit),
          fmtNumber(line.runningBalance)
        ];
        if (isSuperAdmin) {
          rowData.push(fmtNumber(line.usdRate), fmtNumber(usdDebit), fmtNumber(usdCredit), fmtNumber(runningUsd));
        }
        return rowData;
      })
    ]);
  }

  useEffect(() => {
    fetch("/api/erp/auth/session", { credentials: "include" })
      .then((r) => r.json())
      // the endpoint answers { ok, data }
      .then((data) => setSession(data?.data ?? data))
      .catch(() => null);
  }, []);

  useEffect(() => {
    async function loadLedgers() {
      setLoadingLedgers(true);
      try {
        const res = await listLedgerReportLedgers({ reportScope: "super_admin", limit: 500 });
        if (res && res.ledgers) {
          setRawLedgers(res.ledgers);
          
          if (initialAccount) {
            const found = res.ledgers.find(
              (l) =>
                l.ledgerCode === initialAccount ||
                l.accountCode === initialAccount ||
                l.ledgerId === initialAccount
            );
            if (found) {
              setLedgerId(found.ledgerId);
              void loadAccountById(found.ledgerId);
            } else if (/^[0-9a-f-]{36}$/i.test(initialAccount)) {
              // an account past the first 500 of the list
              void loadAccountById(initialAccount);
            }
          }
        }
      } catch (err) {
        console.error("Failed to load ledgers", err);
      } finally {
        setLoadingLedgers(false);
      }
    }
    void loadLedgers();
  }, [initialAccount]);

  return (
    <div className="w-full space-y-4 p-4 md:p-6 print:p-0">
      {/* One bar: the account, its search and its actions */}
      <DemoTopBar
        testId="ledger-top"
        icon={<BookOpen />}
        title={t(activeLang, "ledger.nld_ledger_statement", "Ledger Statement")}
        chips={account ? [
          <bdi key="a" dir="ltr">{safeText(account.accountCode)}</bdi>,
          <>{th("Created")}: {fmtDate(account.createdAt || lines[0]?.createdAt)}</>,
        ] : []}
        below={
          <div className="flex w-full flex-wrap items-center gap-2 text-slate-900 dark:text-slate-100 print:hidden">
              <div className="w-full md:w-[260px]">
                <SearchSelect
                  label=""
                  value={ledgerId}
                  placeholder={t(activeLang, "ledger.nld_search_account_ph", "Search or select account...")}
                  options={ledgerOptions}
                  optionHoverDetails
                  onValueChange={(value) => {
                    setLedgerId(value);
                    void loadAccountById(value);
                  }}
                />
              </div>
              <div className="w-full md:w-[150px]">
                <SearchSelect
                  label=""
                  value={selectedCountry}
                  placeholder={t(activeLang, "common.all_countries", "All Countries")}
                  options={countryOptions}
                  onValueChange={(value) => {
                    setSelectedCountry(value);
                    setLedgerId("");
                  }}
                />
              </div>
              <div className="w-full md:w-[150px]">
                <SearchSelect
                  label=""
                  value={selectedBranch}
                  placeholder={t(activeLang, "common.all_branches", "All Branches")}
                  options={branchOptions}
                  onValueChange={(value) => {
                    setSelectedBranch(value);
                    setLedgerId("");
                  }}
                />
              </div>
              <div className="w-full md:w-[150px]">
                <SearchSelect
                  label=""
                  value={selectedUser}
                  placeholder={t(activeLang, "report.filter_all_users", "All Users")}
                  options={userOptions}
                  onValueChange={(value) => {
                    setSelectedUser(value);
                  }}
                />
              </div>
              <div className="w-full md:w-[15rem]">
                <ErpDatePicker
                  mode="range"
                  lang={activeLang}
                  size="sm"
                  applyLabel="update"
                  value={{ from: fromDate || null, to: toDate || null }}
                  onApply={(v) => {
                    setFromDate(v.from ?? monthStartIso());
                    setToDate(v.to ?? todayIso());
                    if (ledgerId) void loadAccountById(ledgerId, v.from ?? monthStartIso(), v.to ?? todayIso());
                  }}
                />
              </div>
            <button type="button" onClick={() => void loadAccountById(ledgerId)} disabled={loading || !ledgerId} className={cn(demoWhiteBtn, "disabled:opacity-60")}>
              {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Search className="h-3.5 w-3.5" />}{th("Search")}
            </button>
          </div>
        }
      >
        <button type="button" onClick={() => { void printLedger(); }} className={demoGhostBtn}><Printer className="h-3.5 w-3.5" />{t(activeLang, "report.builder_print", "Print")}</button>
        <button type="button" onClick={() => { void printLedger(true); }} className={demoGhostBtn}><FileText className="h-3.5 w-3.5" />PDF</button>
        <button type="button" onClick={downloadCsv} className={demoGhostBtn}><Download className="h-3.5 w-3.5" />{t(activeLang, "report.builder_export_csv", "Export CSV")}</button>
      </DemoTopBar>

      {error ? (
        <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {error}
        </div>
      ) : null}


          <DemoCardsGrid cols={4}>
            <InfoPanel title={t(activeLang, "roz.col_account_details", "Account Details")} accent="cyan">
              <InfoRow label={t(activeLang, "ledger.ac_name", "A/c Name")} value={safeText(account?.accountName)} strong />
              <InfoRow label={t(activeLang, "ledger.ac_number", "A/c Number")} value={safeText(account?.accountCode)} strong />
              <InfoRow label={t(activeLang, "purchase.card_manual_ref_label", "Manual Ref")} value={safeText(account?.manualReferenceNumber)} />
              <InfoRow label={t(activeLang, "roz.cef_customer_no", "Customer No")} value={safeText(account?.customerNumber)} />
              <InfoRow label={t(activeLang, "god.asset_category", "Category")} value={safeText(account?.accountKind)} />
              <InfoRow label={t(activeLang, "hr.f_currency", "Currency")} value={safeText(account?.ledgerCurrency)} strong />
              <InfoRow label={t(activeLang, "hr.l_ledger", "Ledger")} value={safeText(account?.ledgerCode)} strong />
            </InfoPanel>

            <InfoPanel title={t(activeLang, "branch.section_company_details", "Company Details")} accent="blue">
              <InfoRow label={t(activeLang, "branch.row_company_name", "Company Name")} value={account?.companyName ? <SavedText value={account.companyName} lang={activeLang} kind="name" /> : (account ? t(activeLang, "ledger.not_assigned", "Not Assigned") : "-")} />
              <InfoRow label={t(activeLang, "report.country", "Country")} value={safeText(account?.countryName)} />
              <InfoRow label={t(activeLang, "report.scope_main_branch", "Main Branch")} value={safeText(account?.countryBranchName)} />
              <InfoRow label={t(activeLang, "report.scope_city_branch", "City Branch")} value={safeText(account?.cityBranchName)} />
              <InfoRow label={t(activeLang, "ledger.state_city", "State / City")} value={`${safeText(account?.stateName)} / ${safeText(account?.cityName)}`} />
              <InfoRow label={t(activeLang, "purchase.f_address", "Address")} value={safeText(account?.address)} />
            </InfoPanel>

            <InfoPanel title={t(activeLang, "ledger.summary", "Ledger Summary")} accent="indigo">
              <InfoRow label={t(activeLang, "bankroz.entries", "Entries")} value={String(totals.entries)} />
              <InfoRow label="Dr" value={fmtNumber(totals.debit)} danger />
              <InfoRow label="Cr" value={fmtNumber(totals.credit)} success />
              <InfoRow label={t(activeLang, "report.col_opening", "Opening")} value={fmtBalance(openingBalance, account?.normalBalance).text} />
              <InfoRow 
                label={t(activeLang, "cdash.col_balance", "Balance")} 
                value={fmtBalance(totals.balance, account?.normalBalance).text} 
                success={fmtBalance(totals.balance, account?.normalBalance).isCr}
                danger={fmtBalance(totals.balance, account?.normalBalance).isDr}
                strong={!fmtBalance(totals.balance, account?.normalBalance).isCr && !fmtBalance(totals.balance, account?.normalBalance).isDr} 
              />
              {account && totals.entries === 0 && (
                <div className="mt-2 text-center text-[11px] font-medium text-amber-700 dark:text-amber-300">
                  {t(activeLang, "ledger.nld_no_entries", "No ledger entries available for this account.")}
                </div>
              )}
            </InfoPanel>

            <InfoPanel title={t(activeLang, "ledger.session_details", "Session / Login Details")} accent="violet">
              <InfoRow label={t(activeLang, "ledger.session_branch", "Session Branch")} value={<SavedText value={branchLabel(account)} lang={activeLang} kind="name" />} strong />
              <InfoRow label={t(activeLang, "ledger.nld_login_date", "Login Date")} value={<span suppressHydrationWarning>{new Date().toLocaleDateString()}</span>} />
              <InfoRow label={t(activeLang, "ledger.nld_login_time", "Login Time")} value={<span suppressHydrationWarning>{new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>} />
              <InfoRow label={t(activeLang, "purchase.user_name_label", "User Name")} value={safeText(session?.user?.fullName || (session as any)?.fullName || "—")} strong />
              <InfoRow label={t(activeLang, "purchase.f_user_id", "User ID")} value={safeText(session?.user?.id || (session as any)?.userId || (session?.user as any)?.user_id)} />
            </InfoPanel>
          </DemoCardsGrid>

      <Card className="overflow-hidden border bg-card shadow-sm">
        <CardContent className="p-0">
          <HoverCellsArea className="overflow-x-auto" data-testid="ledger-entries-area">
            <table className="w-full min-w-[1120px] text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800">
                <tr className="border-b border-slate-200 dark:border-slate-700">
                  {([
                    ["date", "Date"], ["serial", "Serial"], ["branch", "Branch"], ["user", "User"], ["no", "No."], ["details", "Details"], ["dr", "DR"], ["cr", "CR"], ["balance", "Balance"],
                    ...(isSuperAdmin ? [["rate", "Rate"], ["dr_usd", "DR USD"], ["cr_usd", "CR USD"], ["bal_usd", "Balance USD"]] : []), ["contact", "Contact"]
                  ] as [string, string][]).map(([k, head]) => (
                    <Th key={k} style={k === "details" ? { width: "38%" } : undefined} className={cn(ledgerTh, ["dr", "cr", "balance", "rate", "dr_usd", "cr_usd", "bal_usd"].includes(k) ? "text-end" : k === "contact" ? contactTh : "text-start")}>
                      {t(activeLang, `ltab.${k}` as never, head)}
                    </Th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {loading ? (
                  <tr>
                    <td colSpan={isSuperAdmin ? 14 : 10} className="px-4 py-10 text-center text-muted-foreground">
                      {th("Loading ledger data...")}
                    </td>
                  </tr>
                ) : displayedLines.length ? (
                  displayedLines.map((line, index) => {
                    const serial = serialOf(line);
                    const usdDebit = line.debit > 0 ? line.usdAmount : 0;
                    const usdCredit = line.credit > 0 ? line.usdAmount : 0;
                    const lineBal = fmtBalance(line.runningBalance, account?.normalBalance);
                    const usdBal = fmtBalance(line.runningBalanceUsd, account?.normalBalance);
                    const money = (n: number) => (n ? fmtNumber(n) : "—");
                    const num = cn(ledgerTd, "whitespace-nowrap text-end font-mono");
                    return (
                      <tr key={`${line.sourceId}-${index}`} data-testid="ledger-line" className="hover:bg-blue-50/50 dark:hover:bg-slate-800/60">
                        <td className={cn(ledgerTd, "whitespace-nowrap font-mono")}>{fmtDate(line.entryDate)}</td>
                        <td className={cn(ledgerTd, "whitespace-nowrap font-mono font-semibold")} data-hover-full={serial.all || undefined}><bdi dir="ltr">{serial.shown}</bdi></td>
                        <td className={cn(ledgerTd, "whitespace-nowrap font-mono font-semibold")} data-hover-full={[line.branchName, account?.countryName].filter(Boolean).join("\n") || undefined}><bdi dir="ltr">{line.branchCode || line.branchName || "—"}</bdi></td>
                        <td className={cn(ledgerTd, "whitespace-nowrap font-mono")} data-hover-full={[line.createdByName, line.createdByCode].filter(Boolean).join("\n") || undefined}><bdi dir="ltr">{line.createdByCode || line.createdByName || "—"}</bdi></td>
                        <td className={cn(ledgerTd, "whitespace-nowrap px-1.5")} data-hover-full={[line.referenceNo, entryKind(line, activeLang)].filter(Boolean).join("\n") || undefined}><EntryNoCell no={line.referenceNo} kind={entryKind(line, activeLang)} /></td>
                        <td className={ledgerTd} data-hover-full={narrationHover(line.description) || undefined}><NarrationCell text={line.description} /></td>
                        <td className={cn(num, "font-bold text-rose-600 dark:text-rose-400")}>{money(line.debit)}</td>
                        <td className={cn(num, "font-bold text-emerald-600 dark:text-emerald-400")}>{money(line.credit)}</td>
                        <td className={cn(num, "font-bold text-slate-900 dark:text-slate-100")}>{lineBal.text.replace(/ (CR|DR)$/, "")} <DrCrMark side={lineBal.isCr ? "CR" : lineBal.isDr ? "DR" : ""} /></td>
                        {isSuperAdmin && (
                          <>
                            <td className={num}>{Number(line.usdRate || 0).toFixed(4)}</td>
                            <td className={num}>{money(usdDebit)}</td>
                            <td className={num}>{money(usdCredit)}</td>
                            <td className={cn(num, "font-bold")}>{usdBal.text}</td>
                          </>
                        )}
                        <td className={contactTd}><ContactCell lang={activeLang} reach={account?.accountReach} subject={[account?.accountCode || account?.ledgerCode, line.referenceNo].filter(Boolean).join(" ")} message={entryMessage(activeLang, { name: account?.accountName || account?.ledgerName || "", code: account?.accountCode || account?.ledgerCode || "", date: fmtDate(line.entryDate), no: line.referenceNo || "—", amount: `${line.debit > 0 ? "DR" : "CR"} ${fmtNumber(line.debit || line.credit)} ${account?.ledgerCurrency ?? ""}`.trim(), balance: `${lineBal.text} ${account?.ledgerCurrency ?? ""}`.trim() })} /></td>
                      </tr>
                    );
                  })
                ) : (
                  <tr>
                    <td colSpan={isSuperAdmin ? 14 : 10} className="px-4 py-12 text-center text-slate-500 bg-slate-50/50 dark:bg-slate-900/30">
                      <div className="flex flex-col items-center justify-center gap-1">
                        <span className="font-semibold text-slate-700 dark:text-slate-300 text-sm">{t(activeLang, "ledger.nld_no_entries", "No ledger entries available for this account.")}</span>
                        <span className="text-xs text-slate-400">{t(activeLang, "ledger.nld_no_entries_sub", "There are currently no posted transactions recorded for this account.")}</span>
                      </div>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </HoverCellsArea>
        </CardContent>
      </Card>
    </div>
  );
}

function InfoPanel({
  title,
  accent,
  children
}: {
  title: string;
  accent: "cyan" | "blue" | "indigo" | "violet";
  children: React.ReactNode;
}) {
  const lang = useActiveLanguage();
  const color = { cyan: DEMO_CARD_COLORS[0], blue: DEMO_CARD_COLORS[1], indigo: DEMO_CARD_COLORS[2], violet: DEMO_CARD_COLORS[3] }[accent];
  return (
    <DemoCard color={color} title={translateHeader(lang, title)}>
      <div className="divide-y divide-slate-100 dark:divide-slate-800 [&>*]:py-1.5">{children}</div>
    </DemoCard>
  );
}

function InfoRow({
  label,
  value,
  strong,
  success,
  danger
}: {
  label: string;
  value: React.ReactNode;
  strong?: boolean;
  success?: boolean;
  danger?: boolean;
}) {
  const lang = useActiveLanguage();
  return (
    <div className="grid grid-cols-[110px_1fr] gap-3 text-xs">
      <span className="text-muted-foreground">{translateHeader(lang, label)}:</span>
      <span
        dir="auto"
        className={cn(
          "text-right text-foreground",
          strong && "font-semibold text-cyan-600 dark:text-cyan-300",
          success && "font-semibold text-emerald-600",
          danger && "font-semibold text-rose-500"
        )}
      >
        {value || "-"}
      </span>
    </div>
  );
}
