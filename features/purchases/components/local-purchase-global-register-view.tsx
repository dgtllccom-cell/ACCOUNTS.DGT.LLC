"use client";

import { localizeGoods } from "@/lib/i18n/transliteration";
import { LocalPurchaseTransferStatus } from "./local-purchase-transfer-status";
import React, { useState, useEffect, useMemo, useRef, useCallback } from "react";
import { useRouter } from "next/navigation";
import {
  ShoppingCart,
  Crown,
  ChevronDown,
  Filter,
  Check,
  CheckCircle2,
  MoreVertical,
  Maximize2,
  Printer,
  FileSpreadsheet,
  FileText,
  Download,
  RotateCcw,
  Eye,
  Calendar,
  Building2,
  Search,
  Sparkles,
  BookOpen,
  Truck,
  CreditCard,
  Grid,
  X,
  Edit3,
  Trash2,
  ArrowRight,
  Send,
} from "lucide-react";
import { translateHeader } from "@/lib/i18n/table-headers";
import { t } from "@/lib/i18n/ui";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { t as tUi } from "@/lib/i18n/ui";
import { cn } from "@/lib/utils";
import { printDomFragmentViaModal, printScreen } from "@/lib/reports/print-dom-fragment";
import { localPurchasePaymentState } from "@/lib/purchases/local-purchase-payment-state";
import { classifyLocalPurchaseCondition, localPurchasePaymentRoute } from "@/lib/purchases/local-purchase-payment-routing";
import { printLocalPurchasePaymentStatementById } from "@/lib/reports/local-purchase-payment-statement-sheet";

const PRINT_ROOT_ID = "lp-global-register-print";
import { InvoiceDocumentView } from "@/components/invoices/invoice-document-view";
import { OpenFullBillModal } from "@/components/invoices/open-full-bill-modal";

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
  const [invoiceTpl, setInvoiceTpl] = useState(false);

  // Transfer to ledger state (accept + post Roznamcha DR/CR)
  const [transferringId, setTransferringId] = useState<string | null>(null);
  const [transferShown, setTransferShown] = useState<any | null>(null);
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
  const [reportsOpen, setReportsOpen] = useState<boolean>(false);
  const [actionsOpen, setActionsOpen] = useState<boolean>(false);
  const [exportOpen, setExportOpen] = useState<boolean>(false);
  const [filterModalOpen, setFilterModalOpen] = useState<boolean>(false);
  const [isFullScreen, setIsFullScreen] = useState<boolean>(false);
  const [activeRowMenuId, setActiveRowMenuId] = useState<string | null>(null);
  const [activeAccountPopupId, setActiveAccountPopupId] = useState<string | null>(null);

  // Filters
  const [filterBranch, setFilterBranch] = useState<string>("all");
  const [filterSupplier, setFilterSupplier] = useState<string>("all");
  const [filterStatus, setFilterStatus] = useState<string>("all");
  const [filterDateFrom, setFilterDateFrom] = useState<string>("");
  const [filterDateTo, setFilterDateTo] = useState<string>("");
  const [searchQuery, setSearchQuery] = useState<string>("");
  // Payment type quick filter (Cash / Credit / Advance …) — the bill's saved payment condition
  const [filterCondition, setFilterCondition] = useState<string>("all");

  const reportsRef = useRef<HTMLDivElement>(null);
  const actionsRef = useRef<HTMLDivElement>(null);
  const exportRef = useRef<HTMLDivElement>(null);

  // Close menus on outside click
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (reportsRef.current && !reportsRef.current.contains(e.target as Node)) {
        setReportsOpen(false);
      }
      if (actionsRef.current && !actionsRef.current.contains(e.target as Node)) {
        setActionsOpen(false);
      }
      if (exportRef.current && !exportRef.current.contains(e.target as Node)) {
        setExportOpen(false);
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
    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const mon = months[d.getMonth()];
    const yr = d.getFullYear();
    return `${day}-${mon}-${yr}`;
  };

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
        const d = r.created_at || r.purchase_date || r.transfer_date;
        if (d && new Date(d) < new Date(filterDateFrom)) return false;
      }
      if (filterDateTo) {
        const d = r.created_at || r.purchase_date || r.transfer_date;
        if (d && new Date(d) > new Date(filterDateTo + "T23:59:59")) return false;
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
  }, [purchases, filterBranch, filterSupplier, filterStatus, filterCondition, filterDateFrom, filterDateTo, searchQuery]);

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

  // Payment type chips: bills per saved payment condition
  const conditionCounts = useMemo(() => {
    const m = new Map<string, number>();
    purchases.forEach((r) => {
      const cat = classifyLocalPurchaseCondition(r.payment_mode ?? r.paymentMode);
      const key = cat === "unknown" ? "cash" : cat;
      m.set(key, (m.get(key) || 0) + 1);
    });
    return Array.from(m.entries()).sort((a, b) => b[1] - a[1]);
  }, [purchases]);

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
    setFilterBranch("all");
    setFilterSupplier("all");
    setFilterStatus("all");
    setFilterDateFrom("");
    setFilterDateTo("");
    setSearchQuery("");
  };

  // Accept (draft→accepted) + Transfer (post Roznamcha DR/CR) in one action.
  // On success refreshes the list and navigates to Transfer Payment view.
  const handleTransferToLedger = useCallback(async (bill: any) => {
    if (transferringId) return;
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
      setTransferShown({ ...bill, transferred_at: new Date().toISOString(), journal_serial_no: transferData.data?.journalSerialNo || bill.journal_serial_no });
    } catch (err: any) {
      alert(err?.message || t(lang, "lp_register.transfer_error", "Transfer failed. Please try again."));
    } finally {
      setTransferringId(null);
    }
  }, [transferringId, tr, router, onRefresh]);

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
        `"${formatDashDate(r.created_at || r.purchase_date)}"`,
        `"${getCleanBranchName(r)}"`,
        `"${(r.supplier_name || r.supplierName || "").replace(/"/g, '""')}"`,
        `"${(r.goods_name || r.goodsName || "").replace(/"/g, '""')}"`,
        `"${(r.brand || "DGT").replace(/"/g, '""')}"`,
        `"${(r.size || "STANDARD").replace(/"/g, '""')}"`,
        Number(r.quantity_kgs || r.numbers || 0),
        `"${r.quantity_name || "MT"}"`,
        Number(r.total_gross_weight || 0),
        Number(r.net_weight || 0),
        `"${(r.origin_country_name || "USA") + " / " + (r.loading_port || "New York")}"`,
        `"${formatDashDate(r.loading_date || r.transfer_date)}"`,
        `"${(r.country_name || "UAE") + " / " + (r.warehouse_name || "Jebel Ali")}"`,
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
      {/* ── 1. Page Title & Super Admin Badge & Breadcrumbs ── */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center justify-center h-8 w-8 rounded-lg bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300">
            <ShoppingCart className="h-5 w-5" aria-hidden="true" />
          </div>
          <h1 className="text-xl font-black tracking-tight text-[#1e3a8a] dark:text-blue-400">
            {tr("LOCAL PURCHASE (GLOBAL & BRANCH WISE)")}
          </h1>
          <span className="inline-flex items-center gap-1 rounded-full border border-blue-200 bg-[#eff6ff] px-2.5 py-0.5 text-xs font-bold text-[#1d4ed8] dark:border-blue-800 dark:bg-blue-950 dark:text-blue-300">
            <Crown className="h-3 w-3" aria-hidden="true" />
            {tr("Super Admin View")}
          </span>
        </div>

        <nav aria-label="breadcrumb" className="no-print text-xs font-semibold text-slate-500">
          <span className="hover:text-slate-700">{tr("Dashboard")}</span>
          <span className="mx-1.5 text-slate-400">/</span>
          <span className="hover:text-slate-700">{tr("Purchase")}</span>
          <span className="mx-1.5 text-slate-400">/</span>
          <span className="font-bold text-slate-800 dark:text-slate-200">{tr("Local Purchase")}</span>
        </nav>
      </div>

      {/* ── 2. Combined Nav Tabs + Action Toolbar (one row) ── */}
      <div data-print-exclude className="no-print relative flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/90 bg-white p-2 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        {/* Left: Navigation Tabs */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563eb] text-white px-3.5 py-1.5 text-xs font-black shadow-xs cursor-pointer"
          >
            <ShoppingCart className="h-3.5 w-3.5" />
            <span>{tr("Local Purchase")}</span>
          </button>

          <a
            href="/dashboard/purchase/local-purchase-journal-report"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-3.5 py-1.5 text-xs font-bold text-slate-700 shadow-2xs transition dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
          >
            <BookOpen className="h-3.5 w-3.5 text-slate-500" />
            <span>{tr("LP Journal")}</span>
          </a>

          <a
            href="/dashboard/purchase/local-purchase-loading"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-3.5 py-1.5 text-xs font-bold text-slate-700 shadow-2xs transition dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
          >
            <Truck className="h-3.5 w-3.5 text-slate-500" />
            <span>{tr("Loading")}</span>
          </a>

          <a
            href="/dashboard/journal/purchase-order-payment/advance?source=local"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-3.5 py-1.5 text-xs font-bold text-slate-700 shadow-2xs transition dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
          >
            <CreditCard className="h-3.5 w-3.5 text-slate-500" />
            <span>{tr("Payment")}</span>
          </a>

          <a
            href="/dashboard/purchase/local-purchase-export"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-3.5 py-1.5 text-xs font-bold text-slate-700 shadow-2xs transition dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
          >
            <Grid className="h-3.5 w-3.5 text-slate-500" />
            <span>{tr("More Reports")}</span>
          </a>

          <span className="text-slate-300 dark:text-slate-700 font-bold select-none">|</span>

          {/* Reports Dropdown Button */}
          <div className="relative" ref={reportsRef}>
            <button
              type="button"
              onClick={() => setReportsOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563eb] hover:bg-[#1d4ed8] text-white px-3.5 py-1.5 text-xs font-bold shadow-xs transition cursor-pointer"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              <span>{tr("Reports")}</span>
              <ChevronDown className="h-3.5 w-3.5 opacity-80" />
            </button>

            {reportsOpen && (
              <div className="absolute start-0 top-full mt-1.5 z-40 w-60 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-slate-800 dark:bg-slate-900 animate-in fade-in-50 zoom-in-95">
                <button
                  type="button"
                  onClick={() => setReportsOpen(false)}
                  className="w-full flex items-center gap-2.5 rounded-lg bg-blue-50 dark:bg-blue-950/60 px-3 py-2 text-xs font-bold text-blue-700 dark:text-blue-300"
                >
                  <ShoppingCart className="h-4 w-4" />
                  <span>{tr("Local Purchase")}</span>
                  <Check className="ms-auto h-3.5 w-3.5 text-blue-600" />
                </button>
                <a
                  href="/dashboard/purchase/local-purchase-journal-report"
                  className="w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800/60"
                >
                  <BookOpen className="h-4 w-4 text-slate-400" />
                  <span>{tr("Local Purchase Journal")}</span>
                </a>
                <a
                  href="/dashboard/purchase/local-purchase-loading"
                  className="w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800/60"
                >
                  <Truck className="h-4 w-4 text-slate-400" />
                  <span>{tr("Loading Report")}</span>
                </a>
                <a
                  href="/dashboard/journal/purchase-order-payment/advance?source=local"
                  className="w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800/60"
                >
                  <CreditCard className="h-4 w-4 text-slate-400" />
                  <span>{tr("Payment Report")}</span>
                </a>
                <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
                <a
                  href="/dashboard/purchase/local-purchase-export"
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

          <span className="text-slate-300 dark:text-slate-700 font-bold select-none">|</span>

          {/* Filter Button */}
          <button
            type="button"
            onClick={() => setFilterModalOpen((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563eb] hover:bg-[#1d4ed8] text-white px-3.5 py-1.5 text-xs font-bold shadow-xs transition cursor-pointer"
          >
            <Filter className="h-3.5 w-3.5" />
            <span>{tr("Filter")}</span>
            <ChevronDown className="h-3.5 w-3.5 opacity-80" />
          </button>
        </div>

        {/* Right side: Apply Button & 3-dots Menu */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onRefresh?.()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563eb] hover:bg-[#1d4ed8] text-white px-3.5 py-1.5 text-xs font-bold shadow-xs transition cursor-pointer"
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            <span>{tr("Apply")}</span>
          </button>

          {/* Action Menu (3-dots) */}
          <div className="relative" ref={actionsRef}>
            <button
              type="button"
              onClick={() => setActionsOpen((v) => !v)}
              className="inline-flex items-center justify-center h-8 w-8 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 transition cursor-pointer"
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
        </div>
      </div>

      {/* ── 3. Filters and New Purchase ── */}
      <div className="rounded-xl border border-slate-200 shadow-xs overflow-hidden dark:border-slate-800">
        {/* Blue Banner Header */}
        <div className="bg-[#2563eb] text-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Filter className="h-4 w-4" />
            <h2 className="text-xs font-black tracking-wider uppercase">
              {tr("LOCAL PURCHASE LIST (ALL BRANCHES)")}
            </h2>
          </div>

          <div className="flex items-center gap-2">
            {/* Export Dropdown */}
            <div className="relative" ref={exportRef}>
              <button
                type="button"
                onClick={() => setExportOpen((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/30 bg-white/10 hover:bg-white/20 text-white px-3 py-1.5 text-xs font-bold transition cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                <span>{tr("Export")}</span>
                <ChevronDown className="h-3 w-3 opacity-80" />
              </button>

              {exportOpen && (
                <div className="absolute end-0 top-full mt-1.5 z-40 w-44 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl text-slate-800 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 animate-in fade-in-50 zoom-in-95">
                  <button
                    type="button"
                    onClick={() => {
                      handleExportCsv();
                      setExportOpen(false);
                    }}
                    className="w-full flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" />
                    <span>{tr("Export Excel")}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      printRegister();
                      setExportOpen(false);
                    }}
                    className="w-full flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <FileText className="h-3.5 w-3.5 text-rose-500" />
                    <span>{tr("Export PDF")}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      handleExportCsv();
                      setExportOpen(false);
                    }}
                    className="w-full flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <Download className="h-3.5 w-3.5 text-slate-500" />
                    <span>{tr("Export CSV")}</span>
                  </button>
                </div>
              )}
            </div>

            {/* + New Purchase Button */}
            <button
              type="button"
              onClick={onNewPurchase}
              className="inline-flex items-center gap-1.5 rounded-lg bg-white text-[#2563eb] hover:bg-blue-50 px-3 py-1.5 text-xs font-black shadow-xs transition cursor-pointer"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>+ {tr("New Purchase")}</span>
            </button>
          </div>
        </div>

        {/* Filter Inputs Row */}
        <div data-print-exclude className="no-print bg-white dark:bg-slate-900 p-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-2.5 text-xs">
          {/* Branch Select */}
          <div className="w-36">
            <select
              value={filterBranch}
              onChange={(e) => setFilterBranch(e.target.value)}
              className="w-full h-8 rounded-lg border border-slate-300 bg-white px-2 text-xs font-semibold text-slate-700 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <option value="all">{tr("All Branches")}</option>
              {filterOptions.branches.map((b) => (
                <option key={b} value={b}>{b}</option>
              ))}
            </select>
          </div>

          {/* Supplier Select */}
          <div className="w-40">
            <select
              value={filterSupplier}
              onChange={(e) => setFilterSupplier(e.target.value)}
              className="w-full h-8 rounded-lg border border-slate-300 bg-white px-2 text-xs font-semibold text-slate-700 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <option value="all">{tr("All Suppliers")}</option>
              {filterOptions.suppliers.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </div>

          {/* Status Select */}
          <div className="w-32">
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="w-full h-8 rounded-lg border border-slate-300 bg-white px-2 text-xs font-semibold text-slate-700 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <option value="all">{tr("All Status")}</option>
              <option value="Paid">{tr("Paid")}</option>
              <option value="Partial">{tr("Partial")}</option>
              <option value="Pending">{tr("Pending")}</option>
            </select>
          </div>

          {/* Date From */}
          <div className="w-36">
            <input
              type="date"
              value={filterDateFrom}
              onChange={(e) => setFilterDateFrom(e.target.value)}
              className="w-full h-8 rounded-lg border border-slate-300 bg-white px-2 text-xs font-semibold text-slate-700 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            />
          </div>

          {/* Date To */}
          <div className="w-36">
            <input
              type="date"
              value={filterDateTo}
              onChange={(e) => setFilterDateTo(e.target.value)}
              className="w-full h-8 rounded-lg border border-slate-300 bg-white px-2 text-xs font-semibold text-slate-700 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            />
          </div>

          {/* Search Input */}
          <div className="flex-1 min-w-[200px] relative">
            <Search className="absolute start-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={tr("SEARCH BILL NO., SUPPLIER, GOODS...")}
              className="w-full h-8 rounded-lg border border-slate-300 bg-white ps-8 pe-3 text-xs font-medium text-slate-800 placeholder-slate-400 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          {/* Search Button */}
          <button
            type="button"
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563eb] hover:bg-[#1d4ed8] text-white px-3.5 py-1.5 text-xs font-bold shadow-xs transition cursor-pointer"
          >
            <Search className="h-3 w-3" />
            <span>{tr("Search")}</span>
          </button>

          {/* Reset Button */}
          <button
            type="button"
            onClick={resetFilters}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 px-3 py-1.5 text-xs font-bold shadow-xs transition dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 cursor-pointer"
          >
            <RotateCcw className="h-3 w-3 text-slate-500" />
            <span>{tr("Reset")}</span>
          </button>
        </div>
      </div>

      {/* ── 6. Summary Cards ── */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-12">
        {/* Card 1: Local Purchase Summary (Span 4) */}
        <div className="lg:col-span-4 rounded-xl border border-amber-200/90 bg-gradient-to-b from-[#fffef8] to-white p-3.5 shadow-xs dark:border-amber-900/60 dark:from-slate-900 dark:to-slate-950 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between pb-2 border-b border-amber-100 dark:border-amber-900/40">
              <div className="flex items-center gap-2">
                <span className="text-amber-500 text-base">📊</span>
                <h3 className="text-xs font-black uppercase tracking-wider text-slate-800 dark:text-slate-100">
                  {tr("LOCAL PURCHASE SUMMARY")}
                </h3>
              </div>
            </div>

            <div className="space-y-1.5 py-2.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-600 dark:text-slate-400">{tr("Total Bills")}</span>
                <span className="font-mono font-bold text-slate-900 dark:text-slate-100">{fmtInt(summaryMetrics.totalBills)}</span>
              </div>

              {/* Total Purchase in native currencies */}
              <div className="flex items-start justify-between">
                <span className="font-semibold text-slate-600 dark:text-slate-400">{tr("Total Purchase")}</span>
                <div className="text-end font-mono font-bold text-slate-900 dark:text-slate-100 space-y-0.5">
                  {Object.keys(summaryMetrics.purchaseByCurr).length === 0 ? (
                    <div>AED 0.00</div>
                  ) : (
                    Object.entries(summaryMetrics.purchaseByCurr).map(([c, amt]) => (
                      <div key={c}>{c} {fmt(amt)}</div>
                    ))
                  )}
                </div>
              </div>

              {/* Total Paid in native currencies */}
              <div className="flex items-start justify-between">
                <span className="font-semibold text-slate-600 dark:text-slate-400">{tr("Total Paid")}</span>
                <div className="text-end font-mono font-bold text-slate-900 dark:text-slate-100 space-y-0.5">
                  {Object.keys(summaryMetrics.paidByCurr).length === 0 ? (
                    <div>AED 0.00</div>
                  ) : (
                    Object.entries(summaryMetrics.paidByCurr).map(([c, amt]) => (
                      <div key={c}>{c} {fmt(amt)}</div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Bottom Highlighted Amber Bar with bold red balance */}
          <div className="rounded-lg bg-[#fed7aa]/50 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-900/60 px-3 py-2 flex items-center justify-between">
            <span className="font-black text-xs text-slate-900 dark:text-slate-100">{tr("Balance (Remaining)")}</span>
            <div className="text-end font-mono font-black text-xs text-[#ea580c] dark:text-orange-400 space-y-0.5">
              {Object.keys(summaryMetrics.balanceByCurr).length === 0 ? (
                <div>AED 0.00</div>
              ) : (
                Object.entries(summaryMetrics.balanceByCurr).map(([c, amt]) => (
                  <div key={c}>{c} {fmt(amt)}</div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Card 2: Purchase Status (Span 3) */}
        <div className="lg:col-span-3 rounded-xl border border-blue-200/90 bg-gradient-to-b from-[#f8faff] to-white p-3.5 shadow-xs dark:border-blue-900/60 dark:from-slate-900 dark:to-slate-950 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between pb-2 border-b border-blue-100 dark:border-blue-900/40">
              <div className="flex items-center gap-2">
                <span className="text-blue-500 text-base">📈</span>
                <h3 className="text-xs font-black uppercase tracking-wider text-slate-800 dark:text-slate-100">
                  {tr("PURCHASE STATUS")}
                </h3>
              </div>
            </div>

            <table className="w-full text-xs mt-1.5 border-collapse">
              <thead>
                <tr className="text-[10px] font-extrabold uppercase text-slate-500 dark:text-slate-400 border-b border-slate-150 dark:border-slate-800">
                  <th className="py-1 text-start">{tr("Status")}</th>
                  <th className="py-1 text-end">{tr("Bills")}</th>
                  <th className="py-1 text-end">{tr("% of Bills")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 font-semibold text-slate-800 dark:text-slate-200">
                <tr>
                  <td className="py-1.5 flex items-center gap-1.5">
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                    <span>{tr("Paid")}</span>
                  </td>
                  <td className="py-1.5 text-end font-mono">{statusMetrics.paid}</td>
                  <td className="py-1.5 text-end font-mono text-slate-500">{statusMetrics.paidPct}%</td>
                </tr>
                <tr>
                  <td className="py-1.5 flex items-center gap-1.5">
                    <span className="h-3 w-3 rounded-full bg-amber-400 inline-block" />
                    <span>{tr("Partial")}</span>
                  </td>
                  <td className="py-1.5 text-end font-mono">{statusMetrics.partial}</td>
                  <td className="py-1.5 text-end font-mono text-slate-500">{statusMetrics.partialPct}%</td>
                </tr>
                <tr>
                  <td className="py-1.5 flex items-center gap-1.5">
                    <span className="h-3 w-3 rounded-full bg-orange-400 inline-block" />
                    <span>{tr("Pending")}</span>
                  </td>
                  <td className="py-1.5 text-end font-mono">{statusMetrics.pending}</td>
                  <td className="py-1.5 text-end font-mono text-slate-500">{statusMetrics.pendingPct}%</td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs font-black">
            <span>{tr("Total")}</span>
            <div className="flex items-center gap-4">
              <span className="font-mono">{statusMetrics.total}</span>
              <span className="font-mono text-slate-500">100.0%</span>
            </div>
          </div>
        </div>

        {/* Card 3: Branch Wise Local Purchase (Span 5) */}
        <div className="lg:col-span-5 rounded-xl border border-emerald-200/90 bg-gradient-to-b from-[#f7fcf8] to-white p-3.5 shadow-xs dark:border-emerald-900/60 dark:from-slate-900 dark:to-slate-950 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between pb-2 border-b border-emerald-100 dark:border-emerald-900/40">
              <div className="flex items-center gap-2">
                <Building2 className="h-4 w-4 text-emerald-600" />
                <h3 className="text-xs font-black uppercase tracking-wider text-slate-800 dark:text-slate-100">
                  {tr("BRANCH WISE LOCAL PURCHASE")}
                </h3>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs mt-1 border-collapse whitespace-nowrap print:whitespace-normal">
                <thead>
                  <tr className="text-[10px] font-extrabold uppercase text-slate-500 dark:text-slate-400 border-b border-slate-150 dark:border-slate-800">
                    <th className="py-1 text-center w-6">#</th>
                    <th className="py-1 text-start">{tr("Branch")}</th>
                    <th className="py-1 text-center">{tr("Bills")}</th>
                    <th className="py-1 text-end">{tr("Purchase Amount")}</th>
                    <th className="py-1 text-end">{tr("Paid Amount")}</th>
                    <th className="py-1 text-end">{tr("Balance")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 font-semibold text-slate-800 dark:text-slate-200">
                  {branchMetrics.slice(0, 4).map((b, idx) => (
                    <tr key={b.branch}>
                      <td className="py-1.5 text-center font-mono text-slate-400">{idx + 1}</td>
                      <td className="py-1.5 text-start font-bold">{b.branch}</td>
                      <td className="py-1.5 text-center font-mono">{b.bills}</td>
                      <td className="py-1.5 text-end font-mono">{b.currency} {fmt(b.purchaseAmount)}</td>
                      <td className="py-1.5 text-end font-mono text-emerald-700">{b.currency} {fmt(b.paidAmount)}</td>
                      <td className="py-1.5 text-end font-mono text-rose-600">{b.currency} {fmt(b.balance)}</td>
                    </tr>
                  ))}
                  {branchMetrics.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-3 text-center text-slate-400 text-xs">
                        {tr("No records found")}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs font-black">
            <span>{tr("Total")}</span>
            <div className="flex items-center gap-3">
              <span className="font-mono">{filteredRows.length}</span>
              <span className="font-mono text-slate-500">
                {Object.entries(summaryMetrics.purchaseByCurr).map(([c, amt]) => `${c} ${fmt(amt)}`).join(" | ") || "0.00"}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* ── 4. Settlement + payment type quick tabs (Journal — All Sources style) ── */}
      <div className="flex flex-wrap items-center gap-1.5 print:hidden" data-testid="lp-register-tabs">
        {(["all", "Pending", "Partial", "Paid"] as const).map((st) => (
          <button
            key={st}
            type="button"
            data-testid={`lp-tab-${st.toLowerCase()}`}
            aria-pressed={filterStatus === st}
            onClick={() => setFilterStatus(st)}
            className={cn(
              "h-7 rounded-full border px-3 text-[11px] font-bold transition",
              filterStatus === st
                ? "border-blue-600 bg-blue-600 text-white"
                : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200",
            )}
          >
            {tr(st === "all" ? "All" : st === "Pending" ? "Open" : st === "Paid" ? "Settled" : "Partial")}
            <span className="ms-1 opacity-80">
              {st === "all" ? statusMetrics.total : st === "Paid" ? statusMetrics.paid : st === "Partial" ? statusMetrics.partial : statusMetrics.pending}
            </span>
          </button>
        ))}
        <span className="mx-1 h-5 w-px bg-slate-300 dark:bg-slate-700" aria-hidden />
        <span className="text-[11px] font-bold text-slate-500">{tr("Payment Type")}:</span>
        {[["all", 0] as [string, number], ...conditionCounts].map(([cat, count]) => (
          <button
            key={cat}
            type="button"
            data-testid={`lp-cond-${cat}`}
            aria-pressed={filterCondition === cat}
            onClick={() => setFilterCondition(cat)}
            className={cn(
              "h-7 rounded-full border px-2.5 text-[11px] font-bold transition",
              filterCondition === cat
                ? "border-amber-500 bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-100"
                : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200",
            )}
          >
            {cat === "all" ? tr("All") : tr(localPurchasePaymentRoute(cat === "cash" ? "Cash" : cat).optionFallback)}
            {cat !== "all" ? <span className="ms-1 opacity-80">{count}</span> : null}
          </button>
        ))}
      </div>

      {/* ── 5. Bill Register ── */}
      <div className="rounded-xl border border-slate-200 shadow-xs overflow-hidden dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="overflow-x-auto">
          <table data-lp-bill-table className="w-full text-xs text-start border-collapse whitespace-nowrap print:whitespace-normal">
            {/* Approved Light Amber Header (#ffd257) with dark bold text & full grid lines */}
            <thead className="bg-[#ffd257] text-slate-900 border-b border-amber-300 text-[11px] font-black uppercase tracking-tight">
              <tr className="divide-x divide-amber-400/60">
                <th className="py-2.5 px-2 text-center w-8">#</th>
                <th className="py-2.5 px-3 text-start">{tr("BILL NO. / DATE")}</th>
                <th className="py-2.5 px-3 text-start">{tr("Country / Branch")}</th>
                <th className="py-2.5 px-3 text-start">{tr("Purchase / Sales Accounts")}</th>
                <th className="py-2.5 px-3 text-start">{tr("GOODS NAME (BRAND / SIZE)")}</th>
                <th className="py-2.5 px-2 text-center">{tr("Qty (Unit)")}</th>
                <th className="py-2.5 px-2 text-end">{tr("GROSS / NET (KG)")}</th>
                <th className="py-2.5 px-2.5 text-start">{tr("Origin")}</th>
                <th className="py-2.5 px-2.5 text-start">{tr("Loading")}</th>
                <th className="py-2.5 px-2.5 text-start">{tr("Receiving")}</th>
                <th className="py-2.5 px-2 text-end">{tr("Purchase Amount")}</th>
                <th className="py-2.5 px-2 text-end">{tr("Final Amount")}</th>
                <th className="py-2.5 px-2 text-end">{tr("Paid Amount")}</th>
                <th className="py-2.5 px-2 text-end">{tr("Balance")}</th>
                <th className="py-2.5 px-3 text-center">{tr("Status")}</th>
                <th className="py-2.5 px-2 text-center w-10">{tr("Actions")}</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-semibold text-slate-800 dark:text-slate-200">
              {loading && purchases.length === 0 ? (
                <tr>
                  <td colSpan={16} className="py-8 text-center text-slate-400">
                    <div className="flex items-center justify-center gap-2">
                      <span className="h-4 w-4 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
                      <span>{tr("Loading data...")}</span>
                    </div>
                  </td>
                </tr>
              ) : loadFailed ? (
                <tr>
                  <td colSpan={16} className="py-8 text-center text-slate-700 dark:text-slate-200">
                    <div role="alert" className="flex flex-wrap items-center justify-center gap-2">
                      <span>{t(lang, "purchase.pmw_err_load_failed", "Purchase records could not be loaded.")}</span>
                      {onRefresh && (
                        <button
                          type="button"
                          onClick={onRefresh}
                          className="rounded-md border border-slate-300 px-3 py-1.5 font-bold text-blue-700 hover:bg-blue-50 dark:border-slate-700 dark:text-blue-300 dark:hover:bg-slate-800"
                        >
                          {t(lang, "common.refresh", "Refresh")}
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ) : filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={16} className="py-8 text-center text-slate-400">
                    {tr("No records found")}
                  </td>
                </tr>
              ) : (
                filteredRows.map((r, idx) => {
                  const billNo = getBillNumber(r);
                  const billDate = formatDashDate(r.created_at || r.purchase_date);
                  const countryCode = getCountryCode(r);
                  const mainBranch = getMainBranchName(r);
                  const cityBranch = getCityBranchName(r);
                  const purchAcc = getPurchaseAccount(r);
                  const salesAcc = getSalesAccount(r);

                  const mixDry = isMixDry(r);
                  const goodsName = r.goods_name || r.goodsName || "Walnut Kernel";
                  const brand = r.brand || "DGT";
                  const size = r.size || "32/34";
                  const qty = Number(r.quantity_kgs || r.numbers || 0);
                  const unit = r.quantity_name || "MT";
                  const grossWt = Number(r.total_gross_weight || (qty > 0 ? qty * 1.02 : 0));
                  const netWt = Number(r.net_weight || qty);
                  const origin = r.origin_country_name || r.originCountryName || "Local";
                  const loadingOrigin = `${r.origin_country_name || "USA"} / ${r.loading_port || "New York"}`;
                  const loadingDate = formatDashDate(r.loading_date || r.transfer_date || r.created_at);
                  const receivingDest = `${r.country_name || "UAE"} / ${r.warehouse_name || "Jebel Ali"}`;
                  const receivingDate = formatDashDate(r.created_at);

                  const purchCur = getPurchaseCurrency(r);
                  const finalCur = getFinalCurrency(r);
                  const cur = purchCur;
                  const purchAmt = Number(r.purchase_cost || (r.final_cost ? Number(r.final_cost) / (Number(r.exchange_rate) || 1) : 0));
                  const finalAmt = Number(r.final_cost || (purchAmt * (Number(r.exchange_rate) || 1)));
                  // isRowTransferred: check all ledger-posting signals
                  const isRowTransferred = !!(r.transferred_at || r.journal_entry_id || r.roznamcha_entry_id || String(r.status || "").toLowerCase() === "posted");
                  // Only count advance_amount toward paid if the bill is already transferred to ledger;
                  // before transfer, only genuinely posted amounts count so the balance stays accurate.
                  const paidAmt = isRowTransferred
                    ? Number(r.posted_paid_amount || r.paid_amount || r.advance_amount || 0)
                    : Number(r.posted_paid_amount || r.paid_amount || 0);
                  const balanceAmt = Math.max(0, purchAmt - paidAmt);
                  const rowKey = r.id || `row-${idx}`;

                  return (
                    <tr
                      key={rowKey}
                      className="divide-x divide-slate-200/80 dark:divide-slate-800 hover:bg-blue-50/40 dark:hover:bg-slate-800/50 transition-colors"
                    >
                      {/* Col 1: # */}
                      <td className="py-2.5 px-2 text-center font-mono text-slate-400 text-[11px]">
                        {idx + 1}
                      </td>

                      {/* Col 2: Bill No. / Date */}
                      <td className="py-2 px-3 text-start">
                        <button
                          type="button"
                          data-print-text
                          onClick={() => {
                            setFullBillRow(r);
                            setSelectedRow(r);
                          }}
                          className="font-bold text-blue-600 hover:text-blue-800 hover:underline cursor-pointer block leading-tight text-xs"
                        >
                          {billNo}
                        </button>
                        {Number(r.correction_count) > 0 ? (
                          <span data-testid="lp-edit-count" title={t(lang, "lpw.s5_edited", "Bill edited")}
                            className="mt-0.5 inline-flex items-center rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-black text-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
                            ✎ +<bdi dir="ltr">{Number(r.correction_count)}</bdi>
                          </span>
                        ) : null}
                        <div className="flex items-center gap-1 text-[10px] text-slate-500 font-medium mt-0.5">
                          <Calendar className="h-3 w-3 opacity-60" />
                          <span>{billDate}</span>
                        </div>
                      </td>

                      {/* Col 3: Country / Branch */}
                      <td className="py-2 px-3 text-start">
                        <div className="flex items-center gap-1.5 leading-tight">
                          <span className="inline-block px-1.5 py-0.5 rounded bg-blue-100 dark:bg-blue-950 text-blue-800 dark:text-blue-200 font-mono font-black text-[10px]">
                            {countryCode}
                          </span>
                          <span className="font-bold text-slate-800 dark:text-slate-100 text-xs truncate max-w-[130px]" title={mainBranch}>
                            {mainBranch}
                          </span>
                        </div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400 font-medium truncate max-w-[130px] ps-6 mt-0.5" title={cityBranch}>
                          {cityBranch}
                        </div>
                      </td>

                      {/* Col 4: Purchase / Sales Accounts with interactive hover popup */}
                      <td className="py-2 px-3 text-start relative group" data-account-popup="true">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setActiveAccountPopupId((curr) => (curr === rowKey ? null : rowKey));
                          }}
                          className="text-start w-full cursor-pointer focus:outline-none block"
                        >
                          <div className="font-bold text-slate-900 dark:text-slate-100 leading-tight truncate max-w-[150px]" title={purchAcc.name}>
                            {purchAcc.name}
                          </div>
                          <div className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 mt-0.5 leading-tight truncate max-w-[150px]" title={salesAcc.name}>
                            {salesAcc.name}
                          </div>
                        </button>

                        {/* Speech Bubble Popup on Hover / Tap */}
                        <div
                          className={cn(
                            "absolute start-1/2 -translate-x-1/2 bottom-full mb-2 z-40 w-72 rounded-xl border border-slate-200 bg-white p-3 shadow-2xl dark:border-slate-700 dark:bg-slate-900 text-start text-xs transition-all duration-150 pointer-events-none",
                            activeAccountPopupId === rowKey ? "opacity-100 pointer-events-auto block" : "opacity-0 group-hover:opacity-100 group-hover:pointer-events-auto hidden sm:block"
                          )}
                        >
                          <div className="absolute -bottom-1.5 start-1/2 -translate-x-1/2 w-3 h-3 bg-white dark:bg-slate-900 border-b border-r border-slate-200 dark:border-slate-700 rotate-45" />

                          {/* Purchase Account Section */}
                          <div className="space-y-1 pb-2 border-b border-slate-100 dark:border-slate-800">
                            <div className="flex items-center justify-between">
                              <span className="inline-flex items-center gap-1 rounded bg-blue-50 px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wider text-blue-700 dark:bg-blue-950 dark:text-blue-300">
                                🏢 {tr("Purchase Account")}
                              </span>
                              <span className="text-[10px] font-mono text-slate-400">
                                {purchAcc.code}
                              </span>
                            </div>
                            <div className="font-bold text-slate-900 dark:text-slate-100 text-xs">
                              {purchAcc.name}
                            </div>
                            <div className="text-[10px] text-slate-500 dark:text-slate-400">
                              {tr("Branch")}: {mainBranch}
                            </div>
                          </div>

                          {/* Sales / Supplier Account Section */}
                          <div className="space-y-1 pt-2">
                            <div className="flex items-center justify-between">
                              <span className="inline-flex items-center gap-1 rounded bg-emerald-50 px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wider text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
                                👥 {tr("Sales Account")}
                              </span>
                              <span className="text-[10px] font-mono text-slate-400">
                                {salesAcc.code}
                              </span>
                            </div>
                            <div className="font-bold text-slate-900 dark:text-slate-100 text-xs">
                              {salesAcc.name}
                            </div>
                            <div className="text-[10px] text-slate-500 dark:text-slate-400">
                              {tr("Supplier")} / {tr("Customer")}
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Col 5: Goods Name (Brand / Size) or MIX DRY */}
                      <td className="py-2 px-3 text-start">
                        {mixDry ? (
                          <div>
                            <div className="flex items-center gap-1.5">
                              <span className="inline-flex items-center rounded-md bg-amber-500 px-2 py-0.5 text-[10px] font-black uppercase text-white shadow-2xs">
                                MIX DRY
                              </span>
                              <span className="font-bold text-slate-900 dark:text-slate-100 text-xs truncate max-w-[130px]" title={localizeGoods(goodsName, lang)}>
                                {localizeGoods(goodsName, lang)}
                              </span>
                            </div>
                            <div className="text-[10px] text-slate-500 font-medium mt-0.5">
                              {tr("Multiple Goods recorded")}
                            </div>
                          </div>
                        ) : (
                          <div>
                            <div className="flex items-center gap-1.5">
                              <span>{getGoodsEmoji(goodsName)}</span>
                              <span className="font-bold text-slate-900 dark:text-slate-100 text-xs">{localizeGoods(goodsName, lang)}</span>
                            </div>
                            <div className="text-[10px] text-slate-500 font-medium ps-5 mt-0.5">
                              Brand: {brand} | Size: {size}
                            </div>
                          </div>
                        )}
                      </td>

                      {/* Col 6: Qty (Unit) */}
                      <td className="py-2.5 px-2 text-center font-bold text-slate-800 dark:text-slate-200">
                        {fmtInt(qty)} {unit}
                      </td>

                      {/* Col 7: Weight (G.W. / N.W. in KG) */}
                      <td className="py-2 px-2 text-end font-mono">
                        <div className="font-bold text-slate-800 dark:text-slate-200 text-xs">
                          G.W. {fmt(grossWt)} KG
                        </div>
                        <div className="text-[10px] text-slate-500 font-semibold mt-0.5">
                          N.W. {fmt(netWt)} KG
                        </div>
                      </td>

                      {/* Col 8: Origin */}
                      <td className="py-2.5 px-2.5 text-start font-medium text-slate-700 dark:text-slate-300 text-xs">
                        {origin}
                      </td>

                      {/* Col 9: Loading */}
                      <td className="py-2 px-2.5 text-start text-xs">
                        <div className="font-semibold text-slate-800 dark:text-slate-200 leading-tight">{loadingOrigin}</div>
                        <div className="text-[10px] text-slate-500 font-medium mt-0.5">{loadingDate}</div>
                      </td>

                      {/* Col 10: Receiving */}
                      <td className="py-2 px-2.5 text-start text-xs">
                        <div className="font-semibold text-slate-800 dark:text-slate-200 leading-tight">{receivingDest}</div>
                        <div className="text-[10px] text-slate-500 font-medium mt-0.5">{receivingDate}</div>
                      </td>

                      {/* Col 11: Purchase Amount */}
                      <td className="py-2.5 px-2 text-end font-mono font-bold text-slate-800 dark:text-slate-200">
                        {purchCur} {fmt(purchAmt)}
                      </td>

                      {/* Col 12: Final Amount */}
                      <td className="py-2.5 px-2 text-end font-mono font-bold text-slate-800 dark:text-slate-200">
                        {finalCur} {fmt(finalAmt)}
                      </td>

                      {/* Col 13: Paid Amount */}
                      <td className="py-2.5 px-2 text-end font-mono font-bold text-slate-800 dark:text-slate-200">
                        {purchCur} {fmt(paidAmt)}
                      </td>

                      {/* Col 14: Balance (Green if 0, bold red if > 0) */}
                      <td className="py-2.5 px-2 text-end font-mono font-black">
                        {balanceAmt <= 0.05 ? (
                          <span className="text-emerald-600">{purchCur} 0.00</span>
                        ) : (
                          <span className="text-rose-600">{purchCur} {fmt(balanceAmt)}</span>
                        )}
                      </td>

                      {/* Col 15: Status */}
                      <td className="py-2.5 px-3 text-center">
                        {renderStatusBadge(r)}
                      </td>

                      {/* Col 16: Actions (⋮ Menu) */}
                      <td className="py-2.5 px-2 text-center relative" data-row-menu>
                        <button
                          type="button"
                          onClick={() => setActiveRowMenuId(activeRowMenuId === r.id ? null : r.id)}
                          className="inline-flex items-center justify-center h-7 w-7 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition cursor-pointer"
                        >
                          <MoreVertical className="h-4 w-4" />
                        </button>

                        {activeRowMenuId === r.id && (
                          <div className="absolute end-2 top-8 z-40 w-60 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl text-slate-800 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 text-start animate-in fade-in-50 zoom-in-95" data-testid="lp-row-menu">
                            {isRowTransferred && r.id ? (
                              <>
                                {/* Read-only payment statement: View · Print */}
                                <button
                                  type="button"
                                  data-testid="lp-menu-pay-view"
                                  onClick={() => { setActiveRowMenuId(null); router.push(`/dashboard/purchase/local-purchase/${r.id}/payment`); }}
                                  className="w-full flex items-start gap-2 rounded-lg px-2.5 py-1.5 text-xs hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                                >
                                  <Eye className="h-3.5 w-3.5 mt-0.5 text-blue-600 shrink-0" />
                                  <span className="flex flex-col"><b className="font-bold">{tr("View")}</b><span className="text-[10.5px] text-slate-500 whitespace-normal">{tr("Payment Statement")}</span></span>
                                </button>
                                <button
                                  type="button"
                                  data-testid="lp-menu-pay-print"
                                  onClick={() => {
                                    setActiveRowMenuId(null);
                                    void printLocalPurchasePaymentStatementById(r.id, { lang }).catch((e: unknown) => alert(e instanceof Error ? e.message : String(e)));
                                  }}
                                  className="w-full flex items-start gap-2 rounded-lg px-2.5 py-1.5 text-xs hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                                >
                                  <Printer className="h-3.5 w-3.5 mt-0.5 text-slate-700 dark:text-slate-300 shrink-0" />
                                  <span className="flex flex-col"><b className="font-bold">{tr("Print")}</b><span className="text-[10.5px] text-slate-500 whitespace-normal">{tr("A4 payment statement")}</span></span>
                                </button>
                                <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
                              </>
                            ) : null}
                            {/* 1. View Full Bill */}
                            <button
                              type="button"
                              onClick={() => {
                                setActiveRowMenuId(null);
                                setFullBillRow(r);
                                setSelectedRow(r);
                              }}
                              className="w-full flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              <Eye className="h-3.5 w-3.5 text-blue-600" />
                              <span>{tr("View Full Bill")}</span>
                            </button>
                            <button type="button" onClick={() => { setActiveRowMenuId(null); setInvoiceTpl(true); setSelectedRow(r); setDrawerOpen(true); }} className="w-full flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
                              <FileText className="h-3.5 w-3.5 text-emerald-600" />
                              <span>{t(lang as any, "invtpl.menu_item" as any, "Invoice Template")}</span>
                            </button>

                            {/* 2. Transfer Payment — immediately after View Full Bill.
                                RED when not yet transferred to ledger; GREEN ✓ when already transferred. */}
                            <button
                              type="button"
                              disabled={transferringId === r.id}
                              onClick={() => {
                                setActiveRowMenuId(null);
                                if (isRowTransferred) {
                                  setTransferShown(r);
                                } else {
                                  handleTransferToLedger(r);
                                }
                              }}
                              className={`w-full flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-60 disabled:cursor-wait ${
                                isRowTransferred
                                  ? "hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
                                  : "hover:bg-rose-50 dark:hover:bg-rose-950/40 text-rose-700 dark:text-rose-300"
                              }`}
                            >
                              {isRowTransferred ? (
                                <svg className="h-3.5 w-3.5 text-emerald-600" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" /></svg>
                              ) : (
                                <Send className="h-3.5 w-3.5 text-rose-600" />
                              )}
                              <span>{tr("Transfer Payment")}</span>
                              {isRowTransferred && (
                                <span className="ms-auto text-[9px] font-black text-emerald-600 dark:text-emerald-400">✓</span>
                              )}
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                setActiveRowMenuId(null);
                                onViewVoucher(r);
                              }}
                              className="w-full flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              <FileText className="h-3.5 w-3.5 text-indigo-600" />
                              <span>{tr("View Voucher")}</span>
                            </button>
                            <button type="button"
                              onClick={() => { setActiveRowMenuId(null); onInvoiceTemplates(r); }}
                              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-start text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800">
                              <FileText className="h-3.5 w-3.5 text-blue-600" />
                              {tUi(lang, "invtpl.invoice_templates", "Invoice Templates")}
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                setActiveRowMenuId(null);
                                onEditPurchase(r);
                              }}
                              className="w-full flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              <Edit3 className="h-3.5 w-3.5 text-amber-600" />
                              <span>{tr("Edit Purchase")}</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                setActiveRowMenuId(null);
                                router.push(`/dashboard/purchase/local-purchase/${r.id}/goods-transfer`);
                              }}
                              className="w-full flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              <Truck className="h-3.5 w-3.5 text-emerald-600" />
                              <span>{tr("Loading & Goods Transfer")}</span>
                            </button>

                            <div className="my-1 border-t border-slate-100 dark:border-slate-800" />

                            <button
                              type="button"
                              onClick={async () => {
                                setActiveRowMenuId(null);
                                if (confirm(tr("Are you sure you want to delete this purchase entry?"))) {
                                  await onDeletePurchase(r.id);
                                }
                              }}
                              className="w-full flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5 text-rose-600" />
                              <span>{tr("Delete")}</span>
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {transferShown && (() => {
        const money = (value: unknown) => `${transferShown.purchase_currency || transferShown.currency_code || ""} ${fmt(Number(value || 0))}`.trim();
        const dr = getPurchaseAccount(transferShown);
        const cr = getSalesAccount(transferShown);
        const total = Number(transferShown.final_cost ?? transferShown.purchase_cost ?? 0);
        return (
          <LocalPurchaseTransferStatus
            lang={lang}
            bill={{
              billNo: getBillNumber(transferShown),
              transferredAt: formatDashDate(transferShown.transferred_at),
              journalNo: String(transferShown.journal_serial_no || ""),
              debit: [dr.name, transferShown.purchase_account_code].filter(Boolean).join(" · "),
              credit: [cr.name, transferShown.sales_account_code].filter(Boolean).join(" · "),
              total: money(total),
              balance: money(transferShown.balance_amount ?? total),
              warehouseDone: Boolean(transferShown.warehouse_transferred_at),
            }}
            onClose={() => setTransferShown(null)}
            onPayment={() => router.push(`/dashboard/purchase/local-purchase-transfer-payment?billId=${transferShown.id}`)}
            onLoading={() => router.push(`/dashboard/purchase/local-purchase/${transferShown.id}/goods-transfer`)}
            onVoucher={() => { onViewVoucher(transferShown); setTransferShown(null); }}
          />
        );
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

              <div>
                <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">{tr("Date From")}</label>
                <input
                  type="date"
                  value={filterDateFrom}
                  onChange={(e) => setFilterDateFrom(e.target.value)}
                  className="w-full h-8 rounded-lg border border-slate-300 bg-white px-2 font-semibold text-slate-700 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">{tr("Date To")}</label>
                <input
                  type="date"
                  value={filterDateTo}
                  onChange={(e) => setFilterDateTo(e.target.value)}
                  className="w-full h-8 rounded-lg border border-slate-300 bg-white px-2 font-semibold text-slate-700 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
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

      {/* ── 8. Open Full Bill Modal ── */}
      {fullBillRow && (
        <OpenFullBillModal
          isOpen={Boolean(fullBillRow)}
          onClose={() => setFullBillRow(null)}
          order={fullBillRow}
          payments={fullBillRow.payment_entries || []}
        />
      )}

      {/* ── 9. View: the complete Local Purchase invoice, full screen as one A4 page ── */}
      {selectedRow && !fullBillRow && drawerOpen && (
        <InvoiceDocumentView
          isOpen={drawerOpen}
          onClose={() => {
            setDrawerOpen(false);
            setSelectedRow(null);
            setInvoiceTpl(false);
          }}
          studio={invoiceTpl}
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
