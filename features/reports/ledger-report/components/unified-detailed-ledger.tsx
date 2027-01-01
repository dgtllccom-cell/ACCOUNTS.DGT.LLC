"use client";

import { CheckTable, TableSettings, useCheckTable } from "@/components/bill-check/check-table";
import { LedgerList, StatementHead, StatementPaper, useAccountFacts } from "@/components/ledger/statement-screen";
import type { Cell, Column, Row } from "@/lib/bill-check/sections";
import { CHECK_CSS, CHECK_PHONE_CSS } from "@/lib/bill-check/style";
import { useUsdRates } from "@/lib/purchase-ui/use-usd-rates";
import { orderLedgerList, type AccountLedger } from "@/lib/reports/ledger-list";
import { sideOf, type StatementData } from "@/lib/reports/ledger-paper";
import { localizeGoods, localizeName } from "@/lib/i18n/transliteration";
import React, { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { SearchSelect, type SearchSelectOption } from "@/components/ui/search-select";
import { buildLedgerStatementPrintHtml, type LedgerPrintData, type LedgerPrintOrientation } from "@/lib/reports/ledger-statement-print";
import { printStore } from "@/lib/store/print-store";
import { renderPaginatedPdf } from "@/lib/reports/pdf-paginate";
import { t as centralT } from "@/lib/i18n/ui";
import { resolveLedgerBranding } from "@/lib/reports/resolve-ledger-branding";
import {
  getLedgerStatement,
  listLedgerReportLedgers,
  type LedgerLookupRow,
  type LedgerStatementLine
} from "@/features/reports/ledger-report/ledger-report-api";
import { ArrowLeft, Download, Loader2, MoreVertical, Printer, RefreshCw, Search } from "lucide-react";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { translateHeader } from "@/lib/i18n/table-headers";
import { ErpDatePicker } from "@/components/ui/erp-date-picker";
import { translateValue } from "@/lib/i18n/table-values";
import { rtlLanguages } from "@/lib/i18n/languages";
import { postingDetailLines, postingTypeLabel } from "@/lib/roznamcha/posting-view";
import { PostingBookCell, PostingDetailsCell, PostingTypeCell } from "@/components/ledger/posting-cells";
import type { LedgerBillKind } from "@/lib/reports/detailed-ledger-source";

type SessionInfo = {
  user: { id: string; email: string | null; fullName: string | null };
  roles: string[];
};

function fmt(n: number) {
  return Number.isFinite(n)
    ? n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    : "0.00";
}

const BILL_TYPES: Record<LedgerBillKind, [string, string]> = {
  local_purchase: ["B / LP", "Local Purchase"],
  purchase_booking: ["B / PB", "Purchase Booking"],
  local_sales: ["B / LS", "Local Sales"],
  sales_booking: ["B / SB", "Sales Booking"],
};

const statementSerial = (line: LedgerStatementLine) => line.entrySerialNo || line.branchSerialNo;
const statementReference = (line: LedgerStatementLine) => line.bill?.number || line.billNo || line.referenceNo;

function LedgerCodeDetails({ code, details }: { code: string | null | undefined; details: [string, string | null | undefined][] }) {
  const [open, setOpen] = useState(false);
  const present = details.filter(([, value]) => value);
  if (!present.length) return <bdi dir="ltr">{code || "—"}</bdi>;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" className="rounded px-1 font-mono underline decoration-dotted underline-offset-2 focus-visible:ring-2 focus-visible:ring-blue-500"
          aria-label={code || present[0][0]} onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}
          onClick={(e) => { e.preventDefault(); setOpen(true); }}>
          <bdi dir="ltr">{code || "—"}</bdi>
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-max max-w-[90vw] p-3 text-sm" onOpenAutoFocus={(e) => e.preventDefault()}>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
          {present.map(([label, value]) => (
            <React.Fragment key={label}>
              <dt className="text-slate-500">{label}</dt>
              <dd className="m-0 font-semibold"><bdi>{value}</bdi></dd>
            </React.Fragment>
          ))}
        </dl>
      </PopoverContent>
    </Popover>
  );
}

export function UnifiedDetailedLedgerView() {
  const router = useRouter();
  const lang = useActiveLanguage();
  const tr = (label: string) => translateHeader(lang, label);
  const tv = (value: string | null | undefined) => translateValue(lang, value);
  const isRtl = rtlLanguages.includes(lang);

  const L = (key: string, fallback: string) => centralT(lang as never, key as never, fallback);
  const entryBook = (line: LedgerStatementLine) => line.sourceTable === "ledger_posting_batches"
    ? tr("Opening Balance") : L("ldg.business_roznamcha", "Business Roznamcha");
  const entryKind = (line: LedgerStatementLine) => {
    const kind = line.bill?.kind ?? line.category;
    return kind && kind !== "other" && kind !== "opening" ? L(`ldg.cat_${kind}`, BILL_TYPES[kind as LedgerBillKind]?.[1] ?? kind) : "";
  };
  const postingLines = (line: LedgerStatementLine) => line.posting
    ? postingDetailLines(line.posting, { currency: line.currency, amount: line.debit || line.credit || 0, usdAmount: line.usdAmount, usdRate: line.usdRate, canSeeUsd: isSuperAdmin }, lang, (goods) => localizeGoods(goods, lang))
    : [];
  const typeText = (line: LedgerStatementLine) => {
    const type = (line.posting && postingTypeLabel(line.posting, lang)) || entryKind(line) || entryBook(line);
    return line.posting?.bank ? `${type} · ${line.posting.bank}` : type;
  };
  const numberText = (line: LedgerStatementLine) => line.posting?.number || statementReference(line);
  const statementDescription = (line: LedgerStatementLine) => postingLines(line).join(" · ") || line.description || "";

  const [sessionInfo, setSessionInfo] = useState<SessionInfo | null>(null);
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);

  // Role scope drives the header badge/subtitle and, crucially, whether the USD
  // conversion is shown: USD columns + the "In USD" panel are Super-Admin-only;
  // Country/Branch roles see their local currency only (owner rule, matches the
  // approved prototype d1/d2/d3).
  const scope: "super_admin" | "country" | "branch" = useMemo(() => {
    const roles = (sessionInfo?.roles ?? []).map((r) => String(r).toLowerCase());
    if (isSuperAdmin || roles.includes("super_admin")) return "super_admin";
    if (roles.some((r) => ["country_admin", "country_user"].includes(r))) return "country";
    return "branch";
  }, [sessionInfo, isSuperAdmin]);
  const showUsd = scope === "super_admin";

  useEffect(() => {
    let active = true;
    fetch("/api/erp/auth/session", { credentials: "include" })
      .then((res) => res.json())
      .then((body: { ok?: boolean; data?: SessionInfo }) => {
        const info = body?.data ?? null;
        if (active) {
          setSessionInfo(info);
          setIsSuperAdmin(info?.roles?.includes("super_admin") || false);
        }
      })
      .catch(console.error);
    return () => {
      active = false;
    };
  }, []);

  // Date Filters — empty until an account loads, then auto-filled from the account's
  // first entry / start date through its last entry date so all entries are visible by default.
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [selectedLedgerId, setSelectedLedgerId] = useState<string | null>(null);

  // Extra Unified Filters (Country / Branch / User)
  const [filterType, setFilterType] = useState<"none" | "country" | "branch" | "user" | "debit" | "credit">("none");
  const [filterValue, setFilterValue] = useState("");

  // Ledger view type + 3-step scope (Admin -> Country -> Branch). "Full Ledger" = every ledger the signed-in role may see;
  // "Admin Ledger" = only ledgers whose own scope is super_admin (the existing ledger scope filter of the ledgers API).
  const [viewType, setViewType] = useState<"full" | "admin">("full");
  const [scopeCountry, setScopeCountry] = useState("");
  const [scopeBranch, setScopeBranch] = useState("");
  const [optionMeta, setOptionMeta] = useState<Record<string, { countryId: string; countryName: string; branchId: string; branchName: string }>>({});
  const [ledgerRows, setLedgerRows] = useState<LedgerLookupRow[]>([]);

  // Data
  const [header, setHeader] = useState<LedgerLookupRow | null>(null);
  const [lines, setLines] = useState<LedgerStatementLine[]>([]);
  // balance before fromDate (server-computed, on the account's normal side) — the running balance starts here
  const [openingBalance, setOpeningBalance] = useState(0);
  const [openingBalanceUsd, setOpeningBalanceUsd] = useState(0);
  /** another branch's / country's account: only the entries of the login's own branch / country are shown */
  const [onlyOwnEntries, setOnlyOwnEntries] = useState(false);
  /** open any account by number (another branch's opens with own entries only) */
  const [openNo, setOpenNo] = useState("");
  // "Ask to see the whole ledger" → a request in the Transfer & Handover Center (owner rule 1-Jan-2027)
  const [accessAsk, setAccessAsk] = useState<"idle" | "busy" | "sent">("idle");
  const [accessError, setAccessError] = useState("");
  const askWholeLedger = async () => {
    const ledgerId = header?.ledgerId;
    if (!ledgerId) return;
    const reason = typeof window === "undefined" ? "" : window.prompt(centralT(lang, "lgdet.access_reason", "Why do you need the whole ledger? (optional)")) ?? null;
    if (reason === null) return;
    setAccessAsk("busy"); setAccessError("");
    try {
      const res = await fetch("/api/erp/ledger-access", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ledgerId, reason }) });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.ok !== false) setAccessAsk("sent");
      else { setAccessAsk("idle"); setAccessError(json?.error?.message || centralT(lang, "lgdet.access_failed", "The request was not sent.")); }
    } catch {
      setAccessAsk("idle"); setAccessError(centralT(lang, "lgdet.access_failed", "The request was not sent."));
    }
  };
  const [loading, setLoading] = useState(false);
  const [ledgerOptions, setLedgerOptions] = useState<SearchSelectOption[]>([]);
  const [searchingLedgers, setSearchingLedgers] = useState(false);

  const loadStatement = async (targetLedgerId?: string | null, fDate?: string, tDate?: string, autoRange = false) => {
    const ledgerToFetch = targetLedgerId !== undefined ? targetLedgerId : selectedLedgerId;
    if (!ledgerToFetch) return;
    setLoading(true);
    try {
      const effectiveFrom = autoRange ? undefined : ((fDate !== undefined ? fDate : fromDate) || undefined);
      const effectiveTo = autoRange ? undefined : ((tDate !== undefined ? tDate : toDate) || undefined);
      const res = await getLedgerStatement({
        ledgerId: ledgerToFetch.split(","),
        fromDate: effectiveFrom,
        toDate: effectiveTo,
        limit: 2000,
        includeBillDetails: true,
        language: lang
      });
      if (res.found) {
        const fetchedLines = res.lines || [];
        setHeader(res.header);
        setLines(fetchedLines);
        setOpeningBalance(Number(res.totals?.openingBalance ?? 0) || 0);
        setOpeningBalanceUsd(Number((res.totals as any)?.openingBalanceUsd ?? 0) || 0);
        setOnlyOwnEntries(Boolean((res as any).onlyOwnEntries));
        setAccessAsk("idle"); setAccessError("");
        if (autoRange) {
          const today = new Date().toISOString().slice(0, 10);
          const dates = fetchedLines
            .map((l) => (l.entryDate || "").slice(0, 10))
            .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
            .sort();
          const accountStart = (res.header?.createdAt || "").slice(0, 10);
          const startDate = dates[0] || (/^\d{4}-\d{2}-\d{2}$/.test(accountStart) ? accountStart : today);
          const endDate = dates[dates.length - 1] || today;
          setFromDate(startDate);
          setToDate(endDate);
        }
      } else {
        setHeader(null);
        setLines([]);
        setOpeningBalance(0);
      }
    } catch (e) {
      console.error("Failed to load statement", e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    const fetchOptions = async () => {
      setSearchingLedgers(true);
      try {
        const res = await listLedgerReportLedgers({
          reportScope: isSuperAdmin ? "super_admin" : "country",
          limit: 2000,
          language: lang,
          ...(viewType === "admin" ? { scope: "super_admin" } : {})
        });
        if (active && res?.ledgers) {
          setLedgerRows(res.ledgers);
          const meta: Record<string, { countryId: string; countryName: string; branchId: string; branchName: string }> = {};
          const metaByKey = new Map<string, { countryId: string; countryName: string; branchId: string; branchName: string }>();
          const grouped = new Map<string, { label: string; keywords: string; ids: string[]; name: string; code: string; comp: string; cName: string; bName: string; phone: string; email: string; address: string; kind: string }>();
          for (const row of res.ledgers) {
            const key = row.accountId || row.accountCode || row.ledgerCode || row.ledgerId;
            if (!grouped.has(key)) {
              const code = row.accountCode || row.ledgerCode || "";
              const name = row.accountName || row.ledgerName || "";
              const curr = row.ledgerCurrency || "";
              const comp = row.companyName || "";
              const custNo = row.customerNumber || "";
              const rawCode = row.rawAccountCode || "";
              const refNo = row.manualReferenceNumber || "";
              const cName = row.countryName || "";
              const bName = row.cityBranchName || row.countryBranchName || "";
              const phone = row.contacts?.mobile || row.contacts?.phone || "";
              const email = row.contacts?.email || "";
              const address = row.address || [row.cityName, bName, cName].filter(Boolean).join(", ");
              const kind = row.accountKind || "Ledger Account";

              const label = `${code ? code + " — " : ""}${name}${curr ? ` (${curr})` : ""}${comp ? ` • ${comp}` : ""}`;
              const keywords = `${code} ${rawCode} ${refNo} ${custNo} ${name} ${comp} ${curr} ${cName} ${bName} ${kind} ${phone} ${email} ${address}`;

              grouped.set(key, {
                label,
                keywords,
                ids: [],
                name,
                code,
                comp,
                cName,
                bName,
                phone,
                email,
                address,
                kind
              });
            }
            grouped.get(key)!.ids.push(row.ledgerId);
            metaByKey.set(key, { countryId: row.countryId || "", countryName: row.countryName || "", branchId: row.cityBranchId || row.countryBranchId || "", branchName: row.cityBranchName || row.countryBranchName || "" });
          }
          for (const [key, g] of grouped) meta[g.ids.join(",")] = metaByKey.get(key)!;
          setOptionMeta(meta);
          const options = Array.from(grouped.values()).map((g) => ({
            value: g.ids.join(","),
            label: g.label,
            keywords: `${g.keywords} ${localizeName(g.name, lang)}`,
            primaryText: localizeName(g.name, lang),
            code: g.code,
            companyName: g.comp || undefined,
            category: g.kind,
            phone: g.phone || undefined,
            email: g.email || undefined,
            address: g.address || undefined,
            branch: g.bName || undefined,
            country: g.cName || undefined,
            status: "Active",
            isAccountCard: true
          }));
          setLedgerOptions(options);
        }
      } catch (e) {
        console.error("Failed to load ledgers", e);
      } finally {
        if (active) setSearchingLedgers(false);
      }
    };
    fetchOptions();
    return () => {
      active = false;
    };
  }, [lang, isSuperAdmin, viewType]);

  // Role-aware scope steps: Super Admin sees all three; a Country admin starts at the country step (fixed when only one);
  // a Branch user is fixed to the branch. Nothing here changes what the server returns - it only narrows the account list.
  const countryChoices = useMemo(() => {
    const m = new Map<string, string>();
    Object.values(optionMeta).forEach((x) => { if (x.countryId) m.set(x.countryId, x.countryName); });
    return Array.from(m, ([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
  }, [optionMeta]);
  const effectiveCountry = scopeCountry || (scope !== "super_admin" && countryChoices.length === 1 ? countryChoices[0].id : "");
  const branchChoices = useMemo(() => {
    const m = new Map<string, string>();
    Object.values(optionMeta).forEach((x) => { if (x.branchId && (!effectiveCountry || x.countryId === effectiveCountry)) m.set(x.branchId, x.branchName); });
    return Array.from(m, ([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
  }, [optionMeta, effectiveCountry]);
  const effectiveBranch = scopeBranch || (scope === "branch" && branchChoices.length === 1 ? branchChoices[0].id : "");
  const countryLocked = scope === "branch" || (scope === "country" && countryChoices.length <= 1);
  const branchLocked = scope === "branch" && branchChoices.length <= 1;
  const visibleOptions = useMemo(
    () => ledgerOptions.filter((o) => {
      const m = optionMeta[o.value];
      if (!m) return true;
      return (!effectiveCountry || m.countryId === effectiveCountry) && (!effectiveBranch || m.branchId === effectiveBranch);
    }),
    [ledgerOptions, optionMeta, effectiveCountry, effectiveBranch]
  );
  useEffect(() => {
    if (!visibleOptions.length) return;
    if (selectedLedgerId && visibleOptions.some((o) => o.value === selectedLedgerId)) return;
    // An address may name the account (?account=code or ledger id); one account only opens by itself; else the accounts are listed.
    const asked = typeof window === "undefined" ? "" : new URLSearchParams(window.location.search).get("account") || "";
    const pick = visibleOptions.length === 1 ? visibleOptions[0].value : !selectedLedgerId && asked ? visibleOptions.find((o) => o.code === asked || o.value.split(",").includes(asked))?.value : undefined;
    if (pick) { setSelectedLedgerId(pick); loadStatement(pick, undefined, undefined, true); }
    // another branch's account asked by number (owner rule 1-Jan-2027): it opens with only the login's own entries
    else if (!selectedLedgerId && asked) { setSelectedLedgerId(asked); loadStatement(asked, undefined, undefined, true); }
    else { setSelectedLedgerId(null); setHeader(null); setLines([]); setFromDate(""); setToDate(""); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visibleOptions]);

  const handleApply = () => {
    loadStatement();
  };

  const handleReset = () => {
    setViewType("full");
    setScopeCountry("");
    setScopeBranch("");
    if (visibleOptions.length === 1) {
      loadStatement(visibleOptions[0].value, undefined, undefined, true);
    } else {
      setSelectedLedgerId(null);
      setHeader(null);
      setLines([]);
      setFromDate("");
      setToDate("");
    }
    setFilterType("none");
    setFilterValue("");
  };

  // One shared table for Excel and CSV: the same columns, in the same order, as the screen and the printout.
  // Dr comes before Cr everywhere. USD columns only for Super Admin.
  const buildExportTable = () => {
    const headers = [
      tr("Date"), tr("Serial No"), L("pv.col_book", "Roz."), L("pv.col_book_no", "Roz. No."), L("pv.col_user", "User"), tr("Branch"),
      L("pv.col_type", "Type"), L("pv.col_number", "Number"), L("pv.col_details", "Details"), tr("Debit (Dr)"), tr("Credit (Cr)"), tr("Balance"),
      ...(showUsd ? [tr("USD Rate"), tr("Dr (USD)"), tr("Cr (USD)"), L("ldg.usd_balance", "Balance (USD)")] : [])
    ];
    const rows = calculatedTotals.lines.map((line) => [
      line.entryDate?.split("T")[0] || "",
      statementSerial(line) || "",
      line.posting?.book ?? entryBook(line),
      line.posting?.bookNo ?? "",
      line.createdByCode || line.createdByName || "",
      line.branchCode || line.branchName || "",
      typeText(line),
      numberText(line) || "",
      statementDescription(line),
      line.debit || 0, line.credit || 0, line.runningBalance || 0,
      ...(showUsd ? [line.usdRate || 0, line.drUsd || 0, line.crUsd || 0, line.runningUsd || 0] : [])
    ]);
    return { headers, rows };
  };

  const exportExcel = async () => {
    if (!calculatedTotals.lines.length) return;
    const ExcelJS = (await import("exceljs")).default;
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Ledger");
    const { headers, rows } = buildExportTable();
    ws.addRow(headers).font = { bold: true };
    rows.forEach((r) => ws.addRow(r));
    const buf = await wb.xlsx.writeBuffer();
    const url = URL.createObjectURL(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
    const a = document.createElement("a");
    a.href = url; a.download = `ledger_${header?.accountCode || "statement"}_${fromDate}_${toDate}.xlsx`;
    document.body.appendChild(a); a.click(); document.body.removeChild(a); URL.revokeObjectURL(url);
  };

  const exportCsv = () => {
    if (!calculatedTotals.lines.length) return;
    const { headers, rows } = buildExportTable();
    const csvField = (value: string | number) => `"${String(value).replace(/"/g, '""')}"`;
    const csvContent = "data:text/csv;charset=utf-8,\uFEFF" + [headers, ...rows].map((r) => r.map(csvField).join(",")).join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `ledger_${header?.accountCode || "statement"}_${fromDate}_${toDate}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const filterDropdownOptions = useMemo(() => {
    if (filterType === "none" || filterType === "debit" || filterType === "credit" || !lines) return [];
    const values = new Set<string>();
    lines.forEach((line) => {
      if (filterType === "user" && line.createdByName) values.add(line.createdByName);
      if (filterType === "branch" && line.branchName) values.add(line.branchName);
      if (filterType === "country" && header?.countryName) values.add(header.countryName);
    });
    return Array.from(values)
      .sort()
      .map((v) => ({ label: v, value: v }));
  }, [filterType, lines, header]);

  const calculatedTotals = useMemo(() => {
    let sumDr = 0;
    let sumCr = 0;
    let sumDrUsd = 0;
    let sumCrUsd = 0;
    let running = openingBalance;
    let runningUsd = openingBalanceUsd;
    const creditNormal = header?.normalBalance === "credit";

    const filteredLines = lines.filter((line) => {
      if (filterType === "debit") return (line.debit || 0) > 0; // "Debit only" (approved prototype)
      if (filterType === "credit") return (line.credit || 0) > 0; // "Credit only"
      if (filterType === "none" || !filterValue) return true;
      if (filterType === "user") return line.createdByName === filterValue;
      if (filterType === "branch") return line.branchName === filterValue;
      if (filterType === "country") return header?.countryName === filterValue;
      return true;
    });

    const mappedLines = filteredLines.map((line) => {
      sumDr += line.debit || 0;
      sumCr += line.credit || 0;
      running += creditNormal ? (line.credit || 0) - (line.debit || 0) : (line.debit || 0) - (line.credit || 0);

      const drUsd = (line.debit || 0) > 0 ? line.usdAmount || 0 : 0;
      const crUsd = (line.credit || 0) > 0 ? line.usdAmount || 0 : 0;

      sumDrUsd += drUsd;
      sumCrUsd += crUsd;
      runningUsd += creditNormal ? crUsd - drUsd : drUsd - crUsd;

      return {
        ...line,
        runningBalance: running,
        drUsd,
        crUsd,
        runningUsd
      };
    });

    return {
      lines: mappedLines,
      sumDr,
      sumCr,
      sumDrUsd,
      sumCrUsd,
      running,
      runningUsd
    };
  }, [lines, filterType, filterValue, header, openingBalance, openingBalanceUsd]);

  const rawContacts = (header as any)?.contacts;
  const parsedContacts = useMemo<Array<{ type?: string; value?: string }>>(() => {
    if (!rawContacts) return [];
    if (Array.isArray(rawContacts)) return rawContacts;
    if (typeof rawContacts === "string") {
      try { return JSON.parse(rawContacts); } catch { return []; }
    }
    return [];
  }, [rawContacts]);

  const pickContact = useCallback((types: string[]) => {
    return parsedContacts.find((c) => types.includes(String(c?.type || "").toLowerCase()) && String(c?.value || "").trim())?.value?.trim() || null;
  }, [parsedContacts]);

  const [actionsOpen, setActionsOpen] = useState(false);

  // ── First page: the accounts as one table ──
  const rates = useUsdRates(showUsd && !selectedLedgerId);
  const facts = useAccountFacts(!selectedLedgerId, lang);
  const accountList = useMemo<AccountLedger[]>(() => {
    const byId = new Map(ledgerRows.map((x) => [x.ledgerId, x]));
    return visibleOptions.map((o) => {
      const mine = o.value.split(",").map((id) => byId.get(id)).filter((x): x is LedgerLookupRow => Boolean(x)), one = mine[0], f = facts ? (o.value.split(",").map((id) => facts[id]).find(Boolean) ?? facts[one?.accountId ?? ""] ?? facts[one?.accountCode ?? ""] ?? facts[one?.ledgerCode ?? ""] ?? facts[o.code ?? ""]) : undefined, creditNormal = one?.normalBalance === "credit";
      const debit = f ? Number(f.debitTotal) || 0 : mine.reduce((a, x) => a + (Number(x.debitTotal) || 0), 0), credit = f ? Number(f.creditTotal) || 0 : mine.reduce((a, x) => a + (Number(x.creditTotal) || 0), 0);
      return { value: o.value, code: o.code ?? "", manualNo: one?.manualReferenceNumber || f?.manualReferenceNumber || "", name: o.primaryText || o.label, type: tv(f?.accountCategory || one?.accountKind || ""), branch: o.branch ?? "", country: o.country ?? "", currency: one?.ledgerCurrency ?? "", creditNormal,
        first: f?.firstEntryDate ?? "", last: f?.lastEntryDate ?? "", debit, credit, balance: f ? (Number(f.currentBalance) || 0) * (creditNormal ? -1 : 1) : mine.reduce((a, x) => a + (Number(x.currentBalance) || 0), 0) };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- tv only depends on the language
  }, [visibleOptions, ledgerRows, facts, lang]);

  // Owner rule 1-Jan-2027: accounts with a DR / CR balance on top, accounts that had entries but now stand at zero below,
  // accounts without any entry left out of the list (still found and opened from the account search above).
  const listShown = useMemo(() => orderLedgerList(accountList), [accountList]);

  // ── Head of the statement: customer, logo and dates, company of the account's branch ──
  const [brand, setBrand] = useState<Awaited<ReturnType<typeof resolveLedgerBranding>> | null>(null);
  useEffect(() => {
    if (!header) { setBrand(null); return; }
    let live = true;
    resolveLedgerBranding(header, lang).then((x) => { if (live) setBrand(x); }).catch(() => { if (live) setBrand(null); });
    return () => { live = false; };
  }, [header, lang]);
  const [paper, setPaper] = useState(false);
  // Owner rule 1-Jan-2027: the View button of a ledger list opens the account's own print sheet (?print=1), once, when the statement is in.
  // The statement is already cut to the login's level (Super Admin whole, country its country, branch its branch); the whole ledger is asked for from the page.
  const printAsked = useRef(typeof window !== "undefined" && new URLSearchParams(window.location.search).get("print") === "1");
  const chosen = [viewType === "admin" ? L("lgdet.view_admin", "Admin Ledger") : "", filterType === "debit" ? L("lgdet.debit_only", "Debit only") : filterType === "credit" ? L("lgdet.credit_only", "Credit only") : filterValue].filter(Boolean).join(" · ");
  const statement = useMemo<StatementData | null>(() => {
    if (!header) return null;
    const h = header as LedgerLookupRow & { accountCategory?: string | null }, branch = brand?.branchName || h.cityBranchName || h.countryBranchName || "", co = brand?.companyInfo;
    return {
      company: { name: co?.name ?? h.companyName ?? "", logo: co?.logoUrl || "/images/damaan-logo.png", address: co?.address ?? "", phone: co?.phone ?? "", email: co?.email ?? "" }, branch,
      account: { name: localizeName(h.accountName || h.ledgerName || "", lang), code: h.accountCode || h.ledgerCode || "", manualNo: h.manualReferenceNumber || h.customerNumber || "", type: tv(h.accountCategory || h.accountKind || ""), branch, country: h.countryName ?? "", currency: h.ledgerCurrency || "",
        mobile: pickContact(["mobile", "phone", "landline", "office"]) || h.accountPhone || "", whatsapp: pickContact(["whatsapp"]) || "", email: pickContact(["email"]) || h.accountEmail || "" },
      creditNormal: h.normalBalance === "credit", from: fromDate, to: toDate, opening: openingBalance, debit: calculatedTotals.sumDr, credit: calculatedTotals.sumCr, closing: calculatedTotals.running,
      usd: showUsd ? { debit: calculatedTotals.sumDrUsd, credit: calculatedTotals.sumCrUsd, closing: calculatedTotals.runningUsd } : null,
      lines: calculatedTotals.lines.map((l) => ({
        date: l.entryDate?.split("T")[0] || "", serial: statementSerial(l) || "", user: l.createdByCode || l.createdByName || "", branch: l.branchCode || l.branchName || "", book: l.posting?.book ?? entryBook(l), bookNo: String(l.posting?.bookNo ?? ""), type: typeText(l), number: String(numberText(l) || ""), details: postingLines(l).length ? postingLines(l) : [l.description || ""].filter(Boolean),
        debit: l.debit || 0, credit: l.credit || 0, balance: l.runningBalance || 0, rate: l.usdRate || 0, drUsd: l.drUsd || 0, crUsd: l.crUsd || 0, balanceUsd: l.runningUsd || 0,
      })),
      filter: chosen, printedBy: sessionInfo?.user?.fullName || sessionInfo?.user?.email || "", printedAt: new Date().toISOString().slice(0, 16).replace("T", " "),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the helpers only depend on the language and role
  }, [header, brand, calculatedTotals, openingBalance, fromDate, toDate, showUsd, chosen, sessionInfo, lang, pickContact]);
  useEffect(() => { if (printAsked.current && statement) { printAsked.current = false; setPaper(true); } }, [statement]);

  // ── The entries: the columns of the screen and of the paper are the same ──
  const entryColumns = useMemo<Column[]>(() => {
    return [
      { key: "date", label: L("lgdet.col_date_serial", "Date / Serial"), w: 9 }, { key: "book", label: L("pv.col_book", "Roz."), w: 8.5 }, { key: "bookNo", label: L("pv.col_book_no", "Roz. No."), w: 7 }, { key: "user", label: L("pv.col_user", "User"), w: 8.5 }, { key: "branch", label: tr("Branch"), w: 8.5 }, { key: "type", label: L("pv.col_type", "Type"), w: 8.5 },
      { key: "number", label: L("pv.col_number", "Number"), w: 8 }, { key: "details", label: L("pv.col_details", "Details"), w: showUsd ? 20 : 28 }, { key: "debit", label: tr("Debit (Dr)"), w: 8.5, num: true }, { key: "credit", label: tr("Credit (Cr)"), w: 8.5, num: true }, { key: "balance", label: tr("Balance"), w: 10.8, num: true },
      ...(showUsd ? [{ key: "rate", label: tr("USD Rate"), w: 5.5, num: true }, { key: "drUsd", label: tr("Dr (USD)"), w: 7.5, num: true }, { key: "crUsd", label: tr("Cr (USD)"), w: 7.5, num: true }, { key: "balanceUsd", label: L("ldg.usd_balance", "Balance (USD)"), w: 9.8, num: true }] : []),
    ];
    // eslint-disable-next-line react-hooks/exhaustive-deps -- labels only depend on the language
  }, [lang, showUsd]);
  const entryPrefs = useCheckTable(`ledger-entries:${scope}`, entryColumns);
  const entryRows = useMemo<Row[]>(() => calculatedTotals.lines.map((line, i) => {
    const node = (n: React.ReactNode): Cell => [{ t: "", node: n }], creditNormal = header?.normalBalance === "credit", ink = { DR: "#b01e16", CR: "#0d6b37", "": undefined } as const;
    const money = (v: number, side: "DR" | "CR"): Cell => (v ? [{ t: "", node: <b className="whitespace-nowrap" style={{ color: ink[side] }}><bdi dir="ltr">{fmt(v)}</bdi></b> }] : [{ t: "—" }]), bal = (v: number): Cell => node(<b className="whitespace-nowrap"><bdi dir="ltr">{fmt(Math.abs(v))}</bdi> <span style={{ color: ink[sideOf(v, creditNormal)] }}>{sideOf(v, creditNormal)}</span></b>);
    return { id: `${line.sourceId ?? "row"}-${i}`, cells: [
      node(<><bdi dir="ltr" className="block whitespace-nowrap">{line.entryDate?.split("T")[0] || "—"}</bdi><LedgerCodeDetails code={statementSerial(line)} details={[[tr("Global Serial"), line.superAdminSerialNo], [tr("Country Serial"), line.countrySerialNo], [tr("Branch Serial"), line.branchSerialNo], [tr("Entry Serial"), line.entrySerialNo]]} /></>),
      node(line.posting ? <PostingBookCell view={line.posting} lang={lang} /> : <b>{entryBook(line)}</b>), [{ t: String(line.posting?.bookNo || "—") }],
      node(<LedgerCodeDetails code={line.createdByCode || line.createdByName} details={[[tr("User Code"), line.createdByCode], [tr("Full Name"), line.createdByName]]} />),
      node(<LedgerCodeDetails code={line.branchCode || line.branchName} details={[[tr("Branch Code"), line.branchCode], [tr("Branch Name"), line.branchName], [L("lgdet.col_country", "Country"), header?.countryName]]} />),
      node(line.posting ? <PostingTypeCell view={line.posting} lang={lang} fallback={entryKind(line)} /> : typeText(line)),
      node(<LedgerCodeDetails code={numberText(line)} details={[[L("ldg.bill_no", "Bill No"), line.posting?.billNo || line.bill?.number || line.billNo], [L("ldg.voucher_no", "Voucher No"), line.referenceNo]]} />),
      node(<PostingDetailsCell lines={postingLines(line)} fallback={line.description} />), money(line.debit || 0, "DR"), money(line.credit || 0, "CR"), bal(line.runningBalance),
      ...(showUsd ? [[{ t: line.usdRate ? line.usdRate.toFixed(4) : "—" }], money(line.debit ? line.drUsd : 0, "DR"), money(line.credit ? line.crUsd : 0, "CR"), bal(line.runningUsd)] : []),
    ] };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the helpers only depend on the language and role
  }), [calculatedTotals, header, lang, showUsd]);

  /** Print = the shared A4 preview (orientation / language switch, "Page x of N", Print and Download PDF); PDF = the same document rendered straight to a file. */
  async function deliverStatement(data: LedgerPrintData, orientation: LedgerPrintOrientation, mode: "print" | "pdf") {
    const build = (l: string, o: LedgerPrintOrientation) => buildLedgerStatementPrintHtml(data, { lang: l, orientation: o, showUsd });
    const title = `${tr("Detailed Ledger Statement")} - ${data.account.name}`;
    if (mode === "print") {
      printStore.openPrint(build(lang, orientation), title, { lang, rebuild: ({ lang: l, orientation: o }) => build(l, o) });
      return;
    }
    const safe = (v: string) => String(v || "").replace(/[^\w.-]+/g, "_");
    await renderPaginatedPdf({
      html: build(lang, orientation),
      orientation,
      filename: `ledger-statement-${safe(data.account.code || data.account.name)}-${data.fromDate}_${data.toDate}.pdf`,
      pageWord: translateHeader(lang, "PAGE"),
      rtl: isRtl,
    });
  }

  async function printStatement(orientation: LedgerPrintOrientation, mode: "print" | "pdf" = "print") {
    if (!header) return;
    const printedBy = sessionInfo?.user?.fullName || sessionInfo?.user?.email || null;
    const brand = await resolveLedgerBranding(header, lang, printedBy);
    const filtered = filterType === "debit" || filterType === "credit" || (filterType !== "none" && filterValue);
    // every filter / scope chosen on the screen is repeated on the printout
    const countryPick = countryChoices.find((c) => c.id === effectiveCountry)?.name;
    const branchPick = branchChoices.find((b) => b.id === effectiveBranch)?.name;
    const noteParts = [
      viewType === "admin" ? `${L("lgdet.ledger_view", "Ledger")}: ${L("lgdet.view_admin", "Admin Ledger")}` : null,
      scope === "super_admin" && countryPick ? `${L("lgdet.step_country", "Country")}: ${countryPick}` : null,
      scope !== "branch" && branchPick ? `${L("lgdet.step_branch", "Branch")}: ${branchPick}` : null,
      filterType === "debit" ? centralT(lang, "lgdet.debit_only", "Debit only") : null,
      filterType === "credit" ? centralT(lang, "lgdet.credit_only", "Credit only") : null,
      filtered && filterType !== "debit" && filterType !== "credit" ? `${tr(filterType === "user" ? "User" : filterType === "branch" ? "Branch" : "Country")}: ${filterValue}` : null,
    ].filter(Boolean) as string[];

    const rawContacts = (header as any).contacts;
    let parsedContacts: Array<{ type?: string; value?: string }> = [];
    if (Array.isArray(rawContacts)) parsedContacts = rawContacts;
    else if (typeof rawContacts === "string") {
      try {
        parsedContacts = JSON.parse(rawContacts);
      } catch {
        parsedContacts = [];
      }
    }
    const pickContact = (types: string[]) =>
      parsedContacts.find((c) => types.includes(String(c?.type || "").toLowerCase()) && String(c?.value || "").trim())?.value?.trim() || null;

    const phone = (header as any).accountPhone || pickContact(["mobile", "phone", "landline", "office"]) || null;
    const whatsapp = pickContact(["whatsapp"]) || (header as any).accountPhone || null;
    const email = (header as any).accountEmail || pickContact(["email"]) || null;
    const openedDate = header.createdAt ? header.createdAt.slice(0, 10) : null;
    const finalAddress = (header as any).accountAddress || header.address || null;
    const branchName = brand.branchName || header.cityBranchName || header.countryBranchName || null;
    const branchCode = (header as any).branchCode || (header as any).cityBranchCode || (header as any).countryBranchCode || null;
    const countryName = brand.countryName || header.countryName || null;
    const countryCode = (header as any).countryCode || (countryName ? countryName.slice(0, 3).toUpperCase() : null);
    const stateProvince = (header as any).stateName || null;
    const city = (header as any).cityName || null;
    const category = header.accountKind ? tv(header.accountKind) : null;

    const data: LedgerPrintData = {
        company: brand.companyInfo,
        account: {
          name: header.accountName || header.ledgerName || "—",
          code: header.accountCode || header.ledgerCode || "",
          customerNumber: header.customerNumber ?? null,
          manualReference: header.manualReferenceNumber ?? null,
          kind: header.accountKind ? tv(header.accountKind) : null,
          category,
          currency: header.ledgerCurrency || "",
          openedDate,
          branchName,
          branchCode,
          countryCode,
          country: countryName,
          stateProvince,
          city,
          finalAddress,
          address: finalAddress,
          phone,
          whatsapp,
          email,
          branch: branchName,
          company: header.companyName,
        },
        normalBalance: header.normalBalance === "credit" ? "credit" : "debit",
        fromDate,
        toDate,
        openingBalance,
        totalDebit: calculatedTotals.sumDr,
        totalCredit: calculatedTotals.sumCr,
        closingBalance: calculatedTotals.running,
        lines: calculatedTotals.lines.map((l) => {
          const serial = statementSerial(l);
          const rznNo = l.posting ? l.posting.bookNo ?? "—" : serial;
          const rznName = l.posting?.book ?? entryBook(l);
          const userCode = l.createdByCode ?? null;
          const lineBranchCode = l.branchCode ?? null;

          return {
            date: l.entryDate,
            serial,
            entryNo: serial || l.referenceNo || null,
            rznNo: rznNo || null,
            rznName,
            manualRef: numberText(l),
            type: typeText(l),
            source: l.sourceTable,
            branch: l.branchName ?? null,
            branchCode: lineBranchCode,
            user: userCode ? null : l.createdByName,
            userCode,
            description: statementDescription(l),
            currency: l.currency,
            usdRate: l.usdRate,
            usdAmount: l.usdAmount,
            debit: l.debit || 0,
            credit: l.credit || 0,
            balance: l.runningBalance || 0,
          };
        }),
        printedBy,
        printedAt: new Date().toISOString().slice(0, 16).replace("T", " "),
        filterNote: noteParts.length ? noteParts.join(" · ") : null,
    };
    await deliverStatement(data, orientation, mode);
  }

  return (
    <div className="w-full space-y-4 p-3 sm:p-5 lg:p-6" dir={isRtl ? "rtl" : "ltr"}>
      {/* ── Top Navigation & Page Actions Strip ── */}
      {/* Owner-approved demo: ONE thin bar — Back · small title · one role + country/branch dropdown · account search · view · dates · filter · Apply · Refresh · ⋮ */}
      <div className="relative z-30 flex flex-wrap items-center gap-2 rounded-[14px] px-3.5 py-2 text-white shadow-[0_10px_24px_-14px_rgba(37,99,235,0.55),inset_0_1px_0_rgba(255,255,255,0.15)] print:hidden" style={{ background: "#1b2660" }} data-testid="ledger-top-bar">
        <div className="contents">
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => { if (selectedLedgerId && visibleOptions.length > 1) { setSelectedLedgerId(null); setHeader(null); setLines([]); } else router.back(); }}
              className="!bg-white !text-[#1b2660] hover:!bg-indigo-50 h-7 gap-1 rounded-lg px-2.5 text-[11px] font-bold shadow-xs hover:bg-slate-100 dark:hover:bg-slate-800"
              title={tr("Back to previous page")}
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>{tr("Back")}</span>
            </Button>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="m-0 text-base font-extrabold leading-tight tracking-[-0.01em] text-white">
                  {tr("Detailed Ledger Statement")}
                </h1>
              </div>
            </div>
          </div>

          {/* Quick Print / Export Tools (at the end of the one bar) */}
          <div className="order-last ms-auto flex items-center gap-2">
            {statement ? <Button type="button" size="sm" onClick={() => setPaper(true)} data-testid="ledger-print" className="h-7 gap-1.5 rounded-lg bg-emerald-600 px-3 text-[11px] font-bold text-white shadow-xs hover:bg-emerald-700"><Printer className="h-3.5 w-3.5" />{centralT(lang, "common.print", "Print")}</Button> : null}
            <div className="relative">
              <Button
                type="button"
                variant="outline"
                size="icon"
                data-testid="ledger-actions-menu"
                disabled={!header}
                aria-label={centralT(lang, "pdfui.ram_report_actions", "Report actions")}
                aria-haspopup="menu"
                aria-expanded={actionsOpen}
                onClick={() => setActionsOpen((v) => !v)}
                className="!bg-white !text-[#1b2660] hover:!bg-indigo-50 h-7 w-7 rounded-lg shadow-xs"
              >
                <MoreVertical className="h-4 w-4" />
              </Button>
              {actionsOpen ? (
                <>
                  <div className="fixed inset-0 z-30" onClick={() => setActionsOpen(false)} />
                  <div role="menu" className="absolute end-0 top-full z-40 mt-1.5 w-56 overflow-hidden rounded-xl border border-slate-200 bg-white py-1 shadow-xl dark:border-slate-700 dark:bg-slate-900">
                    <div className="flex items-center gap-1.5 px-3 pb-0.5 pt-1.5 text-[11px] font-black uppercase tracking-wider text-slate-400"><Printer className="h-3 w-3" />{centralT(lang, "common.print", "Print")}</div>
                <button type="button" role="menuitem" data-testid="ledger-print-portrait" onClick={() => { setActionsOpen(false); void printStatement("portrait", "print"); }} className="flex w-full items-center gap-2 px-3 py-1.5 text-start text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800">
                  {centralT(lang, "pdfprev.portrait", "Portrait")} · A4
                </button>
                <button type="button" role="menuitem" data-testid="ledger-print-landscape" onClick={() => { setActionsOpen(false); void printStatement("landscape", "print"); }} className="flex w-full items-center gap-2 px-3 py-1.5 text-start text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800">
                  {centralT(lang, "pdfprev.landscape", "Landscape")} · A4
                </button>
                    <div className="mt-1 flex items-center gap-1.5 border-t border-slate-100 px-3 pb-0.5 pt-1.5 text-[11px] font-black uppercase tracking-wider text-slate-400 dark:border-slate-800"><Download className="h-3 w-3" />{centralT(lang, "ledger.lgrv_pdf_export", "PDF Export")}</div>
                <button type="button" role="menuitem" data-testid="ledger-pdf-portrait" onClick={() => { setActionsOpen(false); void printStatement("portrait", "pdf"); }} className="flex w-full items-center gap-2 px-3 py-1.5 text-start text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800">
                  {centralT(lang, "pdfprev.portrait", "Portrait")} · A4
                </button>
                <button type="button" role="menuitem" data-testid="ledger-pdf-landscape" onClick={() => { setActionsOpen(false); void printStatement("landscape", "pdf"); }} className="flex w-full items-center gap-2 px-3 py-1.5 text-start text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800">
                  {centralT(lang, "pdfprev.landscape", "Landscape")} · A4
                </button>
                    <div className="mt-1 border-t border-slate-100 dark:border-slate-800" />
                <button type="button" role="menuitem" data-testid="ledger-export-excel" onClick={() => { setActionsOpen(false); void exportExcel(); }} className="flex w-full items-center gap-2 px-3 py-1.5 text-start text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800">
                  {centralT(lang, "lgdet.export_excel", "Export Excel")}
                </button>
                <button type="button" role="menuitem" data-testid="ledger-export-csv" onClick={() => { setActionsOpen(false); exportCsv(); }} className="flex w-full items-center gap-2 px-3 py-1.5 text-start text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800">
                  {tr("Export CSV")}
                </button>
                  </div>
                </>
              ) : null}
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => loadStatement()}
              disabled={loading}
              className="!bg-white !text-[#1b2660] hover:!bg-indigo-50 h-7 gap-1.5 rounded-lg px-2.5 text-[11px] font-bold shadow-xs"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              <span className="hidden sm:inline">{tr("Refresh")}</span>
            </Button>
          </div>
        </div>

        {/* ── Account search & filters (same bar) ── */}
        <div className="contents">
          {/* Primary Account Combobox */}
          <div className="w-full text-slate-900 sm:w-64 sm:min-w-[200px] dark:text-white">
            <SearchSelect
              label=""
              options={visibleOptions}
              value={selectedLedgerId ?? ""}
              accountCards
              richList
              optionHoverDetails
              onValueChange={(v: string) => {
                setSelectedLedgerId(v);
                if (v) {
                  loadStatement(v, undefined, undefined, true);
                } else {
                  setHeader(null);
                  setLines([]);
                  setFromDate("");
                  setToDate("");
                }
              }}
              placeholder={searchingLedgers ? tr("Loading accounts...") : tr("Search by Account Name, No, Ref, Company, Code...")}
            />
          </div>

          {/* Ledger view type: Admin Ledger / Full Ledger */}
          <label className="flex items-center gap-1.5 text-xs font-bold text-indigo-100">
            <span>{L("lgdet.ledger_view", "Ledger")}</span>
            <select
              data-testid="ledger-view-type"
              className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-900 shadow-xs focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              value={viewType}
              onChange={(e) => { setViewType(e.target.value as "full" | "admin"); setSelectedLedgerId(null); }}
            >
              <option value="full">{L("lgdet.view_full", "Full Ledger")}</option>
              <option value="admin">{L("lgdet.view_admin", "Admin Ledger")}</option>
            </select>
          </label>

          {/* ONE dropdown: the signed-in role + All countries / a country / a branch (Super Admin 3 levels, Country Admin 2, Branch none) */}
          <select
            data-testid="ledger-scope"
            disabled={countryLocked && branchLocked}
            value={effectiveBranch ? `b:${effectiveBranch}` : effectiveCountry ? `c:${effectiveCountry}` : ""}
            onChange={(e) => {
              const v = e.target.value;
              if (!v) { setScopeCountry(""); setScopeBranch(""); }
              else if (v.startsWith("c:")) { setScopeCountry(v.slice(2)); setScopeBranch(""); }
              else if (v.startsWith("b:")) { setScopeBranch(v.slice(2)); }
            }}
            className="h-7 rounded-lg border border-slate-200 bg-white px-2 text-[11.5px] font-bold text-slate-800 shadow-xs disabled:cursor-not-allowed disabled:opacity-80 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            aria-label={L("lgdet.scope_one", "Role and country / branch")}
          >
            {scope === "super_admin" ? <option value="">{L("lgdet.role_super", "Super Admin")} · {L("lgdet.all_countries_global", "All Countries (Global)")}</option> : null}
            {!countryLocked ? countryChoices.map((c) => <option key={c.id} value={`c:${c.id}`}>{scope === "super_admin" ? L("lgdet.role_super", "Super Admin") : L("lgdet.role_country", "Country Admin")} · {c.name}</option>) : null}
            {countryLocked && !branchLocked ? (
              <option value={effectiveCountry ? `c:${effectiveCountry}` : ""}>{L("lgdet.role_country", "Country Admin")} · {L("lgdet.all_branches", "All Branches")}{countryChoices[0] ? ` — ${countryChoices[0].name}` : ""}</option>
            ) : null}
            {(effectiveCountry || scope !== "super_admin") ? branchChoices.map((b) => (
              <option key={b.id} value={`b:${b.id}`}>{scope === "branch" ? L("lgdet.role_branch", "Branch Admin") : "  ↳"} · {b.name}</option>
            )) : null}
          </select>

          {/* Date range (universal picker) */}
          <div className="min-w-[15rem]">
            <ErpDatePicker
              mode="range"
              lang={lang}
              size="sm"
              value={{ from: fromDate || null, to: toDate || null }}
              onApply={(v) => {
                const nextFrom = v.from ?? "";
                const nextTo = v.to ?? "";
                setFromDate(nextFrom);
                setToDate(nextTo);
                if (selectedLedgerId) {
                  loadStatement(selectedLedgerId, nextFrom, nextTo, !nextFrom && !nextTo);
                }
              }}
            />
          </div>

          {/* Filter by Country / Branch / User */}
          <div className="flex items-center gap-1.5">
            <select
              className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-900 shadow-xs focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              value={filterType}
              onChange={(e) => {
                setFilterType(e.target.value as any);
                setFilterValue("");
              }}
            >
              <option value="none">{tr("Filter By (All)")}</option>
              <option value="debit">{centralT(lang, "lgdet.debit_only", "Debit only")}</option>
              <option value="credit">{centralT(lang, "lgdet.credit_only", "Credit only")}</option>
              {isSuperAdmin && <option value="country">{tr("Country")}</option>}
              <option value="branch">{tr("Branch")}</option>
              <option value="user">{tr("User")}</option>
            </select>

            {filterType !== "none" && filterType !== "debit" && filterType !== "credit" && (
              <div className="w-full sm:w-[160px]">
                <SearchSelect
                  label=""
                  options={filterDropdownOptions}
                  value={filterValue}
                  onValueChange={(v: string) => setFilterValue(v)}
                  placeholder={`Select ${filterType}...`}
                />
              </div>
            )}
          </div>

          {/* Filter Apply & Reset */}
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              onClick={handleApply}
              disabled={loading}
              className="h-7 gap-1.5 rounded-lg px-3 text-[11px] font-bold shadow-xs bg-emerald-600 hover:bg-emerald-700 text-white"
            >
              {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Search className="h-3.5 w-3.5" />}
              <span>{tr("Apply")}</span>
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={handleReset}
              className="!bg-white !text-[#1b2660] hover:!bg-indigo-50 h-7 rounded-lg px-3 text-[11px] font-semibold shadow-xs hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              {tr("Reset")}
            </Button>
          </div>
        </div>
      </div>

      {!selectedLedgerId ? (<>
        <form data-testid="ledger-open-by-number" className="mb-2 flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); const no = openNo.trim(); if (!no) return; setSelectedLedgerId(no); void loadStatement(no, undefined, undefined, true); }}>
          <label className="text-xs font-bold text-slate-700 dark:text-slate-200" htmlFor="ledger-open-no">{centralT(lang, "lgdet.open_by_no", "Open any account by its number")}</label>
          <input id="ledger-open-no" dir="ltr" value={openNo} onChange={(e) => setOpenNo(e.target.value)} placeholder="ACC-000070" className="h-8 w-44 rounded-md border border-slate-300 px-2 text-xs dark:bg-slate-900" />
          <button type="submit" className="h-8 rounded-md bg-[#1b2f7a] px-3 text-xs font-bold text-white hover:bg-[#15245f]">{centralT(lang, "lgdet.open_btn", "Open")}</button>
        </form>
        <LedgerList rows={listShown.rows} hidden={listShown.hidden} usd={showUsd} rates={rates} loading={searchingLedgers} onOpen={(v) => { setSelectedLedgerId(v); void loadStatement(v); }} /></>
      ) : (
        <>
          {statement && onlyOwnEntries ? <div role="status" data-testid="ledger-only-own" className="mb-2 flex flex-wrap items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-900">
            <span className="min-w-0 flex-1">{centralT(lang, "lgdet.only_own_entries", "This account belongs to another branch: only the entries your branch made on it are shown.")}</span>
            {accessAsk === "sent" ? <span data-testid="ledger-access-sent" className="text-emerald-800">{centralT(lang, "lgdet.access_sent", "Request sent. It waits in the Transfer & Handover Center.")}</span>
              : <button type="button" data-testid="ledger-access-ask" disabled={accessAsk === "busy"} onClick={() => void askWholeLedger()} className="rounded-md bg-amber-600 px-3 py-1 text-xs font-bold text-white hover:bg-amber-700 disabled:opacity-60">{centralT(lang, "lgdet.access_ask", "Ask to see the whole ledger")}</button>}
            {accessError ? <span role="alert" className="w-full text-xs text-red-700">{accessError}</span> : null}
          </div> : null}
          {statement ? <StatementHead data={statement} count={calculatedTotals.lines.length} /> : null}
          <section className="jbc space-y-2" data-testid="detailed-ledger-entries-area">
            <style dangerouslySetInnerHTML={{ __html: CHECK_CSS + CHECK_PHONE_CSS }} />
            <div className="flex items-center gap-2.5"><h3 className="flex-1">{tr("Entries")}<em>{calculatedTotals.lines.length}</em></h3>
              <TableSettings prefs={entryPrefs} title={tr("Entries")} testId="ledger-table-settings" /></div>
            <CheckTable prefs={entryPrefs} head="#1b2f7a" rows={entryRows} empty={loading ? tr("Loading live ledger statement from database...") : tr("No ledger transactions found for the selected period.")} />
          </section>
        </>
      )}
      {paper && statement ? <StatementPaper data={statement} onClose={() => setPaper(false)} /> : null}
    </div>
  );
}