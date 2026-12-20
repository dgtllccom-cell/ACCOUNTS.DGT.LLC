"use client";

import { CurrencyName } from "@/components/i18n/currency-name";
import { localizeGoods, localizeName } from "@/lib/i18n/transliteration";
import React, { useState, useEffect, useMemo, useCallback } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { SearchSelect, type SearchSelectOption } from "@/components/ui/search-select";
import { HoverCellsArea } from "@/components/ui/hover-cells-area";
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
import {
  ArrowLeft,
  BookOpen,
  Calendar,
  Download,
  Loader2,
  MoreVertical,
  Printer,
  RefreshCw,
  Search,
  Building,
  User,
  Layers,
  ShieldCheck,
  Phone,
  Mail,
  MessageCircle,
  MapPin
} from "lucide-react";
import { Th } from "@/components/ui/translated-th";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { translateHeader } from "@/lib/i18n/table-headers";
import { ErpDatePicker } from "@/components/ui/erp-date-picker";
import { translateValue } from "@/lib/i18n/table-values";
import { rtlLanguages } from "@/lib/i18n/languages";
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
  const entryTypeText = (line: LedgerStatementLine) => [entryBook(line), entryKind(line)].filter(Boolean).join(" · ");
  const formatQuantity = (n: number) => n.toLocaleString(lang, { maximumFractionDigits: 3 });
  const billDetails = (line: LedgerStatementLine): [string, string][] => {
    const bill = line.bill;
    if (!bill) return [];
    return [
      ...(bill.quantity !== null ? [[tr("Quantity"), `${formatQuantity(bill.quantity)}${bill.unit ? ` ${tv(bill.unit)}` : ""}`] as [string, string]] : []),
      ...(bill.grossKg !== null ? [[tr("Gross Weight"), `${formatQuantity(bill.grossKg)} kg`] as [string, string]] : []),
      ...(bill.netKg !== null ? [[tr("Net Weight"), `${formatQuantity(bill.netKg)} kg`] as [string, string]] : []),
      ...(bill.purchaseAmount !== null && bill.purchaseCurrency
        ? [[tr("Purchase Amount"), `${fmt(bill.purchaseAmount)} ${bill.purchaseCurrency}`] as [string, string]] : []),
    ];
  };
  const statementDescription = (line: LedgerStatementLine) =>
    [localizeGoods(line.bill?.goods, lang), line.description, ...billDetails(line).map(([label, value]) => `${label}: ${value}`)].filter(Boolean).join(" · ");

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

  // Date Filters
  const [fromDate, setFromDate] = useState(() => {
    const d = new Date();
    d.setMonth(0);
    d.setDate(1);
    return d.toISOString().slice(0, 10);
  });
  const [toDate, setToDate] = useState(() => new Date().toISOString().slice(0, 10));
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

  // Data
  const [header, setHeader] = useState<LedgerLookupRow | null>(null);
  const [lines, setLines] = useState<LedgerStatementLine[]>([]);
  // balance before fromDate (server-computed, on the account's normal side) — the running balance starts here
  const [openingBalance, setOpeningBalance] = useState(0);
  const [openingBalanceUsd, setOpeningBalanceUsd] = useState(0);
  const [loading, setLoading] = useState(false);
  const [ledgerOptions, setLedgerOptions] = useState<SearchSelectOption[]>([]);
  const [searchingLedgers, setSearchingLedgers] = useState(false);

  const loadStatement = async (targetLedgerId?: string | null, fDate?: string, tDate?: string) => {
    const ledgerToFetch = targetLedgerId !== undefined ? targetLedgerId : selectedLedgerId;
    if (!ledgerToFetch) return;
    setLoading(true);
    try {
      const res = await getLedgerStatement({
        ledgerId: ledgerToFetch.split(","),
        fromDate: fDate || fromDate,
        toDate: tDate || toDate,
        limit: 2000,
        includeBillDetails: true,
        language: lang
      });
      if (res.found) {
        setHeader(res.header);
        setLines(res.lines || []);
        setOpeningBalance(Number(res.totals?.openingBalance ?? 0) || 0);
        setOpeningBalanceUsd(Number((res.totals as any)?.openingBalanceUsd ?? 0) || 0);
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
    if (!selectedLedgerId || !visibleOptions.some((o) => o.value === selectedLedgerId)) {
      const v = visibleOptions[0].value;
      setSelectedLedgerId(v);
      loadStatement(v);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visibleOptions]);

  const handleApply = () => {
    loadStatement();
  };

  const handleReset = () => {
    setViewType("full");
    setScopeCountry("");
    setScopeBranch("");
    if (visibleOptions.length > 0) {
      setSelectedLedgerId(visibleOptions[0].value);
      loadStatement(visibleOptions[0].value);
    } else {
      setSelectedLedgerId(null);
      setHeader(null);
      setLines([]);
    }
    setFilterType("none");
    setFilterValue("");
  };

  // One shared table for Excel and CSV: the same columns, in the same order, as the screen and the printout.
  // Dr comes before Cr everywhere. USD columns only for Super Admin.
  const buildExportTable = () => {
    const headers = [
      tr("Date"), tr("Serial No"), L("lgdet.col_roznamcha", "Roznamcha"), L("lgdet.col_roznamcha_no", "Roznamcha No."),
      L("lgdet.col_user_name", "User Name"), tr("User Code"), L("lgdet.col_country", "Country"), tr("Branch"),
      L("ldg.bill_no", "Bill No"), tr("Description / Particulars"), tr("Debit (Dr)"), tr("Credit (Cr)"), tr("Balance"),
      ...(showUsd ? [tr("USD Rate"), tr("Dr (USD)"), tr("Cr (USD)"), L("ldg.usd_balance", "Balance (USD)")] : [])
    ];
    const rows = calculatedTotals.lines.map((line) => [
      line.entryDate?.split("T")[0] || "",
      statementSerial(line) || "",
      entryTypeText(line),
      statementSerial(line) || "",
      line.createdByName || "", line.createdByCode || "",
      header?.countryName || "",
      line.branchName || line.branchCode || "",
      statementReference(line) || "",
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
          const rznNo = serial;
          const rznName = entryTypeText(l);
          const userCode = l.createdByCode ?? null;
          const lineBranchCode = l.branchCode ?? null;

          return {
            date: l.entryDate,
            serial,
            entryNo: serial || l.referenceNo || null,
            rznNo: rznNo || null,
            rznName,
            manualRef: statementReference(l),
            source: l.sourceTable,
            branch: l.branchName ?? null,
            branchCode: lineBranchCode,
            user: l.createdByName,
            country: countryName,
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
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => router.back()}
              className="h-8 gap-1.5 rounded-lg px-2.5 text-xs font-bold shadow-xs hover:bg-slate-100 dark:hover:bg-slate-800"
              title={tr("Back to previous page")}
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>{tr("Back")}</span>
            </Button>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-black text-slate-900 dark:text-slate-100">
                  {tr("Detailed Ledger Statement")}
                </h1>
                <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700 ring-1 ring-inset ring-emerald-700/10 dark:bg-emerald-950/50 dark:text-emerald-300 whitespace-nowrap">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                  {scope === "super_admin"
                    ? centralT(lang, "dtl.scope_super", "Super Admin Scope")
                    : scope === "country"
                      ? centralT(lang, "dtl.scope_country", "Country Admin Scope")
                      : centralT(lang, "dtl.scope_branch", "Branch Admin Scope")}
                </span>
              </div>
              <p className="text-[11px] text-slate-400 font-medium hidden sm:block">
                {scope === "super_admin"
                  ? centralT(lang, "dtl.subtitle_super", "Live multi-currency ledger drill-down for every country and branch (USD shown)")
                  : scope === "country"
                    ? centralT(lang, "dtl.subtitle_country", "Ledger drill-down across every branch in your country")
                    : centralT(lang, "dtl.subtitle_branch", "Ledger drill-down for your branch only · amounts in {ccy}").replace("{ccy}", header?.ledgerCurrency || "local")}
              </p>
            </div>
          </div>

          {/* Quick Print / Export Tools */}
          <div className="flex items-center gap-2">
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
                className="h-8 w-8 rounded-lg shadow-xs"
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
              className="h-8 gap-1.5 rounded-lg px-2.5 text-xs font-bold shadow-xs"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              <span className="hidden sm:inline">{tr("Refresh")}</span>
            </Button>
          </div>
        </div>

        {/* ── Prominent Searchable Account Selector & Filters Bar ── */}
        <div className="flex flex-wrap items-center gap-3 pt-1">
          {/* Primary Account Combobox */}
          <div className="flex-1 min-w-[280px] max-w-xl">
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
                  loadStatement(v);
                } else {
                  setHeader(null);
                  setLines([]);
                }
              }}
              placeholder={searchingLedgers ? tr("Loading accounts...") : tr("Search by Account Name, No, Ref, Company, Code...")}
            />
          </div>

          {/* Ledger view type: Admin Ledger / Full Ledger */}
          <label className="flex items-center gap-1.5 text-xs font-bold text-slate-500 dark:text-slate-400">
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

          {/* 3-step scope: Admin (global) -> Country -> Branch, enabled by the signed-in role */}
          <div className="flex flex-wrap items-center gap-1.5" data-testid="ledger-scope-steps">
            <button
              type="button"
              disabled={scope !== "super_admin"}
              onClick={() => { setScopeCountry(""); setScopeBranch(""); }}
              className={`h-8 rounded-lg border px-2.5 text-xs font-bold shadow-xs disabled:cursor-not-allowed disabled:opacity-60 ${!effectiveCountry ? "border-emerald-600 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300" : "border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"}`}
            >
              1 · {L("lgdet.step_admin", "Admin (Global)")}
            </button>
            <span aria-hidden className="text-slate-300 rtl:rotate-180">›</span>
            <select
              data-testid="ledger-scope-country"
              disabled={countryLocked}
              value={effectiveCountry}
              onChange={(e) => { setScopeCountry(e.target.value); setScopeBranch(""); }}
              className="h-8 max-w-[10rem] rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-900 shadow-xs disabled:cursor-not-allowed disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              aria-label={L("lgdet.step_country", "Country")}
            >
              {!countryLocked || countryChoices.length !== 1 ? <option value="">2 · {L("lgdet.all_countries", "All Countries")}</option> : null}
              {countryChoices.map((c) => <option key={c.id} value={c.id}>2 · {c.name}</option>)}
            </select>
            <span aria-hidden className="text-slate-300 rtl:rotate-180">›</span>
            <select
              data-testid="ledger-scope-branch"
              disabled={branchLocked}
              value={effectiveBranch}
              onChange={(e) => setScopeBranch(e.target.value)}
              className="h-8 max-w-[10rem] rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-900 shadow-xs disabled:cursor-not-allowed disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              aria-label={L("lgdet.step_branch", "Branch")}
            >
              {!branchLocked || branchChoices.length !== 1 ? <option value="">3 · {L("lgdet.all_branches", "All Branches")}</option> : null}
              {branchChoices.map((b) => <option key={b.id} value={b.id}>3 · {b.name}</option>)}
            </select>
          </div>

          {/* Date range (universal picker) */}
          <div className="min-w-[15rem]">
            <ErpDatePicker
              mode="range"
              lang={lang}
              size="sm"
              value={{ from: fromDate || null, to: toDate || null }}
              onApply={(v) => { setFromDate(v.from ?? ""); setToDate(v.to ?? ""); }}
            />
          </div>

          {/* Filter by Country / Branch / User */}
          <div className="flex items-center gap-1.5">
            <select
              className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold shadow-xs focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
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
              <div className="w-[160px]">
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
              className="h-8 gap-1.5 rounded-lg px-3.5 text-xs font-bold shadow-xs bg-emerald-600 hover:bg-emerald-700 text-white"
            >
              {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Search className="h-3.5 w-3.5" />}
              <span>{tr("Apply")}</span>
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={handleReset}
              className="h-8 rounded-lg px-3 text-xs font-semibold shadow-xs hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              {tr("Reset")}
            </Button>
          </div>
        </div>
      </div>

      {/* ── Top Three Information Panels (Branch Details, Customer / Account Details, Ledger / Balance Summary) ── */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
        {/* Panel 1: Branch Details */}
        <div className="rounded-xl border border-slate-200/90 bg-white p-3.5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2 mb-2.5 dark:border-slate-800">
            <h5 className="text-xs font-black uppercase tracking-wider text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
              <Building className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
              <span>{tr("Branch Details")}</span>
            </h5>
            <span className="rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-mono font-bold text-blue-700 dark:bg-blue-950 dark:text-blue-300">
              {(header as any)?.cityBranchCode || (header as any)?.countryBranchCode || (header as any)?.branchCode || "—"}
            </span>
          </div>
          <div className="space-y-1.5 text-xs">
            <div className="flex justify-between gap-2">
              <span className="text-slate-400 font-medium">{tr("Branch Name")}:</span>
              <span className="font-semibold text-slate-800 dark:text-slate-200 text-end truncate">
                {header?.cityBranchName || header?.countryBranchName || tr("Main Office")}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-400 font-medium">{tr("Branch Code")}:</span>
              <span className="font-mono font-bold text-slate-700 dark:text-slate-300">
                <bdi dir="ltr">{(header as any)?.branchCode || (header as any)?.cityBranchCode || (header as any)?.countryBranchCode || "—"}</bdi>
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-400 font-medium">{tr("Country")}:</span>
              <span className="font-medium text-slate-700 dark:text-slate-300">{header?.countryName || "—"}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-400 font-medium">{tr("State / Province")}:</span>
              <span className="font-medium text-slate-700 dark:text-slate-300">{(header as any)?.stateName || "—"}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-400 font-medium">{tr("City")}:</span>
              <span className="font-medium text-slate-700 dark:text-slate-300">{(header as any)?.cityName || "—"}</span>
            </div>
            <div className="flex justify-between gap-2 pt-1 border-t border-slate-100 dark:border-slate-800">
              <span className="text-slate-400 font-medium shrink-0">{tr("Address")}:</span>
              <span className="font-medium text-slate-700 dark:text-slate-300 text-end text-[11px] truncate">
                {header?.address || [header?.cityName, header?.countryName].filter(Boolean).join(", ") || "—"}
              </span>
            </div>
          </div>
        </div>

        {/* Panel 2: Customer / Account Details */}
        <div className="rounded-xl border border-slate-200/90 bg-white p-3.5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2 mb-2.5 dark:border-slate-800">
            <h5 className="text-xs font-black uppercase tracking-wider text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
              <BookOpen className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>{tr("Customer / Account Details")}</span>
            </h5>
            <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-mono font-bold text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
              <CurrencyName code={header?.ledgerCurrency || "—"} />
            </span>
          </div>
          <div className="text-xs">
            {/* Identity: avatar + name + account no + real category / account-type badges */}
            <div className="flex items-start gap-2.5 pb-2.5">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-violet-500 to-indigo-600 text-sm font-black text-white">
                {((header?.accountName || header?.ledgerName || "?").trim().split(/\s+/).map((w) => w[0]).slice(0, 2).join("") || "?").toUpperCase()}
              </span>
              <div className="min-w-0 flex-1">
                <div className="font-black text-slate-900 dark:text-slate-100 text-sm truncate">
                  {header?.accountName || header?.ledgerName || "—"}
                </div>
                <div className="font-mono text-[11px] text-slate-400"><bdi dir="ltr">{header?.accountCode || header?.ledgerCode || "—"}</bdi></div>
                <div className="mt-1 flex flex-wrap gap-1">
                  {(header as any)?.accountCategory ? (
                    <span className="inline-flex items-center rounded bg-violet-50 px-1.5 py-0.5 text-[10px] font-bold text-violet-700 dark:bg-violet-950/50 dark:text-violet-300">
                      {centralT(lang, "lgen.col_category", "Category")}: <bdi dir="auto" className="ms-1">{(header as any).accountCategory}</bdi>
                    </span>
                  ) : null}
                  {header?.accountKind ? (
                    <span className="inline-flex items-center rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-bold text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300 capitalize">
                      <bdi dir="auto">{header.accountKind}</bdi>
                    </span>
                  ) : null}
                </div>
              </div>
            </div>
            {/* Contacts with icons */}
            <div className="space-y-1.5 border-t border-slate-100 pt-2 dark:border-slate-800">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-slate-400 font-medium"><Phone className="h-3.5 w-3.5 text-sky-500" />{centralT(lang, "dtl.mobile", "Mobile")}</span>
                <span className="font-mono text-slate-700 dark:text-slate-300"><bdi dir="ltr">{pickContact(["mobile", "phone"]) || (header as any)?.accountPhone || "—"}</bdi></span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-slate-400 font-medium"><MessageCircle className="h-3.5 w-3.5 text-emerald-500" />{tr("WhatsApp")}</span>
                <span className="font-mono text-slate-700 dark:text-slate-300"><bdi dir="ltr">{pickContact(["whatsapp"]) || (header as any)?.accountPhone || "—"}</bdi></span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-slate-400 font-medium"><Mail className="h-3.5 w-3.5 text-violet-500" />{tr("Email")}</span>
                <span className="font-mono text-slate-700 dark:text-slate-300 text-[11px] truncate">{pickContact(["email"]) || (header as any)?.accountEmail || "—"}</span>
              </div>
            </div>
            {/* Account location */}
            <div className="mt-2 border-t border-slate-100 pt-2 dark:border-slate-800">
              <div className="mb-1 flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-slate-400"><MapPin className="h-3 w-3" />{centralT(lang, "dtl.account_location", "Account Location")}</div>
              <div className="space-y-1">
                <div className="flex justify-between gap-2"><span className="text-slate-400 font-medium">{tr("Country")}</span><span className="font-medium text-slate-700 dark:text-slate-300 text-end">{header?.countryName || "—"}</span></div>
                <div className="flex justify-between gap-2"><span className="text-slate-400 font-medium">{tr("State")}</span><span className="font-medium text-slate-700 dark:text-slate-300 text-end">{(header as any)?.stateName || "—"}</span></div>
                <div className="flex justify-between gap-2"><span className="text-slate-400 font-medium">{centralT(lang, "dtl.city_code", "City / City Code")}</span><span className="font-medium text-slate-700 dark:text-slate-300 text-end">{[(header as any)?.cityName, (header as any)?.cityBranchCode].filter(Boolean).join(" · ") || "—"}</span></div>
                <div className="flex justify-between gap-2"><span className="text-slate-400 font-medium shrink-0">{tr("Final Address")}</span><span className="font-medium text-slate-700 dark:text-slate-300 text-end text-[11px] truncate">{(header as any)?.accountAddress || header?.address || "—"}</span></div>
              </div>
            </div>
          </div>
        </div>

        {/* Panel 3: Ledger / Balance Summary */}
        <div className="rounded-xl border border-slate-200/90 bg-white p-3.5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2 mb-2.5 dark:border-slate-800">
            <h5 className="text-xs font-black uppercase tracking-wider text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
              <Layers className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
              <span>{centralT(lang, "dtl.balance_summary", "Ledger / Balance Summary")}</span>
            </h5>
            <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-mono font-bold text-amber-700 dark:bg-amber-950 dark:text-amber-300">
              {calculatedTotals.lines.length} {tr("Entries")}
            </span>
          </div>
          <div className="text-xs">
            {/* Hero balance */}
            <div className={`font-mono font-black text-2xl leading-tight ${
              calculatedTotals.running < 0 ? "text-rose-600 dark:text-rose-400" : "text-slate-900 dark:text-slate-100"
            }`}>
              <bdi dir="ltr"><CurrencyName code={header?.ledgerCurrency || ""} /> {fmt(calculatedTotals.running)}</bdi>
            </div>
            {/* 3-col totals */}
            <div className="mt-2.5 grid grid-cols-3 gap-2">
              <div className="rounded-lg bg-slate-50 p-1.5 dark:bg-slate-800/50">
                <div className="text-[10px] font-bold uppercase text-slate-400">{tr("Total Debit")}</div>
                <div className="font-mono font-bold text-rose-600 dark:text-rose-400 text-[11px]"><bdi dir="ltr">{fmt(calculatedTotals.sumDr)}</bdi></div>
              </div>
              <div className="rounded-lg bg-slate-50 p-1.5 dark:bg-slate-800/50">
                <div className="text-[10px] font-bold uppercase text-slate-400">{tr("Total Credit")}</div>
                <div className="font-mono font-bold text-emerald-600 dark:text-emerald-400 text-[11px]"><bdi dir="ltr">{fmt(calculatedTotals.sumCr)}</bdi></div>
              </div>
              <div className="rounded-lg bg-slate-50 p-1.5 dark:bg-slate-800/50">
                <div className="text-[10px] font-bold uppercase text-slate-400">{centralT(lang, "dtl.remaining", "Remaining")}</div>
                <div className="font-mono font-black text-slate-800 dark:text-slate-200 text-[11px]"><bdi dir="ltr">{fmt(calculatedTotals.running)}</bdi></div>
              </div>
            </div>
            {/* In USD — Super Admin only */}
            {showUsd ? (
              <div className="mt-2.5 border-t border-slate-100 pt-2 dark:border-slate-800">
                <div className="mb-1 text-[10px] font-black uppercase tracking-wider text-slate-400">{centralT(lang, "dtl.in_usd", "In USD")}</div>
                <div className="space-y-1">
                  <div className="flex justify-between gap-2"><span className="text-slate-400 font-medium">{centralT(lang, "dtl.total_debit_usd", "Total Debit (USD)")}</span><span className="font-mono font-semibold text-slate-700 dark:text-slate-300"><bdi dir="ltr">{fmt(calculatedTotals.sumDrUsd)}</bdi></span></div>
                  <div className="flex justify-between gap-2"><span className="text-slate-400 font-medium">{centralT(lang, "dtl.total_credit_usd", "Total Credit (USD)")}</span><span className="font-mono font-semibold text-slate-700 dark:text-slate-300"><bdi dir="ltr">{fmt(calculatedTotals.sumCrUsd)}</bdi></span></div>
                </div>
              </div>
            ) : null}
            {/* Period */}
            <div className="mt-2.5 border-t border-slate-100 pt-2 dark:border-slate-800">
              <div className="mb-1 text-[10px] font-black uppercase tracking-wider text-slate-400">{centralT(lang, "dtl.period", "Period")}</div>
              <div className="space-y-1">
                <div className="flex justify-between gap-2"><span className="text-slate-400 font-medium">{tr("Starting Date")}</span><span className="font-mono text-slate-700 dark:text-slate-300"><bdi dir="ltr">{fromDate || "—"}</bdi></span></div>
                <div className="flex justify-between gap-2"><span className="text-slate-400 font-medium">{tr("Last Date")}</span><span className="font-mono text-slate-700 dark:text-slate-300"><bdi dir="ltr">{toDate || "—"}</bdi></span></div>
                <div className="flex justify-between gap-2"><span className="text-slate-400 font-medium">{tr("Total Entries")}</span><span className="font-mono font-bold text-slate-800 dark:text-slate-200"><bdi dir="ltr">{calculatedTotals.lines.length}</bdi></span></div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ── Main Ledger Entries Table Card (Original Yellow Header Style) ── */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3 mb-3 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-black text-slate-900 dark:text-slate-100">
              {tr("Ledger Statement & Activity Audit")}
            </h3>
            {header && (
              <span className="text-xs text-slate-400 font-medium hidden md:inline">
                ({header.ledgerCode} • <CurrencyName code={header.ledgerCurrency} />)
              </span>
            )}
          </div>
          <span className="text-xs font-mono font-bold text-slate-500 dark:text-slate-400">
            {tr("Showing")} {calculatedTotals.lines.length} {tr("Records")}
          </span>
        </div>

        <HoverCellsArea className="overflow-x-auto rounded-xl border border-amber-300 dark:border-amber-800/80 shadow-xs" data-testid="detailed-ledger-entries-area">
          <table className="w-full min-w-[1180px] text-start border-collapse text-xs">
            <thead>
              <tr className="bg-[#fef3c7] text-[#78350f] dark:bg-amber-950/80 dark:text-amber-200 border-b-2 border-amber-300 dark:border-amber-700 font-bold">
                <Th className="px-2.5 py-2 whitespace-nowrap font-bold text-amber-950 dark:text-amber-100 border-x border-amber-200/60 dark:border-amber-800/60 text-center min-w-[6.5rem]">{L("lgdet.col_date_serial", "Date / Serial")}</Th>
                <Th className="px-2.5 py-2 whitespace-nowrap font-bold text-amber-950 dark:text-amber-100 border-x border-amber-200/60 dark:border-amber-800/60 min-w-[8rem]">{L("lgdet.col_roznamcha", "Roznamcha")}</Th>
                <Th className="px-2.5 py-2 whitespace-nowrap font-bold text-amber-950 dark:text-amber-100 border-x border-amber-200/60 dark:border-amber-800/60 min-w-[8rem]">{L("lgdet.col_user_name", "User Name")}</Th>
                <Th className="px-2.5 py-2 whitespace-nowrap font-bold text-amber-950 dark:text-amber-100 border-x border-amber-200/60 dark:border-amber-800/60 min-w-[6rem]">{L("lgdet.col_country", "Country")}</Th>
                <Th className="px-2.5 py-2 whitespace-nowrap font-bold text-amber-950 dark:text-amber-100 border-x border-amber-200/60 dark:border-amber-800/60 min-w-[7rem]">{tr("Branch")}</Th>
                <Th className="px-2.5 py-2 whitespace-nowrap font-bold text-amber-950 dark:text-amber-100 border-x border-amber-200/60 dark:border-amber-800/60 min-w-[7rem]">{L("ldg.bill_no", "Bill No")}</Th>
                <Th className="px-2.5 py-2 whitespace-nowrap font-bold text-amber-950 dark:text-amber-100 border-x border-amber-200/60 dark:border-amber-800/60 min-w-[14rem] whitespace-normal">{tr("Description / Particulars")}</Th>
                <Th className="px-2.5 py-2 whitespace-nowrap font-bold text-amber-950 dark:text-amber-100 border-x border-amber-200/60 dark:border-amber-800/60 text-end min-w-[7rem] !text-rose-800 dark:!text-rose-300">{tr("Debit (Dr)")}</Th>
                <Th className="px-2.5 py-2 whitespace-nowrap font-bold text-amber-950 dark:text-amber-100 border-x border-amber-200/60 dark:border-amber-800/60 text-end min-w-[7rem] !text-emerald-800 dark:!text-emerald-300">{tr("Credit (Cr)")}</Th>
                <Th className="px-2.5 py-2 whitespace-nowrap font-bold text-amber-950 dark:text-amber-100 border-x border-amber-200/60 dark:border-amber-800/60 text-end min-w-[7rem] font-black">{tr("Balance")}</Th>
                {showUsd ? (
                  <>
                <Th className="px-2.5 py-2 whitespace-nowrap font-bold text-amber-950 dark:text-amber-100 border-x border-amber-200/60 dark:border-amber-800/60 text-center w-[5.5rem]">{tr("USD Rate")}</Th>
                <Th className="px-2.5 py-2 whitespace-nowrap font-bold text-amber-950 dark:text-amber-100 border-x border-amber-200/60 dark:border-amber-800/60 text-end min-w-[6.5rem] !text-blue-800 dark:!text-blue-300">{tr("Dr (USD)")}</Th>
                <Th className="px-2.5 py-2 whitespace-nowrap font-bold text-amber-950 dark:text-amber-100 border-x border-amber-200/60 dark:border-amber-800/60 text-end min-w-[6.5rem] !text-amber-900 dark:!text-amber-200">{tr("Cr (USD)")}</Th>
                <Th className="px-2.5 py-2 whitespace-nowrap font-bold text-amber-950 dark:text-amber-100 border-x border-amber-200/60 dark:border-amber-800/60 text-end min-w-[6.5rem] font-black !text-blue-900 dark:!text-blue-200">{L("ldg.usd_balance", "Balance (USD)")}</Th>
                  </>
                ) : null}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {calculatedTotals.lines.map((line, idx) => (
                <tr
                  key={idx}
                  className={`hover:bg-amber-50/40 dark:hover:bg-amber-950/20 transition-colors ${idx % 2 === 1 ? "bg-slate-50/50 dark:bg-slate-800/20" : "bg-white dark:bg-slate-900"}`}
                >
                  <td className="px-2.5 py-2 align-top text-center whitespace-nowrap">
                    <div className="font-mono text-slate-700 dark:text-slate-300"><bdi dir="ltr">{line.entryDate?.split("T")[0] || "—"}</bdi></div>
                    <div className="font-mono text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      <LedgerCodeDetails code={statementSerial(line)} details={[
                        [tr("Global Serial"), line.superAdminSerialNo],
                        [tr("Country Serial"), line.countrySerialNo],
                        [tr("Branch Serial"), line.branchSerialNo],
                        [tr("Entry Serial"), line.entrySerialNo],
                      ]} />
                    </div>
                  </td>
                  <td className="px-2.5 py-2 align-top whitespace-nowrap">
                    <span className="block text-[11px] font-bold text-slate-800 dark:text-slate-200">{entryBook(line)}</span>
                    {entryKind(line) ? <span className="mt-0.5 inline-block rounded bg-blue-100 px-1.5 py-0.5 text-[11px] font-bold text-blue-800 dark:bg-blue-950 dark:text-blue-300">{entryKind(line)}</span> : null}
                    <span className="block font-mono text-[11px] text-slate-500 dark:text-slate-400"><bdi dir="ltr">{statementSerial(line) || "—"}</bdi></span>
                  </td>
                  <td className="px-2.5 py-2 align-top text-slate-800 dark:text-slate-200">
                    <div className="font-semibold">{line.createdByName ? <bdi>{line.createdByName}</bdi> : "—"}</div>
                    {line.createdByCode ? (
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        <LedgerCodeDetails code={line.createdByCode} details={[
                          [tr("User Code"), line.createdByCode], [tr("Full Name"), line.createdByName],
                        ]} />
                      </div>
                    ) : null}
                  </td>
                  <td className="px-2.5 py-2 align-top text-slate-700 dark:text-slate-300">{header?.countryName ? <bdi>{header.countryName}</bdi> : "—"}</td>
                  <td className="px-2.5 py-2 align-top text-slate-700 dark:text-slate-300">
                    <div>{line.branchName ? <bdi>{line.branchName}</bdi> : "—"}</div>
                    {line.branchCode ? (
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        <LedgerCodeDetails code={line.branchCode} details={[
                          [tr("Branch Code"), line.branchCode], [tr("Branch Name"), line.branchName],
                        ]} />
                      </div>
                    ) : null}
                  </td>
                  <td className="px-2.5 py-2 align-top font-mono font-bold text-slate-800 dark:text-slate-200 whitespace-nowrap">
                    <LedgerCodeDetails code={statementReference(line)} details={[
                      [L("ldg.bill_no", "Bill No"), line.bill?.number || line.billNo], [L("ldg.voucher_no", "Voucher No"), line.referenceNo],
                    ]} />
                  </td>
                  <td className="px-2.5 py-2 align-top text-slate-700 dark:text-slate-300 min-w-[14rem] max-w-sm leading-snug">
                    {line.bill?.goods && <div className="font-semibold">{localizeGoods(line.bill.goods, lang)}</div>}
                    {billDetails(line).map(([label, value]) => (
                      <div key={label} className="text-[11px] whitespace-nowrap"><span>{label}: </span><bdi>{value}</bdi></div>
                    ))}
                    <div>{line.description || (!line.bill ? "—" : null)}</div>
                  </td>
                  <td className="px-2.5 py-2 align-top text-end font-mono tabular-nums whitespace-nowrap min-w-[7rem] font-bold text-rose-600 dark:text-rose-400">
                    {line.debit ? <bdi dir="ltr">{fmt(line.debit)}</bdi> : "—"}
                  </td>
                  <td className="px-2.5 py-2 align-top text-end font-mono tabular-nums whitespace-nowrap min-w-[7rem] font-bold text-emerald-600 dark:text-emerald-400">
                    {line.credit ? <bdi dir="ltr">{fmt(line.credit)}</bdi> : "—"}
                  </td>
                  <td
                    className={`px-2.5 py-2 align-top text-end font-mono tabular-nums font-black whitespace-nowrap min-w-[7rem] ${
                      line.runningBalance < 0
                        ? "text-rose-600 dark:text-rose-400"
                        : line.runningBalance > 0
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-slate-600 dark:text-slate-400"
                    }`}
                  >
                    <bdi dir="ltr">{fmt(line.runningBalance)}</bdi>
                  </td>
                  {showUsd ? (
                    <>
                      <td className="px-2.5 py-2 align-top text-center font-mono tabular-nums text-slate-500 whitespace-nowrap w-[5.5rem]">
                        {line.usdRate ? <bdi dir="ltr">{line.usdRate.toFixed(4)}</bdi> : "—"}
                      </td>
                  <td className="px-2.5 py-2 align-top text-end font-mono tabular-nums whitespace-nowrap min-w-[7rem] min-w-[6.5rem] font-semibold text-blue-600 dark:text-blue-400">
                    {line.debit ? <bdi dir="ltr">{fmt((line as any).drUsd)}</bdi> : "—"}
                  </td>
                  <td className="px-2.5 py-2 align-top text-end font-mono tabular-nums whitespace-nowrap min-w-[7rem] min-w-[6.5rem] font-semibold text-amber-600 dark:text-amber-400">
                    {line.credit ? <bdi dir="ltr">{fmt((line as any).crUsd)}</bdi> : "—"}
                  </td>
                  <td className="px-2.5 py-2 align-top text-end font-mono tabular-nums whitespace-nowrap min-w-[7rem] min-w-[6.5rem] font-black text-blue-700 dark:text-blue-300">
                    <bdi dir="ltr">{fmt((line as any).runningUsd)}</bdi>
                  </td>
                    </>
                  ) : null}
                </tr>
              ))}

              {calculatedTotals.lines.length === 0 && !loading && (
                <tr>
                  <td colSpan={showUsd ? 14 : 10} className="text-center py-10 text-slate-400">
                    <BookOpen className="h-8 w-8 mx-auto mb-2 opacity-30" />
                    <p className="text-sm font-semibold">{tr("No ledger transactions found for the selected period.")}</p>
                    <p className="text-xs mt-1">{tr("Please choose an account from the search selector above or adjust your date range.")}</p>
                  </td>
                </tr>
              )}

              {loading && (
                <tr>
                  <td colSpan={showUsd ? 14 : 10} className="text-center py-10 text-slate-500">
                    <Loader2 className="h-6 w-6 animate-spin mx-auto mb-2 text-primary" />
                    <p className="text-xs font-semibold">{tr("Loading live ledger statement from database...")}</p>
                  </td>
                </tr>
              )}
            </tbody>

            {calculatedTotals.lines.length > 0 && (
              <tfoot>
                <tr className="bg-amber-100/80 dark:bg-amber-950/70 font-bold border-t-2 border-amber-300 dark:border-amber-700">
                  <td colSpan={7} className="px-2.5 py-2 text-end uppercase tracking-wider text-amber-950 dark:text-amber-100 font-black">
                    {tr("Grand Totals")}
                  </td>
                  <td className="px-2.5 py-2 align-top text-end font-mono tabular-nums whitespace-nowrap min-w-[7rem] font-black text-rose-600 dark:text-rose-400">
                    <bdi dir="ltr">{fmt(calculatedTotals.sumDr)}</bdi>
                  </td>
                  <td className="px-2.5 py-2 align-top text-end font-mono tabular-nums whitespace-nowrap min-w-[7rem] font-black text-emerald-600 dark:text-emerald-400">
                    <bdi dir="ltr">{fmt(calculatedTotals.sumCr)}</bdi>
                  </td>
                  <td
                    className={`px-2.5 py-2 text-end font-mono tabular-nums font-black whitespace-nowrap ${
                      calculatedTotals.running < 0
                        ? "text-rose-600 dark:text-rose-400"
                        : calculatedTotals.running > 0
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-slate-700 dark:text-slate-300"
                    }`}
                  >
                    <bdi dir="ltr">{fmt(calculatedTotals.running)}</bdi>
                  </td>
                  {showUsd ? (
                    <>
                      <td className="px-2.5 py-2 text-center text-slate-400">—</td>
                  <td className="px-2.5 py-2 align-top text-end font-mono tabular-nums whitespace-nowrap min-w-[7rem] font-bold text-blue-700 dark:text-blue-400">
                    <bdi dir="ltr">{fmt(calculatedTotals.sumDrUsd)}</bdi>
                  </td>
                  <td className="px-2.5 py-2 align-top text-end font-mono tabular-nums whitespace-nowrap min-w-[7rem] font-bold text-amber-700 dark:text-amber-300">
                    <bdi dir="ltr">{fmt(calculatedTotals.sumCrUsd)}</bdi>
                  </td>
                  <td className="px-2.5 py-2 align-top text-end font-mono tabular-nums whitespace-nowrap min-w-[7rem] font-black text-blue-700 dark:text-blue-300">
                    <bdi dir="ltr">{fmt(calculatedTotals.runningUsd)}</bdi>
                  </td>
                    </>
                  ) : null}
                </tr>
              </tfoot>
            )}
          </table>
        </HoverCellsArea>
      </div>
    </div>
  );
}