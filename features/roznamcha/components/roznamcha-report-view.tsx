"use client";

import { CurrencyName, CurrencyText } from "@/components/i18n/currency-name";
import { canViewUsd as mayViewUsd } from "@/lib/roznamcha/can-view-usd";
import { openRoznamchaVoucherPrintReport } from "@/lib/reports/open-roznamcha-voucher-print-report";
import { DownloadActionIcon } from "@/components/ui/download-action-icon";
import { JournalPrintButton } from "@/components/reports/journal-print-button";
import type { GenericReportColumn } from "@/lib/reports/open-generic-erp-report";
import { useEffect, useMemo, useState } from "react";
import { BookOpen, Download, Eye, FileText, Link2, MoreVertical, Printer, RefreshCcw, Search } from "lucide-react";
import { DetailDrawer } from "@/components/ui/detail-drawer";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SearchSelect, type SearchSelectOption } from "@/components/ui/search-select";
import { ErpDatePicker } from "@/components/ui/erp-date-picker";
import { RoznamchaDayStep } from "@/features/roznamcha/components/roznamcha-date-nav";
import { ReportPageHeader } from "@/components/reports/report-page-header";
import { ReportTd, ReportTh } from "@/components/reports/report-primitives";
import type { SupportedLanguage } from "@/lib/i18n/languages";
import { t } from "@/lib/i18n/ui";
import { translateHeader } from "@/lib/i18n/table-headers";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { cn } from "@/lib/utils";
import { apiGet } from "@/lib/api/client";
import {
  getRoznamchaEntry,
  listRoznamchaEntries,
  type RoznamchaEntryRow,
  type RoznamchaLineRow,
  type RoznamchaType
} from "@/features/roznamcha/roznamcha-api";
import { EMPTY_REPORT_PARAMS, ReportParamFields, matchesReportParams, type ReportParams } from "@/features/reports/components/report-param-fields";
import { parseNarration } from "@/lib/accounting/narration-parser";
import { openA4ReportWindow } from "@/lib/reports/open-a4-report-window";
import { Th } from "@/components/ui/translated-th";

type SessionInfo = {
  roles?: string[];
  permissions?: string[];
  scopes: {
    countryIds: string[];
    countryBranchIds: string[];
    cityBranchIds: string[];
    isSuperAdmin: boolean;
  };
};

async function fetchSessionInfo() {
  return apiGet<SessionInfo>("/api/erp/auth/session");
}

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

function monthStartIso() {
  const d = new Date();
  d.setDate(1);
  return d.toISOString().slice(0, 10);
}

function safeText(value: string | null | undefined) {
  const v = (value ?? "").toString().trim();
  return v ? v : "-";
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

function fmtNumber(value: number) {
  const n = Number.isFinite(value) ? value : 0;
  return n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function entryCountryName(row: RoznamchaEntryRow) {
  return row.countries?.name ?? "-";
}

function entryBranchName(row: RoznamchaEntryRow) {
  return row.city_branches?.name ?? row.country_branches?.name ?? "-";
}

function entryBranchId(row: RoznamchaEntryRow) {
  return row.city_branch_id ?? row.country_branch_id ?? "";
}

function buildCountryOption(row: RoznamchaEntryRow): SearchSelectOption | null {
  if (!row.country_id) return null;
  const label = row.countries?.name ?? row.country_id;
  return { value: row.country_id, label, keywords: label };
}

function buildBranchOption(row: RoznamchaEntryRow): SearchSelectOption | null {
  const id = entryBranchId(row);
  if (!id) return null;
  const label = entryBranchName(row);
  const keywords = [label, row.city_branches?.code, row.country_branches?.code].filter(Boolean).join(" ");
  return { value: id, label, keywords };
}

function normalizeQuery(value: string) {
  return String(value || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function RoznamchaReportView({
  lang,
  pageTitle,
  typeFilter
}: {
  lang: SupportedLanguage;
  pageTitle: string;
  typeFilter: RoznamchaType;
}) {
  const router = useRouter();
  const activeLang = useActiveLanguage(lang);
  const effectiveLang = activeLang;
  const th = (s: string) => translateHeader(effectiveLang, s);
  const [loading, setLoading] = useState(true);
  const [entries, setEntries] = useState<RoznamchaEntryRow[]>([]);
  const [sessionInfo, setSessionInfo] = useState<SessionInfo | null>(null);

  const canViewUsd = useMemo(() => mayViewUsd(sessionInfo), [sessionInfo]);

  const [fromDate, setFromDate] = useState(monthStartIso());
  const [toDate, setToDate] = useState(todayIso());
  const [countryId, setCountryId] = useState<string>("all");
  const [branchId, setBranchId] = useState<string>("all");
  const [q, setQ] = useState("");
  const [params, setParams] = useState<ReportParams>(EMPTY_REPORT_PARAMS);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  const [selectedId, setSelectedId] = useState("");
  const [selectedLoading, setSelectedLoading] = useState(false);
  const [selectedHeader, setSelectedHeader] = useState<RoznamchaEntryRow | null>(null);
  const [selectedLines, setSelectedLines] = useState<RoznamchaLineRow[]>([]);
  const [selectedTotals, setSelectedTotals] = useState<{ lines: number; debit: number; credit: number } | null>(null);

  async function loadData() {
    setLoading(true);
    try {
      const info = await fetchSessionInfo();
      setSessionInfo(info);

      // Default filters (country/branch) for non-super roles to avoid "empty" screens.
      if (!info.scopes.isSuperAdmin) {
        const nextCountry = info.scopes.countryIds[0] ?? "";
        const nextBranch = info.scopes.cityBranchIds[0] ?? info.scopes.countryBranchIds[0] ?? "";
        if (nextCountry) setCountryId(nextCountry);
        if (nextBranch) setBranchId(nextBranch);
      }

      const res = await listRoznamchaEntries({
        countryId: info.scopes.isSuperAdmin ? null : info.scopes.countryIds[0] ?? null,
        countryBranchId: info.scopes.isSuperAdmin ? null : info.scopes.countryBranchIds[0] ?? null,
        cityBranchId: info.scopes.isSuperAdmin ? null : info.scopes.cityBranchIds[0] ?? null,
        lang: effectiveLang
      });

      setEntries(res.entries ?? []);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadData();

    const handleSaved = () => {
      void loadData();
    };

    window.addEventListener("erp:posting-saved", handleSaved);
    window.addEventListener("erp:posting-deleted", handleSaved);
    return () => {
      window.removeEventListener("erp:posting-saved", handleSaved);
      window.removeEventListener("erp:posting-deleted", handleSaved);
    };
    // effectiveLang: re-fetch so narration/description re-resolve in the newly selected language.
  }, [effectiveLang]);

  const countryOptions = useMemo(() => {
    const map = new Map<string, SearchSelectOption>();
    for (const row of entries) {
      const opt = buildCountryOption(row);
      if (opt) map.set(opt.value, opt);
    }
    return Array.from(map.values()).sort((a, b) => a.label.localeCompare(b.label));
  }, [entries]);

  const branchOptions = useMemo(() => {
    const map = new Map<string, SearchSelectOption>();
    for (const row of entries) {
      const opt = buildBranchOption(row);
      if (opt) map.set(opt.value, opt);
    }
    return Array.from(map.values()).sort((a, b) => a.label.localeCompare(b.label));
  }, [entries]);

  const filteredEntries = useMemo(() => {
    const from = fromDate;
    const to = toDate;
    const needle = normalizeQuery(q);
    return entries
      .filter((row) => {
        if (typeFilter === "super_admin") {
          return true;
        }
        if (typeFilter === "country") {
          return row.type === "country" || row.type === "branch";
        }
        return row.type === "branch";
      })
      .filter((row) => {
        if (countryId !== "all" && row.country_id !== countryId) return false;
        if (branchId !== "all" && entryBranchId(row) !== branchId) return false;
        if (from && row.entry_date < from) return false;
        if (to && row.entry_date > to) return false;
        const line = row.roznamcha_lines?.[0];
        if (!matchesReportParams({ currency: row.countries?.currency_code, amount: line ? Number(line.debit || line.credit || 0) : null }, params)) return false;
        if (!needle) return true;
        const hay = normalizeQuery(
          [
            row.journal_no,
            row.voucher_no,
            row.reference_no,
            row.narration,
            entryCountryName(row),
            entryBranchName(row),
            row.profiles?.full_name
          ]
            .filter(Boolean)
            .join(" ")
        );
        return hay.includes(needle);
      })
      .sort((a, b) => (a.entry_date === b.entry_date ? a.voucher_no.localeCompare(b.voucher_no) : b.entry_date.localeCompare(a.entry_date)));
  }, [branchId, countryId, entries, fromDate, params, q, toDate, typeFilter]);

  const summary = useMemo(() => {
    const countries = new Set(filteredEntries.map((row) => row.country_id ?? entryCountryName(row)));
    
    let totalDebit = 0;
    let totalCredit = 0;
    
    for (const row of filteredEntries) {
      const firstLine = row.roznamcha_lines?.[0];
      if (firstLine) {
        const amt = Number(firstLine.debit || firstLine.credit || 0);
        const type = firstLine.payment_entry_type || "";
        const isDebit = ["cash_receipt", "bank_deposit", "debit"].includes(type);
        if (isDebit) {
          totalDebit += amt;
        } else {
          totalCredit += amt;
        }
      }
    }

    return {
      countries: countries.size,
      entries: filteredEntries.length,
      debit: totalDebit,
      credit: totalCredit,
      balance: totalDebit - totalCredit
    };
  }, [filteredEntries]);

  function applyFilters() {
    void 0;
  }

  function resetFilters() {
    setFromDate(monthStartIso());
    setToDate(todayIso());
    setCountryId(sessionInfo?.scopes.isSuperAdmin ? "all" : sessionInfo?.scopes.countryIds[0] ?? "all");
    setBranchId(sessionInfo?.scopes.isSuperAdmin ? "all" : sessionInfo?.scopes.cityBranchIds[0] ?? sessionInfo?.scopes.countryBranchIds[0] ?? "all");
    setQ("");
    setParams(EMPTY_REPORT_PARAMS);
  }

  async function selectEntry(id: string) {
    setSelectedId(id);
    setSelectedLoading(true);
    try {
      const res = await getRoznamchaEntry(id, effectiveLang);
      setSelectedHeader(res.header);
      setSelectedLines(res.lines ?? []);
      setSelectedTotals(res.totals ?? null);
    } finally {
      setSelectedLoading(false);
    }
  }

  const selectedLedgerId = useMemo(
    () => selectedLines.find((line) => line.ledger_id)?.ledger_id ?? selectedLines.find((line) => line.account_id)?.account_id ?? null,
    [selectedLines]
  );
  const selectedAccountId = useMemo(() => selectedLines.find((line) => line.account_id)?.account_id ?? null, [selectedLines]);

  function exportCsv() {
    if (!selectedHeader) return;

    const headerRow = [
      "Entry Date",
      "Type",
      "Voucher No",
      "Journal No",
      "Country",
      "Branch",
      "Payment Type",
      "Ledger",
      "Account",
      "Details",
      "Currency",
      "Debit",
      "Credit",
      ...(canViewUsd ? ["USD Rate", "USD Amount"] : [])
    ];

    const rows = selectedLines.map((l) => [
      selectedHeader.entry_date,
      selectedHeader.type,
      selectedHeader.voucher_no,
      selectedHeader.journal_no,
      entryCountryName(selectedHeader),
      entryBranchName(selectedHeader),
      l.payment_entry_type,
      l.ledgers ? `${l.ledgers.code} - ${l.ledgers.name}` : "",
      l.accounts ? `${l.accounts.code} - ${l.accounts.name}` : "",
      l.description ?? "",
      l.currency,
      l.debit ? String(l.debit) : "",
      l.credit ? String(l.credit) : "",
      ...(canViewUsd ? [l.usd_rate ? String(l.usd_rate) : "", l.usd_amount ? String(l.usd_amount) : ""] : [])
    ]);

    const csv = [headerRow, ...rows]
      .map((r) => r.map((c) => csvEscape(String(c ?? ""))).join(","))
      .join("\r\n");

    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", `roznamcha-entry-${selectedHeader.voucher_no}.csv`);
    link.style.visibility = "hidden";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }

  function buildSelectedRows(mode: "voucher" | "journal") {
    if (!selectedHeader) return [];

    const rowsForPrint: { label: string; value: string }[] = [
      { label: th("Voucher Type"), value: selectedHeader.type },
      { label: th("Date"), value: selectedHeader.entry_date },
      { label: th("Country"), value: entryCountryName(selectedHeader) },
      { label: th("Branch"), value: entryBranchName(selectedHeader) },
      { label: th("Voucher No"), value: selectedHeader.voucher_no },
      { label: th("Journal No"), value: selectedHeader.journal_no },
      { label: th("Narration"), value: selectedHeader.narration ?? "" },
      { label: th("Status"), value: selectedHeader.status ?? "" }
    ];

    selectedLines.forEach((line, index) => {
      rowsForPrint.push({
        label: `${th("Line")} ${index + 1}`,
        value: [
          line.payment_entry_type,
          line.ledgers ? `${line.ledgers.code} - ${line.ledgers.name}` : "",
          line.accounts ? `${line.accounts.code} - ${line.accounts.name}` : "",
          line.description,
          line.debit ? `Dr ${fmtNumber(Number(line.debit))}` : "",
          line.credit ? `Cr ${fmtNumber(Number(line.credit))}` : "",
          line.currency,
          (canViewUsd && line.usd_amount) ? `USD ${fmtNumber(Number(line.usd_amount))}` : ""
        ]
          .filter(Boolean)
          .join("  |  ")
      });
    });

    return rowsForPrint;
  }

  function openSelectedReport(autoPrint: boolean, mode: "voucher" | "journal") {
    if (!selectedHeader) return;
    if (mode === "voucher") {
      const totalDr = selectedLines.reduce((sum, l) => sum + (Number(l.debit || 0)), 0);
      const totalCr = selectedLines.reduce((sum, l) => sum + (Number(l.credit || 0)), 0);
      const firstLine = (selectedLines[0] || {}) as any;
      // Preserve the entry's EXACT split pattern: ALL DR legs and ALL CR legs - never collapsed, never recomputed.
      // One entry may have 1 DR vs 10 CR (or the reverse, or a flat journal). The printed voucher mirrors whatever the entry carries.
      const drLines = (selectedLines as any[]).filter((l) => Number(l.debit || 0) > 0).map((l) => ({
        code: l.account_number || l.account_code || null,
        name: l.accounts?.name || l.ledgers?.name || null,
        amount: Number(l.debit || 0),
        narration: l.description || null,
      }));
      const crLines = (selectedLines as any[]).filter((l) => Number(l.credit || 0) > 0).map((l) => ({
        code: l.account_number || l.account_code || null,
        name: l.accounts?.name || l.ledgers?.name || null,
        amount: Number(l.credit || 0),
        narration: l.description || null,
      }));
      const drLine = drLines[0] as any | undefined;
      const crLine = crLines[0] as any | undefined;
      const header: any = selectedHeader || {};
      const chequeType = (header.payment_method || header.voucher_type || "").toLowerCase();
      const isCheque = /cheque|check/.test(chequeType) || Boolean(header.cheque_no);
      openRoznamchaVoucherPrintReport({
        data: {
          receiptNo: selectedHeader.voucher_no || "-",
          date: selectedHeader.entry_date || new Date().toISOString(),
          accountNo: firstLine.account_number || firstLine.account_id || "-",
          accountName: firstLine.accounts?.name || firstLine.ledgers?.name || selectedHeader.voucher_no || "-",
          paidBy: firstLine.accounts?.name || firstLine.ledgers?.name || selectedHeader.voucher_no || "-",
          amount: Math.max(totalDr, totalCr, 0),
          currency: firstLine.currency || "",
          narration: firstLine.description || selectedHeader.narration || "",
          type: totalDr > 0 ? "payment" : "receipt",
          // 2026-11: DR / CR, cheque / bank and reference carried through when present on the entry. All fields are optional:
          // a missing field is omitted entirely from the printed voucher - nothing is fabricated or hard-coded.
          drAccountCode: drLine?.code ?? null,
          drAccountName: drLine?.name ?? null,
          crAccountCode: crLine?.code ?? null,
          crAccountName: crLine?.name ?? null,
          drLines,
          crLines,
          chequeNo: header.cheque_no || header.cheque_number || null,
          chequeDate: header.cheque_date || null,
          bankName: header.bank_name || header.bank?.name || null,
          bankBranchName: header.bank_branch_name || header.bank?.branch_name || null,
          referenceNo: header.reference_no || firstLine.manual_reference_number || null,
          chequeStatus: isCheque ? (totalDr > 0 ? "issued" : "received") : null,
        },
        companyInfo: {
          branch: entryBranchName(selectedHeader) || entryCountryName(selectedHeader) || "",
          printedBy: ""
        },
        lang,
        autoPrint,
      });
      return;
    }

    openA4ReportWindow({
      title: th("Roznamcha Journal"),
      subtitle: `${selectedHeader.voucher_no} · ${selectedHeader.entry_date} · ${entryCountryName(selectedHeader)}`,
      rows: buildSelectedRows(mode),
      autoPrint,
      lang
    });
  }

  function openSelectedLedger() {
    if (!selectedLedgerId) return;
    router.push(`/dashboard/ledger/general-report?ledgerId=${encodeURIComponent(selectedLedgerId)}`);
  }

  function openSelectedAccount() {
    if (!selectedAccountId) return;
    router.push(`/dashboard/new-entry/accounts/general-report?accountId=${encodeURIComponent(selectedAccountId)}`);
  }

  function openSelectedEntry() {
    const el = document.getElementById("roznamcha-entries-table");
    el?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  const toneDebit = "text-red-600";
  const toneCredit = "text-blue-600";

  return (
    <div className="space-y-4">
      <ReportPageHeader
        title={pageTitle}
        subtitle={`${t(lang, "roz.report_subtitle")} · ${th("Compact accounting report")}`}
        actions={
          <>
            <span className="rounded-full border bg-background px-3 py-1 text-xs text-muted-foreground">
              {th("Generated Date")}: <b className="text-foreground">{new Date().toLocaleString()}</b>
            </span>
            <Button type="button" variant="outline" onClick={() => setFiltersOpen((v) => !v)}>
              <Search className="h-4 w-4" aria-hidden />
              <span className="ms-2">{filtersOpen ? th("Hide Filters") : th("Search / Filters")}</span>
            </Button>
            <Button type="button" variant="outline" onClick={() => openSelectedReport(false, "journal")} disabled={!selectedHeader}>
              <Printer className="h-4 w-4" aria-hidden />
              <span className="ms-2">{t(lang, "report.print_preview", "Print Preview")}</span>
            </Button>

            <JournalPrintButton
              title={th("Roznamcha General Journal Report")}
              subtitle={th("Complete Daily Cash & Transaction Register")}
              columns={[
                { key: "voucher_no", label: th("Voucher No"), align: "center" },
                { key: "entry_date", label: th("Date"), align: "center", format: "date" },
                { key: "countryName", label: th("Country"), align: "left" },
                { key: "branchName", label: th("Branch"), align: "left" },
                { key: "roznamcha_type", label: th("Category"), align: "left" },
                { key: "currency_code", label: th("Cur"), align: "center" },
                { key: "debit", label: th("Debit"), align: "right", format: "currency" },
                { key: "credit", label: th("Credit"), align: "right", format: "currency" },
                { key: "remarks", label: th("Description / Narration"), align: "left" }
              ]}
              rows={filteredEntries.map(e => ({
                ...e,
                countryName: entryCountryName(e),
                branchName: entryBranchName(e),
                debit: e.roznamcha_lines?.reduce((s, l) => s + (Number(l.debit) || 0), 0) || 0,
                credit: e.roznamcha_lines?.reduce((s, l) => s + (Number(l.credit) || 0), 0) || 0,
              }))}
              summary={{
                totalEntries: summary.entries,
                totalDebit: summary.debit,
                totalCredit: summary.credit,
                balance: summary.balance
              }}
              orientation="landscape"
            />

            <div id="roznamcha-actions-menu" className="relative">
              <Button type="button" variant="outline" onClick={() => setMenuOpen((v) => !v)}>
                <MoreVertical className="h-4 w-4" aria-hidden />
                <span className="ms-2">{th("Actions")}</span>
              </Button>
              {menuOpen ? (
                <div className="absolute right-0 top-full z-20 mt-2 w-60 overflow-hidden rounded-xl border bg-background shadow-xl">
                  <button type="button" className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-muted" onClick={() => openSelectedReport(true, "journal")}>
                    <Printer className="h-4 w-4 text-muted-foreground" />
                    {th("Print")}
                  </button>
                  <button type="button" className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-muted" onClick={() => openSelectedReport(false, "journal")}>
                    <DownloadActionIcon className="h-4 w-4 text-muted-foreground" />
                    {th("PDF Export")}
                  </button>
                  <button type="button" className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-muted" onClick={exportCsv}>
                    <DownloadActionIcon className="h-4 w-4 text-muted-foreground" />
                    {th("Excel Export")}
                  </button>
                  <button type="button" className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-muted" onClick={() => openSelectedReport(false, "voucher")}>
                    <Eye className="h-4 w-4 text-muted-foreground" />
                    {th("View Voucher")}
                  </button>
                  <button type="button" className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-muted" onClick={openSelectedLedger}>
                    <BookOpen className="h-4 w-4 text-muted-foreground" />
                    {th("Open Ledger")}
                  </button>
                  <button type="button" className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-muted" onClick={() => openSelectedReport(true, "journal")}>
                    <FileText className="h-4 w-4 text-muted-foreground" />
                    {th("View Journal")}
                  </button>
                  <button type="button" className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-muted" onClick={openSelectedEntry}>
                    <Link2 className="h-4 w-4 text-muted-foreground" />
                    {th("Open Roznamcha Entry")}
                  </button>
                  <button type="button" className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-muted" onClick={openSelectedAccount}>
                    <Search className="h-4 w-4 text-muted-foreground" />
                    {th("View Account")}
                  </button>
                </div>
              ) : null}
            </div>
          </>
        }
      />

      <div className="grid gap-4 xl:grid-cols-[1.05fr_0.95fr]">
      {filtersOpen ? (
        <Card className="border-slate-200/80 shadow-sm xl:col-span-2">
          <CardContent className="p-4">
            <div className="grid gap-3 xl:grid-cols-[minmax(240px,1fr)_220px_220px_260px_minmax(240px,1fr)_auto] xl:items-end">
              <div className="space-y-1">
                <Label className="text-[11px] text-muted-foreground">{t(lang, "datepick.date_range", "Date Range")}</Label>
                <div className="flex flex-wrap items-center gap-1.5">
                  <ErpDatePicker
                    mode="range"
                    lang={effectiveLang}
                    size="sm"
                    value={{ from: fromDate || null, to: toDate || null }}
                    onApply={(v) => {
                      setFromDate(v.from ?? monthStartIso());
                      setToDate(v.to ?? todayIso());
                    }}
                  />
                  {/* Previous / Next day and Today: jump the report to one day (From = To) */}
                  <RoznamchaDayStep lang={effectiveLang} day={toDate || fromDate} onDay={(iso) => { setFromDate(iso); setToDate(iso); }} />
                </div>
              </div>
              <SearchSelect
                label={t(lang, "roz.country")}
                value={countryId}
                placeholder={t(lang, "roz.all")}
                options={[{ value: "all", label: t(lang, "roz.all") }, ...countryOptions]}
                disabled={loading || !sessionInfo?.scopes.isSuperAdmin}
                onValueChange={(v) => {
                  setCountryId(v);
                  setBranchId("all");
                }}
              />
              <SearchSelect
                label={t(lang, "roz.branch")}
                value={branchId}
                placeholder={t(lang, "roz.all")}
                options={[{ value: "all", label: t(lang, "roz.all") }, ...branchOptions]}
                disabled={loading}
                onValueChange={setBranchId}
              />
              <div className="space-y-1">
                <Label className="text-[11px] text-muted-foreground">{t(lang, "roz.search")}</Label>
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input className="h-9 pl-9 text-sm" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t(lang, "roz.search_placeholder")} />
                </div>
              </div>
              <div className="flex flex-wrap gap-2 xl:justify-end">
                <Button type="button" size="sm" onClick={applyFilters} disabled={loading}>
                  {t(lang, "rozrep.apply_filter", "Apply")}
                </Button>
                <Button type="button" size="sm" variant="secondary" onClick={resetFilters} disabled={loading}>
                  {t(lang, "rozrep.reset_filter", "Reset")}
                </Button>
              </div>
            </div>
            <div className="mt-3"><ReportParamFields lang={effectiveLang} showDates={false} value={params} onChange={setParams} currencies={entries.map((e) => e.countries?.currency_code ?? "")} /></div>
          </CardContent>
        </Card>
      ) : null}

      <div className="grid gap-3 md:grid-cols-2 xl:col-span-2 xl:grid-cols-5">
        <StatCard label={t(lang, "rozrep.total_entries", "Entries")} value={String(summary.entries)} tone="text-slate-950 dark:text-slate-100" />
        <StatCard label={t(lang, "rozrep.country", "Countries")} value={String(summary.countries)} tone="text-sky-700" />
        <StatCard label={t(lang, "bankroz.total_debit", "Debit Total")} value={fmtNumber(summary.debit)} tone="text-rose-600" />
        <StatCard label={t(lang, "bankroz.total_credit", "Credit Total")} value={fmtNumber(summary.credit)} tone="text-emerald-600" />
        <StatCard label={t(lang, "jrn.net_balance", "Remaining Balance")} value={fmtNumber(summary.balance)} tone="text-slate-950 dark:text-slate-100" />
      </div>

      <Card id="roznamcha-entries-table" className="border-slate-200/80 shadow-sm">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">{t(lang, "roz.entries")}</CardTitle>
          </CardHeader>
          <CardContent className="pt-0">
            <div className="overflow-x-auto rounded-md border">
              <table className="w-full min-w-[820px] border-collapse text-xs">
                <thead className="bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-200 border-b border-slate-200 dark:border-slate-700 font-bold uppercase tracking-wider">
                  <tr>
                    <ReportTh>{t(lang, "roz.date")}</ReportTh>
                    <ReportTh>{t(lang, "roz.voucher_no")}</ReportTh>
                    <ReportTh>{t(lang, "roz.journal_no")}</ReportTh>
                    <ReportTh>{t(lang, "roz.country")}</ReportTh>
                    <ReportTh>{t(lang, "roz.branch")}</ReportTh>
                    <ReportTh className="text-start">{t(lang, "roz.narration")}</ReportTh>
                    <ReportTh>{t(lang, "roz.status")}</ReportTh>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <tr>
                      <td colSpan={7} className="p-4 text-center text-sm text-muted-foreground">
                        {th("Loading...")}
                      </td>
                    </tr>
                  ) : filteredEntries.length ? (
                    filteredEntries.map((row, idx) => {
                      const active = row.id === selectedId;
                      return (
                        <tr
                          key={row.id}
                          className={cn(
                            "cursor-pointer border-t hover:bg-muted/40",
                            idx % 2 ? "bg-muted/10" : "bg-background",
                            active ? "bg-primary/10" : ""
                        )}
                        onClick={() => selectEntry(row.id).catch(() => null)}
                      >
                          <ReportTd className="text-center whitespace-nowrap">{row.entry_date}</ReportTd>
                          <ReportTd className="text-center font-mono whitespace-nowrap">{row.voucher_no}</ReportTd>
                          <ReportTd className="text-center font-mono whitespace-nowrap">{row.journal_no}</ReportTd>
                          <ReportTd className="whitespace-nowrap">{entryCountryName(row)}</ReportTd>
                          <ReportTd className="whitespace-nowrap">{entryBranchName(row)}</ReportTd>
                          <ReportTd className="max-w-[280px] text-start">
                            <div className="truncate">{safeText(row.narration)}</div>
                          </ReportTd>
                          <ReportTd className="text-center whitespace-nowrap">{safeText(row.status)}</ReportTd>
                        </tr>
                      );
                    })
                  ) : (
                    <tr>
                      <td colSpan={7} className="p-4 text-center text-sm text-muted-foreground">
                        {t(lang, "roz.no_entries")}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      </div>

      <DetailDrawer
        isOpen={selectedHeader !== null}
        onClose={() => {
          setSelectedHeader(null);
          setSelectedId("");
        }}
        title={`Voucher: ${selectedHeader?.voucher_no || "Details"}`}
        subtitle={`Roznamcha entry · Date: ${selectedHeader?.entry_date || "-"}`}
        actions={
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => openSelectedReport(false, "voucher")}
            >
              <Eye className="h-3.5 w-3.5 mr-1" /> {th("PDF Preview")}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => openSelectedReport(true, "voucher")}
            >
              <Printer className="h-3.5 w-3.5 mr-1" /> Print
            </Button>
          </div>
        }
      >
        {selectedHeader && (
          <div className="space-y-6">
            <div className="grid gap-3 sm:grid-cols-2">
              <KV k="Voucher No" v={selectedHeader.voucher_no || "-"} />
              <KV k="Journal No" v={selectedHeader.journal_no || "-"} />
              <KV k="Voucher Type" v={selectedHeader.type || "-"} />
              <KV k="Entry Date" v={selectedHeader.entry_date || "-"} />
              <KV k="Country" v={entryCountryName(selectedHeader)} />
              <KV k="Branch Office" v={entryBranchName(selectedHeader)} />
              <KV k="Status" v={selectedHeader.status || "-"} />
              <KV k="Created By" v={selectedHeader.profiles?.full_name || "-"} />
            </div>

            <div className="rounded-lg border p-4 bg-muted/20 space-y-1 dark:bg-slate-900/50 dark:border-slate-800">
              <span className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider">{th("Narration / Details")}</span>
              <p className="text-xs text-foreground font-medium leading-relaxed">{selectedHeader.narration || "No narration provided."}</p>
            </div>

            <div className="space-y-2">
              <h3 className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider">{th("Transaction Ledger Postings")}</h3>
              <div className="overflow-x-auto rounded-lg border dark:border-slate-800">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-200 border-b border-slate-200 dark:border-slate-700">
                    <tr>
                      <Th className="px-3 py-2">Type</Th>
                      <Th className="px-3 py-2">Account Code & Name</Th>
                      <Th className="px-3 py-2 text-right">Debit</Th>
                      <Th className="px-3 py-2 text-right">Credit</Th>
                      {canViewUsd && <Th className="px-3 py-2 text-right">USD Amount</Th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y dark:divide-slate-800">
                    {selectedLines.map((line, idx) => (
                      <tr key={idx} className="hover:bg-slate-50/50 dark:hover:bg-slate-900/40">
                        <td className="px-3 py-2 font-medium capitalize">{line.payment_entry_type}</td>
                        <td className="px-3 py-2">
                          <div className="font-bold text-slate-800 dark:text-slate-200">
                            {line.accounts ? `${line.accounts.code} - ${line.accounts.name}` : line.account_id}
                          </div>
                          {line.ledgers && (
                            <div className="text-[11px] text-muted-foreground">{th("Ledger")}: {line.ledgers.code} - {line.ledgers.name}</div>
                          )}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-rose-600">
                          <CurrencyText text={line.debit ? `${selectedHeader.countries?.currency_code || "—"} ${fmtNumber(Number(line.debit))}` : "-"} />
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-emerald-600">
                          <CurrencyText text={line.credit ? `${selectedHeader.countries?.currency_code || "—"} ${fmtNumber(Number(line.credit))}` : "-"} />
                        </td>
                        {canViewUsd && (
                          <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            {line.usd_amount ? `$${fmtNumber(Number(line.usd_amount))}` : "-"}
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {selectedTotals && (
              <div className="grid grid-cols-2 gap-3 bg-slate-50 p-4 rounded-xl border dark:bg-slate-900/30 dark:border-slate-800">
                <div>
                  <span className="text-[11px] font-bold text-muted-foreground uppercase">{th("Debit Total")}</span>
                  <div className="text-sm font-extrabold text-rose-600 mt-0.5"><CurrencyName code={selectedHeader.countries?.currency_code || "—"} /> {fmtNumber(selectedTotals.debit)}</div>
                </div>
                <div>
                  <span className="text-[11px] font-bold text-muted-foreground uppercase">{th("Credit Total")}</span>
                  <div className="text-sm font-extrabold text-emerald-600 mt-0.5"><CurrencyName code={selectedHeader.countries?.currency_code || "—"} /> {fmtNumber(selectedTotals.credit)}</div>
                </div>
              </div>
            )}
          </div>
        )}
      </DetailDrawer>
    </div>
  );
}

function KV({ k, v }: { k: string; v: string }) {
  return (
    <div className="rounded-lg border bg-background p-3 text-xs">
      <div className="text-[11px] font-semibold text-muted-foreground">{k}</div>
      <div className="mt-1 font-semibold">{v}</div>
    </div>
  );
}

function StatCard({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <Card className="border-slate-200/80 shadow-sm">
      <CardContent className="p-3">
        <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">{label}</div>
        <div className={cn("mt-1 text-xl font-semibold leading-none tracking-tight", tone)}>{value}</div>
      </CardContent>
    </Card>
  );
}

