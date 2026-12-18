"use client";

import { BillReportLibraryPicker } from "@/components/reports/bill-report-library-picker";
import { A4DocumentViewer } from "@/components/ui/a4-document-viewer";
import { useIntakeDraft } from "@/lib/document-intelligence/use-intake-draft";
import { IntakeDraftPicker } from "@/features/document-intelligence/components/intake-draft-picker";
import React, { useMemo, useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { printDomFragmentViaModal } from "@/lib/reports/print-dom-fragment";
import { fetchWarehouses } from "@/features/warehouses/warehouse-api";
import {
  ShoppingCart, Plus, Search, Scale, Coins,
  TrendingUp, User, CalendarDays, CheckCircle2,
  Trash2, Loader2, ArrowLeftRight, Check, Package,
  Building2, FileText, ArrowDownLeft, ArrowUpRight,
  Pin, X, Layers, Tag, Globe, Pencil, ShieldAlert,
  CreditCard, Truck, Flag, UserCheck, ChevronDown, ChevronUp, ChevronRight,
  ArrowRight, ArrowLeft, Percent, Warehouse, MapPin, ListPlus,
  Printer, Send, FileSpreadsheet, Eye, MoreVertical, Edit3, Clock,
  RefreshCw, Share2, SlidersHorizontal, RotateCcw, Download, ShieldCheck,
  LayoutGrid, CheckSquare, Users, BookOpen, Receipt, Settings, Filter, FileCheck
} from "lucide-react";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Th } from "@/components/ui/translated-th";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { localizeCountryName } from "@/lib/i18n/country-names";
import { AddExpenseBillButton } from "@/features/expenses/components/add-expense-bill-button";
import { t } from "@/lib/i18n/ui";
import { translateHeader } from "@/lib/i18n/table-headers";
import { BranchScopeDropdown } from "@/features/purchases/components/branch-scope-dropdown";
import { deriveLocalPurchasePostingState } from "@/lib/services/local-purchase-posting-state";
import { JournalPrintButton } from "@/components/reports/journal-print-button";
import { TradeDocumentCenter } from "@/features/reports/components/trade-document-center";
import { PersonPicker } from "@/components/erp/person-picker";
import { SearchSelect, type SearchSelectOption } from "@/components/ui/search-select";
import { CustomerAccountCard } from "@/components/erp/customer-account-card";
import { translateOptionLabel } from "@/lib/i18n/option-labels";
import { cn } from "@/lib/utils";
import { TaskHandoverModal } from "@/features/transfer-center/components/task-handover-modal";
import { useSetActiveRecord } from "@/lib/support/active-record-context";
import { VoiceFormFill } from "@/components/voice-form-fill";
import { LocalPurchaseApprovedHeader } from "@/features/purchases/components/local-purchase-approved-header";
import { LocalPurchaseGlobalRegisterView } from "@/features/purchases/components/local-purchase-global-register-view";
import { loadingReadinessNote } from "@/lib/purchases/loading-readiness";
import { UnifiedActionMenu } from "@/components/ui/unified-action-menu";
import "@/components/purchase-ui/purchase-table-skin.css";
import {
  LP_CONDITIONS, LP_FINAL_INSTRUMENTS, LP_LOADING_TYPES, conditionFromStored, parseStoredPaymentMode, resolveStoredPaymentMode, validatePaymentForm,
  advanceAmountOf, paymentSplit, loadingFieldsFor, canonicalSerials, bookingNumberOf, postingStage, isEditableStage,
  readReports, withReport, type LpCondition, type LpPaymentForm, type LpReportKey, type LpReports,
} from "@/lib/purchases/local-purchase-wizard";
import { localPurchasePaymentRoute, localPurchasePaymentHref } from "@/lib/purchases/local-purchase-payment-routing";
import {
  InfoCards, GoodsTable, ReportCard, ReportIcons, PostingHistoryCard, PostedNextPanel, PanelCard, KV, fmtAmount, fmtQty, type BillInfo,
} from "@/features/purchases/components/local-purchase-wizard-panels";
import { BkFormPart, BkStepFooter, bkCardClass, bkHeaderClass } from "@/components/booking/booking-ui";

/** How the money is paid — a name only (owner-approved Local Purchase design, 18 Dec 2026). */
const LP_PAYMENT_METHODS = ["Cash", "Bank", "Hawala"] as const;
/** Credit days offered in Step 3; the due date is worked out from the booking date and can still be changed. */
const LP_CREDIT_DAYS = ["7", "15", "30", "45", "60", "90"] as const;
/** Additional charge names offered in the Step 3 drop-down (the row stays editable). */
const LP_CHARGE_KINDS = ["freight", "unloading", "labour", "other"] as const;

function downloadLocalPurchasesCsv(rows: any[], lang: string) {
  const headers = [
    "#",
    "Country",
    "Branch",
    "Voucher No",
    "Date",
    "Supplier Name",
    "Goods Name",
    "Quantity",
    "Unit",
    "Currency",
    "Amount",
    "Status"
  ];
  const csvRows = rows.map((r, i) => {
    const curr = r.purchase_currency || r.local_currency || "AED";
    const amt = Number(r.final_cost || r.purchase_cost || 0);
    return [
      i + 1,
      `"${(r.country_name || r.countryName || "").replace(/"/g, '""')}"`,
      `"${(r.branch_name || r.branchName || "").replace(/"/g, '""')}"`,
      `"${(r.journal_serial_no || r.serial_no || r.bill_no || "").replace(/"/g, '""')}"`,
      `"${r.created_at ? new Date(r.created_at).toLocaleDateString("en-GB") : ""}"`,
      `"${(r.supplier_name || r.supplierName || "").replace(/"/g, '""')}"`,
      `"${(r.goods_name || r.goodsName || "").replace(/"/g, '""')}"`,
      Number(r.quantity_kgs || r.quantityKgs || 0),
      `"${(r.quantity_name || r.quantityName || "KG").replace(/"/g, '""')}"`,
      `"${curr}"`,
      amt.toFixed(2),
      `"${(r.status || "DRAFT").toUpperCase()}"`,
    ].join(",");
  });
  const blob = new Blob([[headers.join(","), ...csvRows].join("\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `local-purchases-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

const CURRENCIES = ["USD", "AED", "PKR", "AFN", "INR", "IRR"];
const QUANTITY_NAMES = ["Bags", "Cartons", "Boxes", "Crates", "Bales", "Drums", "Pieces", "Custom"];
// DB-value maps rendered via translateOptionLabel(lang, label) — not hardcoded UI strings. tr()
const PAYMENT_MODES = [
  { value: "Cash", label: "Cash" }, // tr()
  { value: "Bank Transfer", label: "Bank Transfer" }, // tr()
  { value: "Hawala / Transfer", label: "Hawala / Transfer" }, // tr()
  { value: "Advance", label: "Advance" }, // tr()
  { value: "Credit", label: "Credit" }, // tr()
];
const SHIPPING_MODES = [
  { value: "Loading", label: "Loading" }, // tr()
  { value: "Transfer Layout", label: "Transfer Layout" }, // tr()
  { value: "Export", label: "Export" }, // tr()
  { value: "Custom", label: "Custom Mode" }, // tr()
];

// The "Shipment Type" selector (Loading by Truck / Warehouse Transfer / Export
// Shipment) is the actual destination-routing choice the user makes at booking
// time. It must persist as local_purchases.shipping_mode so that, once the
// bill is posted, the destination-stage API/queues (destination-stage/route.ts)
// know which operational queue to route it into. Previously shipmentType was
// local UI state only and was never saved — this mapping keeps the two in sync.
const SHIPMENT_TYPE_TO_SHIPPING_MODE: Record<string, string> = {
  "Loading by Truck": "Loading",
  "Warehouse Transfer": "Transfer Layout",
  "Export Shipment": "Export",
};
const SHIPPING_MODE_TO_SHIPMENT_TYPE: Record<string, string> = {
  "Loading": "Loading by Truck",
  "Transfer Layout": "Warehouse Transfer",
  "Export": "Export Shipment",
};

const UAE_COUNTRY_MATCHERS = ["UNITED ARAB", "UAE", "EMIRATES", "AE"];

function isUaeCountryName(value?: string | null) {
  const normalized = String(value || "").trim().toUpperCase();
  return UAE_COUNTRY_MATCHERS.some(token => normalized.includes(token));
}

function getCountryFlag(nameOrCode?: string): string {
  const s = String(nameOrCode || "").toUpperCase();
  if (s.includes("EMIRATES") || s.includes("UAE") || s === "AE") return "🇦🇪";
  if (s.includes("PAKISTAN") || s === "PK") return "🇵🇰";
  if (s.includes("AFGHANISTAN") || s === "AF") return "🇦🇫";
  if (s.includes("UNITED STATES") || s === "USA" || s === "US") return "🇺🇸";
  if (s.includes("CHINA") || s === "CN") return "🇨🇳";
  if (s.includes("INDIA") || s === "IN") return "🇮🇳";
  if (s.includes("IRAN") || s === "IR") return "🇮🇷";
  if (s.includes("UZBEKISTAN") || s === "UZ") return "🇺🇿";
  if (s.includes("OMAN") || s === "OM") return "🇴🇲";
  return "🌐";
}

function convertToUsd(amount: number, currency: string, exchangeRate?: number): number {
  if (!amount || isNaN(amount)) return 0;
  const curr = String(currency || "").toUpperCase().trim();
  if (curr === "USD" || curr === "$") return amount;
  if (exchangeRate && exchangeRate > 0) {
    return exchangeRate > 1 ? Math.round(amount / exchangeRate) : Math.round(amount * exchangeRate);
  }
  if (curr === "AED") return Math.round(amount / 3.6725);
  if (curr === "PKR") return Math.round(amount / 278);
  if (curr === "AFN") return Math.round(amount / 70);
  if (curr === "IRR") return Math.round(amount / 42000);
  if (curr === "UZS") return Math.round(amount / 12600);
  if (curr === "OMR") return Math.round(amount * 2.6);
  if (curr === "CNY") return Math.round(amount / 7.2);
  if (curr === "INR") return Math.round(amount / 84);
  return Math.round(amount);
}

function money(value: unknown, currency?: string) {
  const amount = Number(value || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return currency ? `${amount} ${currency}` : amount;
}


function amountToWordsEn(amount: number, currency = "AED") {
  if (!Number.isFinite(amount)) return `${currency} zero only`;
  const ones = ["", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
  const tens = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
  const chunkToWords = (num: number): string => {
    const hundred = Math.floor(num / 100);
    const rest = num % 100;
    const parts: string[] = [];
    if (hundred) parts.push(`${ones[hundred]} hundred`);
    if (rest < 20) {
      if (rest) parts.push(ones[rest]);
    } else {
      const ten = Math.floor(rest / 10);
      const one = rest % 10;
      parts.push(one ? `${tens[ten]}-${ones[one]}` : tens[ten]);
    }
    return parts.join(" ");
  };
  const whole = Math.floor(Math.abs(amount));
  if (whole === 0) return `${currency} zero only`;
  const scales = ["", "thousand", "million", "billion"];
  const parts: string[] = [];
  let remaining = whole;
  let scaleIndex = 0;
  while (remaining > 0) {
    const chunk = remaining % 1000;
    if (chunk) parts.unshift(`${chunkToWords(chunk)} ${scales[scaleIndex]}`.trim());
    remaining = Math.floor(remaining / 1000);
    scaleIndex += 1;
  }
  return `${currency} ${parts.join(" ")} only`.replace(/\s+/g, " ");
}

interface MasterOption {
  id: string;
  name: string;
  extra?: string;
}

interface MasterSelectPopoverProps {
  label: string;
  value: string;
  displayValue: string;
  options: MasterOption[];
  onSelect: (id: string) => void;
  onAddNew: () => void;
  onEditItem?: (option: MasterOption) => void;
  canEdit?: boolean;
  addNewLabel: string;
  placeholder?: string;
}

function MasterSelectPopover({
  label,
  value,
  displayValue,
  options,
  onSelect,
  onAddNew,
  onEditItem,
  canEdit = false,
  addNewLabel,
  placeholder = ""
}: MasterSelectPopoverProps) {
  const msLang = useActiveLanguage();
  const th = (x: string) => translateHeader(msLang, x);
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState("");
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const filtered = useMemo(() => {
    if (!search.trim()) return options;
    return options.filter(o => o.name.toLowerCase().includes(search.toLowerCase()));
  }, [options, search]);

  return (
    <div className="relative w-full" ref={containerRef}>
      <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">{label}</label>
      
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className="w-full h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 flex items-center justify-between outline-none focus:border-blue-500 transition-all hover:bg-slate-50 shadow-2xs"
      >
        <span className="truncate">{displayValue || placeholder || t(msLang, "lp.select_ph", "Select…")}</span>
        <ChevronDown className={`h-3.5 w-3.5 text-slate-400 transition-transform duration-200 ${isOpen ? "rotate-180" : ""}`} />
      </button>

      {isOpen && (
        <div className="absolute left-0 top-full mt-1 z-50 w-full rounded-xl bg-white border border-slate-200 shadow-xl p-1.5 space-y-1 animate-in fade-in slide-in-from-top-1 duration-150">
          {options.length > 4 && (
            <div className="relative mb-1">
              <Search className="absolute left-2 top-1/2 -translate-y-1/2 h-3 w-3 text-slate-400" />
              <input
                type="text"
                autoFocus
                placeholder={t(msLang, "lp.form_search", "Search...")}
                value={search}
                onChange={e => setSearch(e.target.value)}
                className="w-full h-7 pl-7 pr-2 text-[11px] bg-slate-50 rounded-md border border-slate-200 outline-none focus:border-blue-500"
              />
            </div>
          )}

          <div className="max-h-48 overflow-y-auto space-y-0.5 custom-scrollbar">
            {filtered.length === 0 ? (
              <div className="p-2 text-[11px] text-slate-400 text-center font-medium">{t(msLang, "lp.no_matches_found", "No matches found")}</div>
            ) : (
              filtered.map(opt => {
                const isSelected = opt.id === value || opt.name === value;
                return (
                  <div
                    key={opt.id}
                    className={`flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                      isSelected ? "bg-blue-50 text-blue-700" : "hover:bg-slate-100 text-slate-700"
                    }`}
                    onClick={() => {
                      onSelect(opt.id);
                      setIsOpen(false);
                    }}
                  >
                    <span className="truncate pr-2">{opt.name}</span>
                    {canEdit && onEditItem && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onEditItem(opt);
                          setIsOpen(false);
                        }}
                        className="p-1 rounded hover:bg-blue-100 text-blue-600 transition-colors"
                        title={`Edit ${opt.name}`}
                      >
                        <Pencil className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>

          <div className="border-t border-slate-100 pt-1">
            <button
              type="button"
              onClick={() => {
                onAddNew();
                setIsOpen(false);
              }}
              className="w-full h-8 text-[11px] font-bold text-blue-600 hover:bg-blue-50 rounded-lg flex items-center justify-center gap-1 transition-colors"
            >
              <Plus className="h-3 w-3" /> {addNewLabel}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

interface LocalPurchaseViewProps {
  session: any;
  goodsList: any[];
  countryBranches: any[];
  cityBranches: any[];
  companies: any[];
  countries?: any[];
}

export function LocalPurchaseView({
  session,
  goodsList: initialGoodsList,
  countryBranches,
  cityBranches,
  companies,
  countries = []
}: LocalPurchaseViewProps) {
  const router = useRouter();
  const lang = useActiveLanguage();
  const isRtl = ["ur", "ar", "fa", "ps"].includes(lang);
  const isGlobalUser = Boolean(
    session?.isSuperAdmin ||
    session?.isSuperAdmin === true ||
    session?.isGlobalScope ||
    session?.scopes?.isSuperAdmin ||
    session?.roles?.some?.((r: string) => String(r).toLowerCase().includes("super_admin") || String(r).toLowerCase().includes("global")) ||
    String(session?.role || "").toLowerCase().includes("super_admin")
  );
  const isSuperAdmin = Boolean(
    session?.isSuperAdmin ||
    session?.isSuperAdmin === true ||
    session?.scopes?.isSuperAdmin ||
    session?.isGlobalScope ||
    session?.roles?.some?.((r: string) => String(r).toLowerCase().includes("super_admin") || String(r).toLowerCase().includes("global")) ||
    String(session?.role || "").toLowerCase().includes("super_admin")
  );
  const th = (x: string) => translateHeader(lang, x);
  const tr = (x: string) => translateHeader(lang, x);
  const [goodsList, setGoodsList] = useState<any[]>(initialGoodsList);
  const [purchases, setPurchases] = useState<any[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [historyLoadError, setHistoryLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedSupplier, setSelectedSupplier] = useState("");
  const [selectedGoodsFilterId, setSelectedGoodsFilterId] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [usdRates, setUsdRates] = useState<Record<string, number>>({});

  useEffect(() => {
    fetch("/api/erp/purchases/usd-rates")
      .then((r) => r.ok ? r.json() : null)
      .then((j) => { if (j?.ok && j.data?.rates) setUsdRates(j.data.rates); })
      .catch(() => {});
  }, []);

  // Stepper state: 4-Step canonical workflow:
  // Step 1: Booking (Bill, branch, accounts, supplier, broker)
  // Step 2: Goods Entry (Goods master, weights, tare, net, rate, tax, goods table)
  // Step 3: Payment & Loading (Payment mode, paying account, compact date, transport & loading details)
  // Step 4: Verify & Transfer (save and queue for review; no financial posting)
  const [currentStep, setCurrentStep] = useState<1 | 2 | 3 | 4 | 5>(1);
  const [isFormOpen, setIsFormOpen] = useState(false);
  // Set by "Edit Draft" so handleSubmit updates this SAME row (PATCH by id)
  // instead of POSTing a brand-new duplicate purchase record.
  const [editingPurchaseId, setEditingPurchaseId] = useState<string | null>(null);
  const [showCountryReport, setShowCountryReport] = useState(false);
  const setActiveRecord = useSetActiveRecord();
  useEffect(() => {
    setActiveRecord(editingPurchaseId ? { table: "local_purchases", id: editingPurchaseId } : null);
    return () => setActiveRecord(null);
  }, [editingPurchaseId, setActiveRecord]);
  // Tabs for Local Purchase & Payment modules workflow
  const [activeTab, setActiveTab] = useState<"all" | "accepted" | "posted">("all");
  // Assign a saved bill (any status) to another user via the canonical Transfer
  // Center / TaskHandoverModal engine — same record, no duplicate workflow.
  const [handoverModalOpen, setHandoverModalOpen] = useState(false);
  const [handoverTargetRow, setHandoverTargetRow] = useState<any | null>(null);

  // Dual View Mode: "auto" (Super Admin with no country selected shows USD multi-country view; single country shows branch view) | "super_admin" | "single_country"
  const [viewScopeMode, setViewScopeMode] = useState<"auto" | "super_admin" | "single_country">("auto");
  const [showFullCountryMatrix, setShowFullCountryMatrix] = useState(false);
  const [showTableActionsMenu, setShowTableActionsMenu] = useState(false);
  const [expandedCountryKey, setExpandedCountryKey] = useState<string | null>(null);
  const [openActionRowId, setOpenActionRowId] = useState<string | null>(null);
  const [currentTimeFormatted, setCurrentTimeFormatted] = useState("25/09/2026 03:07 PM");

  useEffect(() => {
    try {
      const now = new Date();
      const dateStr = now.toLocaleDateString("en-GB", { day: "2-digit", month: "2-digit", year: "numeric" });
      const timeStr = now.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hour12: true });
      setCurrentTimeFormatted(`${dateStr} ${timeStr}`);
    } catch {
      // fallback preserved
    }
  }, []);


  // Warehouse setup list and states
  const [warehousesList, setWarehousesList] = useState<any[]>([]);
  const [selectedWarehouseId, setSelectedWarehouseId] = useState("");
  const [warehouseAccountNo, setWarehouseAccountNo] = useState("");
  const [loadingWarehouses, setLoadingWarehouses] = useState(false);

  // Truck setup list and states — real Truck Master records (Phase 2), not mock data.
  const [selectedTruckId, setSelectedTruckId] = useState("");
  const [TRUCK_LIST, setTruckList] = useState<Array<{ id: string; truckNo: string; driverName: string; details: string }>>([]);

  useEffect(() => {
    fetch("/api/erp/master-data/trucks?selectable=true")
      .then((r) => (r.ok ? r.json() : { trucks: [] }))
      .then((j) => {
        const rows = (j.trucks || []).map((tr: any) => ({
          id: tr.id,
          truckNo: tr.truck_number || "",
          driverName: tr.driver_name || "",
          details: [tr.truck_type, tr.transport_company].filter(Boolean).join(" · ")
        }));
        setTruckList(rows);
      })
      .catch(() => setTruckList([]));
  }, []);

  // Fetch warehouses on mount
  useEffect(() => {
    async function loadWarehouses() {
      try {
        setLoadingWarehouses(true);
        const data = await fetchWarehouses();
        setWarehousesList(data);
      } catch (err) {
        console.error("Failed to load warehouses:", err);
      } finally {
        setLoadingWarehouses(false);
      }
    }
    loadWarehouses();
  }, []);

  // Draft Bill Items List & Action Menu State
  const [draftItems, setDraftItems] = useState<any[]>([]);
  // Step 3 "+ Add Charge" rows. Informational only: never posted to the ledger and never
  // allocated into landed cost unless the user explicitly ticks "Allocate to landed cost".
  const [extraCharges, setExtraCharges] = useState<{ id: string; label: string; amount: string; allocate: boolean }[]>([]);
  const [showPostConfirm, setShowPostConfirm] = useState<false | "review" | "post">(false);
  // Synchronous double-submit lock (React state updates are async, so a fast double click
  // could otherwise fire two POSTs before `saving` re-renders the button disabled).
  const submitLockRef = useRef(false);
  const globalScopeInitRef = useRef(false);
  const historyRequestRef = useRef(0);
  const [activeActionMenuId, setActiveActionMenuId] = useState<string | null>(null);
  const [activeStatusDropdownId, setActiveStatusDropdownId] = useState<string | null>(null);
  const [actionMenuAnchor, setActionMenuAnchor] = useState<{ id: string; top: number; bottom: number; right: number } | null>(null);
  const [statusMenuAnchor, setStatusMenuAnchor] = useState<{ id: string; top: number; bottom: number; left: number } | null>(null);
  const [isReportsOpen, setIsReportsOpen] = useState(false);
  const reportsMenuRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!isReportsOpen) return;
    const close = (e: MouseEvent) => {
      if (!reportsMenuRef.current?.contains(e.target as Node)) setIsReportsOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [isReportsOpen]);

  // Scope Selection Modal State
  const [isScopeModalOpen, setIsScopeModalOpen] = useState(false);
  const [scopeCountryId, setScopeCountryId] = useState("");
  const [scopeBranchId, setScopeBranchId] = useState("");
  const [scopeCityBranchId, setScopeCityBranchId] = useState("");

  useEffect(() => {
    const handleClickOutside = () => {
      setActiveActionMenuId(null);
      setActionMenuAnchor(null);
      setActiveStatusDropdownId(null);
      setStatusMenuAnchor(null);
      setOpenActionRowId(null);
    };
    const handleScroll = () => {
      if (activeActionMenuId) {
        setActiveActionMenuId(null);
        setActionMenuAnchor(null);
      }
      if (activeStatusDropdownId) {
        setActiveStatusDropdownId(null);
        setStatusMenuAnchor(null);
      }
      setOpenActionRowId(null);
    };
    window.addEventListener("click", handleClickOutside);
    window.addEventListener("scroll", handleScroll, true);
    return () => {
      window.removeEventListener("click", handleClickOutside);
      window.removeEventListener("scroll", handleScroll, true);
    };
  }, [activeActionMenuId, activeStatusDropdownId]);

  // Permission Check
  const canEditMaster = useMemo(() => {
    if (session?.isSuperAdmin) return true;
    const roles: string[] = session?.roles || session?.scopes?.roles || [];
    return roles.some(r => {
      const lower = r.toLowerCase();
      return lower.includes("super") || lower.includes("country");
    });
  }, [session]);

  // Branch & Country Hierarchy Selection State
  const [selectedCountryId, setSelectedCountryId] = useState("");
  const isSuperAdminView = viewScopeMode === "super_admin" || (viewScopeMode === "auto" && isSuperAdmin);
  const [selectedBranchId, setSelectedBranchId] = useState("");
  const [selectedCityBranchId, setSelectedCityBranchId] = useState("");

  // Accounts List State
  const [accountsList, setAccountsList] = useState<any[]>([]);
  const [loadingAccounts, setLoadingAccounts] = useState(false);

  // Form Fields State
  const [purchaseAccountNo, setPurchaseAccountNo] = useState("");
  const [salesAccountNo, setSalesAccountNo] = useState("");
  const [paymentAccountNo, setPaymentAccountNo] = useState("");
  const [brokerAccountNo, setBrokerAccountNo] = useState("");
  const [hasBroker, setHasBroker] = useState(false);
  const [brokerType, setBrokerType] = useState<"permanent" | "temporary">("permanent");
  const [tempBrokerName, setTempBrokerName] = useState("");
  const [tempBrokerPhone, setTempBrokerPhone] = useState("");
  const [contractNo, setContractNo] = useState("");
  
  // Origin Country & Shipping Mode
  const [shipmentType, setShipmentType] = useState("Loading by Truck");
  const [shippingMode, setShippingMode] = useState("Loading");
  const [customShippingMode, setCustomShippingMode] = useState("");
  const [originCountryId, setOriginCountryId] = useState("");
  const [customOriginCountryName, setCustomOriginCountryName] = useState("");

  // Goods attributes
  const [goodsId, setGoodsId] = useState("");
  const [customGoodsName, setCustomGoodsName] = useState("");
  const [brand, setBrand] = useState("");
  const [customBrand, setCustomBrand] = useState("");
  const [size, setSize] = useState("");
  const [customSize, setCustomSize] = useState("");
  const [chassisCode, setChassisCode] = useState("");
  const [lotNo, setLotNo] = useState("");
  const [supplierName, setSupplierName] = useState("");
  const [supplierPersonId, setSupplierPersonId] = useState("");
  // Payment Condition is chosen in Step 1 and carried into Step 3 / Step 4 (Credit, Advance, Final, Endorsed).
  const [lpCondition, setLpCondition] = useState<LpCondition>("Credit");
  const paymentMode = lpCondition === "Endorsed" ? "Endorsement" : lpCondition === "Final" ? "Final Payment" : lpCondition;
  const setPaymentMode = (value: string) => setLpCondition(conditionFromStored(value).condition);
  // The stored text of a reopened bill: an older Cash/Bank/Hawala condition left unchanged is saved back verbatim.
  const [originalPayment, setOriginalPayment] = useState<{ text: string; condition: LpCondition; legacy: boolean } | null>(null);
  const [endorsementRef, setEndorsementRef] = useState("");
  const [endorsedBy, setEndorsedBy] = useState("");
  const [loadingRoute, setLoadingRoute] = useState("");
  // Owner-approved design (18 Dec 2026): the Payment Method (Cash / Bank / Hawala, a name only) is chosen in Step 1; Step 3 asks
  // "Paid by" (Cheque / Bank Transfer) for Bank and the credit days. Saved with the bill in loading_details.paymentPlan — the stored
  // payment_mode text, posting and payment routing stay exactly as before. Cheque no. / date / bank are entered in the Payment screen.
  const [paymentMethod, setPaymentMethod] = useState<string>("");
  const [paidBy, setPaidBy] = useState<string>("");
  const [creditDays, setCreditDays] = useState<string>("");
  // The company picked with the pencil on the DR / CR cards (saved with the bill; no posting change).
  const [accountCompanies, setAccountCompanies] = useState<{ dr?: { id: string; name: string } | null; cr?: { id: string; name: string } | null }>({});
  // "+ New" in the top bar: close this bill first (its state is cleared), then open a new one.
  const [pendingNew, setPendingNew] = useState(false);
  const [lpReports, setLpReports] = useState<LpReports>(() => readReports({}));
  // The saved database row behind the form (status, serials); null for a bill that was never saved.
  const [savedRow, setSavedRow] = useState<any | null>(null);
  const [verifyConfirmed, setVerifyConfirmed] = useState(false);
  // A posted bill an admin has opened for correction. Nothing is saved until Transfer & Post.
  const [correctingId, setCorrectingId] = useState<string | null>(null);
  const [correctionReason, setCorrectionReason] = useState("");
  const [confirmCondition, setConfirmCondition] = useState<string>("");
  const [historyRefresh, setHistoryRefresh] = useState(0);
  const [wizardNotice, setWizardNotice] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [quantityName, setQuantityName] = useState("Bags");
  const [customQuantityName, setCustomQuantityName] = useState("");

  // Step 2 Conditional Payment & Date variables
  const [advancePercentage, setAdvancePercentage] = useState("20");
  const [manualAdvanceAmount, setManualAdvanceAmount] = useState("");
  const [advancePaymentDate, setAdvancePaymentDate] = useState(new Date().toISOString().slice(0, 10));
  const [remainingDueDate, setRemainingDueDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 30);
    return d.toISOString().slice(0, 10);
  });

  const [cashPaymentType, setCashPaymentType] = useState("Cash"); // "Cash" or "Check"
  const [cashPaymentDate, setCashPaymentDate] = useState(new Date().toISOString().slice(0, 10));
  
  const [creditDueDate, setCreditDueDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 30);
    return d.toISOString().slice(0, 10);
  });
  // Final Payment: the payment type follows the Step 1 Payment Method (Bank → Paid by). Only the label inside the stored text changes.
  useEffect(() => {
    if (lpCondition !== "Final" || !paymentMethod) return;
    const inst = paymentMethod === "Bank" ? (paidBy || "Bank Transfer") : paymentMethod;
    setCashPaymentType((prev) => (prev === inst ? prev : inst));
  }, [lpCondition, paymentMethod, paidBy]);

  // Step 2 Logistics Setup
  const [warehouseName, setWarehouseName] = useState("");
  const [warehousePlotNo, setWarehousePlotNo] = useState("");
  const [transferDate, setTransferDate] = useState(new Date().toISOString().slice(0, 10));
  const [loadingDate, setLoadingDate] = useState(new Date().toISOString().slice(0, 10));

  // Step 1 Remarks
  const [remarks, setRemarks] = useState("");
  const [truckNo, setTruckNo] = useState("");
  const [driverName, setDriverName] = useState("");

  // Modals for Master additions
  const [isAddingGoodsModal, setIsAddingGoodsModal] = useState(false);
  const [newGoodsNameInput, setNewGoodsNameInput] = useState("");
  const [newChsCodeInput, setNewChsCodeInput] = useState("");
  const [submittingNewGoods, setSubmittingNewGoods] = useState(false);

  const [isAddingBrandModal, setIsAddingBrandModal] = useState(false);
  const [newBrandInput, setNewBrandInput] = useState("");
  const [submittingNewBrand, setSubmittingNewBrand] = useState(false);

  const [isAddingSizeModal, setIsAddingSizeModal] = useState(false);
  const [newSizeInput, setNewSizeInput] = useState("");
  const [submittingNewSize, setSubmittingNewSize] = useState(false);

  // Modals for Editing variations
  const [isEditingGoodsModal, setIsEditingGoodsModal] = useState(false);
  const [editGoodsTarget, setEditGoodsTarget] = useState<any>(null);
  const [editGoodsNameInput, setEditGoodsNameInput] = useState("");
  const [editChsCodeInput, setEditChsCodeInput] = useState("");
  const [submittingEditGoods, setSubmittingEditGoods] = useState(false);

  const [isEditingBrandModal, setIsEditingBrandModal] = useState(false);
  const [editBrandTarget, setEditBrandTarget] = useState<any>(null);
  const [editBrandInput, setEditBrandInput] = useState("");
  const [submittingEditBrand, setSubmittingEditBrand] = useState(false);

  const [isEditingSizeModal, setIsEditingSizeModal] = useState(false);
  const [editSizeTarget, setEditSizeTarget] = useState<any>(null);
  const [editSizeInput, setEditSizeInput] = useState("");
  const [submittingEditSize, setSubmittingEditSize] = useState(false);
  
  const [selectedRowForVoucher, setSelectedRowForVoucher] = useState<any | null>(null);
  // Invoice Template Gallery — shared with Purchase Booking / Sales Booking (features/reports/components/trade-document-center.tsx).
  // Opens the SAME 5 professional designs (Classic / Modern / Professional / Compact / Premium) for a single Local Purchase bill.
  const [invoiceGalleryRow, setInvoiceGalleryRow] = useState<any | null>(null);
  
  // Weights (Inputs)
  const [quantityCount, setQuantityCount] = useState("");
  const [weightPerPkg, setWeightPerPkg] = useState("");
  const [manualGrossWeight, setManualGrossWeight] = useState("");
  const [emptyKgs, setEmptyKgs] = useState("");
  const [divideUnit, setDivideUnit] = useState("50_kg");
  const [divideType, setDivideType] = useState("D/KGs");
  const [divideKgs, setDivideKgs] = useState<any>("50");


  // Rate & Financials
  const [rateType, setRateType] = useState("per_kg");
  const [purchaseRate, setPurchaseRate] = useState("");
  const [purchaseCurrency, setPurchaseCurrency] = useState("USD");
  // Booking-level exchange rate to AED — the payload field `exchangeRate` already
  // existed but was always hardcoded to 1 (no real UI input anywhere); this wires a
  // real, user-editable rate into it. Booking-level only (not per goods line): the
  // local_purchases table has no per-line currency, so this does not add one.
  const [exchangeRateToAed, setExchangeRateToAed] = useState("1");

  // AI Document Intake: a reviewed Local Purchase Bill draft pre-fills (never saves) the form.
  const intake = useIntakeDraft("local_purchases");
  const intakeApplied = useRef(false);
  useEffect(() => {
    if (intakeApplied.current || !intake.draft) return;
    intakeApplied.current = true;
    const p = intake.payload || {};
    if (p.supplierName) setSupplierName(String(p.supplierName));
    if (p.manualBillNo) setContractNo(String(p.manualBillNo));
    if (p.currency && /^[A-Za-z]{3}$/.test(String(p.currency))) setPurchaseCurrency(String(p.currency).toUpperCase());
    if (p.exchangeRate && Number(p.exchangeRate) > 0) setExchangeRateToAed(String(p.exchangeRate));
    const first = (intake.goodsEntries ?? [])[0] as any;
    if (first?.unitPrice && Number(first.unitPrice) > 0) setPurchaseRate(String(first.unitPrice));
    // The supplier account the reviewer picked in Document Intake (its code is what this form resolves),
    // the lot, and the original contract no. — then land on the form, not the register behind it.
    if (p.purchaseAccountNo) setPurchaseAccountNo(String(p.purchaseAccountNo));
    if (p.contractNo && !p.manualBillNo) setContractNo(String(p.contractNo));
    if (p.lotNo) setLotNo(String(p.lotNo));
    setIsFormOpen(true);
  }, [intake.draft, intake.payload, intake.goodsEntries]);
  const [applyTax, setApplyTax] = useState("No");
  const [taxType, setTaxType] = useState("VAT");
  const [taxPercentage, setTaxPercentage] = useState("0");
  const [bookingDate, setBookingDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [allotId, setAllotId] = useState("ALT-5239");
  const [hsCode, setHsCode] = useState("");
  const [variety, setVariety] = useState("");
  const [qualityDetails, setQualityDetails] = useState("");
  const [qualityReportRef, setQualityReportRef] = useState("Passed");
  const [priceType, setPriceType] = useState("Price / Kg");
  const [divideValue, setDivideValue] = useState("1");
  const [selectedDestinationRoute, setSelectedDestinationRoute] = useState("");

  // Smart Filter Bar & Registry States matching reference design
  const [registryFilter, setRegistryFilter] = useState<string>("all");
  const [selectedCountryReportId, setSelectedCountryReportId] = useState<string>("");
  const [showDatePicker, setShowDatePicker] = useState<boolean>(false);
  const [dateFilter, setDateFilter] = useState<string>("");
  const [pageSize, setPageSize] = useState<number>(10);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [selectedRowIds, setSelectedRowIds] = useState<Set<string>>(new Set());
  const [moreFiltersOpen, setMoreFiltersOpen] = useState<boolean>(false);
  const [showColumnPicker, setShowColumnPicker] = useState<boolean>(false);
  const [visibleColumns, setVisibleColumns] = useState<Record<string, boolean>>({
    billNo: true,
    date: true,
    supplier: true,
    goods: true,
    brand: true,
    qty: true,
    unit: true,
    grossWt: true,
    netWt: true,
    rate: true,
    amount: true,
    status: true,
  });

  // Close floating popovers when clicking outside
  useEffect(() => {
    const handleOutsideClick = () => {
      setActiveStatusDropdownId(null);
      setShowDatePicker(false);
      setShowColumnPicker(false);
    };
    if (typeof window !== "undefined") {
      window.addEventListener("click", handleOutsideClick);
      return () => window.removeEventListener("click", handleOutsideClick);
    }
  }, []);

  // Closing the form discards the unsaved goods list and charges, so a new bill never
  // starts with the previous bill's lines.
  useEffect(() => {
    if (!isFormOpen) {
      setDraftItems([]);
      setExtraCharges([]);
      setSavedRow(null);
      setLpReports(readReports({}));
      setLpCondition("Credit");
      setOriginalPayment(null);
      setEndorsementRef("");
      setEndorsedBy("");
      setLoadingRoute("");
      setPaymentMethod("");
      setPaidBy("");
      setCreditDays("");
      setAccountCompanies({});
      setVerifyConfirmed(false);
      setConfirmCondition("");
      setWizardNotice(null);
    }
  }, [isFormOpen]);
  const openNewPurchaseRef = useRef<(() => void) | null>(null);
  useEffect(() => {
    if (isFormOpen || !pendingNew) return;
    setPendingNew(false);
    openNewPurchaseRef.current?.();
  }, [isFormOpen, pendingNew]);

  // Resume a saved bill from a link (?edit=<bill id>). Only bills already in this user's scoped register open.
  const resumeAppliedRef = useRef(false);
  useEffect(() => {
    if (resumeAppliedRef.current || typeof window === "undefined" || purchases.length === 0) return;
    const editId = new URLSearchParams(window.location.search).get("edit");
    if (!editId) { resumeAppliedRef.current = true; return; }
    const row = purchases.find((p: any) => String(p.id) === editId);
    if (!row) return;
    resumeAppliedRef.current = true;
    loadRowIntoForm(row);
  }, [purchases]);

  // Sync initialGoodsList
  useEffect(() => {
    setGoodsList(initialGoodsList);
  }, [initialGoodsList]);

  // Auto-open creation form if 'create=true' search query parameter is present
  useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      if (params.get("create") === "true") {
        setEditingPurchaseId(null);
        setIsFormOpen(true);
        setCurrentStep(1);
      }
    }
  }, []);

  // Canonical helper to normalize country keys (prevents duplicate UAE vs United Arab Emirates)
  const normalizeCountryKey = (nameOrCode?: string | null): string => {
    const s = String(nameOrCode || "").toUpperCase().trim();
    if (s.includes("EMIRATES") || s.includes("UAE") || s === "AE" || s.includes("DUBAI")) return "uae";
    if (s.includes("PAKISTAN") || s === "PK" || s.includes("PAK")) return "pakistan";
    if (s.includes("AFGHANISTAN") || s === "AF" || s.includes("AFG")) return "afghanistan";
    if (s.includes("IRAN") || s === "IR") return "iran";
    if (s.includes("UZBEKISTAN") || s === "UZ") return "uzbekistan";
    if (s.includes("INDIA") || s === "IN") return "india";
    if (s.includes("OMAN") || s === "OM") return "oman";
    if (s.includes("CHINA") || s === "CN") return "china";
    if (s.includes("UNITED STATES") || s === "USA" || s === "US") return "usa";
    return s.toLowerCase();
  };

  // Derived Country options from canonical countries table (never branch names)
  // ONLY includes countries that are actually configured with country branches, city branches, or purchases
  const countryOptions = useMemo(() => {
    const options: Array<{ id: string; name: string; code: string; currency: string }> = [];
    const seenKeys = new Set<string>();

    // Sets of configured country identifiers (have branches or recorded transactions)
    const configuredCountryIds = new Set<string>();
    const configuredCountryNames = new Set<string>();

    countryBranches.forEach((b: any) => {
      const cId = b.countryId || b.country_id;
      if (cId) configuredCountryIds.add(String(cId));
      const cName = b.countryName || b.country_name;
      if (cName) configuredCountryNames.add(normalizeCountryKey(cName));
      if (b.name) configuredCountryNames.add(normalizeCountryKey(b.name));
    });

    cityBranches.forEach((cb: any) => {
      const cId = cb.countryId || cb.country_id;
      if (cId) configuredCountryIds.add(String(cId));
      const cName = cb.countryName || cb.country_name;
      if (cName) configuredCountryNames.add(normalizeCountryKey(cName));
    });

    purchases.forEach((p: any) => {
      const cId = p.country_id || p.countryId;
      if (cId) configuredCountryIds.add(String(cId));
      const cName = p.country_name || p.countryName;
      if (cName) configuredCountryNames.add(normalizeCountryKey(cName));
    });

    const isCountryConfigured = (id?: string | null, name?: string | null) => {
      if (id && configuredCountryIds.has(String(id))) return true;
      if (name && configuredCountryNames.has(normalizeCountryKey(name))) return true;
      return false;
    };

    if (countries && countries.length > 0) {
      countries.forEach((c: any) => {
        const key = normalizeCountryKey(c.name || c.iso2 || c.code);
        // Only include if configured with branches or transactions
        if (isCountryConfigured(c.id, c.name) && !seenKeys.has(key)) {
          seenKeys.add(key);
          options.push({
            id: String(c.id),
            name: c.name || key.toUpperCase(),
            code: c.currency_code || c.currency || c.iso2 || c.code || "USD",
            currency: c.currency_code || c.currency || "USD",
          });
        }
      });
    }

    // Also ensure any country represented in countryBranches is present even if omitted in countries table
    countryBranches.forEach((b: any) => {
      const bCountryId = String(b.countryId || b.country_id || "");
      const bCountryName = b.countryName || b.country_name || (b.name ? b.name.replace(/ Main Branch/i, "").trim() : "");
      const key = normalizeCountryKey(bCountryName || bCountryId);
      if (key && !seenKeys.has(key)) {
        seenKeys.add(key);
        options.push({
          id: bCountryId || key,
          name: bCountryName || key.toUpperCase(),
          code: b.currency || b.local_currency || "USD",
          currency: b.currency || b.local_currency || "USD",
        });
      }
    });

    // Fallback: If completely empty (e.g. brand new workspace with 0 branches)
    if (options.length === 0 && countries && countries.length > 0) {
      const first = countries[0];
      options.push({
        id: String(first.id),
        name: first.name || "Default Country",
        code: first.currency_code || first.currency || "USD",
        currency: first.currency_code || first.currency || "USD",
      });
    }

    return options;
  }, [countries, countryBranches, cityBranches, purchases]);

  const activeCountryObj = useMemo(() => {
    if (!selectedCountryId) return null;
    return countryOptions.find(c => String(c.id) === String(selectedCountryId)) || null;
  }, [selectedCountryId, countryOptions]);

  // Scoped Country Branches
  const filteredCountryBranches = useMemo(() => {
    if (!selectedCountryId) return countryBranches;
    const res = countryBranches.filter(b => String(b.countryId || b.country_id) === String(selectedCountryId));
    return res.length > 0 ? res : countryBranches;
  }, [countryBranches, selectedCountryId]);

  const activeBranch = useMemo(() => {
    // Keep the global Super Admin registry truly unfiltered. Falling back to
    // the first branch here made the summary cards display an arbitrary branch
    // even though the table contained all authorized records.
    if (isGlobalUser && !selectedCountryId && !selectedBranchId) return undefined;
    return countryBranches.find(b => b.id === selectedBranchId) || filteredCountryBranches[0] || countryBranches[0];
  }, [countryBranches, filteredCountryBranches, selectedBranchId, selectedCountryId, isGlobalUser]);

  // Country / city shown on the bill come from the confirmed scope, never from a fixed fallback
  // (a bill booked in Afghanistan must not print "UAE, Dubai").
  const scopeLabels = useMemo(() => {
    const cid = String(selectedCountryId || activeBranch?.countryId || activeBranch?.country_id || "");
    const country = countryOptions.find((c: any) => String(c.id) === cid);
    const city = cityBranches.find((c: any) => String(c.id) === String(selectedCityBranchId));
    return {
      country: String(activeBranch?.countryName || activeBranch?.country_name || country?.name || ""),
      city: String(city?.city_name || city?.cityName || city?.city || city?.name || activeBranch?.cityName || ""),
    };
  }, [selectedCountryId, selectedCityBranchId, activeBranch, countryOptions, cityBranches]);

  // Auto-lock purchase currency to branch / country currency
  useEffect(() => {
    const cName = String(activeBranch?.countryName || activeBranch?.country_name || scopeLabels.country || "").toUpperCase();
    let autoCurr = activeBranch?.currency || activeBranch?.countryCurrency || activeBranch?.country_currency;
    if (!autoCurr) {
      if (cName.includes("EMIRATES") || cName.includes("UAE") || cName.includes("DUBAI")) autoCurr = "AED";
      else if (cName.includes("PAKISTAN")) autoCurr = "PKR";
      else if (cName.includes("AFGHANISTAN")) autoCurr = "AFN";
      else if (cName.includes("IRAN")) autoCurr = "IRR";
      else if (cName.includes("CHINA")) autoCurr = "CNY";
      else if (cName.includes("INDIA")) autoCurr = "INR";
      else autoCurr = "AED";
    }
    if (autoCurr) {
      setPurchaseCurrency(autoCurr);
    }
  }, [activeBranch, selectedCountryId, scopeLabels.country]);

  const activeCityBranches = useMemo(() => {
    if (!selectedBranchId) return [];
    return cityBranches.filter(c => (c.countryBranchId === selectedBranchId || c.country_branch_id === selectedBranchId) && (c.isBusinessBranch ?? c.is_business_branch ?? true) !== false);
  }, [cityBranches, selectedBranchId]);

  // Scope modal-local filtered lists (independent of global selectedCountryId / selectedBranchId)
  const scopeFilteredBranches = useMemo(() => {
    if (!scopeCountryId) return countryBranches;
    const res = countryBranches.filter(b => String(b.countryId || b.country_id) === String(scopeCountryId));
    return res.length > 0 ? res : countryBranches;
  }, [countryBranches, scopeCountryId]);

  const scopeCityBranches = useMemo(() => {
    if (!scopeBranchId) return [];
    // Local Purchase is a business transaction: shipping/clearing/agent branches are never offered.
    return cityBranches.filter(c => String(c.countryBranchId || c.country_branch_id) === String(scopeBranchId) && (c.isBusinessBranch ?? c.is_business_branch ?? true) !== false);
  }, [cityBranches, scopeBranchId]);

  // Default selection based on user scope
  useEffect(() => {
    // Super Admins start on the unfiltered registry so global reports and KPI
    // cards include every authorized country/branch. They can still choose a
    // specific hierarchy node from the shared dropdown when needed.
    if (isGlobalUser) {
      // Only on first load: a later re-run (session / branch list identity change) must not wipe
      // the scope the user just confirmed in the scope dialog, or the bill loses its branch.
      if (!globalScopeInitRef.current) {
        globalScopeInitRef.current = true;
        setSelectedCountryId("");
        setSelectedBranchId("");
        setSelectedCityBranchId("");
      }
      return;
    }
    // Registry starts with every server-authorized bill. Form defaults must
    // not silently turn a country-wide report into one branch/city report.
    if (!isFormOpen || selectedBranchId) return;
    if (countryBranches.length > 0) {
      const userBranch = session.countryBranchIds?.[0] || session.country_branch_ids?.[0];
      const userCityBranch = session.cityBranchIds?.[0] || session.city_branch_ids?.[0];
      const assignedCity = userCityBranch
        ? cityBranches.find(c => String(c.id) === String(userCityBranch))
        : null;
      const assignedCountryBranchId = assignedCity?.countryBranchId || assignedCity?.country_branch_id;
      const match = countryBranches.find(b => String(b.id) === String(userBranch || assignedCountryBranchId || "")) ||
        (session.countryIds?.length === 1
          ? countryBranches.find(b => String(b.countryId || b.country_id) === String(session.countryIds[0]))
          : null);
      // Never silently default to the first global branch: it can hide all of
      // the current user's purchases behind an unrelated branch filter.
      if (match) {
        setSelectedCountryId(match.countryId || match.country_id || "");
        setSelectedBranchId(match.id);
        if (assignedCity && String(assignedCountryBranchId) === String(match.id)) {
          setSelectedCityBranchId(String(assignedCity.id));
        }
      }
    }
  }, [countryBranches, cityBranches, session, isGlobalUser, isFormOpen, selectedBranchId]);

  useEffect(() => {
    if (!isFormOpen || (isGlobalUser && !selectedCountryId && !selectedBranchId)) return;
    if (filteredCountryBranches.length > 0 && !filteredCountryBranches.some(b => b.id === selectedBranchId)) {
      setSelectedBranchId(filteredCountryBranches[0].id);
    }
  }, [filteredCountryBranches, selectedBranchId, selectedCountryId, isGlobalUser, isFormOpen]);

  useEffect(() => {
    if (!isFormOpen) return;
    if (isGlobalUser && !selectedBranchId) {
      setSelectedCityBranchId("");
      return;
    }
    if (activeCityBranches.length > 0) {
      // Don't clobber an already-valid city branch — e.g. one the scope modal's
      // "Confirm Scope" or "Edit Draft" just set explicitly. Without this guard,
      // this default-selection effect re-fires on every selectedBranchId change
      // (it runs in the same tick as Confirm Scope's setSelectedBranchId) and
      // silently overwrote the deliberate choice with activeCityBranches[0],
      // which was a non-business branch — the submit payload then carried the
      // wrong city_branch_id and every "Book & Accept Bill" 403'd with
      // NON_BUSINESS_BRANCH regardless of what the user actually picked.
      if (selectedCityBranchId && activeCityBranches.some(c => c.id === selectedCityBranchId)) {
        return;
      }
      const userCityBranch = session.cityBranchIds?.[0] || session.city_branch_ids?.[0];
      if (userCityBranch && activeCityBranches.some(c => c.id === userCityBranch)) {
        setSelectedCityBranchId(userCityBranch);
      } else {
        setSelectedCityBranchId(activeCityBranches[0].id);
      }
    } else {
      setSelectedCityBranchId("");
    }
  }, [activeCityBranches, session, selectedBranchId, isGlobalUser, selectedCityBranchId, isFormOpen]);

  // Origin Country
  const selectedOriginCountryName = useMemo(() => {
    if (originCountryId === "custom") return customOriginCountryName || "Custom";
    if (!originCountryId) return "Local";
    const found = countries.find(c => c.id === originCountryId);
    return found?.name || "Local";
  }, [originCountryId, customOriginCountryName, countries]);

  const localCurrency = useMemo(() => {
    const cName = (activeBranch?.countryName || activeBranch?.country_name || scopeLabels.country || "").toUpperCase();
    if (cName.includes("UNITED ARAB") || cName === "UAE") return "AED";
    if (cName.includes("AFGHANISTAN") || cName === "AF") return "AFN";
    if (cName.includes("INDIA") || cName === "IN") return "INR";
    if (cName.includes("IRAN") || cName === "IR") return "IRR";
    if (cName.includes("PAKISTAN") || cName === "PK") return "PKR";
    return activeBranch?.localCurrency || activeBranch?.local_currency || activeBranch?.currency || "PKR";
  }, [activeBranch, scopeLabels.country]);

  useEffect(() => {
    // Don't override a currency the user actually chose. "Edit Draft" restores
    // the saved row's real purchase_currency in the same click that also sets
    // editingPurchaseId and (often) a different selectedBranchId — which
    // recomputes localCurrency and, without this guard, silently clobbered the
    // restored currency back to the branch's default local currency on reopen.
    if (editingPurchaseId) return;
    if (localCurrency) {
      setPurchaseCurrency(localCurrency);
    }
  }, [localCurrency, editingPurchaseId]);

  useEffect(() => {
    if (divideUnit === "50_kg") setDivideKgs("50");
    else if (divideUnit === "ton_1000" || divideUnit === "1000_ton") setDivideKgs("1000");
    else if (divideUnit === "maund_40" || divideUnit === "40_maund") setDivideKgs("40");
  }, [divideUnit]);



  // Load accounting ledger accounts
  const loadAccounts = async () => {
    if (!selectedBranchId) return;
    setLoadingAccounts(true);
    try {
      const params = new URLSearchParams();
      params.set("countryBranchId", selectedBranchId);
      if (selectedCityBranchId) {
        params.set("cityBranchId", selectedCityBranchId);
      }
      params.set("limit", "1000");
      const res = await fetch(`/api/erp/accounting/accounts?${params.toString()}`);
      const json = await res.json();
      const loadedAccounts = json.data?.accounts || json.accounts || [];
      const strictlyScoped = loadedAccounts.filter((acc: any) => {
        if (acc.country_branch_id || acc.countryBranchId) {
          return (acc.country_branch_id === selectedBranchId || acc.countryBranchId === selectedBranchId);
        }
        return true;
      });
      setAccountsList(strictlyScoped);
    } catch (err) {
      console.error("Failed to load accounts:", err);
    } finally {
      setLoadingAccounts(false);
    }
  };

  useEffect(() => {
    if (selectedBranchId) {
      void loadAccounts();
    }
  }, [selectedBranchId, selectedCityBranchId]);

  const accountOptions: SearchSelectOption[] = useMemo(() => {
    return (accountsList || []).map((acc: any) => ({
      value: acc.code,
      label: `${acc.code} - ${acc.name} (${acc.currency || ""})`,
      primaryText: acc.name,
      code: acc.code,
      companyName: acc.company_name || acc.companyName || undefined,
      category: acc.category || acc.operational_domain || "General Ledger Account",
      phone: acc.customers?.mobile || acc.phone || undefined,
      email: acc.customers?.email || acc.email || undefined,
      address: acc.address || undefined,
      city: acc.city_name || acc.cityName || undefined,
      country: acc.country_name || acc.countryName || undefined,
      status: acc.status === "inactive" ? "Inactive" : "Active",
      isAccountCard: true,
      keywords: [acc.name, acc.code, acc.currency, acc.category, acc.city_name, acc.country_name].filter(Boolean).join(" ")
    }));
  }, [accountsList]);

  const selectedPurchaseAccount = useMemo(() => {
    return accountsList.find(acc => acc.code === purchaseAccountNo);
  }, [accountsList, purchaseAccountNo]);

  const selectedSalesAccount = useMemo(() => {
    return accountsList.find(acc => acc.code === salesAccountNo);
  }, [accountsList, salesAccountNo]);

  const selectedPaymentAccount = useMemo(() => {
    return accountsList.find(acc => acc.code === paymentAccountNo);
  }, [accountsList, paymentAccountNo]);

  const selectedBrokerAccount = useMemo(() => {
    return accountsList.find(acc => acc.code === brokerAccountNo);
  }, [accountsList, brokerAccountNo]);

  // A bill serial is issued by the server when the draft is accepted. Never
  // display a random client-side placeholder that could be mistaken for a
  // persisted voucher number.
  const [serialNo] = useState<string>("PENDING");

  // Load registry logs
  const loadHistory = async () => {
    const requestId = ++historyRequestRef.current;
    setLoadingHistory(true);
    setHistoryLoadError(null);
    try {
      let query = "/api/erp/purchases/local-purchase";
      const params = new URLSearchParams();
      // For Super Admin in global overview mode, do not restrict the query so summary cards retain all countries
      if (!isGlobalUser || viewScopeMode === "single_country") {
        if (selectedCountryId) params.append("countryId", selectedCountryId);
        if (selectedBranchId) params.append("countryBranchId", selectedBranchId);
        if (selectedCityBranchId) params.append("cityBranchId", selectedCityBranchId);
      }
      if (params.toString()) query += `?${params.toString()}`;

      const res = await fetch(query, { cache: "no-store" });
      const payload = await res.json();
      if (!res.ok || !payload.ok || !Array.isArray(payload.data?.purchases)) {
        throw new Error(payload.error?.message || payload.message || `Local Purchase API failed (${res.status})`);
      }
      if (requestId === historyRequestRef.current) setPurchases(payload.data.purchases);
    } catch (err) {
      if (requestId !== historyRequestRef.current) return;
      console.error("Failed to load local purchases:", err);
      setHistoryLoadError(err instanceof Error ? err.message : t(lang, "purchase.pmw_err_load_failed", "Purchase records could not be loaded."));
      setPurchases([]);
    } finally {
      if (requestId === historyRequestRef.current) setLoadingHistory(false);
    }
  };

  useEffect(() => {
    void loadHistory();
  }, [viewScopeMode, isGlobalUser ? "" : selectedCountryId, selectedBranchId, selectedCityBranchId]);

  const selectedGood = useMemo(() => {
    return goodsList.find(g => g.id === goodsId);
  }, [goodsList, goodsId]);

  useEffect(() => {
    if (selectedGood) {
      const gChs = selectedGood.chassisCode || selectedGood.chs_code || selectedGood.code || "";
      const gBrand = selectedGood.brand || "";
      const gSize = selectedGood.size || "";
      if (gChs) setChassisCode(gChs);
      if (gBrand) setBrand(gBrand);
      if (gSize) setSize(gSize);
    }
  }, [selectedGood]);

  const goodsOptions = useMemo(() => {
    return goodsList.map(g => ({
      id: g.id,
      name: g.goodsName || g.goods_name,
      chsCode: g.chsCode || g.chs_code || ""
    }));
  }, [goodsList]);

  const brandOptions = useMemo(() => {
    const variations = selectedGood?.variations || selectedGood?.goods_variations || [];
    const unique = [...new Set<string>(variations.map((v: any) => String(v.brand || "").trim().toUpperCase()).filter(Boolean))];
    return unique.map(b => ({ id: b, name: b }));
  }, [selectedGood]);

  const sizeOptions = useMemo(() => {
    const variations = selectedGood?.variations || selectedGood?.goods_variations || [];
    const unique = [...new Set<string>(variations.map((v: any) => String(v.size || "").trim().toUpperCase()).filter(Boolean))];
    return unique.map(s => ({ id: s, name: s }));
  }, [selectedGood]);

  // Master create/update handlers...
  async function handleCreateGoodsMaster(e: React.FormEvent) {
    e.preventDefault();
    if (!newGoodsNameInput.trim()) return;
    setSubmittingNewGoods(true);
    try {
      const name = newGoodsNameInput.trim().toUpperCase();
      const code = newChsCodeInput.trim();
      const res = await fetch("/api/erp/goods", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ goodsName: name, chsCode: code })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error?.message || "Failed to create Goods.");
      const newGoods = { id: data.data?.goodsId || data.goodsId, goodsName: name, chsCode: code, variations: [] };
      setGoodsList(prev => [...prev, newGoods]);
      setGoodsId(newGoods.id);
      setIsAddingGoodsModal(false);
      setNewGoodsNameInput("");
      setNewChsCodeInput("");
    } catch (err: any) {
      alert(err.message || "Error creating goods.");
    } finally {
      setSubmittingNewGoods(false);
    }
  }

  async function handleEditGoodsMaster(e: React.FormEvent) {
    e.preventDefault();
    if (!editGoodsTarget || !editGoodsNameInput.trim()) return;
    setSubmittingEditGoods(true);
    try {
      const payload = { goodsName: editGoodsNameInput.trim().toUpperCase(), chsCode: editChsCodeInput.trim() };
      const res = await fetch(`/api/erp/goods/${editGoodsTarget.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error?.message || "Failed to update Goods.");
      setGoodsList(prev => prev.map(g => g.id === editGoodsTarget.id ? { ...g, ...payload } : g));
      setIsEditingGoodsModal(false);
      setEditGoodsTarget(null);
    } catch (err: any) {
      alert(err.message || "Error updating goods.");
    } finally {
      setSubmittingEditGoods(false);
    }
  }

  async function handleCreateBrandVariation(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedGood || !newBrandInput.trim()) return;
    setSubmittingNewBrand(true);
    try {
      const brandName = newBrandInput.trim().toUpperCase();
      const res = await fetch("/api/erp/goods/variations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ goodsId: selectedGood.id, brand: brandName, size: "STANDARD" })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error?.message || "Failed to add Brand.");
      setGoodsList(prev => prev.map(g => g.id === selectedGood.id ? { ...g, variations: [...(g.variations || []), { brand: brandName, size: "STANDARD" }] } : g));
      setBrand(brandName);
      setIsAddingBrandModal(false);
      setNewBrandInput("");
    } catch (err: any) {
      alert(err.message || "Error adding brand.");
    } finally {
      setSubmittingNewBrand(false);
    }
  }

  async function handleEditBrandVariation(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedGood || !editGoodsTarget || !editBrandInput.trim()) return;
    setSubmittingEditBrand(true);
    try {
      const res = await fetch(`/api/erp/goods/variations/${editGoodsTarget.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ goodsId: selectedGood.id, brand: editBrandInput.trim().toUpperCase() })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error?.message || "Failed to edit Brand.");
      setGoodsList(prev => prev.map(g => g.id === selectedGood.id ? { ...g, variations: (g.variations || []).map((v: any) => v.id === editGoodsTarget.id ? { ...v, brand: editBrandInput.trim().toUpperCase() } : v) } : g));
      setBrand(editBrandInput.trim().toUpperCase());
      setIsEditingBrandModal(false);
    } catch (err: any) {
      alert(err.message || "Error updating brand.");
    } finally {
      setSubmittingEditBrand(false);
    }
  }

  async function handleCreateSizeVariation(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedGood || !newSizeInput.trim()) return;
    setSubmittingNewSize(true);
    try {
      const sizeName = newSizeInput.trim().toUpperCase();
      const res = await fetch("/api/erp/goods/variations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ goodsId: selectedGood.id, brand: brand || "STANDARD", size: sizeName })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error?.message || "Failed to add Size.");
      setGoodsList(prev => prev.map(g => g.id === selectedGood.id ? { ...g, variations: [...(g.variations || []), { brand: brand || "STANDARD", size: sizeName }] } : g));
      setSize(sizeName);
      setIsAddingSizeModal(false);
      setNewSizeInput("");
    } catch (err: any) {
      alert(err.message || "Error adding size.");
    } finally {
      setSubmittingNewSize(false);
    }
  }

  async function handleEditSizeVariation(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedGood || !editGoodsTarget || !editSizeInput.trim()) return;
    setSubmittingEditSize(true);
    try {
      const res = await fetch(`/api/erp/goods/variations/${editGoodsTarget.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ goodsId: selectedGood.id, size: editSizeInput.trim().toUpperCase() })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error?.message || "Failed to edit Size.");
      setGoodsList(prev => prev.map(g => g.id === selectedGood.id ? { ...g, variations: (g.variations || []).map((v: any) => v.id === editGoodsTarget.id ? { ...v, size: editSizeInput.trim().toUpperCase() } : v) } : g));
      setSize(editSizeInput.trim().toUpperCase());
      setIsEditingSizeModal(false);
    } catch (err: any) {
      alert(err.message || "Error updating size.");
    } finally {
      setSubmittingEditSize(false);
    }
  }

  // Weight & Pricing Calculations
  const calculatedGrossWeight = useMemo(() => {
    const qty = Number(quantityCount || 0);
    const weight = Number(weightPerPkg || divideKgs || 50);
    return qty * weight;
  }, [quantityCount, weightPerPkg, divideKgs]);

  const totalGrossWeight = useMemo(() => {
    if (manualGrossWeight !== "") return Number(manualGrossWeight);
    return calculatedGrossWeight;
  }, [manualGrossWeight, calculatedGrossWeight]);

  const totalEmptyKgs = useMemo(() => {
    const qty = Number(quantityCount || 0);
    const emptyPerPkg = Number(emptyKgs || 0);
    return qty * emptyPerPkg;
  }, [quantityCount, emptyKgs]);

  const netWeight = useMemo(() => {
    return Math.max(0, totalGrossWeight - totalEmptyKgs);
  }, [totalGrossWeight, totalEmptyKgs]);

  const numbers = useMemo(() => {
    const divisor = Number(divideKgs || 0);
    if (divisor <= 0) return 0;
    return netWeight / divisor;
  }, [netWeight, divideKgs]);

  const purchaseCost = useMemo(() => {
    const rate = Number(purchaseRate || 0);
    if (rateType === "Per KG Weight" || rateType === "per_kg") return netWeight * rate;
    return numbers * rate;
  }, [netWeight, numbers, rateType, purchaseRate]);

  const taxAmount = useMemo(() => {
    if (applyTax !== "Yes") return 0;
    const pct = Number(taxPercentage || 0);
    return (purchaseCost * pct) / 100;
  }, [applyTax, taxPercentage, purchaseCost]);

  const finalCost = useMemo(() => {
    return purchaseCost + taxAmount;
  }, [purchaseCost, taxAmount]);

  const combinedBillCost = useMemo(() => {
    // The committed goods lines are the single source of truth for every total, table,
    // report and voucher. The live (not yet added) form never leaks into a total.
    return draftItems.reduce((acc, item) => acc + (item.finalCost || 0), 0);
  }, [draftItems]);

  // "+ Add Charge" rows are informational: they are shown on the report and voucher, never
  // posted to the ledger on their own. A charge ticked "allocate" is only DISPLAYED as part
  // of the landed cost (pro-rata by net weight); it never changes the posted bill amount.
  const chargesTotal = extraCharges.reduce((a, c) => a + (Number(c.amount) || 0), 0);
  const allocatedChargesTotal = extraCharges.filter(c => c.allocate).reduce((a, c) => a + (Number(c.amount) || 0), 0);
  const grandTotalWithCharges = combinedBillCost + chargesTotal;
  const landedLines = useMemo(() => {
    const totalNet = draftItems.reduce((a, i) => a + Number(i.netWeight || 0), 0);
    return draftItems.map(i => {
      const share = totalNet > 0 ? Number(i.netWeight || 0) / totalNet : (draftItems.length ? 1 / draftItems.length : 0);
      const base = Number(i.finalCost || 0);
      const alloc = allocatedChargesTotal * share;
      return { item: i, base, alloc, landed: base + alloc };
    });
  }, [draftItems, allocatedChargesTotal]);
  const fmtMoney = (n: number) => n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  // Final Amount (AED) — combinedBillCost converted at the booking-level exchange
  // rate. Same purchaseCurrency for the whole booking (no per-line rate).
  const finalAmountAed = useMemo(() => {
    return combinedBillCost * (Number(exchangeRateToAed) || 1);
  }, [combinedBillCost, exchangeRateToAed]);

  // Step 2 Settlement & Logistics calculations
  const calculatedAdvanceAmount = useMemo(() => {
    if (manualAdvanceAmount !== "") return Number(manualAdvanceAmount);
    const pct = Number(advancePercentage || 0);
    return (combinedBillCost * pct) / 100;
  }, [combinedBillCost, advancePercentage, manualAdvanceAmount]);

  const remainingBalance = useMemo(() => {
    return Math.max(0, combinedBillCost - calculatedAdvanceAmount);
  }, [combinedBillCost, calculatedAdvanceAmount]);

  // The "custom product" sentinel is always the lowercase "custom". The goods selector,
  // the validators and the line builder all go through this one helper so a stale
  // "CUSTOM" can never leak into a goods id or name.
  const isCustomGoods = (id: string) => String(id || "").toLowerCase() === "custom";

  // Clears every per-item input so nothing from the previous goods leaks into the next line.
  function resetItemFields() {
    setHsCode("");
    setChassisCode("");
    setLotNo("");
    setBrand("");
    setCustomBrand("");
    setSize("");
    setCustomSize("");
    setVariety("");
    setQualityDetails("");
    setQuantityCount("");
    setWeightPerPkg("");
    setManualGrossWeight("");
    setEmptyKgs("");
    setPurchaseRate("");
    setQualityReportRef("Passed");
    setApplyTax("No");
    setTaxPercentage("0");
  }

  // Loads a saved purchase row (snake_case from the API or camelCase) into the form. The goods
  // lines come from the saved line_items; an older single-row bill gets one synthesized line
  // from its header columns, so a reopened bill always shows the same goods it was saved with.
  function loadRowIntoForm(row: any) {
    if (!row) return;
    const g = (a: string, b: string, d: any = "") => row[a] ?? row[b] ?? d;
    setEditingPurchaseId(row.id || null);
    let lines: any[] = Array.isArray(row.line_items) ? row.line_items : Array.isArray(row.lineItems) ? row.lineItems : [];
    if (lines.length === 0 && (g("goods_name", "goodsName") || Number(g("quantity_kgs", "quantityKgs", 0)) > 0)) {
      const qty = Number(g("numbers", "numbers", 0)) || Number(g("quantity_kgs", "quantityKgs", 0));
      lines = [{
        id: `draft-legacy-${row.id}`,
        goodsId: g("goods_id", "goodsId", null),
        goodsName: g("goods_name", "goodsName"),
        hsCode: g("hs_code", "hsCode"),
        brand: g("brand", "brand", "-") || "-",
        size: g("size", "size", "-") || "-",
        lotNo: g("lot_no", "lotNo"),
        chassisCode: g("chassis_code", "chassisCode"),
        variety: g("variety", "variety", "-") || "-",
        qualityDetails: g("quality_details", "qualityDetails", "-") || "-",
        quantityName: g("quantity_name", "quantityName", "Bags"),
        quantityCount: qty,
        quantityKgs: qty,
        numbers: qty,
        oneQtyKg: Number(g("one_qty_kg", "oneQtyKg", 0)),
        weightPerPkg: Number(g("one_qty_kg", "oneQtyKg", 0)),
        emptyKgs: Number(g("empty_kgs", "emptyKgs", 0)),
        totalGrossWeight: Number(g("total_gross_weight", "totalGrossWeight", 0)),
        netWeight: Number(g("net_weight", "netWeight", 0)),
        divideType: g("divide_type", "divideType", "Divide / Kg"),
        divideKgs: Number(g("divide_kgs", "divideKgs", 1)) || 1,
        priceType: "Price / Kg",
        rateType: g("rate_type", "rateType", "per_kg"),
        purchaseRate: Number(g("purchase_rate", "purchaseRate", 0)),
        currency: g("purchase_currency", "purchaseCurrency", purchaseCurrency),
        exchangeRate: 1,
        amount: Number(g("purchase_cost", "purchaseCost", 0)),
        purchaseCost: Number(g("purchase_cost", "purchaseCost", 0)),
        applyTax: g("apply_tax", "applyTax", "No"),
        taxType: g("tax_type", "taxType", "No Tax"),
        taxPercentage: Number(g("tax_percentage", "taxPercentage", 0)),
        taxAmount: Number(g("tax_amount", "taxAmount", 0)),
        finalCost: Number(g("final_cost", "finalCost", 0)),
        finalAed: Number(g("final_cost", "finalCost", 0)),
        qualityReportRef: g("quality_report_ref", "qualityReportRef", "Passed"),
        origin: "—",
      }];
    }
    setDraftItems(lines);
    const ch = Array.isArray(row.extra_charges) ? row.extra_charges : Array.isArray(row.extraCharges) ? row.extraCharges : [];
    setExtraCharges(ch.map((c: any, i: number) => ({
      id: String(c.id || `chg-${i}`),
      label: String(c.label || ""),
      amount: String(c.amount ?? ""),
      allocate: Boolean(c.allocate),
    })));
    // The goods form itself starts empty: the goods live in the committed list above it.
    setGoodsId("");
    setCustomGoodsName("");
    resetItemFields();
    const ld = (row.loading_details && typeof row.loading_details === "object") ? row.loading_details : (row.loadingDetails || {});
    setSupplierName(g("supplier_name", "supplierName"));
    setSupplierPersonId(g("supplier_person_id", "supplierPersonId"));
    setPurchaseAccountNo(g("purchase_account_no", "purchaseAccountNo"));
    setSalesAccountNo(g("sales_account_no", "salesAccountNo"));
    setBrokerAccountNo(g("broker_account_no", "brokerAccountNo"));
    setContractNo(g("contract_no", "contractNo"));
    {
      const storedMode = String(g("payment_mode", "paymentMode", "") || "");
      const cls = conditionFromStored(storedMode);
      setLpCondition(cls.condition);
      setOriginalPayment(storedMode ? { text: storedMode, ...cls } : null);
      const parsed = parseStoredPaymentMode(storedMode);
      if (parsed.creditDueDate) setCreditDueDate(parsed.creditDueDate);
      if (parsed.advancePercent) setAdvancePercentage(parsed.advancePercent);
      if (parsed.advanceDate) setAdvancePaymentDate(parsed.advanceDate);
      if (parsed.remainingDate) setRemainingDueDate(parsed.remainingDate);
      if (parsed.finalDate) setCashPaymentDate(parsed.finalDate);
      if (parsed.finalInstrument) setCashPaymentType(parsed.finalInstrument);
      setEndorsementRef(parsed.endorsementRef || "");
      setEndorsedBy(parsed.endorsedBy || "");
      const storedAdvance = Number(g("advance_amount", "advanceAmount", 0)) || 0;
      setManualAdvanceAmount(storedAdvance > 0 && (cls.condition === "Advance" || cls.condition === "Endorsed") ? String(storedAdvance) : "");
    }
    const sm = g("shipping_mode", "shippingMode", ld.shippingMode || "Loading");
    setShippingMode(sm);
    setShipmentType(ld.shipmentType || SHIPPING_MODE_TO_SHIPMENT_TYPE[sm] || "Loading by Truck");
    setOriginCountryId(g("origin_country_id", "originCountryId"));
    setAdvancePercentage(String(g("advance_percentage", "advancePercentage", "20")));
    setWarehouseName(g("warehouse_name", "warehouseName", ld.warehouseName || ""));
    setSelectedWarehouseId(g("warehouse_id", "warehouseId"));
    setWarehouseAccountNo(g("purchase_account_no", "purchaseAccountNo"));
    setWarehousePlotNo(g("warehouse_plot_no", "warehousePlotNo", ld.warehousePlotNo || ""));
    // Date inputs need YYYY-MM-DD; the API returns timestamps for date columns.
    const dateOnly = (v: unknown) => String(v || "").slice(0, 10);
    setTransferDate(dateOnly(g("transfer_date", "transferDate", new Date().toISOString().slice(0, 10))));
    setLoadingDate(dateOnly(g("loading_date", "loadingDate", ld.loadingDate || new Date().toISOString().slice(0, 10))));
    setTruckNo(g("truck_no", "truckNo", ld.truckNo || ""));
    setDriverName(g("driver_name", "driverName", ld.driverName || ""));
    setLoadingRoute(String(ld.route || ""));
    setLpReports(readReports(ld));
    {
      // Payment plan saved by the new design; an older Final bill shows its stored payment type as the method.
      const plan = (ld && typeof ld.paymentPlan === "object" && ld.paymentPlan) ? ld.paymentPlan : {};
      const stored = String(g("payment_mode", "paymentMode", "") || "");
      const isFinal = conditionFromStored(stored).condition === "Final";
      const inst = String(parseStoredPaymentMode(stored).finalInstrument || "");
      const fromInst = inst === "Cash" ? ["Cash", ""] : inst === "Hawala" ? ["Hawala", ""] : inst === "Cheque" ? ["Bank", "Cheque"] : /bank/i.test(inst) ? ["Bank", "Bank Transfer"] : ["", ""];
      setPaymentMethod(String(plan.method || (isFinal ? fromInst[0] : "")));
      setPaidBy(String(plan.paidBy || (isFinal ? fromInst[1] : "")));
      setCreditDays(plan.creditDays ? String(plan.creditDays) : "");
      setAccountCompanies(ld && typeof ld.accountCompanies === "object" && ld.accountCompanies ? ld.accountCompanies : {});
    }
    setSavedRow(row);
    setCorrectingId(null);
    setVerifyConfirmed(false);
    setConfirmCondition("");
    setWizardNotice(null);
    setRemarks(row.remarks || "");
    setPurchaseCurrency(g("purchase_currency", "purchaseCurrency", "USD"));
    setExchangeRateToAed(String(g("exchange_rate", "exchangeRate", "1")));
    if (row.country_branch_id || row.countryBranchId) setSelectedBranchId(row.country_branch_id || row.countryBranchId);
    if (row.city_branch_id || row.cityBranchId) setSelectedCityBranchId(row.city_branch_id || row.cityBranchId);
    setIsFormOpen(true);
    // a posted bill opens on Step 5 (its posting references and next actions)
    setCurrentStep(postingStage(row) === "posted" ? 5 : 1);
  }

  function startCorrection(row: any) {
    loadRowIntoForm(row);
    setCorrectingId(row.id);
    setCorrectionReason("");
    setCurrentStep(1);
  }

  function lineKey(item: { goodsId?: string | null; goodsName?: string; brand?: string; size?: string; lotNo?: string }) {
    return [
      item.goodsId || String(item.goodsName || "").trim().toLowerCase(),
      String(item.brand || "-").trim().toLowerCase(),
      String(item.size || "-").trim().toLowerCase(),
      String(item.lotNo || "").trim().toLowerCase(),
    ].join("|");
  }

  // Builds the line from the live form and appends it to the committed list. Returns the
  // NEW committed list (so callers can use it synchronously), or null when the line is
  // incomplete / rejected. A line whose Goods ID + variant (brand/size) + lot already
  // exists is merged into that line when rate and package weight match, else rejected.
  function addLineItem(): any[] | null {
    const custom = isCustomGoods(goodsId);
    const selectedGoodsName = custom
      ? customGoodsName.trim()
      : (selectedGood ? (selectedGood.goodsName || selectedGood.goods_name || "") : "");

    if (!selectedGoodsName) {
      alert(t(lang, "lp.err_select_goods", "Please select or enter a Goods Name."));
      return null;
    }

    const qtyNo = Number(quantityCount || 0);
    if (qtyNo <= 0) {
      alert(t(lang, "lp.err_valid_qty", "Please enter a valid packages count."));
      return null;
    }

    const oneKgVal = Number(weightPerPkg || divideKgs || 0);
    const emptyKgVal = Number(emptyKgs || 0);
    const grossKg = qtyNo * oneKgVal;
    const packagingKg = qtyNo * emptyKgVal;
    const calculatedNet = Math.max(grossKg - packagingKg, 0);
    const netKg = calculatedNet > 0 ? calculatedNet : grossKg;
    const rateVal = Number(purchaseRate || 0);

    const isPerUnit = priceType === "Price / Box" || priceType === "Price / Bag" || priceType === "Price / Unit" || rateType === "Per Bag / Package";
    const calcAmount = isPerUnit ? qtyNo * rateVal : (netKg > 0 ? netKg * rateVal : grossKg * rateVal);

    // Per-entry tax calculation
    const itemHasTax = applyTax === "Yes";
    const itemTaxPct = itemHasTax ? Number(taxPercentage || 0) : 0;
    const itemTaxAmount = itemHasTax ? (calcAmount * itemTaxPct) / 100 : 0;
    const itemFinalAmount = calcAmount + itemTaxAmount;

    const itemObj = {
      id: `draft-${Date.now()}-${Math.random()}`,
      goodsId: custom ? null : (goodsId || null),
      goodsName: selectedGoodsName,
      hsCode: hsCode || (selectedGood?.hs_code || selectedGood?.hsCode || ""),
      allotId: allotId || "ALT-5239",
      brand: brand === "custom" ? customBrand.trim() : (brand || "-"),
      size: size === "custom" ? customSize.trim() : (size || "-"),
      lotNo: lotNo.trim(),
      chassisCode: chassisCode.trim(),
      variety: variety || "-",
      qualityDetails: qualityDetails || "-",
      quantityName: quantityName === "Custom" ? (customQuantityName.trim() || "Box") : (quantityName || "Box"),
      quantityCount: qtyNo,
      quantityKgs: qtyNo,
      oneQtyKg: oneKgVal,
      weightPerPkg: oneKgVal,
      emptyKgs: emptyKgVal,
      totalGrossWeight: grossKg,
      netWeight: netKg,
      divideType: divideType || "Divide / Kg",
      divideKgs: Number(divideValue) || Number(divideKgs) || 1,
      numbers: qtyNo,
      priceType: priceType || "Price / Kg",
      rateType: isPerUnit ? "per_bag" : "per_kg",
      purchaseRate: rateVal,
      currency: purchaseCurrency,
      exchangeRate: 1,
      amount: calcAmount,
      finalAed: itemFinalAmount,
      qualityReportRef: qualityReportRef || "Passed",
      origin: selectedOriginCountryName || "—",
      purchaseCost: calcAmount,
      applyTax: itemHasTax ? "Yes" : "No",
      taxType: itemHasTax ? (taxType || "VAT") : "No Tax",
      taxPercentage: itemTaxPct,
      taxAmount: itemTaxAmount,
      finalCost: itemFinalAmount
    };

    const existingIdx = draftItems.findIndex(d => lineKey(d) === lineKey(itemObj));
    let next: any[];
    if (existingIdx >= 0) {
      const ex = draftItems[existingIdx];
      if (Number(ex.purchaseRate) !== rateVal || Number(ex.weightPerPkg) !== oneKgVal || Number(ex.emptyKgs) !== emptyKgVal) {
        alert(t(lang, "lp.err_duplicate_line", "This Goods + Size/Brand + Lot is already in the list with a different rate or package weight. Edit that line or use a different lot number."));
        return null;
      }
      if (!window.confirm(t(lang, "lp.confirm_merge_line", "This Goods + Size/Brand + Lot is already in the list. Merge the quantities into that line?"))) {
        return null;
      }
      const mQty = Number(ex.quantityCount) + qtyNo;
      next = draftItems.map((d, i) => i !== existingIdx ? d : {
        ...d,
        quantityCount: mQty, quantityKgs: mQty, numbers: mQty,
        totalGrossWeight: Number(d.totalGrossWeight) + grossKg,
        netWeight: Number(d.netWeight) + netKg,
        amount: Number(d.amount) + calcAmount,
        purchaseCost: Number(d.purchaseCost) + calcAmount,
        taxAmount: Number(d.taxAmount) + itemTaxAmount,
        finalCost: Number(d.finalCost) + itemFinalAmount,
        finalAed: Number(d.finalAed) + itemFinalAmount,
      });
    } else {
      next = [...draftItems, itemObj];
    }

    setDraftItems(next);
    setGoodsId("");
    setCustomGoodsName("");
    resetItemFields();
    return next;
  }

  function handleAddLineItem() {
    addLineItem();
  }

  // True when the live form holds a started-but-uncommitted line.
  function hasPendingLine(): boolean {
    return Boolean(goodsId) || Boolean(customGoodsName.trim()) || Number(quantityCount || 0) > 0;
  }

  // Returns the committed goods list to save/post. A valid pending line is committed first;
  // an incomplete pending line blocks the save so nothing is silently dropped or half-saved.
  function ensureLineItems(): any[] | null {
    if (hasPendingLine()) return addLineItem();
    if (draftItems.length === 0) {
      alert(t(lang, "lp.validation_goods_item", "Please select or enter at least one Goods Item before continuing."));
      return null;
    }
    return draftItems;
  }

  // Aggregates the committed lines into the header row the existing table stores, and
  // carries the full line list / charges / loading details alongside it.
  // The Step 3 payment form for the condition chosen in Step 1.
  function currentPaymentForm(): LpPaymentForm {
    return {
      condition: lpCondition,
      creditDueDate,
      advancePercent: advancePercentage,
      advanceAmount: manualAdvanceAmount,
      advanceDate: advancePaymentDate,
      remainingDate: remainingDueDate,
      finalInstrument: cashPaymentType,
      finalDate: cashPaymentDate,
      endorsementRef,
      endorsedBy,
    };
  }

  function buildPayload(items: any[], reportsOverride?: LpReports) {
    const resolvedShippingMode = shippingMode === "Custom" ? customShippingMode.trim() : shippingMode;
    const payForm = currentPaymentForm();
    const resolvedPaymentMode = resolveStoredPaymentMode(payForm, originalPayment);
    const first = items[0] || {};
    const uniq = (xs: string[]) => Array.from(new Set(xs.map(x => String(x || "").trim()).filter(x => x && x !== "-")));
    const sum = (k: string) => items.reduce((acc, i) => acc + (Number(i[k]) || 0), 0);
    const goodsFinal = sum("finalCost");
    const isAdvanceLike = lpCondition === "Advance" || lpCondition === "Endorsed";
    const advanceAmt = isAdvanceLike ? Math.min(advanceAmountOf(payForm, goodsFinal), goodsFinal) : 0;
    return {
      // Server resolves the branch legal company; never fall back to an arbitrary company.
      companyId: activeBranch?.companyId || activeBranch?.company_id || null,
      countryId: activeBranch?.countryId || activeBranch?.country_id,
      countryBranchId: selectedBranchId,
      cityBranchId: selectedCityBranchId || null,
      goodsId: first.goodsId || null,
      goodsName: items.map(i => i.goodsName).join(" + "),
      purchaseAccountNo: shipmentType === "Warehouse Transfer" ? (warehouseAccountNo || null) : (purchaseAccountNo || null),
      salesAccountNo: salesAccountNo || null,
      brokerAccountNo: brokerAccountNo || null,
      contractNo: contractNo.trim() || null,
      brand: uniq(items.map(i => i.brand)).join(" / ") || null,
      size: uniq(items.map(i => i.size)).join(" / ") || null,
      chassisCode: (first.chassisCode || "").trim() || null,
      lotNo: uniq(items.map(i => i.lotNo)).join(" / ") || null,
      supplierName: supplierName.trim(),
      supplierPersonId: supplierPersonId || null,
      paymentMode: resolvedPaymentMode,
      shippingMode: resolvedShippingMode,
      originCountryId: originCountryId === "custom" ? null : (originCountryId || null),
      originCountryName: selectedOriginCountryName,
      advancePercentage: isAdvanceLike ? Number(advancePercentage || 0) : 0,
      advanceAmount: advanceAmt,
      remainingBalance: isAdvanceLike ? Math.max(0, goodsFinal - advanceAmt) : 0,
      warehouseName: warehouseName.trim() || null,
      warehouseId: selectedWarehouseId && selectedWarehouseId.toLowerCase() !== "custom" ? selectedWarehouseId : null,
      warehousePlotNo: warehousePlotNo.trim() || null,
      transferDate: transferDate || null,
      loadingDate: loadingDate || null,
      truckNo: truckNo.trim() || null,
      driverName: driverName.trim() || null,
      remarks: remarks.trim() || null,
      quantityName: first.quantityName || (quantityName === "Custom" ? customQuantityName.trim() : quantityName) || "Bags",
      quantityKgs: sum("quantityKgs"),
      totalGrossWeight: sum("totalGrossWeight"),
      emptyKgs: sum("emptyKgs"),
      netWeight: sum("netWeight"),
      divideKgs: Number(first.divideKgs) || 0,
      numbers: sum("numbers"),
      rateType: first.rateType || "per_kg",
      purchaseRate: Number(first.purchaseRate) || 0,
      purchaseCurrency: purchaseCurrency,
      exchangeRate: Number(exchangeRateToAed) || 1,
      localCurrency: purchaseCurrency,
      purchaseCost: sum("purchaseCost"),
      applyTax: first.applyTax || "No",
      taxType: first.taxType || "VAT",
      taxPercentage: first.taxPercentage || 0,
      taxAmount: sum("taxAmount"),
      finalCost: goodsFinal,
      // Full detail persisted so a reopened record shows exactly what was entered.
      lineItems: items,
      extraCharges: extraCharges
        .filter(c => c.label.trim() || Number(c.amount) > 0)
        .map(c => ({ id: c.id, label: c.label.trim(), amount: Number(c.amount) || 0, allocate: Boolean(c.allocate) })),
      loadingDetails: {
        ...((savedRow?.loading_details && typeof savedRow.loading_details === "object") ? savedRow.loading_details : {}),
        shipmentType, shippingMode: resolvedShippingMode, truckNo: truckNo.trim(), driverName: driverName.trim(),
        loadingDate, warehouseName: warehouseName.trim(), warehousePlotNo: warehousePlotNo.trim(),
        route: loadingRoute.trim(),
        // Step 3 reports travel with the bill (read-only in Step 4 and after transfer).
        reports: reportsOverride ?? lpReports,
        // Payment plan and the companies chosen on the account cards: information only (no posting / routing change).
        paymentPlan: {
          method: paymentMethod || null,
          paidBy: paymentMethod === "Bank" ? (paidBy || null) : null,
          creditDays: lpCondition === "Credit" && Number(creditDays) > 0 ? Number(creditDays) : null,
        },
        accountCompanies,
      },
    };
  }

  async function handleSubmit(e: React.SyntheticEvent, options?: { draftOnly?: boolean }) {
    e.preventDefault();
    if (submitLockRef.current) return;
    if (correcting) { setCurrentStep(4); return; }
    const items = ensureLineItems();
    if (!items) return;

    submitLockRef.current = true;
    setSaving(true);
    try {
      const payload = buildPayload(items);

      // editingPurchaseId is set only via "Edit Draft" — update that SAME row
      // by id instead of POSTing, which would otherwise create a brand-new
      // duplicate purchase record and leave the original draft orphaned.
      const isEditingDraft = Boolean(editingPurchaseId);
      const res = await fetch(
        isEditingDraft ? `/api/erp/purchases/local-purchase/${editingPurchaseId}` : "/api/erp/purchases/local-purchase",
        {
          method: isEditingDraft ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload)
        }
      );
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error?.message || "Failed to save purchase.");

      const newPurchase = data.data?.purchase || data.purchase;
      if (newPurchase?.id) setEditingPurchaseId(newPurchase.id);
      if (!isEditingDraft && intake.draft && newPurchase?.id) await intake.consume(String(newPurchase.id)).catch(() => undefined);

      // Automatically accept the bill as per workflow (Draft -> Accepted transition) only if
      // draft or newly created, AND the user asked for "Book & Accept" rather than "Save Draft".
      let acceptedRecord = newPurchase;
      const isAlreadyProcessed = isEditingDraft && String(newPurchase?.status || "").toLowerCase() !== "draft";
      const draftOnly = Boolean(options?.draftOnly);

      if (!isAlreadyProcessed && !draftOnly) {
        const acceptRes = await fetch("/api/erp/purchases/local-purchase/accept", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ purchaseId: newPurchase.id })
        });
        const acceptData = await acceptRes.json();
        if (!acceptRes.ok || !acceptData.ok) {
          throw new Error(acceptData.error?.message || t(lang, "lp.queue_failed", "Could not transfer this bill for review."));
        }
        acceptedRecord = acceptData.data?.purchase || acceptedRecord;
      }

      if (draftOnly) {
        alert(
          t(lang, "lp.bill_saved_draft", "Bill saved to draft.") +
          ` (${t(lang, "lp.f_serial", "Serial:")} ${newPurchase?.manual_bill_no || newPurchase?.manualBillNo || newPurchase?.id})`
        );
      } else if (isAlreadyProcessed) {
        alert(
          data?.data?.cascaded
            ? "Local Purchase updated successfully! All transferred and linked records (Roznamcha, Journal, General Ledger) have been synchronized."
            : "Local Purchase updated successfully!"
        );
      }

      // Reset form
      setIsFormOpen(false);
      setEditingPurchaseId(null);
      setDraftItems([]);
      setCurrentStep(1);
      setGoodsId("");
      setCustomGoodsName("");
      setSupplierName("");
      setSupplierPersonId("");
      setPaymentMode("Cash");
      setShippingMode("Loading");
      setShipmentType("Loading by Truck");
      setCustomShippingMode("");
      setOriginCountryId("");
      setCustomOriginCountryName("");
      setPurchaseAccountNo("");
      setSalesAccountNo("");
      setBrokerAccountNo("");
      setContractNo("");
      setBrand("");
      setCustomBrand("");
      setSize("");
      setCustomSize("");
      setChassisCode("");
      setLotNo("");
      setQuantityCount("");
      setWeightPerPkg("");
      setManualGrossWeight("");
      setEmptyKgs("");
      setPurchaseRate("");
      setAdvancePercentage("20");
      setManualAdvanceAmount("");
      setWarehouseName("");
      setWarehousePlotNo("");
      setTruckNo("");
      setDriverName("");
      setRemarks("");
      setApplyTax("No");
      setTaxType("VAT");
      setTaxPercentage("0");
      setSelectedWarehouseId("");
      setWarehouseAccountNo("");
      setSelectedTruckId("");
      
      setExtraCharges([]);
      // Reload logs and automatically redirect/open the saved voucher
      await loadHistory();
      if (draftOnly) {
        // Stay on the unfiltered registry and open the saved draft's own voucher —
        // this IS the "reopen the draft" proof: a real row, with a real id, readable
        // right back from the same registry the Edit Draft action uses.
        setRegistryFilter("draft");
        setActiveTab("all");
        setSelectedRowForVoucher(newPurchase);
      } else if (isAlreadyProcessed) {
        const targetTab = String(newPurchase?.status || "").toLowerCase() === "posted" ? "posted" : "accepted";
        setActiveTab(targetTab as any);
        setSelectedRowForVoucher(newPurchase);
      } else {
        router.push(`/dashboard/purchase/local-purchase-transfer-payment?billId=${acceptedRecord.id}`);
      }
    } catch (err: any) {
      alert(err.message || "An error occurred while saving.");
    } finally {
      submitLockRef.current = false;
      setSaving(false);
    }
  }

  // Booking step is required before Goods Entry — the API rejects a save with
  // no debit account and no credit/broker account anyway (zod .min(1) + the
  // .refine on salesAccountNo/brokerAccountNo), so this just surfaces that same
  // requirement before the user leaves the step, instead of only at save time.
  function validateBookingStep(): boolean {
    if (!purchaseAccountNo.trim()) {
      alert(t(lang, "lp.validation_purchase_account", "Please select the Purchase Account (DR) before continuing."));
      return false;
    }
    if (!salesAccountNo.trim() && !brokerAccountNo.trim()) {
      alert(t(lang, "lp.validation_sales_account", "Please select the Sales Account (CR) or a Broker/Agent Account before continuing."));
      return false;
    }
    return true;
  }

  // Mirrors the "at least one Goods Item" check handleSubmit already enforces at
  // save time — surfaced here too so the "3 Final" tab can't be used to skip
  // straight past Goods Entry from Step 1 with nothing entered.
  function validateGoodsStep(): boolean {
    // A started line must be completed (or cleared) before leaving Goods Entry; a complete
    // pending line is committed automatically so it is never lost.
    return ensureLineItems() !== null;
  }

  function validatePaymentLoadingStep(): boolean {
    if (!paymentMode) {
      alert(t(lang, "lp.validation_payment_mode", "Please select the Payment Condition / Mode before continuing."));
      return false;
    }
    return true;
  }

  // Saves the bill as a DRAFT and keeps the wizard open on the same step (Save Draft on every step and report saves).
  // POST the first time, PATCH the same row afterwards — a retry never creates a second bill.
  async function persistDraft(opts: { items?: any[]; reports?: LpReports; quiet?: boolean } = {}): Promise<any | null> {
    if (submitLockRef.current) return null;
    if (correcting) { setWizardNotice({ tone: "ok", text: t(lang, "lpw.correcting_note", "Changes are saved only when you press Transfer & Post. The same Roznamcha entry is updated; no second entry is made.") }); return null; }
    if (!validateBookingStep()) { setCurrentStep(1); return null; }
    let items = opts.items;
    if (!items) {
      if (hasPendingLine()) {
        const committed = addLineItem();
        if (!committed) return null;
        items = committed;
      } else {
        items = draftItems;
      }
    }
    submitLockRef.current = true;
    setSaving(true);
    try {
      const payload = buildPayload(items, opts.reports);
      const id = editingPurchaseId;
      const res = await fetch(id ? `/api/erp/purchases/local-purchase/${id}` : "/api/erp/purchases/local-purchase", {
        method: id ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) throw new Error(data?.error?.message || t(lang, "lpw.save_failed", "The draft could not be saved."));
      const row = data.data?.purchase || data.purchase;
      if (row?.id) {
        setEditingPurchaseId(row.id);
        setSavedRow(row);
        if (!id && intake.draft) await intake.consume(String(row.id)).catch(() => undefined);
      }
      if (!opts.quiet) {
        setWizardNotice({ tone: "ok", text: `${t(lang, "lpw.draft_saved", "Draft saved.")} ${bookingNumberOf(row) || ""}`.trim() });
      }
      return row;
    } catch (err: any) {
      setWizardNotice({ tone: "err", text: err?.message || t(lang, "lpw.save_failed", "The draft could not be saved.") });
      return null;
    } finally {
      submitLockRef.current = false;
      setSaving(false);
    }
  }

  async function saveReport(key: LpReportKey, text: string): Promise<boolean> {
    if (savedRow && !editable) return false;
    const next = withReport(lpReports, key, text, session.fullName || session.email || null);
    if (correcting) { setLpReports(next); return true; }
    const row = await persistDraft({ reports: next, quiet: true });
    if (!row) return false;
    setLpReports(readReports(row.loading_details ?? { reports: next }));
    setWizardNotice({ tone: "ok", text: t(lang, "lpw.report_saved", "Report saved to this bill.") });
    return true;
  }

  // Step 4: Transfer for Review (accept) or Transfer & Post (accept + Roznamcha/GL posting through the existing
  // transfer route, which locks the row, refuses a second posting and requires the review flag).
  async function postCorrection(items: any[]) {
    if (submitLockRef.current) return;
    if (correctionReason.trim().length < 3) { setWizardNotice({ tone: "err", text: t(lang, "lpw.correction_reason_required", "Write the reason for the change.") }); return; }
    submitLockRef.current = true;
    setSaving(true);
    try {
      const res = await fetch(`/api/erp/purchases/local-purchase/${savedRow.id}/correction`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...buildPayload(items), reason: correctionReason.trim(), expectedUpdatedAt: savedRow.updated_at }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        const code = String(data?.error?.code || "").toLowerCase();
        throw new Error(code.startsWith("lp_") ? t(lang, `lpw.err_${code}` as any, data.error.message) : data?.error?.message || t(lang, "lpw.save_failed", "The draft could not be saved."));
      }
      const row = data.data.purchase;
      setSavedRow(row);
      setCorrectingId(null);
      setWizardNotice({ tone: "ok", text: t(lang, "lpw.corrected_ok", "Posted bill updated. The same Roznamcha entry and ledgers now show the new values.") });
      setHistoryRefresh((n) => n + 1);
      void loadHistory();
      setCurrentStep(5);
    } catch (err: any) {
      setWizardNotice({ tone: "err", text: err?.message || t(lang, "lpw.save_failed", "The draft could not be saved.") });
    } finally {
      submitLockRef.current = false;
      setSaving(false);
    }
  }

  async function transferBill(post: boolean) {
    setShowPostConfirm(false);
    if (!validateBookingStep()) { setCurrentStep(1); return; }
    const items = ensureLineItems();
    if (!items || items.length === 0) { setCurrentStep(2); return; }
    const payErr = validatePaymentForm(currentPaymentForm(), items.reduce((a, i) => a + (Number(i.finalCost) || 0), 0));
    if (payErr) { setWizardNotice({ tone: "err", text: t(lang, payErr.key as any, payErr.text) }); setCurrentStep(3); return; }
    if (!verifyConfirmed || confirmCondition !== lpCondition) {
      setWizardNotice({ tone: "err", text: t(lang, "lpw.err_confirm", "Confirm & Verify the bill and its payment condition first.") });
      return;
    }
    if (correcting) { if (post) await postCorrection(items); return; }
    let row: any = savedRow;
    if (!row || isEditableStage(row)) {
      row = await persistDraft({ items, quiet: true });
      if (!row) return;
    }
    if (submitLockRef.current) return;
    submitLockRef.current = true;
    setSaving(true);
    try {
      if (String(row.status || "").toLowerCase() === "draft") {
        const acceptRes = await fetch("/api/erp/purchases/local-purchase/accept", {
          method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ purchaseId: row.id }),
        });
        const acceptData = await acceptRes.json().catch(() => ({}));
        if (!acceptRes.ok || !acceptData.ok) throw new Error(acceptData?.error?.message || t(lang, "lp.queue_failed", "Could not transfer this bill for review."));
        row = acceptData.data?.purchase || { ...row, status: "accepted" };
        setSavedRow(row);
      }
      if (post && postingStage(row) !== "posted") {
        const trRes = await fetch("/api/erp/purchases/local-purchase/transfer", {
          method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ purchaseId: row.id, reviewed: true }),
        });
        const trData = await trRes.json().catch(() => ({}));
        if (!trRes.ok || !trData.ok) throw new Error(trData?.error?.message || t(lang, "lpw.post_failed", "Posting failed. The bill stays in review."));
        row = trData.data?.purchase || row;
        setSavedRow(row);
      }
      setWizardNotice({
        tone: "ok",
        text: post ? t(lang, "lpw.posted_ok", "Transferred and posted to Business Roznamcha.") : t(lang, "lpw.review_ok", "Transferred for review. Posting is pending."),
      });
      setHistoryRefresh((n) => n + 1);
      void loadHistory();
      if (post) setCurrentStep(5); // posted → Step 5 "Posted & Next"
    } catch (err: any) {
      setWizardNotice({ tone: "err", text: err?.message || t(lang, "lp.queue_failed", "Could not transfer this bill for review.") });
      setHistoryRefresh((n) => n + 1);
    } finally {
      submitLockRef.current = false;
      setSaving(false);
    }
  }

  // Filter history
  const filteredPurchases = useMemo(() => {
    return purchases.filter(p => {
      const rowStatus = String(p.status || p.bill_status || "draft").toLowerCase();
      const isTransferred = rowStatus === "posted" || rowStatus === "transferred" || Boolean(p.transferred_at) || Boolean(p.roznamcha_entry_id);

      // 1. Registry filter
      if (registryFilter === "draft" && rowStatus !== "draft") return false;
      if (registryFilter === "accepted" && rowStatus !== "accepted") return false;
      if (registryFilter === "posted" && rowStatus !== "posted" && !isTransferred) return false;
      if (registryFilter === "transferred" && !isTransferred) return false;
      if (registryFilter === "not_transferred" && isTransferred) return false;
      if (registryFilter === "pending" && (rowStatus === "posted" || isTransferred)) return false;

      // Active tab backwards-compatibility
      if (activeTab === "accepted" && rowStatus !== "accepted") return false;
      if (activeTab === "posted" && rowStatus !== "posted" && !isTransferred) return false;

      // 2. Scope filters (Country, Main Branch, City Branch)
      if (selectedCountryId) {
        const rowCId = String(p.countryId || p.country_id || "");
        const targetCountry = countryOptions.find(c => String(c.id) === String(selectedCountryId));
        const targetKey = targetCountry ? normalizeCountryKey(targetCountry.name) : normalizeCountryKey(selectedCountryId);

        let matchesCountry = false;
        if (rowCId && (rowCId === String(selectedCountryId) || (targetCountry && rowCId === String(targetCountry.id)))) {
          matchesCountry = true;
        } else {
          const pCName = p.country_name || p.countryName || "";
          if (pCName && normalizeCountryKey(pCName) === targetKey) {
            matchesCountry = true;
          } else {
            const pBranchId = String(p.country_branch_id || p.countryBranchId || "");
            const branch = countryBranches.find(b => String(b.id) === pBranchId);
            if (branch) {
              if (String(branch.country_id || branch.countryId) === String(selectedCountryId)) {
                matchesCountry = true;
              } else if (normalizeCountryKey(branch.country_name || branch.countryName || branch.name) === targetKey) {
                matchesCountry = true;
              }
            }
          }
        }
        if (!matchesCountry) return false;
      }
      if (selectedBranchId) {
        const rowBId = String(p.countryBranchId || p.country_branch_id || p.branchId || p.branch_id || "");
        if (rowBId && rowBId !== String(selectedBranchId)) return false;
      }
      if (selectedCityBranchId) {
        const rowCityId = String(p.cityBranchId || p.city_branch_id || "");
        if (rowCityId && rowCityId !== String(selectedCityBranchId)) return false;
      }

      // 3. Date filter
      if (dateFilter) {
        const rowDate = p.created_at || p.createdAt || "";
        if (rowDate && !rowDate.startsWith(dateFilter)) return false;
      }

      // 4. Search Query (Bill No, Supplier, Goods, Voucher No, Account, Date)
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const match =
          p.goodsName?.toLowerCase().includes(q) ||
          p.goods_name?.toLowerCase().includes(q) ||
          p.supplierName?.toLowerCase().includes(q) ||
          p.supplier_name?.toLowerCase().includes(q) ||
          p.brand?.toLowerCase().includes(q) ||
          p.bill_no?.toLowerCase().includes(q) ||
          p.billNo?.toLowerCase().includes(q) ||
          p.manual_bill_no?.toLowerCase().includes(q) ||
          p.journal_serial_no?.toLowerCase().includes(q) ||
          p.serial_no?.toLowerCase().includes(q) ||
          p.purchase_account_no?.toLowerCase().includes(q) ||
          p.sales_account_no?.toLowerCase().includes(q) ||
          p.broker_account_no?.toLowerCase().includes(q) ||
          p.paymentMode?.toLowerCase().includes(q) ||
          p.payment_mode?.toLowerCase().includes(q) ||
          (p.created_at && new Date(p.created_at).toLocaleDateString("en-GB").includes(q));
        if (!match) return false;
      }

      // 5. Supplier filter
      if (selectedSupplier) {
        const sName = (p.supplier_name || p.supplierName || "").toLowerCase();
        if (!sName.includes(selectedSupplier.toLowerCase())) return false;
      }

      // 6. Goods filter
      if (selectedGoodsFilterId) {
        const gId = String(p.goods_id || p.goodsId || "");
        const gName = (p.goods_name || p.goodsName || "").toLowerCase();
        if (gId !== String(selectedGoodsFilterId) && !gName.includes(String(selectedGoodsFilterId).toLowerCase())) return false;
      }

      // 7. Date range filter
      if (dateFrom) {
        const rowDate = (p.created_at || p.createdAt || "").slice(0, 10);
        if (rowDate && rowDate < dateFrom) return false;
      }
      if (dateTo) {
        const rowDate = (p.created_at || p.createdAt || "").slice(0, 10);
        if (rowDate && rowDate > dateTo) return false;
      }

      return true;
    });
  }, [purchases, searchQuery, registryFilter, activeTab, selectedCountryId, selectedBranchId, selectedCityBranchId, dateFilter, selectedSupplier, selectedGoodsFilterId, dateFrom, dateTo]);

  const acceptedCount = useMemo(
    () => purchases.filter(p => (p.status || p.bill_status || p.billStatus) === "accepted").length,
    [purchases]
  );

  const totalPages = Math.max(1, Math.ceil(filteredPurchases.length / pageSize));
  const paginatedPurchases = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredPurchases.slice(start, start + pageSize);
  }, [filteredPurchases, currentPage, pageSize]);

  const allCurrentPageSelected = paginatedPurchases.length > 0 && paginatedPurchases.every(p => selectedRowIds.has(p.id));
  const toggleSelectAll = () => {
    const next = new Set(selectedRowIds);
    if (allCurrentPageSelected) {
      paginatedPurchases.forEach(p => next.delete(p.id));
    } else {
      paginatedPurchases.forEach(p => next.add(p.id));
    }
    setSelectedRowIds(next);
  };
  const localPurchaseDashboard = useMemo(() => {
    const countryLookup = new Map<string, string>();
    countryOptions.forEach((c: any) => countryLookup.set(String(c.id), c.name || "Unknown Country"));

    const branchLookup = new Map<string, string>();
    countryBranches.forEach((b: any) => branchLookup.set(String(b.id), b.name || b.branchName || b.branch_name || "Main Branch"));

    const cityLookup = new Map<string, string>();
    cityBranches.forEach((b: any) => cityLookup.set(String(b.id), b.name || b.branchName || b.branch_name || "City Branch"));

    const byCountry = new Map<string, any>();
    let totalPurchase = 0;
    let totalTax = 0;
    let totalFinal = 0;
    let postedBills = 0;
    let draftBills = 0;

    filteredPurchases.forEach((row: any) => {
      const postingState = deriveLocalPurchasePostingState(row);
      const status = String(row.status || row.bill_status || "draft").toLowerCase();
      const purchaseAmount = Number(row.purchaseCost || row.purchase_cost || row.sub_total || row.subTotal || 0);
      const taxAmount = Number(row.taxAmount || row.tax_amount || 0);
      const finalAmount = Number(row.finalCost || row.final_cost || row.final_amount || row.finalAmount || purchaseAmount + taxAmount || 0);
      totalPurchase += purchaseAmount;
      totalTax += taxAmount;
      totalFinal += finalAmount;
      if (postingState.isComplete) postedBills += 1;
      if (status === "draft") draftBills += 1;

      const countryId = String(row.countryId || row.country_id || activeBranch?.countryId || activeBranch?.country_id || "all");
      const countryName = row.countryName || row.country_name || countryLookup.get(countryId) || activeBranch?.countryName || activeBranch?.country_name || "Unknown Country";
      const currency = row.localCurrency || row.local_currency || row.purchaseCurrency || row.purchase_currency || activeBranch?.currency || localCurrency || "PKR";
      const branchId = String(row.cityBranchId || row.city_branch_id || row.branchId || row.branch_id || row.countryBranchId || row.country_branch_id || activeBranch?.id || "main");
      const branchName = row.cityBranchName || row.city_branch_name || row.branchName || row.branch_name || cityLookup.get(branchId) || branchLookup.get(branchId) || activeBranch?.name || "Main Branch";

      if (!byCountry.has(countryId)) {
        byCountry.set(countryId, {
          id: countryId,
          countryName,
          currency,
          bills: 0,
          totalPurchase: 0,
          totalTax: 0,
          totalFinal: 0,
          postedBills: 0,
          draftBills: 0,
          branches: new Map<string, any>(),
        });
      }

      const country = byCountry.get(countryId);
      country.bills += 1;
      country.totalPurchase += purchaseAmount;
      country.totalTax += taxAmount;
      country.totalFinal += finalAmount;
      country.postedBills += postingState.isComplete ? 1 : 0;
      country.draftBills += status === "draft" ? 1 : 0;

      if (!country.branches.has(branchId)) {
        country.branches.set(branchId, { branchName, bills: 0, totalPurchase: 0, totalTax: 0, totalFinal: 0, postedBills: 0 });
      }
      const branch = country.branches.get(branchId);
      branch.bills += 1;
      branch.totalPurchase += purchaseAmount;
      branch.totalTax += taxAmount;
      branch.totalFinal += finalAmount;
      branch.postedBills += postingState.isComplete ? 1 : 0;
    });

    const countries = Array.from(byCountry.values()).map((country: any) => ({
      ...country,
      branches: Array.from(country.branches.values()),
    }));

    return {
      totalBills: filteredPurchases.length,
      postedBills,
      draftBills,
      pendingBills: Math.max(filteredPurchases.length - postedBills, 0),
      totalPurchase,
      totalTax,
      totalFinal,
      remainingBalance: Math.max(totalFinal - totalPurchase, 0),
      countries,
    };
  }, [filteredPurchases, countryOptions, countryBranches, cityBranches, activeBranch, localCurrency]);

  const selectedCountryReport = useMemo(() => {
    if (!selectedCountryReportId) return null;
    return localPurchaseDashboard.countries.find((c: any) => String(c.id) === String(selectedCountryReportId)) || null;
  }, [selectedCountryReportId, localPurchaseDashboard.countries]);

  const superAdminStats = useMemo(() => {
    const totalPurchasesCount = purchases.length;
    let totalUsdAmount = 0;
    let totalUsdTax = 0;
    let totalUsdFinal = 0;
    let posted = 0;
    let draft = 0;
    let pending = 0;

    purchases.forEach((p) => {
      const st = String(p.status || p.bill_status || "").toLowerCase();
      const curr = p.purchase_currency || p.localCurrency || p.local_currency || "AFN";
      const exRate = Number(p.exchange_rate || p.exchangeRate || 1);
      const cost = Number(p.purchase_cost || p.purchaseCost || 0);
      const tax = Number(p.tax_amount || p.taxAmount || 0);
      const finalCost = Number(p.final_cost || p.finalCost || cost + tax || 0);

      totalUsdAmount += convertToUsd(cost, curr, exRate);
      totalUsdTax += convertToUsd(tax, curr, exRate);
      totalUsdFinal += convertToUsd(finalCost, curr, exRate);

      if (["posted", "transferred"].includes(st)) {
        posted += 1;
      } else if (st === "draft") {
        draft += 1;
      } else {
        pending += 1;
      }
    });

    return {
      totalPurchasesCount,
      totalUsdAmount,
      totalUsdTax,
      totalUsdFinal,
      posted,
      draft,
      pending,
    };
  }, [purchases]);

  const superAdminCountrySummary = useMemo(() => {
    // Map normalized country key -> country summary object
    const countryMap = new Map<string, any>();

    // 1. Seed from configured countryOptions
    countryOptions.forEach(opt => {
      const key = normalizeCountryKey(opt.name);
      if (!countryMap.has(key)) {
        countryMap.set(key, {
          id: opt.id,
          country: opt.name,
          code: opt.code,
          currency: opt.currency,
          totalPurchases: 0,
          totalAmountLocal: 0,
          totalAmountUsd: 0,
          paidAmount: 0,
          remainingAmount: 0,
          posted: 0,
          draft: 0,
          pending: 0,
          mainBranches: new Map<string, any>(),
          cityBranches: new Map<string, any>(),
          branches: new Map<string, any>(),
        });
      }
    });

    // 2. Associate countryBranches (Country Main Branches)
    countryBranches.forEach(b => {
      const bCountryId = String(b.countryId || b.country_id || "");
      let target: any = null;
      if (bCountryId) {
        target = Array.from(countryMap.values()).find(c => String(c.id) === bCountryId);
      }
      if (!target) {
        const bCName = b.countryName || b.country_name || "";
        if (bCName) target = countryMap.get(normalizeCountryKey(bCName));
      }
      if (!target && b.name) {
        target = countryMap.get(normalizeCountryKey(b.name));
      }

      if (target) {
        const branchObj = {
          id: String(b.id),
          name: b.name || b.code || "Main Branch",
          code: b.code || "—",
          isMain: b.is_main ?? true,
          status: b.status || "active",
          billsCount: 0,
          totalAmount: 0,
          paidAmount: 0,
          remainingAmount: 0,
        };
        target.mainBranches.set(String(b.id), branchObj);
        target.branches.set(String(b.id), branchObj);
      }
    });

    // 3. Associate cityBranches (Business City Branches)
    cityBranches.forEach(cb => {
      const cbCountryId = String(cb.countryId || cb.country_id || "");
      const cbCountryBranchId = String(cb.countryBranchId || cb.country_branch_id || "");
      let target: any = null;
      if (cbCountryId) {
        target = Array.from(countryMap.values()).find(c => String(c.id) === cbCountryId);
      }
      if (!target && cbCountryBranchId) {
        for (const c of countryMap.values()) {
          if (c.mainBranches.has(cbCountryBranchId) || c.branches.has(cbCountryBranchId)) {
            target = c;
            break;
          }
        }
      }
      if (!target) {
        const cbCName = cb.countryName || cb.country_name || "";
        if (cbCName) target = countryMap.get(normalizeCountryKey(cbCName));
      }

      if (target) {
        const cityBranchObj = {
          id: String(cb.id),
          name: cb.name || cb.branchName || cb.branch_name || "City Branch",
          code: cb.code || "—",
          cityName: cb.city_name || cb.cityName || cb.city || "—",
          countryBranchId: cbCountryBranchId,
          isBusinessBranch: cb.is_business_branch ?? true,
          status: cb.status || "active",
          billsCount: 0,
          totalAmount: 0,
          paidAmount: 0,
          remainingAmount: 0,
        };
        target.cityBranches.set(String(cb.id), cityBranchObj);
        target.branches.set(String(cb.id), cityBranchObj);
      }
    });

    // 4. Accumulate purchases
    purchases.forEach((p) => {
      const pCountryId = String(p.country_id || p.countryId || "");
      const pCountryName = String(p.country_name || p.countryName || "");
      const pBranchId = String(p.country_branch_id || p.countryBranchId || "");
      const pCityBranchId = String(p.city_branch_id || p.cityBranchId || "");
      const st = String(p.status || p.bill_status || "").toLowerCase();
      const curr = p.purchase_currency || p.localCurrency || p.local_currency || "AFN";
      const exRate = Number(p.exchange_rate || p.exchangeRate || 1);
      const cost = Number(p.final_cost || p.finalCost || p.purchase_cost || 0);
      const costUsd = convertToUsd(cost, curr, exRate);

      let targetCountry: any = null;
      if (pCountryId) {
        targetCountry = Array.from(countryMap.values()).find(c => String(c.id) === pCountryId);
      }
      if (!targetCountry && pCountryName) {
        targetCountry = countryMap.get(normalizeCountryKey(pCountryName));
      }
      if (!targetCountry && pBranchId) {
        for (const c of countryMap.values()) {
          if (c.branches.has(pBranchId) || c.mainBranches.has(pBranchId)) {
            targetCountry = c;
            break;
          }
        }
      }
      if (!targetCountry && pCityBranchId) {
        for (const c of countryMap.values()) {
          if (c.cityBranches.has(pCityBranchId)) {
            targetCountry = c;
            break;
          }
        }
      }

      if (targetCountry) {
        targetCountry.totalPurchases += 1;
        targetCountry.totalAmountLocal += cost;
        targetCountry.totalAmountUsd += costUsd;

        if (["posted", "transferred"].includes(st)) {
          targetCountry.posted += 1;
          targetCountry.paidAmount += cost;
        } else if (st === "draft") {
          targetCountry.draft += 1;
          targetCountry.remainingAmount += cost;
        } else {
          targetCountry.pending += 1;
          targetCountry.remainingAmount += cost;
        }

        // Accumulate to Main Branch
        if (pBranchId && targetCountry.mainBranches.has(pBranchId)) {
          const mbr = targetCountry.mainBranches.get(pBranchId);
          mbr.billsCount += 1;
          mbr.totalAmount += cost;
          if (["posted", "transferred"].includes(st)) {
            mbr.paidAmount += cost;
          } else {
            mbr.remainingAmount += cost;
          }
        }

        // Accumulate to City Branch
        if (pCityBranchId && targetCountry.cityBranches.has(pCityBranchId)) {
          const cbr = targetCountry.cityBranches.get(pCityBranchId);
          cbr.billsCount += 1;
          cbr.totalAmount += cost;
          if (["posted", "transferred"].includes(st)) {
            cbr.paidAmount += cost;
          } else {
            cbr.remainingAmount += cost;
          }
        }
      }
    });

    return Array.from(countryMap.values()).map(c => ({
      ...c,
      mainBranchList: Array.from(c.mainBranches.values()),
      cityBranchList: Array.from(c.cityBranches.values()),
      branchList: Array.from(c.branches.values()),
    }));
  }, [countryOptions, countryBranches, cityBranches, purchases]);

  const activeCountrySummary = useMemo(() => {
    if (!activeCountryObj) return null;
    const targetKey = normalizeCountryKey(activeCountryObj.name);
    return superAdminCountrySummary.find(c => normalizeCountryKey(c.country) === targetKey) || null;
  }, [activeCountryObj, superAdminCountrySummary]);


  const LP_LOADING_TYPE_OPTIONS: readonly string[] = LP_LOADING_TYPES;
  // ── 4-step wizard: derived display data (one place, used by every step) ──────────────────────
  const stage = postingStage(savedRow);
  const canCorrect = Boolean(isSuperAdmin || canEditMaster);
  const correcting = Boolean(correctingId && correctingId === savedRow?.id && stage === "posted");
  const editable = isEditableStage(savedRow) || correcting;
  const paySplit = paymentSplit(currentPaymentForm(), combinedBillCost);
  const loadingFields = loadingFieldsFor(shipmentType);
  const lbl = "block text-[12px] font-semibold text-slate-600 mb-1 dark:text-slate-300";
  const inp = "w-full h-10 rounded-xl border border-slate-300 bg-white px-3 text-[13px] font-semibold shadow-xs outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 dark:border-slate-700 dark:bg-slate-950";
  const methodLabel = (v: string) =>
    v === "Cash" ? t(lang, "lpw.method_cash", "Cash")
    : v === "Bank" ? t(lang, "lpw.method_bank", "Bank")
    : v === "Hawala" ? t(lang, "lpw.method_hawala", "Hawala")
    : v;
  const chargeLabel = (k: string) =>
    k === "freight" ? t(lang, "lpw.charge_freight", "Freight")
    : k === "unloading" ? t(lang, "lpw.charge_unloading", "Unloading")
    : k === "labour" ? t(lang, "lpw.charge_labour", "Labour")
    : t(lang, "lpw.charge_other", "Other charge");
  // Credit days → due date, counted from the booking date (the date can still be changed by hand).
  const applyCreditDays = (days: string) => {
    const n = Number(days);
    if (!Number.isFinite(n) || n <= 0) return;
    const base = savedRow?.created_at ? new Date(savedRow.created_at) : new Date();
    base.setDate(base.getDate() + n);
    setCreditDueDate(base.toISOString().slice(0, 10));
  };
  const goToStep = (n: 1 | 2 | 3 | 4 | 5) => {
    if (n === 5) { if (stage === "posted") setCurrentStep(5); return; }
    if (n >= 2 && currentStep === 1 && !validateBookingStep()) return;
    if (n >= 3 && !validateGoodsStep()) return;
    if (n >= 4 && !validatePaymentLoadingStep()) return;
    setCurrentStep(n);
  };
  const condLabel = (c: string) =>
    c === "Credit" ? t(lang, "lpw.cond_credit", "Credit")
    : c === "Advance" ? t(lang, "lpw.cond_advance", "Advance")
    : c === "Final" ? t(lang, "lpw.cond_final", "Final Payment")
    : c === "Endorsed" ? t(lang, "lpw.cond_endorsed", "Endorsed Payment")
    : c;
  const loadingTypeLabel = (v: string) =>
    v === "Warehouse Transfer" ? t(lang, "lp.shipment_warehouse", "Warehouse Transfer")
    : v === "Export Shipment" ? t(lang, "lp.shipment_export", "Export Shipment")
    : t(lang, "lp.shipment_loading", "Loading by Truck");
  const instrumentLabel = (v: string) =>
    v === "Cash" ? t(lang, "lpw.inst_cash", "Cash")
    : v === "Bank Transfer" ? t(lang, "lpw.inst_bank", "Bank Transfer")
    : v === "Cheque" ? t(lang, "lpw.inst_cheque", "Cheque")
    : v === "Hawala" ? t(lang, "lpw.inst_hawala", "Hawala")
    : v;
  const paymentTypeText = lpCondition === "Final" ? instrumentLabel(cashPaymentType)
    : lpCondition === "Credit" ? `${t(lang, "lpw.due", "Due")} ${creditDueDate || "—"}`
    : lpCondition === "Endorsed" ? `${t(lang, "lpw.endorse_ref_short", "Ref.")} ${endorsementRef || "—"}`
    : `${Number(advancePercentage || 0)}% ${t(lang, "lpw.upfront", "upfront")}`;
  const billInfo: BillInfo = (() => {
    const created = savedRow?.created_at ? new Date(savedRow.created_at) : null;
    const status = String(savedRow?.status || "draft").toLowerCase();
    return {
      bookingNo: bookingNumberOf(savedRow) ?? (editingPurchaseId ? bookingNumberOf({ id: editingPurchaseId }) : null),
      billNo: savedRow?.journal_serial_no || savedRow?.manual_bill_no || null,
      date: (created ? created.toISOString().slice(0, 10) : new Date().toISOString().slice(0, 10)),
      time: created ? created.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }) : "",
      contractNo: contractNo.trim(),
      condition: condLabel(lpCondition),
      paymentType: paymentTypeText,
      loadingType: loadingTypeLabel(shipmentType),
      origin: selectedOriginCountryName || t(lang, "lp.local_branch_country", "Local (Branch Country)"),
      countryBranch: [scopeLabels.country ? localizeCountryName(scopeLabels.country, lang) : "", activeBranch?.name || ""].filter(Boolean).join(" — "),
      branchCode: String(activeBranch?.code || activeBranch?.branch_code || ""),
      userName: session.fullName || session.email || "",
      status: status === "posted" ? t(lang, "lpw.posted", "Posted") : status === "accepted" ? t(lang, "lpw.awaiting_posting", "Awaiting Posting") : t(lang, "lpw.status_draft", "Draft"),
      statusTone: status === "posted" ? "emerald" : status === "accepted" ? "blue" : "amber",
      serials: canonicalSerials(savedRow),
    };
  })();
  // Truck, driver and dates are kept in the Loading screen (owner-approved design); the bill shows where the goods go.
  const loadingRows: Array<[React.ReactNode, React.ReactNode]> = [
    [t(lang, "lpw.goes_to", "Goes to"), loadingTypeLabel(shipmentType)],
    ...(loadingFields.includes("warehouse") ? [[t(lang, "lp.wh_master", "Warehouse Master"), warehouseName || null] as [React.ReactNode, React.ReactNode]] : []),
    ...(loadingFields.includes("transferDate") ? [[t(lang, "lpw.transfer_date", "Transfer Date"), transferDate || null] as [React.ReactNode, React.ReactNode]] : []),
  ];
  const paymentRows: Array<[React.ReactNode, React.ReactNode, ("blue" | "emerald" | "rose" | "amber")?]> = [
    [t(lang, "lpw.payment_condition", "Payment Condition"), condLabel(lpCondition), "blue"],
    ...(paymentMethod ? [[t(lang, "lpw.payment_method", "Payment Method"), `${methodLabel(paymentMethod)}${paymentMethod === "Bank" && paidBy ? ` · ${instrumentLabel(paidBy)}` : ""}`] as [React.ReactNode, React.ReactNode]] : []),
    ...(lpCondition === "Credit" && Number(creditDays) > 0 ? [[t(lang, "lpw.credit_days", "Credit Days"), `${creditDays} ${t(lang, "lpw.days", "days")}`] as [React.ReactNode, React.ReactNode]] : []),
    [t(lang, "lpw.payment_type", "Payment Type"), paymentTypeText],
    [t(lang, "lpw.total_amount", "Total Amount"), `${purchaseCurrency} ${fmtAmount(combinedBillCost)}`],
    [t(lang, "lpw.due_now", "Due Now"), `${purchaseCurrency} ${fmtAmount(paySplit.upfront)}`, "emerald"],
    [t(lang, "lpw.remaining_amount", "Remaining Amount"), `${purchaseCurrency} ${fmtAmount(paySplit.remaining)}`, "rose"],
    ...(lpCondition === "Advance" || lpCondition === "Endorsed"
      ? [[t(lang, "lpw.remaining_date", "Remaining Payment Date"), remainingDueDate || null] as [React.ReactNode, React.ReactNode]]
      : lpCondition === "Credit" ? [[t(lang, "lpw.credit_due_date", "Credit Due Date"), creditDueDate || null] as [React.ReactNode, React.ReactNode]]
      : [[t(lang, "lpw.payment_date", "Payment Date"), cashPaymentDate || null] as [React.ReactNode, React.ReactNode]]),
  ];
  const goodsRows: Array<[React.ReactNode, React.ReactNode, ("blue" | "emerald" | "rose" | "amber")?]> = [
    [t(lang, "lpw.total_lines", "Goods Lines"), String(draftItems.length)],
    [t(lang, "lpw.total_packages", "Total Packages"), fmtQty(draftItems.reduce((a, i) => a + (Number(i.quantityCount ?? i.quantityKgs) || 0), 0))],
    [t(lang, "lpw.gross_weight", "Gross Weight"), `${fmtQty(draftItems.reduce((a, i) => a + (Number(i.totalGrossWeight) || 0), 0), 3)} kg`],
    [t(lang, "lpw.net_weight", "Net Weight"), `${fmtQty(draftItems.reduce((a, i) => a + (Number(i.netWeight) || 0), 0), 3)} kg`, "blue"],
    [t(lang, "lpw.final_amount", "Final Amount"), `${purchaseCurrency} ${fmtAmount(combinedBillCost)}`, "emerald"],
  ];

  // Step 2 "Edit": the line goes back into the Goods Entry form and leaves the list until it is added again.
  function editGoodsLine(item: any) {
    if (hasPendingLine() && !window.confirm(t(lang, "lpw.confirm_replace_line", "The goods form has an unsaved line. Replace it with the line you are editing?"))) return;
    const known = goodsList.some((g: any) => String(g.id) === String(item.goodsId || ""));
    if (item.goodsId && known) { setGoodsId(String(item.goodsId)); setCustomGoodsName(""); }
    else { setGoodsId("custom"); setCustomGoodsName(String(item.goodsName || "")); }
    setHsCode(String(item.hsCode || ""));
    setAllotId(String(item.allotId || ""));
    setBrand(item.brand && item.brand !== "-" ? "custom" : ""); setCustomBrand(item.brand && item.brand !== "-" ? String(item.brand) : "");
    setSize(item.size && item.size !== "-" ? "custom" : ""); setCustomSize(item.size && item.size !== "-" ? String(item.size) : "");
    setLotNo(String(item.lotNo || ""));
    setChassisCode(String(item.chassisCode || ""));
    setVariety(item.variety && item.variety !== "-" ? String(item.variety) : "");
    setQualityDetails(item.qualityDetails && item.qualityDetails !== "-" ? String(item.qualityDetails) : "");
    if (QUANTITY_NAMES.includes(String(item.quantityName))) { setQuantityName(String(item.quantityName)); setCustomQuantityName(""); }
    else { setQuantityName("Custom"); setCustomQuantityName(String(item.quantityName || "")); }
    setQuantityCount(String(item.quantityCount ?? item.quantityKgs ?? ""));
    setWeightPerPkg(String(item.weightPerPkg ?? item.oneQtyKg ?? ""));
    setEmptyKgs(String(item.emptyKgs ?? ""));
    if (item.priceType) setPriceType(String(item.priceType));
    setPurchaseRate(String(item.purchaseRate ?? ""));
    setApplyTax(item.applyTax === "Yes" ? "Yes" : "No");
    setTaxPercentage(String(item.taxPercentage ?? "0"));
    setQualityReportRef(String(item.qualityReportRef || "Passed"));
    setDraftItems(prev => prev.filter(i => i.id !== item.id));
    setWizardNotice({ tone: "ok", text: t(lang, "lpw.line_editing", "The line is in the form. Change it and click Add Item to List.") });
  }

  const infoCards = (
    <InfoCards lang={lang} bill={billInfo} drCode={purchaseAccountNo} drName={selectedPurchaseAccount?.name} crCode={salesAccountNo || brokerAccountNo} crName={selectedSalesAccount?.name}
      companies={{ dr: accountCompanies.dr?.id ?? null, cr: accountCompanies.cr?.id ?? null }}
      onPickCompany={editable ? (side, c) => setAccountCompanies((prev) => ({ ...prev, [side]: c })) : undefined} />
  );
  // The three cards under the goods table on Steps 1 and 2 (owner-approved design): where the goods go, payment, goods.
  const bottomCards = (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-3" data-testid="lpw-bottom-cards">
      <PanelCard testId="lpw-card-loading" icon={<Truck className="h-4 w-4" />} title={t(lang, "lpw.card_loading_warehouse", "Loading / Warehouse")}
        right={<span className="rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-bold text-blue-700 dark:bg-blue-950/40 dark:text-blue-300">{loadingTypeLabel(shipmentType)}</span>}>
        {loadingRows.map(([l, v], i) => <KV key={i} label={l} value={v} />)}
        <p className="mt-2 text-[11px] text-slate-500">{t(lang, "lpw.loading_screen_note", "Truck, driver and dates are filled in the Loading screen, as the system does today.")}</p>
      </PanelCard>
      <PanelCard testId="lpw-card-payment" icon={<Coins className="h-4 w-4" />} title={t(lang, "lpw.payment_details", "Payment Details")}>
        {paymentRows.map(([l, v], i) => <KV key={i} label={l} value={v} />)}
      </PanelCard>
      <PanelCard testId="lpw-card-goods" icon={<Package className="h-4 w-4" />} title={t(lang, "lpw.card_goods_details", "Goods Details")}>
        <KV label={t(lang, "lpw.origin_country", "Origin Country")} value={billInfo.origin} />
        {goodsRows.map(([l, v], i) => <KV key={i} label={l} value={v} />)}
        <KV label={t(lang, "lpw.total_tax", "Total Tax")} value={`${purchaseCurrency} ${fmtAmount(draftItems.reduce((a, i) => a + (Number(i.taxAmount) || 0), 0))}`} />
      </PanelCard>
    </div>
  );

  function openNewPurchase() {
    setEditingPurchaseId(null);
    if (isGlobalUser) {
      setScopeCountryId(selectedCountryId);
      setScopeBranchId(selectedBranchId);
      setScopeCityBranchId(selectedCityBranchId);
      setIsScopeModalOpen(true);
      return;
    }
    setIsFormOpen(true);
    setDraftItems([]);
    resetItemFields();
    setCurrentStep(1);
  }
  openNewPurchaseRef.current = openNewPurchase;

  return (
    <div className="w-full px-3 sm:px-6 py-4 space-y-6" dir={isRtl ? "rtl" : "ltr"}>
      {/* Top Header & Navigation */}
      {isFormOpen ? (
        /* Voucher / Form Top Action Bar */
        /* Unified Voucher Top Action Bar — Single Sleek Strip (No duplicates) */
        <section data-erp-page-actions className="no-print relative z-30 space-y-2" data-testid="lpw-topbar">
          <div className="flex min-w-0 items-center gap-2.5 px-1">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-blue-700 text-xs font-black text-white shadow-sm">LP</span>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="truncate text-base font-bold text-[#0b1f44] dark:text-slate-100 sm:text-[17px]">
                  {t(lang, "lpw.title", "Local Purchase")}
                </h1>
                <span className={cn("whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-bold",
                  stage === "posted" ? "border-emerald-200 bg-emerald-50 text-emerald-700" : stage === "awaiting_posting" ? "border-blue-200 bg-blue-50 text-blue-700" : "border-amber-200 bg-amber-50 text-amber-700")}>
                  {stage !== "pending" ? billInfo.status : editingPurchaseId ? t(lang, "lp.editing_draft", "EDITING DRAFT") : t(lang, "purchase.draft_badge", "DRAFT")}
                </span>
              </div>
              <p className="truncate text-[11.5px] text-slate-500">
                {billInfo.bookingNo ? <span className="font-mono">{billInfo.bookingNo} · </span> : null}
                {activeBranch?.companyName || "Damaan Business Group"} &mdash; {activeBranch?.name || "—"} ({[scopeLabels.country, scopeLabels.city].filter(Boolean).join(", ") || "—"})
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-blue-100 bg-gradient-to-b from-white to-blue-50/70 p-1.5 shadow-sm dark:border-slate-800 dark:from-slate-900 dark:to-slate-900">
          {/* Five equal step buttons (owner-approved design) — the same step rules as before */}
          <nav className="flex w-full flex-1 gap-1 sm:grid sm:grid-cols-5 sm:gap-1.5 lg:w-auto lg:min-w-[560px]" data-testid="lpw-steps" aria-label={t(lang, "lpw.steps", "Steps")}>
            {([
              [1, t(lang, "lpw.step1_tab", "Booking")],
              [2, t(lang, "lpw.step2_tab", "Goods")],
              [3, t(lang, "lpw.step3_tab", "Payment & Loading")],
              [4, t(lang, "lpw.step4_tab", "Verify & Transfer")],
              [5, t(lang, "lpw.step5_tab", "Posted & Next")],
            ] as Array<[1 | 2 | 3 | 4 | 5, string]>).map(([n, label]) => {
              const active = currentStep === n;
              const done = n < currentStep || (n < 5 && stage === "posted");
              return (
                <button
                  key={n}
                  type="button"
                  data-testid={`lpw-tab-${n}`}
                  aria-current={active ? "step" : undefined}
                  disabled={n === 5 && stage !== "posted"}
                  title={n === 5 && stage !== "posted" ? t(lang, "lpw.s5_locked_hint", "Opens after the bill is posted") : undefined}
                  onClick={() => goToStep(n)}
                  className={cn("flex h-10 min-w-0 items-center justify-center gap-2 rounded-xl border px-2 text-[13px] font-bold transition disabled:cursor-not-allowed disabled:opacity-50",
                    active ? "flex-[3] sm:flex-none" : "flex-1 sm:flex-none",
                    active ? "border-blue-700 bg-blue-700 text-white shadow-sm" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100")}
                >
                  <span className={cn("grid h-5 w-5 shrink-0 place-items-center rounded-full text-[11px]",
                    active ? "bg-white text-blue-700" : done ? "bg-blue-700 text-white" : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300")}>
                    {done && !active ? <Check className="h-3 w-3" /> : n}
                  </span>
                  <span className={cn("truncate", active ? "inline" : "hidden sm:inline")}>{label}</span>
                </button>
              );
            })}
          </nav>

          <div className="flex flex-wrap items-center gap-1.5 border-s border-blue-100 ps-2 dark:border-slate-700">
            <button type="button" onClick={() => setIsFormOpen(false)} data-testid="lpw-register" title={t(lang, "lp.back_to_registry", "Back to Registry")}
              className="inline-flex h-10 min-w-[96px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-[13px] font-bold text-[#0b1f44] hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
              <ArrowLeft className="h-3.5 w-3.5 rtl:rotate-180" /> {t(lang, "lpw.register", "Register")}
            </button>
            <button type="button" onClick={() => { setPendingNew(true); setIsFormOpen(false); }} data-testid="lpw-new"
              className="inline-flex h-10 min-w-[96px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-[13px] font-bold text-[#0b1f44] hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
              <Plus className="h-3.5 w-3.5" /> {t(lang, "lpw.new", "New")}
            </button>
          <div className="flex items-center gap-2">
            <div className="relative" ref={reportsMenuRef}>
              <Button
                type="button"
                size="sm"
                data-testid="lpw-reports-button"
                aria-expanded={isReportsOpen}
                onClick={() => setIsReportsOpen((prev) => !prev)}
                className="h-10 min-w-[96px] gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-[13px] font-bold text-[#0b1f44] shadow-none hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                <span>{t(lang, "nav.reports", "Reports")}</span>
                <ChevronDown className="h-3.5 w-3.5 opacity-80" />
              </Button>
              {isReportsOpen && (
                <div data-testid="lpw-reports-menu" className="absolute end-0 top-full z-50 mt-1.5 w-60 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-slate-800 dark:bg-slate-900">
                  {(currentStep === 4 || currentStep === 5) && (
                    <button type="button" className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-start text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 dark:text-slate-200 dark:hover:bg-slate-800" onClick={() => { setIsReportsOpen(false); printDomFragmentViaModal("printable-lp-voucher", t(lang, "lp.print_voucher", "Print Voucher")); }}>
                      <Printer className="h-4 w-4 text-slate-400" /> {t(lang, "lpw.print_pdf", "Print / PDF")}
                    </button>
                  )}
                  <button type="button" className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-start text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 dark:text-slate-200 dark:hover:bg-slate-800" disabled={!savedRow} onClick={() => { setIsReportsOpen(false); if (savedRow) setSelectedRowForVoucher(savedRow); }}>
                    <Eye className="h-4 w-4 text-slate-400" /> {t(lang, "lpw.view_voucher", "View Voucher")}
                  </button>
                  <button type="button" className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-start text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 dark:text-slate-200 dark:hover:bg-slate-800" disabled={!savedRow} onClick={() => { setIsReportsOpen(false); if (savedRow) setInvoiceGalleryRow(savedRow); }}>
                    <FileText className="h-4 w-4 text-slate-400" /> {t(lang, "invtpl.invoice_templates", "Invoice Templates")}
                  </button>
                  <a href="/dashboard/purchase/local-purchase-journal-report" className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-start text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 dark:text-slate-200 dark:hover:bg-slate-800">
                    <BookOpen className="h-4 w-4 text-slate-400" /> {th("Local Purchase Journal")}
                  </a>
                  <a href="/dashboard/purchase/local-purchase-loading" className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-start text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 dark:text-slate-200 dark:hover:bg-slate-800">
                    <Truck className="h-4 w-4 text-slate-400" /> {t(lang, "lpw.report_loading_short", "Loading Report")}
                  </a>
                </div>
              )}
            </div>
            <Button
              type="button"
              variant="outline"
              size="icon"
              onClick={() => setIsFormOpen(false)}
              className="h-10 w-10 rounded-xl border-slate-200 bg-white text-slate-600 shadow-none hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
              title={t(lang, "pa.close", "Close")}
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
          </div>
          </div>
        </section>
      ) : null}




      {/* Conditional Content: Form Wizard vs Full-Width Registry Log Table */}
      {isFormOpen ? (
        <form onSubmit={handleSubmit} className="w-full space-y-5 animate-in fade-in duration-200">
          {/* A saved draft bound for Loading: say why it is not in Loading yet (display only; rules unchanged) */}
          {(() => {
            const note = shippingMode === "Loading" ? loadingReadinessNote({ saved: Boolean(editingPurchaseId), posted: postingStage(savedRow) === "posted", paymentTerms: paymentMode }) : null;
            if (!note) return null;
            return (
              <div role="status" data-testid="loading-readiness-note" className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs font-semibold text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                <span aria-hidden="true">⏳</span>
                <span>{note === "transfer_then_advance"
                  ? t(lang, "loadready.transfer_then_advance", "Not in Loading yet — Transfer & Post this bill, then pay the advance; it goes to Loading once the advance is paid.")
                  : t(lang, "loadready.transfer_first", "Not in Loading yet — Transfer & Post this bill to send it to Loading. Credit / Final bills go to Loading as soon as they are transferred.")}</span>
              </div>
            );
          })()}

          {/* Step 5 — Posted & Next: the bill is posted; show its references and the next actions */}
          {currentStep === 5 ? (
            <PostedNextPanel
              lang={lang}
              purchaseId={savedRow?.id ?? null}
              refreshKey={historyRefresh}
              billNo={billInfo.billNo}
              amount={combinedBillCost}
              currency={purchaseCurrency}
              conditionLabel={`${condLabel(lpCondition)} · ${paymentTypeText}`}
              payable={combinedBillCost}
              paymentHref={savedRow ? localPurchasePaymentHref(localPurchasePaymentRoute(savedRow.payment_mode), String(bookingNumberOf(savedRow) || "")) : null}
              loadingHref={savedRow ? `/dashboard/purchase/local-purchase-loading?billId=${savedRow.id}` : null}
              loadingLabel={[loadingTypeLabel(shipmentType), truckNo].filter(Boolean).join(" — ")}
              onPrint={() => printDomFragmentViaModal("printable-lp-voucher", t(lang, "lp.print_voucher", "Print Voucher"))}
              onViewVoucher={savedRow ? () => setSelectedRowForVoucher(savedRow) : null}
              onBackToRegister={() => setIsFormOpen(false)}
              debitAccount={{ code: purchaseAccountNo || null, name: selectedPurchaseAccount?.name ?? null }}
              creditAccount={{ code: (salesAccountNo || brokerAccountNo) || null, name: selectedSalesAccount?.name ?? null }}
              branchName={activeBranch?.name || null}
              branchCode={billInfo.branchCode || null}
              onEditBill={canCorrect && savedRow?.id ? () => startCorrection(savedRow) : null}
            >
              {infoCards}
              <GoodsTable lang={lang} items={draftItems} currency={purchaseCurrency} />
            </PostedNextPanel>
          ) : null}

          {/* 2-Column Split: Active Step Form (Left) vs Added Goods Table (Right) */}
          <div className={cn("grid grid-cols-1 gap-4 items-start", currentStep === 4 ? "lg:grid-cols-[280px_minmax(0,1fr)]" : "xl:grid-cols-[400px_minmax(0,1fr)]", currentStep === 5 && "hidden")} data-testid="lpw-layout" data-step={currentStep}>
            <div className="min-w-0 space-y-3">
            <Card className={cn(bkCardClass, "rounded-2xl")} data-testid="lpw-left-panel">
              <CardHeader className={cn(bkHeaderClass, "flex-row justify-between space-y-0")}>
                <CardTitle className="flex items-center gap-2 text-sm font-bold text-[#0b1f44] dark:text-slate-100">
                  {currentStep === 1 && <><FileText className="h-4 w-4 text-blue-700" /> {t(lang, "lpw.left_title_1", "Step 1 · Booking")}</>}
                  {currentStep === 2 && <><Package className="h-4 w-4 text-blue-700" /> {t(lang, "lpw.left_title_2", "Step 2 · Goods")}</>}
                  {currentStep === 3 && <><CreditCard className="h-4 w-4 text-blue-700" /> {t(lang, "lpw.left_title_3", "Step 3 · Payment & Loading")}</>}
                  {currentStep === 4 && <><CheckCircle2 className="h-4 w-4 text-blue-700" /> {t(lang, "lpw.left_title_4", "Step 4 · Verify & Transfer")}</>}
                </CardTitle>
                <span className={cn("whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-bold", stage === "posted" ? "border-emerald-200 bg-emerald-50 text-emerald-700" : stage === "awaiting_posting" ? "border-blue-200 bg-blue-50 text-blue-700" : "border-amber-200 bg-amber-50 text-amber-700")}>
                  {stage === "pending" ? t(lang, "purchase.draft_badge", "DRAFT") : billInfo.status}
                </span>
              </CardHeader>

            <CardContent className="space-y-3 bg-slate-50/60 p-3 dark:bg-slate-950/40">
              
              {/* STEP 1: BILL INFORMATION — numbered parts (owner-approved design); fields and rules unchanged */}
              {currentStep === 1 && (
                <div className="space-y-3 animate-in fade-in duration-200">
                  <div className="flex justify-end">
                    <IntakeDraftPicker targetModule="local_purchases" lang={lang} onPicked={() => window.location.reload()} />
                  </div>
                  <VoiceFormFill
                    context="purchase"
                    lang={lang}
                    compact
                    onApply={(f) => {
                      if (f.purchaseCurrency && typeof f.purchaseCurrency === "string") {
                        setPurchaseCurrency(String(f.purchaseCurrency).toUpperCase().slice(0, 3));
                      }
                    }}
                  />

                  <BkFormPart n={1} title={t(lang, "lpw.part_accounts", "Accounts")} testId="lpw-part-accounts">
                    {/* 1. Sales Account (CR) */}
                    <div>
                      <label className="block text-[12px] font-semibold text-slate-600 mb-1 dark:text-slate-300">{t(lang, "lp.sales_account_cr", "Sales Account (CR) *")}</label>
                      <SearchSelect
                        value={salesAccountNo}
                        onValueChange={(val) => setSalesAccountNo(val)}
                        options={accountOptions}
                        placeholder={t(lang, "lp.select_cr_account", "Select Credit Account...")}
                        accountCards
                      />
                      {selectedSalesAccount && (
                        <div className="mt-2">
                          <CustomerAccountCard
                            account={{
                              id: selectedSalesAccount.id,
                              name: selectedSalesAccount.name,
                              code: selectedSalesAccount.code,
                              category: selectedSalesAccount.category || selectedSalesAccount.operational_domain,
                              currency: selectedSalesAccount.currency,
                              city: selectedSalesAccount.city_name,
                              status: selectedSalesAccount.status === "inactive" ? "Inactive" : "Active"
                            }}
                            selected
                          />
                        </div>
                      )}
                    </div>

                    {/* 2. Purchase Account (DR) */}
                    <div>
                      <label className="block text-[12px] font-semibold text-slate-600 mb-1 dark:text-slate-300">{t(lang, "lp.purchase_account_dr", "Purchase Account (DR) *")}</label>
                      <SearchSelect
                        value={purchaseAccountNo}
                        onValueChange={(val) => setPurchaseAccountNo(val)}
                        options={accountOptions}
                        placeholder={t(lang, "lp.select_dr_account", "Select Debit Account...")}
                        accountCards
                      />
                      {selectedPurchaseAccount && (
                        <div className="mt-2">
                          <CustomerAccountCard
                            account={{
                              id: selectedPurchaseAccount.id,
                              name: selectedPurchaseAccount.name,
                              code: selectedPurchaseAccount.code,
                              category: selectedPurchaseAccount.category || selectedPurchaseAccount.operational_domain,
                              currency: selectedPurchaseAccount.currency,
                              city: selectedPurchaseAccount.city_name,
                              status: selectedPurchaseAccount.status === "inactive" ? "Inactive" : "Active"
                            }}
                            selected
                          />
                        </div>
                      )}
                    </div>
                  </BkFormPart>

                  <BkFormPart n={2} title={t(lang, "lpw.part_contract_origin", "Contract & Origin")} testId="lpw-part-contract">
                    {/* Broker / Agent — a drop-down (Yes / No) */}
                    <div>
                      <label className="block text-[12px] font-semibold text-slate-600 mb-1 dark:text-slate-300">{t(lang, "lp.broker_involved", "Broker / Agent")}</label>
                      <select
                        value={hasBroker ? "yes" : "no"}
                        data-testid="lpw-broker"
                        onChange={(e) => {
                          if (e.target.value === "yes") { setHasBroker(true); return; }
                          setHasBroker(false); setBrokerAccountNo(""); setTempBrokerName("");
                        }}
                        className={inp}
                      >
                        <option value="no">{t(lang, "common.no", "No")}</option>
                        <option value="yes">{t(lang, "common.yes", "Yes")}</option>
                      </select>
                      {hasBroker && (
                        <div className="pt-2 border-t border-slate-200 space-y-2 animate-in fade-in duration-150">
                          <div className="flex items-center gap-3">
                            <label className="text-[11px] font-bold text-slate-500 uppercase">{t(lang, "lp.broker_type", "Account Type:")}</label>
                            <label className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-700 cursor-pointer">
                              <input
                                type="radio"
                                name="brokerType"
                                checked={brokerType === "permanent"}
                                onChange={() => setBrokerType("permanent")}
                                className="text-purple-600 focus:ring-purple-500"
                              />
                              {t(lang, "lp.permanent_account", "Permanent Account")}
                            </label>
                            <label className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-700 cursor-pointer">
                              <input
                                type="radio"
                                name="brokerType"
                                checked={brokerType === "temporary"}
                                onChange={() => setBrokerType("temporary")}
                                className="text-purple-600 focus:ring-purple-500"
                              />
                              {t(lang, "lp.temporary_walkin", "Temporary / Arzi")}
                            </label>
                          </div>

                          {brokerType === "permanent" ? (
                            <div className="space-y-2">
                              <SearchSelect
                                value={brokerAccountNo}
                                onValueChange={(val) => setBrokerAccountNo(val)}
                                options={accountOptions}
                                placeholder={t(lang, "lp.select_broker", "Select Broker Account...")}
                                accountCards
                              />
                              {selectedBrokerAccount && (
                                <CustomerAccountCard
                                  account={{
                                    id: selectedBrokerAccount.id,
                                    name: selectedBrokerAccount.name,
                                    code: selectedBrokerAccount.code,
                                    category: selectedBrokerAccount.category || selectedBrokerAccount.operational_domain,
                                    currency: selectedBrokerAccount.currency,
                                    city: selectedBrokerAccount.city_name,
                                    status: selectedBrokerAccount.status === "inactive" ? "Inactive" : "Active"
                                  }}
                                  selected
                                />
                              )}
                            </div>
                          ) : (
                            <div className="grid grid-cols-2 gap-2 bg-white p-2 rounded-lg border border-purple-100">
                              <div>
                                <label className="block text-[12px] font-semibold text-slate-600 dark:text-slate-300 mb-0.5">{t(lang, "lp.broker_name", "Broker Name *")}</label>
                                <input
                                  value={tempBrokerName}
                                  onChange={e => setTempBrokerName(e.target.value)}
                                  placeholder={t(lang, "lp.ph_broker_name", "Broker name")}
                                  className="w-full h-7 rounded border border-slate-200 px-2 text-[11px] font-bold text-slate-800 outline-none"
                                />
                              </div>
                              <div>
                                <label className="block text-[12px] font-semibold text-slate-600 dark:text-slate-300 mb-0.5">{t(lang, "lp.broker_phone", "Phone / Contact")}</label>
                                <input
                                  value={tempBrokerPhone}
                                  onChange={e => setTempBrokerPhone(e.target.value)}
                                  placeholder="+971..."
                                  className="w-full h-7 rounded border border-slate-200 px-2 text-[11px] outline-none"
                                />
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                    <div className="grid grid-cols-2 gap-2.5">
                    {/* 3a. Contract No. */}
                    <div>
                      <label className="block text-[12px] font-semibold text-slate-600 mb-1 dark:text-slate-300">
                        {t(lang, "lp.contract_no", "Contract No.")}
                      </label>
                      <input
                        type="text"
                        value={contractNo}
                        onChange={e => setContractNo(e.target.value)}
                        placeholder={t(lang, "lp.contract_no_ph", "Contract no.")}
                        className="w-full h-10 rounded-xl border border-slate-300 bg-white px-3 text-[13px] shadow-xs dark:border-slate-700 dark:bg-slate-950 outline-none"
                      />
                    </div>
                    {/* Origin Country */}
                    <div>
                      <label className="mb-1 flex items-center gap-1 text-[12px] font-semibold text-slate-600 dark:text-slate-300">
                        <Globe className="h-3 w-3 text-blue-600" /> {t(lang, "lp.origin_country", "Origin Country")}
                      </label>
                      <select
                        value={originCountryId}
                        onChange={e => setOriginCountryId(e.target.value)}
                        className="w-full h-10 rounded-xl border border-slate-300 bg-white px-3 text-[13px] shadow-xs dark:border-slate-700 dark:bg-slate-950 outline-none font-semibold"
                      >
                        <option value="">{t(lang, "lp.local_branch_country", "Local (Branch Country)")}</option>
                        {countries.map(c => (
                          <option key={c.id} value={c.id}>{localizeCountryName(c.name, lang)}</option>
                        ))}
                      </select>
                    </div>
                    </div>
                  </BkFormPart>

                  <BkFormPart n={3} title={t(lang, "lpw.part_payment_loading", "Payment & Loading")} testId="lpw-part-payment">
                    <div className="grid grid-cols-2 gap-2.5">
                      {/* Payment Condition — carried forward to Step 3 and Step 4 */}
                      <div>
                        <label className={lbl}>{t(lang, "lpw.payment_condition_req", "Payment Condition *")}</label>
                        <select
                          value={lpCondition}
                          data-testid="lpw-condition"
                          onChange={(e) => { setLpCondition(e.target.value as LpCondition); setVerifyConfirmed(false); }}
                          className={inp}
                        >
                          {LP_CONDITIONS.map((c) => <option key={c} value={c}>{condLabel(c)}</option>)}
                        </select>
                      </div>
                      {/* Payment Method — a name only; the details are asked in Step 3 */}
                      <div>
                        <label className={lbl}>{t(lang, "lpw.payment_method", "Payment Method")}</label>
                        <select value={paymentMethod} data-testid="lpw-payment-method" onChange={(e) => { setPaymentMethod(e.target.value); if (e.target.value !== "Bank") setPaidBy(""); }} className={inp}>
                          <option value="">{t(lang, "lpw.select", "Select…")}</option>
                          {LP_PAYMENT_METHODS.map((m) => <option key={m} value={m}>{methodLabel(m)}</option>)}
                        </select>
                      </div>
                    </div>
                    {/* Shipment / Loading Type — carried forward to Step 3 */}
                    <div>
                      <label className={lbl}>{t(lang, "lpw.loading_type_req", "Shipment / Loading Type *")}</label>
                      <select
                        value={shipmentType}
                        data-testid="lpw-loading-type"
                        onChange={e => {
                          const nextType = e.target.value;
                          setShipmentType(nextType);
                          setShippingMode(SHIPMENT_TYPE_TO_SHIPPING_MODE[nextType] || "Loading");
                        }}
                        className={inp}
                      >
                        {LP_LOADING_TYPE_OPTIONS.map(o => <option key={o} value={o}>{loadingTypeLabel(o)}</option>)}
                      </select>
                      <p className="mt-1 text-[11px] text-slate-500">{t(lang, "lpw.carry_note_v2", "The days, dates and how it is paid are asked in Step 3.")}</p>
                    </div>
                  </BkFormPart>

                  <BkFormPart n={4} title={t(lang, "lpw.part_remarks", "Remarks / Terms")} testId="lpw-part-remarks">
                    {/* Remarks / Terms Notes */}
                    <div>
                      <div className="mb-1 flex items-center justify-between gap-2">
                        <label className="block text-[12px] font-semibold text-slate-600 dark:text-slate-300">{t(lang, "lp.remarks_label", "Remarks / Terms Notes")}</label>
                        <BillReportLibraryPicker variant="light" kind="final" lang={lang} onPick={(text) => setRemarks(text)} />
                      </div>
                      <textarea
                        rows={2}
                        value={remarks}
                        onChange={e => setRemarks(e.target.value)}
                        placeholder={t(lang, "lp.ph_remarks", "Write booking terms, shipment notes, or payment instructions...")}
                        className="w-full rounded-lg border border-slate-200 bg-white p-2.5 text-xs outline-none font-sans"
                      />
                    </div>
                  </BkFormPart>

                  <BkStepFooter
                    lang={lang}
                    saving={saving}
                    onSave={editable ? () => void persistDraft() : undefined}
                    saveLabel={t(lang, "lpw.save_draft", "Save Draft")}
                    saveTestId="lpw-save-draft-1"
                    onNext={() => { if (!validateBookingStep()) return; setCurrentStep(2); }}
                    nextTestId="lpw-next-2"
                    className="shadow-none"
                  />
                </div>
              )}

              {/* STEP 2: GOODS ENTRY */}
              {currentStep === 2 && (
                <div className="space-y-3 animate-in fade-in duration-200">
                  <BkFormPart n={1} title={t(lang, "lpw.part_goods", "Goods")} testId="lpw-part-goods">
                    {/* 1. Goods Name */}
                    <div>
                      <label className="block text-[12px] font-semibold text-slate-600 mb-1 dark:text-slate-300">{t(lang, "lp.goods_selection", "Goods Selection (Goods Name) *")}</label>
                      <select
                        value={goodsId}
                        onChange={e => {
                          // A new goods choice always starts a clean line (no brand/size/lot/rate carry-over).
                          setGoodsId(e.target.value);
                          setCustomGoodsName("");
                          resetItemFields();
                        }}
                        className="w-full h-10 rounded-xl border border-slate-300 bg-white px-3 text-[13px] shadow-xs dark:border-slate-700 dark:bg-slate-950 font-semibold outline-none"
                      >
                        <option value="">{t(lang, "lp.select_goods", "Select Goods Master...")}</option>
                        {goodsOptions.map(g => (
                          <option key={g.id} value={g.id}>{g.name}</option>
                        ))}
                        <option value="custom">{t(lang, "lp.custom_entry", "+ Custom Product Entry")}</option>
                      </select>
                      {isCustomGoods(goodsId) && (
                        <input
                          value={customGoodsName}
                          onChange={e => setCustomGoodsName(e.target.value)}
                          placeholder={t(lang, "lp.ph_custom_goods", "Enter Custom Goods Name...")}
                          className="w-full h-10 mt-2 rounded-xl border border-blue-300 bg-blue-50/50 px-3 text-[13px] shadow-xs dark:border-slate-700 dark:bg-slate-950 font-bold outline-none"
                        />
                      )}
                    </div>

                                        {/* HS Code & Allot Name/ID — Prototype Step 2 fields */}
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[12px] font-semibold text-slate-600 mb-1 dark:text-slate-300">{t(lang, "lp.hs_code", "HS Code")}</label>
                        <input
                          value={hsCode}
                          onChange={e => setHsCode(e.target.value)}
                          placeholder={t(lang, "lp.ph_hs_code", "HS Code")}
                          className="w-full h-10 rounded-xl border border-slate-300 bg-white px-3 text-[13px] shadow-xs dark:border-slate-700 dark:bg-slate-950 font-mono font-bold text-slate-700 outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-[12px] font-semibold text-slate-600 mb-1 dark:text-slate-300">{t(lang, "lp.allot_id", "Allot Name / ID")}</label>
                        <input
                          value={allotId}
                          onChange={e => setAllotId(e.target.value)}
                          placeholder="ALT-5239"
                          className="w-full h-10 rounded-xl border border-slate-300 bg-white px-3 text-[13px] shadow-xs dark:border-slate-700 dark:bg-slate-950 font-mono font-bold text-blue-700 outline-none"
                        />
                      </div>
                    </div>

{/* 2. Chassis / Lot Code */}
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[12px] font-semibold text-slate-600 mb-1 dark:text-slate-300">{t(lang, "lp.chassis_lot", "Chassis / Lot Code")}</label>
                        <input
                          value={chassisCode}
                          onChange={e => setChassisCode(e.target.value)}
                          placeholder={t(lang, "lp.ph_chassis", "Auto / Chassis #")}
                          className="w-full h-10 rounded-xl border border-slate-300 bg-white px-3 text-[13px] shadow-xs dark:border-slate-700 dark:bg-slate-950 font-mono outline-none text-blue-700 font-bold"
                        />
                      </div>

                      <div>
                        <label className="block text-[12px] font-semibold text-slate-600 mb-1 dark:text-slate-300">{t(lang, "lp.lot_mark", "Lot Number / Mark")}</label>
                        <input
                          value={lotNo}
                          onChange={e => setLotNo(e.target.value)}
                          placeholder={th("e.g. Lot-100")}
                          className="w-full h-10 rounded-xl border border-slate-300 bg-white px-3 text-[13px] shadow-xs dark:border-slate-700 dark:bg-slate-950 font-mono font-bold text-slate-800 outline-none"
                        />
                      </div>
                    </div>

                  </BkFormPart>

                  <BkFormPart n={2} title={t(lang, "lpw.part_brand_quality", "Brand & Quality")} testId="lpw-part-brand">
                    {/* 3. Brand & 4. Size */}
                    <div className="grid grid-cols-2 gap-3">
                      {/* Brand with popover + New Brand */}
                      <div>
                        <label className="block text-[12px] font-semibold text-slate-600 mb-1 dark:text-slate-300">{t(lang, "lp.brand_label", "Brand")}</label>
                        {brandOptions.length > 0 ? (
                          <MasterSelectPopover
                            label=""
                            value={brand}
                            displayValue={brand || ""}
                            options={brandOptions}
                            onSelect={v => setBrand(v)}
                            onAddNew={() => setIsAddingBrandModal(true)}
                            addNewLabel={t(lang, "lp.new_brand", "New Brand")}
                            placeholder={t(lang, "lp.ph_brand", "Select Brand...")}
                          />
                        ) : (
                          <div className="space-y-1">
                            <input
                              value={brand}
                              onChange={e => setBrand(e.target.value)}
                              placeholder={th("e.g. Brand Name")}
                              className="w-full h-10 rounded-xl border border-slate-300 bg-white px-3 text-[13px] shadow-xs dark:border-slate-700 dark:bg-slate-950 outline-none"
                            />
                            {selectedGood && (
                              <button type="button" onClick={() => setIsAddingBrandModal(true)}
                                className="text-[11px] font-bold text-blue-600 hover:underline flex items-center gap-1">
                                <Plus className="h-3 w-3" /> {th("Add Brand")}
                              </button>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Size with popover + New Size */}
                      <div>
                        <label className="block text-[12px] font-semibold text-slate-600 mb-1 dark:text-slate-300">{t(lang, "lp.size_spec", "Size Specification")}</label>
                        {sizeOptions.length > 0 ? (
                          <MasterSelectPopover
                            label=""
                            value={size}
                            displayValue={size || ""}
                            options={sizeOptions}
                            onSelect={v => setSize(v)}
                            onAddNew={() => setIsAddingSizeModal(true)}
                            addNewLabel={t(lang, "lp.new_size", "New Size")}
                            placeholder={t(lang, "lp.ph_size", "Select Size...")}
                          />
                        ) : (
                          <div className="space-y-1">
                            <input
                              value={size}
                              onChange={e => setSize(e.target.value)}
                              placeholder={th("e.g. Size / Spec")}
                              className="w-full h-10 rounded-xl border border-slate-300 bg-white px-3 text-[13px] shadow-xs dark:border-slate-700 dark:bg-slate-950 outline-none"
                            />
                            {selectedGood && (
                              <button type="button" onClick={() => setIsAddingSizeModal(true)}
                                className="text-[11px] font-bold text-blue-600 hover:underline flex items-center gap-1">
                                <Plus className="h-3 w-3" /> {th("Add Size")}
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                                        {/* Variety + Quality/Extra Details — Prototype Step 2 fields */}
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[12px] font-semibold text-slate-600 mb-1 dark:text-slate-300">{t(lang, "lp.variety", "Variety")}</label>
                        <input
                          value={variety}
                          onChange={e => setVariety(e.target.value)}
                          placeholder={t(lang, "lp.ph_variety", "Select Variety")}
                          className="w-full h-10 rounded-xl border border-slate-300 bg-white px-3 text-[13px] shadow-xs dark:border-slate-700 dark:bg-slate-950 outline-none font-semibold text-slate-700"
                        />
                      </div>
                      <div>
                        <label className="block text-[12px] font-semibold text-slate-600 mb-1 dark:text-slate-300">{t(lang, "lp.quality_extra", "Quality / Extra Details")}</label>
                        <input
                          value={qualityDetails}
                          onChange={e => setQualityDetails(e.target.value)}
                          placeholder={t(lang, "lp.ph_quality_extra", "Quality / Extra Details")}
                          className="w-full h-10 rounded-xl border border-slate-300 bg-white px-3 text-[13px] shadow-xs dark:border-slate-700 dark:bg-slate-950 outline-none"
                        />
                      </div>
                    </div>

                  </BkFormPart>

                  <BkFormPart n={3} title={t(lang, "lpw.part_qty_weight", "Quantity & Weight")} testId="lpw-part-qty">
                    {/* 5. Quantity Type & 6. Quantity Number */}
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[12px] font-semibold text-slate-600 mb-1 dark:text-slate-300">{t(lang, "lp.qty_type", "Quantity Type (Packing)")}</label>
                        <select
                          value={quantityName}
                          onChange={e => setQuantityName(e.target.value)}
                          className="w-full h-10 rounded-xl border border-slate-300 bg-white px-3 text-[13px] shadow-xs dark:border-slate-700 dark:bg-slate-950 outline-none font-semibold"
                        >
                          {QUANTITY_NAMES.map(qn => <option key={qn} value={qn}>{qn}</option>)}
                        </select>
                      </div>

                      <div>
                        <label className="block text-[12px] font-semibold text-slate-600 mb-1 dark:text-slate-300">{t(lang, "lp.qty_count", "Quantity Number (Count) *")}</label>
                        <input
                          type="number"
                          value={quantityCount}
                          onChange={e => setQuantityCount(e.target.value)}
                          placeholder="e.g. 800"
                          className="w-full h-10 rounded-xl border border-slate-300 bg-white px-3 text-[13px] shadow-xs dark:border-slate-700 dark:bg-slate-950 font-mono font-bold outline-none"
                        />
                      </div>
                    </div>

                    {/* 7. Weight per Quantity (KG) + Empty Tare (KG) */}
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[12px] font-semibold text-slate-600 mb-1 dark:text-slate-300">{t(lang, "lp.wt_per_pkg", "Weight per Quantity (KG) *")}</label>
                        <input
                          type="number"
                          step="any"
                          value={weightPerPkg}
                          onChange={e => setWeightPerPkg(e.target.value)}
                          placeholder={`Default: ${divideKgs} KG`}
                          className="w-full h-10 rounded-xl border border-slate-300 bg-white px-3 text-[13px] shadow-xs dark:border-slate-700 dark:bg-slate-950 font-mono font-bold outline-none text-blue-700"
                        />
                      </div>

                      <div>
                        <label className="block text-[12px] font-semibold text-slate-600 mb-1 dark:text-slate-300">{t(lang, "lp.empty_tare", "1 Empty Tare Weight (KG)")}</label>
                        <input
                          type="number"
                          step="any"
                          value={emptyKgs}
                          onChange={e => setEmptyKgs(e.target.value)}
                          placeholder={th("e.g. 1 KG")}
                          className="w-full h-10 rounded-xl border border-slate-300 bg-white px-3 text-[13px] shadow-xs dark:border-slate-700 dark:bg-slate-950 font-mono font-bold text-red-600 outline-none"
                        />
                      </div>
                    </div>

                    {/* 8. Total Weight (Auto Calculate) */}
                    <div className="p-2.5 bg-blue-50/60 border border-blue-100 rounded-xl">
                      <label className="block text-[12px] font-semibold text-blue-700 mb-1">{t(lang, "lp.total_weight_auto", "Total Weight (Auto Calculate)")}</label>
                      <input
                        readOnly
                        value={`${netWeight.toLocaleString()} KG (Net Weight)`}
                        className="w-full h-9 rounded-lg border border-blue-200 bg-white px-3 text-xs font-mono font-bold text-blue-700 outline-none"
                      />
                    </div>

                    {/* 9. Divide Type & 10. Divide Value */}
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[12px] font-semibold text-slate-600 mb-1 dark:text-slate-300">{t(lang, "lp.divide_type", "Divide Type")}</label>
                        <select
                          value={divideType}
                          onChange={e => setDivideType(e.target.value)}
                          className="w-full h-10 rounded-xl border border-slate-300 bg-white px-3 text-[13px] shadow-xs dark:border-slate-700 dark:bg-slate-950 outline-none font-bold text-slate-700"
                        >
                          <option value="D/KGs">{t(lang, "lp.d_kgs", "D/KGs (KG/Bag Divide)")}</option>
                          <option value="D/Ton">{t(lang, "lp.d_ton", "D/Ton (Metric Ton Divide)")}</option>
                          <option value="D/Unit">{t(lang, "lp.d_unit", "D/Unit (Direct Unit Divide)")}</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-[12px] font-semibold text-slate-600 mb-1 dark:text-slate-300">{t(lang, "lp.divide_value", "Divide Value (KG)")}</label>
                        <input
                          type="number"
                          step="any"
                          value={divideKgs}
                          onChange={e => setDivideKgs(Number(e.target.value) || 50)}
                          placeholder="50"
                          className="w-full h-10 rounded-xl border border-slate-300 bg-white px-3 text-[13px] shadow-xs dark:border-slate-700 dark:bg-slate-950 font-mono font-bold text-purple-700 outline-none"
                        />
                      </div>
                    </div>

                    {/* 11. Total Divide Units (Auto Calculate) */}
                    <div className="p-2.5 bg-blue-50/60 border border-blue-100 rounded-xl">
                      <label className="block text-[12px] font-semibold text-blue-700 mb-1">{t(lang, "lp.total_divide_auto", "Total Divide Units (Auto Calculate)")}</label>
                      <input
                        readOnly
                        value={`${numbers.toLocaleString()} Packs/Units`}
                        className="w-full h-10 rounded-xl border border-blue-200 bg-white px-3 text-[13px] font-mono font-bold text-blue-700 outline-none"
                      />
                    </div>

                  </BkFormPart>

                  <BkFormPart n={4} title={t(lang, "lpw.part_price_tax", "Price & Tax")} testId="lpw-part-price">
                    {/* 12. Price Type & 13. Unit Price */}
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[12px] font-semibold text-slate-600 mb-1 dark:text-slate-300">{t(lang, "lp.price_type", "Price Type (Rate Basis)")}</label>
                        <select
                          value={rateType}
                          onChange={e => setRateType(e.target.value as any)}
                          className="w-full h-10 rounded-xl border border-slate-300 bg-white px-3 text-[13px] shadow-xs dark:border-slate-700 dark:bg-slate-950 outline-none font-bold text-slate-700"
                        >
                          <option value="Per KG Weight">{t(lang, "lp.per_kg", "Per KG Weight")}</option>
                          <option value="Per Bag / Package">{t(lang, "lp.per_bag", "Per Bag / Package")}</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-[12px] font-semibold text-slate-600 mb-1 dark:text-slate-300">{t(lang, "lp.unit_price_rate", "Unit Price Rate *")}</label>
                        <input
                          type="number"
                          step="any"
                          value={purchaseRate}
                          onChange={e => setPurchaseRate(e.target.value)}
                          placeholder="0.00"
                          className="w-full h-10 rounded-xl border border-slate-300 bg-white px-3 text-[13px] shadow-xs dark:border-slate-700 dark:bg-slate-950 font-mono font-bold outline-none text-emerald-600"
                        />
                      </div>
                    </div>

                    {/* 14. Final Amount (Auto Calculate) & 15. Tax Type */}
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[12px] font-semibold text-slate-600 mb-1 dark:text-slate-300">{t(lang, "lp.final_amount_auto", "Final Amount (Auto Calculate)")}</label>
                        <input
                          readOnly
                          value={`${purchaseCurrency} ${finalCost.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
                          className="w-full h-10 rounded-xl border border-slate-300 bg-slate-50 px-3 text-[13px] shadow-xs dark:border-slate-700 dark:bg-slate-950 font-mono font-bold text-slate-700 outline-none"
                        />
                      </div>

                      <div>
                        <label className="block text-[12px] font-semibold text-slate-600 mb-1 dark:text-slate-300">{t(lang, "lp.tax_type_option", "Tax Type Option")}</label>
                        <select
                          value={applyTax}
                          onChange={e => setApplyTax(e.target.value)}
                          className="w-full h-10 rounded-xl border border-slate-300 bg-white px-3 text-[13px] shadow-xs dark:border-slate-700 dark:bg-slate-950 font-bold outline-none"
                        >
                          <option value="No">{t(lang, "lp.no_tax", "No Tax")}</option>
                          <option value="Yes">{t(lang, "lp.apply_tax", "Apply Tax / VAT")}</option>
                        </select>
                      </div>
                    </div>

                    {/* 16. Tax Percentage (Auto Calculate) */}
                    {applyTax === "Yes" && (
                      <div className="grid grid-cols-2 gap-3 p-2.5 bg-blue-50/60 border border-blue-100 rounded-xl">
                        <div>
                          <label className="block text-[12px] font-semibold text-slate-600 mb-1 dark:text-slate-300">{t(lang, "lp.tax_pct", "Tax Percentage (%)")}</label>
                          <input
                            type="number"
                            value={taxPercentage}
                            onChange={e => setTaxPercentage(e.target.value)}
                            className="w-full h-10 rounded-xl border border-slate-300 bg-white px-3 text-[13px] shadow-xs dark:border-slate-700 dark:bg-slate-950 font-mono outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-[12px] font-semibold text-slate-600 mb-1 dark:text-slate-300">{t(lang, "lp.calc_tax", "Calculated Tax Amount")}</label>
                          <input
                            readOnly
                            value={`${purchaseCurrency} ${taxAmount.toLocaleString(undefined, { minimumFractionDigits: 2 })}`}
                            className="w-full h-9 rounded-lg border-blue-200 bg-white px-3 text-xs font-mono font-bold text-blue-700 outline-none"
                          />
                        </div>
                      </div>
                    )}

                    {/* Quality Report Reference — Prototype Step 2 field */}
                    <div>
                      <label className="block text-[12px] font-semibold text-slate-600 mb-1 dark:text-slate-300">{t(lang, "lp.quality_report_ref", "Quality Report Reference")}</label>
                      <input
                        value={qualityReportRef}
                        onChange={e => setQualityReportRef(e.target.value)}
                        placeholder={t(lang, "purchase.quality_passed_placeholder", "Passed")}
                        className="w-full h-10 rounded-xl border border-slate-300 bg-white px-3 text-[13px] shadow-xs dark:border-slate-700 dark:bg-slate-950 outline-none font-bold text-emerald-700"
                      />
                    </div>

                  </BkFormPart>

                  <Button type="button" onClick={handleAddLineItem} disabled={!editable} data-testid="lpw-add-item"
                    className="h-10 w-full rounded-xl bg-blue-700 text-[13px] font-bold text-white hover:bg-blue-800">
                    <Plus className="h-4 w-4" /> {t(lang, "lp.add_item_to_list", "Add Item to List")}
                  </Button>

                  <BkStepFooter
                    lang={lang}
                    saving={saving}
                    onBack={() => setCurrentStep(1)}
                    onSave={editable ? () => void persistDraft() : undefined}
                    saveLabel={t(lang, "lpw.save_draft", "Save Draft")}
                    saveTestId="lpw-save-draft-2"
                    onNext={() => { if (!validateGoodsStep()) return; setCurrentStep(3); }}
                    nextTestId="lpw-next-3"
                    className="shadow-none"
                  />
                </div>
              )}

              {/* STEP 3: PAYMENT & LOADING — owner-approved design: the payment plan for the Step 1 choice, where the goods go, charges.
                  Truck, driver and dates are filled in the Loading screen; cheque no. / date / bank in the Payment screen. */}
              {currentStep === 3 && (
                <div className="space-y-3 animate-in fade-in duration-200">
                  <div data-testid="lpw-payment-form" data-condition={lpCondition}>
                  <BkFormPart n={1} title={t(lang, "lpw.part_payment_plan", "Payment Plan")} testId="lpw-part-plan">
                    <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-blue-100 bg-blue-50/60 px-2.5 py-2 text-[12px] dark:border-blue-900 dark:bg-blue-950/30" data-testid="lpw-from-step1">
                      <span className="text-slate-500">{t(lang, "lpw.from_step1", "From Step 1")}</span>
                      <span className="rounded-full bg-blue-700 px-2 py-0.5 text-[11px] font-bold text-white">{condLabel(lpCondition)}</span>
                      {paymentMethod ? <span className="rounded-full bg-[#0b1f44] px-2 py-0.5 text-[11px] font-bold text-white">{methodLabel(paymentMethod)}</span> : null}
                      <button type="button" onClick={() => setCurrentStep(1)} className="ms-auto text-[11.5px] font-bold text-blue-700 hover:underline dark:text-blue-300">
                        {t(lang, "lpw.change_in_step1", "Change in Step 1")}
                      </button>
                    </div>

                    {paymentMethod === "Bank" && (
                      <div>
                        <label className={lbl}>{t(lang, "lpw.paid_by", "Paid by")}</label>
                        <select value={paidBy} onChange={e => setPaidBy(e.target.value)} className={inp} data-testid="lpw-paid-by">
                          <option value="">{t(lang, "lpw.select", "Select…")}</option>
                          <option value="Cheque">{instrumentLabel("Cheque")}</option>
                          <option value="Bank Transfer">{instrumentLabel("Bank Transfer")}</option>
                        </select>
                      </div>
                    )}

                    {lpCondition === "Credit" && (
                      <div className="grid grid-cols-2 gap-2.5">
                        <div>
                          <label className={lbl}>{t(lang, "lpw.credit_days", "Credit Days")}</label>
                          <select value={creditDays} onChange={e => { setCreditDays(e.target.value); applyCreditDays(e.target.value); }} className={inp} data-testid="lpw-credit-days">
                            <option value="">{t(lang, "lpw.select", "Select…")}</option>
                            {LP_CREDIT_DAYS.map(d => <option key={d} value={d}>{d} {t(lang, "lpw.days", "days")}</option>)}
                          </select>
                        </div>
                        <div>
                          <label className={lbl}>{t(lang, "lpw.credit_due_date", "Credit Due Date *")}</label>
                          <input type="date" value={creditDueDate} onChange={e => setCreditDueDate(e.target.value)} className={inp} data-testid="lpw-credit-due" />
                        </div>
                      </div>
                    )}

                    {lpCondition === "Final" && (
                      <div className="grid grid-cols-2 gap-2.5">
                        {!paymentMethod ? (
                          <div>
                            <label className={lbl}>{t(lang, "lpw.final_instrument", "Payment Type *")}</label>
                            <select value={cashPaymentType} onChange={e => setCashPaymentType(e.target.value)} className={inp} data-testid="lpw-final-instrument">
                              {Array.from(new Set([...LP_FINAL_INSTRUMENTS, cashPaymentType].filter(Boolean))).map(v => <option key={v} value={v}>{instrumentLabel(v)}</option>)}
                            </select>
                          </div>
                        ) : null}
                        <div>
                          <label className={lbl}>{t(lang, "lpw.payment_date", "Payment Date *")}</label>
                          <input type="date" value={cashPaymentDate} onChange={e => setCashPaymentDate(e.target.value)} className={inp} data-testid="lpw-final-date" />
                        </div>
                      </div>
                    )}

                    {(lpCondition === "Advance" || lpCondition === "Endorsed") && (
                      <div className="space-y-2">
                        {lpCondition === "Endorsed" && (
                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <label className={lbl}>{t(lang, "lpw.endorse_ref", "Endorsement Ref. *")}</label>
                              <input value={endorsementRef} onChange={e => setEndorsementRef(e.target.value)} className={inp} data-testid="lpw-endorse-ref" placeholder={t(lang, "lpw.endorse_ref_ph", "Cheque / document no.")} />
                            </div>
                            <div>
                              <label className={lbl}>{t(lang, "lpw.endorsed_by", "Endorsed By")}</label>
                              <input value={endorsedBy} onChange={e => setEndorsedBy(e.target.value)} className={inp} data-testid="lpw-endorsed-by" />
                            </div>
                          </div>
                        )}
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className={lbl}>{lpCondition === "Endorsed" ? t(lang, "lpw.endorsed_pct", "Endorsed %") : t(lang, "lpw.advance_pct", "Advance %")}</label>
                            <input type="number" step="any" min="0" max="100" value={advancePercentage} onChange={e => { setAdvancePercentage(e.target.value); setManualAdvanceAmount(""); }} className={inp} data-testid="lpw-advance-pct" />
                          </div>
                          <div>
                            <label className={lbl}>{lpCondition === "Endorsed" ? t(lang, "lpw.endorsed_amount", "Endorsed Amount") : t(lang, "lpw.advance_amount", "Advance Amount")}</label>
                            <input type="number" step="any" min="0" value={manualAdvanceAmount !== "" ? manualAdvanceAmount : String(paySplit.upfront)} onChange={e => setManualAdvanceAmount(e.target.value)} className={cn(inp, "text-emerald-700")} data-testid="lpw-advance-amount" />
                          </div>
                          <div>
                            <label className={lbl}>{lpCondition === "Endorsed" ? t(lang, "lpw.endorse_date", "Endorsement Date *") : t(lang, "lpw.advance_date", "Advance Date *")}</label>
                            <input type="date" value={advancePaymentDate} onChange={e => setAdvancePaymentDate(e.target.value)} className={inp} data-testid="lpw-advance-date" />
                          </div>
                          <div>
                            <label className={lbl}>{t(lang, "lpw.remaining_pct", "Remaining %")}</label>
                            <input readOnly value={`${paySplit.remainingPercent}%`} className={cn(inp, "bg-slate-50 text-slate-600")} data-testid="lpw-remaining-pct" />
                          </div>
                          <div>
                            <label className={lbl}>{t(lang, "lpw.remaining_amount", "Remaining Amount")}</label>
                            <input readOnly value={fmtAmount(paySplit.remaining)} className={cn(inp, "bg-slate-50 text-rose-600")} data-testid="lpw-remaining-amount" />
                          </div>
                          <div>
                            <label className={lbl}>{t(lang, "lpw.remaining_date", "Remaining Payment Date *")}</label>
                            <input type="date" value={remainingDueDate} onChange={e => setRemainingDueDate(e.target.value)} className={inp} data-testid="lpw-remaining-date" />
                          </div>
                        </div>
                      </div>
                    )}

                    <div className="rounded-lg border border-slate-100 bg-slate-50 p-2 text-[11.5px] dark:border-slate-800 dark:bg-slate-800/40">
                      <div className="flex justify-between"><span className="text-slate-500">{t(lang, "lpw.total_amount", "Total Amount")}</span><span className="font-mono font-bold">{purchaseCurrency} {fmtAmount(combinedBillCost)}</span></div>
                      <div className="flex justify-between"><span className="text-slate-500">{t(lang, "lpw.due_now", "Due Now")}</span><span className="font-mono font-bold text-emerald-700">{purchaseCurrency} {fmtAmount(paySplit.upfront)}</span></div>
                      <div className="flex justify-between border-t border-slate-200 pt-1 dark:border-slate-700"><span className="text-slate-500">{t(lang, "lpw.remaining_amount", "Remaining Amount")}</span><span className="font-mono font-bold text-rose-600">{purchaseCurrency} {fmtAmount(paySplit.remaining)}</span></div>
                      <p className="mt-1 text-[10.5px] text-slate-400">{t(lang, "lpw.not_paid_note", "Booked schedule only. Paid amounts come from posted payments.")}</p>
                    </div>
                    <p className="text-[11px] text-slate-500">{t(lang, "lpw.payment_screen_note", "Cheque number, cheque date and bank name are entered later in the Payment screen, when the payment is made.")}</p>
                  </BkFormPart>
                  </div>

                  <div data-testid="lpw-loading-form" data-type={shipmentType}>
                  <BkFormPart n={2} title={t(lang, "lpw.part_destination", "Warehouse or Loading")} testId="lpw-part-destination">
                    <div>
                      <label className={lbl}>{t(lang, "lpw.goods_go_to", "Where will the goods go? *")}</label>
                      <select
                        value={shipmentType}
                        data-testid="lpw-destination"
                        onChange={e => {
                          const nextType = e.target.value;
                          setShipmentType(nextType);
                          setShippingMode(SHIPMENT_TYPE_TO_SHIPPING_MODE[nextType] || "Loading");
                        }}
                        className={inp}
                      >
                        {LP_LOADING_TYPE_OPTIONS.map(o => <option key={o} value={o}>{loadingTypeLabel(o)}</option>)}
                      </select>
                    </div>
                    <div className="grid grid-cols-2 gap-2.5">
                      {loadingFields.includes("warehouse") && (
                        <div className="col-span-2">
                          <label className={lbl}>{t(lang, "lp.wh_master", "Warehouse Master")}</label>
                          <select
                            value={selectedWarehouseId}
                            onChange={e => {
                              const whId = e.target.value;
                              setSelectedWarehouseId(whId);
                              const found = warehousesList.find(w => w.id === whId);
                              setWarehouseName(found ? found.warehouse_name : "");
                            }}
                            className={inp}
                            data-testid="lpw-warehouse"
                          >
                            <option value="">{t(lang, "lp.select_warehouse", "Select Warehouse...")}</option>
                            {warehousesList.map(w => <option key={w.id} value={w.id}>{w.warehouse_name}</option>)}
                          </select>
                        </div>
                      )}
                      {loadingFields.includes("plotNo") && (
                        <div>
                          <label className={lbl}>{t(lang, "lp.warehouse_plot", "Plot / Bay No.")}</label>
                          <input value={warehousePlotNo} onChange={e => setWarehousePlotNo(e.target.value)} className={inp} />
                        </div>
                      )}
                      {loadingFields.includes("transferDate") && (
                        <div>
                          <label className={lbl}>{t(lang, "lpw.transfer_date", "Transfer Date")}</label>
                          <input type="date" value={transferDate} onChange={e => setTransferDate(e.target.value)} className={inp} />
                        </div>
                      )}
                      {loadingFields.includes("warehouseAccount") && (
                        <div className="col-span-2">
                          <label className={lbl}>{t(lang, "lp.wh_account_link", "Link with Warehouse Account *")}</label>
                          <select value={warehouseAccountNo} onChange={e => setWarehouseAccountNo(e.target.value)} className={inp}>
                            <option value="">{t(lang, "lp.wh_account_link", "Link with Warehouse Account *")}</option>
                            {accountsList.map(acc => <option key={acc.id} value={acc.code}>{acc.code} - {acc.name} ({acc.currency})</option>)}
                          </select>
                        </div>
                      )}
                    </div>
                    {shipmentType === "Loading by Truck" && (
                      <p className="text-[11px] text-slate-500">{t(lang, "lpw.loading_screen_note", "Truck, driver and dates are filled in the Loading screen, as the system does today.")}</p>
                    )}
                    {shipmentType === "Export Shipment" && (
                      <p className="rounded-lg border border-amber-200 bg-amber-50/70 p-2 text-[11px] text-amber-800">
                        {t(lang, "lpw.export_note", "Export shipments continue in the Export module (customs, container loading and tracking).")}
                      </p>
                    )}
                  </BkFormPart>
                  </div>

                  {/* Additional charges — chosen from a drop-down; informational rows, never posted silently */}
                  <BkFormPart n={3} title={t(lang, "lp.charges_title", "Additional Charges")} testId="lpw-part-charges">
                    <div>
                      <label className={lbl}>{t(lang, "lpw.add_charge", "Add a charge")}</label>
                      <select
                        value=""
                        data-testid="lpw-add-charge"
                        disabled={!editable}
                        onChange={e => {
                          const kind = e.target.value;
                          if (!kind) return;
                          setExtraCharges(prev => [...prev, { id: `chg-${Date.now()}-${prev.length}`, label: kind === "other" ? "" : chargeLabel(kind), amount: "", allocate: false }]);
                        }}
                        className={inp}
                      >
                        <option value="">{t(lang, "lpw.select", "Select…")}</option>
                        {LP_CHARGE_KINDS.map(k => <option key={k} value={k}>{chargeLabel(k)}</option>)}
                      </select>
                    </div>
                    {extraCharges.length === 0 && (
                      <p className="text-[11px] text-slate-500">{t(lang, "lp.charges_empty", "No additional charges. Add freight, unloading or any other cost for this bill.")}</p>
                    )}
                    {extraCharges.map((c) => (
                      <div key={c.id} className="grid grid-cols-[minmax(0,1fr)_96px_32px] items-center gap-1.5">
                        <input
                          value={c.label}
                          onChange={e => setExtraCharges(prev => prev.map(x => x.id === c.id ? { ...x, label: e.target.value } : x))}
                          placeholder={t(lang, "lp.charge_label_ph", "Charge name (e.g. Freight)")}
                          className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs outline-none min-w-0"
                        />
                        <input
                          type="number"
                          min="0"
                          step="any"
                          value={c.amount}
                          onChange={e => setExtraCharges(prev => prev.map(x => x.id === c.id ? { ...x, amount: e.target.value } : x))}
                          placeholder="0.00"
                          className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs font-mono outline-none text-end min-w-0"
                        />
                        <button
                          type="button"
                          onClick={() => setExtraCharges(prev => prev.filter(x => x.id !== c.id))}
                          aria-label={t(lang, "common.remove", "Remove")}
                          className="h-8 w-8 rounded-lg text-red-500 hover:bg-red-50 text-sm font-black"
                        >
                          &times;
                        </button>
                        <label className="col-span-3 flex items-center gap-1.5 text-[11px] font-bold text-slate-500 cursor-pointer">
                          <input
                            type="checkbox"
                            className="shrink-0 accent-blue-600"
                            style={{ width: 18, height: 18, minWidth: 18, minHeight: 18 }}
                            checked={c.allocate}
                            onChange={e => setExtraCharges(prev => prev.map(x => x.id === c.id ? { ...x, allocate: e.target.checked } : x))}
                          />
                          {t(lang, "lp.charge_allocate", "Add to landed cost")}
                        </label>
                      </div>
                    ))}
                    {extraCharges.length > 0 && (
                      <p className="text-[11px] text-slate-400 leading-relaxed">
                        {t(lang, "lp.charges_info_note", "Charges are recorded on the bill for reference. They are not posted to the ledger and do not change the supplier payable.")}
                      </p>
                    )}
                  </BkFormPart>

                  <BkStepFooter
                    lang={lang}
                    saving={saving}
                    onBack={() => setCurrentStep(2)}
                    onSave={editable ? () => void persistDraft() : undefined}
                    saveLabel={t(lang, "lpw.save_draft", "Save Draft")}
                    saveTestId="lpw-save-draft-3"
                    onNext={() => {
                      const err = validatePaymentForm(currentPaymentForm(), combinedBillCost);
                      if (err) { setWizardNotice({ tone: "err", text: t(lang, err.key as any, err.text) }); return; }
                      setWizardNotice(null);
                      setCurrentStep(4);
                    }}
                    nextTestId="lpw-next-4"
                    className="shadow-none"
                  />
                </div>
              )}

              {stage === "posted" && canCorrect && !correcting && savedRow?.id ? (
                <Button type="button" onClick={() => startCorrection(savedRow)} data-testid="lpw-edit-posted" className="h-10 w-full rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-extrabold">
                  <Edit3 className="h-4 w-4" /> {t(lang, "lpw.edit_posted", "Edit Bill")}
                </Button>
              ) : null}
              {correcting ? (
                <div className="space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-2.5 dark:border-amber-800 dark:bg-amber-950/40" data-testid="lpw-correcting">
                  <p className="text-[11px] font-semibold text-amber-900 dark:text-amber-200">{t(lang, "lpw.correcting_note", "Changes are saved only when you press Transfer & Post. The same Roznamcha entry is updated; no second entry is made.")}</p>
                  <label className={lbl}>{t(lang, "lpw.correction_reason", "Reason for the change *")}</label>
                  <input value={correctionReason} onChange={(e) => setCorrectionReason(e.target.value)} className={inp} data-testid="lpw-correction-reason" />
                </div>
              ) : null}

              {/* STEP 4: VERIFY & TRANSFER — compact action panel */}
              {currentStep === 4 && (
                <div className="space-y-3 animate-in fade-in duration-200" data-testid="lpw-actions">
                  {/* Mandatory payment-condition confirmation (must match the bill; no conflicting value can be posted) */}
                  <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
                    <label className={lbl}>{t(lang, "lpw.confirm_condition", "Confirm Payment Condition *")}</label>
                    <select
                      value={confirmCondition}
                      disabled={!editable && stage !== "awaiting_posting"}
                      onChange={e => { setConfirmCondition(e.target.value); setVerifyConfirmed(false); }}
                      className={inp}
                      data-testid="lpw-confirm-condition"
                    >
                      <option value="">{t(lang, "lpw.select", "Select…")}</option>
                      {LP_CONDITIONS.map(c => <option key={c} value={c}>{condLabel(c)}</option>)}
                    </select>
                    {confirmCondition && confirmCondition !== lpCondition ? (
                      <p className="text-[11px] font-semibold text-rose-600" data-testid="lpw-confirm-mismatch">
                        {t(lang, "lpw.confirm_mismatch", "Does not match this bill's payment condition:")} {condLabel(lpCondition)}
                      </p>
                    ) : null}
                    <Button
                      type="button"
                      data-testid="lpw-confirm-verify"
                      disabled={confirmCondition !== lpCondition || (stage === "posted" && !correcting)}
                      onClick={() => {
                        const err = validatePaymentForm(currentPaymentForm(), combinedBillCost);
                        if (err) { setWizardNotice({ tone: "err", text: t(lang, err.key as any, err.text) }); return; }
                        if (draftItems.length === 0) { setWizardNotice({ tone: "err", text: t(lang, "lp.validation_goods_item", "Please select or enter at least one Goods Item before continuing.") }); return; }
                        setVerifyConfirmed(true);
                        setWizardNotice({ tone: "ok", text: t(lang, "lpw.verified_ok", "Bill verified. You can transfer it now.") });
                      }}
                      className={cn("h-10 w-full rounded-xl text-[13px] font-bold text-white", verifyConfirmed ? "bg-emerald-600 hover:bg-emerald-700" : "bg-blue-700 hover:bg-blue-800")}
                    >
                      <ShieldCheck className="h-3.5 w-3.5" /> {verifyConfirmed ? t(lang, "lpw.verified", "Verified") : t(lang, "lpw.confirm_verify", "Confirm & Verify")}
                    </Button>
                  </div>

                  <div className="grid grid-cols-1 gap-2">
                    <Button type="button" variant="outline" disabled={!savedRow} onClick={() => savedRow && setSelectedRowForVoucher(savedRow)} className="h-10 rounded-xl text-[13px] font-bold" data-testid="lpw-view-voucher">
                      <Eye className="h-4 w-4" /> {t(lang, "lpw.view_voucher", "View Voucher")}
                    </Button>
                    <Button type="button" variant="outline" onClick={() => printDomFragmentViaModal("printable-lp-voucher", t(lang, "lp.print_voucher", "Print Voucher"))} className="h-10 rounded-xl text-[13px] font-bold" data-testid="lpw-print">
                      <Printer className="h-4 w-4" /> {t(lang, "lpw.print_pdf", "Print / PDF")}
                    </Button>
                    {stage !== "pending" && savedRow?.id ? (
                      <Button type="button" variant="outline" onClick={() => router.push(`/dashboard/purchase/local-purchase-transfer-payment?billId=${savedRow.id}`)} className="h-10 rounded-xl text-[13px] font-bold text-blue-700" data-testid="lpw-open-transfer-payment">
                        {t(lang, "lpw.open_transfer_payment", "Open in Transfer Payment")} <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" />
                      </Button>
                    ) : null}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
          {currentStep === 4 ? (
            <PostingHistoryCard
              lang={lang}
              purchaseId={savedRow?.id ?? null}
              refreshKey={historyRefresh}
              paymentHref={savedRow && stage !== "pending" ? localPurchasePaymentHref(localPurchasePaymentRoute(savedRow.payment_mode), String(bookingNumberOf(savedRow) || "")) : null}
              loadingHref={savedRow && stage === "posted" ? `/dashboard/purchase/local-purchase-loading?billId=${savedRow.id}` : null}
            />
          ) : null}
          </div>
          {/* Right column: three information cards + the step's own content */}
          <div className="min-w-0 space-y-3">
            {wizardNotice ? (
              <div role="status" data-testid="lpw-notice" data-tone={wizardNotice.tone}
                className={cn("flex items-start justify-between gap-2 rounded-xl border px-3 py-2 text-[12px] font-semibold",
                  wizardNotice.tone === "ok" ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200" : "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200")}>
                <span>{wizardNotice.text}</span>
                <button type="button" onClick={() => setWizardNotice(null)} aria-label={t(lang, "pa.close", "Close")}><X className="h-3.5 w-3.5" /></button>
              </div>
            ) : null}

            {currentStep !== 4 && currentStep !== 5 ? (
              <>
                {infoCards}

                {currentStep === 1 && (
                  <>
                    <GoodsTable lang={lang} items={draftItems} currency={purchaseCurrency} compact />
                    {bottomCards}
                  </>
                )}

                {currentStep === 2 && (
                  <GoodsTable
                    lang={lang}
                    items={draftItems}
                    currency={purchaseCurrency}
                    onEdit={editable ? editGoodsLine : undefined}
                    onDelete={editable ? (item) => setDraftItems(prev => prev.filter(i => i.id !== item.id)) : undefined}
                  />
                )}
                {currentStep === 2 && bottomCards}

                {currentStep === 3 && (
                  <>
                    <GoodsTable lang={lang} items={draftItems} currency={purchaseCurrency} compact />
                    <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                      <ReportCard lang={lang} testId="lpw-report-loading" accent="blue" icon={ReportIcons.loading} title={t(lang, "lpw.report_loading", "Loading Details & Report")}
                        rows={loadingRows} report={lpReports.loading} editable={editable} onSave={(txt) => saveReport("loading", txt)} />
                      <ReportCard lang={lang} testId="lpw-report-payment" accent="emerald" icon={ReportIcons.payment} title={t(lang, "lpw.report_payment", "Payment Details & Report")}
                        rows={paymentRows} report={lpReports.payment} editable={editable} onSave={(txt) => saveReport("payment", txt)} />
                      <ReportCard lang={lang} testId="lpw-report-goods" accent="violet" icon={ReportIcons.goods} title={t(lang, "lpw.report_goods", "Goods Quantity Summary & Report")}
                        rows={goodsRows} report={lpReports.goods} editable={editable} onSave={(txt) => saveReport("goods", txt)} />
                    </div>
                    <ReportCard lang={lang} testId="lpw-report-final" full accent="slate" icon={ReportIcons.final} title={t(lang, "lpw.report_final", "Final Purchase & Contract Report")}
                      report={lpReports.final} editable={editable} onSave={(txt) => saveReport("final", txt)}
                      placeholder={t(lang, "lpw.final_placeholder", "Write the final report, purchase narration or contract terms…")} />
                  </>
                )}
              </>
            ) : (
              /* STEP 4 — invoice / print-preview layout: narrower and taller, every report read-only */
              <div id="printable-lp-voucher" data-testid="lpw-invoice" className="mx-auto w-full max-w-[940px] space-y-4 rounded-2xl border border-slate-300 bg-white p-4 shadow-[0_10px_30px_-18px_rgba(15,23,42,0.45)] sm:p-6 dark:border-slate-700 dark:bg-slate-900">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b-2 border-slate-800 pb-3 dark:border-slate-200">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-700 text-sm font-black text-white">LP</div>
                    <div>
                      <h2 className="text-[15px] font-black text-slate-900 dark:text-slate-50">{t(lang, "lp.voucher_title", "Local Purchase Booking Voucher")}</h2>
                      <p className="text-[11.5px] text-slate-500">{[activeBranch?.companyName, billInfo.countryBranch].filter(Boolean).join(" · ")}</p>
                    </div>
                  </div>
                  <div className="text-end text-[11.5px]">
                    <div className="font-mono font-bold text-slate-800 dark:text-slate-100">{billInfo.bookingNo || "—"}</div>
                    <div className="text-slate-500">{billInfo.date}</div>
                    <span className="mt-1 inline-block rounded-md border border-slate-300 px-1.5 py-0.5 text-[10.5px] font-bold">{billInfo.status}</span>
                  </div>
                </div>
                {infoCards}
                <GoodsTable lang={lang} items={draftItems} currency={purchaseCurrency} />
                <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                  <ReportCard lang={lang} testId="lpw-ro-loading" accent="blue" icon={ReportIcons.loading} title={t(lang, "lpw.report_loading_short", "Loading Report")} rows={loadingRows} report={lpReports.loading} editable={false} />
                  <ReportCard lang={lang} testId="lpw-ro-payment" accent="emerald" icon={ReportIcons.payment} title={t(lang, "lpw.report_payment_short", "Payment Report")} rows={paymentRows} report={lpReports.payment} editable={false} />
                  <ReportCard lang={lang} testId="lpw-ro-goods" accent="violet" icon={ReportIcons.goods} title={t(lang, "lpw.report_goods_short", "Goods Quantity Report")} rows={goodsRows} report={lpReports.goods} editable={false} />
                </div>
                <ReportCard lang={lang} testId="lpw-ro-final" full accent="slate" icon={ReportIcons.final} title={t(lang, "lpw.report_final", "Final Purchase & Contract Report")} report={lpReports.final} editable={false} />

                {(extraCharges.length > 0 || landedLines.length > 0) && extraCharges.length > 0 ? (
                  <PanelCard accent="amber" title={t(lang, "lp.landed_title", "Charges & Landed Cost")}>
                    {extraCharges.map(c => (
                      <KV key={c.id} label={`${c.label || t(lang, "lp.charge_unnamed", "Charge")}${c.allocate ? ` · ${t(lang, "lp.charge_allocate", "Add to landed cost")}` : ""}`} value={`${purchaseCurrency} ${fmtAmount(Number(c.amount) || 0)}`} />
                    ))}
                    <KV label={t(lang, "lp.grand_total", "Grand Total")} value={`${purchaseCurrency} ${fmtAmount(grandTotalWithCharges)}`} strong tone="emerald" />
                    <p className="mt-1 text-[10.5px] text-slate-400">{t(lang, "lp.landed_note", "Landed cost is a costing view only. The posted journal below uses the goods bill amount.")}</p>
                  </PanelCard>
                ) : null}

                <div className="grid grid-cols-3 gap-4 border-t border-slate-200 pt-6 text-center text-[11px] dark:border-slate-800">
                  <div className="border-t border-slate-300 pt-1.5"><span className="block font-bold">{session.fullName || session.email || "—"}</span><span className="text-slate-400">{t(lang, "lpw.sign_prepared", "Prepared By")}</span></div>
                  <div className="border-t border-slate-300 pt-1.5"><span className="block font-bold">&nbsp;</span><span className="text-slate-400">{t(lang, "lpw.sign_checked", "Checked By")}</span></div>
                  <div className="border-t border-slate-300 pt-1.5"><span className="block font-bold">&nbsp;</span><span className="text-slate-400">{t(lang, "lpw.sign_approved", "Approved By")}</span></div>
                </div>
              </div>
            )}

            {currentStep === 4 ? (
              <div data-testid="lpw-step4-footer" className={cn(bkCardClass, "flex flex-wrap items-center justify-end gap-2 p-2")}>
                <Button type="button" variant="outline" disabled={!editable} onClick={() => setCurrentStep(3)} className="h-10 min-w-[140px] flex-1 rounded-xl text-[13px] font-bold sm:flex-none" data-testid="lpw-back-edit">
                  <ArrowLeft className="h-4 w-4 rtl:rotate-180" /> {t(lang, "lpw.back_to_edit", "Back to Edit")}
                </Button>
                <Button type="button" variant="outline" disabled={saving || !editable} onClick={() => void persistDraft()} className="h-10 min-w-[140px] flex-1 rounded-xl text-[13px] font-bold sm:flex-none" data-testid="lpw-save-draft-4">
                  <FileText className="h-4 w-4" /> {t(lang, "lpw.save_draft", "Save Draft")}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  data-testid="lpw-transfer-review"
                  disabled={saving || !verifyConfirmed || stage !== "pending"}
                  onClick={() => setShowPostConfirm("review")}
                  className="h-10 min-w-[160px] flex-1 rounded-xl text-[13px] font-bold sm:flex-none"
                >
                  {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} {t(lang, "lp.queue_transfer", "Transfer for Review")}
                </Button>
                <Button
                  type="button"
                  data-testid="lpw-transfer-post"
                  disabled={saving || !verifyConfirmed || (stage === "posted" && !correcting)}
                  onClick={() => setShowPostConfirm("post")}
                  className="h-10 min-w-[160px] flex-1 rounded-xl bg-blue-700 text-[13px] font-bold text-white hover:bg-blue-800 sm:flex-none"
                >
                  {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />} {t(lang, "lpw.transfer_post", "Transfer & Post")}
                </Button>
              </div>
            ) : null}


          </div>
        </div>
      </form>

    ) : (
      <LocalPurchaseGlobalRegisterView
        purchases={purchases}
        loading={loadingHistory}
        loadFailed={Boolean(historyLoadError)}
        onRefresh={loadHistory}
        countryBranches={countryBranches}
        cityBranches={cityBranches}
        session={session}
        onNewPurchase={openNewPurchase}
        onEditPurchase={(p) => {
          // "Edit Purchase" on a posted bill opens it straight in Edit mode for an admin (same Roznamcha entry is updated on
          // Transfer & Post); others still open the posted record read-only.
          if (postingStage(p) === "posted" && canCorrect) startCorrection(p); else loadRowIntoForm(p);
        }}
        onViewVoucher={(p) => {
          setSelectedRowForVoucher(p);
        }}
        onInvoiceTemplates={setInvoiceGalleryRow}
        onDeletePurchase={async (id) => {
          try {
            const res = await fetch("/api/erp/purchases/local-purchase?id=" + encodeURIComponent(id), { method: "DELETE" });
            const data = await res.json();
            if (!res.ok || !data.ok) throw new Error(data.error?.message || "Failed to delete.");
            setPurchases((prev) => prev.filter((p) => p.id !== id));
          } catch (err: any) {
            alert(err.message);
          }
        }}
      />
    )}
      {/* Modal: Select Working Location Scope */}
      {isScopeModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs animate-in fade-in">
          <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl border border-slate-200 space-y-5">
            <div className="flex justify-between items-center border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-sm font-black text-slate-800 uppercase flex items-center gap-2">
                  <Building2 className="h-4 w-4 text-blue-600" /> {t(lang, "lp.scope_modal_title", "SELECT WORKING LOCATION SCOPE")}
                </h3>
                <p className="text-[11px] text-slate-500 font-medium mt-0.5">{t(lang, "lp.scope_modal_desc", "Please select the Country, Branch, and City Branch before creating bill.")}</p>
              </div>
              <button onClick={() => setIsScopeModalOpen(false)} className="text-slate-400 hover:text-slate-600">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">{t(lang, "lp.country_required", "Country *")}</label>
                <select
                  value={scopeCountryId}
                  onChange={e => {
                    const cId = e.target.value;
                    setScopeCountryId(cId);
                    // Auto-select first branch of this country
                    const firstBranch = countryBranches.find((cb: any) => String(cb.countryId || cb.country_id) === String(cId));
                    const newBranchId = firstBranch?.id || "";
                    setScopeBranchId(newBranchId);
                    // Auto-select first city of that branch
                    const firstCity = cityBranches.find((c: any) => String(c.countryBranchId || c.country_branch_id) === String(newBranchId));
                    setScopeCityBranchId(firstCity?.id || "");
                  }}
                  className="w-full h-10 rounded-xl border border-slate-200 px-3 text-xs font-bold outline-none focus:border-blue-500 bg-slate-50"
                >
                  <option value="">{t(lang, "lp.select_country_ph", "Select Country…")}</option>
                  {countryOptions.map(c => <option key={c.id} value={c.id}>{localizeCountryName(c.name, lang)}</option>)}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">{t(lang, "lp.country_branch", "Country Branch *")}</label>
                <select
                  value={scopeBranchId}
                  onChange={e => {
                    const newBranchId = e.target.value;
                    setScopeBranchId(newBranchId);
                    // Auto-select first city of this branch
                    const firstCity = cityBranches.find((c: any) => String(c.countryBranchId || c.country_branch_id) === String(newBranchId));
                    setScopeCityBranchId(firstCity?.id || "");
                  }}
                  className="w-full h-10 rounded-xl border border-slate-200 px-3 text-xs font-bold outline-none focus:border-blue-500 bg-slate-50"
                >
                  <option value="">{t(lang, "lp.select_branch_ph", "Select Branch…")}</option>
                  {scopeFilteredBranches.map(b => (
                    <option key={b.id} value={b.id}>{b.name} ({b.code})</option>
                  ))}
                </select>
                {scopeFilteredBranches.length === 0 && scopeCountryId && (
                  <p className="text-[11px] text-red-500 font-bold mt-1">{t(lang, "lp.no_branches_for_country", "No branches found for this country.")}</p>
                )}
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">{t(lang, "lp.city_branch", "City Branch")}</label>
                <select
                  value={scopeCityBranchId}
                  onChange={e => setScopeCityBranchId(e.target.value)}
                  className="w-full h-10 rounded-xl border border-slate-200 px-3 text-xs font-bold outline-none focus:border-blue-500 bg-slate-50"
                >
                  <option value="">{t(lang, "lp.sel_city_branch", "Select City Branch...")}</option>
                  {scopeCityBranches.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
                {scopeCityBranches.length === 0 && scopeBranchId && (
                  <p className="text-[11px] text-slate-400 font-bold mt-1">{t(lang, "lp.no_city_branches", "No city branches for this branch.")}</p>
                )}
              </div>
            </div>

            <div className="flex gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsScopeModalOpen(false)}
                className="w-1/2 h-9 rounded-xl text-xs font-bold"
              >
                {t(lang, "common.cancel", "Cancel")}
              </Button>
              <Button
                type="button"
                disabled={!scopeCountryId || !scopeBranchId || (scopeCityBranches.length > 0 && !scopeCityBranches.some((branch) => branch.id === scopeCityBranchId))}
                onClick={() => {
                  setSelectedCountryId(scopeCountryId);
                  setSelectedBranchId(scopeBranchId);
                  setSelectedCityBranchId(scopeCityBranchId);
                  setDraftItems([]);
                  resetItemFields();
                  setIsScopeModalOpen(false);
                  setEditingPurchaseId(null);
                  setIsFormOpen(true);
                  setCurrentStep(1);
                }}
                className="w-1/2 h-9 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-black uppercase tracking-wider shadow-md shadow-blue-100"
              >
                {t(lang, "lp.btn_confirm_scope", "Confirm Scope")}
              </Button>
            </div>
          </div>
        </div>
      )}

      {showPostConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-slate-900 p-5 shadow-2xl border border-slate-200 dark:border-slate-700 space-y-3">
            <h3 className="text-sm font-black text-slate-900 dark:text-slate-100">
              {showPostConfirm === "post" ? t(lang, "lpw.post_title", "Transfer & Post this bill?") : t(lang, "lp.queue_title", "Transfer this bill for review?")}
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {showPostConfirm === "post"
                ? t(lang, "lpw.post_body", "The bill is transferred and posted once to Business Roznamcha (DR purchase, CR supplier). It cannot be posted again.")
                : t(lang, "lp.queue_body", "This sends the bill to Transfer Payment for verification. Roznamcha and ledger posting happens there after review.")}
            </p>
            <div className="rounded-lg bg-slate-50 dark:bg-slate-800 p-2.5 text-xs space-y-1">
              <div className="flex justify-between"><span className="text-slate-500">{t(lang, "lp.total_goods_lines", "Goods Items")}</span><strong>{draftItems.length}</strong></div>
              <div className="flex justify-between"><span className="text-slate-500">{t(lang, "lp.final_amount_auto", "Final Amount")}</span><strong className="font-mono">{purchaseCurrency} {fmtMoney(combinedBillCost)}</strong></div>
            </div>
            <div className="grid grid-cols-2 gap-2 pt-1">
              <Button type="button" variant="outline" onClick={() => setShowPostConfirm(false)} className="h-9 text-xs font-bold">
                {t(lang, "common.cancel", "Cancel")}
              </Button>
              <Button type="button" disabled={saving} data-testid="lpw-confirm-transfer" onClick={() => transferBill(showPostConfirm === "post")} className="h-9 text-xs font-black bg-emerald-600 hover:bg-emerald-700 text-white">
                {showPostConfirm === "post" ? t(lang, "lpw.confirm_post", "Confirm Transfer & Post") : t(lang, "lp.queue_confirm", "Confirm Transfer")}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Modal 1: Add New Goods Master */}
      {isAddingGoodsModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-xs animate-in fade-in">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex justify-between items-center border-b border-slate-100 pb-3">
              <h3 className="text-sm font-black text-slate-800 uppercase flex items-center gap-2">
                <Package className="h-4 w-4 text-blue-600" /> {t(lang, "lp.create_goods_title", "CREATE NEW GOODS MASTER")}
              </h3>
              <button onClick={() => setIsAddingGoodsModal(false)} className="text-slate-400 hover:text-slate-600">
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCreateGoodsMaster} className="space-y-4">
              <div>
                <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">{t(lang, "lp.goods_item_name", "Goods Item Name *")}</label>
                <input
                  required
                  autoFocus
                  value={newGoodsNameInput}
                  onChange={e => setNewGoodsNameInput(e.target.value)}
                  placeholder={th("e.g. CASHEW NUTS")}
                  className="w-full h-10 rounded-xl border border-slate-200 px-3 text-xs font-semibold outline-none focus:border-blue-500"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">{t(lang, "lp.col_chassis_hs", "Chassis / HS Code")}</label>
                <input
                  value={newChsCodeInput}
                  onChange={e => setNewChsCodeInput(e.target.value)}
                  placeholder={th("e.g. CHS-9812")}
                  className="w-full h-10 rounded-xl border border-slate-200 px-3 text-xs font-mono outline-none focus:border-blue-500"
                />
              </div>

              <div className="flex gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setIsAddingGoodsModal(false)}
                  className="w-1/2 h-9 rounded-xl text-xs font-bold"
                >
                  {t(lang, "common.cancel", "Cancel")}
                </Button>
                <Button
                  type="submit"
                  disabled={submittingNewGoods}
                  className="w-1/2 h-9 rounded-xl bg-blue-600 text-white text-xs font-bold"
                >
                  {t(lang, "lp.btn_save_goods", "Save Goods")}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 1b: Edit Goods Master */}
      {isEditingGoodsModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-xs animate-in fade-in">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex justify-between items-center border-b border-slate-100 pb-3">
              <h3 className="text-sm font-black text-slate-800 uppercase flex items-center gap-2">
                <Pencil className="h-4 w-4 text-blue-600" /> {th("EDIT GOODS MASTER")}
              </h3>
              <button onClick={() => { setIsEditingGoodsModal(false); setEditGoodsTarget(null); }} className="text-slate-400 hover:text-slate-600">
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleEditGoodsMaster} className="space-y-4">
              <div>
                <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">{t(lang, "lp.goods_item_name", "Goods Item Name *")}</label>
                <input
                  required
                  autoFocus
                  value={editGoodsNameInput}
                  onChange={e => setEditGoodsNameInput(e.target.value)}
                  className="w-full h-10 rounded-xl border border-slate-200 px-3 text-xs font-semibold outline-none focus:border-blue-500"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">{t(lang, "lp.col_chassis_hs", "Chassis / HS Code")}</label>
                <input
                  value={editChsCodeInput}
                  onChange={e => setEditChsCodeInput(e.target.value)}
                  className="w-full h-10 rounded-xl border border-slate-200 px-3 text-xs font-mono outline-none focus:border-blue-500"
                />
              </div>

              <div className="flex gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => { setIsEditingGoodsModal(false); setEditGoodsTarget(null); }}
                  className="w-1/2 h-9 rounded-xl text-xs font-bold"
                >
                  {t(lang, "common.cancel", "Cancel")}
                </Button>
                <Button
                  type="submit"
                  disabled={submittingEditGoods}
                  className="w-1/2 h-9 rounded-xl bg-blue-600 text-white text-xs font-bold"
                >
                  {t(lang, "lp.btn_update_goods", "Update Goods")}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 2: Add Brand */}
      {isAddingBrandModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-xs animate-in fade-in">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex justify-between items-center border-b border-slate-100 pb-3">
              <h3 className="text-sm font-black text-slate-800 uppercase flex items-center gap-2">
                <Tag className="h-4 w-4 text-blue-600" /> {th("ADD BRAND VARIATION")}
              </h3>
              <button onClick={() => setIsAddingBrandModal(false)} className="text-slate-400 hover:text-slate-600">
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCreateBrandVariation} className="space-y-4">
              <div>
                <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">{t(lang, "lp.new_brand_name", "New Brand Name *")}</label>
                <input
                  required
                  autoFocus
                  value={newBrandInput}
                  onChange={e => setNewBrandInput(e.target.value)}
                  placeholder={th("e.g. AL-KHAIR")}
                  className="w-full h-10 rounded-xl border border-slate-200 px-3 text-xs font-semibold outline-none"
                />
              </div>

              <div className="flex gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setIsAddingBrandModal(false)}
                  className="w-1/2 h-9 rounded-xl text-xs font-bold"
                >
                  {t(lang, "common.cancel", "Cancel")}
                </Button>
                <Button
                  type="submit"
                  disabled={submittingNewBrand}
                  className="w-1/2 h-9 rounded-xl bg-blue-600 text-white text-xs font-bold"
                >
                  {t(lang, "lp.btn_save_brand", "Save Brand")}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 3: Add Size */}
      {isAddingSizeModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-xs animate-in fade-in">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex justify-between items-center border-b border-slate-100 pb-3">
              <h3 className="text-sm font-black text-slate-800 uppercase flex items-center gap-2">
                <Layers className="h-4 w-4 text-blue-600" /> {th("ADD SIZE VARIATION")}
              </h3>
              <button onClick={() => setIsAddingSizeModal(false)} className="text-slate-400 hover:text-slate-600">
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCreateSizeVariation} className="space-y-4">
              <div>
                <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">{t(lang, "lp.new_size_name", "New Size Name *")}</label>
                <input
                  required
                  autoFocus
                  value={newSizeInput}
                  onChange={e => setNewSizeInput(e.target.value)}
                  placeholder={th("e.g. 50KG STANDARD")}
                  className="w-full h-10 rounded-xl border border-slate-200 px-3 text-xs font-semibold outline-none"
                />
              </div>

              <div className="flex gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setIsAddingSizeModal(false)}
                  className="w-1/2 h-9 rounded-xl text-xs font-bold"
                >
                  {t(lang, "common.cancel", "Cancel")}
                </Button>
                <Button
                  type="submit"
                  disabled={submittingNewSize}
                  className="w-1/2 h-9 rounded-xl bg-blue-600 text-white text-xs font-bold"
                >
                  {t(lang, "lp.btn_save_size", "Save Size")}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Printable A4 Voucher Modal from registry log list */}
      {selectedRowForVoucher && (
        <A4DocumentViewer
          isOpen
          onClose={() => setSelectedRowForVoucher(null)}
          fit="page"
          icon={<FileText className="h-4 w-4 text-blue-600" />}
          title={<>{th("VOUCHER DETAILS FOR")} LP-{selectedRowForVoucher.id?.slice(0, 5).toUpperCase()}</>}
          actions={
            <>

                {selectedRowForVoucher.status === "accepted" && (
                  <Button
                    onClick={() => router.push(`/dashboard/purchase/local-purchase-transfer-payment?billId=${selectedRowForVoucher.id}`)}
                    className="h-8 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black flex items-center gap-1 shadow-sm"
                  >
                    <Send className="h-3.5 w-3.5" /> {t(lang, "lp.review_transfer", "Review Transfer")}
                  </Button>
                )}
                {/* Invoice Template Gallery — opens the SAME shared modal used by Purchase Booking. */}
                <Button
                  type="button"
                  onClick={() => setInvoiceGalleryRow(selectedRowForVoucher)}
                  data-testid="lp-print-invoice"
                  className="h-8 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1 shadow-sm"
                >
                  <FileText className="h-3.5 w-3.5" /> {t(lang, "invtpl.invoice_templates", "Invoice Templates")}
                </Button>
                {selectedRowForVoucher.status !== "draft" && (
                  <Button
                    type="button"
                    onClick={() => {
                      const id = selectedRowForVoucher.id;
                      setSelectedRowForVoucher(null);
                      router.push(`/dashboard/purchase/local-purchase/${id}/goods-transfer`);
                    }}
                    className="h-8 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1 shadow-sm"
                  >
                    <Package className="h-3.5 w-3.5" /> {th("Transfer & Loading (4 Actions)")}
                  </Button>
                )}
                {(selectedRowForVoucher.status === "draft" || isSuperAdmin) && (
                  <Button
                    type="button"
                    onClick={() => {
                      const row = selectedRowForVoucher;
                      setSelectedRowForVoucher(null);
                      if (postingStage(row) === "posted") startCorrection(row); else loadRowIntoForm(row);
                    }}
                    className="h-8 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1 shadow-sm"
                  >
                    <Edit3 className="h-3.5 w-3.5" /> {th("Edit")}
                  </Button>
                )}
                <Button
                  onClick={() => printDomFragmentViaModal("printable-modal-voucher", "Voucher")}
                  className="h-8 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1"
                >
                  <Printer className="h-3.5 w-3.5" /> {th("Print")}
                </Button>
            </>
          }
        >

            <div id="printable-modal-voucher" className="bg-white space-y-4 font-sans text-xs">

              {/* UAE-specific invoice format */}
              {(() => {
                const rowCountry = selectedRowForVoucher.countryName || selectedRowForVoucher.country_name || activeBranch?.countryName || activeBranch?.country_name || "";
                const isUAE = isUaeCountryName(rowCountry);
                const rowFinalCost = Number(selectedRowForVoucher.finalCost || selectedRowForVoucher.final_cost || 0);
                const rowTaxAmt = Number(selectedRowForVoucher.taxAmount || selectedRowForVoucher.tax_amount || 0);
                const rowSubtotal = Math.max(rowFinalCost - rowTaxAmt, 0);
                const rowGrossWt = Number(selectedRowForVoucher.grossWeight || selectedRowForVoucher.gross_weight || selectedRowForVoucher.quantityKgs || selectedRowForVoucher.quantity_kgs || 0);
                const rowNetWt = Number(selectedRowForVoucher.netWeight || selectedRowForVoucher.net_weight || 0);
                const rowQty = Number(selectedRowForVoucher.quantityKgs || selectedRowForVoucher.quantity_kgs || 0);
                const rowDate = new Date(selectedRowForVoucher.createdAt || selectedRowForVoucher.created_at || Date.now()).toLocaleDateString("en-GB");
                const rowCurrency = selectedRowForVoucher.localCurrency || selectedRowForVoucher.local_currency || "AED";
                const rowVatPercent = Number(selectedRowForVoucher.taxPercentage || selectedRowForVoucher.tax_percentage || 5);
                const rowFreight = Number(selectedRowForVoucher.freightCharges || selectedRowForVoucher.freight_charges || selectedRowForVoucher.loadingCharges || selectedRowForVoucher.loading_charges || 0);
                const rowRoundOff = Number(selectedRowForVoucher.roundOff || selectedRowForVoucher.round_off || 0);
                const rowGrandTotal = rowFinalCost + rowFreight + rowRoundOff;
                const rowUnit = selectedRowForVoucher.quantityName || selectedRowForVoucher.quantity_name || "Bags";
                const rowUnitPrice = Number(selectedRowForVoucher.purchaseRate || selectedRowForVoucher.purchase_rate || 0);
                const voucherRef = selectedRowForVoucher.invoiceNo || selectedRowForVoucher.invoice_no || selectedRowForVoucher.journal_serial_no || selectedRowForVoucher.serial_no || selectedRowForVoucher.serialNo || `LP-${selectedRowForVoucher.id?.slice(0,5).toUpperCase()}`;
                const companyName = selectedRowForVoucher.companyName || selectedRowForVoucher.company_name || activeBranch?.companyName || activeBranch?.company_name || activeBranch?.branding_company_name || "";
                const branchName = selectedRowForVoucher.branchName || selectedRowForVoucher.branch_name || activeBranch?.name || "";
                const officeAddress = selectedRowForVoucher.officeAddress || selectedRowForVoucher.office_address || activeBranch?.fullAddress || activeBranch?.full_address || activeBranch?.address || "";
                const officePhone = activeBranch?.phone || activeBranch?.phoneNumber || activeBranch?.phone_number || activeBranch?.mobile || activeBranch?.mobileNumber || activeBranch?.mobile_number || "—";
                const officeEmail = activeBranch?.email || activeBranch?.emailAddress || activeBranch?.email_address || "—";
                const trnNumber = activeBranch?.trnNumber || activeBranch?.trn_number || activeBranch?.vatNumber || activeBranch?.vat_number || "—";
                const supplierName = selectedRowForVoucher.supplierName || selectedRowForVoucher.supplier_name || "—";
                const supplierCountryName = selectedRowForVoucher.originCountryName || selectedRowForVoucher.origin_country_name || activeBranch?.countryName || "";
                const paymentMethod = selectedRowForVoucher.paymentMode || selectedRowForVoucher.payment_mode || "—";
                const shippingMode = selectedRowForVoucher.shippingMode || selectedRowForVoucher.shipping_mode || "—";
                const goodsName = selectedRowForVoucher.goodsName || selectedRowForVoucher.goods_name || "—";
                const hsCode = selectedRowForVoucher.hsCode || selectedRowForVoucher.hs_code || selectedRowForVoucher.chassisCode || selectedRowForVoucher.chassis_code || "-";
                const brandName = selectedRowForVoucher.brand || "-";
                const sizeName = selectedRowForVoucher.size || selectedRowForVoucher.sizeName || selectedRowForVoucher.size_name || "-";
                if (isUAE) {
                  return (
                    // The A4-format invoice below is a fixed 794px (A4 @96dpi) layout by
                    // design — Phase 13 forbids reflowing it for phones, since that would
                    // no longer match the official printed document. On a narrow screen
                    // this wrapper lets the user pan across it instead of the content
                    // clipping or forcing the whole modal to scroll sideways; print output
                    // is unaffected (printDomFragmentViaModal clones into its own print
                    // document, and print:max-w-none below already governs paper output).
                    <div className="overflow-x-auto print:overflow-visible">
                    <div className="mx-auto max-w-[794px] space-y-4 bg-white text-[11px] text-slate-800 print:max-w-none print:text-[11px]">
                      <div className="overflow-hidden rounded-2xl border border-slate-300">
                        <div className="grid grid-cols-[88px_1fr_210px] gap-4 bg-slate-950 p-5 text-white">
                          <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-white text-xl font-black text-slate-950">{th("LOGO")}</div>
                          <div className="space-y-1">
                            <h2 className="text-xl font-black uppercase tracking-[0.18em]">{t(lang, "lp.tax_invoice", "Tax Invoice")}</h2>
                            <p className="text-sm font-extrabold uppercase tracking-wide">{companyName}</p>
                            <p className="text-[11px] text-slate-300">{branchName}</p>
                            <p className="max-w-lg text-[11px] leading-4 text-slate-300">{officeAddress}</p>
                          </div>
                          <div className="space-y-1 text-right text-[11px]">
                            <p>{t(lang, "lp.f_invoice_no", "Invoice No:")} <span className="font-mono font-black text-white">{voucherRef}</span></p>
                            <p>{t(lang, "lp.f_invoice_date", "Invoice Date:")} <span className="font-mono font-bold">{rowDate}</span></p>
                            <p>{t(lang, "lp.f_payment_method", "Payment Method:")} <span className="font-bold">{paymentMethod}</span></p>
                            <p>{t(lang, "lp.f_phone", "Phone:")} <span className="font-bold">{officePhone}</span></p>
                            <p>{t(lang, "lp.f_email", "Email:")} <span className="font-bold">{officeEmail}</span></p>
                            <p className="rounded-lg bg-white/10 px-2 py-1 font-bold text-blue-100">TRN / VAT: {trnNumber}</p>
                          </div>
                        </div>

                        <div className="grid grid-cols-3 gap-3 border-b border-slate-200 bg-slate-50 p-4">
                          <div className="rounded-xl border border-slate-200 bg-white p-3">
                            <p className="mb-2 text-[11px] font-black uppercase tracking-[0.14em] text-slate-500">{t(lang, "lp.hdr_supplier_details", "Supplier Details")}</p>
                            <p className="text-sm font-black text-slate-900">{supplierName}</p>
                            <p className="mt-1 text-slate-500">{t(lang, "lp.f_country", "Country:")} {supplierCountryName || ""}</p>
                            <p className="text-slate-500">{t(lang, "lp.f_invoice_currency", "Invoice Currency:")} <span className="font-bold text-slate-800">{rowCurrency}</span></p>
                          </div>
                          <div className="rounded-xl border border-slate-200 bg-white p-3">
                            <p className="mb-2 text-[11px] font-black uppercase tracking-[0.14em] text-slate-500">{t(lang, "lp.delivery_warehouse", "Delivery / Warehouse")}</p>
                            <p>{t(lang, "lp.f_transaction_type", "Transaction Type:")} <span className="font-bold">{shippingMode}</span></p>
                            <p>{t(lang, "lp.f_warehouse", "Warehouse:")} <span className="font-bold">{selectedRowForVoucher.warehouseName || selectedRowForVoucher.warehouse_name || "-"}</span></p>
                            <p>{t(lang, "lp.f_truck_no", "Truck No:")} <span className="font-mono font-bold text-indigo-700">{selectedRowForVoucher.truckNo || selectedRowForVoucher.truck_no || "-"}</span></p>
                          </div>
                          <div className="rounded-xl border border-slate-200 bg-white p-3">
                            <p className="mb-2 text-[11px] font-black uppercase tracking-[0.14em] text-slate-500">{t(lang, "lp.invoice_control", "Invoice Control")}</p>
                            <p>{t(lang, "lp.f_branch", "Branch:")} <span className="font-bold">{branchName}</span></p>
                            <p>{t(lang, "lp.f_document_ref", "Document Ref:")} <span className="font-mono font-bold">{voucherRef}</span></p>
                            <p>{t(lang, "lp.f_status", "Status:")} <span className="rounded-full bg-emerald-50 px-2 py-0.5 font-bold text-emerald-700">{t(lang, "lp.col_posted", "Posted")}</span></p>
                          </div>
                        </div>

                        <div className="p-4">
                          <table className="w-full border-collapse overflow-hidden rounded-xl border border-slate-200 text-[10.5px] [&_th]:!whitespace-normal [&_th]:break-words [&_th]:!text-[10px] [&_th]:!leading-tight [&_th]:!px-1 [&_th]:!py-1.5 [&_td]:p-1.5 [&_td]:!whitespace-normal">
                            <thead className="bg-slate-900 text-white">
                              <tr>
                                <Th className="border border-slate-800 p-2 text-left">{t(lang, "lp.col_sr", "Sr.")}</Th>
                                <Th className="border border-slate-800 p-2 text-left">{t(lang, "lp.col_goods_name", "Goods Name")}</Th>
                                <Th className="border border-slate-800 p-2 text-left">{t(lang, "lp.col_hs_code", "HS Code")}</Th>
                                <Th className="border border-slate-800 p-2 text-left">{t(lang, "lp.col_brand", "Brand")}</Th>
                                <Th className="border border-slate-800 p-2 text-left">{t(lang, "lp.col_size", "Size")}</Th>
                                <Th className="border border-slate-800 p-2 text-right">{t(lang, "lp.col_quantity", "Quantity")}</Th>
                                <Th className="border border-slate-800 p-2 text-left">{t(lang, "lp.col_unit", "Unit")}</Th>
                                <Th className="border border-slate-800 p-2 text-right">{t(lang, "lp.col_unit_price", "Unit Price")}</Th>
                                <Th className="border border-slate-800 p-2 text-right">{t(lang, "lp.taxable_amount", "Taxable Amount")}</Th>
                                <Th className="border border-slate-800 p-2 text-right">VAT %</Th>
                                <Th className="border border-slate-800 p-2 text-right">{t(lang, "lp.vat_amount", "VAT Amount")}</Th>
                                <Th className="border border-slate-800 p-2 text-right">{t(lang, "lp.total_amount", "Total Amount")}</Th>
                              </tr>
                            </thead>
                            <tbody>
                              <tr className="align-top">
                                <td className="border border-slate-200 p-2">1</td>
                                <td className="border border-slate-200 p-2 font-bold text-slate-900">
                                  {goodsName}
                                  <div className="mt-1 text-[11px] font-semibold text-slate-500">Gross WT: {rowGrossWt.toLocaleString()} kg | Net WT: {rowNetWt.toLocaleString()} kg</div>
                                </td>
                                <td className="border border-slate-200 p-2 font-mono">{hsCode}</td>
                                <td className="border border-slate-200 p-2">{brandName}</td>
                                <td className="border border-slate-200 p-2">{sizeName}</td>
                                <td className="border border-slate-200 p-2 text-right font-mono">{rowQty.toLocaleString()}</td>
                                <td className="border border-slate-200 p-2">{rowUnit}</td>
                                <td className="border border-slate-200 p-2 text-right font-mono">{rowUnitPrice.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                                <td className="border border-slate-200 p-2 text-right font-mono">{rowSubtotal.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                                <td className="border border-slate-200 p-2 text-right font-mono">{rowVatPercent}%</td>
                                <td className="border border-slate-200 p-2 text-right font-mono text-red-600">{rowTaxAmt.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                                <td className="border border-slate-200 p-2 text-right font-mono font-black text-emerald-700">{rowCurrency} {rowFinalCost.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                              </tr>
                            </tbody>
                          </table>

                          <div className="mt-4 grid grid-cols-[1fr_310px] gap-4">
                            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                              <p className="mb-2 text-[11px] font-black uppercase tracking-[0.14em] text-slate-500">{t(lang, "lp.amount_in_words", "Amount In Words")}</p>
                              <p className="text-sm font-black capitalize text-slate-900">{amountToWordsEn(rowGrandTotal, rowCurrency)}</p>
                              <div className="mt-4 grid grid-cols-2 gap-3 text-[11px]">
                                <div className="rounded-lg border border-dashed border-slate-300 bg-white p-3">
                                  <p className="font-black uppercase text-slate-500">{t(lang, "lp.qr_code", "QR Code")}</p>
                                  <p className="mt-2 text-slate-400">{t(lang, "lp.qr_placeholder_note", "QR placeholder for e-invoice reference.")}</p>
                                </div>
                                <div className="rounded-lg border border-dashed border-slate-300 bg-white p-3">
                                  <p className="font-black uppercase text-slate-500">{t(lang, "lp.company_stamp", "Company Stamp")}</p>
                                  <p className="mt-2 text-slate-400">{t(lang, "lp.stamp_area", "Stamp area")}</p>
                                </div>
                              </div>
                            </div>

                            <div className="overflow-hidden rounded-xl border border-slate-300 text-[11px]">
                              <div className="bg-slate-100 px-3 py-2 text-[11px] font-black uppercase tracking-[0.14em] text-slate-700">{t(lang, "lp.summary_word", "Summary")}</div>
                              <div className="space-y-2 p-3">
                                <div className="flex justify-between"><span>{t(lang, "lp.sub_total", "Sub Total")}</span><span className="font-mono font-bold">{rowCurrency} {rowSubtotal.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span></div>
                                <div className="flex justify-between text-red-600"><span>{t(lang, "lp.vat_total", "VAT Total")}</span><span className="font-mono font-bold">{rowCurrency} {rowTaxAmt.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span></div>
                                <div className="flex justify-between"><span>{t(lang, "lp.freight_loading", "Freight / Loading")}</span><span className="font-mono font-bold">{rowCurrency} {rowFreight.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span></div>
                                <div className="flex justify-between"><span>{t(lang, "lp.round_off", "Round Off")}</span><span className="font-mono font-bold">{rowCurrency} {rowRoundOff.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span></div>
                                <div className="flex justify-between border-t border-slate-300 pt-2 text-sm font-black text-emerald-700"><span>{t(lang, "lp.grand_total", "Grand Total")}</span><span className="font-mono">{rowCurrency} {rowGrandTotal.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span></div>
                              </div>
                            </div>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-4 border-t border-slate-200 bg-slate-50 p-4 text-[11px]">
                          <div className="space-y-1">
                            <p className="font-black uppercase tracking-[0.14em] text-blue-800">{t(lang, "lp.bank_details", "Bank Details")}</p>
                            <p>{t(lang, "lp.f_bank_name", "Bank Name:")} <span className="font-bold">{activeBranch?.bankName || activeBranch?.bank_name || "-"}</span></p>
                            <p>{t(lang, "lp.f_account_name", "Account Name:")} <span className="font-bold">{activeBranch?.bankAccountName || activeBranch?.bank_account_name || companyName}</span></p>
                            <p>IBAN: <span className="font-mono font-bold">{activeBranch?.iban || activeBranch?.bankIban || "-"}</span></p>
                          </div>
                          <div className="space-y-1">
                            <p className="font-black uppercase tracking-[0.14em] text-slate-700">{t(lang, "lp.terms_conditions", "Terms & Conditions")}</p>
                            <p>1. {t(lang, "lp.term_goods_condition", "Goods received in good condition are subject to company purchase policy.")}</p>
                            <p>2. {t(lang, "lp.term_vat_calc", "VAT and taxable amounts are calculated according to the applicable tax-invoice requirements.")}</p>
                            <p>3. {t(lang, "lp.term_invoice_from_erp", "This invoice is generated from the ERP local purchase module.")}</p>
                          </div>
                        </div>

                        <div className="grid grid-cols-3 gap-6 p-5 text-center text-[11px] font-bold text-slate-600">
                          <div className="border-t border-slate-700 pt-2">{t(lang, "lp.prepared_by", "Prepared By")}</div>
                          <div className="border-t border-slate-700 pt-2">{t(lang, "lp.checked_by", "Checked By")}</div>
                          <div className="border-t border-slate-700 pt-2">{t(lang, "lp.authorized_signature", "Authorized Signature")}</div>
                        </div>
                      </div>
                    </div>
                    </div>
                  );
                }

                // Non-UAE: standard voucher
                return (
                  <div className="space-y-4">
              <div className="flex justify-between items-start border-b-2 border-slate-800 pb-3">
                <div>
                  <h2 className="text-sm font-black uppercase text-slate-900 tracking-tight">{th("LOCAL PURCHASE BILL VOUCHER")}</h2>
                  <p className="text-[11px] text-slate-500 font-bold uppercase">
                    {selectedRowForVoucher.branchName || t(lang, "lp.global_system_branch", "Global System Branch")}
                  </p>
                </div>
                <div className="text-right text-xs font-mono">
                  <span className="font-black text-blue-600 block text-sm">LP-{selectedRowForVoucher.id?.slice(0, 5).toUpperCase()}</span>
                  <span className="text-[11px] text-slate-500 block">{t(lang, "lp.f_date", "Date:")} {new Date(selectedRowForVoucher.createdAt || selectedRowForVoucher.created_at).toLocaleDateString("en-GB")}</span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 bg-slate-50 p-3 rounded-lg border border-slate-100">
                <div>
                  <span className="text-[11px] font-bold text-slate-400 uppercase block">{t(lang, "lp.f_supplier_vendor", "Supplier / Vendor:")}</span>
                  <span className="font-bold text-slate-800 text-xs">{selectedRowForVoucher.supplierName || selectedRowForVoucher.supplier_name || "-"}</span>
                  <span className="text-[11px] text-emerald-600 block font-bold mt-1 uppercase">
                    {t(lang, "lp.f_payment_mode", "Payment Mode:")} {selectedRowForVoucher.paymentMode || selectedRowForVoucher.payment_mode || "Cash"}
                  </span>
                </div>
                <div className="text-right text-[11px] space-y-0.5">
                  <span className="text-[11px] font-bold text-slate-400 uppercase block">{t(lang, "lp.f_shipping_logistics", "Shipping & Logistics:")}</span>
                  <div className="font-semibold text-slate-700">{t(lang, "lp.f_mode", "Mode:")} <span className="font-bold">{selectedRowForVoucher.shippingMode || selectedRowForVoucher.shipping_mode || "Loading"}</span></div>
                  <div className="font-semibold text-slate-700">{t(lang, "lp.f_warehouse", "Warehouse:")} <span className="font-bold">{selectedRowForVoucher.warehouseName || selectedRowForVoucher.warehouse_name || "-"}</span></div>
                  <div className="font-semibold text-slate-700">{t(lang, "lp.f_truck_no", "Truck No:")} <span className="font-bold font-mono text-indigo-600">{selectedRowForVoucher.truckNo || selectedRowForVoucher.truck_no || "-"}</span></div>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border border-slate-200">
                  <thead className="bg-slate-100 text-slate-700 text-[11px] font-bold uppercase">
                    <tr>
                      <Th className="p-2 border-b">{t(lang, "lp.col_goods_item", "Goods Item")}</Th>
                      <Th className="p-2 border-b">{t(lang, "lp.col_brand_origin", "Brand/Origin")}</Th>
                      <Th className="p-2 border-b text-right">{t(lang, "lp.col_qty", "Qty")}</Th>
                      <Th className="p-2 border-b text-right">{t(lang, "lp.net_weight", "Net Weight")}</Th>
                      <Th className="p-2 border-b text-right">{t(lang, "lp.col_rate", "Rate")}</Th>
                      <Th className="p-2 border-b text-right">{t(lang, "lp.col_final_amount", "Final Amount")}</Th>
                    </tr>
                  </thead>
                  <tbody className="text-[11px]">
                    <tr className="border-b">
                      <td className="p-2 font-bold text-slate-800">
                        {selectedRowForVoucher.goodsName || selectedRowForVoucher.goods_name}
                        {(selectedRowForVoucher.chassisCode || selectedRowForVoucher.chassis_code || selectedRowForVoucher.lotNo || selectedRowForVoucher.lot_no) && (
                          <div className="text-[11px] text-slate-500 font-bold uppercase mt-0.5 font-mono">
                            Chs: {selectedRowForVoucher.chassisCode || selectedRowForVoucher.chassis_code || "-"} | Lot: {selectedRowForVoucher.lotNo || selectedRowForVoucher.lot_no || "-"}
                          </div>
                        )}
                        {(selectedRowForVoucher.apply_tax === "Yes" || selectedRowForVoucher.applyTax === "Yes") && (
                          <div className="text-[11px] text-indigo-650 font-bold uppercase mt-0.5 font-sans">
                            Tax: {selectedRowForVoucher.tax_type || selectedRowForVoucher.taxType} ({selectedRowForVoucher.tax_percentage || selectedRowForVoucher.taxPercentage}%) - ${Number(selectedRowForVoucher.tax_amount || selectedRowForVoucher.taxAmount || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </div>
                        )}
                      </td>
                      <td className="p-2 text-slate-500">
                        {selectedRowForVoucher.brand || "-"} / {selectedRowForVoucher.originCountryName || selectedRowForVoucher.origin_country_name || "Local"}
                      </td>
                      <td className="p-2 text-right font-mono">
                        {Number(selectedRowForVoucher.quantityKgs || selectedRowForVoucher.quantity_kgs || 0).toLocaleString()} {selectedRowForVoucher.quantityName || selectedRowForVoucher.quantity_name || "Bags"}
                      </td>
                      <td className="p-2 text-right font-mono text-blue-600 font-bold">
                        {Number(selectedRowForVoucher.netWeight || selectedRowForVoucher.net_weight || 0).toLocaleString()} kg
                      </td>
                      <td className="p-2 text-right font-mono">
                        ${Number(selectedRowForVoucher.purchaseRate || 0).toLocaleString()}
                      </td>
                      <td className="p-2 text-right font-mono font-black text-emerald-600">
                        {selectedRowForVoucher.localCurrency || selectedRowForVoucher.local_currency} {Number(selectedRowForVoucher.finalCost || selectedRowForVoucher.final_cost || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <div className="bg-slate-900 text-white rounded-lg p-3 flex justify-between items-center text-xs">
                <span className="font-bold text-slate-300 uppercase">{t(lang, "lp.total_bill_amount", "Total Bill Amount:")}</span>
                <span className="font-mono text-base font-black text-emerald-700">
                  {selectedRowForVoucher.localCurrency || selectedRowForVoucher.local_currency} {Number(selectedRowForVoucher.finalCost || selectedRowForVoucher.final_cost || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </span>
              </div>
                  </div>
                );
              })()}

            </div>
        </A4DocumentViewer>
      )}

      {handoverModalOpen && handoverTargetRow ? (
        <TaskHandoverModal
          open={handoverModalOpen}
          onClose={() => {
            setHandoverModalOpen(false);
            setHandoverTargetRow(null);
          }}
          orderReference={handoverTargetRow.manual_bill_no || handoverTargetRow.entry_serial || handoverTargetRow.journal_serial_no || handoverTargetRow.id}
          sourceTable="local_purchases"
          sourceId={handoverTargetRow.id}
          targetUrl={`/dashboard/purchase/local-purchase?id=${handoverTargetRow.id}`}
          defaultTask={t(lang, "lp.handover_default_task", "Please continue this local purchase bill to the next step.")}
          sourceCountryId={handoverTargetRow.country_id || handoverTargetRow.countryId || null}
          sourceCountryBranchId={handoverTargetRow.country_branch_id || handoverTargetRow.countryBranchId || null}
          sourceCityBranchId={handoverTargetRow.city_branch_id || handoverTargetRow.cityBranchId || null}
          domain="business"
          customerPartyName={handoverTargetRow.supplierName || handoverTargetRow.supplier_name || null}
          onSuccess={() => {
            setHandoverModalOpen(false);
            setHandoverTargetRow(null);
          }}
          lang={lang}
        />
      ) : null}

      {/* Invoice Template Gallery — the same component wired into Purchase Booking + Sales Booking + New Sales Booking */}
      {invoiceGalleryRow ? (
        <TradeDocumentCenter
          open
          onClose={() => setInvoiceGalleryRow(null)}
          txnKind="purchase"
          source="local_purchase"
          record={invoiceGalleryRow}
          companyId={(invoiceGalleryRow.company_id || invoiceGalleryRow.companyId) ?? null}
          scope={{
            countryId: invoiceGalleryRow.country_id ?? invoiceGalleryRow.countryId ?? null,
            countryBranchId: invoiceGalleryRow.country_branch_id ?? invoiceGalleryRow.countryBranchId ?? null,
            cityBranchId: invoiceGalleryRow.city_branch_id ?? invoiceGalleryRow.cityBranchId ?? null,
          }}
        />
      ) : null}
    </div>
  );
}



















