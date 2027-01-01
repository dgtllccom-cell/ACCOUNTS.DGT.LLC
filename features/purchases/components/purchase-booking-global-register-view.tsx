"use client";

import { printScreen } from "@/lib/reports/print-dom-fragment";
import React, { useState, useEffect, useMemo, useRef, useCallback } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  ShoppingCart,
  Crown,
  ChevronDown,
  Filter,
  SlidersHorizontal,
  Check,
  AlertTriangle,
  CheckCircle2,
  MoreVertical,
  Maximize2,
  Minimize2,
  Printer,
  FileSpreadsheet,
  FileText,
  Download,
  RotateCcw,
  Eye,
  Calendar,
  Globe,
  Building2,
  User,
  Layers,
  Search,
  RefreshCw,
  X,
  Sparkles,
  ArrowRight,
  BookOpen,
  CreditCard,
  Grid,
  Send
} from "lucide-react";
import { translateHeader } from "@/lib/i18n/table-headers";
import { divideSummary } from "@/lib/purchases/divide-summary";
import { t } from "@/lib/i18n/ui";
import { normalizeSupportedLanguage } from "@/lib/i18n/languages";
import { bookingCountryKey, bookingCountryTotals, MISSING_BOOKING_COUNTRY } from "@/lib/purchase-ui/booking-country-totals";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { MONTHS_SHORT } from "@/lib/datetime/erp-date";
import { ErpDatePicker } from "@/components/ui/erp-date-picker";
import { cn } from "@/lib/utils";
import {
  RegisterBreakdownCard, RegisterCards, RegisterChip, RegisterHero, RegisterListBar, RegisterStatusCard, RegisterSummaryCard,
  registerBreakdown, registerLevelOf, registerMoney, registerStatus, registerViewLevel, soleOf, regGhostBtn, regNewBtn, useRegisterScope, usdSummary, useUsdRates,
  type RegLine,
} from "@/components/registers/register-chrome";
import { billFxOperator, toBaseAmount } from "@/lib/purchases/fx-operator";
import { ViewportActionMenu } from "@/components/ui/viewport-action-menu";
import { InvoiceDocumentView } from "@/components/invoices/invoice-document-view";
import { OpenFullBillModal } from "@/components/invoices/open-full-bill-modal";
import { ScannedDraftsStrip } from "@/features/document-intelligence/components/scanned-drafts-strip";
import { PurchaseOrderWizard } from "@/features/purchases/components/purchase-order-wizard.jsx";
import { BookingLedgerTransferDialog } from "@/features/purchases/components/booking-ledger-transfer-dialog";
import {
  buildPurchaseBookingPaymentEntryUrl,
  resolvePurchaseBookingPaymentEntryDestination,
} from "@/lib/services/purchase-booking-transfer-routing";
import { normalizeCanonicalCountryName } from "@/lib/purchase-ui/country-name";

/** Same split the Booking Status card always used: completed (or fully paid) / partly paid / pending. */
function bookingPayState(r: any): "completed" | "partial" | "pending" {
  const purchAmt = Number(r.purchaseAmount || r.totalPurchaseAmount || 0);
  const paidAmt = Number(r.advance_paid || 0) + Number(r.remaining_paid || 0);
  const st = String(r.status || "").toLowerCase();
  if (st === "completed" || st === "posted" || st === "received" || st === "transferred" || (purchAmt > 0 && paidAmt >= purchAmt - 0.05)) return "completed";
  return paidAmt > 0.05 ? "partial" : "pending";
}

interface PurchaseBookingGlobalRegisterViewProps {
  session: any;
  lang?: string;
  initialPurchaseId?: string | null;
}

export function PurchaseBookingGlobalRegisterView({
  session,
  lang: propLang,
  initialPurchaseId = null,
}: PurchaseBookingGlobalRegisterViewProps) {
  const activeLang = useActiveLanguage();
  const lang = propLang || activeLang || "en";
  const tr = useCallback((key: string) => (key === "Ex. Rate" ? t(normalizeSupportedLanguage(lang), "purchase.ex_rate", "Ex. Rate")
    : key === "Divide" ? t(normalizeSupportedLanguage(lang), "purchase.th_divide", "Divide")
    : key === "Qty in pricing unit" ? t(normalizeSupportedLanguage(lang), "purchase.th_divide_detail", "Qty in pricing unit")
    : translateHeader(lang, key)), [lang]);
  const isRtl = ["ur", "ar", "fa", "ps"].includes(lang);
  const unknownCountry = t(normalizeSupportedLanguage(lang), "acct.agrv_unknown_country", "Unknown Country");

  const router = useRouter();
  const searchParams = useSearchParams();
  const modeParam = searchParams.get("mode");
  const idParam = searchParams.get("id") || searchParams.get("purchaseId") || initialPurchaseId;
  const purchaseOrderNoParam = searchParams.get("purchaseOrderNo");

  // Form mode vs Register mode
  const [isFormMode, setIsFormMode] = useState<boolean>(() => modeParam === "new" || Boolean(idParam));
  const [, setWizardActiveTab] = useState<string>("booking");
  const [loadedOrderNo, setLoadedOrderNo] = useState<string>(purchaseOrderNoParam || "");

  useEffect(() => {
    if (purchaseOrderNoParam) setLoadedOrderNo(purchaseOrderNoParam);
  }, [purchaseOrderNoParam]);

  useEffect(() => {
    if (modeParam === "new" || idParam) {
      setIsFormMode(true);
    } else {
      setIsFormMode(false);
    }
  }, [modeParam, idParam]);

  // Data states
  const [reports, setReports] = useState<any[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [usdRates, setUsdRates] = useState<Record<string, number>>({});
  const [selectedRow, setSelectedRow] = useState<any | null>(null);
  const [fullBillRow, setFullBillRow] = useState<any | null>(null);
  const [drawerOpen, setDrawerOpen] = useState<boolean>(false);
  // the bill page opens as the bill's View or as its transfer; Print view keeps the invoice window
  const [viewing, setViewing] = useState(false);

  // UI Menus & Popups
  const [reportsOpen, setReportsOpen] = useState<boolean>(false);
  const [actionsOpen, setActionsOpen] = useState<boolean>(false);
  const [filterModalOpen, setFilterModalOpen] = useState<boolean>(false);
  const [isFullScreen, setIsFullScreen] = useState<boolean>(false);
  // Ledger Transfer (DR/CR posting) — a separate step from Booking Save and from Loading Transfer
  const [ledgerTransferOrderId, setLedgerTransferOrderId] = useState<string | null>(null);

  // Filters
  const [filterDateFrom, setFilterDateFrom] = useState<string>("");
  const [filterDateTo, setFilterDateTo] = useState<string>("");
  const [filterCountry, setFilterCountry] = useState<string>("all");
  const [filterBranch, setFilterBranch] = useState<string>("all");
  const [filterSupplier, setFilterSupplier] = useState<string>("all");
  const [filterStatus, setFilterStatus] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");
  // Quick chips on the list bar (table only; the cards keep all filtered bills)
  const [quickState, setQuickState] = useState<"all" | "pending" | "partial" | "completed">("all");

  const reportsRef = useRef<HTMLDivElement>(null);
  const actionsRef = useRef<HTMLDivElement>(null);

  // Close menus on outside click
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (reportsRef.current && !reportsRef.current.contains(e.target as Node)) {
        setReportsOpen(false);
      }
      if (actionsRef.current && !actionsRef.current.contains(e.target as Node)) {
        setActionsOpen(false);
      }

    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // The selected row as the invoice mapper expects it (same mapping as the Booking Journal's Document Center).
  const selectedInvoiceRecord = useMemo(() => {
    const r: any = selectedRow;
    if (!r) return {};
    const form = r.form_data?.form || {};
    return {
      ...r,
      created_at: r.created_at || r.createdAt || r.bookingDate || null,
      id: r.id,
      purchase_order_no: r.purchaseBookingOrderNumber || r.purchase_order_no,
      purchase_contract_no: r.purchaseContractNo || r.purchase_contract_no,
      currency_code: r.currency || r.finalCurrency || r.currency_code,
      exchange_rate: r.exchange_rate,
      country_id: form.countryId ?? null,
      country_branch_id: form.countryBranchId ?? null,
      city_branch_id: form.cityBranchId ?? null,
      country_name: r.countryName,
      branch_name: r.branchName,
      form_data: r.form_data,
    };
  }, [selectedRow]);
  const selectedInvoiceScope = useMemo(() => {
    const r: any = selectedRow;
    const form = r?.form_data?.form || {};
    return {
      countryId: form.countryId || null,
      countryBranchId: form.countryBranchId || null,
      cityBranchId: form.cityBranchId || null,
      countryName: r?.countryName || null,
      branchName: r?.branchName || null,
    };
  }, [selectedRow]);

  // Fetch reports from genuine API
  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/erp/purchases/booking-journal-report?limit=1500", { cache: "no-store" });
      const json = await res.json();
      if (json.ok && json.data) {
        const normalizedReports = (json.data.reports || []).map((r: any) => ({
          ...r,
          countryName: normalizeCanonicalCountryName(r.countryName, "-"),
        }));
        setReports(normalizedReports);
        if (json.data.usdRates) setUsdRates(json.data.usdRates);
      }
    } catch (err) {
      console.error("Failed to load purchase booking reports:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Distinct filter options
  const filterOptions = useMemo(() => {
    const countries = new Set<string>();
    const branches = new Set<string>();
    const suppliers = new Set<string>();
    const statuses = new Set<string>();

    reports.forEach((r) => {
      countries.add(bookingCountryKey(r.countryName));
      if (r.branchName && r.branchName !== "-") branches.add(r.branchName);
      if (r.supplierName && r.supplierName !== "-") suppliers.add(r.supplierName);
      if (r.status && r.status !== "-") statuses.add(r.status);
    });

    return {
      countries: Array.from(countries).sort(),
      branches: Array.from(branches).sort(),
      suppliers: Array.from(suppliers).sort(),
      statuses: Array.from(statuses).sort(),
    };
  }, [reports]);

  // Rows filtered by all criteria except country (keeps all countries clickable in the Country card)
  const baseRowsWithoutCountry = useMemo(() => {
    return reports.filter((r) => {
      if (filterBranch !== "all" && r.branchName !== filterBranch) return false;
      if (filterSupplier !== "all" && r.supplierName !== filterSupplier) return false;
      if (filterStatus !== "all" && String(r.status).toLowerCase() !== filterStatus.toLowerCase()) return false;

      if (filterDateFrom) {
        const d = r.purchaseDate || r.bookingDate || r.createdAt;
        if (d && new Date(d) < new Date(filterDateFrom)) return false;
      }
      if (filterDateTo) {
        const d = r.purchaseDate || r.bookingDate || r.createdAt;
        if (d && new Date(d) > new Date(filterDateTo + "T23:59:59")) return false;
      }

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const bNo = String(r.purchaseBookingOrderNumber || r.purchase_order_no || r.billNumber || "").toLowerCase();
        const sName = String(r.supplierName || r.purchaseAccountName || "").toLowerCase();
        const bName = String(r.buyerName || r.salesAccountName || "").toLowerCase();
        const gName = String(r.productName || r.goodsDescription || "").toLowerCase();
        const origin = String(r.form_data?.form?.originCountry || r.form_data?.goodsEntries?.[0]?.origin || "").toLowerCase();
        if (!bNo.includes(q) && !sName.includes(q) && !bName.includes(q) && !gName.includes(q) && !origin.includes(q)) {
          return false;
        }
      }
      return true;
    });
  }, [reports, filterBranch, filterSupplier, filterStatus, filterDateFrom, filterDateTo, searchQuery]);

  // Filtered rows
  const filteredRows = useMemo(() => {
    if (filterCountry === "all") return baseRowsWithoutCountry;
    return baseRowsWithoutCountry.filter((r) => bookingCountryKey(r.countryName) === filterCountry);
  }, [baseRowsWithoutCountry, filterCountry]);

  // Card 1: Purchase Booking Summary. Amounts are kept per currency: nothing is converted,
  // so no exchange rate is needed and a PKR amount is never labelled as USD.
  const summaryMetrics = useMemo(() => {
    const purchaseByCur: Record<string, number> = {};
    const paidByCur: Record<string, number> = {};
    let completedCount = 0;
    let pendingCount = 0;

    filteredRows.forEach((r) => {
      const cur = String(r.currency || "USD").toUpperCase();
      const purchAmt = Number(r.purchaseAmount || r.totalPurchaseAmount || 0);
      const paidAmt = Number(r.advance_paid || 0) + Number(r.remaining_paid || 0);

      purchaseByCur[cur] = (purchaseByCur[cur] || 0) + purchAmt;
      paidByCur[cur] = (paidByCur[cur] || 0) + paidAmt;

      const st = String(r.status || "").toLowerCase();
      const isCompleted = st === "completed" || st === "posted" || st === "received" || st === "transferred" || (purchAmt > 0 && paidAmt >= purchAmt - 0.05);
      if (isCompleted) {
        completedCount++;
      } else {
        pendingCount++;
      }
    });

    const balanceByCur: Record<string, number> = {};
    Object.keys(purchaseByCur).forEach((cur) => {
      balanceByCur[cur] = Math.max(0, (purchaseByCur[cur] || 0) - (paidByCur[cur] || 0));
    });

    return {
      totalBills: filteredRows.length,
      purchaseByCur,
      paidByCur,
      balanceByCur,
      completed: completedCount,
      pending: pendingCount,
    };
  }, [filteredRows]);

  // Card 2: Booking Status breakdown
  const statusMetrics = useMemo(() => {
    let completed = 0;
    let partial = 0;
    let pending = 0;
    const total = filteredRows.length;

    filteredRows.forEach((r) => {
      const purchAmt = Number(r.purchaseAmount || r.totalPurchaseAmount || 0);
      const paidAmt = Number(r.advance_paid || 0) + Number(r.remaining_paid || 0);
      const st = String(r.status || "").toLowerCase();

      if (st === "completed" || st === "posted" || st === "received" || st === "transferred" || (purchAmt > 0 && paidAmt >= purchAmt - 0.05)) {
        completed++;
      } else if (paidAmt > 0.05) {
        partial++;
      } else {
        pending++;
      }
    });

    return {
      completed,
      completedPct: total > 0 ? ((completed / total) * 100).toFixed(1) : "0.0",
      partial,
      partialPct: total > 0 ? ((partial / total) * 100).toFixed(1) : "0.0",
      pending,
      pendingPct: total > 0 ? ((pending / total) * 100).toFixed(1) : "0.0",
      total,
    };
  }, [filteredRows]);

  // Defined before the first render-time use (countryMetrics below runs during render).
  const shortenCountry = (c: string) => {
    const canon = normalizeCanonicalCountryName(c, "—");
    if (canon === "United Arab Emirates") return "UAE";
    return canon;
  };

  // Keep each final currency separate and use the same country key as the register filter.
  const countryMetrics = useMemo(() => bookingCountryTotals(baseRowsWithoutCountry), [baseRowsWithoutCountry]);

  // Overall totals for bottom table footer
  const tableTotals = useMemo(() => {
    let totalQty = 0;
    let totalGrossKg = 0;
    let totalNetKg = 0;
    let totalPurchUSD = 0;
    let totalFinalAED = 0;
    let totalPaidUSD = 0;
    let totalBalAED = 0;

    filteredRows.forEach((r) => {
      const form = r.form_data?.form || {};
      const exRate = Number(r.exchange_rate ?? form.exchangeRate ?? 1);
      const fxOperator = billFxOperator(r.form_data);
      const purchAmt = Number(r.purchaseAmount || r.totalPurchaseAmount || 0);
      const finalAmt = r.finalAmount == null ? toBaseAmount(purchAmt, exRate, fxOperator) : Number(r.finalAmount);
      const paidPC = Number(r.advance_paid || form.advancePaid || 0) + Number(r.remaining_paid || form.remainingPaid || 0);
      const balPC = Math.max(0, purchAmt - paidPC);
      const balFC = balPC * exRate;

      totalQty += Number(r.quantity || form.totalQuantity || 0);
      totalGrossKg += Number(r.totalGrossWeight || form.grossWeight || 0);
      totalNetKg += Number(r.totalNetWeight || form.netWeight || 0);
      totalPurchUSD += purchAmt;
      totalFinalAED += finalAmt;
      totalPaidUSD += paidPC;
      totalBalAED += balFC;
    });

    return {
      totalQty,
      totalGrossKg,
      totalNetKg,
      totalPurchUSD,
      totalFinalAED,
      totalPaidUSD,
      totalBalAED,
    };
  }, [filteredRows]);

  // Format helpers
  const fmt = (n: number) => n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const fmtInt = (n: number) => n.toLocaleString();
  // One line per currency (e.g. "PKR 20,250,000.00" then "USD 230,000.00"). Never summed across currencies.
  const renderCurrencyLines = (values: Record<string, number>) => {
    const keys = Object.keys(values).sort();
    if (keys.length === 0) return <>—</>;
    return (
      <span className="flex flex-col items-end">
        {keys.map((cur) => (
          <span key={cur}>{cur} {fmt(values[cur])}</span>
        ))}
      </span>
    );
  };

  const formatDashDate = (val: any) => {
    if (!val) return "—";
    const d = new Date(val);
    if (isNaN(d.getTime())) return String(val).slice(0, 10) || "—";
    const day = String(d.getDate()).padStart(2, "0");
    const months = MONTHS_SHORT[lang] ?? MONTHS_SHORT.en;
    const mon = months[d.getMonth()];
    const yr = d.getFullYear();
    return `${day}-${mon}-${yr}`;
  };

  const getCountryFlag = (country: string) => {
    const c = country.toLowerCase();
    if (c.includes("uae") || c.includes("dubai") || c.includes("emirates")) return "🇦🇪";
    if (c.includes("pakistan") || c.includes("pk")) return "🇵🇰";
    if (c.includes("afghanistan") || c.includes("af")) return "🇦🇫";
    if (c.includes("iran") || c.includes("ir")) return "🇮🇷";
    if (c.includes("china") || c.includes("cn")) return "🇨🇳";
    if (c.includes("india") || c.includes("in")) return "🇮🇳";
    if (c.includes("usa") || c.includes("america") || c.includes("us")) return "🇺🇸";
    if (c.includes("vietnam") || c.includes("vn")) return "🇻🇳";
    return "🌐";
  };

  const getStatusBadge = (st: string) => {
    const s = String(st || "draft").toLowerCase();
    if (s.includes("load") || s === "loading") {
      return <span className="inline-block px-2.5 py-0.5 rounded-md text-[11px] font-bold bg-[#dbeafe] text-[#1e40af]">{tr("Loading")}</span>;
    }
    if (s.includes("receiv") || s === "received" || s === "completed" || s === "posted") {
      return <span className="inline-block px-2.5 py-0.5 rounded-md text-[11px] font-bold bg-[#dcfce7] text-[#166534]">{tr("Received")}</span>;
    }
    if (s.includes("transit") || s === "in transit") {
      return <span className="inline-block px-2.5 py-0.5 rounded-md text-[11px] font-bold bg-[#fef3c7] text-[#92400e]">{tr("In Transit")}</span>;
    }
    return <span className="inline-block px-2.5 py-0.5 rounded-md text-[11px] font-bold bg-slate-100 text-slate-700">{st || "Draft"}</span>;
  };

  // Transfer status — decided ONLY from the server's verified posting evidence (r.transferEvidence), never from
  // lifecycle status text or workflow flags. A row without evidence (older response / failed lookup) is "unverified":
  // it is never shown as Transferred and never shown as No Transfer.
  const transferStateOf = useCallback((r: any): "verified" | "none" | "unverified" => {
    const st = r?.transferEvidence?.state;
    return st === "verified" || st === "none" ? st : "unverified";
  }, []);

  // Sorted rows: bills awaiting transfer first, then bills whose transfer could not be verified, verified transfers last
  const sortedRows = useMemo(() => {
    const rank = (r: any) => { const t = transferStateOf(r); return t === "none" ? 0 : t === "unverified" ? 1 : 2; };
    const rows = quickState === "all" ? filteredRows : filteredRows.filter((r) => bookingPayState(r) === quickState);
    return [...rows].sort((a, b) => {
      const d = rank(a) - rank(b);
      if (d !== 0) return d;
      const dA = new Date(a.purchaseDate || a.bookingDate || a.createdAt || 0).getTime();
      const dB = new Date(b.purchaseDate || b.bookingDate || b.createdAt || 0).getTime();
      return dB - dA;
    });
  }, [filteredRows, transferStateOf, quickState]);

  const getCountryCurrency = (country: string) => {
    const c = String(country || "").toLowerCase();
    if (c.includes("uae") || c.includes("dubai") || c.includes("emirates")) return "AED";
    if (c.includes("pakistan") || c.includes("pk")) return "PKR";
    if (c.includes("afghanistan") || c.includes("af")) return "AFN";
    if (c.includes("iran") || c.includes("ir")) return "IRR";
    if (c.includes("china") || c.includes("cn")) return "CNY";
    if (c.includes("india") || c.includes("in")) return "INR";
    if (c.includes("saudi") || c.includes("ksa")) return "SAR";
    if (c.includes("oman")) return "OMR";
    return "AED";
  };

  const formatPaymentAction = (r: any) => {
    const form = r.form_data?.form || {};
    const rawMode = String(
      form.paymentType ||
      form.paymentCondition ||
      r.payment_type ||
      r.paymentType ||
      r.payment_mode ||
      form.paymentMode ||
      form.purchaseType ||
      ""
    ).trim();
    const dest = resolvePurchaseBookingPaymentEntryDestination(r);
    const advPct = Number(form.endorsementPercent || form.advancePercentage || form.advancePercent || 0);
    const pMode = dest.flow === "remaining" && advPct > 0
      ? "Remaining"
      : rawMode.toLowerCase().includes("credit") ? "Credit"
        : rawMode.toLowerCase().includes("endorsement") ? "Endorsement"
          : rawMode.toLowerCase().includes("advance") ? "Advance"
            : rawMode.toLowerCase().includes("cash") ? "Cash"
              : rawMode.toLowerCase().includes("bank") ? "Bank"
                : rawMode ? rawMode.charAt(0).toUpperCase() + rawMode.slice(1)
                  : advPct > 0 ? "Advance"
                    : "Invoice";

    const creditDays = form.creditDays || form.creditPeriod;
    const terms = String(r.payment_terms || form.purchaseTerms || form.creditTerms || form.termsAndConditions || "").trim();

    let termsLabel = "";
    if (advPct > 0) {
      termsLabel = `${advPct}%`;
    } else if (creditDays) {
      termsLabel = `${creditDays} Days`;
    } else if (terms && terms !== "-" && terms.toLowerCase() !== "n/a") {
      termsLabel = terms.length > 18 ? terms.slice(0, 16) + "…" : terms;
    } else if (pMode.toLowerCase() === "credit") {
      termsLabel = tr("agreed terms");
    } else {
      const advPaid = Number(r.advance_paid || form.advancePaid || 0);
      const pAmt = Number(r.purchaseAmount || r.totalPurchaseAmount || 0);
      if (pAmt > 0 && advPaid > 0) {
        const calcPct = Math.round((advPaid / pAmt) * 100);
        termsLabel = `${calcPct}%`;
      } else {
        termsLabel = tr("agreed terms");
      }
    }

    return { mode: pMode, terms: termsLabel };
  };

  // ── Register cards (owner design 18-Dec-2026). Display only — the same figures the old cards showed:
  //    final currency, final amount (saved, else purchase × rate) and paid × rate, exactly as bookingCountryTotals.
  const baseLevel = registerLevelOf(session);
  const viewLevel = registerViewLevel(baseLevel, filterCountry, filterBranch);
  const regUsdRates = useUsdRates(viewLevel === "super");
  const regLines = useMemo<RegLine[]>(() => filteredRows.map((r) => {
    const form = r.form_data?.form || {};
    const code = (v: unknown) => { const c = String(v ?? "").trim().toUpperCase().split(/\s+/)[0]; return /^[A-Z]{3}$/.test(c) ? c : null; };
    const rate = Number(r.exchange_rate || form.exchangeRate || 1) || 1;
    const purch = Number(r.purchaseAmount ?? r.totalPurchaseAmount ?? 0) || 0;
    const paidPC = (Number(r.advance_paid) || 0) + (Number(r.remaining_paid) || 0);
    const saved = r.finalAmount;
    return {
      country: bookingCountryKey(r.countryName),
      branch: r.branchName && r.branchName !== "-" ? String(r.branchName) : "—",
      group: formatPaymentAction(r).mode,
      currency: code(r.finalCurrency) ?? code(form.secondaryCurrency),
      amount: saved != null && String(saved).trim() !== "" ? Number(saved) || 0 : purch * rate,
      paid: paidPC * rate,
      isPaid: purch > 0 && paidPC >= purch - 0.05,
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [filteredRows]);
  const summaryLines = useMemo(() => {
    const lines = registerMoney(regLines);
    if (viewLevel !== "super") return { lines, missing: [] as string[] };
    return usdSummary(lines, regUsdRates);
  }, [regLines, viewLevel, regUsdRates]);
  const billStatus = useMemo(() => registerStatus(regLines), [regLines]);
  const breakdownRows = useMemo(() => registerBreakdown(regLines, viewLevel), [regLines, viewLevel]);
  const soleCountry = useMemo(() => {
    const set = new Set(reports.map((r) => bookingCountryKey(r.countryName)).filter((c) => c !== MISSING_BOOKING_COUNTRY));
    return set.size === 1 ? [...set][0] : "";
  }, [reports]);
  const scopeLabel = useRegisterScope(lang, viewLevel, filterCountry === "all" ? "" : shortenCountry(filterCountry), filterBranch !== "all" ? filterBranch : soleOf(regLines.map((l) => l.branch)), soleCountry ? shortenCountry(soleCountry) : "");
  const regT = (key: Parameters<typeof t>[1], fb: string) => t(normalizeSupportedLanguage(lang), key, fb);
  const breakdownTitle = viewLevel === "super" ? regT("reg.country_wise", "Country wise")
    : viewLevel === "country" ? regT("reg.branch_wise", "Branch wise")
    : regT("reg.paytype_wise", "Payment type wise");
  const drillBack = viewLevel === "country" && baseLevel === "super"
    ? { label: tr("All Countries"), run: () => { setFilterCountry("all"); setFilterBranch("all"); } }
    : viewLevel === "branch" && baseLevel !== "branch"
      ? { label: tr("All Branches"), run: () => setFilterBranch("all") }
      : null;
  const activeFilterCount = [filterDateFrom, filterDateTo].filter(Boolean).length
    + [filterCountry, filterBranch, filterSupplier, filterStatus].filter((v) => v !== "all").length;

  /** The payment page this bill is waiting on, with the bill marked red in its list (nothing is opened for entry). */
  const paymentPageUrl = (r: any, billNo: string) =>
    `${resolvePurchaseBookingPaymentEntryDestination(r).path}?source=booking&markBill=${encodeURIComponent(billNo)}`;

  const resetFilters = () => {
    setFilterDateFrom("");
    setFilterDateTo("");
    setFilterCountry("all");
    setFilterBranch("all");
    setFilterSupplier("all");
    setFilterStatus("all");
    setSearchQuery("");
  };

  const handleExportCsv = () => {
    const headers = [
      "#",
      "Bill No",
      "Date",
      "Country",
      "Ex Rate",
      "Supplier Name",
      "Goods Name",
      "Brand",
      "Size",
      "Qty",
      "Unit",
      "Gross Wt",
      "Net Wt",
      "Divide",
      "Divide Unit",
      "Origin",
      "Purchase Amount",
      "Purchase Currency",
      "Final Amount",
      "Final Currency",
      "Loading Country",
      "Loading Port",
      "Loading Date",
      "Receiving Country",
      "Receiving Port",
      "Receiving Date",
      "Advance Paid",
      "Remaining Due",
      "Status",
    ];

    const rows = filteredRows.map((r, i) => {
      const form = r.form_data?.form || {};
      const goods0 = r.form_data?.goodsEntries?.[0] || {};
      const exRate = Number(r.exchange_rate ?? form.exchangeRate ?? 1);
      const fxOperator = billFxOperator(r.form_data);
      const purchAmt = Number(r.purchaseAmount || r.totalPurchaseAmount || 0);
      const finalAmt = r.finalAmount == null ? toBaseAmount(purchAmt, exRate, fxOperator) : Number(r.finalAmount);

      return [
        i + 1,
        `"${r.purchaseBookingOrderNumber || r.purchase_order_no || ""}"`,
        `"${formatDashDate(r.purchaseDate || r.bookingDate)}"`,
        `"${r.countryName || ""}"`,
        exRate.toFixed(4),
        `"${(r.supplierName || "").replace(/"/g, '""')}"`,
        `"${(r.productName || goods0.goodsName || "").replace(/"/g, '""')}"`,
        `"${(goods0.brand || form.brand || "").replace(/"/g, '""')}"`,
        `"${(goods0.size || form.size || "").replace(/"/g, '""')}"`,
        Number(r.quantity || 0),
        `"${r.unit || ""}"`,
        Number(r.totalGrossWeight || 0),
        Number(r.totalNetWeight || 0),
        divideSummary(r.form_data?.goodsEntries)?.qty ?? "",
        `"${divideSummary(r.form_data?.goodsEntries)?.unit ?? ""}"`,
        `"${(form.originCountry || goods0.origin || "").replace(/"/g, '""')}"`,
        purchAmt.toFixed(2),
        `"${r.currency || "USD"}"`,
        finalAmt.toFixed(2),
        `"${r.finalCurrency || "AED"}"`,
        `"${(form.loadingCountry || "").replace(/"/g, '""')}"`,
        `"${(form.loadingPort || "").replace(/"/g, '""')}"`,
        `"${formatDashDate(form.loadingDate)}"`,
        `"${(form.receivingCountry || "").replace(/"/g, '""')}"`,
        `"${(form.receivingPort || "").replace(/"/g, '""')}"`,
        `"${formatDashDate(form.receivingDate)}"`,
        Number(r.advance_paid || 0).toFixed(2),
        Number(r.remaining_due || 0).toFixed(2),
        `"${r.status || ""}"`,
      ].join(",");
    });

    const csvContent = [headers.join(","), ...rows].join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `purchase-booking-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // If in Form Mode (e.g. creating/editing an order)
  if (isFormMode) {
    const handleBackToRegister = () => {
      setIsFormMode(false);
      router.push("/dashboard/purchase/new-purchase-booking-order");
    };
    return (
      <div dir={isRtl ? "rtl" : "ltr"} className="w-full space-y-2 px-2 pb-2 pt-0 sm:px-3 sm:pb-3">
        {/* ONE unified top bar: Back to Register + title, the wizard's title/actions (portaled into #pbk-top-title-slot /
            #pbk-top-actions-slot) and the 5-step navigation (#pbk-top-steps-slot). Always mounted so the portal targets stay
            valid; hidden on Step 4 & Step 5, which draw their own unified top strip. */}
        <div
          data-testid="pbk-unified-top-bar"
          // The page draws its own complete top bar, so the generic "← Back" page-actions strip above it is not shown.
          data-page-chrome="true"
          className={cn(
            "relative z-30 flex-col gap-2 rounded-2xl border border-blue-100 bg-gradient-to-b from-white to-blue-50/70 px-3 py-2 shadow-[0_1px_2px_rgba(16,24,40,0.05),0_6px_16px_-10px_rgba(16,24,40,0.18)] backdrop-blur dark:border-slate-800 dark:from-slate-900 dark:to-slate-900",
            "flex",
          )}
        >
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
            <div className="flex min-w-0 items-center gap-2">
              <div className="grid h-[30px] w-[30px] shrink-0 place-items-center rounded-lg bg-blue-50 dark:bg-blue-950/40">
                <FileText className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden />
              </div>
              <div className="min-w-0">
                <div id="pbk-top-title-slot" className="min-w-0 empty:hidden" />
              </div>
            </div>
            <div id="pbk-top-actions-slot" className="flex min-w-0 flex-wrap items-center gap-1.5 empty:hidden" />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-t border-slate-100 pt-2 dark:border-slate-800">
            <div id="pbk-top-steps-slot" className="min-w-0 flex-1 empty:hidden" />
            <div id="pbk-top-stepactions-slot" className="flex items-center gap-1.5 empty:hidden" />
          </div>
        </div>

        <PurchaseOrderWizard
          session={session}
          startOnForm={true}
          onBackToRegister={handleBackToRegister}
          onActiveTabChange={setWizardActiveTab}
          onOrderNoResolved={setLoadedOrderNo}
        />
      </div>
    );
  }

  return (
    <div dir={isRtl ? "rtl" : "ltr"} data-page-chrome="true" className={cn("w-full space-y-3 p-2 sm:p-3 text-slate-900 dark:text-slate-100", isFullScreen && "fixed inset-0 z-50 overflow-y-auto bg-slate-50 dark:bg-slate-950 p-4")}>

      {/* ── 1. Top bar (owner design 18-Dec-2026): title, view level, search, one Filter button, actions ── */}
      <RegisterHero
        lang={lang}
        view={viewLevel}
        title={tr("Purchase Booking")}
        scopeLabel={scopeLabel}
        crumbs={[tr("Dashboard"), tr("Purchase & Trade"), tr("Purchase Booking")]}
        icon={<ShoppingCart className="h-5 w-5" aria-hidden="true" />}
        search={searchQuery}
        onSearch={setSearchQuery}
        filterCount={activeFilterCount}
        onFilter={() => setFilterModalOpen((v) => !v)}
        onBack={() => router.back()}
      >
          {/* Reports Dropdown Button */}
          <div className="relative" ref={reportsRef}>
            <button
              type="button"
              onClick={() => setReportsOpen((v) => !v)}
              className={regGhostBtn}
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              <span>{tr("Reports")}</span>
              <ChevronDown className="h-3.5 w-3.5 opacity-80" />
            </button>

            {reportsOpen && (
              <div className="absolute start-0 top-full mt-1.5 z-40 w-60 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-slate-800 dark:bg-slate-900 animate-in fade-in-50 zoom-in-95">
                <button
                  type="button"
                  onClick={() => { setReportsOpen(false); }}
                  className="w-full flex items-center gap-2.5 rounded-lg bg-blue-50 dark:bg-blue-950/60 px-3 py-2 text-xs font-bold text-blue-700 dark:text-blue-300"
                >
                  <ShoppingCart className="h-4 w-4" />
                  <span>{tr("Purchase Booking")}</span>
                  <Check className="ms-auto h-3.5 w-3.5 text-blue-600" />
                </button>
                <a
                  href="/dashboard/purchase/purchase-booking-journal-report"
                  className="w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800/60"
                >
                  <BookOpen className="h-4 w-4 text-slate-400" />
                  <span>{tr("Purchase Booking Journal")}</span>
                </a>
                <a
                  href="/dashboard/purchase/purchase-payments"
                  className="w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800/60"
                >
                  <CreditCard className="h-4 w-4 text-slate-400" />
                  <span>{tr("Payment Report")}</span>
                </a>
                <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
                <a
                  href="/dashboard/purchase/finalized-purchase-orders"
                  className="w-full flex items-center justify-between rounded-lg px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800/60"
                >
                  <span className="flex items-center gap-2.5">
                    <Grid className="h-4 w-4 text-slate-400" />
                    <span>{tr("More Reports")}</span>
                  </span>
                  <ChevronDown className="-rotate-90 h-3 w-3 text-slate-400" />
                </a>
              </div>
            )}
          </div>

          <button type="button" onClick={() => loadData()} className={regGhostBtn}>
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{tr("Apply")}</span>
          </button>
          <button
            type="button"
            data-testid="pb-register-new"
            onClick={() => {
              setIsFormMode(true);
              router.push("/dashboard/purchase/new-purchase-booking-order?mode=new");
            }}
            className={regNewBtn}
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            <span>+ {tr("New Booking")}</span>
          </button>
          {/* Action Menu (3-dots) */}
          <div className="relative" ref={actionsRef}>
            <button
              type="button"
              onClick={() => setActionsOpen((v) => !v)}
              className={cn(regGhostBtn, "w-9 justify-center px-0")} aria-label={tr("More")}
            >
              <MoreVertical className="h-4 w-4" />
            </button>

            {actionsOpen && (
              <div className="absolute end-0 top-full mt-1.5 z-40 w-52 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-slate-800 dark:bg-slate-900 animate-in fade-in-50 zoom-in-95">
                <button
                  type="button"
                  onClick={() => {
                    setIsFullScreen((v) => !v);
                    setActionsOpen(false);
                  }}
                  className="w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800/60"
                >
                  <Maximize2 className="h-4 w-4 text-slate-400" />
                  <span>{isFullScreen ? tr("Exit Full View") : tr("Full Page View")}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    printScreen();
                    setActionsOpen(false);
                  }}
                  className="w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800/60"
                >
                  <Printer className="h-4 w-4 text-slate-400" />
                  <span>{tr("Print (Full Page)")}</span>
                </button>
                <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
                <button
                  type="button"
                  onClick={() => {
                    handleExportCsv();
                    setActionsOpen(false);
                  }}
                  className="w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800/60"
                >
                  <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
                  <span>{tr("Export Excel")}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    printScreen();
                    setActionsOpen(false);
                  }}
                  className="w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800/60"
                >
                  <FileText className="h-4 w-4 text-red-500" />
                  <span>{tr("Export PDF")}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    handleExportCsv();
                    setActionsOpen(false);
                  }}
                  className="w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800/60"
                >
                  <Download className="h-4 w-4 text-slate-500" />
                  <span>{tr("Export CSV")}</span>
                </button>
                <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
                <button
                  type="button"
                  onClick={() => {
                    resetFilters();
                    setActionsOpen(false);
                  }}
                  className="w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800/60"
                >
                  <RotateCcw className="h-4 w-4 text-amber-500" />
                  <span>{tr("Reset Filters")}</span>
                </button>
              </div>
            )}
          </div>
      </RegisterHero>
      {/* Scanned documents waiting to be completed (owner 31-Dec-2026): Open & complete opens the booking form filled from the draft */}
      <ScannedDraftsStrip targetModule="purchase_orders" lang={lang} onOpen={() => setIsFormMode(true)} />

      {/* ── 2. Summary · Booking status (bills) · Country / Branch / Payment-type wise ── */}
      <RegisterCards>
        <RegisterSummaryCard
          lang={lang}
          view={viewLevel}
          title={tr("Purchase Booking Summary")}
          amountLabel={tr("Total Purchase")}
          lines={summaryLines.lines}
          missing={summaryLines.missing}
          testId="pb-reg-summary"
        />
        <RegisterStatusCard lang={lang} view={viewLevel} {...billStatus} extra={{ pending: statusMetrics.pending, partial: statusMetrics.partial, completed: statusMetrics.completed }} onPick={(k) => setQuickState(k)} testId="pb-reg-status" />
        <RegisterBreakdownCard
          lang={lang}
          view={viewLevel}
          title={breakdownTitle}
          rows={breakdownRows}
          labelOf={(k) => (viewLevel === "super" ? (k === MISSING_BOOKING_COUNTRY ? unknownCountry : tr(shortenCountry(k))) : viewLevel === "branch" ? tr(k) : k)}
          onPick={viewLevel === "super" ? (k) => setFilterCountry(k) : viewLevel === "country" ? (k) => setFilterBranch(k) : undefined}
          onBack={drillBack?.run}
          backLabel={drillBack?.label}
          testId="pb-reg-breakdown"
        />
      </RegisterCards>

      {/* ── 4. Main Purchase Booking List Table ── */}
      <div className="rounded-xl border border-slate-200/90 bg-white shadow-xs overflow-hidden dark:border-slate-800 dark:bg-slate-900">

        {/* List title in the coloured bar right above the table */}
        <RegisterListBar lang={lang} view={viewLevel} title={`${tr("Purchase Booking")} ${t(normalizeSupportedLanguage(lang), "reg.list", "List")}`} suffix={scopeLabel} count={sortedRows.length} testId="pb-reg-list-bar">
          {(["all", "pending", "partial", "completed"] as const).map((k) => (
            <RegisterChip key={k} on={quickState === k} onClick={() => setQuickState(k)} testId={`pb-chip-${k}`}>
              {tr(k === "all" ? "All" : k === "pending" ? "Pending" : k === "partial" ? "Partial" : "Completed")} {k === "all" ? statusMetrics.total : statusMetrics[k]}
            </RegisterChip>
          ))}
        </RegisterListBar>

        {/* Purchase Booking List */}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1350px] border-collapse text-start text-[11px]">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 font-extrabold text-[11px] uppercase border-b border-slate-200 dark:border-slate-700 whitespace-nowrap">
                {[
                  ["#", ""], ["Purchase Booking", "Bill No. / Date"], ["Location", "Branch"],
                  ["User Name", ""], ["Purchase Account", "Sales Account"],
                  ["Goods Name", "Brand / Size"], ["Lot Name", ""], ["Qty (Unit)", ""],
                  ["Gross Wt", "Net Wt (Kg)"], ["Divide", "Qty in pricing unit"], ["Ex. Rate", ""], ["Amount", "Purchase / Final"],
                  ["Payment / Status", ""], ["Loading", "Country / Port"], ["Receiving", "Country / Port"],
                  ["Dates", "Loading / Receiving"], ["Actions", ""],
                ].map(([label, detail], index) => (
                  <th key={label} scope="col" className={cn(
                    "border-e border-slate-200 px-2 py-2 text-start leading-tight dark:border-slate-700",
                    index === 14 && "bg-sky-100 text-sky-950 dark:bg-sky-950 dark:text-sky-100",
                    index === 15 && "bg-emerald-100 text-emerald-950 dark:bg-emerald-950 dark:text-emerald-100",
                    index === 16 && "bg-violet-100 text-violet-950 dark:bg-violet-950 dark:text-violet-100",
                  )}>
                    {tr(label)}{label === "Purchase Account" ? " DR" : ""}
                    {detail && <span className="block text-[10px] font-medium normal-case">{tr(detail)}{label === "Purchase Account" ? " CR" : ""}</span>}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-medium">
              {loading ? (
                <tr>
                  <td colSpan={16} className="py-12 text-center text-slate-400">
                    <RefreshCw className="h-6 w-6 animate-spin mx-auto mb-2 text-blue-600" />
                    <span>{tr("Loading purchase booking orders...")}</span>
                  </td>
                </tr>
              ) : sortedRows.length === 0 ? (
                <tr>
                  <td colSpan={16} className="py-12 text-center text-slate-400">
                    {tr("No purchase booking records found.")}
                  </td>
                </tr>
              ) : (
                sortedRows.map((r, i) => {
                  const form = r.form_data?.form || {};
                  const goods = Array.isArray(r.form_data?.goodsEntries) ? r.form_data.goodsEntries : [];
                  const goods0 = goods[0] || {};
                  const lots = [...new Set(goods.map((item: any) => item.allotName || item.lotName || item.lotNo || item.stockLotNo || item.lotNumber).filter(Boolean))];
                  const billNo = r.purchaseBookingOrderNumber || r.purchase_order_no || r.billNumber || "—";
                  const billDate = formatDashDate(r.purchaseDate || r.bookingDate || r.createdAt);
                  const countryName = r.countryName || form.destinationCountry || form.branchCountry || "UAE";
                  const mainBranch = r.mainBranchName || form.mainBranch || form.countryBranch || r.branchName || "—";
                  const cityBranch = r.cityBranchName || form.cityBranch || form.subBranch || r.cityName || "—";
                  const exRate = Number(r.exchange_rate ?? form.exchangeRate ?? 1);
                  const fxOperator = billFxOperator(r.form_data);

                  // Accounts
                  const purchaseAcc = r.purchaseAccountName && r.purchaseAccountName !== "-" ? r.purchaseAccountName : (r.supplierName || form.supplierName || "—");
                  const salesAcc = r.salesAccountName && r.salesAccountName !== "-" ? r.salesAccountName : (r.buyerName || form.customerName || form.salesAccountName || "—");

                  const goodsName = r.productName || goods0.goodsName || form.goodsName || "—";
                  const brand = goods0.brand || form.brand || "";
                  const size = goods0.size || form.size || "";
                  const qty = Number(r.quantity || form.totalQuantity || 0);
                  const unit = r.unit || form.qtyName || goods0.qtyName || "";
                  const grossKg = Number(r.totalGrossWeight || form.grossWeight || 0);
                  const netKg = Number(r.totalNetWeight || form.netWeight || 0);
                  const origin = form.originCountry || goods0.origin || r.originCountry;

                  // Currency & Amounts
                  const purchCurr = String(r.currency || form.currencyType || "USD").toUpperCase();
                  const finalCurr = String(r.finalCurrency || form.secondaryCurrency?.split(" ")?.[0] || getCountryCurrency(countryName)).toUpperCase();
                  const purchAmt = Number(r.purchaseAmount || r.totalPurchaseAmount || 0);
                  const finalAmt = r.finalAmount == null ? toBaseAmount(purchAmt, exRate, fxOperator) : Number(r.finalAmount);

                  // Payment Action
                  const pAction = formatPaymentAction(r);

                  // Loading Port & Date
                  const rawLoadCountry = form.loadingCountry || form.originCountry || "";
                  const loadCountry = shortenCountry(rawLoadCountry);
                  const loadPort = form.loadingPort || form.exitPort || form.particularPort || r.loadingPort || "";
                  const loadDate = formatDashDate(form.loadingDate || form.expectedLoadingDate || r.loadingDate || r.workflow?.loadingDate || r.workflowDates?.loadingDate);

                  // Receiving Port & Date
                  const rawRcvCountry = form.receivingCountry || form.receivedCountry || form.destinationCountry || "";
                  const rcvCountry = shortenCountry(rawRcvCountry);
                  const rcvPort = form.receivedPort || form.receivingPort || form.destinationPort || r.receivingPort || "";
                  const rcvDate = formatDashDate(form.receivingDate || form.receivedDate || form.arrivalDate || form.expectedReceivingDate || r.receivingDate || r.workflow?.receivingDate || r.workflowDates?.receivingDate);

                  // Transfer status
                  const transferState = transferStateOf(r);
                  const isTransferred = transferState === "verified";
                  const rowKey = r.id || `booking-row-${i}`;

                  // 4 Scoped Serial Numbers
                  const superSerialNo = (r as any).super_admin_serial_number || form.superAdminSerialNo || (r as any).superAdminSerial || `GBL-${String(r.id || "").slice(0, 6).toUpperCase()}`;
                  const countrySerialNo = (r as any).country_transaction_serial_number || form.countrySerialNo || (r as any).countrySerial || `${shortenCountry(countryName).replace(/[^A-Za-z0-9]/g, "").slice(0, 3).toUpperCase()}-${String(i + 1).padStart(6, "0")}`;
                  const branchSerialNo = (r as any).branch_transaction_serial_number || form.branchSerialNo || (r as any).branchSerial || `${String(mainBranch).replace(/[^A-Za-z0-9]/g, "").slice(0, 3).toUpperCase()}-${String(i + 1).padStart(6, "0")}`;

                  return (
                    <tr key={rowKey} data-transfer-state={transferState} className={cn("leading-tight transition-colors hover:bg-blue-50/40 dark:hover:bg-slate-800/50", !isTransferred && "text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/30 shadow-[inset_4px_0_0_0_#e11d48]")}>
                      {/* 1. # */}
                      <td className="py-2 px-2 text-center text-slate-500 font-mono text-[11px] border-r border-slate-100 dark:border-slate-800">
                        {i + 1}
                      </td>

                      {/* 2. Bill No. / Date (with 4-serial numbers speech bubble popover) */}
                      <td className="py-2 px-3 border-r border-slate-100 dark:border-slate-800 whitespace-nowrap relative group" data-serial-popup="true">
                        <div className="relative inline-block">
                          <button
                            type="button"
                            data-print-text
                            onClick={() => {
                              setViewing(true);
                              setLedgerTransferOrderId(String(r.id));
                            }}
                            className="font-bold text-blue-600 hover:text-blue-800 dark:text-blue-400 hover:underline block text-start font-mono text-xs cursor-pointer"
                          >
                            {billNo}
                          </button>

                          {/* Speech Bubble Popover with 4 Serial Numbers */}
                          <div className="hidden group-hover:block absolute start-0 top-full mt-1.5 z-40 w-64 rounded-xl border border-slate-200 bg-white p-2.5 shadow-xl dark:border-slate-700 dark:bg-slate-900 text-start text-xs pointer-events-none">
                            <div className="absolute -top-1.5 start-4 w-3 h-3 bg-white dark:bg-slate-900 border-t border-l border-slate-200 dark:border-slate-700 rotate-45" />
                            <div className="font-bold border-b border-slate-100 dark:border-slate-800 pb-1 mb-1.5 text-[10px] text-slate-500 uppercase tracking-wider">
                              {tr("Serial Information")}
                            </div>
                            <div className="space-y-1 text-[11px]">
                              <div className="flex justify-between">
                                <span className="text-slate-500">{tr("Super Admin")}:</span>
                                <span className="font-mono font-bold text-slate-800 dark:text-slate-200">{superSerialNo}</span>
                              </div>
                              <div className="flex justify-between">
                                <span className="text-slate-500">{tr("Country")}:</span>
                                <span className="font-mono font-bold text-slate-800 dark:text-slate-200">{countrySerialNo}</span>
                              </div>
                              <div className="flex justify-between">
                                <span className="text-slate-500">{tr("Branch")}:</span>
                                <span className="font-mono font-bold text-slate-800 dark:text-slate-200">{branchSerialNo}</span>
                              </div>
                              <div className="flex justify-between border-t border-slate-100 dark:border-slate-800 pt-1">
                                <span className="text-slate-500 font-semibold">{tr("Entry/Bill")}:</span>
                                <span className="font-mono font-bold text-blue-600 dark:text-blue-400">{billNo}</span>
                              </div>
                            </div>
                          </div>
                        </div>
                        <div className="text-[11px] font-bold text-slate-800 dark:text-slate-200 font-mono mt-0.5">{billDate}</div>
                      </td>

                      {/* 3. Location: Country, Main Branch, City Branch on 3 short lines (no exchange rate) */}
                      <td className="py-2 px-2.5 border-r border-slate-100 dark:border-slate-800 whitespace-nowrap text-xs">
                        <div className="font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1 leading-tight">
                          <span>{getCountryFlag(countryName)}</span>
                          <span>{shortenCountry(countryName)}</span>
                        </div>
                        <div className="text-[10px] font-semibold text-blue-700 dark:text-blue-300 leading-tight truncate max-w-[130px] mt-0.5" title={mainBranch}>
                          {mainBranch}
                        </div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400 leading-tight truncate max-w-[130px]" title={cityBranch}>
                          {cityBranch}
                        </div>
                      </td>

                      <td className="border-e border-slate-100 px-2 py-1.5 dark:border-slate-800">
                        {r.createdByName || r.audit?.userName || form.userName || "—"}
                      </td>

                      {/* DR on top, CR below — one cell (owner-approved) */}
                      <td className="border-e border-slate-100 px-2 py-1.5 dark:border-slate-800">
                        {[
                          ["DR", r.purchaseAccountNumber, form.purchaseAccountNo, purchaseAcc],
                          ["CR", r.salesAccountNumber, form.salesAccountNo, salesAcc],
                        ].map(([side, number, fallbackNumber, name], index) => (
                          <div key={index} className={cn("flex items-start gap-1.5", index === 1 && "mt-1 border-t border-dashed border-slate-200 pt-1 dark:border-slate-700")}>
                            <span className={cn("mt-0.5 rounded px-1 text-[9.5px] font-black text-white", side === "DR" ? "bg-emerald-600" : "bg-rose-600")}>{side}</span>
                            <div>
                              <div className="font-mono font-bold text-blue-700 dark:text-blue-300">{number && number !== "-" ? number : fallbackNumber || "—"}</div>
                              <div className="text-[10px] leading-tight text-slate-700 dark:text-slate-300">{name}</div>
                            </div>
                          </div>
                        ))}
                      </td>

                      {/* 5. Goods Name (Brand / Size) */}
                      <td className="py-2 px-3 border-r border-slate-100 dark:border-slate-800 whitespace-nowrap">
                        <div className="font-bold text-slate-900 dark:text-slate-100">{goodsName}</div>
                        {(brand || size || origin) && <div className="text-[10px] text-slate-500">{[brand, size, origin].filter(Boolean).join(" · ")}</div>}
                      </td>

                      <td className="max-w-36 break-words border-e border-slate-100 px-2 py-1.5 font-mono dark:border-slate-800">
                        {lots.join(", ") || form.allotName || form.lotName || form.lotNo || "—"}
                      </td>

                      {/* 6. Qty (Unit): Stacked Quantity on top, Unit below */}
                      <td className="py-2 px-2 text-center border-r border-slate-100 dark:border-slate-800 whitespace-nowrap">
                        <div className="font-bold text-slate-900 dark:text-slate-100 font-mono text-xs">
                          {fmtInt(qty)}
                        </div>
                        <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 uppercase">
                          {unit || "—"}
                        </div>
                      </td>

                      {/* 7. Gross Wt Net Wt (Kg) */}
                      <td className="py-2 px-3 text-right border-r border-slate-100 dark:border-slate-800 whitespace-nowrap font-mono">
                        <div className="font-bold text-slate-900 dark:text-slate-100">{fmt(grossKg)}</div>
                        <div className="text-[10px] text-slate-500">{fmt(netKg)}</div>
                      </td>

                      {/* Divide: net weight in the pricing unit, e.g. 25 MT */}
                      <td data-testid="register-divide" className="whitespace-nowrap border-e border-slate-100 px-2 py-1.5 text-center font-mono dark:border-slate-800">
                        {(() => {
                          const d = divideSummary(goods);
                          return d ? (<><div className="font-bold text-slate-900 dark:text-slate-100"><bdi>{d.qty.toLocaleString(lang, { maximumFractionDigits: 3 })}</bdi></div><div className="text-[10px] font-semibold uppercase text-slate-500">{d.unit}</div></>) : "—";
                        })()}
                      </td>

                      <td className="whitespace-nowrap border-e border-slate-100 px-2 py-1.5 text-end font-mono tabular-nums dark:border-slate-800">
                        <bdi>{fxOperator === "/" ? "÷ " : ""}{Number.isFinite(exRate) ? exRate.toLocaleString(lang, { maximumFractionDigits: 8 }) : "—"}</bdi>
                      </td>

                      <td className="whitespace-nowrap border-e border-slate-100 px-2 py-1.5 text-end font-mono text-[11px] font-bold tabular-nums dark:border-slate-800">
                        <div><bdi>{purchCurr} {fmt(purchAmt)}</bdi></div>
                        <div className="text-blue-700 dark:text-blue-300"><bdi>{finalCurr} {fmt(finalAmt)}</bdi></div>
                      </td>

                      {/* 10. Payment / Status: Consolidated */}
                      <td className="py-2 px-2.5 text-center border-r border-slate-100 dark:border-slate-800 whitespace-nowrap">
                        <button
                          type="button"
                          data-testid="payment-condition"
                          data-print-text
                          title={t(lang as any, "btr.open_payment" as any)}
                          onClick={() => router.push(paymentPageUrl(r, billNo))}
                          className="inline-flex min-h-[28px] items-center gap-1 rounded-md border border-blue-600 bg-blue-50 px-2 text-[11px] font-bold leading-tight text-blue-800 hover:bg-blue-100 dark:bg-blue-950/50 dark:text-blue-200"
                        >
                          <CreditCard className="h-3 w-3" aria-hidden />{tr(pAction.mode)}
                        </button>
                        <div
                          data-testid="transfer-status"
                          data-transfer-state={transferState}
                          title={transferState === "unverified" ? t(lang as any, "pb_register.transfer_unverified_hint" as any) : undefined}
                          className={`mt-0.5 text-[10px] font-medium leading-tight ${
                            transferState === "verified"
                              ? "text-emerald-700 dark:text-emerald-300"
                              : transferState === "unverified"
                                ? "text-amber-700 dark:text-amber-300"
                                : "text-rose-700 dark:text-rose-300"
                          }`}
                        >
                          {transferState === "verified"
                            ? t(lang as any, "pb_register.status_transferred" as any)
                            : transferState === "unverified"
                              ? t(lang as any, "pb_register.transfer_unverified" as any)
                              : t(lang as any, "pb_register.status_no_transfer" as any)}
                        </div>
                      </td>

                      <td className="border-e border-sky-100 bg-sky-50 px-2 py-1.5 dark:border-sky-900 dark:bg-sky-950/50">
                        <div className="font-bold">{loadCountry || "—"}</div>
                        <div className="text-[10px]">{loadPort || "—"}</div>
                      </td>
                      <td className="border-e border-emerald-100 bg-emerald-50 px-2 py-1.5 dark:border-emerald-900 dark:bg-emerald-950/50">
                        <div className="font-bold">{rcvCountry || "—"}</div>
                        <div className="text-[10px]">{rcvPort || "—"}</div>
                      </td>
                      <td className="whitespace-nowrap border-e border-violet-100 bg-violet-50 px-2 py-1.5 font-mono dark:border-violet-900 dark:bg-violet-950/50">
                        <div>{loadDate}</div>
                        <div className="text-[10px] text-slate-600 dark:text-slate-300">{rcvDate}</div>
                      </td>
                      <td className="px-2 py-1.5 text-center">
                        <ViewportActionMenu
                          ariaLabel={`${tr("Actions")} ${billNo}`}
                          align={isRtl ? "left" : "right"}
                          buttonClassName="inline-flex size-7 items-center justify-center rounded-full border border-slate-200 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                          trigger={<MoreVertical className="h-4 w-4" />}
                          menuClassName="w-48 text-xs"
                        >
                          {(close) => (
                            <>
                              {/* 1. View Details */}
                              <button
                                type="button"
                                onClick={() => {
                                  setViewing(true);
                                  setLedgerTransferOrderId(String(r.id));
                                  close();
                                }}
                                className="w-full px-2.5 py-1.5 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 font-semibold flex items-center gap-2 cursor-pointer"
                              >
                                <Eye className="h-3.5 w-3.5 text-blue-600" />
                                <span>{tr("View Details")}</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedRow(r);
                                  setDrawerOpen(true);
                                  close();
                                }}
                                className="w-full px-2.5 py-1.5 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 font-semibold flex items-center gap-2 cursor-pointer"
                              >
                                <FileText className="h-3.5 w-3.5 text-emerald-600" />
                                <span>{t(lang as any, "jbc.print_view" as any, "Print view")}</span>
                              </button>

                              {/* 2. View Full Bill */}
                              <button
                                type="button"
                                onClick={() => {
                                  setFullBillRow(r);
                                  close();
                                }}
                                className="w-full px-2.5 py-1.5 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 font-semibold flex items-center gap-2 cursor-pointer"
                              >
                                <FileText className="h-3.5 w-3.5 text-slate-500" />
                                <span>{tr("View Full Bill")}</span>
                              </button>

                              {/* 3. Transfer Payment — immediately after View Full Bill.
                                  RED when not yet transferred; BLACK when already posted (view-only). */}
                              <button
                                type="button"
                                onClick={() => {
                                  setViewing(false);
                                  setLedgerTransferOrderId(String(r.id));
                                  close();
                                }}
                                className={`w-full px-2.5 py-1.5 rounded-lg font-semibold flex items-center gap-2 cursor-pointer ${
                                  isTransferred
                                    ? "hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
                                    : transferState === "unverified"
                                      ? "hover:bg-amber-50 dark:hover:bg-amber-950/40 text-amber-700 dark:text-amber-300"
                                      : "hover:bg-rose-50 dark:hover:bg-rose-950/40 text-rose-700 dark:text-rose-300"
                                }`}
                              >
                                {isTransferred ? (
                                  <CheckCircle2 className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
                                ) : transferState === "unverified" ? (
                                  <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
                                ) : (
                                  <Send className="h-3.5 w-3.5 text-rose-600" />
                                )}
                                <span>{t(lang as any, "pb_register.transfer_payment" as any)}</span>
                                {isTransferred && (
                                  <span className="ms-auto text-[9px] font-black uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                                    ✓
                                  </span>
                                )}
                              </button>

                              <div className="my-1 border-t border-slate-100 dark:border-slate-800" />

                              {/* 4. Payment Entry — routes dynamically to Credit, Advance, Endorsement, Remaining, or History */}
                              <button
                                type="button"
                                onClick={() => {
                                  router.push(buildPurchaseBookingPaymentEntryUrl(r, billNo));
                                  close();
                                }}
                                className="w-full px-2.5 py-1.5 rounded-lg hover:bg-emerald-50 dark:hover:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 font-semibold flex items-center gap-2 cursor-pointer"
                              >
                                <CreditCard className="h-3.5 w-3.5 text-emerald-600" />
                                <span>{tr("PAYMENT ENTRY")}</span>
                              </button>

                              <div className="my-1 border-t border-slate-100 dark:border-slate-800" />

                              {/* 5. Edit Booking */}
                              <button
                                type="button"
                                onClick={() => {
                                  setIsFormMode(true);
                                  router.push(`/dashboard/purchase/new-purchase-booking-order?id=${encodeURIComponent(r.id)}&purchaseOrderNo=${encodeURIComponent(billNo)}`);
                                  close();
                                }}
                                className="w-full px-2.5 py-1.5 rounded-lg hover:bg-amber-50 dark:hover:bg-amber-950/40 text-amber-700 dark:text-amber-300 font-semibold flex items-center gap-2 cursor-pointer"
                              >
                                <Sparkles className="h-3.5 w-3.5 text-amber-500" />
                                <span>{tr("Edit Booking")}</span>
                              </button>
                            </>
                          )}
                        </ViewportActionMenu>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

      </div>

      {/* ── 5. Floating / Modal Filter Dialog ── */}
      {filterModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="w-full max-w-4xl rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-800 dark:bg-slate-900 space-y-4">

            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-slate-150 pb-3 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <Filter className="h-4 w-4 text-blue-600" />
                <h3 className="text-sm font-black uppercase tracking-wider text-slate-800 dark:text-slate-100">
                  {tr("Filter — Purchase Booking")}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setFilterModalOpen(false)}
                className="h-7 w-7 rounded-lg hover:bg-slate-100 text-slate-500 flex items-center justify-center dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Modal Fields Grid */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 text-xs">

              {/* Date Range */}
              <div className="space-y-1">
                <label className="font-bold text-slate-600 dark:text-slate-400 uppercase text-[10px]">
                  {tr("Date Range")}
                </label>
                <div>
                  <ErpDatePicker
                    mode="range"
                    lang={lang}
                    align="start"
                    presets={["today", "yesterday", "this_week", "this_month", "last_month"]}
                    triggerClassName="h-8 w-full rounded-lg text-xs font-semibold"
                    value={{ from: filterDateFrom || null, to: filterDateTo || null }}
                    onApply={(v) => {
                      setFilterDateFrom(v.from ?? "");
                      setFilterDateTo(v.to ?? "");
                    }}
                  />
                </div>
              </div>

              {/* Country */}
              <div className="space-y-1">
                <label className="font-bold text-slate-600 dark:text-slate-400 uppercase text-[10px]">
                  {tr("Country")}
                </label>
                <div className="relative">
                  <Globe className="absolute start-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                  <select
                    value={filterCountry}
                    onChange={(e) => setFilterCountry(e.target.value)}
                    className="h-8 w-full rounded-lg border border-slate-250 bg-white ps-8 pe-3 text-xs font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 cursor-pointer"
                  >
                    <option value="all">{tr("All Countries")}</option>
                    {filterOptions.countries.map((c) => (
                      <option key={c} value={c}>{c === MISSING_BOOKING_COUNTRY ? unknownCountry : c}</option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Branch */}
              <div className="space-y-1">
                <label className="font-bold text-slate-600 dark:text-slate-400 uppercase text-[10px]">
                  {tr("Branch")}
                </label>
                <div className="relative">
                  <Building2 className="absolute start-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                  <select
                    value={filterBranch}
                    onChange={(e) => setFilterBranch(e.target.value)}
                    className="h-8 w-full rounded-lg border border-slate-250 bg-white ps-8 pe-3 text-xs font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 cursor-pointer"
                  >
                    <option value="all">{tr("All Branches")}</option>
                    {filterOptions.branches.map((b) => (
                      <option key={b} value={b}>{b}</option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Supplier */}
              <div className="space-y-1">
                <label className="font-bold text-slate-600 dark:text-slate-400 uppercase text-[10px]">
                  {tr("Supplier")}
                </label>
                <div className="relative">
                  <User className="absolute start-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                  <select
                    value={filterSupplier}
                    onChange={(e) => setFilterSupplier(e.target.value)}
                    className="h-8 w-full rounded-lg border border-slate-250 bg-white ps-8 pe-3 text-xs font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 cursor-pointer"
                  >
                    <option value="all">{tr("All Suppliers")}</option>
                    {filterOptions.suppliers.map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Status */}
              <div className="space-y-1">
                <label className="font-bold text-slate-600 dark:text-slate-400 uppercase text-[10px]">
                  {tr("Status")}
                </label>
                <div className="relative">
                  <Layers className="absolute start-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                  <select
                    value={filterStatus}
                    onChange={(e) => setFilterStatus(e.target.value)}
                    className="h-8 w-full rounded-lg border border-slate-250 bg-white ps-8 pe-3 text-xs font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 cursor-pointer"
                  >
                    <option value="all">{tr("All Status")}</option>
                    {filterOptions.statuses.map((st) => (
                      <option key={st} value={st}>{st}</option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex items-end justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={resetFilters}
                  className="h-8 px-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold transition flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>{tr("Reset")}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setFilterModalOpen(false)}
                  className="h-8 px-4 rounded-lg bg-[#2563eb] hover:bg-[#1d4ed8] text-white text-xs font-bold transition flex items-center gap-1.5 shadow-sm cursor-pointer"
                >
                  <Check className="h-3.5 w-3.5" />
                  <span>{tr("Apply")}</span>
                </button>
              </div>

            </div>

          </div>
        </div>
      )}

      {/* ── View: the complete purchase invoice, full screen as one A4 page ── */}
      {selectedRow && drawerOpen && (
        <InvoiceDocumentView
          isOpen={drawerOpen}
          onClose={() => { setDrawerOpen(false); }}
          title={`${tr("Purchase Booking Order")} — ${selectedRow.purchaseBookingOrderNumber || selectedRow.purchase_order_no || ""}`}
          source="purchase_order"
          record={selectedInvoiceRecord}
          scope={selectedInvoiceScope}
          companyId={selectedRow.form_data?.form?.purchaseCompanyId || null}
          fullScreen
          actions={
            <button
              type="button"
              onClick={() => {
                setFullBillRow(selectedRow);
                setDrawerOpen(false);
              }}
              className="inline-flex h-8 items-center rounded-lg bg-slate-800 px-3 text-xs font-bold text-white hover:bg-slate-900"
            >
              {tr("View Full Bill")}
            </button>
          }
        />
      )}

      {/* ── Open Full Bill Modal ── */}
      {fullBillRow && (
        <OpenFullBillModal
          isOpen={Boolean(fullBillRow)}
          onClose={() => setFullBillRow(null)}
          order={fullBillRow}
          purchaseBooking
          lang={lang as any}
        />
      )}

      {/* ── Ledger Transfer (preview, then confirm) ── */}
      <BookingLedgerTransferDialog
        orderId={ledgerTransferOrderId || ""}
        order={ledgerTransferOrderId ? reports.find((x) => String(x.id) === ledgerTransferOrderId) ?? null : null}
        finalCurrency={(() => {
          const r = ledgerTransferOrderId ? reports.find((x) => String(x.id) === ledgerTransferOrderId) : null;
          return r ? String(r.finalCurrency || r.form_data?.form?.secondaryCurrency?.split(" ")?.[0] || getCountryCurrency(r.countryName || "")).toUpperCase() : "";
        })()}
        onOpenPayment={(r) => router.push(paymentPageUrl(r, r.purchaseBookingOrderNumber || r.purchase_order_no || ""))}
        open={Boolean(ledgerTransferOrderId)}
        onClose={() => setLedgerTransferOrderId(null)}
        onPosted={() => { void loadData(); }}
        lang={lang}
        viewing={viewing}
        onEdit={() => {
          const r = reports.find((x) => String(x.id) === ledgerTransferOrderId);
          if (!r) return;
          setLedgerTransferOrderId(null);
          setIsFormMode(true);
          router.push(`/dashboard/purchase/new-purchase-booking-order?id=${encodeURIComponent(r.id)}&purchaseOrderNo=${encodeURIComponent(r.purchaseBookingOrderNumber || r.purchase_order_no || "")}`);
        }}
      />

    </div>
  );
}
