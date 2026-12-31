"use client";

import { LocalPurchaseFlowTable, flowStage, type FlowBill } from "./local-purchase-flow-table";
import { LocalBillWindow } from "./local-bill-window";
import { LocalLoadingWindow, saveLocalLoading } from "@/components/erp/local-loading-window";
import { localLoadingLines, localPurchaseLoadingStats, type LocalLoadingLine } from "@/lib/purchases/local-purchase-loading-entry";
import { resolveLocalPurchaseDestination } from "@/lib/purchases/local-purchase-destination";
import type { LocalBillKind } from "@/lib/purchases/local-bill-view";
import { openLocalLoadingPrint } from "@/lib/reports/local-loading-print";
import { translateValue } from "@/lib/i18n/table-values";

import { localizeGoods } from "@/lib/i18n/transliteration";

import React, { useState, useEffect, useMemo, useRef, useCallback } from "react";
import { useRouter } from "next/navigation";
import { ShoppingCart, Filter, MoreVertical, Maximize2, Printer, FileSpreadsheet, FileText, Download, RotateCcw, Sparkles, RefreshCw, BookOpen, Truck, CreditCard, Grid, X } from "lucide-react";
import { translateHeader } from "@/lib/i18n/table-headers";
import { t } from "@/lib/i18n/ui";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { MONTHS_SHORT } from "@/lib/datetime/erp-date";
import { ErpDatePicker } from "@/components/ui/erp-date-picker";
import { t as tUi } from "@/lib/i18n/ui";
import { cn } from "@/lib/utils";
import { RegisterBreakdownCard, RegisterCards, RegisterChip, RegisterHero, RegisterListBar, RegisterStatusCard, RegisterSummaryCard, registerBreakdown, registerLevelOf, registerMoney, registerStatus, registerViewLevel, soleOf, regGhostBtn, regNewBtn, useRegisterScope, usdSummary, useUsdRates, type RegLine } from "@/components/registers/register-chrome";
import { printDomFragmentViaModal, printScreen } from "@/lib/reports/print-dom-fragment";
import { localPurchaseBillDate, localPurchaseListFigures, localPurchaseListTerms } from "@/lib/purchases/local-purchase-list-figures";
import { localPurchasePaymentState } from "@/lib/purchases/local-purchase-payment-state";
import { classifyLocalPurchaseCondition, localPurchasePaymentRoute } from "@/lib/purchases/local-purchase-payment-routing";
import { printLocalPurchasePaymentStatementById } from "@/lib/reports/local-purchase-payment-statement-sheet";

const PRINT_ROOT_ID = "lp-global-register-print";
import { InvoiceDocumentView } from "@/components/invoices/invoice-document-view";


/** Country of a Local Purchase bill as the register groups it (UAE for the Emirates). */
function lpCountryOf(r: any): string {
  const raw = String(r?.country_name || r?.countryName || "").trim();
  if (!raw || raw === "-") return "—";
  return /united arab emirates/i.test(raw) ? "UAE" : raw;
}

function toStatusLines(raw: unknown, money: (v: unknown) => string) {
  if (!Array.isArray(raw)) return [];
  return raw.map((l: any) => ({
    ledger: String(l.ledgerName || l.ledger_name || l.ledgerCode || l.ledger_code || ""),
    description: String(l.description || l.narration || ""),
    debit: Number(l.debit || 0) ? money(l.debit) : "",
    credit: Number(l.credit || 0) ? money(l.credit) : "",
  }));
}

export interface LocalPurchaseGlobalRegisterViewProps {
  purchases: any[];
  loading?: boolean;
  loadFailed?: boolean;
  onRefresh?: () => void;
  countryBranches?: any[];
  cityBranches?: any[];
  session?: any;
  onNewPurchase: () => void;
  onEditPurchase: (purchase: any) => void;
  onViewVoucher: (purchase: any) => void;
  onInvoiceTemplates: (purchase: any) => void;
  onDeletePurchase: (purchaseId: string) => Promise<void>;
}

export function LocalPurchaseGlobalRegisterView({
  purchases,
  loading = false,
  loadFailed = false,
  onRefresh,
  countryBranches = [],
  cityBranches = [],
  session,
  onNewPurchase,
  onEditPurchase,
  onViewVoucher,
  onInvoiceTemplates,
  onDeletePurchase,
}: LocalPurchaseGlobalRegisterViewProps) {
  const activeLang = useActiveLanguage();
  const lang = activeLang || "en";
  const tr = useCallback((key: string) => translateHeader(lang, key), [lang]);
  const isRtl = ["ur", "ar", "fa", "ps"].includes(lang);
  // Print / Export PDF: the register as its own A4 document (landscape for the wide bill table), never the phone screen
  // itself — on a phone window.print() printed the narrow mobile layout and cut the table columns off.
  const printRegister = useCallback(() => {
    if (!printDomFragmentViaModal(PRINT_ROOT_ID, tr("LOCAL PURCHASE (GLOBAL & BRANCH WISE)"), { lang })) printScreen();
  }, [lang, tr]);
  const router = useRouter();

  // Modals & Drawers
  const [selectedRow, setSelectedRow] = useState<any | null>(null);
  const [fullBillRow, setFullBillRow] = useState<any | null>(null);
  const [drawerOpen, setDrawerOpen] = useState<boolean>(false);

  // Transfer to ledger state (accept + post Roznamcha DR/CR)
  const [transferringId, setTransferringId] = useState<string | null>(null);
  const [transferError, setTransferError] = useState("");
  const [billReload, setBillReload] = useState(0);
  const selectedInvoiceScope = useMemo(() => {
    const r: any = selectedRow;
    return {
      countryId: r?.country_id || null,
      countryBranchId: r?.country_branch_id || null,
      cityBranchId: r?.city_branch_id || null,
      countryName: r?.country_name || r?.countryName || null,
      branchName: r?.branch_name || r?.branchName || null,
    };
  }, [selectedRow]);

  // Menus & Popovers
  const [actionsOpen, setActionsOpen] = useState<boolean>(false);
  const [filterModalOpen, setFilterModalOpen] = useState<boolean>(false);
  const [isFullScreen, setIsFullScreen] = useState<boolean>(false);
  const [activeRowMenuId, setActiveRowMenuId] = useState<string | null>(null);
  const [activeAccountPopupId, setActiveAccountPopupId] = useState<string | null>(null);

  // Filters
  const [filterBranch, setFilterBranch] = useState<string>("all");
  // Country picked on the Country-wise card (Super Admin drill-down)
  const [filterCountry, setFilterCountry] = useState<string>("all");
  const [filterSupplier, setFilterSupplier] = useState<string>("all");
  const [filterStatus, setFilterStatus] = useState<string>("all");
  const [filterDateFrom, setFilterDateFrom] = useState<string>("");
  const [filterDateTo, setFilterDateTo] = useState<string>("");
  const [searchQuery, setSearchQuery] = useState<string>("");
  // Payment type quick filter (Cash / Credit / Advance …) — the bill's saved payment condition
  // Chips over the list and the tiles of the status card: they narrow the list only, never the figures on the cards
  const [quickState, setQuickState] = useState<"all" | "pending" | "partial" | "completed">("all");
  const [filterCondition, setFilterCondition] = useState<string>("all");

  const actionsRef = useRef<HTMLDivElement>(null);

  // Close menus on outside click
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (actionsRef.current && !actionsRef.current.contains(e.target as Node)) {
        setActionsOpen(false);
      }
      const target = e.target as HTMLElement | null;
      if (!target?.closest("[data-row-menu]")) {
        setActiveRowMenuId(null);
      }
      if (!target?.closest("[data-account-popup]")) {
        setActiveAccountPopupId(null);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Format helpers
  const fmt = (n: number) => n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const fmtInt = (n: number) => n.toLocaleString();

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

  /** the date on the bill, as the list writes dates */
  const dayText = (r: any) => { const d = localPurchaseBillDate(r); return formatDashDate(d ? `${d}T00:00:00` : ""); };

  /**
   * Currency resolution rule:
   * Each bill must display in its original country's currency (UAE = AED, Pakistan = PKR, etc.).
   * Never automatically convert currencies or combine different currencies into one total!
   */
  /**
   * Currency resolution rules:
   * 1. Original purchase currency (USD, PKR, AED, etc.) is strictly preserved.
   * 2. Final currency represents the destination country's operational currency (AED, PKR, etc.).
   * 3. Never discard "USD" and never automatically merge distinct currencies into a single sum.
   */
  const getPurchaseCurrency = (r: any): string => {
    const raw = String(r.purchase_currency || r.currency || "").toUpperCase().trim();
    if (raw) return raw;
    const country = String(r.country_name || r.countryName || "").toLowerCase();
    const branch = String(r.branch_name || r.branchName || "").toLowerCase();
    if (country.includes("pakistan") || branch.includes("chaman") || branch.includes("quetta") || branch.includes("karachi") || branch.includes("lahore")) return "PKR";
    if (country.includes("afghanistan") || branch.includes("kabul") || branch.includes("kandahar") || branch.includes("herat")) return "AFN";
    if (country.includes("iran") || branch.includes("tehran")) return "IRR";
    if (country.includes("india")) return "INR";
    if (country.includes("china")) return "CNY";
    if (country.includes("emirates") || country.includes("uae") || branch.includes("ras") || branch.includes("dubai") || branch.includes("sharjah")) return "AED";
    return "USD";
  };

  const getFinalCurrency = (r: any): string => {
    const raw = String(r.local_currency || "").toUpperCase().trim();
    if (raw) return raw;
    const country = String(r.country_name || r.countryName || "").toLowerCase();
    const branch = String(r.branch_name || r.branchName || "").toLowerCase();
    if (country.includes("pakistan") || branch.includes("chaman") || branch.includes("quetta") || branch.includes("karachi") || branch.includes("lahore")) return "PKR";
    if (country.includes("afghanistan") || branch.includes("kabul") || branch.includes("kandahar") || branch.includes("herat")) return "AFN";
    if (country.includes("iran") || branch.includes("tehran")) return "IRR";
    if (country.includes("india")) return "INR";
    if (country.includes("china")) return "CNY";
    if (country.includes("emirates") || country.includes("uae") || branch.includes("ras") || branch.includes("dubai") || branch.includes("sharjah")) return "AED";
    return "AED";
  };

  const getCurrency = (r: any): string => {
    return getPurchaseCurrency(r);
  };

  const getGoodsEmoji = (goodsName: string) => {
    const gn = String(goodsName || "").toLowerCase();
    if (gn.includes("walnut") || gn.includes("nut")) return "🌰";
    if (gn.includes("almond") || gn.includes("pistachio") || gn.includes("cashew")) return "🥜";
    if (gn.includes("seed") || gn.includes("bean") || gn.includes("grain")) return "🌱";
    if (gn.includes("fruit") || gn.includes("date") || gn.includes("fig")) return "🍇";
    return "📦";
  };

  const getCleanBranchName = (r: any): string => {
    if (r.city_branch_id && Array.isArray(cityBranches)) {
      const match = cityBranches.find((cb) => cb.id === r.city_branch_id);
      if (match?.name) return match.name.replace(/City Branch|Branch/gi, "").trim() || match.name;
    }
    const b = r.city_branch_name || r.cityBranchName || r.branch_name || r.branchName || "";
    if (b) {
      if (b.toLowerCase().includes("al ras")) return "Al Ras";
      if (b.toLowerCase().includes("chaman")) return "Chaman";
      if (b.toLowerCase().includes("dubai")) return "Dubai";
      if (b.toLowerCase().includes("kabul")) return "Kabul";
      return b.replace(/Main Branch|City Branch|Branch/gi, "").trim() || b;
    }
    return "Al Ras";
  };

  const getBillNumber = (r: any): string => {
    return r.manual_bill_no || r.bill_no || r.journal_serial_no || r.serial_no || (r.id ? `LP-${String(r.id).slice(0, 6).toUpperCase()}` : "—");
  };

  const getCountryCode = (r: any): string => {
    const raw = String(r.country_code || r.countryCode || "").trim().toUpperCase();
    if (raw && raw.length <= 3) return raw;
    const name = String(r.country_name || r.countryName || "").toLowerCase();
    const branch = String(r.branch_name || r.branchName || "").toLowerCase();
    if (name.includes("emirates") || name.includes("uae") || name.includes("dubai") || branch.includes("ras")) return "AE";
    if (name.includes("pakistan") || branch.includes("chaman") || branch.includes("quetta") || branch.includes("karachi")) return "PK";
    if (name.includes("afghanistan") || branch.includes("kabul") || branch.includes("kandahar")) return "AF";
    if (name.includes("iran") || branch.includes("tehran")) return "IR";
    if (name.includes("india")) return "IN";
    if (name.includes("china")) return "CN";
    if (name.includes("oman")) return "OM";
    return "AE";
  };

  const getMainBranchName = (r: any): string => {
    if (r.country_branch_id && Array.isArray(countryBranches)) {
      const match = countryBranches.find((cb) => cb.id === r.country_branch_id);
      if (match?.name) return match.name.replace(/Main Branch|Branch/gi, "").trim() || match.name;
    }
    const b = r.country_branch_name || r.countryBranchName || r.main_branch_name || r.mainBranchName;
    if (b) return String(b).replace(/Main Branch|City Branch|Branch/gi, "").trim() || String(b);
    const country = r.country_name || r.countryName || "";
    if (country) return `${country} Main`;
    return "Main Branch";
  };

  const getCityBranchName = (r: any): string => {
    if (r.city_branch_id && Array.isArray(cityBranches)) {
      const match = cityBranches.find((cb) => cb.id === r.city_branch_id);
      if (match?.name) return match.name.replace(/City Branch|Branch/gi, "").trim() || match.name;
    }
    const b = r.city_branch_name || r.cityBranchName;
    if (b) return String(b).replace(/City Branch|Branch/gi, "").trim() || String(b);
    if (r.warehouse_name) return r.warehouse_name;
    return "Al Ras";
  };

  const getPurchaseAccount = (r: any): { name: string; code: string } => {
    const name =
      r.purchase_account_name ||
      r.purchaseAccountName ||
      r.resolved_dr_account_name ||
      r.dr_account_name ||
      r.purchase_ledger_name ||
      "Purchase Account";
    const code =
      r.purchase_account_no ||
      r.purchaseAccountNo ||
      r.resolved_dr_account_code ||
      r.dr_account_no ||
      r.purchase_account_code ||
      "";  // no invented account code
    return { name, code };
  };

  const getSalesAccount = (r: any): { name: string; code: string } => {
    const name =
      r.supplier_name ||
      r.supplierName ||
      r.resolved_cr_account_name ||
      r.sales_account_name ||
      r.salesAccountName ||
      r.cr_account_name ||
      r.customer_name ||
      r.customerName ||
      r.party_name ||
      "Supplier / Sales";
    const code =
      r.sales_account_no ||
      r.salesAccountNo ||
      r.resolved_cr_account_code ||
      r.cr_account_no ||
      r.supplier_code ||
      "";  // no invented account code
    return { name, code };
  };

  const isMixDry = (r: any): boolean => {
    if (Array.isArray(r.items) && r.items.length > 1) return true;
    if (Array.isArray(r.line_items) && r.line_items.length > 1) return true;
    if (Array.isArray(r.lineItems) && r.lineItems.length > 1) return true;
    const gn = String(r.goods_name || r.goodsName || "");
    if (gn.includes("+") || gn.includes("&") || gn.includes("·") || (gn.includes(",") && !gn.includes("2,000"))) return true;
    return false;
  };

  // Distinct filter options
  const filterOptions = useMemo(() => {
    const branches = new Set<string>();
    const suppliers = new Set<string>();
    const statuses = new Set<string>();

    purchases.forEach((r) => {
      const br = getCleanBranchName(r);
      if (br) branches.add(br);
      const sup = String(r.supplier_name || r.supplierName || "").trim();
      if (sup) suppliers.add(sup);
      const st = String(r.status || "Draft").trim();
      if (st) statuses.add(st);
    });

    return {
      branches: Array.from(branches).sort(),
      suppliers: Array.from(suppliers).sort(),
      statuses: Array.from(statuses).sort(),
    };
  }, [purchases]);

  // Filtered rows
  const filteredRows = useMemo(() => {
    return purchases.filter((r) => {
      if (filterCountry !== "all" && lpCountryOf(r) !== filterCountry) return false;
      if (filterBranch !== "all") {
        const br = getCleanBranchName(r);
        if (br.toLowerCase() !== filterBranch.toLowerCase()) return false;
      }
      if (filterSupplier !== "all") {
        const sup = String(r.supplier_name || r.supplierName || "").trim().toLowerCase();
        if (sup !== filterSupplier.toLowerCase()) return false;
      }
      if (filterStatus !== "all") {
        const computedStatus = localPurchasePaymentState(r);
        if (computedStatus.toLowerCase() !== filterStatus.toLowerCase()) return false;
      }

      if (filterCondition !== "all") {
        const cat = classifyLocalPurchaseCondition(r.payment_mode ?? r.paymentMode);
        if ((cat === "unknown" ? "cash" : cat) !== filterCondition) return false;
      }

      if (filterDateFrom) {
        const d = localPurchaseBillDate(r);
        if (d && d < filterDateFrom) return false;
      }
      if (filterDateTo) {
        const d = localPurchaseBillDate(r);
        if (d && d > filterDateTo) return false;
      }

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const bNo = getBillNumber(r).toLowerCase();
        const sName = String(r.supplier_name || r.supplierName || "").toLowerCase();
        const gName = String(r.goods_name || r.goodsName || "").toLowerCase();
        const br = getCleanBranchName(r).toLowerCase();
        if (!bNo.includes(q) && !sName.includes(q) && !gName.includes(q) && !br.includes(q)) {
          return false;
        }
      }
      return true;
    });
  }, [purchases, filterCountry, filterBranch, filterSupplier, filterStatus, filterCondition, filterDateFrom, filterDateTo, searchQuery]);

  // Card 1: Local Purchase Summary (Strictly per-currency totals!)
  const summaryMetrics = useMemo(() => {
    const purchaseByCurr: Record<string, number> = {};
    const finalByCurr: Record<string, number> = {};
    const paidByCurr: Record<string, number> = {};
    const balanceByCurr: Record<string, number> = {};

    filteredRows.forEach((r) => {
      const pCur = getPurchaseCurrency(r);
      const fCur = getFinalCurrency(r);
      const purchCost = Number(r.purchase_cost || (r.final_cost ? Number(r.final_cost) / (Number(r.exchange_rate) || 1) : 0));
      const finalCost = Number(r.final_cost || (purchCost * (Number(r.exchange_rate) || 1)));
      const paid = Number(r.posted_paid_amount || r.paid_amount || r.advance_amount || 0);
      const bal = Math.max(0, purchCost - paid);

      purchaseByCurr[pCur] = (purchaseByCurr[pCur] || 0) + purchCost;
      finalByCurr[fCur] = (finalByCurr[fCur] || 0) + finalCost;
      paidByCurr[pCur] = (paidByCurr[pCur] || 0) + paid;
      balanceByCurr[pCur] = (balanceByCurr[pCur] || 0) + bal;
    });

    return {
      totalBills: filteredRows.length,
      purchaseByCurr,
      finalByCurr,
      paidByCurr,
      balanceByCurr,
    };
  }, [filteredRows]);

  // Card 2: Purchase Status Breakdown (Paid, Partial, Pending)
  const statusMetrics = useMemo(() => {
    let paid = 0;
    let partial = 0;
    let pending = 0;
    const total = filteredRows.length;

    filteredRows.forEach((r) => {
      const state = localPurchasePaymentState(r);
      if (state === "Paid") paid++;
      else if (state === "Partial") partial++;
      else pending++;
    });

    return {
      paid,
      paidPct: total > 0 ? ((paid / total) * 100).toFixed(1) : "0.0",
      partial,
      partialPct: total > 0 ? ((partial / total) * 100).toFixed(1) : "0.0",
      pending,
      pendingPct: total > 0 ? ((pending / total) * 100).toFixed(1) : "0.0",
      total,
    };
  }, [filteredRows]);

  // Card 3: Branch Wise Local Purchase (Native Currency per branch)
  const branchMetrics = useMemo(() => {
    const map = new Map<string, { branch: string; bills: number; currency: string; purchaseAmount: number; paidAmount: number; balance: number }>();

    filteredRows.forEach((r) => {
      const branch = getCleanBranchName(r);
      const cur = getCurrency(r);
      const cost = Number(r.final_cost || r.purchase_cost || 0);
      const paid = Number(r.posted_paid_amount || r.paid_amount || r.advance_amount || 0);
      const bal = Math.max(0, cost - paid);

      const entry = map.get(branch) || {
        branch,
        bills: 0,
        currency: cur,
        purchaseAmount: 0,
        paidAmount: 0,
        balance: 0,
      };

      entry.bills += 1;
      entry.purchaseAmount += cost;
      entry.paidAmount += paid;
      entry.balance += bal;
      map.set(branch, entry);
    });

    return Array.from(map.values()).sort((a, b) => b.bills - a.bills);
  }, [filteredRows]);

  // ── Register cards (owner design 18-Dec-2026). Display only: the bill's final (local) currency and final cost; paid is
  //    the bill's recorded paid amount at the bill's exchange rate (1 for a same-currency local bill).
  const baseLevel = registerLevelOf(session);
  const viewLevel = registerViewLevel(baseLevel, filterCountry, filterBranch);
  const regUsdRates = useUsdRates(viewLevel === "super");
  const regLines = useMemo<RegLine[]>(() => filteredRows.map((r) => {
    const rate = Number(r.exchange_rate) || 1;
    const purchCost = Number(r.purchase_cost || (r.final_cost ? Number(r.final_cost) / rate : 0));
    const finalCost = Number(r.final_cost || purchCost * rate);
    // an advance counts as paid only on a bill that is in the ledger (same rule as the list below)
    const inLedger = !!(r.transferred_at || r.journal_entry_id || r.roznamcha_entry_id || String(r.status || "").toLowerCase() === "posted");
    const paid = Number(r.posted_paid_amount || r.paid_amount || (inLedger ? r.advance_amount : 0) || 0);
    const cat = classifyLocalPurchaseCondition(r.payment_mode ?? r.paymentMode);
    return {
      country: lpCountryOf(r),
      branch: getCleanBranchName(r),
      group: localPurchasePaymentRoute(cat === "unknown" || cat === "cash" ? "Cash" : cat).optionFallback,
      currency: getFinalCurrency(r),
      amount: finalCost,
      paid: paid * rate,
      isPaid: localPurchasePaymentState(r) === "Paid",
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
    const set = new Set(purchases.map(lpCountryOf).filter((c) => c && c !== "—"));
    return set.size === 1 ? [...set][0] : "";
  }, [purchases]);
  const scopeLabel = useRegisterScope(lang, viewLevel, filterCountry === "all" ? "" : filterCountry, filterBranch !== "all" ? filterBranch : soleOf(regLines.map((l) => l.branch)), soleCountry);
  const breakdownTitle = viewLevel === "super" ? t(lang as any, "reg.country_wise", "Country wise")
    : viewLevel === "country" ? t(lang as any, "reg.branch_wise", "Branch wise")
    : t(lang as any, "reg.paytype_wise", "Payment type wise");
  const drillBack = viewLevel === "country" && baseLevel === "super"
    ? { label: tr("All Countries"), run: () => { setFilterCountry("all"); setFilterBranch("all"); } }
    : viewLevel === "branch" && baseLevel !== "branch"
      ? { label: tr("All Branches"), run: () => setFilterBranch("all") }
      : null;
  const activeFilterCount = [filterDateFrom, filterDateTo].filter(Boolean).length
    + [filterCountry, filterBranch, filterSupplier, filterStatus].filter((v) => v !== "all").length;

  // Status Badge Component
  const renderStatusBadge = (r: any) => {
    const state = localPurchasePaymentState(r);
    const isTransferredToLedger = !!(r.transferred_at || r.journal_entry_id || r.roznamcha_entry_id || String(r.status || "").toLowerCase() === "posted");

    const payBadge = state === "Paid" ? (
      <span className="inline-block px-2 py-0.5 rounded text-[10px] font-bold bg-[#dcfce7] text-[#15803d]">
        {tr("Paid")}
      </span>
    ) : state === "Partial" ? (
      <span className="inline-block px-2 py-0.5 rounded text-[10px] font-bold bg-[#fef3c7] text-[#b45309]">
        {tr("Partial")}
      </span>
    ) : (
      <span className="inline-block px-2 py-0.5 rounded text-[10px] font-bold bg-[#ffedd5] text-[#c2410c]">
        {tr("Pending")}
      </span>
    );

    const transferBadge = isTransferredToLedger ? (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-slate-950 text-white border border-slate-800 dark:bg-white dark:text-slate-950 dark:border-slate-200 mt-1">
        <svg className="h-2.5 w-2.5 text-emerald-400 dark:text-emerald-600" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" /></svg>
        {t(lang, "lp_register.transferred_badge", "TRANSFERRED")}
      </span>
    ) : (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-rose-50 text-rose-700 border border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800 mt-1">
        <span className="h-1.5 w-1.5 rounded-full bg-rose-500 animate-pulse" />
        {t(lang, "lp_register.transfer_badge", "TRANSFER")}
      </span>
    );

    return (
      <div className="flex flex-col items-center gap-0.5">
        {payBadge}
        {transferBadge}
      </div>
    );
  };

  const resetFilters = () => {
    setFilterCountry("all");
    setFilterBranch("all");
    setFilterSupplier("all");
    setFilterStatus("all");
    setFilterDateFrom("");
    setFilterDateTo("");
    setSearchQuery("");
    setQuickState("all");
  };

  // Accept (draft→accepted) + Transfer (post Roznamcha DR/CR) in one action.
  // On success refreshes the list and navigates to Transfer Payment view.
  const handleTransferToLedger = useCallback(async (bill: any) => {
    if (transferringId || !bill) return;
    setTransferError("");
    setTransferringId(bill.id);
    try {
      if (String(bill.status || "").toLowerCase() === "draft") {
        const acceptRes = await fetch("/api/erp/purchases/local-purchase/accept", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ purchaseId: bill.id }),
        });
        const acceptData = await acceptRes.json();
        if (!acceptRes.ok || !acceptData.ok) {
          throw new Error(acceptData.error?.message || t(lang, "lp_register.accept_failed", "Failed to accept the bill for transfer."));
        }
      }
      const transferRes = await fetch("/api/erp/purchases/local-purchase/transfer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ purchaseId: bill.id, reviewed: true }),
      });
      const transferData = await transferRes.json();
      if (!transferRes.ok || !transferData.ok) {
        throw new Error(transferData.error?.message || t(lang, "lp_register.transfer_failed", "Transfer to ledger failed."));
      }
      onRefresh?.();
      setBillReload((x) => x + 1);
    } catch (err: any) {
      setTransferError(err?.message || t(lang, "lp_register.transfer_error", "Transfer failed. Please try again."));
    } finally {
      setTransferringId(null);
    }
  }, [transferringId, tr, router, onRefresh]);

  const w = useCallback((k: string, en: string) => t(lang as any, `rv.${k}` as any, en), [lang]);
  const [shownBill, setShownBill] = useState<{ kind: LocalBillKind; id: string } | null>(null);
  const [loadingOf, setLoadingOf] = useState<{ id: string; line: LocalLoadingLine | null } | null>(null);
  const [flowMessage, setFlowMessage] = useState("");
  const openWindow = (kind: LocalBillKind, id: string) => { setTransferError(""); setFlowMessage(""); setShownBill({ kind, id }); };
  const rowOf = (id: string) => purchases.find((r) => r.id === id);
  const sumText = (list: FlowBill[], of: (b: FlowBill) => [string, number]) => { const by: Record<string, number> = {}; for (const b of list) { const [c, v] = of(b); by[c] = (by[c] || 0) + v; } return Object.entries(by).map(([c, v]) => `${c} ${fmt(v)}`).join(" · ") || "0.00"; };
  // one line for each bill; what the bill does not hold stays empty
  const flowBills = useMemo<FlowBill[]>(() => filteredRows.filter((r) => quickState === "all" || localPurchasePaymentState(r) === (quickState === "completed" ? "Paid" : quickState === "partial" ? "Partial" : "Pending")).map((r) => {
    const rate = Number(r.exchange_rate) || 1, cost = Number(r.purchase_cost || (r.final_cost ? Number(r.final_cost) / rate : 0)), final = Number(r.final_cost || cost * rate);
    const transferred = !!(r.transferred_at || r.journal_entry_id || r.roznamcha_entry_id || String(r.status || "").toLowerCase() === "posted");
    // an advance counts as paid only on a bill that is in the ledger
    const paid = Number(r.posted_paid_amount || r.paid_amount || (transferred ? r.advance_amount : 0) || 0), left = Math.max(0, cost - paid), stats = localPurchaseLoadingStats(r), quantity = stats.booked || Number(r.quantity_kgs || 0), sales = getSalesAccount(r), bought = getPurchaseAccount(r), figures = localPurchaseListFigures(r), terms = localPurchaseListTerms(r), mode = String(r.payment_mode || "").trim();
    return {
      id: String(r.id), no: getBillNumber(r), date: dayText(r), place: viewLevel === "branch" ? "" : [getCountryCode(r), getCleanBranchName(r)].filter(Boolean).join(", "), edits: Number(r.correction_count) || 0,
      supplier: sales.name, supplierNo: sales.code, goods: localizeGoods(String(r.goods_name || r.goodsName || ""), lang) || "—", purchase: bought.name, purchaseNo: bought.code, sizes: figures.sizes.join(", "), brands: figures.brands.join(", "), origins: figures.origins.map((o) => tr(o)).join(", "), figures, credit: terms.credit, days: terms.days, due: terms.due ? formatDashDate(`${terms.due}T00:00:00`) : "", quantity, unit: r.quantity_name ? translateValue(lang as any, String(r.quantity_name)) : "", loaded: stats.loaded, lines: localLoadingLines(r),
      final, finalCurrency: getFinalCurrency(r), left: left <= 0.05 ? 0 : left, leftCurrency: getPurchaseCurrency(r), condition: terms.credit ? w("on_credit", "Credit") : mode ? tr(/advance/i.test(mode) ? "Advance" : /final/i.test(mode) ? "Final Payment" : mode.replace(/\s*\(.*$/, "")) : "",
      transferred, paid: cost > 0 && left <= 0.05, payFirst: classifyLocalPurchaseCondition(mode) !== "credit" && paid <= 0.05,
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [filteredRows, quickState, lang, viewLevel, tr]);
  const printLoadings = (kind: "slip" | "report" | "bill", id: string, line?: LocalLoadingLine) => { void openLocalLoadingPrint(kind, id, lang, line?.id).catch((e: unknown) => alert(e instanceof Error ? e.message : String(e))); };

  const handleExportCsv = () => {
    const headers = [
      "#",
      "Bill No",
      "Date",
      "Branch",
      "Supplier Name",
      "Goods Name",
      "Brand",
      "Size",
      "Quantity",
      "Unit",
      "Gross Weight",
      "Net Weight",
      "Loading Country / Port",
      "Loading Date",
      "Receiving Country / Port",
      "Receiving Date",
      "Currency",
      "Purchase Amount",
      "Final Amount",
      "Paid Amount",
      "Balance",
      "Status",
    ];

    const rows = filteredRows.map((r, i) => {
      const cur = getCurrency(r);
      const purchCost = Number(r.purchase_cost || 0);
      const finalCost = Number(r.final_cost || purchCost);
      const paid = Number(r.posted_paid_amount || r.paid_amount || r.advance_amount || 0);
      const bal = Math.max(0, finalCost - paid);

      return [
        i + 1,
        `"${getBillNumber(r)}"`,
        `"${dayText(r)}"`,
        `"${getCleanBranchName(r)}"`,
        `"${(r.supplier_name || r.supplierName || "").replace(/"/g, '""')}"`,
        `"${(r.goods_name || r.goodsName || "").replace(/"/g, '""')}"`,
        `"${(r.brand || "").replace(/"/g, '""')}"`,
        `"${(r.size || "STANDARD").replace(/"/g, '""')}"`,
        Number(r.quantity_kgs || r.numbers || 0),
        `"${r.quantity_name || "MT"}"`,
        Number(r.total_gross_weight || 0),
        Number(r.net_weight || 0),
        `"${[r.origin_country_name, r.loading_port].filter(Boolean).join(" / ")}"`,
        `"${formatDashDate(r.loading_date || r.transfer_date)}"`,
        `"${[r.country_name, r.warehouse_name].filter(Boolean).join(" / ")}"`,
        `"${formatDashDate(r.created_at)}"`,
        `"${cur}"`,
        purchCost.toFixed(2),
        finalCost.toFixed(2),
        paid.toFixed(2),
        bal.toFixed(2),
        `"${r.status || "Pending"}"`,
      ].join(",");
    });

    const csvContent = [headers.join(","), ...rows].join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `local-purchase-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div
      id={PRINT_ROOT_ID}
      data-lp-register-print
      dir={isRtl ? "rtl" : "ltr"}
      className={cn(
        "w-full space-y-3.5 p-2 sm:p-4 text-slate-900 dark:text-slate-100",
        isFullScreen && "fixed inset-0 z-50 overflow-y-auto bg-slate-50 dark:bg-slate-950 p-4"
      )}
    >
      {/* ── 1. Top bar (owner design 18-Dec-2026): title, view level, search, one Filter button, actions, page tabs ── */}
      <RegisterHero
        lang={lang}
        view={viewLevel}
        title={tr("Local Purchase")}
        scopeLabel={scopeLabel}
        crumbs={[tr("Dashboard"), tr("Purchase"), tr("Local Purchase")]}
        icon={<ShoppingCart className="h-5 w-5" aria-hidden="true" />}
        search={searchQuery}
        onSearch={setSearchQuery}
        filterCount={activeFilterCount}
        onFilter={() => setFilterModalOpen((v) => !v)}
        onBack={() => router.back()}
        testId="lp-reg-hero"
      >
          <button type="button" onClick={() => onRefresh?.()} className={regGhostBtn}>
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{tr("Apply")}</span>
          </button>
          <button type="button" data-testid="lp-register-new" onClick={onNewPurchase} className={regNewBtn}>
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            <span>+ {tr("New Purchase")}</span>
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
              <div data-testid="lp-more-menu" className="absolute end-0 top-full mt-1.5 z-40 w-56 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-slate-800 dark:bg-slate-900 animate-in fade-in-50 zoom-in-95">
                {/* the other pages of Local Purchase (owner 28-Dec: one place, in the three dots) */}
                {([
                  ["/dashboard/purchase/local-purchase-journal-report", BookOpen, "LP Journal"],
                  ["/dashboard/purchase/local-purchase-loading", Truck, "Loading"],
                  ["/dashboard/journal/purchase-order-payment/advance?source=local", CreditCard, "Payment"],
                  ["/dashboard/purchase/local-purchase-export", Grid, "More Reports"],
                ] as const).map(([href, Icon, label]) => (
                  <a key={href} href={href} className="w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800/60">
                    <Icon className="h-4 w-4 text-slate-400" />
                    <span>{tr(label)}</span>
                  </a>
                ))}
                <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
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
                    printRegister();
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
                    printRegister();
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

      {/* ── 2. Summary · bill status · country / branch / payment-type wise (owner 31-Dec-2026: the same cards as Purchase Booking) ── */}
      <RegisterCards>
        <RegisterSummaryCard lang={lang} view={viewLevel} title={tr("Local Purchase Summary")} amountLabel={tr("Total Purchase")} lines={summaryLines.lines} missing={summaryLines.missing} testId="lp-reg-summary" />
        <RegisterStatusCard lang={lang} view={viewLevel} title={t(lang as any, "reg.lp_status_title", "Local Purchase Status")} {...billStatus} extra={{ pending: statusMetrics.pending, partial: statusMetrics.partial, completed: statusMetrics.paid }} onPick={setQuickState} testId="lp-reg-status" />
        <RegisterBreakdownCard
          lang={lang} view={viewLevel} title={breakdownTitle} rows={breakdownRows} labelOf={(k) => (viewLevel === "country" ? k : tr(k))}
          onPick={viewLevel === "super" ? setFilterCountry : viewLevel === "country" ? setFilterBranch : undefined}
          onBack={drillBack?.run} backLabel={drillBack?.label} testId="lp-reg-breakdown"
        />
      </RegisterCards>

      {/* ── 3. The bills, by their step: transfer → loading → payment (owner's approved demo, 28-Dec-2026) ── */}
      <LocalPurchaseFlowTable
        lang={lang} bills={flowBills} message={flowMessage}
        head={(n) => (
          <RegisterListBar lang={lang} view={viewLevel} title={`${tr("Local Purchase")} ${t(lang as any, "reg.list", "List")}`} suffix={scopeLabel} count={n} testId="lp-reg-list-bar">
            {(["all", "pending", "partial", "completed"] as const).map((k) => (
              <RegisterChip key={k} on={quickState === k} onClick={() => setQuickState(k)} testId={`lp-chip-${k}`}>{tr(k === "all" ? "All" : k === "pending" ? "Pending" : k === "partial" ? "Partial" : "Completed")} {k === "all" ? statusMetrics.total : k === "completed" ? statusMetrics.paid : statusMetrics[k]}</RegisterChip>
            ))}
          </RegisterListBar>
        )}
        totals={[[tr("Total"), sumText(flowBills, (b) => [b.finalCurrency, b.final])], [tr("Balance"), sumText(flowBills, (b) => [b.leftCurrency, b.left])]]}
        state={loading && purchases.length === 0 ? tr("Loading data...") : loadFailed ? (
          <div role="alert"><span>{t(lang, "purchase.pmw_err_load_failed", "Purchase records could not be loaded.")}</span> {onRefresh && <button type="button" className="lnk" onClick={onRefresh}>{t(lang, "common.refresh", "Refresh")}</button>}</div>
        ) : flowBills.length === 0 ? tr("No records found") : undefined}
        onOpen={(b) => openWindow("bill", b.id)} onFinish={(b, line) => setLoadingOf({ id: b.id, line })}
        onPrintSlip={(b, line) => printLoadings("slip", b.id, line)}
        itemsOf={(b) => {
          const r = rowOf(b.id), stage = flowStage(b), draft = b.lines.find((l) => l.draft), byLoading = resolveLocalPurchaseDestination(r) === "loading", goTransfer = () => router.push(`/dashboard/purchase/local-purchase/${b.id}/goods-transfer`), pay = () => router.push(`/dashboard/purchase/local-purchase-transfer-payment?billId=${b.id}`);
          const newLoading = byLoading ? () => setLoadingOf({ id: b.id, line: null }) : goTransfer, full = b.quantity > 0 && b.loaded >= b.quantity - 1e-6, held = b.lines.reduce((x, l) => x + l.quantity, 0) >= b.quantity - 1e-6;
          return [
            ...(stage === 0 ? [{ key: "move", label: w("transfer_to_loading", "Transfer to Loading"), next: "red" as const, run: () => openWindow("move", b.id), testId: "lp-menu-transfer" }] : []),
            ...(stage === 1 && b.payFirst ? [{ key: "payfirst", label: w("payment", "Payment"), next: "green" as const, run: pay }] : []),
            ...(draft ? [{ key: "finish", label: w("finish_yellow", "Finish the yellow loading"), next: "amber" as const, run: () => setLoadingOf({ id: b.id, line: draft }) }] : []),
            { key: "load", label: w("new_loading", "New loading"), testId: "lp-menu-loading", ...(stage === 0 ? { why: t(lang as any, "loadready.transfer_first" as any, "Transfer this bill first") } : full || (byLoading && held) ? {} : { run: newLoading, ...(b.payFirst || draft ? {} : { next: "blue" as const }) }) },
            ...(stage === 2 ? [{ key: "pay", label: w("payment", "Payment"), next: "green" as const, run: pay }] : []),
            ...(b.transferred ? [{ key: "goods", label: tr("Loading & Goods Transfer"), run: goTransfer }] : []),
            { key: "bill", label: w("view_full_bill", "View full bill"), run: () => openWindow("bill", b.id) },
            ...(b.transferred ? [{ key: "statement", label: w("view_statement", "View payment statement"), run: () => openWindow("pay", b.id), testId: "lp-menu-pay-view" },
              { key: "statementprint", label: tr("A4 payment statement"), testId: "lp-menu-pay-print", run: () => void printLocalPurchasePaymentStatementById(b.id, { lang }).catch((e: unknown) => alert(e instanceof Error ? e.message : String(e))) }] : []),
            ...(b.lines.some((l) => !l.draft) ? [{ key: "report", label: w("print_loading_report", "Print loading report"), run: () => printLoadings("report", b.id) }, { key: "billprint", label: w("print_bill_loadings", "Print bill with loadings"), run: () => printLoadings("bill", b.id) }] : []),
            { key: "invoice", label: t(lang as any, "invtpl.menu_item" as any, "Invoice Template"), run: () => { setSelectedRow(r); setDrawerOpen(true); } }, { key: "templates", label: tUi(lang, "invtpl.invoice_templates", "Invoice Templates"), run: () => onInvoiceTemplates(r) },
            { key: "voucher", label: tr("View Voucher"), run: () => onViewVoucher(r) }, { key: "edit", label: tr("Edit Purchase"), run: () => onEditPurchase(r) },
            { key: "delete", label: tr("Delete"), danger: true, run: () => { if (confirm(tr("Are you sure you want to delete this purchase entry?"))) void onDeletePurchase(b.id); } },
          ];
        }}
      />

      {shownBill && <LocalBillWindow key={shownBill.id + shownBill.kind} id={shownBill.id} no={flowBills.find((b) => b.id === shownBill.id)?.no} kind={shownBill.kind} lang={lang} reload={billReload} busy={transferringId === shownBill.id} onClose={() => { setShownBill(null); setTransferError(""); }}
        notice={transferError ? <div className="sc"><p role="alert" className="wrong">{transferError}</p></div> : null}
        action={(d) => {
          const bill = flowBills.find((b) => b.id === shownBill.id);
          if (!d.posted) return <button type="button" className="fk go" data-testid="lp-transfer" disabled={Boolean(transferringId) || !bill} onClick={() => void handleTransferToLedger(rowOf(shownBill.id))}>{transferringId ? w("saving", "Saving…") : w("transfer_to_loading", "Transfer to Loading")}</button>;
          if (bill && flowStage(bill) === 1 && resolveLocalPurchaseDestination(rowOf(bill.id)) === "loading") return <button type="button" className="fk pr" onClick={() => { setShownBill(null); setLoadingOf({ id: bill.id, line: bill.lines.find((l) => l.draft) ?? null }); }}>{w("loading", "Loading")}</button>;
          return bill && flowStage(bill) === 2 ? <button type="button" className="fk dn" onClick={() => router.push(`/dashboard/purchase/local-purchase-transfer-payment?billId=${bill.id}`)}>{w("payment", "Payment")}</button> : <span className="fk dn" style={{ display: "inline-flex", alignItems: "center" }}>{w("transferred", "Transferred")} ✓</span>;
        }} />}

      {loadingOf && (() => {
        const b = flowBills.find((x) => x.id === loadingOf.id), r = rowOf(loadingOf.id);
        return b && r ? <LocalLoadingWindow key={loadingOf.line?.id ?? "new"} lang={lang} booked={b.quantity} loaded={b.loaded} saved={loadingOf.line} onClose={() => setLoadingOf(null)}
          bill={{ no: b.no, goods: [b.goods, b.brands, b.sizes].filter(Boolean).join(", "), supplier: b.supplier, unit: String(r.quantity_name || r.quantityName || ""), gross: Number(r.total_gross_weight || 0), net: Number(r.net_weight || 0) }}
          onSave={async (entry) => {
            const problem = await saveLocalLoading(b.id, entry, w("not_saved", "It was not saved. Try again."));
            if (!problem) { setLoadingOf(null); setFlowMessage(entry.draft ? `${b.no}: ${w("draft_saved", "Saved, not complete. It stays yellow until you finish it.")}` : `${b.no}: ${w("loading_saved", "The loading is saved.")}`); onRefresh?.(); }
            return problem;
          }} /> : null;
      })()}

      {/* ── 7. Filter Modal ── */}
      {filterModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4 animate-in fade-in">
          <div className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-2xl border border-slate-200 space-y-4 dark:bg-slate-900 dark:border-slate-800">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <Filter className="h-4 w-4 text-blue-600" />
                <h3 className="text-sm font-black uppercase text-slate-800 dark:text-slate-100">
                  {tr("Filter")} — {tr("Local Purchase")}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setFilterModalOpen(false)}
                className="h-7 w-7 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-slate-600 flex items-center justify-center"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">{tr("Branch")}</label>
                <select
                  value={filterBranch}
                  onChange={(e) => setFilterBranch(e.target.value)}
                  className="w-full h-8 rounded-lg border border-slate-300 bg-white px-2 font-semibold text-slate-700 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <option value="all">{tr("All Branches")}</option>
                  {filterOptions.branches.map((b) => (
                    <option key={b} value={b}>{b}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">{tr("Supplier")}</label>
                <select
                  value={filterSupplier}
                  onChange={(e) => setFilterSupplier(e.target.value)}
                  className="w-full h-8 rounded-lg border border-slate-300 bg-white px-2 font-semibold text-slate-700 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <option value="all">{tr("All Suppliers")}</option>
                  {filterOptions.suppliers.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">{tr("Status")}</label>
                <select
                  value={filterStatus}
                  onChange={(e) => setFilterStatus(e.target.value)}
                  className="w-full h-8 rounded-lg border border-slate-300 bg-white px-2 font-semibold text-slate-700 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <option value="all">{tr("All Status")}</option>
                  <option value="Paid">{tr("Paid")}</option>
                  <option value="Partial">{tr("Partial")}</option>
                  <option value="Pending">{tr("Pending")}</option>
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">{tr("Date From")} → {tr("Date To")}</label>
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

              <div>
                <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">{tr("Search")}</label>
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={tr("SEARCH BILL NO., SUPPLIER, GOODS...")}
                  className="w-full h-8 rounded-lg border border-slate-300 bg-white px-2 font-semibold text-slate-700 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={resetFilters}
                className="px-3.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold transition cursor-pointer"
              >
                {tr("Reset")}
              </button>
              <button
                type="button"
                onClick={() => setFilterModalOpen(false)}
                className="px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition cursor-pointer"
              >
                {tr("Apply")}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── 9. View: the complete Local Purchase invoice, full screen as one A4 page ── */}
      {selectedRow && drawerOpen && (
        <InvoiceDocumentView
          isOpen={drawerOpen}
          onClose={() => {
            setDrawerOpen(false);
            setSelectedRow(null);
          }}
          title={`${tr("Local Purchase Voucher")} ${getBillNumber(selectedRow)}`}
          source="local_purchase"
          record={selectedRow}
          scope={selectedInvoiceScope}
          companyId={selectedRow.company_id || null}
        />
      )}
    </div>
  );
}
