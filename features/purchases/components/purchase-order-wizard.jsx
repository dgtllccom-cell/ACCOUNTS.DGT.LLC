"use client";
import { sameGoodsLine } from "@/lib/purchases/same-goods-line";
import { BkFormPart, BkStepFooter } from "@/components/booking/booking-ui";
import { printScreen } from "@/lib/reports/print-dom-fragment";
import { BookingRouteFields, shippingModeToLegMode } from "@/features/location-master/components/booking-route-fields";
import { LocationPicker } from "@/features/location-master/components/location-picker";
import { A4DocumentViewer } from "@/components/ui/a4-document-viewer";
import React, { useCallback, useMemo, useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Check, ChevronLeft, ChevronRight, CreditCard, Download, Eye, FileText, FileSpreadsheet, Package, Printer, Search, Ship, Trash2, Lock, Building2, CheckCircle2, User, ArrowDownLeft, ArrowUpRight, MoreVertical, Mail, MessageCircle, CheckSquare, FileSignature, Receipt, PenLine, Pin, Save, X, Globe2, BarChart3, Edit3, Settings, ListChecks, Truck, MessageSquare, Loader2, Users, ShieldCheck, ArrowRight, ArrowRightLeft, SlidersHorizontal, ShoppingCart, Calendar, MapPin, Clock, Send, Repeat2, CheckCheck, FilePlus2, ScanLine, FileClock, Mic, Sparkles, ChevronDown, Maximize2, Coins,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { TaskHandoverModal } from "@/features/transfer-center/components/task-handover-modal";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { SimpleModal } from "@/components/ui/simple-modal";
import { TradeDocumentCenter } from "@/features/reports/components/trade-document-center";
import { openPurchaseA4ReportWindow } from "@/lib/reports/open-purchase-a4-report-window";
import { PurchaseBookingJournalReportView } from "./purchase-booking-journal-report-view";
import { PurchaseBookingReportGrid } from "./purchase-booking-report-grid";
import { PurchaseBookingStepPanels, PurchaseBookingStepper, paymentConditionLabel, shipTypeLabel, priceTypeLabel } from "./purchase-booking-step-panels";
import { clearFieldErrors } from "@/lib/ui/field-errors";
import { useOptionMasters, addOptionMaster } from "@/lib/master-data/option-masters-client";
import { ShipTypeField } from "@/components/forms/ship-type-field";
import {
  PAYMENT_CONDITIONS, DEFAULT_CONTAINER_SIZES, LEGACY_CONTAINER_SIZES, PRICE_TYPES,
  paymentConditionKind, normalizeShipType, calculateGoodsLine, priceGoodsLine, bookingTotals, advanceSplit, distinctOptions, routeOf, routePatch, shipModesOf, legMode } from "@/lib/purchases/booking-steps";
import { PurchaseBookingStep4View } from "./purchase-booking-step4-view";
import { PurchaseBookingStep5View } from "./purchase-booking-step5-view";
import {
  buildPurchaseBookingReport,
  BOOKING_REPORT_REMARK_FIELDS,
} from "@/lib/purchases/booking-report";
import { t } from "@/lib/i18n/ui";
import { PostedAccountCorrection } from "./posted-account-correction";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { Th } from "@/components/ui/translated-th";
import { buildPurchaseBookingTransferUrl } from "@/lib/services/purchase-booking-transfer-routing";
import { translateHeader } from "@/lib/i18n/table-headers";
import { translationPendingLabel } from "@/lib/i18n/purchase-order-translations";
import { matchGoodsMaster } from "@/lib/document-intelligence/goods-master-match";
import { ScannedDraftsStrip } from "@/features/document-intelligence/components/scanned-drafts-strip";
import { readDraftPrefill, clearDraftPrefill } from "@/features/document-intelligence/components/entry-method-selector";
import { translateOptionLabel } from "@/lib/i18n/option-labels";
import { findSelectedAccount, resolveAccountCompany, accountCompanyName } from "@/lib/purchases/booking-account-panel";
import { loadingReadinessNote } from "@/lib/purchases/loading-readiness";
import { branchBusinessScopeKey, branchBusinessAccountDefaults, branchDefaultAction, preferSameAccount } from "@/lib/purchases/booking-branch-accounts";

// --- Non-location constants (static values, not from master forms) ---
const OWN_SCOPE_FIELDS = ["countryId", "countryBranchId", "cityBranchId", "branchName", "branchCode", "branchCity", "branchCountry", "parentBranch"];
const BOOKING_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CURRENCY_OPTIONS = ["USD", "AED", "EUR", "GBP", "PKR", "AFN", "IRR", "INR", "CNY", "SAR"];
// Stored payment values are read by posting / payment routing / loading eligibility — never rename them.
const PAYMENT_TYPES = PAYMENT_CONDITIONS.map((c) => c.value);
// Send / Receive term codes (stored), labels come from the central dictionary.
const SEND_RECEIVE_TERMS = ["send_at_origin", "receive_at_destination"];
// How the payment is received — a label only, shown to the other side; it posts nothing.
const PAYMENT_METHODS = ["cash", "bank", "transfer_account"];
const paymentMethodLabel = (tr, m) => tr(`pm_${m}`, m === "cash" ? "Cash" : m === "bank" ? "Bank" : "Transfer Account");
const CONTAINER_TYPES = ["20 FT", "40 FT", "20 FT Reefer", "40 FT Reefer", "Reefer Container", "Non Reefer", "Open Top", "Flat Rack", "LCL / Bulk"];

// NOTE: COUNTRY_OPTIONS and ORIGIN_OPTIONS removed — countries now come from Location Master.


// API Helpers
// Module-level helpers run outside the component, so they read the active ERP language directly.
function readUiLang() {
  return (typeof document !== "undefined" ? document.documentElement.lang : "en") || "en";
}

async function lookupAccountMaster(query, countryId, countryBranchId, cityBranchId, isSuperAdmin) {
  const needle = String(query || "").trim();
  if (!needle) return null;

  const params = new URLSearchParams();
  params.set("q", needle);
  params.set("limit", "500");
  if (countryId && countryId !== "All") params.set("countryId", countryId);

  const response = await fetch(`/api/erp/accounting/accounts/lookup?${params.toString()}`, {
    credentials: "same-origin"
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || !payload.ok) {
    throw new Error(payload?.error?.message || payload?.error || t(readUiLang(), "purchase.wiz_err_account_lookup", "Account lookup failed."));
  }
  return payload.data?.found ? payload.data.account : null;
}

async function lookupPurchaseBookingReport(query, countryId, countryBranchId, cityBranchId, isSuperAdmin) {
  const needle = String(query || "").trim();
  if (!needle) return null;

  const params = new URLSearchParams();
  params.set("purchaseOrderNo", needle);
  params.set("limit", "1");
  if (!isSuperAdmin) {
    if (countryId) params.set("countryId", countryId);
    if (countryBranchId) params.set("countryBranchId", countryBranchId);
    if (cityBranchId) params.set("cityBranchId", cityBranchId);
  }

  const response = await fetch(`/api/erp/purchases/booking-journal-report?${params.toString()}`, {
    credentials: "same-origin"
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || !payload.ok) {
    throw new Error(payload?.error?.message || payload?.error || t(readUiLang(), "purchase.wiz_err_booking_lookup", "Purchase booking lookup failed."));
  }
  return payload.data?.reports?.[0] ?? null;
}

const DEFAULT_FORM = {
  countryId: "",
  countryBranchId: "",
  cityBranchId: "",
  // Country-to-Country Purchase: optional destination scope. Leave blank for a plain
  // same-country purchase.
  destCountryId: "",
  destCountryBranchId: "",
  destCityBranchId: "",
  purchaseAccountId: "",
  purchaseAccountNo: "",
  purchaseAccountName: "",
  purchaseAccountBranch: "",
  purchaseAccountCurrency: "",
  purchaseAccountKind: "",
  purchaseAccountIsControl: false,
  purchaseAccountCurrentBalance: 0,
  purchaseAccountOpeningBalance: 0,
  purchaseAccountStatus: "active",
  purchaseAccountSerialNumber: "",
  purchaseAccountCountrySerialNumber: "",
  purchaseAccountBranchSerialNumber: "",
  purchaseAccountManualReferenceNumber: "",
  purchaseAccountMobile: "",
  purchaseAccountWhatsapp: "",
  salesAccountId: "",
  salesAccountNo: "",
  salesAccountName: "",
  salesAccountBranch: "",
  salesAccountCurrency: "",
  salesAccountKind: "",
  salesAccountIsControl: false,
  salesAccountCurrentBalance: 0,
  salesAccountOpeningBalance: 0,
  salesAccountStatus: "active",
  salesAccountSerialNumber: "",
  salesAccountCountrySerialNumber: "",
  salesAccountBranchSerialNumber: "",
  salesAccountManualReferenceNumber: "",
  salesAccountMobile: "",
  salesAccountWhatsapp: "",
  salesOrderNo: "",
  purchaseContractNo: "",
  purchaseOrderNo: "",
  billNo: "",
  purchaseDate: new Date().toISOString().slice(0, 10),
  currencyType: "USD",
  purchaseCurrency: "USD",
  exchangeRate: 1,
  branchName: "",
  branchCode: "",
  branchCity: "",
  branchCountry: "",
  userName: "",
  userId: "",
  paymentType: "",
  shipmentType: "",
  shippingMode: "By Sea",
  supplierId: "",
  supplierName: "",
  customerId: "",
  customerName: "",
  salesStatus: "Draft",
  remarks: "",
  paymentReport: "",
  loadingReport: "",
  orderReportRemarks: "",
  purchaseReportRemarks: "",
  purchaseInvoiceRemarks: "",
  showRemarksOnA4: true,

  // Tab 3 details
  advancePercent: null,
  advancePaymentDate: new Date().toISOString().slice(0, 10),
  paymentDate: new Date().toISOString().slice(0, 10),
  paymentDaysAndMethodDetails: "",
  loadingCountry: "",
  loadingPort: "",
  loadingDate: "",
  receivedCountry: "",
  receivedPort: "",
  receivedDate: "",
  loadingBorder: "",
  receivedBorder: "",
  airportName: "",
  receivedPortName: "",
  transportAgent: "",
  airlineName: "",
  receivedAgentName: "",
  containerCount: 1,
  containerSize: "",
  containerName: "",
  containerNumbers: "",
  truckName: "",
  truckCount: 1,
  trainName: "",
  cargoPlaneName: "",
  paymentCountry: "",
  paymentMethod: "",
  sendReceiveTerm: "",
  endorseDate: "",
  vesselName: "",
  sealNumber: "",

  // Step 2 Active Item inputs
  goodsName: "",
  size: "",
  brand: "",
  origin: "",
  hsCode: "",
  allotName: "",
  qtyName: "BAGS",
  qtyNo: 0,
  qtyKgs: 0,
  emptyKgs: 0,
  netWeight: 0,
  divideType: "D/KGs",
  divideWeight: 1.0,
  priceType: "P/KGs",
  coursePrice: 0,
  secondaryCurrency: "",
  rate2: 0,
  operator: "*",
  qualityReport: ""
};

// Divide units: what the price is quoted per. `kg` is the default kg per unit (the Divide Weight field stays editable).
const DIVIDE_CUSTOM_PREFIX = "D/C:";
function divideUnitLabel(tr, form, masters = []) {
  const type = String(form.divideType || "D/KGs");
  const fromMaster = masters.find((m) => m.code === type);
  if (fromMaster && !["D/KGs", "D/LBs", "D/Maund", "D/Ton", "D/Pack"].includes(type) && !type.startsWith(DIVIDE_CUSTOM_PREFIX)) return fromMaster.name;
  if (type.startsWith(DIVIDE_CUSTOM_PREFIX)) return type.slice(DIVIDE_CUSTOM_PREFIX.length).trim();
  if (type === "D/LBs") return "LB";
  if (type === "D/Maund") return tr("purchase.unit_maund", "Maund");
  if (type === "D/Ton") return tr("purchase.unit_ton", "Ton");
  if (type === "D/Pack") return String(form.qtyName || "").trim() || "Pack";
  return "KG";
}

function calculateItemTotals(form) {
  const qtyNo = Number(form.qtyNo || 0);
  const qtyKgs = Number(form.qtyKgs || 0);
  const emptyKgs = Number(form.emptyKgs || 0);
  const coursePrice = Number(form.coursePrice || 0);
  const divideWeight = Number(form.divideWeight || 1);
  const exchangeRate = Number(form.exchangeRate || 1);
  const operator = form.operator || "*";

  const grossWeight = qtyNo * qtyKgs;
  const totalEmptyDeduct = qtyNo * emptyKgs;
  const netWeight = form.netWeight !== undefined && form.netWeight !== "" && form.netWeight !== 0
    ? Number(form.netWeight)
    : Math.max(0, grossWeight - totalEmptyDeduct);

  // Amount in Purchase Currency (Original Amount)
  const originalAmount = (netWeight / divideWeight) * coursePrice;

  // Amount in Local Country Currency
  let localAmount = 0;
  if (operator === "/") {
    localAmount = exchangeRate !== 0 ? originalAmount / exchangeRate : 0;
  } else {
    localAmount = originalAmount * exchangeRate;
  }

  return {
    grossWeight,
    netWeight,
    totalAmount: originalAmount, // Total in Purchase Currency
    finalAmount: localAmount,    // Total in Local Currency
    baseAmount: originalAmount,
    localAmount: localAmount
  };
}

function currencySymbol(currency) {
  const c = String(currency || "").toUpperCase();
  if (c.includes("USD")) return "$";
  if (c.includes("AED")) return "DH";
  if (c.includes("PKR")) return "₨";
  if (c.includes("AFN")) return "؋";
  if (c.includes("INR")) return "₹";
  return currency || "";
}

function formatShortDate(dateStr) {
  if (!dateStr) return "-";
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  } catch {
    return dateStr;
  }
}

function formatIsoDate(dateStr) {
  if (!dateStr) return "-";
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    return d.toISOString().slice(0, 10);
  } catch {
    return dateStr;
  }
}

function formatNumber(num) {
  if (num === null || num === undefined) return "-";
  return Number(num).toLocaleString("en-US", { maximumFractionDigits: 2 });
}

function LightTable({ headers, children }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
      <table className="min-w-full border-collapse text-xs text-slate-800">
        <thead className="bg-slate-50 text-[11px] uppercase font-bold tracking-wide text-slate-650 border-b border-slate-200">
          <tr>
            {headers.map((header, idx) => (
              <Th
                key={idx}
                className="whitespace-nowrap border-r border-slate-200 px-3 py-3 text-left font-black last:border-r-0"
              >
                {header}
              </Th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-200 bg-white text-slate-800">{children}</tbody>
      </table>
    </div>
  );
}

function LightTd({ children, className = "", center = false, right = false }) {
  return (
    <td
      className={`whitespace-nowrap border-r border-slate-200 px-3 py-2.5 last:border-r-0 ${
        center ? "text-center" : ""
      } ${right ? "text-right" : ""} ${className}`}
    >
      {children}
    </td>
  );
}

/**
 * Reads a business-data value (company/account/remarks text the user typed) back in the
 * active display language, using the 5-language record already computed and stored by the
 * server (`saveEnterpriseRecordTranslations`, saved under `form_data.translations` — see
 * app/api/erp/purchases/orders/route.ts and [id]/route.ts). This is the DATA counterpart to
 * `t()`: `t()` translates static UI labels, this resolves user-entered business values.
 * Falls back to the raw stored value when no translation record exists yet (e.g. drafts not
 * yet saved, or English display) — never blank.
 */
function localizeBiz(form, lang, field, fallback) {
  const toSnakeCase = (value) =>
    String(value || "")
      .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
      .replace(/[.\s]+/g, "_")
      .toLowerCase();
  const map = form?.translations?.[field] || form?.translations?.[toSnakeCase(field)];
  if (map && lang && lang !== "en") {
    return map[lang] || translationPendingLabel(lang);
  }
  return fallback;
}

function LightStatusBadge({ status }) {
  const s = String(status || "Open").toLowerCase();
  let badgeClass = "bg-slate-100 text-slate-700 border-slate-205";
  if (s.includes("confirm")) {
    badgeClass = "bg-emerald-50 text-emerald-700 border-emerald-250";
  } else if (s.includes("cancel")) {
    badgeClass = "bg-rose-50 text-rose-700 border-rose-250";
  } else if (s.includes("open") || s.includes("draft")) {
    badgeClass = "bg-blue-50 text-blue-700 border-blue-200";
  }
  return (
    <span className={`inline-flex items-center rounded border px-2 py-0.5 text-[11px] font-black uppercase ${badgeClass}`}>
      {status || "Open"}
    </span>
  );
}

/** One named part of the Step 1 form: accounts, contract and payment, shipping, currency. */
/** the number in front of a part's title */
function BkNum({ n }) {
  return <span aria-hidden="true" className="grid h-5 w-5 shrink-0 place-items-center rounded-full border border-blue-700 text-[11px] text-blue-700 dark:border-blue-300 dark:text-blue-300">{n}</span>;
}
function FormPart({ icon, title, testId, children }) {
  return <BkFormPart icon={icon} title={title} testId={testId} grid>{children}</BkFormPart>;
}

/** One size for the five buttons of the booking top bar (owner design, 18 Dec). */
const BK_TOP_BTN = "flex h-9 min-w-[96px] items-center justify-center gap-1 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-[#0b1f44] shadow-xs hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100";

export function PurchaseOrderWizard({
  session,
  startOnForm = false,
  onBackToRegister = null,
  onActiveTabChange = null,
  onOrderNoResolved = null,
}) {
  const router = useRouter();
  const lang = useActiveLanguage();
  const isRtl = ["ur", "ar", "fa", "ps"].includes(lang);
  const trUi = useCallback((label) => {
    if (lang === "en") return label;
    // translateHeader() already returns the original label unchanged when no dictionary
    // entry exists for it — that IS the correct fallback, not a signal to replace it with a
    // "Translation pending" placeholder.
    return translateHeader(lang, label);
  }, [lang]);
  const searchParams = useSearchParams();
  const [activeTab, setActiveTab] = useState("booking"); // "booking" | "goods" | "others" | "reports"
  const [isMounted, setIsMounted] = useState(false);

  const [isFormOpen, setIsFormOpen] = useState(Boolean(startOnForm));
  const [loadedOrderRecord, setLoadedOrderRecord] = useState(null);
  const initialUrlLoadDoneRef = useRef("");
  const urlLoadKeyRef = useRef("");
  // A booking opened from a link (?id= / ?purchaseOrderNo=) shows "Opening…" until it is loaded,
  // never the empty New form — on a slow phone connection that looked like the booking would not open.
  // useSearchParams (not window) so the server render and the first client render agree: no "New" flash.
  const [urlLoadState, setUrlLoadState] = useState(() =>
    ["id", "purchaseOrderId", "purchaseId", "orderId", "purchaseOrderNo"].some((k) => searchParams.get(k)) ? "loading" : "idle"
  );
  // Speed: a link that names the booking by id starts its request during the first render — before the
  // session check and the ~20 dropdown lookups. On phones (6 connections per host over HTTP/1.1) the booking
  // request otherwise queued behind all of them and finished last (~12 s on DEV).
  const urlPrefetchRef = useRef(null);
  if (urlPrefetchRef.current === null) {
    const prefetchId = searchParams.get("id") || searchParams.get("purchaseOrderId") || searchParams.get("purchaseId") || searchParams.get("orderId") || "";
    urlPrefetchRef.current = typeof window !== "undefined" && BOOKING_UUID_RE.test(prefetchId)
      ? {
          id: prefetchId,
          promise: fetch(`/api/erp/purchases/orders/${encodeURIComponent(prefetchId)}?lang=${encodeURIComponent(lang)}`, { credentials: "same-origin" })
            .then(async (res) => ({ ok: res.ok, payload: await res.json().catch(() => ({})) }))
            .catch(() => ({ ok: false, payload: {} })),
        }
      : false;
  }

  useEffect(() => {
    onActiveTabChange?.(activeTab);
  }, [activeTab, onActiveTabChange]);

  useEffect(() => {
    setIsMounted(true);
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      // "+ New Booking" on the register (startOnForm / ?mode=new) lands on the entry form, not on a second register
      if (startOnForm || params.get("create") === "true" || params.get("mode") === "new" || params.get("id") || params.get("purchaseOrderId") || params.get("purchaseId") || params.get("orderId")) {
        setIsFormOpen(true);
      }
    }
  }, []);
  const [reportSaved, setReportSaved] = useState(false);
  const [isTransferred, setIsTransferred] = useState(false);
  const [transferredData, setTransferredData] = useState(null);
  const [viewDropdownOpen, setViewDropdownOpen] = useState(false);
  const [verifyDropdownOpen, setVerifyDropdownOpen] = useState(false);
  const [previewModalOpen, setPreviewModalOpen] = useState(false);
  const [transferConfirmModal, setTransferConfirmModal] = useState(false);
  const [showTransferScreen, setShowTransferScreen] = useState(false);
  const [isVerificationSidebarOpen, setIsVerificationSidebarOpen] = useState(false);
  const [previewType, setPreviewType] = useState("booking_report"); // "booking_report" | "contract" | "invoice"
  const [editingGoodsIndex, setEditingGoodsIndex] = useState(null);
  const [actionMenuIndex, setActionMenuIndex] = useState(null);
  const [viewingGoodsItem, setViewingGoodsItem] = useState(null);
  const [bookingSearchInput, setBookingSearchInput] = useState("");
  const [bookingSearchLoading, setBookingSearchLoading] = useState(false);
  // Serial numbers (PO / SO / Bill) are assigned by the server on save — never a random
  // client value. The form starts blank and the real serial is shown after saving.
  const [form, setForm] = useState(() => ({ ...DEFAULT_FORM }));
  const [goodsEntries, setGoodsEntries] = useState([]);
  const [draftPrefillRef, setDraftPrefillRef] = useState("");
  const [draftPrefillId, setDraftPrefillId] = useState("");
  const [tradeDocsOpen, setTradeDocsOpen] = useState(false);
  const [tradeDocsInitialType, setTradeDocsInitialType] = useState("commercial_invoice");
  const [handoverModalOpen, setHandoverModalOpen] = useState(false);
  const [activeHandover, setActiveHandover] = useState(null);
  const [activeHandoverLoading, setActiveHandoverLoading] = useState(false);

  const transferIdParam = searchParams.get("transferId");
  useEffect(() => {
    if (!transferIdParam) return;
    async function loadTransfer() {
      setActiveHandoverLoading(true);
      try {
        const res = await fetch("/api/erp/transfer-center", { credentials: "include" });
        const json = await res.json();
        if (json.ok && json.data?.items) {
          const found = json.data.items.find((item) => item.id === transferIdParam);
          if (found) {
            setActiveHandover(found);
          }
        }
      } catch (err) {
        console.error("Failed to load active handover:", err);
      } finally {
        setActiveHandoverLoading(false);
      }
    }
    loadTransfer();
  }, [transferIdParam]);

  useEffect(() => {
    if (actionMenuIndex === null) return;
    const onMouseDown = (e) => {
      if (!e.target.closest("[data-goods-action-menu]")) {
        setActionMenuIndex(null);
      }
    };
    document.addEventListener("mousedown", onMouseDown);
    return () => document.removeEventListener("mousedown", onMouseDown);
  }, [actionMenuIndex]);

  async function runHandoverAction(transferId, action) {
    try {
      await fetch(`/api/erp/transfer-center/${transferId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ action })
      });
      setActiveHandover((prev) => prev ? { ...prev, status: action === "accept" ? "accepted" : "completed" } : null);
    } catch (err) {
      console.error("Handover action failed:", err);
    }
  }
  const draftConsumedRef = useRef(false);

  // Pre-fill from a reviewed AI Document Intake draft (Entry Method Selector →
  // "Continue Saved Draft"). Best-effort: only keys the form already has are
  // applied; the user still reviews, completes, validates and posts. The AI
  // never created or posted anything.
  useEffect(() => {
    let prefill = null;
    try { prefill = readDraftPrefill("purchase_orders"); } catch { prefill = null; }
    if (!prefill) return;
    const payload = prefill.payload || {};
    setForm((prev) => {
      const next = { ...prev };
      for (const [k, v] of Object.entries(payload)) {
        if (v !== null && v !== undefined && v !== "" && k in prev) next[k] = v;
      }
      return next;
    });
    if (Array.isArray(prefill.goodsEntries) && prefill.goodsEntries.length) {
      setGoodsEntries((prev) => (prev.length ? prev : prefill.goodsEntries.map((g, i) => {
        // A scanned contract priced per ton (e.g. 25 MT × USD 4,650/TON) must keep its pricing basis, otherwise the
        // line opens as "Per KG" with a zero amount (owner, 31-Dec-2026).
        const perTon = /^(mt|m\.?t\.?|tons?|tonnes?|metric\s*tons?)$/i.test(String(g.unit || "").trim());
        const qty = Number(g.quantity ?? 0);
        // Cartons printed beside the tons (11,250 CTNS · 10 kg net each): the line is counted in cartons, priced per ton
        // and divided per ton — the way the owner books it (owner, 31-Dec-2026).
        const packages = Number(g.packages ?? 0);
        const net = Number(g.netWeight || (perTon ? qty * 1000 : 0));
        const cartons = perTon && packages > 0 && net > 0;
        return {
          allotName: g.allotName || `ALT-${i + 1}`,
          goodsName: g.description || "",
          scannedGoodsText: g.description || "",
          brand: g.brand || "",
          size: g.size || "",
          hsCode: g.hsCode || "",
          qualityReport: g.quality || "",
          qtyName: cartons ? "CARTONS" : perTon ? "MT" : (g.unit || "BAGS"),
          qtyNo: cartons ? packages : (g.quantity ?? 0),
          netWeight: net,
          grossWeight: g.grossWeight || net,
          coursePrice: g.unitPrice ?? 0,
          ...(cartons ? { qtyKgs: +(net / packages).toFixed(3), emptyKgs: 0, priceType: "P/MT", divideType: "D/Ton", divideWeight: 1000,
            totalAmount: Number(g.amount) || qty * Number(g.unitPrice || 0) }
            : perTon ? { qtyKgs: 1000, priceType: "P/MT", divideType: "D/Ton", divideWeight: 1000,
            totalAmount: Number(g.amount) || qty * Number(g.unitPrice || 0) } : {}),
        };
      })));
    }
    setDraftPrefillRef(prefill.draftNo || "");
    setDraftPrefillId(prefill.draftId || "");
    clearDraftPrefill();
    // The wizard opens on the register; a hand-off from Document Intake must land on the pre-filled form
    // (New Booking would reset it).
    setIsFormOpen(true);
  }, []);

  // Record the reviewed AI draft against the saved Purchase Order (audit trail).
  // Idempotent and non-fatal — a failure here never blocks the save.
  const consumeIntakeDraft = useCallback(async (createdSourceId) => {
    if (draftConsumedRef.current || !draftPrefillId || !createdSourceId) return;
    draftConsumedRef.current = true;
    try {
      await fetch(`/api/erp/document-intelligence/drafts/${draftPrefillId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "consume", createdSourceModule: "purchase_orders", createdSourceId: String(createdSourceId) }),
      });
    } catch { /* audit link is best-effort */ }
  }, [draftPrefillId]);
  const [editingRemarksType, setEditingRemarksType] = useState(null);
  const [tempRemarksText, setTempRemarksText] = useState("");
  const [reportType, setReportType] = useState("branch"); // "branch" | "totaling" | "payment"
  const [previewRemarks, setPreviewRemarks] = useState(false);
  const [branchPinOpen, setBranchPinOpen] = useState(false);

  // Dynamic Reports System
  const [reportsList, setReportsList] = useState([]);
  const [selectedReportId, setSelectedReportId] = useState("");
  const [isNewReportModalOpen, setIsNewReportModalOpen] = useState(false);
  const [selectedReportTemplate, setSelectedReportTemplate] = useState("payment");
  const [step4ViewMode, setStep4ViewMode] = useState("overview"); // "overview" (Option 1) | "reports" (Option 2)
  const [newReportForm, setNewReportForm] = useState({ name: "", description: "", notes: "" });

  const previewItems = useMemo(() => {
    return goodsEntries.map((g, index) => {
      const qtyNo = Number(g.qtyNo || 0);
      const qtyKgs = Number(g.qtyKgs || 0);
      const emptyKgs = Number(g.emptyKgs || 0);
      const grossWt = qtyNo * qtyKgs;
      const netWt = qtyNo * (qtyKgs - emptyKgs);
      const rateKg = Number(g.coursePrice || 0);
      const rateTon = rateKg * 1000;
      const amountUsd = Number(g.totalAmount || 0);
      const finalAmountPkr = Number(g.finalAmount || 0);
      return {
        srNo: index + 1,
        goodsName: g.goodsName || "N/A",
        allotName: g.allotName || "N/A",
        grade: g.size || "N/A",
        origin: g.origin || "N/A",
        quantity: `${qtyNo.toLocaleString()} ${translateOptionLabel(lang, g.qtyName) || translateOptionLabel(lang, "BAGS")}`,
        packing: `${qtyKgs} KG / ${emptyKgs} KG`,
        grossWt,
        netWt,
        rateKg,
        rateTon,
        amountUsd,
        exRate: g.exchangeRate || 1.00,
        finalAmountPkr
      };
    });
  }, [goodsEntries]);

  const avgRateKg = useMemo(() => {
    return goodsEntries.length > 0
      ? goodsEntries.reduce((sum, item) => sum + (Number(item.coursePrice) || 0), 0) / goodsEntries.length
      : 0;
  }, [goodsEntries]);

  const avgRateTon = useMemo(() => avgRateKg * 1000, [avgRateKg]);


  const [titlePortal, setTitlePortal] = useState(null);
  const [actionsPortal, setActionsPortal] = useState(null);
  // Purchase Booking page (register view) hosts ONE unified top bar with its own slots: title, actions and the
  // 5-step navigation all live there instead of a second header strip in the page body (owner request 2026-12-13).
  const [stepsPortal, setStepsPortal] = useState(null);
  const [stepActionsPortal, setStepActionsPortal] = useState(null);

  useEffect(() => {
    if (typeof document !== "undefined") {
      setTitlePortal(document.getElementById("pbk-top-title-slot") || document.getElementById("erp-page-title-slot"));
      setActionsPortal(document.getElementById("pbk-top-actions-slot") || document.getElementById("erp-page-actions-slot"));
      setStepsPortal(document.getElementById("pbk-top-steps-slot"));
      setStepActionsPortal(document.getElementById("pbk-top-stepactions-slot"));
    }
  }, []);

  const [savingOrder, setSavingOrder] = useState(false);
  const [saveMessage, setSaveMessage] = useState("");
  const [savedOrderId, setSavedOrderId] = useState("");
  const [savedOrderVersion, setSavedOrderVersion] = useState("");
  // Serial numbers issued to a loaded bill (row + saved workflow). Shown as saved; never synthesized.
  const [loadedBillSerials, setLoadedBillSerials] = useState(null);
  const [savedOrderNo, setSavedOrderNo] = useState("");
  const [registerRefreshKey, setRegisterRefreshKey] = useState(0);
  const [accountLookupMessage, setAccountLookupMessage] = useState("");
  const [accountLookupLoading, setAccountLookupLoading] = useState(null);

  const dropdownRef = React.useRef(null);
  const purchaseDropdownRef = React.useRef(null);
  const salesDropdownRef = React.useRef(null);
  const verifyDropdownRef = React.useRef(null);
  const purchaseCompanyDropdownRef = React.useRef(null);
  const salesCompanyDropdownRef = React.useRef(null);

  const [purchaseDropdownOpen, setPurchaseDropdownOpen] = useState(false);
  const [salesDropdownOpen, setSalesDropdownOpen] = useState(false);
  const [purchaseSearch, setPurchaseSearch] = useState("");
  const [salesSearch, setSalesSearch] = useState("");

  useEffect(() => {
    function handleClickOutside(event) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setViewDropdownOpen(false);
      }
      if (purchaseDropdownRef.current && !purchaseDropdownRef.current.contains(event.target)) {
        setPurchaseDropdownOpen(false);
        setPurchasePinDropdownOpen(false);
      }
      if (salesDropdownRef.current && !salesDropdownRef.current.contains(event.target)) {
        setSalesDropdownOpen(false);
        setSalesPinDropdownOpen(false);
      }
      if (verifyDropdownRef.current && !verifyDropdownRef.current.contains(event.target)) {
        setVerifyDropdownOpen(false);
      }
      if (purchaseCompanyDropdownRef.current && !purchaseCompanyDropdownRef.current.contains(event.target)) {
        setPurchaseCompanySelectOpen(false);
      }
      if (salesCompanyDropdownRef.current && !salesCompanyDropdownRef.current.contains(event.target)) {
        setSalesCompanySelectOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, []);

  // Scoping States
  const [localSession, setLocalSession] = useState(session || null);
  const activeSession = session || localSession;
  const isSuperAdmin = activeSession?.isSuperAdmin || activeSession?.scopes?.isSuperAdmin || false;
  // Same roles the server allows to correct a posted booking (canEditTransferredPurchaseBooking). The page has no session prop, so use the loaded login.
  const canEditPosted = isSuperAdmin || ["super_admin", "admin", "country_admin"].some((role) => activeSession?.roles?.includes(role));
  const isCountryAdmin = activeSession?.roles?.includes("country_admin") || activeSession?.scopes?.isCountryAdmin || (activeSession?.countryIds?.length > 0) || (activeSession?.scopes?.countryIds?.length > 0) || false;
  const [countries, setCountries] = useState([]);
  const [allCountries, setAllCountries] = useState([]); // unscoped — for transit pickers
  const [allMainBranches, setAllMainBranches] = useState([]);
  const [dbGoods, setDbGoods] = useState([]); // goods from master DB
  // A scanned goods line is matched to the Goods master as soon as the master is loaded: "YUNNAN WALNUT KENRELS EXTRA
  // LIGHT HALVES" → Walnut Kernel, brand YUNNAN, size Extra Light Halves (owner, 31-Dec-2026). Lines that match nothing stay
  // as scanned for the user to pick by hand.
  useEffect(() => {
    if (!Array.isArray(dbGoods) || !dbGoods.length) return;
    const master = dbGoods.map((g) => ({ id: String(g.id), name: String(g.goods_name || g.goodsName || ""), hs: g.chs_code || g.hsCode || null, brands: g.master_brands || [], sizes: g.master_sizes || [] }));
    setGoodsEntries((prev) => {
      let changed = false;
      const next = prev.map((g) => {
        if (!g.scannedGoodsText) return g;
        const m = matchGoodsMaster(g.scannedGoodsText, master);
        changed = true;
        const { scannedGoodsText, ...rest } = g;
        if (!m) return rest;
        return { ...rest, goodsName: m.name, goodsId: m.id, brand: rest.brand || m.brand, size: rest.size || m.size, hsCode: rest.hsCode || m.hs || "" };
      });
      return changed ? next : prev;
    });
  }, [dbGoods, goodsEntries.length]);

  const [dbLoadingPorts, setDbLoadingPorts] = useState([]);
  const [dbReceivedPorts, setDbReceivedPorts] = useState([]);
  const [mainBranches, setMainBranches] = useState([]);
  const [cityBranches, setCityBranches] = useState([]);
  // Country-to-Country Purchase: destination-scope branch lists, mirroring mainBranches/cityBranches
  // but keyed off form.destCountryId/destCountryBranchId instead of the source scope.
  const [destMainBranches, setDestMainBranches] = useState([]);
  const [destCityBranches, setDestCityBranches] = useState([]);
  const [scopeConfirmed, setScopeConfirmed] = useState(!isSuperAdmin);
  const [showScopeModal, setShowScopeModal] = useState(false);
  const [entryMethodModalOpen, setEntryMethodModalOpen] = useState(false);
  const [savedDraftsList, setSavedDraftsList] = useState([]);
  const [loadingSavedDrafts, setLoadingSavedDrafts] = useState(false);
  const [showSavedDraftsPicker, setShowSavedDraftsPicker] = useState(false);
  const [dbAccounts, setDbAccounts] = useState([]);
  const [dbAccountsLoading, setDbAccountsLoading] = useState(true);
  const [branchAccountCandidates, setBranchAccountCandidates] = useState(null);
  const accountChoice = useRef({ purchase: null, sales: null });
  // A late background lookup must never overwrite what the user just picked: every pick/typing bumps the sequence, and only an exact match is applied.
  const lookupSeq = useRef({ purchase: 0, sales: 0 });
  const accountTextMatches = (acc, q) => {
    const n = String(q || "").trim().toLowerCase();
    return Boolean(n) && [acc?.accountCode, acc?.rawAccountCode, acc?.manualReferenceNumber, acc?.customerNumber, acc?.accountName, acc?.mobile, acc?.whatsapp]
      .some((v) => String(v || "").trim().toLowerCase() === n);
  };
  const [customQtyNames, setCustomQtyNames] = useState([]);
  // Shared Settings masters (Option Masters): quantity names, divide types, price types — one list for every booking screen.
  const qtyMasters = useOptionMasters("quantity_name");
  const divideMasters = useOptionMasters("divide_type");
  const priceMasters = useOptionMasters("price_type");
  const containerSizeMasters = useOptionMasters("container_size");
  const containerNameMasters = useOptionMasters("container_name");
  // Truck names (20ft, 40ft, Open Truck Trailer …) stand in Settings → Option Masters → Truck Names (owner 31-Dec-2026)
  const truckNameMasters = useOptionMasters("truck_name");
  const paymentConditionMasters = useOptionMasters("payment_condition");
  const paymentMethodMasters = useOptionMasters("payment_method");
  const sendReceiveTermMasters = useOptionMasters("send_receive_term");
  const qualityDetailMasters = useOptionMasters("quality_detail");
  // Pick-list entries from a Settings master: built-in codes keep their translated label, names added with "+ New" show as typed.
  const masterChoices = (masters, builtIn, labelOf, current) =>
    Array.from(new Set([...builtIn, ...masters.options.map((o) => o.code), current].filter(Boolean))).map((code) => {
      const m = masters.options.find((o) => o.code === code);
      return { value: code, label: builtIn.includes(code) || !m ? labelOf(code) : m.name };
    });
  const addMasterChoice = (kind, masters, promptText, onPicked) => {
    const v = window.prompt(promptText)?.trim();
    if (!v) return;
    onPicked(v.slice(0, 80));
    void addOptionMaster(kind, v.slice(0, 80)).then(() => masters.reload());
  };

  const applyDraft = useCallback((d) => {
    const p = d.draft_payload || d.payload || {};
    const draftPurchaseId = p.purchaseAccountId || p.purchase_account_id || "";
    const draftPurchaseNo = p.purchaseAccountNo || p.purchase_account_no || "";
    const draftPurchaseName = p.purchaseAccountName || p.purchase_account_name || "";
    const hasDraftPurchaseAccount = Boolean(draftPurchaseId || draftPurchaseNo || draftPurchaseName);
    if (hasDraftPurchaseAccount) {
      accountChoice.current.purchase = { mode: "manual" };
    }
    setForm((prev) => ({
      ...prev,
      countryId: p.countryId || p.country_id || prev.countryId,
      countryBranchId: p.countryBranchId || p.country_branch_id || prev.countryBranchId,
      cityBranchId: p.cityBranchId || p.city_branch_id || prev.cityBranchId,
      ...(hasDraftPurchaseAccount ? {
        purchaseAccountId: draftPurchaseId,
        purchaseAccountNo: draftPurchaseNo,
        purchaseAccountName: draftPurchaseName,
        purchaseAccountLedgerId: p.purchaseAccountLedgerId || p.purchase_account_ledger_id || "",
      } : {}),
      purchaseDate: p.purchaseDate || p.purchase_date || prev.purchaseDate,
      purchaseCurrency: p.purchaseCurrency || p.currency || prev.purchaseCurrency,
      exchangeRate: Number(p.exchangeRate || p.exchange_rate || prev.exchangeRate || 1),
      purchaseContractNo: p.purchaseContractNo || p.contract_no || prev.purchaseContractNo,
      remarks: p.remarks || prev.remarks,
    }));
    const lines = d.line_items || d.goodsEntries || [];
    if (Array.isArray(lines) && lines.length) {
      setGoodsEntries(lines.map((g, i) => ({
        allotName: g.allotName || `ALT-${i + 1}`,
        goodsName: g.goodsName || g.description || "",
        brand: g.brand || "",
        hsCode: g.hsCode || "",
        qtyName: g.qtyName || g.unit || "BAGS",
        qtyNo: Number(g.qtyNo ?? g.quantity ?? 0),
        netWeight: Number(g.netWeight ?? 0),
        grossWeight: Number(g.grossWeight ?? 0),
        coursePrice: Number(g.coursePrice ?? g.unitPrice ?? 0),
      })));
    }
    setDraftPrefillRef(d.draft_no || d.draftNo || "");
    setDraftPrefillId(d.id || d.draftId || "");
    setEntryMethodModalOpen(false);
    setShowSavedDraftsPicker(false);
  }, []);

  // Fetch all main branches on mount to determine which countries have configured branches
  useEffect(() => {
    let cancelled = false;
    fetch(`/api/erp/locations/branches/main?lang=${lang}`)
      .then((r) => r.json())
      .then((res) => {
        if (cancelled) return;
        const list = res?.data?.branches || res?.branches || [];
        setAllMainBranches(list);
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  const scopeCountries = useMemo(() => {
    if (!allMainBranches || allMainBranches.length === 0) return countries || [];
    const branchCountryIds = new Set(allMainBranches.map(b => b.country_id || b.countryId));
    return (countries || []).filter(c => branchCountryIds.has(c.id));
  }, [countries, allMainBranches]);

  // Load Countries (operational: branches only)
  useEffect(() => {
    let cancelled = false;
    fetch(`/api/erp/locations/countries?withBranchesOnly=true&lang=${lang}`)
      .then((r) => r.json())
      .then((res) => {
        if (cancelled) return;
        const list = res?.countries || res?.data?.countries || [];
        setCountries(list);
        // Only seed the master list when it is still empty — never shrink the full Location Management list
        // (all countries) to the branch countries; that race left Origin Country with 2 entries.
        setAllCountries((prev) => (prev && prev.length > 0 ? prev : list));
        if (list.length > 0 && !form.countryId) {
          const openingSavedBooking = ["id", "purchaseOrderId", "purchaseId", "orderId", "purchaseOrderNo"].some((key) =>
            Boolean(searchParams.get(key)) || (typeof window !== "undefined" && Boolean(new URLSearchParams(window.location.search).get(key)))
          );
          if (isSuperAdmin && (openingSavedBooking || savedOrderId)) {
            // The saved booking supplies the scope when it loads.
          } else if (isSuperAdmin) {
            // Super Admin should be prompted to select Country -> Main Branch -> City Branch for new entries
            setShowScopeModal(true);
            setScopeConfirmed(false);
          } else {
            const first = list[0];
            setForm((p) => ({
              ...p,
              countryId: first.id,
              purchaseCurrency: first.currency_code || first.currencyCode || "USD",
              secondaryCurrency: first.currency_code || first.currencyCode || "USD",
              paymentCurrency: first.currency_code || first.currencyCode || "USD"
            }));
          }
        }
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [isSuperAdmin]);

  // Load Main Branches when Country changes
  useEffect(() => {
    if (!form.countryId) {
      setMainBranches([]);
      return;
    }
    let cancelled = false;
    fetch(`/api/erp/locations/branches/main?countryId=${encodeURIComponent(form.countryId)}&lang=${lang}`)
      .then((r) => r.json())
      .then((res) => {
        if (cancelled) return;
        const list = res?.data?.branches || res?.branches || [];
        setMainBranches(list);
        if (list.length === 1 && !form.countryBranchId) {
          setForm((p) => ({ ...p, countryBranchId: list[0].id }));
        }
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [form.countryId]);

  // Load City Branches when Country or Main Branch changes
  useEffect(() => {
    if (!form.countryId) {
      setCityBranches([]);
      return;
    }
    let cancelled = false;
    const qp = new URLSearchParams({ countryId: form.countryId });
    if (form.countryBranchId) qp.set("countryBranchId", form.countryBranchId);
    fetch(`/api/erp/locations/branches/city?${qp.toString()}&lang=${lang}`)
      .then((r) => r.json())
      .then((res) => {
        if (cancelled) return;
        const list = res?.data?.cityBranches || res?.data?.branches || res?.cityBranches || [];
        setCityBranches(list);
        if (list.length === 1 && !form.cityBranchId) {
          setForm((p) => ({ ...p, cityBranchId: list[0].id }));
        }
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [form.countryId, form.countryBranchId]);

  const mapEnterpriseAccount = (acc) => {
    // Only what this account record holds — no per-code invented contact, bank, company or reference values.
    const contact = (Array.isArray(acc.contacts) && acc.contacts[0]?.name) || acc.contact_person || acc.contactPerson || "";
    const bank = acc.bank_name || acc.bankName || "";
    const comp = acc.company_name || acc.companyName || acc.company?.name || "";

    return {
      id: acc.id || null,
      accountId: acc.id || null,
      accountCode: acc.code || acc.account_number || "",
      accountName: acc.name || "",
      contactPerson: contact,
      bankName: bank,
      cityBranchName: acc.branch_code || acc.branch_name || "",
      ledgerCurrency: acc.currency || "USD",
      customerId: acc.customer_id || acc.customerId || acc.id || null,
      companyId: acc.company_id || acc.companyId || null,
      companyName: comp,
      mobile: acc.customers?.mobile || acc.mobile || (Array.isArray(acc.contacts) && acc.contacts[0]?.mobile) || "",
      whatsapp: acc.customers?.whatsapp || acc.whatsapp || "",
      kind: acc.kind || "",
      isControlAccount: acc.is_control_account || false,
      currentBalance: acc.current_balance || 0,
      openingBalance: acc.opening_balance || 0,
      status: acc.status || "",
      operationalDomain: acc.operational_domain || acc.operationalDomain || "",
      accountSerialNumber: acc.account_serial_number || "",
      countrySerialNumber: acc.country_serial_number || "",
      branchSerialNumber: acc.branch_serial_number || "",
      manualReferenceNumber: acc.manual_reference_number || "",
      accountNumber: acc.account_number || "",
      addressCountryId: acc.address_country_id || null,
      customerNumber: acc.customer_number || "",
      countryId: acc.country_id || null,
      countryBranchId: acc.country_branch_id || null,
      cityBranchId: acc.city_branch_id || null
    };
  };

  const [supplierDetail, setSupplierDetail] = useState(null);
  const [customerDetail, setCustomerDetail] = useState(null);
  const [purchasePinDropdownOpen, setPurchasePinDropdownOpen] = useState(false);
  const [salesPinDropdownOpen, setSalesPinDropdownOpen] = useState(false);
  const [purchaseCompanySelectOpen, setPurchaseCompanySelectOpen] = useState(false);
  const [salesCompanySelectOpen, setSalesCompanySelectOpen] = useState(false);
  const [dbCompanies, setDbCompanies] = useState([]);
  const [purchaseCompanyBanks, setPurchaseCompanyBanks] = useState([]);
  const [salesCompanyBanks, setSalesCompanyBanks] = useState([]);

  // Account Creation Modal States
  const [createAccountModalOpen, setCreateAccountModalOpen] = useState(false);
  const [createAccountType, setCreateAccountType] = useState("purchase"); // "purchase" | "sales"
  const [createAccountForm, setCreateAccountForm] = useState({
    code: "AUTO",
    name: "",
    kind: "liability",
    currency: "USD",
    parentId: "",
    isControlAccount: false
  });
  const [createAccountLoading, setCreateAccountLoading] = useState(false);
  const [createAccountError, setCreateAccountError] = useState("");

  // Inline Company Creation Modal States
  const [createCompanyModalOpen, setCreateCompanyModalOpen] = useState(false);
  const [createCompanyType, setCreateCompanyType] = useState("purchase"); // "purchase" | "sales"
  const [createCompanyForm, setCreateCompanyForm] = useState({
    name: "",
    legalName: "",
    baseCurrency: "USD"
  });
  const [createCompanyLoading, setCreateCompanyLoading] = useState(false);
  const [createCompanyError, setCreateCompanyError] = useState("");

  // Inline Master-Creation Modal States
  const [newCountryModal, setNewCountryModal] = useState(false);
  const [newCountryForm, setNewCountryForm] = useState({ name: "" });
  const [newCountryLoading, setNewCountryLoading] = useState(false);
  const [newCountryError, setNewCountryError] = useState("");

  const [newPortModal, setNewPortModal] = useState(false);
  const [newPortForm, setNewPortForm] = useState({ portName: "", countryName: "", transportType: "sea", side: "loading" });
  const [newPortError, setNewPortError] = useState("");
  const [newPortLoading, setNewPortLoading] = useState(false);

  const [customVariationModal, setCustomVariationModal] = useState(false);
  const [customVariationForm, setCustomVariationForm] = useState({ goodsName: "", brand: "", size: "", originCountryId: "" });

  const [newGoodModal, setNewGoodModal] = useState(false);
  const [newGoodForm, setNewGoodForm] = useState({ goodsName: "", chsCode: "", size: "", brand: "", originCountryId: "" });
  const [newGoodLoading, setNewGoodLoading] = useState(false);
  const [newGoodError, setNewGoodError] = useState("");

  // Fetch bank accounts for purchase company
  useEffect(() => {
    if (!form.purchaseCompanyId) { setPurchaseCompanyBanks([]); return; }
    fetch(`/api/erp/companies/${form.purchaseCompanyId}/bank-accounts`)
      .then(r => r.json())
      .then(d => setPurchaseCompanyBanks(d?.banks || d?.data?.banks || []))
      .catch(() => setPurchaseCompanyBanks([]));
  }, [form.purchaseCompanyId]);

  // Fetch bank accounts for sales company
  useEffect(() => {
    if (!form.salesCompanyId) { setSalesCompanyBanks([]); return; }
    fetch(`/api/erp/companies/${form.salesCompanyId}/bank-accounts`)
      .then(r => r.json())
      .then(d => setSalesCompanyBanks(d?.banks || d?.data?.banks || []))
      .catch(() => setSalesCompanyBanks([]));
  }, [form.salesCompanyId]);

  const renderGlobalInfoCards = (fullWidth = false) => {
    // Determine logged-in user's branch details
    let loginBranchName = "N/A";
    let loginBranchCode = "N/A";
    let loginCityName = "N/A";
    let loginCountryName = "N/A";

    if (isSuperAdmin) {
      loginBranchName = "Global System";
      loginBranchCode = "GLOBAL-00";
      loginCountryName = "All";
      loginCityName = "Global HQ";
    } else {
      const uCid = activeSession?.countryIds?.[0] || activeSession?.scopes?.countryIds?.[0];
      const uBid = activeSession?.countryBranchIds?.[0] || activeSession?.scopes?.countryBranchIds?.[0];
      const uCbid = activeSession?.cityBranchIds?.[0] || activeSession?.scopes?.cityBranchIds?.[0];

      const c = countries.find(x => x.id === uCid) || allCountries.find(x => x.id === uCid);
      const mb = mainBranches.find(x => x.id === uBid);
      const cb = cityBranches.find(x => x.id === uCbid);

      if (uCbid && cb) {
        loginBranchName = cb.name || cb.city_name;
        loginBranchCode = cb.code || cb.branch_code;
        loginCityName = cb.city_name || cb.name;
        loginCountryName = c?.name || "N/A";
      } else if (uBid && mb) {
        loginBranchName = mb.name;
        loginBranchCode = mb.code;
        loginCityName = "Main Branch";
        loginCountryName = c?.name || "N/A";
      } else if (uCid && c) {
        loginBranchName = `${c.name} Region`;
        loginBranchCode = c.iso2 || "N/A";
        loginCityName = "All Cities";
        loginCountryName = c.name;
      } else {
        // Fallback to what's in the form if lists haven't loaded yet
        loginBranchName = form.branchName;
        loginBranchCode = form.branchCode;
        loginCityName = form.branchCity;
        loginCountryName = form.branchCountry;
      }
    }

    const primaryRole = (activeSession?.roles?.[0] || activeSession?.scopes?.roles?.[0] || "Super Admin").replace(/_/g, " ");

    // Purchase / Sales panels show only the selected account record and the company THAT account links to.
    // A company name saved on the bill alone (old "first company" fallback) is not shown — see lib/purchases/booking-account-panel.
    const pAccRec = findSelectedAccount(dbAccounts, form.purchaseAccountId, form.purchaseAccountNo, form.purchaseAccountName);
    const sAccRec = findSelectedAccount(dbAccounts, form.salesAccountId, form.salesAccountNo, form.salesAccountName);
    const pAcc = pAccRec || {};
    const sAcc = sAccRec || {};
    const pComp = resolveAccountCompany(pAccRec, dbCompanies, form.purchaseCompanyId) || {};
    const sComp = resolveAccountCompany(sAccRec, dbCompanies, form.salesCompanyId) || {};
    const pCompName = accountCompanyName(pAccRec, pComp.id ? pComp : null);
    const sCompName = accountCompanyName(sAccRec, sComp.id ? sComp : null);
    const countryNameOf = (id) => (id && [...allCountries, ...countries].find(c => String(c.id) === String(id))?.name) || "";
    // Country of the account itself; the booking branch's city only when the account belongs to that same branch.
    const accountCountry = (acc) => countryNameOf(acc.addressCountryId || acc.countryId) || (acc.countryId && String(acc.countryId) === String(form.countryId) ? form.branchCountry : "") || "";
    const accountCity = (acc) => (acc.cityBranchId && String(acc.cityBranchId) === String(form.cityBranchId) ? form.branchCity : "") || "";

    // Real account figures only — never fabricated (no multipliers, no invented defaults).
    const numOrNull = (v) => (v === undefined || v === null || v === "" || Number.isNaN(Number(v)) ? null : Number(v));
    const pCredit = numOrNull(pAcc.totalCredit ?? pAcc.currentBalance ?? form.purchaseAccountCurrentBalance) ?? 0;
    const pDebit = numOrNull(pAcc.totalDebit ?? pAcc.openingBalance ?? form.purchaseAccountOpeningBalance) ?? 0;
    const pBal = numOrNull(pAcc.currentBalance ?? form.purchaseAccountCurrentBalance) ?? 0;

    const sCredit = numOrNull(sAcc.totalCredit ?? sAcc.currentBalance ?? form.salesAccountCurrentBalance) ?? 0;
    const sDebit = numOrNull(sAcc.totalDebit ?? sAcc.openingBalance ?? form.salesAccountOpeningBalance) ?? 0;
    const sBal = numOrNull(sAcc.currentBalance ?? form.salesAccountCurrentBalance) ?? 0;

    const reportData = {
      // Branch Info
      branchName: form.branchName || loginBranchName || "",
      branchCode: form.branchCode || loginBranchCode || "",
      branchType: form.branchType || "",
      parentBranch: form.parentBranch || "",
      branchAddress: form.branchAddress || "",
      branchCity: form.branchCity || loginCityName || "",
      branchState: form.branchState || "",
      branchCountry: form.branchCountry || loginCountryName || "",
      branchPostalCode: form.branchPostalCode || "",
      branchPhone: form.branchPhone || "",
      branchEmail: form.branchEmail || "",
      branchEstablishedDate: form.branchEstablishedDate || "",
      branchStatus: form.branchStatus || "Active",

      // User Info
      userName: form.userName || activeSession?.user?.fullName || "",
      userCode: form.userId ? `SA-${form.userId.slice(0, 4).toUpperCase()}` : "",
      userRole: primaryRole || "",
      userDepartment: form.userDepartment || "",
      userEmail: activeSession?.user?.email || "",
      userPhone: form.userPhone || "",
      userStatus: form.userStatus || "",
      userJoiningDate: form.userJoiningDate || "",
      userPasswordExpiry: form.userPasswordExpiry || "",
      // Never synthesize a login time from the booking date.
      userLastLogin: activeSession?.user?.lastLoginAt || "",
      userLanguage: lang || "",

      // Bill Info
      bookingDate: form.purchaseDate || new Date().toISOString().slice(0, 10),
      fiscalYear: form.fiscalYear || "",
      bookingBranch: form.branchName || loginBranchName || "",
      status: form.salesStatus || "DRAFT",
      systemSerialNo: form.purchaseOrderNo || "",
      // Issued serials only (the saved bill's own numbers); a new, unsaved booking shows "—".
      countrySerialNo: form.countrySerial || loadedBillSerials?.countrySerialNo || "",
      superAdminSerialNo: loadedBillSerials?.superAdminSerialNo || "",
      branchSerialNo: loadedBillSerials?.branchSerialNo || "",
      billContractNo: form.purchaseContractNo || "—",
      paymentType: form.paymentType || "—",
      shipType: form.shipmentType || "—",
      loadingMode: form.shippingMode || "—",
      originCountry: form.origin || "—",

      // Payment Details
      paymentTerms: form.paymentTerms || "—",
      paymentMethod: form.paymentMethod || "—",
      paymentCurrency: form.purchaseCurrency ? `${form.purchaseCurrency} - ${form.purchaseCurrency === "AED" ? "UAE Dirham" : form.purchaseCurrency === "USD" ? "US Dollar" : form.purchaseCurrency}` : "—",

      // Shipping Details
      shippingMode: form.shippingMode || "—",
      shippingLine: form.shippingLine || "—",
      loadingPort: form.loadingPort || "—",
      receivingPort: form.receivingPort || "—",
      containerInfo: form.containerNo ? `${form.containerType || "1x Container"} (${form.containerNo})` : "—",

      // Purchase Account
      purchaseAccountName: form.purchaseAccountName || "—",
      purchaseAccountCode: form.purchaseAccountNo || "—",
      purchaseTotalCredit: typeof pCredit === "number" ? pCredit.toLocaleString(undefined, { minimumFractionDigits: 2 }) : (pCredit || "0.00"),
      purchaseTotalDebit: typeof pDebit === "number" ? pDebit.toLocaleString(undefined, { minimumFractionDigits: 2 }) : (pDebit || "0.00"),
      purchaseBalance: typeof pBal === "number" ? pBal.toLocaleString(undefined, { minimumFractionDigits: 2 }) : (pBal || "0.00"),
      purchaseCompanyName: pCompName || "—",
      purchaseBranch: form.purchaseAccountBranch || pAcc.cityBranchName || "—",
      purchaseCountry: accountCountry(pAcc) || "—",
      purchaseCompanyCode: pComp.code || pComp.company_code || "—",
      purchaseLegalType: pComp.legal_type || pComp.legalType || "—",
      purchaseLicenseNo: pComp.license_no || pComp.licenseNo || "—",
      purchaseTaxRegNo: pComp.tax_reg_no || pComp.taxRegistrationNumber || pComp.taxRegNo || "—",
      purchaseVatRegNo: pComp.vat_reg_no || pComp.vatRegistrationNumber || pComp.vatRegNo || "—",
      purchaseCompanyEstDate: pComp.established_date || pComp.establishedDate || "—",
      purchaseCompanyEmail: pComp.email || pComp.registeredEmail || "—",
      purchaseCompanyPhone: pComp.phone || pComp.mobile || "—",
      purchaseCompanyWebsite: pComp.website || "—",
      purchaseCompanyAddress: pComp.address || pComp.registeredAddress || "—",
      purchaseBankName: (purchaseCompanyBanks[0]?.bankName || purchaseCompanyBanks[0]?.bank_name || pComp.bank_name || pComp.bankName || pAcc.bankName) || "",
      purchaseBankAccountName: (purchaseCompanyBanks[0]?.accountTitle || purchaseCompanyBanks[0]?.account_title || pComp.bank_account_name || pComp.bankAccountName) || "",
      purchaseBankAccountNo: (purchaseCompanyBanks[0]?.accountNumber || purchaseCompanyBanks[0]?.account_number || pComp.bank_account_no || pComp.bankAccountNo) || "",
      purchaseIban: (purchaseCompanyBanks[0]?.iban || purchaseCompanyBanks[0]?.iban_number || pComp.iban || pComp.ibanNo) || "",
      purchaseSwiftCode: (purchaseCompanyBanks[0]?.swiftBic || purchaseCompanyBanks[0]?.swift_bic || pComp.swift_code || pComp.swiftCode) || "",
      purchaseCurrencyLabel: pComp.currency || (form.purchaseCurrency ? `${form.purchaseCurrency} - ${form.purchaseCurrency === "AED" ? "UAE Dirham" : form.purchaseCurrency === "USD" ? "US Dollar" : form.purchaseCurrency}` : "—"),
      purchaseCompanyFax: pComp.fax || pComp.fax_no || pComp.faxNo || "",
      purchaseAccountType: pAcc.accountCategory || pAcc.account_category || pAcc.type || pComp.legal_type || pComp.legalType || "",
      purchaseCity: accountCity(pAcc),
      purchaseBusinessName: pComp.business_name || pComp.trade_name || "",

      // Sales Account
      salesAccountName: form.salesAccountName || "",
      salesAccountCode: form.salesAccountNo || "",
      salesTotalCredit: typeof sCredit === "number" ? sCredit.toLocaleString(undefined, { minimumFractionDigits: 2 }) : (sCredit || "0.00"),
      salesTotalDebit: typeof sDebit === "number" ? sDebit.toLocaleString(undefined, { minimumFractionDigits: 2 }) : (sDebit || "0.00"),
      salesBalance: typeof sBal === "number" ? sBal.toLocaleString(undefined, { minimumFractionDigits: 2 }) : (sBal || "0.00"),
      salesCompanyName: sCompName,
      salesBranch: form.salesAccountBranch || sAcc.cityBranchName || "",
      salesCountry: accountCountry(sAcc),
      salesCity: accountCity(sAcc),
      salesBusinessName: sComp.business_name || sComp.trade_name || "",
      salesCompanyCode: sComp.code || sComp.company_code || "",
      salesLegalType: sComp.legal_type || sComp.legalType || "—",
      salesLicenseNo: sComp.license_no || sComp.licenseNo || "—",
      salesTaxRegNo: sComp.tax_reg_no || sComp.taxRegistrationNumber || sComp.taxRegNo || "—",
      salesVatRegNo: sComp.vat_reg_no || sComp.vatRegistrationNumber || sComp.vatRegNo || "—",
      salesCompanyEstDate: sComp.established_date || sComp.establishedDate || "—",
      salesCompanyEmail: sComp.email || sComp.registeredEmail || "—",
      salesCompanyPhone: sComp.phone || sComp.mobile || "—",
      salesCompanyWebsite: sComp.website || "—",
      salesCompanyAddress: sComp.address || sComp.registeredAddress || "—",
      salesBankName: (salesCompanyBanks[0]?.bankName || salesCompanyBanks[0]?.bank_name || sComp.bank_name || sComp.bankName || sAcc.bankName) || "",
      salesBankAccountName: (salesCompanyBanks[0]?.accountTitle || salesCompanyBanks[0]?.account_title || sComp.bank_account_name || sComp.bankAccountName) || "",
      salesBankAccountNo: (salesCompanyBanks[0]?.accountNumber || salesCompanyBanks[0]?.account_number || sComp.bank_account_no || sComp.bankAccountNo) || "",
      salesIban: (salesCompanyBanks[0]?.iban || salesCompanyBanks[0]?.iban_number || sComp.iban || sComp.ibanNo) || "",
      salesSwiftCode: (salesCompanyBanks[0]?.swiftBic || salesCompanyBanks[0]?.swift_bic || sComp.swift_code || sComp.swiftCode) || "",
      salesCurrencyLabel: sComp.currency || (form.purchaseCurrency ? `${form.purchaseCurrency} - ${form.purchaseCurrency === "AED" ? "UAE Dirham" : form.purchaseCurrency === "USD" ? "US Dollar" : form.purchaseCurrency}` : "—"),
      salesCurrencyCode: form.purchaseCurrency || "—",
      salesCompanyFax: sComp.fax || sComp.fax_no || sComp.faxNo || "",
      salesAccountType: sAcc.accountCategory || sAcc.account_category || sAcc.type || sComp.legal_type || sComp.legalType || "",
      // Opens the selected account's own profile (existing Account Ledger View); disabled when no account is selected.
      onViewPurchaseAccount: pAcc.id ? () => window.open(`/dashboard/accounts/view?accountId=${encodeURIComponent(pAcc.id)}`, "_blank", "noopener") : undefined,
      onViewSalesAccount: sAcc.id ? () => window.open(`/dashboard/accounts/view?accountId=${encodeURIComponent(sAcc.id)}`, "_blank", "noopener") : undefined
    };

    return (
      <div className="w-full mb-3 animate-in fade-in duration-300">
        <PurchaseBookingReportGrid data={reportData} fullWidth={fullWidth} />
      </div>
    );
  };

  // Fetch session & countries on load
  useEffect(() => {
    let cancelled = false;
    async function initSession() {
      if (session) return; // Use prop session if available
      try {
        const response = await fetch("/api/erp/auth/session");
        const payload = await response.json();
        const sessionRes = payload?.data || payload;
        if (!cancelled && sessionRes) {
          setLocalSession(sessionRes);
          const sScopes = sessionRes.scopes || sessionRes || {};
          const isSup = sScopes.isSuperAdmin;
          const userCountryId = (!isSup && sScopes.countryIds?.[0]) ? sScopes.countryIds[0] : null;
          const userCountryBranchId = (!isSup && sScopes.countryBranchIds?.[0]) ? sScopes.countryBranchIds[0] : null;
          const userCityBranchId = (!isSup && sScopes.cityBranchIds?.[0]) ? sScopes.cityBranchIds[0] : null;

          setForm((prev) => ({
            ...prev,
            userName: sessionRes.user?.fullName || sessionRes.fullName || prev.userName,
            userId: sessionRes.user?.id || sessionRes.userId || prev.userId,
            countryId: userCountryId || prev.countryId,
            countryBranchId: userCountryBranchId || prev.countryBranchId,
            cityBranchId: userCityBranchId || prev.cityBranchId
          }));
        }
      } catch (err) {
        console.error("Failed to load session:", err);
      }
    }
    async function initCountries() {
      try {
        const response = await fetch(`/api/erp/locations/countries?lang=${lang}`);
        const res = await response.json();
        const countriesData = res?.data?.countries || res?.countries;
        if (!cancelled && countriesData) {
          setCountries(countriesData);
          if (countriesData.length === 1) {
            setForm(prev => ({ ...prev, countryId: prev.countryId || countriesData[0].id }));
          }
        }
      } catch (err) {
        console.error("Failed to load countries:", err);
      }
    }
    async function initAllCountries() {
      try {
        const response = await fetch(`/api/erp/locations/countries?all=true&limit=500&lang=${lang}`);
        const res = await response.json();
        const countriesData = res?.data?.countries || res?.countries;
        if (!cancelled && countriesData) {
          setAllCountries(countriesData);
        }
      } catch (err) {
        console.error("Failed to load all countries:", err);
      }
    }
    async function initGoods() {
      try {
        const response = await fetch(`/api/erp/goods?limit=500&lang=${lang}`);
        const res = await response.json();
        const goodsData = res?.data?.goods || res?.goods;
        if (!cancelled && goodsData) {
          setDbGoods(goodsData);
        }
      } catch (err) {
        console.error("Failed to load goods master:", err);
      }
    }
    async function initCompanies() {
      try {
        const response = await fetch("/api/erp/companies?limit=500");
        const res = await response.json();
        const companiesData = res?.data?.companies || res?.companies;
        if (!cancelled && companiesData) {
          setDbCompanies(companiesData);
        }
      } catch (err) {
        console.error("Failed to load companies:", err);
      }
    }
    async function initAccounts() {
      try {
        const response = await fetch("/api/erp/accounting/accounts?limit=1000");
        const res = await response.json();
        if (!cancelled && res?.data?.accounts) {
          setDbAccounts(res.data.accounts.map(mapEnterpriseAccount));
        }
      } catch (err) {
        console.error("Failed to load accounts:", err);
      } finally {
        if (!cancelled) setDbAccountsLoading(false);
      }
    }
    async function initPorts() {
      try {
        const [loadRes, recRes] = await Promise.all([
          fetch("/api/erp/ports/loading?all=true&limit=500"),
          fetch("/api/erp/ports/received?all=true&limit=500")
        ]);
        const loadJson = await loadRes.json();
        const recJson = await recRes.json();
        const loadPorts = loadJson?.data?.ports || loadJson?.ports;
        const recPorts = recJson?.data?.ports || recJson?.ports;
        if (!cancelled && loadPorts) {
          setDbLoadingPorts(loadPorts);
        }
        if (!cancelled && recPorts) {
          setDbReceivedPorts(recPorts);
        }
      } catch (err) {
        console.error("Failed to load ports master data:", err);
      }
    }
    initSession();
    initCountries();
    initAllCountries();
    initGoods();
    initAccounts();
    initPorts();
    initCompanies();
    return () => {
      cancelled = true;
    };
  }, []);


  useEffect(() => {
    let cancelled = false;
    async function loadScopedAccounts() {
      try {
        const params = new URLSearchParams({ limit: "1000" });
        if (form.countryId && form.countryId !== "All") params.set("countryId", form.countryId);
        const response = await fetch(`/api/erp/accounting/accounts?${params.toString()}`, { cache: "no-store" });
        const res = await response.json();
        let accounts = [];
        if (!cancelled && res?.data?.accounts && res.data.accounts.length > 0) {
          accounts = res.data.accounts.map(mapEnterpriseAccount);
        }
        // Fallback to fetch all active accounts if scoped filter returned 0
        if (accounts.length === 0) {
          const fallbackRes = await fetch("/api/erp/accounting/accounts?limit=1000", { cache: "no-store" }).then(r => r.json()).catch(() => ({}));
          if (!cancelled && fallbackRes?.data?.accounts && fallbackRes.data.accounts.length > 0) {
            accounts = fallbackRes.data.accounts.map(mapEnterpriseAccount);
          }
        }
        if (!cancelled && accounts.length > 0) {
          setDbAccounts(accounts);
        }
      } catch (err) {
        console.error("Failed to load scoped accounts:", err);
      }
    }
    loadScopedAccounts();
    return () => { cancelled = true; };
  }, [form.countryId, isSuperAdmin]);

  // Fetch full details when supplierId changes
  useEffect(() => {
    if (!form.supplierId) {
      setSupplierDetail(null);
      return;
    }
    let cancelled = false;
    fetch(`/api/erp/customers/${form.supplierId}`)
      .then((r) => r.json())
      .then((json) => {
        const cust = json?.customer || json?.data;
        if (!cancelled && cust) {
          setSupplierDetail(cust);
        }
      })
      .catch(() => null);
    return () => {
      cancelled = true;
    };
  }, [form.supplierId]);

  // Fetch full details when customerId changes
  useEffect(() => {
    if (!form.customerId) {
      setCustomerDetail(null);
      return;
    }
    let cancelled = false;
    fetch(`/api/erp/customers/${form.customerId}`)
      .then((r) => r.json())
      .then((json) => {
        const cust = json?.customer || json?.data;
        if (!cancelled && cust) {
          setCustomerDetail(cust);
        }
      })
      .catch(() => null);
    return () => {
      cancelled = true;
    };
  }, [form.customerId]);

  // Derived country options from Master Settings (pure database-driven, no static fallback lists)
  const masterCountryOptions = useMemo(() => {
    const list = allCountries.length > 0 ? allCountries : countries;
    return [...list].sort((a, b) => (a.name || "").localeCompare(b.name || ""));
  }, [allCountries, countries]);

  const transitCountryOptions = masterCountryOptions;

  // Fully dynamic, database-driven dependent dropdown logic for Loading Ports
  const currentLoadingPorts = useMemo(() => {
    let ports = dbLoadingPorts;
    if (form.loadingCountry) {
      const targetCountry = (form.loadingCountry || "").trim().toLowerCase();
      const filtered = ports.filter(p => (p.country?.name || "").trim().toLowerCase() === targetCountry || (p.country_name || "").trim().toLowerCase() === targetCountry || (p.countryName || "").trim().toLowerCase() === targetCountry);
      if (filtered.length > 0) ports = filtered;
    }
    const mode = form.shippingMode || "By Sea";
    const modeMap = { "By Road": "road", "By Air": "air", "By Sea": "sea" };
    const targetType = modeMap[mode];
    if (targetType) {
      const typeFiltered = ports.filter(p => p.transport_type === targetType || p.transportType === targetType);
      if (typeFiltered.length > 0) return typeFiltered;
    }
    return ports;
  }, [dbLoadingPorts, form.loadingCountry, form.shippingMode]);

  // Fully dynamic, database-driven dependent dropdown logic for Receiving Ports
  const currentReceivedPorts = useMemo(() => {
    let ports = dbReceivedPorts;
    const recCountry = form.receivingCountry || form.receivedCountry || form.destinationCountry || "";
    if (recCountry) {
      const targetCountry = recCountry.trim().toLowerCase();
      const filtered = ports.filter(p => (p.country?.name || "").trim().toLowerCase() === targetCountry || (p.country_name || "").trim().toLowerCase() === targetCountry || (p.countryName || "").trim().toLowerCase() === targetCountry);
      if (filtered.length > 0) ports = filtered;
    }
    const mode = form.shippingMode || "By Sea";
    const modeMap = { "By Road": "road", "By Air": "air", "By Sea": "sea" };
    const targetType = modeMap[mode];
    if (targetType) {
      const typeFiltered = ports.filter(p => p.transport_type === targetType || p.transportType === targetType);
      if (typeFiltered.length > 0) return typeFiltered;
    }
    return ports;
  }, [dbReceivedPorts, form.receivingCountry, form.receivedCountry, form.destinationCountry, form.shippingMode]);

  const selectedDbGood = useMemo(() => {
    if (!form.goodsName) return undefined;
    const searchName = form.goodsName.trim().toUpperCase();
    return dbGoods.find(g =>
      (g.goods_name || g.goodsName || "").trim().toUpperCase() === searchName
    );
  }, [dbGoods, form.goodsName]);

  const availableSizes = useMemo(() => {
    const variations = selectedDbGood?.variations || selectedDbGood?.goods_variations || [];
    let filtered = variations;
    if (form.origin) {
      const originCountry = transitCountryOptions.find(c => c.name === form.origin);
      const originCountryId = originCountry?.id || null;
      if (selectedDbGood?.origin_country_id && selectedDbGood.origin_country_id !== originCountryId) {
        filtered = []; // If good origin mismatch, no sizes
      }
    }
    const sizes = [...new Set(filtered.map(v => (v.size || "").trim().toUpperCase()).filter(Boolean))];
    return sizes;
  }, [selectedDbGood, form.origin, transitCountryOptions]);

  const availableBrands = useMemo(() => {
    const variations = selectedDbGood?.variations || selectedDbGood?.goods_variations || [];
    let filtered = variations;
    if (form.origin) {
      const originCountry = transitCountryOptions.find(c => c.name === form.origin);
      const originCountryId = originCountry?.id || null;
      if (selectedDbGood?.origin_country_id && selectedDbGood.origin_country_id !== originCountryId) {
        filtered = [];
      }
    }
    if (form.size) {
      filtered = filtered.filter(v => (v.size || "").trim().toLowerCase() === (form.size || "").trim().toLowerCase());
    }
    const brands = [...new Set(filtered.map(v => (v.brand || "").trim().toUpperCase()).filter(Boolean))];
    return brands;
  }, [selectedDbGood, form.origin, form.size, transitCountryOptions]);

  const handleSearchBookingOrder = async (searchNeedle, opts = {}) => {
    const needle = String(searchNeedle || "").trim();
    if (!needle) return;
    setBookingSearchLoading(true);
    setSaveMessage(`Searching Booking Order "${needle}"...`);
    try {
      let poData = null;
      // 1. Try by direct ID if UUID
      if (BOOKING_UUID_RE.test(needle)) {
        const pre = opts.fromUrl && urlPrefetchRef.current && urlPrefetchRef.current.id === needle ? urlPrefetchRef.current : null;
        if (pre) urlPrefetchRef.current = false; // used once; later refreshes fetch fresh data
        const { ok: resOk, payload } = pre
          ? await pre.promise
          : await fetch(`/api/erp/purchases/orders/${encodeURIComponent(needle)}?lang=${encodeURIComponent(lang)}`, { credentials: "same-origin" })
              .then(async (res) => ({ ok: res.ok, payload: await res.json().catch(() => ({})) }));
        if (resOk && payload.ok) {
          poData = payload.data?.order ?? payload.order ?? null;
        }
      }

      // 2. Try by PO number or query lookup
      if (!poData) {
        poData = await lookupPurchaseBookingReport(
          needle,
          activeSession?.countryIds?.[0] || activeSession?.scopes?.countryIds?.[0] || null,
          activeSession?.countryBranchIds?.[0] || activeSession?.scopes?.countryBranchIds?.[0] || null,
          activeSession?.cityBranchIds?.[0] || activeSession?.scopes?.cityBranchIds?.[0] || null,
          isSuperAdmin
        );
      }

      // 3. Fallback search via general booking report endpoint
      if (!poData) {
        const generalRes = await fetch(`/api/erp/purchases/booking-journal-report?q=${encodeURIComponent(needle)}&limit=1`, {
          credentials: "same-origin"
        });
        const generalPayload = await generalRes.json().catch(() => ({}));
        if (generalRes.ok && generalPayload.data?.reports?.[0]) {
          poData = generalPayload.data.reports[0];
        }
      }

      if (poData?.id && !poData.updated_at) {
        const res = await fetch(`/api/erp/purchases/orders/${encodeURIComponent(poData.id)}?lang=${encodeURIComponent(lang)}`, {
          credentials: "same-origin", cache: "no-store"
        });
        const payload = await res.json().catch(() => ({}));
        poData = res.ok ? payload.data?.order : null;
      }
      if (poData?.id && poData.updated_at) {
        let rawFormData = poData.form_data || {};
        if (typeof rawFormData === "string") {
          try { rawFormData = JSON.parse(rawFormData); } catch (_) {}
        }
        const loadedForm = (rawFormData && typeof rawFormData === "object" && rawFormData.form) ? rawFormData.form : {};
        let loadedGoods = (rawFormData && typeof rawFormData === "object" && Array.isArray(rawFormData.goodsEntries) && rawFormData.goodsEntries.length)
          ? rawFormData.goodsEntries
          : (Array.isArray(poData.items) ? poData.items.map((item, idx) => ({
              allotName: item.allotName || "",
              goodsId: item.productId || item.goodsId || null,
              goodsName: item.goodsName || item.productName || item.name || "",
              size: item.size || "-",
              brand: item.brand || "-",
              origin: item.origin || "-",
              hsCode: item.hsCode || "-",
              qtyName: item.unitName || item.qtyName || "BAGS",
              qtyNo: Number(item.quantity || item.qtyNo || 0),
              qtyKgs: Number(item.qtyKgs || item.unitWeight || 0),
              grossWeight: Number(item.grossWeight || 0),
              emptyKgs: Number(item.emptyKgs || 0),
              netWeight: Number(item.netWeight || 0),
              priceType: item.priceType || "P/KGs",
              divideType: item.divideType || "D/KGs",
              divideWeight: Number(item.divideWeight || item.unitWeight || 1),
              coursePrice: Number(item.rateOriginal || item.rateUsd || item.coursePrice || 0),
              currencyType: poData.currency_code || item.currencyType || "USD",
              purchaseCurrency: poData.currency_code || item.currencyType || "USD",
              secondaryCurrency: poData.payment_currency || "AED",
              exchangeRate: Number(poData.exchange_rate || item.exchangeRate || 1),
              totalAmount: Number(item.totalOriginal || item.totalUsd || item.totalAmount || 0),
              op: item.op || "*",
              finalAmount: Number(item.totalLocal || item.finalAmount || 0)
            })) : []);

        const poNumber = poData.purchase_order_no || poData.purchaseBookingOrderNumber || loadedForm.purchaseOrderNo || needle;
        const contractNumber = poData.purchase_contract_no || poData.purchaseContractNo || loadedForm.purchaseContractNo || "";

        setSavedOrderId(poData.id);
        setSavedOrderVersion(poData.updated_at);
        setSavedOrderNo(poNumber);
        {
          const wf = (rawFormData && typeof rawFormData === "object" && rawFormData.workflow) || {};
          setLoadedBillSerials({
            countrySerialNo: wf.countrySerialNo || poData.country_transaction_serial_number || "",
            superAdminSerialNo: wf.superAdminSerialNo || "",
            branchSerialNo: wf.branchSerialNo || poData.branch_transaction_serial_number || "",
            // transferred / posted bills are the only ones the Loading queue lists (app/api/erp/purchases/loading-records)
            posted: String(poData.status || "").toLowerCase() === "transferred"
              || String(poData.ledger_posting_status || "").toLowerCase() === "posted"
              || String(wf.transferStatus || "").toLowerCase() === "transferred",
          });
        }

        const mergedCountryId = loadedForm.countryId || poData.country_id || poData.countryId || "";
        const mergedCountryBranchId = loadedForm.countryBranchId || poData.country_branch_id || poData.countryBranchId || poData.branch_id || poData.branchId || "";
        const mergedCityBranchId = loadedForm.cityBranchId || poData.city_branch_id || poData.cityBranchId || "";
        const acctMeta = poData.accountDetails || {};
        const pAcct = acctMeta.purchaseAccount || {};
        const sAcct = acctMeta.salesAccount || {};

        setLoadedOrderRecord(poData);
        onOrderNoResolved?.(poNumber || "");
        setForm((prev) => ({
          ...prev,
          ...loadedForm,
          countryId: mergedCountryId,
          countryBranchId: mergedCountryBranchId,
          cityBranchId: mergedCityBranchId,
          branchCountry: loadedForm.branchCountry || poData.country_name || prev.branchCountry,
          parentBranch: loadedForm.parentBranch || poData.main_branch_name || prev.parentBranch,
          branchName: loadedForm.branchName || poData.city_branch_name || poData.main_branch_name || prev.branchName,
          branchCode: loadedForm.branchCode || poData.city_branch_code || poData.main_branch_code || prev.branchCode,
          purchaseCompanyName: loadedForm.purchaseCompanyName || pAcct.companyName || poData.companies?.name || prev.purchaseCompanyName,
          purchaseCompanyAddress: loadedForm.purchaseCompanyAddress || pAcct.address || prev.purchaseCompanyAddress,
          purchaseCompanyPhone: loadedForm.purchaseCompanyPhone || pAcct.phone || prev.purchaseCompanyPhone,
          salesCompanyName: loadedForm.salesCompanyName || sAcct.companyName || prev.salesCompanyName,
          salesCompanyAddress: loadedForm.salesCompanyAddress || sAcct.address || prev.salesCompanyAddress,
          salesCompanyPhone: loadedForm.salesCompanyPhone || sAcct.phone || prev.salesCompanyPhone,
          salesCompanyFax: loadedForm.salesCompanyFax || sAcct.fax || prev.salesCompanyFax,
          purchaseAccountCurrency: loadedForm.purchaseAccountCurrency || pAcct.currency || prev.purchaseAccountCurrency,
          salesAccountCurrency: loadedForm.salesAccountCurrency || sAcct.currency || prev.salesAccountCurrency,
          purchaseAccountKind: loadedForm.purchaseAccountKind || pAcct.kind || prev.purchaseAccountKind,
          salesAccountKind: loadedForm.salesAccountKind || sAcct.kind || prev.salesAccountKind,
          purchaseOrderNo: poNumber,
          purchaseContractNo: contractNumber,
          currencyType: loadedForm.currencyType || poData.currency_code || prev.currencyType || "USD",
          purchaseCurrency: loadedForm.purchaseCurrency || poData.purchase_currency || poData.currency_code || "USD",
          secondaryCurrency: loadedForm.secondaryCurrency || poData.payment_currency || "AED",
          paymentCurrency: loadedForm.paymentCurrency || poData.payment_currency || "AED",
          exchangeRate: loadedForm.exchangeRate !== undefined ? loadedForm.exchangeRate : (Number(poData.exchange_rate) || prev.exchangeRate || 1),
          translations: rawFormData.translations || poData.translations || prev.translations || null,
        }));
        setScopeConfirmed(true);
        // The saved booking carries its own scope — never ask a Super Admin to pick one again.
        setShowScopeModal(false);

        if (loadedForm.purchaseAccountName || loadedForm.purchaseAccountNo) {
          setPurchaseSearch(loadedForm.purchaseAccountName || loadedForm.purchaseAccountNo || "");
        }
        if (loadedForm.salesAccountName || loadedForm.salesAccountNo) {
          setSalesSearch(loadedForm.salesAccountName || loadedForm.salesAccountNo || "");
        }

        setGoodsEntries(loadedGoods);

        if (rawFormData.reports && Array.isArray(rawFormData.reports)) {
          setReportsList(rawFormData.reports);
        }

        const wfObj = (rawFormData && typeof rawFormData === "object" && rawFormData.workflow) || {};
        const orderPosted = String(poData.ledger_posting_status || "").toLowerCase() === "posted"
          || String(poData.status || "").toLowerCase() === "transferred"
          || String(wfObj.transferStatus || "").toLowerCase() === "transferred";
        setIsTransferred(orderPosted);
        if (orderPosted) {
          const roz = poData.roznamchaDetails || {};
          setTransferredData({
            purchaseOrderNo: poNumber,
            transferDate: roz.transferAt || wfObj.transferredAt || wfObj.posting?.postedAt || null,
            roznamchaSerialNo: roz.superAdminSerialNo || wfObj.superAdminSerialNo || wfObj.roznamchaSerialNo || null,
            payDidSerialNo: wfObj.payDidSerialNo || null,
            ledgerPostingStatus: "OK / Transferred",
            drRoznamchaNo: roz.drRoznamchaNo || null,
            crRoznamchaNo: roz.crRoznamchaNo || null,
            transferredBy: roz.transferredBy || wfObj.posting?.postedBy?.name || loadedForm.transferAudit?.userName || null,
          });
        } else {
          setTransferredData(null);
        }

        setIsFormOpen(true);
        setEditingGoodsIndex(null);
        if (initialUrlLoadDoneRef.current !== needle) {
          initialUrlLoadDoneRef.current = needle;
          const requestedStep = String(searchParams.get("step") || "").toLowerCase();
          if (requestedStep === "4" || requestedStep === "reports" || requestedStep === "reports_tab") {
            setActiveTab("reports_tab");
          } else if (requestedStep === "5" || requestedStep === "verify" || requestedStep === "report") {
            setActiveTab("report");
          } else {
            setActiveTab("booking");
          }
        }
        setSaveMessage(`Purchase Booking "${poNumber}" loaded successfully for editing.`);
      } else {
        if (!opts.fromUrl) alert(`Purchase Booking "${needle}" not found. Please verify the booking number.`);
        setSaveMessage(`Booking "${needle}" not found.`);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Error searching booking order.";
      if (!opts.fromUrl) alert(msg);
      setSaveMessage(msg);
    } finally {
      setBookingSearchLoading(false);
    }
  };

  // Load existing purchase order if purchaseOrderNo, id, purchaseId, or orderId is in URL query parameters
  useEffect(() => {
    const poNo = searchParams.get("purchaseOrderNo");
    const orderId = searchParams.get("id") || searchParams.get("purchaseOrderId") || searchParams.get("purchaseId") || searchParams.get("orderId");
    if (!poNo && !orderId) { setUrlLoadState("idle"); return; }

    const needle = String(orderId || poNo).trim();
    // An id link does not need the session (the API checks access itself); a booking-number search does.
    if (!activeSession && !BOOKING_UUID_RE.test(needle)) return;
    const loadKey = `${needle}|${lang}`;
    if (urlLoadKeyRef.current === loadKey) return; // the session arriving later must not load it twice
    const alreadyOpen = initialUrlLoadDoneRef.current === needle;
    urlLoadKeyRef.current = loadKey;
    // Already open (e.g. the language changed): refresh quietly, without the "Opening…" screen.
    if (alreadyOpen) { setUrlLoadState("done"); handleSearchBookingOrder(needle, { fromUrl: true }); return; }
    setUrlLoadState("loading");
    handleSearchBookingOrder(needle, { fromUrl: true }).then(() => {
      const ok = initialUrlLoadDoneRef.current === needle;
      if (!ok) urlLoadKeyRef.current = ""; // let the session-ready rerun (booking-number search) try again
      setUrlLoadState(ok ? "done" : "failed");
    });
  }, [
    searchParams.get("purchaseOrderNo"),
    searchParams.get("id"),
    searchParams.get("purchaseOrderId"),
    searchParams.get("purchaseId"),
    searchParams.get("orderId"),
    !!activeSession,
    lang
  ]);

  // Set initial scope fields for scoped users
  useEffect(() => {
    if (!activeSession) return;
    if (activeSession.isSuperAdmin || activeSession.scopes?.isSuperAdmin) return;

    const cid = activeSession.countryIds?.[0] || activeSession.scopes?.countryIds?.[0] || "";
    const bid = activeSession.countryBranchIds?.[0] || activeSession.scopes?.countryBranchIds?.[0] || "";
    const cbid = activeSession.cityBranchIds?.[0] || activeSession.scopes?.cityBranchIds?.[0] || "";

    setForm(prev => {
      const next = {
        ...prev,
        countryId: prev.countryId || cid,
        countryBranchId: prev.countryBranchId || bid,
        cityBranchId: prev.cityBranchId || cbid
      };
      return next.countryId === prev.countryId && next.countryBranchId === prev.countryBranchId && next.cityBranchId === prev.cityBranchId ? prev : next;
    });
  }, [activeSession?.id, activeSession?.userId, activeSession?.countryIds?.[0], activeSession?.countryBranchIds?.[0], activeSession?.cityBranchIds?.[0], activeSession?.scopes?.countryIds?.[0], activeSession?.scopes?.countryBranchIds?.[0], activeSession?.scopes?.cityBranchIds?.[0], activeSession?.isSuperAdmin, activeSession?.scopes?.isSuperAdmin]);

  // Country-to-Country Purchase: load destination Main Branches when destCountryId changes.
  useEffect(() => {
    let cancelled = false;
    const destCountryId = form.destCountryId;
    if (!destCountryId) {
      setDestMainBranches([]);
      return;
    }
    async function loadDestCountryBranches() {
      try {
        const res = await fetch(`/api/erp/locations/branches/main?countryId=${encodeURIComponent(destCountryId)}&lang=${lang}`).then(r => r.json());
        const list = res?.data?.branches || res?.branches || [];
        if (!cancelled) setDestMainBranches(list);
      } catch (err) {
        console.error("Failed to load destination country branches:", err);
      }
    }
    loadDestCountryBranches();
    return () => { cancelled = true; };
  }, [form.destCountryId]);

  // Country-to-Country Purchase: load destination City Branches when destCountryId/destCountryBranchId changes.
  useEffect(() => {
    let cancelled = false;
    const destCountryId = form.destCountryId;
    if (!destCountryId) {
      setDestCityBranches([]);
      return;
    }
    async function loadDestCityBranches() {
      try {
        const queryParams = new URLSearchParams({ countryId: destCountryId });
        if (form.destCountryBranchId) queryParams.append("countryBranchId", form.destCountryBranchId);
        const res = await fetch(`/api/erp/locations/branches/city?${queryParams.toString()}&lang=${lang}`).then(r => r.json());
        const list = res?.data?.cityBranches || res?.data?.branches || res?.cityBranches || [];
        if (!cancelled) setDestCityBranches(list);
      } catch (err) {
        console.error("Failed to load destination city branches:", err);
      }
    }
    loadDestCityBranches();
    return () => { cancelled = true; };
  }, [form.destCountryId, form.destCountryBranchId]);

  // Sync Branch Code and Name for Branch Serial display and generate formatted Bill No
  useEffect(() => {
    let selectedBranch = null;
    if (form.cityBranchId && cityBranches.length > 0) {
      selectedBranch = cityBranches.find(cb => cb.id === form.cityBranchId);
    } else if (form.countryBranchId && mainBranches.length > 0) {
      selectedBranch = mainBranches.find(b => b.id === form.countryBranchId);
    }

    if (selectedBranch) {
      const codeBase = selectedBranch.code || "BR";
      const suffix = form.purchaseOrderNo ? form.purchaseOrderNo.split("-").pop() : "0000";

      const parts = codeBase.split("-");
      let serialPrefix = codeBase;
      let cityCode = "CITY";
      if (parts.length >= 3) {
        serialPrefix = parts.slice(0, 2).join("-");
        cityCode = parts[1];
      } else if (parts.length === 2) {
        cityCode = parts[1];
      }

      const country = transitCountryOptions.find(c => String(c.id) === String(form.countryId));
      const countryPrefix = country ? (country.iso2 || country.name.substring(0, 2).toUpperCase()) : "CT";

      setForm(prev => {
        const newCode = `${serialPrefix}-${suffix}`;
        const newName = selectedBranch.name || selectedBranch.city_name || prev.branchName;
        const branchNameWord = newName ? newName.split(" ")[0].toUpperCase() : cityCode;
        const newBillNo = `${branchNameWord}-${suffix}`;

        if (prev.branchCode === newCode && prev.branchName === newName && prev.billNo === newBillNo && prev.branchCountry === (country?.name || "")) return prev;
        return {
          ...prev,
          branchName: newName,
          branchCode: newCode,
          billNo: newBillNo,
          branchCountry: country ? country.name : ""
        };
      });
    } else {
      setForm(prev => {
        if (!prev.branchCode) {
          return {
            ...prev,
            branchName: "",
            branchCode: "",
            branchCity: "",
            branchCountry: ""
          };
        }
        return prev;
      });
    }
  }, [form.countryId, form.countryBranchId, form.cityBranchId, mainBranches, cityBranches, form.purchaseOrderNo, transitCountryOptions]);

  // The branch's automatic Business accounts and manually selectable trade accounts are
  // different. Resolve defaults from a complete, exact-scope read; the manual picker
  // below retains authorized interbranch/inter-country trade options.
  const branchAccountScope = branchBusinessScopeKey(form);
  const savedBillRef = searchParams.get("id") || searchParams.get("purchaseOrderId") ||
    searchParams.get("purchaseId") || searchParams.get("orderId") || searchParams.get("purchaseOrderNo");
  useEffect(() => {
    if (!isFormOpen || savedOrderId || savedBillRef || !branchAccountScope) return;
    const controller = new AbortController();
    const params = new URLSearchParams({ countryId: form.countryId, limit: "1000", lang: "en" });
    if (form.countryBranchId) params.set("countryBranchId", form.countryBranchId);
    if (form.cityBranchId) params.set("cityBranchId", form.cityBranchId);
    fetch(`/api/erp/accounting/accounts?${params.toString()}`, { cache: "no-store", signal: controller.signal })
      .then(async response => {
        if (!response.ok) return;
        const body = await response.json();
        const rows = body?.data?.accounts;
        // At the cap there could be another candidate hidden beyond the page.
        if (!controller.signal.aborted && body?.ok && Array.isArray(rows) && rows.length < 1000) {
          setBranchAccountCandidates({ scope: branchAccountScope, accounts: rows.map(mapEnterpriseAccount) });
        }
      })
      .catch(error => { if (!controller.signal.aborted) console.error("Failed to load branch Business accounts:", error); });
    return () => controller.abort();
  }, [isFormOpen, savedOrderId, savedBillRef, branchAccountScope]);

  useEffect(() => {
    if (!isFormOpen || savedOrderId || savedBillRef) return; // do not rewrite an existing bill, not even a missing side
    const rows = branchAccountCandidates?.scope === branchAccountScope ? branchAccountCandidates.accounts : [];
    const defaults = branchBusinessAccountDefaults(rows, form);
    for (const side of ["purchase", "sales"]) {
      const choice = accountChoice.current[side];
      const action = branchDefaultAction({
        savedBill: false, scope: branchAccountScope, choice, candidate: defaults[side],
        selected: { id: form[`${side}AccountId`], code: form[`${side}AccountNo`], name: form[`${side}AccountName`] },
      });
      if (action.type === "select") {
        applyAccountMaster(side, action.account, branchAccountScope);
      } else if (action.type === "clear") {
        const pref = `${side}Account`;
        const party = side === "purchase" ? "supplier" : "customer";
        setForm(prev => {
          if (accountChoice.current[side] !== choice || String(prev[`${side}AccountId`] || "") !== choice?.id) return prev;
          const fields = Object.keys(prev).filter(k => k.startsWith(pref) || k.startsWith(`${side}Company`) || k === `${party}Id` || k === `${party}Name`);
          return {
            ...prev, ...Object.fromEntries(fields.map(k => [k, DEFAULT_FORM[k] ?? ""])),
          };
        });
      }
    }
  }, [isFormOpen, savedOrderId, savedBillRef, branchAccountScope, branchAccountCandidates]);

  // Load latest exchange rate and set currency when country or branch changes
  useEffect(() => {
    const countryId = form.countryId;
    let localCurrency = ""; // Do NOT default to PKR unconditionally!
    const activeCountry = transitCountryOptions.find(c => String(c.id) === String(countryId)) || countries.find(c => String(c.id) === String(countryId));

    // Determine the active country name or ISO from either the selected country or the user's session scope
    const cName = activeCountry?.name || session?.countryName || session?.scopes?.countryName || "";
    const iso = activeCountry?.iso2 || "";

    if (cName) {
      const name = cName.toUpperCase();
      if (iso === "AE" || name.includes("UNITED ARAB EMIRATES") || name.includes("DUBAI") || name.includes("UAE")) localCurrency = "AED";
      else if (iso === "PK" || name.includes("PAKISTAN")) localCurrency = "PKR";
      else if (iso === "AF" || name.includes("AFGHANISTAN")) localCurrency = "AFN";
      else if (iso === "IN" || name.includes("INDIA")) localCurrency = "INR";
      else if (iso === "IR" || name.includes("IRAN")) localCurrency = "IRR";
      else if (iso === "US" || name.includes("UNITED STATES")) localCurrency = "USD";
    }

    // Fallback if no country match
    if (!localCurrency) localCurrency = "USD";


    setForm((prev) => {
      let newPurchaseCurr = prev.purchaseCurrency;
      let newPurchaseAccCurr = prev.purchaseAccountCurrency;
      let newSalesAccCurr = prev.salesAccountCurrency;

      // If no account is selected, sync the ledger currencies to the branch's local currency.
      // This prevents a stale "PKR" default from sticking when country options load late.
      if (!prev.purchaseAccountNo) {
        newPurchaseCurr = localCurrency;
        newPurchaseAccCurr = localCurrency;
      }
      if (!prev.salesAccountNo) {
        newSalesAccCurr = localCurrency;
      }

      return {
        ...prev,
        // We no longer blindly overwrite currencyType so product pricing can remain independent.
        purchaseCurrency: newPurchaseCurr || localCurrency,
        purchaseAccountCurrency: newPurchaseAccCurr || localCurrency,
        salesAccountCurrency: newSalesAccCurr || localCurrency,
        secondaryCurrency: (prev.secondaryCurrency === "PKR" && localCurrency !== "PKR") ? localCurrency : (prev.secondaryCurrency || localCurrency),
      };
    });
  }, [form.countryId, form.countryBranchId, transitCountryOptions]);

  // Keep display labels in sync with UUID scopes
  useEffect(() => {
    const activeCountry = countries.find(c => c.id === form.countryId);
    const activeMainBranch = mainBranches.find(b => b.id === form.countryBranchId);
    const activeCityBranch = cityBranches.find(cb => cb.id === form.cityBranchId);

    setForm(prev => ({
      ...prev,
      branchCountry: activeCountry?.name || prev.branchCountry,
      branchName: activeCityBranch?.name || activeMainBranch?.name || prev.branchName,
      branchCode: activeCityBranch?.code || activeMainBranch?.code || prev.branchCode,
      branchCity: activeCityBranch?.city_name || prev.branchCity,
    }));
  }, [form.countryId, form.countryBranchId, form.cityBranchId, countries, mainBranches, cityBranches]);

  // Dynamic live item totals (used for display in Step 2)
  const currentItemTotals = useMemo(() => calculateItemTotals(form), [form]);

  // Aggregated totals over all goods entries
  const reportTotals = useMemo(() => {
    const totalGross = goodsEntries.reduce((sum, item) => sum + Number(item.grossWeight || 0), 0);
    const totalNet = goodsEntries.reduce((sum, item) => sum + Number(item.netWeight || 0), 0);
    const grandFinal = goodsEntries.reduce((sum, item) => sum + Number(item.finalAmount || 0), 0);
    const grandPrimaryFinal = goodsEntries.reduce((sum, item) => sum + Number(item.totalAmount || 0), 0);
    const totalQty = goodsEntries.reduce((sum, item) => sum + Number(item.qtyNo || 0), 0);
    const totalDeductions = goodsEntries.reduce((sum, item) => sum + Number((item.qtyNo * item.emptyKgs) || 0), 0);
    return {
      totalGross,
      totalNet,
      grandFinal,
      grandPrimaryFinal,
      totalQty,
      totalDeductions
    };
  }, [goodsEntries]);

  const setValue = (key, value) => setForm((prev) => ({ ...prev, [key]: value }));
  // Exchange rate is typed as text (inputMode="decimal"), not <input type="number">: in UR/AR/FA/PS the browser parses a
  // number input with the page's RTL locale, so "3." read as empty and the field cleared (owner report 2026-12-13).
  // The raw text is kept while typing; Arabic-Indic / Persian digits and "٫" / "," become Latin digits and ".".
  const [fxRateText, setFxRateText] = useState(null);
  const onFxRateType = (rawValue) => {
    const raw = String(rawValue ?? "")
      .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
      .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06F0))
      .replace(/[\u066B,]/g, ".")
      .replace(/[\u066C\s]/g, "");
    if (!/^\d*\.?\d*$/.test(raw)) return;
    setFxRateText(raw);
    setValue("exchangeRate", raw === "" || raw === "." ? "" : Number(raw));
  };

  // ===== 3-step entry (Booking → Goods → Shipping & Payment) — see lib/purchases/booking-steps.ts =====
  const pbkT = useCallback((key, fallback) => t(lang, `pbk.${key}`, fallback), [lang]);
  const pbkLabelCls = "block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1";
  const pbkFieldCls = "w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-900 dark:text-slate-100 font-semibold outline-none focus:border-blue-500 text-xs h-9";
  // Goods lines re-priced with the booking's CURRENT exchange rate / method (Step 1 owns the FX).
  const pricedGoods = useMemo(
    () => goodsEntries.map((line) => priceGoodsLine(line, { exchangeRate: form.exchangeRate, operator: form.operator })),
    [goodsEntries, form.exchangeRate, form.operator]
  );
  const stepTotals = useMemo(() => bookingTotals(pricedGoods), [pricedGoods]);
  const currentLineCalc = calculateGoodsLine(form);
  const [transportOptions, setTransportOptions] = useState({});
  const [shipRoutes, setShipRoutes] = useState([]);
  const shipModes = shipModesOf(form);
  useEffect(() => {
    let cancelled = false;
    fetch("/api/erp/purchases/booking-transport-options", { credentials: "same-origin" })
      .then((r) => r.json())
      .then((json) => { if (!cancelled && json?.ok) { setTransportOptions(json.data?.options || {}); setShipRoutes(json.data?.shipRoutes || []); } })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);
  const [stepSaving, setStepSaving] = useState(false);
  const [stepNotice, setStepNotice] = useState("");
  const stepSavingRef = React.useRef(false);

  /** Required-field check for one step. Returns the first problem as a translated message, or "". */
  const stepProblem = (step, draft = form, lines = goodsEntries) => {
    const need = (label) => t(lang, "pbk.err_required", "Please fill in: {field}").replace("{field}", label);
    if (step === "booking") {
      if (!draft.purchaseAccountNo) return need(pbkT("purchase_account_dr", "Purchase Account (DR)"));
      if (!draft.salesAccountNo) return need(pbkT("sales_account_cr", "Sales Account (CR)"));
      if (!String(draft.purchaseContractNo || "").trim()) return need(pbkT("contract_no", "Contract No."));
      if (!draft.purchaseDate) return need(pbkT("contract_date", "Contract Date"));
      if (!draft.paymentType) return need(pbkT("payment_condition", "Payment Condition"));
      if (!draft.sendReceiveTerm) return need(pbkT("send_receive_term", "Send / Receive Term"));
      if (!draft.paymentCountry) return need(pbkT("payment_country", "Payment Country"));
      const modes = shipModesOf(draft);
      if (modes.includes("By Sea")) {
        if (!draft.containerSize) return need(pbkT("container_size", "Container Size"));
        if (!draft.containerName) return need(pbkT("container_name", "Container Name"));
        if (!(Number(draft.containerCount) >= 1)) return need(pbkT("container_qty", "Container Qty"));
      }
      if (modes.includes("By Road")) {
        if (!draft.truckName) return need(pbkT("truck_name", "Truck Name"));
        if (!(Number(draft.truckCount) >= 1)) return need(pbkT("truck_qty", "Truck Qty"));
      }
      if (modes.includes("By Air")) {
        if (!draft.cargoPlaneName) return need(pbkT("cargo_plane_name", "Cargo Plane Name"));
      }
      if (!draft.currencyType) return need(pbkT("purchase_currency", "Purchase Currency"));
      if (!(Number(draft.exchangeRate) > 0)) return need(pbkT("exchange_rate", "Exchange Rate"));
      if (!draft.secondaryCurrency) return need(pbkT("final_currency", "Final Currency"));
      return "";
    }
    if (step === "goods") {
      if (!lines.length) return t(lang, "pbk.err_no_goods", "Add at least one goods item to the list.");
      return "";
    }
    if (step === "shipping") {
      const kind = paymentConditionKind(draft.paymentType);
      if (kind === "none") return need(pbkT("payment_condition", "Payment Condition"));
      if (kind === "advance") {
        const pct = Number(draft.advancePercent);
        if (!(pct > 0 && pct <= 100)) return need(pbkT("advance_percent", "Advance %"));
        if (!draft.advancePaymentDate) return need(pbkT("advance_payment_date", "Advance Payment Date"));
        if (!draft.paymentDate) return need(pbkT("remaining_payment_date", "Remaining Payment Date"));
      } else if (kind === "endorse") {
        if (!draft.endorseDate) return need(pbkT("endorse_date", "Endorse Date"));
        if (!draft.paymentDate) return need(pbkT("remaining_payment_date", "Remaining Payment Date"));
      } else if (!draft.paymentDate) {
        return need(pbkT("payment_due_date", "Payment Due Date"));
      }
      if (!draft.loadingCountry) return need(pbkT("loading_country", "Loading Country"));
      if (!(draft.loadingPort || draft.loadingBorder || draft.airportName)) return need(pbkT("loading_port", "Loading Port / Border"));
      if (!draft.loadingDate) return need(pbkT("loading_date", "Loading Date"));
      if (draft.hasTransit === "yes") {
        if (!draft.transitCountry) return need(pbkT("transit_country", "Transit Country"));
        if (!draft.transitPort) return need(pbkT("transit_entry_port", "Transit Entry Port / Border"));
        if (!draft.transitExitPort) return need(pbkT("transit_exit_port", "Transit Exit Port / Border"));
      }
      if (!(draft.receivingCountry || draft.receivedCountry)) return need(pbkT("receiving_country", "Receiving Country"));
      if (!(draft.receivingPort || draft.receivedPort)) return need(pbkT("receiving_port", "Receiving Port / Border"));
      if (!draft.receivedDate) return need(pbkT("receiving_date", "Receiving Date"));
      return "";
    }
    return "";
  };

  /** Validation for the goods item currently in the left-hand form (Step 2). */
  const pendingGoodsProblem = (draft = form) => {
    const need = (label) => t(lang, "pbk.err_required", "Please fill in: {field}").replace("{field}", label);
    if (!String(draft.origin || "").trim()) return need(pbkT("origin_country", "Origin Country"));
    if (!String(draft.goodsName || "").trim()) return need(pbkT("goods_name", "Goods Name"));
    if (!draft.qtyName) return need(pbkT("qty_name", "Quantity Name"));
    if (!(Number(draft.qtyNo) > 0)) return need(pbkT("qty_no", "Quantity No."));
    const pt = String(draft.priceType || "P/KGs");
    if (pt !== "P/Qty" && !(Number(draft.qtyKgs) > 0)) return need(pbkT("qty_kgs", "Weight per Quantity (KG)"));
    if (Number(draft.emptyKgs || 0) < 0 || (Number(draft.qtyKgs) > 0 && Number(draft.emptyKgs || 0) >= Number(draft.qtyKgs))) {
      return t(lang, "pbk.err_empty_weight", "Empty / Bardana weight must be less than the weight per quantity.");
    }
    if (!(Number(draft.coursePrice) > 0)) return need(pbkT("price_rate", "Price Rate"));
    return "";
  };

  /** Build a goods line from the left-hand form (Step 2) with the automatic weight / amount calculation. */
  const goodsLineFromForm = (draft, base = {}) => {
    const calc = calculateGoodsLine(draft);
    const selectedGood = dbGoods.find((g) => (g.goods_name || g.goodsName || "").trim().toUpperCase() === String(draft.goodsName || "").trim().toUpperCase());
    const priced = priceGoodsLine({ ...calc, qtyNo: draft.qtyNo }, { exchangeRate: draft.exchangeRate, operator: draft.operator });
    return {
      ...base,
      allotName: draft.allotName || "",
      goodsId: selectedGood?.id || base.goodsId || null,
      goodsName: draft.goodsName,
      size: draft.size || "-",
      brand: draft.brand || "-",
      variety: draft.variety || "",
      extraDetails: draft.extraDetails || "",
      origin: draft.origin || "-",
      hsCode: draft.hsCode || "-",
      qualityReport: draft.qualityReport || "",
      qtyName: draft.qtyName || "BAGS",
      qtyNo: Number(draft.qtyNo || 0),
      qtyKgs: Number(draft.qtyKgs || 0),
      grossWeight: calc.grossWeight,
      emptyKgs: Number(draft.emptyKgs || 0),
      netWeight: calc.netWeight,
      priceType: draft.priceType || "P/KGs",
      divideType: draft.divideType || "D/KGs",
      divideWeight: Number(draft.divideWeight || 1),
      coursePrice: Number(draft.coursePrice || 0),
      currencyType: draft.currencyType || "USD",
      purchaseCurrency: draft.purchaseCurrency || draft.currencyType || "USD",
      secondaryCurrency: draft.secondaryCurrency || "",
      exchangeRate: Number(draft.exchangeRate || 1),
      totalAmount: calc.totalAmount,
      op: draft.operator === "/" ? "/" : "*",
      finalAmount: priced.finalAmount
    };
  };

  const CLEARED_GOODS_FIELDS = {
    goodsName: "", size: "", brand: "", variety: "", extraDetails: "", hsCode: "", qtyNo: 0, qtyKgs: 0, emptyKgs: 0,
    netWeight: "", coursePrice: 0, allotName: "", qualityReport: "", manualTotalAmount: "", manualFinalAmount: ""
  };

  /** Read the saved record again (who saved it, the Roznamcha numbers); the text being typed is not touched. */
  const refreshOrderRecord = async (id) => {
    if (!id) return;
    const json = await fetch(`/api/erp/purchases/orders/${encodeURIComponent(id)}?lang=${encodeURIComponent(lang)}`, { credentials: "same-origin", cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null)).catch(() => null);
    const order = json?.ok !== false ? json?.data?.order : null;
    if (order) setLoadedOrderRecord(order);
  };

  /**
   * Save the booking as a DRAFT from any step. Never transfers or posts (no ledger / payment / stock
   * entries) — only POST /orders (new) or PATCH /orders/:id (existing). Returns true on success.
   */
  const saveDraftStep = async (step, { lines = goodsEntries, nextTab = null } = {}) => {
    if (stepSavingRef.current) return false;
    if (!validateStep1Ownership()) return false;
    const problem = stepProblem(step, form, lines);
    if (problem) { alert(problem); return false; }
    stepSavingRef.current = true;
    setStepSaving(true);
    setSaveMessage("");
    try {
      const posted = isTransferred || Boolean(loadedBillSerials?.posted);
      const nextOrderNo = savedOrderId ? String(form.purchaseOrderNo || "").trim() : "AUTO";
      let payload = buildPurchaseOrderPayload("Pending", nextOrderNo, { entries: lines, includePending: false });
      if (savedOrderId) {
        if (!savedOrderVersion) throw new Error(t(lang, "purchase.booking_reload_before_edit", "Reload the saved booking before editing."));
        // A posted booking is an accounting correction: the editor must give the reason (existing rule).
        const editReason = posted
          ? window.prompt(t(lang, "purchase.booking_edit_reason", "Enter the reason for this booking correction."))?.trim()
          : `Draft saved: ${step === "booking" ? "Step 1 Booking" : step === "goods" ? "Step 2 Goods" : "Step 3 Shipping & Payment"}`;
        if (!editReason) { alert(t(lang, "pbk.reason_needed", "Nothing was saved: write the reason for the correction, then save again.")); return false; }
        payload = { ...payload, expectedUpdatedAt: savedOrderVersion, editReason };
        // No goods yet: save the booking header only (the server keeps the goods list empty).
        if (!lines.length) delete payload.items;
      } else if (["id", "purchaseOrderId", "purchaseId", "orderId", "purchaseOrderNo"].some((key) => searchParams.get(key))) {
        throw new Error(t(lang, "purchase.booking_reload_before_edit", "Reload the saved booking before editing."));
      }
      const response = await fetch(savedOrderId ? `/api/erp/purchases/orders/${savedOrderId}` : "/api/erp/purchases/orders", {
        method: savedOrderId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      const json = await response.json().catch(() => ({}));
      if (!response.ok || !json.ok) {
        throw new Error(json?.error?.message || json?.error || t(lang, "purchase.wiz_err_order_save", "Purchase order failed to save."));
      }
      const returnedOrderId = json.data?.purchaseOrderId || savedOrderId || json.data?.id;
      const returnedOrderNo = json.data?.purchaseOrderNo || savedOrderNo || form.purchaseOrderNo;
      setSavedOrderId(returnedOrderId || "");
      setSavedOrderVersion(json.data?.updatedAt || "");
      setSavedOrderNo(returnedOrderNo || "");
      if (returnedOrderNo) setForm((prev) => ({ ...prev, purchaseOrderNo: returnedOrderNo }));
      setRegisterRefreshKey((key) => key + 1);
      if (returnedOrderId && !savedOrderId) await consumeIntakeDraft(returnedOrderId);
      void refreshOrderRecord(returnedOrderId);
      setSaveMessage(t(lang, "pbk.saved_draft", "Draft saved: {no}").replace("{no}", returnedOrderNo || ""));
      setStepNotice(t(lang, "pbk.saved_draft", "Draft saved: {no}").replace("{no}", returnedOrderNo || ""));
      if (nextTab) {
        setActiveTab(nextTab);
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : t(lang, "purchase.wiz_err_order_save", "Purchase order failed to save.");
      setSaveMessage(msg);
      alert(msg);
      return false;
    } finally {
      stepSavingRef.current = false;
      setStepSaving(false);
    }
  };

  /**
   * The left form still holds a line that is already in the list (an opened booking keeps the first line's values in the
   * form). Saving must not add it a second time (owner 31-Dec-2026: AE-001-0001 got the same 2,500 cartons twice).
   */
  const pendingIsExistingLine = () => editingGoodsIndex === null && goodsEntries.some((row) => sameGoodsLine(row, form));

  /** Step 2: put the item in the left form into the list (add, or update the row being edited). */
  const commitPendingGoods = ({ askOnDuplicate = true } = {}) => {
    const problem = pendingGoodsProblem();
    if (problem) { alert(problem); return null; }
    if (pendingIsExistingLine() && !(askOnDuplicate && window.confirm(pbkT("item_already_listed", "This item is already in the list with the same quantity and price. Add it again?")))) {
      setForm((prev) => ({ ...prev, ...CLEARED_GOODS_FIELDS }));
      return goodsEntries;
    }
    const base = editingGoodsIndex !== null ? goodsEntries[editingGoodsIndex] || {} : {};
    const line = goodsLineFromForm(form, base);
    const next = editingGoodsIndex !== null
      ? goodsEntries.map((row, idx) => (idx === editingGoodsIndex ? line : row))
      : [...goodsEntries, line];
    setGoodsEntries(next);
    setEditingGoodsIndex(null);
    setForm((prev) => ({ ...prev, ...CLEARED_GOODS_FIELDS }));
    return next;
  };
  const hasPendingGoods = () => Boolean(String(form.goodsName || "").trim() || Number(form.qtyNo) > 0 || Number(form.coursePrice) > 0);

  const handleStepSave = async (step, nextTab = null) => {
    if (step === "goods" && hasPendingGoods()) {
      // Save / Update never doubles a line that is already listed; only "Add Item to List" may, after asking.
      const next = commitPendingGoods({ askOnDuplicate: false });
      if (!next) return false;
      return saveDraftStep("goods", { lines: next, nextTab });
    }
    return saveDraftStep(step, { nextTab });
  };
  const STEP_ORDER = ["booking", "goods", "shipping", "reports_tab", "report"];
  const handleStepNext = async () => {
    const idx = STEP_ORDER.indexOf(activeTab);
    const nextTab = STEP_ORDER[Math.min(idx + 1, STEP_ORDER.length - 1)];
    if (["booking", "goods", "shipping"].includes(activeTab)) return handleStepSave(activeTab, nextTab);
    setActiveTab(nextTab);
    return true;
  };

  const handleDivideTypeChange = (e) => {
    const type = e.target.value;
    let weight = form.divideWeight;
    if (type === "D/KGs") weight = 1.0;
    else if (type === "D/Ton") weight = 1000.0;
    else if (type === "D/Bag") weight = form.qtyKgs || 1.0;
    setForm(prev => ({ ...prev, divideType: type, divideWeight: weight }));
  };

  const accountMatchesSearch = (acc, term) => {
    const q = String(term || "").trim().toLowerCase();
    if (!q) return true;
    return [
      acc.accountCode,
      acc.accountName,
      acc.contactPerson,
      acc.cityBranchName,
      acc.ledgerCurrency,
      acc.manualReferenceNumber,
      acc.customerNumber,
      acc.accountSerialNumber,
      acc.countrySerialNumber,
      acc.branchSerialNumber,
      acc.mobile,
      acc.whatsapp,
      acc.companyName,
      acc.bankName,
      acc.notes
    ]
      .filter(Boolean)
      .some((value) => String(value).toLowerCase().includes(q));
  };

  const accountMatchesScope = (acc) => {
    if (!acc) return false;
    
    // For non-Super Admins, enforce session country scope if set
    if (!isSuperAdmin) {
      const allowedCountryId = activeSession?.countryIds?.[0] || activeSession?.scopes?.countryIds?.[0] || null;
      if (allowedCountryId && acc.countryId && acc.countryId !== allowedCountryId) {
        return false;
      }
    }
    
    // Filter by form selected country - allow global/unassigned accounts or accounts in the selected country
    if (form.countryId && form.countryId !== "All" && acc.countryId && acc.countryId !== form.countryId) {
      return false;
    }

    // Trade accounts (supplier/vendor/customer/payable/receivable) operate across branches within the country.
    // Allow accounts in the same country regardless of branch assignment.
    return true;
  };

  const formatAccountDisplayLabel = (accountName, accountCode, manualReferenceNumber, contactPerson) => {
    const name = accountName || t(lang, "purchase.wiz_unnamed_account", "Unnamed Account");
    const code = accountCode || t(lang, "purchase.wiz_no_code", "No Code");
    const manual = manualReferenceNumber ? ` [Manual: ${manualReferenceNumber}]` : "";
    const contact = contactPerson ? ` [Owner/Contact: ${contactPerson}]` : "";
    return `${name} (${code})${manual}${contact}`;
  };

  const applyAccountMaster = (type, account, automaticScope = null) => {
    if (!account) return;
    lookupSeq.current[type] = (lookupSeq.current[type] || 0) + 1;
    const accountNo = account.accountCode || account.rawAccountCode || account.ledgerCode || account.code || "";

    // A branch may reuse another branch's code; never enrich a selected ID with that other record.
    const richAccount = automaticScope ? account : preferSameAccount(dbAccounts, account, accountNo);

    const accountName = richAccount.accountName || richAccount.ledgerName || richAccount.name || "";
    const branchName = richAccount.cityBranchName || richAccount.countryBranchName || richAccount.branch_code || "";
    const currency = (richAccount.ledgerCurrency || richAccount.currency || "").toUpperCase();
    const companyId = richAccount.companyId || richAccount.company_id || null;

    let matchedComp = null;
    if (companyId && dbCompanies.length > 0) {
      matchedComp = dbCompanies.find(c => c.id === companyId);
    }
    let cName = matchedComp?.name || richAccount.companyName || richAccount.company_name || "";
    // Do not silently show the first unrelated company when this account has
    // no linked company. Preserve an empty company field until explicitly set.
    const cCode = cName ? "COM-" + cName.slice(0, 3).toUpperCase() : "";
    const resolvedCompId = matchedComp?.id || companyId || null;
    const entityId = richAccount.customerId || richAccount.customer_id || richAccount.id || accountNo;
    const contactPerson = richAccount.contactPerson || richAccount.contact_person || "";
    const bankName = richAccount.bankName || richAccount.bank_name || "";
    const resolvedAccountId = richAccount.id || richAccount.accountId || null;
    accountChoice.current[type] = automaticScope
      ? { mode: "automatic", scope: automaticScope, id: String(resolvedAccountId || "") }
      : { mode: "manual" };

    setForm((prev) => automaticScope && (
      branchBusinessScopeKey(prev) !== automaticScope || accountChoice.current[type]?.mode !== "automatic"
    ) ? prev : ({
      ...prev,
      ...(type === "purchase"
        ? {
            purchaseAccountId: resolvedAccountId,
            purchaseAccountNo: accountNo,
            purchaseAccountName: accountName,
            purchaseAccountBranch: branchName,
            purchaseAccountCurrency: currency || prev.purchaseAccountCurrency || prev.purchaseCurrency || prev.secondaryCurrency || "PKR",
            purchaseCurrency: automaticScope ? prev.purchaseCurrency : currency || prev.purchaseCurrency || prev.secondaryCurrency || "PKR",
            supplierId: entityId,
            purchaseAccountLedgerId: entityId,
            supplierName: accountName || prev.supplierName,
            purchaseCompanyId: resolvedCompId,
            purchaseCompanyName: cName,
            purchaseCompanyCode: cCode,
            purchaseAccountContactPerson: contactPerson,
            purchaseAccountBankName: bankName,
            purchaseAccountKind: richAccount.kind || richAccount.accountKind || "",
            purchaseAccountIsControl: richAccount.isControlAccount ?? richAccount.is_control_account ?? false,
            purchaseAccountCurrentBalance: richAccount.currentBalance ?? richAccount.current_balance ?? 0,
            purchaseAccountOpeningBalance: richAccount.openingBalance ?? richAccount.opening_balance ?? 0,
            purchaseAccountStatus: richAccount.status || "active",
            purchaseAccountSerialNumber: richAccount.accountSerialNumber ?? richAccount.account_serial_number ?? "",
            purchaseAccountCountrySerialNumber: richAccount.countrySerialNumber ?? richAccount.country_serial_number ?? "",
            purchaseAccountBranchSerialNumber: richAccount.branchSerialNumber ?? richAccount.branch_serial_number ?? "",
            purchaseAccountManualReferenceNumber: richAccount.manualReferenceNumber ?? richAccount.manual_reference_number ?? "",
            purchaseAccountMobile: richAccount.mobile ?? richAccount.customers?.mobile ?? "",
            purchaseAccountWhatsapp: richAccount.whatsapp ?? richAccount.customers?.whatsapp ?? "",
          }
        : {
            salesAccountId: resolvedAccountId,
            salesAccountNo: accountNo,
            salesAccountName: accountName,
            salesAccountBranch: branchName,
            salesAccountCurrency: currency || prev.salesAccountCurrency || prev.purchaseCurrency || prev.secondaryCurrency || "PKR",
            customerId: entityId,
            salesAccountLedgerId: entityId,
            customerName: accountName || prev.customerName,
            salesCompanyId: resolvedCompId,
            salesCompanyName: cName,
            salesCompanyCode: cCode,
            salesAccountContactPerson: contactPerson,
            salesAccountBankName: bankName,
            salesAccountKind: richAccount.kind || richAccount.accountKind || "",
            salesAccountIsControl: richAccount.isControlAccount ?? richAccount.is_control_account ?? false,
            salesAccountCurrentBalance: richAccount.currentBalance ?? richAccount.current_balance ?? 0,
            salesAccountOpeningBalance: richAccount.openingBalance ?? richAccount.opening_balance ?? 0,
            salesAccountStatus: richAccount.status || "active",
            salesAccountSerialNumber: richAccount.accountSerialNumber ?? richAccount.account_serial_number ?? "",
            salesAccountCountrySerialNumber: richAccount.countrySerialNumber ?? richAccount.country_serial_number ?? "",
            salesAccountBranchSerialNumber: richAccount.branchSerialNumber ?? richAccount.branch_serial_number ?? "",
            salesAccountManualReferenceNumber: richAccount.manualReferenceNumber ?? richAccount.manual_reference_number ?? "",
            salesAccountMobile: richAccount.mobile ?? richAccount.customers?.mobile ?? "",
            salesAccountWhatsapp: richAccount.whatsapp ?? richAccount.customers?.whatsapp ?? "",
          })
    }));

    if (type === "purchase") {
      setPurchaseSearch("");
    } else {
      setSalesSearch("");
    }
  };

  const lookupTimers = React.useRef({ purchase: null, sales: null });

  const triggerBackgroundLookup = async (type, query) => {
    if (!query || query.trim().length < 2) return;
    const seq = ++lookupSeq.current[type];
    try {
      const account = await lookupAccountMaster(query, form.countryId, null, null, isSuperAdmin);
      // typed/picked something else meanwhile, or the fuzzy hit is not what was typed → leave the user's choice alone
      if (seq !== lookupSeq.current[type] || !accountTextMatches(account, query)) return;
      applyAccountMaster(type, account);
    } catch (err) {
      console.error("Background lookup failed:", err);
    }
  };

  const handleTextChange = (type, val) => {
    accountChoice.current[type] = { mode: "manual" };
    lookupSeq.current[type] = (lookupSeq.current[type] || 0) + 1;
    const rawVal = val;
    const cleanVal = (val || "").trim().toLowerCase();

    if (type === "purchase") {
      setPurchaseSearch(val);
      setPurchaseDropdownOpen(true);
      if (!val.trim()) {
        setForm((prev) => ({
          ...prev,
          purchaseAccountId: "",
          purchaseAccountNo: "",
          purchaseAccountName: "",
          purchaseAccountBranch: "",
          purchaseAccountCurrency: "",
          purchaseAccountKind: "",
          purchaseAccountIsControl: false,
          purchaseAccountCurrentBalance: 0,
          purchaseAccountOpeningBalance: 0,
          purchaseAccountStatus: "active",
          purchaseAccountSerialNumber: "",
          purchaseAccountCountrySerialNumber: "",
          purchaseAccountBranchSerialNumber: "",
          purchaseAccountManualReferenceNumber: "",
          purchaseAccountMobile: "",
          purchaseAccountWhatsapp: "",
        }));
        return;
      }
    } else {
      setSalesSearch(val);
      setSalesDropdownOpen(true);
      if (!val.trim()) {
        setForm((prev) => ({
          ...prev,
          salesAccountId: "",
          salesAccountNo: "",
          salesAccountName: "",
          salesAccountBranch: "",
          salesAccountCurrency: "",
          salesAccountKind: "",
          salesAccountIsControl: false,
          salesAccountCurrentBalance: 0,
          salesAccountOpeningBalance: 0,
          salesAccountStatus: "active",
          salesAccountSerialNumber: "",
          salesAccountCountrySerialNumber: "",
          salesAccountBranchSerialNumber: "",
          salesAccountManualReferenceNumber: "",
          salesAccountMobile: "",
          salesAccountWhatsapp: "",
        }));
        return;
      }
    }

    // Retain the typed Account Code in form state so it is never blanked out if blur/submit occurs
    setForm((prev) => ({
      ...prev,
      ...(type === "purchase" ? { purchaseAccountNo: rawVal } : { salesAccountNo: rawVal })
    }));

    // Find in dbAccounts
    const matched = dbAccounts.find(acc =>
      (
        (acc.accountCode || "").trim().toLowerCase() === cleanVal ||
        (acc.rawAccountCode || "").trim().toLowerCase() === cleanVal ||
        (acc.manualReferenceNumber || "").trim().toLowerCase() === cleanVal ||
        (acc.customerNumber || "").trim().toLowerCase() === cleanVal ||
        (acc.accountName || "").trim().toLowerCase() === cleanVal
      ) && accountMatchesScope(acc)
    ) || dbAccounts.find(acc =>
      (acc.accountCode || "").trim().toLowerCase() === cleanVal ||
      (acc.rawAccountCode || "").trim().toLowerCase() === cleanVal ||
      (acc.manualReferenceNumber || "").trim().toLowerCase() === cleanVal ||
      (acc.customerNumber || "").trim().toLowerCase() === cleanVal ||
      (acc.accountName || "").trim().toLowerCase() === cleanVal
    );

    if (matched) {
      applyAccountMaster(type, matched);
    } else {
      // Debounced background lookup
      if (lookupTimers.current[type]) {
        clearTimeout(lookupTimers.current[type]);
      }
      lookupTimers.current[type] = setTimeout(() => {
        triggerBackgroundLookup(type, rawVal);
      }, 350);
    }
  };

  const handleAccountLookup = async (type) => {
    const query = type === "purchase"
      ? (purchaseSearch || form.purchaseAccountNo)
      : (salesSearch || form.salesAccountNo);
    if (!query || !query.trim()) return;
    setAccountLookupLoading(type);
    setAccountLookupMessage("");
    try {
      const cleanVal = query.trim().toLowerCase();
      const localMatch = dbAccounts.find(acc =>
        (acc.accountCode || "").trim().toLowerCase() === cleanVal ||
        (acc.rawAccountCode || "").trim().toLowerCase() === cleanVal ||
        (acc.manualReferenceNumber || "").trim().toLowerCase() === cleanVal ||
        (acc.customerNumber || "").trim().toLowerCase() === cleanVal ||
        (acc.accountName || "").trim().toLowerCase() === cleanVal
      );
      if (localMatch) {
        applyAccountMaster(type, localMatch);
        setAccountLookupMessage(
          t(lang, "purchase.wiz_account_loaded", "{0} account loaded: {1}")
            .replace("{0}", type === "purchase" ? t(lang, "purchase.wiz_type_purchase", "Purchase") : t(lang, "purchase.wiz_type_sales", "Sales"))
            .replace("{1}", localMatch.accountName || localMatch.accountCode)
        );
        return;
      }

      const account = await lookupAccountMaster(query, form.countryId, null, null, isSuperAdmin);
      if (!account) {
        setAccountLookupMessage(t(lang, "purchase.wiz_account_not_found", "Account not found: {0}.").replace("{0}", query));
        return;
      }
      applyAccountMaster(type, account);
      setAccountLookupMessage(
        t(lang, "purchase.wiz_account_loaded", "{0} account loaded: {1}")
          .replace("{0}", type === "purchase" ? t(lang, "purchase.wiz_type_purchase", "Purchase") : t(lang, "purchase.wiz_type_sales", "Sales"))
          .replace("{1}", account.accountName)
      );
    } catch (error) {
      setAccountLookupMessage(error instanceof Error ? error.message : t(lang, "purchase.wiz_err_account_lookup", "Account lookup failed."));
    } finally {
      setAccountLookupLoading(null);
    }
  };
  const handleAddGoodsEntry = async () => {
    const searchName = (form.goodsName || "").trim().toUpperCase();
    if (!searchName) {
      alert(t(lang, "purchase.please_select_goods_name", "Please select or enter Goods Name before adding an item to the list."));
      return;
    }
    const selectedGood = dbGoods.find(g =>
      (g.goods_name || g.goodsName || "").trim().toUpperCase() === searchName
    );
    const sizeStr = (form.size || "").trim();
    const brandStr = (form.brand || "").trim();

    if (selectedGood && sizeStr && brandStr) {
      const hasVar = (selectedGood.variations || []).some(v => 
        (v.size || "").trim().toUpperCase() === sizeStr.toUpperCase() &&
        (v.brand || "").trim().toUpperCase() === brandStr.toUpperCase()
      );
      if (!hasVar) {
        fetch("/api/erp/goods/variations", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            goodsId: selectedGood.id,
            size: sizeStr.toUpperCase(),
            brand: brandStr.toUpperCase()
          })
        }).then(res => res.json())
          .then(data => {
            if (data.ok) {
              fetch(`/api/erp/goods?limit=500&lang=${lang}`)
                .then(r => r.json())
                .then(reloadRes => {
                  const goodsData = reloadRes?.data?.goods || reloadRes?.goods;
                  if (goodsData) setDbGoods(goodsData);
                }).catch(() => {});
            }
          }).catch(() => {});
      }
    }

    const calculated = calculateItemTotals(form);
    setGoodsEntries((prev) => [
      ...prev,
      {
        allotName: form.allotName || "",
        goodsId: selectedGood?.id || null,
        goodsName: form.goodsName,
        size: form.size || "-",
        brand: form.brand || "-",
        origin: form.origin || "-",
        hsCode: form.hsCode || "-",
        qtyName: form.qtyName || "BAGS",
        qtyNo: Number(form.qtyNo || 0),
        qtyKgs: Number(form.qtyKgs || 0),
        grossWeight: calculated.grossWeight,
        emptyKgs: Number(form.emptyKgs || 0),
        netWeight: calculated.netWeight,
        priceType: form.priceType || "P/KGs",
        divideType: form.divideType || "D/KGs",
        divideWeight: Number(form.divideWeight || 1),
        coursePrice: Number(form.coursePrice || 0),
        currencyType: form.currencyType || "USD",
        purchaseCurrency: form.purchaseCurrency || form.currencyType || "USD",
        exchangeRate: Number(form.exchangeRate || 1),
        totalAmount: form.manualTotalAmount !== undefined && form.manualTotalAmount !== "" ? Number(form.manualTotalAmount) : calculated.totalAmount,
        op: form.operator || "*",
        finalAmount: form.manualFinalAmount !== undefined && form.manualFinalAmount !== "" ? Number(form.manualFinalAmount) : calculated.finalAmount
      }
    ]);
    setSaveMessage("Item added to live report draft list.");
    // Clear/reset item fields
    setForm((prev) => ({
      ...prev,
      goodsName: "",
      size: "",
      brand: "",
      origin: "",
      hsCode: "",
      qtyNo: 0,
      qtyKgs: 0,
      emptyKgs: 0,
      netWeight: "",
      coursePrice: 0,
      allotName: "",
      manualTotalAmount: "",
      manualFinalAmount: ""
    }));
  };

  const handleEditGoodsEntry = (index) => {
    const row = goodsEntries[index];
    if (!row) return;
    setEditingGoodsIndex(index);
    setForm((prev) => ({
      ...prev,
      goodsName: row.goodsName || "",
      size: row.size || "",
      brand: row.brand || "",
      origin: row.origin || "",
      hsCode: row.hsCode || "",
      qtyName: row.qtyName || "BAGS",
      qtyNo: Number(row.qtyNo || 0),
      qtyKgs: Number(row.qtyKgs ?? (Number(row.grossWeight || 0) / Number(row.qtyNo || 1))),
      emptyKgs: Number(row.emptyKgs ?? Math.max(0, (Number(row.grossWeight || 0) - Number(row.netWeight || 0)) / Number(row.qtyNo || 1))),
      netWeight: row.netWeight !== undefined ? row.netWeight : "",
      priceType: row.priceType || "P/KGs",
      divideType: row.divideType || "D/KGs",
      divideWeight: Number(row.divideWeight || 1),
      coursePrice: Number(row.coursePrice || 0),
      // The booking currency / FX belong to Step 1 — editing a goods row never changes them.
      currencyType: prev.currencyType || row.currencyType || "USD",
      purchaseCurrency: prev.purchaseCurrency || row.purchaseCurrency || "USD",
      secondaryCurrency: prev.secondaryCurrency || row.secondaryCurrency || "AED",
      operator: prev.operator || row.op || "*",
      exchangeRate: Number(prev.exchangeRate || row.exchangeRate || 1),
      allotName: row.allotName || "",
      variety: row.variety || "",
      extraDetails: row.extraDetails || "",
      qualityReport: row.qualityReport || "",
      manualTotalAmount: "",
      manualFinalAmount: ""
    }));
    setActiveTab("goods");
    setSaveMessage(t(lang, "pbk.editing_item", "Editing item #{n}. Change the values and click Update Item.").replace("{n}", String(index + 1)));
  };

  const handleUpdateGoodsEntry = async () => {
    if (editingGoodsIndex === null || editingGoodsIndex === undefined) {
      handleAddGoodsEntry();
      return;
    }
    const searchName = (form.goodsName || "").trim().toUpperCase();
    if (!searchName) {
      alert(t(lang, "purchase.please_select_goods_name", "Please select or enter Goods Name before updating."));
      return;
    }
    const selectedGood = dbGoods.find(g =>
      (g.goods_name || g.goodsName || "").trim().toUpperCase() === searchName
    );
    const calculated = calculateItemTotals(form);
    const updatedItem = {
      ...goodsEntries[editingGoodsIndex],
      allotName: form.allotName || goodsEntries[editingGoodsIndex]?.allotName || "",
      goodsId: selectedGood?.id || goodsEntries[editingGoodsIndex]?.goodsId || null,
      goodsName: form.goodsName,
      size: form.size || "-",
      brand: form.brand || "-",
      origin: form.origin || "-",
      hsCode: form.hsCode || "-",
      qtyName: form.qtyName || "BAGS",
      qtyNo: Number(form.qtyNo || 0),
      qtyKgs: Number(form.qtyKgs || 0),
      grossWeight: calculated.grossWeight,
      emptyKgs: Number(form.emptyKgs || 0),
      netWeight: calculated.netWeight,
      priceType: form.priceType || "P/KGs",
      divideType: form.divideType || "D/KGs",
      divideWeight: Number(form.divideWeight || 1),
      coursePrice: Number(form.coursePrice || 0),
      currencyType: form.currencyType || "USD",
      purchaseCurrency: form.purchaseCurrency || form.currencyType || "USD",
      secondaryCurrency: form.secondaryCurrency || "AED",
      exchangeRate: Number(form.exchangeRate || 1),
      totalAmount: form.manualTotalAmount !== undefined && form.manualTotalAmount !== "" ? Number(form.manualTotalAmount) : calculated.totalAmount,
      op: form.operator || "*",
      finalAmount: form.manualFinalAmount !== undefined && form.manualFinalAmount !== "" ? Number(form.manualFinalAmount) : calculated.finalAmount
    };

    setGoodsEntries((prev) => {
      const next = [...prev];
      next[editingGoodsIndex] = updatedItem;
      return next;
    });

    const savedIdx = editingGoodsIndex;
    setEditingGoodsIndex(null);
    setSaveMessage(`Item #${savedIdx + 1} updated successfully.`);
    // Reset form inputs for next item
    setForm((prev) => ({
      ...prev,
      goodsName: "",
      size: "",
      brand: "",
      origin: "",
      hsCode: "",
      qtyNo: 0,
      qtyKgs: 0,
      emptyKgs: 0,
      netWeight: "",
      coursePrice: 0,
      allotName: "",
      manualTotalAmount: "",
      manualFinalAmount: ""
    }));
  };

  const handleCancelEditGoodsEntry = () => {
    setEditingGoodsIndex(null);
    setForm((prev) => ({
      ...prev,
      goodsName: "",
      size: "",
      brand: "",
      origin: "",
      hsCode: "",
      qtyNo: 0,
      qtyKgs: 0,
      emptyKgs: 0,
      netWeight: "",
      coursePrice: 0,
      allotName: "",
      manualTotalAmount: "",
      manualFinalAmount: ""
    }));
    setSaveMessage("Item editing cancelled.");
  };

  const handleViewGoodsEntry = (index) => {
    const row = goodsEntries[index];
    if (row) {
      setViewingGoodsItem(row);
    }
  };

  const handleCreatePort = async (portName, countryName, transportType, side) => {
    const targetCountryName = (countryName || "").trim();
    const country = transitCountryOptions.find(c => c.name?.toLowerCase() === targetCountryName.toLowerCase())
      || allCountries.find(c => c.name?.toLowerCase() === targetCountryName.toLowerCase())
      || countries.find(c => c.name?.toLowerCase() === targetCountryName.toLowerCase());
    const countryId = country?.id || null;

    setSavingOrder(true);
    setSaveMessage(`Creating ${transportType} port "${portName}"...`);
    try {
      const endpoint = side === "loading" ? "/api/erp/ports/loading" : "/api/erp/ports/received";
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          portName,
          countryId,
          portCode: null,
          transportType,
          isActive: true
        })
      });

      const payload = await response.json().catch(() => ({}));
      if (!response.ok || !payload.ok) {
        throw new Error(payload?.error?.message || payload?.error || t(lang, "purchase.wiz_err_create_port", "Failed to create port."));
      }

      // Re-fetch port list
      const [loadRes, recRes] = await Promise.all([
        fetch("/api/erp/ports/loading?all=true&limit=500").then(r => r.json()).catch(() => ({})),
        fetch("/api/erp/ports/received?all=true&limit=500").then(r => r.json()).catch(() => ({}))
      ]);

      const loadPorts = loadRes?.data?.ports || loadRes?.ports;
      const recPorts = recRes?.data?.ports || recRes?.ports;
      if (loadPorts) setDbLoadingPorts(loadPorts);
      if (recPorts) setDbReceivedPorts(recPorts);

      // Set the newly created port value in form across all fields
      if (side === "loading") {
        setValue("loadingPort", portName);
        setValue("loadingLocation", portName);
        setValue("loadingBorder", portName);
        setValue("airportName", portName);
        if (targetCountryName) {
          setValue("loadingCountry", targetCountryName);
          setValue("originCountry", targetCountryName);
          setValue("origin", targetCountryName);
        }
      } else {
        setValue("receivedPort", portName);
        setValue("receivedBorder", portName);
        setValue("receivedPortName", portName);
        setValue("receivingPort", portName);
        setValue("destinationPort", portName);
        if (targetCountryName) {
          setValue("receivedCountry", targetCountryName);
          setValue("receivingCountry", targetCountryName);
          setValue("destinationCountry", targetCountryName);
        }
      }

      setSaveMessage(`Port "${portName}" created successfully.`);
    } catch (err) {
      alert(err instanceof Error ? err.message : "Error creating port.");
    } finally {
      setSavingOrder(false);
    }
  };

  const validateStep1Ownership = () => {
    if (bookingSearchLoading) return false;
    if (!form.countryId) {
      alert(t(lang, "purchase.wiz_err_country_req", "Please select a Country before proceeding."));
      return false;
    }
    if (!form.countryBranchId && !form.branchCode && !form.branchName) {
      alert(t(lang, "purchase.wiz_err_branch_req", "Please select a Branch before proceeding."));
      return false;
    }
    if (!form.purchaseAccountNo) {
      alert(t(lang, "purchase.wiz_err_purchase_acct_req", "Please select a Purchase Account (DR) before proceeding."));
      return false;
    }
    if (!form.salesAccountNo) {
      alert(t(lang, "purchase.wiz_err_sales_acct_req", "Please select a Sales Account (CR) before proceeding."));
      return false;
    }
    return true;
  };

  const stepReportSource = useMemo(() => {
    const baseRecord = loadedOrderRecord && String(loadedOrderRecord.id) === String(savedOrderId) ? loadedOrderRecord : {};
    return {
      ...baseRecord,
      id: savedOrderId || baseRecord.id || "",
      purchase_order_no: savedOrderNo || form.purchaseOrderNo || baseRecord.purchase_order_no || "",
      purchase_contract_no: form.purchaseContractNo || baseRecord.purchase_contract_no || "",
      currency_code: form.purchaseCurrency || form.currencyType || baseRecord.currency_code || "",
      payment_currency: form.secondaryCurrency || form.paymentCurrency || baseRecord.payment_currency || "",
      exchange_rate: form.exchangeRate ?? baseRecord.exchange_rate,
      ledger_posting_status: isTransferred ? "posted" : (baseRecord.ledger_posting_status || "draft"),
      payment_status: baseRecord.payment_status || "pending",
      form_data: {
        ...(baseRecord.form_data && typeof baseRecord.form_data === "object" ? baseRecord.form_data : {}),
        form,
        goodsEntries,
        totals: reportTotals,
      },
    };
  }, [loadedOrderRecord, savedOrderId, savedOrderNo, form, goodsEntries, reportTotals, isTransferred]);

  const stepReportData = useMemo(
    () =>
      buildPurchaseBookingReport(stepReportSource, {
        userName: form.userName || activeSession?.fullName || "",
        userRole: (activeSession?.roles && activeSession.roles[0]) || form.userRole || "",
        lang,
      }),
    [stepReportSource, form.userName, form.userRole, activeSession?.fullName, activeSession?.roles, lang]
  );

  const stepExtendedMeta = useMemo(() => {
    const countryObj = countries.find((c) => String(c.id) === String(form.countryId)) || transitCountryOptions.find((c) => String(c.id) === String(form.countryId));
    const mainBr = mainBranches.find((b) => String(b.id) === String(form.countryBranchId));
    const cityBr = cityBranches.find((b) => String(b.id) === String(form.cityBranchId));
    return {
      countryName: form.branchCountry || loadedOrderRecord?.country_name || countryObj?.name || "",
      countryIso2: loadedOrderRecord?.country_iso2 || countryObj?.iso2 || "",
      mainBranchName: form.parentBranch || loadedOrderRecord?.main_branch_name || mainBr?.name || "",
      cityBranchName: form.branchName || loadedOrderRecord?.city_branch_name || cityBr?.name || "",
      branchCode: form.branchCode || loadedOrderRecord?.city_branch_code || loadedOrderRecord?.main_branch_code || "",
      userName: form.userName || activeSession?.fullName || "",
      userRole: (activeSession?.roles && activeSession.roles[0]) || form.userRole || "",
      department: t(lang, "pbrep.dept_purchase_sales", "Purchase & Sales"),
      billDate: form.billDate || form.invoiceDate || form.purchaseDate || "",
      purchaseCurrency: form.purchaseAccountCurrency || loadedOrderRecord?.accountDetails?.purchaseAccount?.currency || form.purchaseCurrency || form.currencyType || "",
      purchaseAccountType: form.purchaseAccountKind || loadedOrderRecord?.accountDetails?.purchaseAccount?.kind || "",
      salesCurrency: form.salesAccountCurrency || loadedOrderRecord?.accountDetails?.salesAccount?.currency || form.purchaseCurrency || form.currencyType || "",
      salesAccountType: form.salesAccountKind || loadedOrderRecord?.accountDetails?.salesAccount?.kind || "",
    };
  }, [countries, transitCountryOptions, mainBranches, cityBranches, form, loadedOrderRecord, activeSession, lang]);

  const stepBrandingScope = useMemo(
    () => ({
      countryId: form.countryId || null,
      countryBranchId: form.countryBranchId || null,
      cityBranchId: form.cityBranchId || null,
      branchName: stepExtendedMeta.cityBranchName || stepExtendedMeta.mainBranchName || null,
    }),
    [form.countryId, form.countryBranchId, form.cityBranchId, stepExtendedMeta.cityBranchName, stepExtendedMeta.mainBranchName]
  );

  const patchStepRemarks = async (updates) => {
    if (!savedOrderId) return false;
    const freshRes = await fetch(`/api/erp/purchases/orders/${encodeURIComponent(savedOrderId)}?lang=${encodeURIComponent(lang)}`, {
      credentials: "same-origin",
      cache: "no-store",
    });
    const freshJson = await freshRes.json().catch(() => ({}));
    const freshOrder = freshRes.ok && freshJson?.ok !== false ? freshJson?.data?.order : null;
    if (!freshOrder) throw new Error(t(lang, "pbrep.remark_save_failed", "Could not save. Please try again."));
    const editReason = window.prompt(t(lang, "purchase.booking_edit_reason", "Enter the reason for this booking correction."))?.trim();
    if (!editReason) { alert(t(lang, "pbk.reason_needed", "Nothing was saved: write the reason for the correction, then save again.")); return false; }

    const baseFd = freshOrder.form_data && typeof freshOrder.form_data === "object" ? freshOrder.form_data : {};
    const baseForm = baseFd.form && typeof baseFd.form === "object" ? baseFd.form : {};
    const nextForm = { ...baseForm };
    for (const [k, val] of Object.entries(updates)) {
      if (k in BOOKING_REPORT_REMARK_FIELDS) {
        nextForm[BOOKING_REPORT_REMARK_FIELDS[k]] = String(val ?? "");
      }
    }
    const patchRes = await fetch(`/api/erp/purchases/orders/${encodeURIComponent(savedOrderId)}`, {
      method: "PATCH",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        formData: { ...baseFd, form: nextForm },
        expectedUpdatedAt: freshOrder.updated_at,
        editReason,
      }),
    });
    const patchPayload = await patchRes.json().catch(() => ({}));
    if (!patchRes.ok || patchPayload?.ok === false) {
      throw new Error(patchPayload?.error?.message || t(lang, "pbrep.remark_save_failed", "Could not save. Please try again."));
    }
    const refreshedRes = await fetch(`/api/erp/purchases/orders/${encodeURIComponent(savedOrderId)}?lang=${encodeURIComponent(lang)}`, {
      credentials: "same-origin",
      cache: "no-store",
    });
    const refreshedJson = await refreshedRes.json().catch(() => ({}));
    const updated = refreshedRes.ok && refreshedJson?.ok !== false ? refreshedJson?.data?.order : null;
    if (updated) {
      setLoadedOrderRecord(updated);
      setSavedOrderVersion(updated.updated_at || "");
      // Saving ONE report card must not touch the others: keep the text still being typed in the cards that were
      // not part of this save (the server copy of those fields is older than what is on screen).
      setForm((prev) => {
        const merged = { ...prev, ...(updated.form_data?.form || {}) };
        for (const [kind, field] of Object.entries(BOOKING_REPORT_REMARK_FIELDS)) {
          if (!(kind in updates)) merged[field] = prev[field];
        }
        return merged;
      });
    }
    return true;
  };

  const handleConfirmStepVerification = async () => {
    setSaveMessage(t(lang, "pbrep.confirm_and_verify", "Confirm & Verify"));
    if (activeTab === "reports_tab") {
      setActiveTab("report");
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  const buildPurchaseOrderPayload = (ledgerPostingStatus = "Pending", customOrderNo = null, { entries = goodsEntries, includePending = true } = {}) => {
    if (!savedOrderId) {
      const scope = branchBusinessScopeKey(form);
      for (const side of ["purchase", "sales"]) {
        const choice = accountChoice.current[side];
        const selectedId = String(form[`${side}AccountId`] || "");
        if (choice?.mode === "automatic" && selectedId && (choice.id !== selectedId || choice.scope !== scope)) {
          throw new Error(side === "purchase" ? t(lang, "purchase.select_purchase_account_dr_header", "Select Purchase Account (DR)") :
            t(lang, "purchase.select_sales_account_cr_header", "Select Sales Account (CR)"));
        }
      }
    }
    const usdRate = Number(form.exchangeRate || 1);
    const cleanUuid = (val) => (val && typeof val === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val.trim()) ? val.trim() : null);

    let allEntries = [...entries];
    const pendingGoodsName = (form.goodsName || "").trim();
    if (includePending && pendingGoodsName && (!savedOrderId || !entries.length)) {
      const calculated = calculateItemTotals(form);
      const pendingLot = {
        allotName: form.allotName || "",
        goodsName: form.goodsName,
        size: form.size || "-",
        brand: form.brand || "-",
        origin: form.origin || "-",
        hsCode: form.hsCode || "-",
        qtyName: form.qtyName || "BAGS",
        qtyNo: Number(form.qtyNo || 0),
        qtyKgs: Number(form.qtyKgs || 0),
        grossWeight: calculated.grossWeight,
        emptyKgs: Number(form.emptyKgs || 0),
        netWeight: calculated.netWeight,
        priceType: form.priceType || "P/KGs",
        divideType: form.divideType || "D/KGs",
        divideWeight: Number(form.divideWeight || 1),
        coursePrice: Number(form.coursePrice || 0),
        currencyType: form.currencyType || "USD",
        purchaseCurrency: form.purchaseCurrency || form.currencyType || "USD",
        exchangeRate: Number(form.exchangeRate || 1),
        totalAmount: form.manualTotalAmount !== undefined && form.manualTotalAmount !== "" ? Number(form.manualTotalAmount) : calculated.totalAmount,
        op: form.operator || "*",
        finalAmount: form.manualFinalAmount !== undefined && form.manualFinalAmount !== "" ? Number(form.manualFinalAmount) : calculated.finalAmount
      };

      const isAlreadyAdded = allEntries.some(
        (e) =>
          e.allotName === pendingLot.allotName &&
          e.goodsName === pendingLot.goodsName &&
          e.qtyNo === pendingLot.qtyNo &&
          e.coursePrice === pendingLot.coursePrice
      );
      if (!isAlreadyAdded) {
        allEntries.push(pendingLot);
      }
    }

    // Converted amounts follow the booking's current exchange rate / method (set in Step 1) — the same
    // rule the server re-applies on save (lib/purchases/booking-edit-totals.ts).
    allEntries = allEntries.map((line) => {
      const priced = priceGoodsLine(line, { exchangeRate: form.exchangeRate, operator: form.operator });
      return { ...line, finalAmount: priced.finalAmount, exchangeRate: priced.exchangeRate, op: priced.op };
    });

    const calculatedTotals = {
      totalGross: allEntries.reduce((sum, item) => sum + Number(item.grossWeight || 0), 0),
      totalNet: allEntries.reduce((sum, item) => sum + Number(item.netWeight || 0), 0),
      grandFinal: allEntries.reduce((sum, item) => sum + Number(item.finalAmount || 0), 0),
      grandPrimaryFinal: allEntries.reduce((sum, item) => sum + Number(item.totalAmount || 0), 0),
      totalQty: allEntries.reduce((sum, item) => sum + Number(item.qtyNo || 0), 0),
      totalDeductions: allEntries.reduce((sum, item) => sum + Number((item.qtyNo * item.emptyKgs) || 0), 0)
    };

    const finalOrderTotal = calculatedTotals.grandFinal || calculatedTotals.grandPrimaryFinal || reportTotals.grandFinal || reportTotals.grandPrimaryFinal;
    const finalPrimaryTotal = calculatedTotals.grandPrimaryFinal || calculatedTotals.grandFinal || reportTotals.grandPrimaryFinal || reportTotals.grandFinal;

    return {
      originalLanguage: ["en", "ur", "ar", "fa", "ps"].includes(document.documentElement.lang)
        ? document.documentElement.lang
        : "en",
      countryId: cleanUuid(form.countryId),
      countryBranchId: cleanUuid(form.countryBranchId),
      cityBranchId: cleanUuid(form.cityBranchId),
      destCountryId: cleanUuid(form.destCountryId),
      destCountryBranchId: cleanUuid(form.destCountryBranchId),
      destCityBranchId: cleanUuid(form.destCityBranchId),
      supplierCompanyId: cleanUuid(form.purchaseCompanyId),
      purchaseAccountId: cleanUuid(form.purchaseAccountId),
      salesAccountId: cleanUuid(form.salesAccountId),
      purchaseAccountNo: form.purchaseAccountNo || "",
      salesAccountNo: form.salesAccountNo || "",
      purchaseOrderNo: customOrderNo || form.purchaseOrderNo,
      purchaseContractNo: form.purchaseContractNo || form.purchaseOrderNo,
      currencyCode: form.currencyType || "USD",
      paymentCurrencyCode: form.secondaryCurrency?.split(" ")[0] || "PKR",
      exchangeRate: usdRate,
      orderTotal: finalOrderTotal,
      totalGoodsOriginal: finalPrimaryTotal,
      totalGoodsLocal: finalOrderTotal,
      totalGoodsUsd: finalPrimaryTotal,
      items: allEntries.map(g => {
        const rateOrig = Number(g.coursePrice || 0);
        const multiplier = form.operator === "/" ? 1 / usdRate : usdRate;
        const rateLoc = rateOrig * multiplier;
        const totOrig = Number(g.totalAmount || 0);
        const totLoc = Number(g.finalAmount ?? totOrig * multiplier);
        return {
          productId: g.productId || null,
          goodsName: g.goodsName,
          hsCode: g.hsCode,
          size: g.size,
          brand: g.brand,
          origin: g.origin,
          quantity: g.qtyNo,
          unitName: g.qtyName,
          unitWeight: g.divideWeight,
          grossWeight: g.grossWeight,
          netWeight: g.netWeight,
          rateOriginal: rateOrig,
          rateLocal: rateLoc,
          rateUsd: rateOrig,
          totalOriginal: totOrig,
          totalLocal: totLoc,
          totalUsd: totOrig
        };
      }),
      paymentStatus: ledgerPostingStatus === "Posted" ? "partial" : "pending",
      ledgerPostingStatus,
      // Source language the user actually typed this booking in — drives the local
      // dictionary/transliterator engine (autoTranslate5Languages) so the other 4
      // language columns are derived FROM the entered language, not always assumed English.
      originalLanguage: lang,
      formData: {
        form,
        totals: calculatedTotals,
        goodsEntries: allEntries,
        reports: reportsList,
        workflow: {
          currentStep: ledgerPostingStatus === "Posted" ? "Journal Entry & Payment" : "Booking Purchase Order",
          nextStep: ledgerPostingStatus === "Posted" ? "Payment & Documents" : "Booking Confirm",
          bookingStatus: "Saved",
          confirmationStatus: ledgerPostingStatus === "Posted" ? "Confirmed" : "Pending",
          journalStatus: ledgerPostingStatus === "Posted" ? "Posted" : "Pending",
          paymentStatus: ledgerPostingStatus === "Posted" ? "Advance Posted" : "Pending",
          containerStatus: "Pending",
          inventoryStatus: "Pending",
          deliveryStatus: "Pending",
          savedAt: new Date().toISOString(),
        },
        savedAt: new Date().toISOString()
      }
    };
  };

  const buildBookingSavePayload = (ledgerStatus, orderNo) => {
    const payload = buildPurchaseOrderPayload(ledgerStatus, orderNo);
    if (!savedOrderId) {
      if (["id", "purchaseOrderId", "purchaseId", "orderId", "purchaseOrderNo"].some((key) => searchParams.get(key))) {
        throw new Error(t(lang, "purchase.booking_reload_before_edit", "Reload the saved booking before editing."));
      }
      return payload;
    }
    if (!savedOrderVersion) {
      throw new Error(t(lang, "purchase.booking_reload_before_edit", "Reload the saved booking before editing."));
    }
    const editReason = window.prompt(t(lang, "purchase.booking_edit_reason", "Enter the reason for this booking correction."))?.trim();
    if (!editReason) return null;
    return { ...payload, expectedUpdatedAt: savedOrderVersion, editReason };
  };

  const isSubmittingRef = React.useRef(false);

  const handleSavePurchaseOrder = async (shouldClose = false) => {
    if (isSubmittingRef.current) return;
    isSubmittingRef.current = true;
    setSavingOrder(true);
    setSaveMessage("");
    try {
      const nextOrderNo = savedOrderId ? String(form.purchaseOrderNo || "").trim() : "AUTO";
      const savePayload = buildBookingSavePayload("Pending", nextOrderNo);
      if (!savePayload) return;
      const response = await fetch(savedOrderId ? `/api/erp/purchases/orders/${savedOrderId}` : "/api/erp/purchases/orders", {
        method: savedOrderId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(savePayload)
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || !payload.ok) {
        const errDetails = payload?.error?.details ? JSON.stringify(payload.error.details) : "";
        throw new Error(`${payload?.error?.message || payload?.error || t(lang, "purchase.wiz_err_order_save", "Purchase order failed to save.")} ${errDetails}`);
      }
      const returnedOrderId = payload.data?.purchaseOrderId || savedOrderId || payload.data?.id;
      const returnedOrderNo = payload.data?.purchaseOrderNo || savedOrderNo || form.purchaseOrderNo;
      let transferDestination = buildPurchaseBookingTransferUrl(form.paymentType, returnedOrderNo);
      setSavedOrderId(returnedOrderId || "");
      setSavedOrderVersion(payload.data?.updatedAt || "");
      setSavedOrderNo(returnedOrderNo);
      setSaveMessage(`Successfully saved Purchase Order: ${returnedOrderNo}.`);
      setRegisterRefreshKey((key) => key + 1);
      if (returnedOrderId) await consumeIntakeDraft(returnedOrderId);

      if (shouldClose) {
        setIsFormOpen(false);
        handleReset();
        if (searchParams.get("id") || searchParams.get("purchaseOrderNo")) {
          router.push("/dashboard/purchase/purchase-booking-journal-report");
        }
      } else {
        setActiveTab("report");
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Error saving order.";
      setSaveMessage(msg);
      alert(msg); // Ensure the user actually sees the error!
    } finally {
      isSubmittingRef.current = false;
      setSavingOrder(false);
    }
  };

  const handleTransfer = async () => {
    if (isTransferred || loadedBillSerials?.posted) {
      alert(trUi("This booking has already been transferred."));
      return;
    }
    setSavingOrder(true);
    setSaveMessage("");
    try {
      const isAccepting = false && form.purchaseOrderNo;
      const ledgerStatus = isAccepting ? "Pending" : "Pending";
      const nextOrderNo = savedOrderId ? String(form.purchaseOrderNo || "").trim() : "AUTO";
      const transferPayload = buildBookingSavePayload(ledgerStatus, nextOrderNo);
      if (!transferPayload) return;
      const response = await fetch(savedOrderId ? `/api/erp/purchases/orders/${savedOrderId}` : "/api/erp/purchases/orders", {
        method: savedOrderId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(transferPayload)
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || !payload.ok) {
        const errDetails = payload?.error?.details ? JSON.stringify(payload.error.details) : "";
        throw new Error(`${payload?.error?.message || payload?.error || t(lang, "purchase.wiz_err_order_save", "Purchase order failed to save.")} ${errDetails}`);
      }
      const returnedOrderId = payload.data?.purchaseOrderId || savedOrderId || payload.data?.id;
      const returnedOrderNo = payload.data?.purchaseOrderNo || savedOrderNo || form.purchaseOrderNo;
      let transferDestination = buildPurchaseBookingTransferUrl(form.paymentType, returnedOrderNo);
      
      if (returnedOrderId) await consumeIntakeDraft(returnedOrderId);

      let tData = {};
      if (returnedOrderId) {
        const transferResponse = await fetch(`/api/erp/purchases/orders/${returnedOrderId}/transfer`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ paymentType: form.paymentType })
        });
        const transferPayload = await transferResponse.json().catch(() => ({}));
        if (!transferResponse.ok || !transferPayload.ok) {
          throw new Error(transferPayload?.error?.message || transferPayload?.error || t(lang, "purchase.wiz_err_roznamcha_transfer", "Roznamcha/Ledger Transfer failed."));
        }
        tData = transferPayload.data || {};
        transferDestination = `${tData.destinationPath || transferDestination.split("?")[0]}?purchaseOrderNo=${encodeURIComponent(returnedOrderNo || "")}`;
      }

      setSavedOrderId(returnedOrderId || "");
      setSavedOrderVersion(payload.data?.updatedAt || "");
      setSavedOrderNo(returnedOrderNo);
      setSaveMessage(`Transferred Purchase Order ${returnedOrderNo} to Journal / Payment and ledger posting.`);
      setTransferredData({
        purchaseOrderNo: returnedOrderNo,
        transferDate: tData.transferredAt || new Date().toISOString().slice(0, 10),
        roznamchaSerialNo: tData.posting?.roznamchaSerialNo || tData.roznamchaSerialNo || tData.superAdminSerialNo || tData.countrySerialNo || "RS-POSTED",
        payDidSerialNo: tData.posting?.paymentSerial || tData.payDidSerialNo || String(tData.paymentId || "") || "PAY-POSTED",
        ledgerPostingStatus: "OK / Transferred",
        destinationPath: transferDestination
      });
      void refreshOrderRecord(returnedOrderId);
      setIsTransferred(true);
      setRegisterRefreshKey((key) => key + 1);
      setActiveTab("report");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Error saving order.";
      setSaveMessage(msg);
      alert(msg);
    } finally {
      setSavingOrder(false);
    }
  };

  const handleTransferEmpty = async () => {
    if (isTransferred || loadedBillSerials?.posted) {
      alert(trUi("This booking has already been transferred."));
      return;
    }
    setSavingOrder(true);
    setSaveMessage("");
    try {
      const isAccepting = false && form.purchaseOrderNo;
      const ledgerStatus = isAccepting ? "Pending" : "Pending";
      const nextOrderNo = savedOrderId ? String(form.purchaseOrderNo || "").trim() : "AUTO";
      const transferPayload = buildBookingSavePayload(ledgerStatus, nextOrderNo);
      if (!transferPayload) return;
      const response = await fetch(savedOrderId ? `/api/erp/purchases/orders/${savedOrderId}` : "/api/erp/purchases/orders", {
        method: savedOrderId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(transferPayload)
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || !payload.ok) {
        const errDetails = payload?.error?.details ? JSON.stringify(payload.error.details) : "";
        throw new Error(`${payload?.error?.message || payload?.error || t(lang, "purchase.wiz_err_order_save", "Purchase order failed to save.")} ${errDetails}`);
      }
      const returnedOrderId = payload.data?.purchaseOrderId || savedOrderId || payload.data?.id;
      const returnedOrderNo = payload.data?.purchaseOrderNo || savedOrderNo || form.purchaseOrderNo;
      let transferDestination = buildPurchaseBookingTransferUrl(form.paymentType);
      
      if (returnedOrderId) await consumeIntakeDraft(returnedOrderId);

      // Now call the transfer API to actually post to Roznamcha
      if (returnedOrderId) {
        const transferResponse = await fetch(`/api/erp/purchases/orders/${returnedOrderId}/transfer`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ paymentType: form.paymentType })
        });
        const transferPayload = await transferResponse.json().catch(() => ({}));
        if (!transferResponse.ok || !transferPayload.ok) {
          throw new Error(transferPayload?.error?.message || transferPayload?.error || t(lang, "purchase.wiz_err_roznamcha_transfer", "Roznamcha/Ledger Transfer failed."));
        }
        transferDestination = transferPayload.data?.destinationPath || transferDestination;
      }

      setSavedOrderId(returnedOrderId || "");
      setSavedOrderVersion(payload.data?.updatedAt || "");
      setSavedOrderNo(returnedOrderNo);
      setSaveMessage(`Transferred Purchase Order ${returnedOrderNo}.`);
      setTransferredData(payload.data || { purchaseOrderNo: returnedOrderNo });
      setIsTransferred(true);
      setRegisterRefreshKey((key) => key + 1);
      
      // Redirect to Purchase Transfer Payment screen (Empty form, no pre-fill)
      window.location.href = transferDestination;
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Error saving order.";
      setSaveMessage(msg);
      alert(msg);
    } finally {
      setSavingOrder(false);
    }
  };

  const handleDelete = async () => {
    if (!savedOrderId) return;
    if (!window.confirm(t(lang, "purchase.wiz_confirm_delete_booking", "Are you sure you want to permanently delete this booking? All associated ledger transfers will be reverted."))) {
      return;
    }

    setSavingOrder(true);
    setSaveMessage("Deleting booking and reverting transfers...");
    try {
      const response = await fetch(`/api/erp/purchases/orders/${savedOrderId}`, {
        method: "DELETE"
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || !payload.ok) {
        throw new Error(payload?.error?.message || payload?.error || t(lang, "purchase.wiz_err_delete_booking", "Failed to delete booking."));
      }

      alert(t(lang, "purchase.wiz_deleted_reverted", "Booking successfully deleted and transfers reverted."));
      setRegisterRefreshKey(k => k + 1);
      setIsFormOpen(false);
      handleReset();
      router.push("/dashboard/purchase/purchase-booking-journal-report");
    } catch (err) {
      alert(err instanceof Error ? err.message : "Error deleting order.");
    } finally {
      setSavingOrder(false);
    }
  };

  const handleOpenA4Report = (autoPrint = false) => {
    const firstGoodName = goodsEntries[0]?.goodsName || "Cargo";
    const firstQtyUnit = goodsEntries[0]?.qtyName || "BAGS";
    const rawRemarks = form.remarks || form.orderReportRemarks || "";

    const reportData = {
      id: savedOrderId || "new-temp",
      purchaseBookingOrderNumber: form.purchaseOrderNo,
      purchaseDate: form.purchaseDate,
      bookingDate: form.purchaseDate,
      purchaseAccountName: form.purchaseAccountName,
      purchaseAccountNumber: form.purchaseAccountNo,
      salesAccountName: form.salesAccountName,
      salesAccountNumber: form.salesAccountNo,
      supplierName: form.supplierName || "N/A",
      buyerName: form.customerName || "N/A",
      productName: firstGoodName,
      goodsDescription: rawRemarks,
      quantity: reportTotals.totalQty,
      unit: firstQtyUnit,
      totalWeight: reportTotals.totalNet,
      containerCount: form.containerCount || 0,
      purchaseRate: avgRateKg,
      totalPurchaseAmount: reportTotals.grandPrimaryFinal,
      currency: form.currencyType,
      status: isTransferred ? "Posted" : "Pending",
      paymentStatus: isTransferred ? "partial" : "pending",
      branchName: form.branchName || "",
      countryName: form.branchCountry || "",
      createdAt: new Date().toISOString(),
      totalGrossWeight: reportTotals.totalGross,
      totalNetWeight: reportTotals.totalNet,
      purchaseAmount: reportTotals.grandPrimaryFinal,
      finalAmount: reportTotals.grandFinal,
      form_data: { form, goodsEntries },
      audit: {
        userName: form.userName || "",
        userId: form.userId || "",
        branchCode: form.branchCode || ""
      }
    };

    openPurchaseA4ReportWindow({
      title: "Purchase Booking Order",
      subtitle: "DGT Accounts Purchase Registry",
      purchaseData: reportData,
      autoPrint,
      paginateInPreview: true,
      presentation: "purchase-booking-wizard"
    });
  };

  const scopeCurrency = (() => { const c = countries.find((x) => String(x.id) === String(form.countryId)); return isSuperAdmin ? "" : c?.currency_code || c?.currencyCode || ""; })();
  const handleReset = () => {
    accountChoice.current = { purchase: null, sales: null };
    // "New" while a saved bill is open: the link must stop naming that bill, or the new one could not be saved
    if (["id", "purchaseOrderId", "purchaseId", "orderId", "purchaseOrderNo"].some((k) => searchParams.get(k))) router.replace("/dashboard/purchase/new-purchase-booking-order?mode=new");
    initialUrlLoadDoneRef.current = ""; urlLoadKeyRef.current = "";
    setLoadedOrderRecord(null); setActiveTab("booking"); setStepNotice(""); setEditingGoodsIndex(null); clearFieldErrors();
    setForm((prev) => ({
      ...DEFAULT_FORM,
      // the login works for this country and branch; clearing them made every save say "select a Country"
      ...(isSuperAdmin ? {} : Object.fromEntries(OWN_SCOPE_FIELDS.map((k) => [k, prev[k] || ""]))),
      ...(scopeCurrency ? { secondaryCurrency: scopeCurrency, paymentCurrency: scopeCurrency } : {}),
      userName: prev.userName, userId: prev.userId,
      purchaseDate: new Date().toISOString().slice(0, 10),
      purchaseAccountNo: "",
      purchaseAccountName: "",
      purchaseAccountBranch: "",
      purchaseAccountCurrency: "",
      salesAccountNo: "",
      salesAccountName: "",
      salesAccountBranch: "",
      salesAccountCurrency: "",
      remarks: "",
      orderReportRemarks: "",
      purchaseReportRemarks: "",
      purchaseInvoiceRemarks: "",
      showRemarksOnA4: true,
      manualTotalAmount: "",
      manualFinalAmount: "",
    }));
    setGoodsEntries([]);
    setSavedOrderId(""); setSavedOrderVersion(""); setLoadedBillSerials(null);
    setSavedOrderNo("");
    setTransferredData(null);
    setIsTransferred(false);
    setPreviewType("booking_report");
    setPreviewModalOpen(false);
    setReportsList([]);
    setSelectedReportId("");
    setReportSaved(false);
    setPurchaseSearch("");
    setSalesSearch("");
    setSaveMessage("All inputs and goods listings cleared.");
  };


  // --- Inline Master Creation Handlers ---
  const handleAddNewCountry = async () => {
    const { name } = newCountryForm;
    if (!name.trim()) {
      setNewCountryError(t(lang, "purchase.wiz_country_name_required", "Country name is required."));
      return;
    }
    setNewCountryLoading(true);
    setNewCountryError("");
    try {
      const trimmed = name.trim();
      const iso2 = trimmed.slice(0, 2).toUpperCase();
      const iso3 = trimmed.slice(0, 3).toUpperCase();
      const code = iso2.toLowerCase();
      const response = await fetch("/api/erp/locations/countries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: trimmed,
          iso2,
          iso3,
          currencyCode: "USD",
          officialEmail: `official.${code}@dgtllc.com`,
          adminEmail: `admin.${code}@dgtllc.com`,
          whatsappNumber: null
        })
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || !payload.ok) {
        throw new Error(payload?.error?.message || payload?.error || t(lang, "purchase.wiz_err_create_country", "Failed to create country."));
      }
      const created = payload.data?.country;
      if (created) {
        setAllCountries(prev => [...prev, created]);
        if (newCountryForm.targetField === "loadingCountry") {
          setValue("loadingCountry", created.name);
          setValue("originCountry", created.name);
          setValue("origin", created.name);
        } else if (newCountryForm.targetField === "receivingCountry") {
          setValue("receivingCountry", created.name);
          setValue("receivedCountry", created.name);
          setValue("destinationCountry", created.name);
        } else if (newGoodModal) {
          setNewGoodForm(p => ({ ...p, originCountryId: created.id }));
        } else if (customVariationModal) {
          setCustomVariationForm(p => ({ ...p, originCountryId: created.id }));
        } else {
          setValue("origin", created.name);
        }
      }
      const reloadRes = await fetch(`/api/erp/locations/countries?all=true&limit=500&lang=${lang}`).then(r => r.json()).catch(() => ({}));
      const countriesData = reloadRes?.data?.countries || reloadRes?.countries;
      if (countriesData) setAllCountries(countriesData);
      setNewCountryModal(false);
      setNewCountryForm({ name: "" });
      setSaveMessage(`Country "${trimmed}" saved to master.`);
    } catch (err) {
      setNewCountryError(err instanceof Error ? err.message : t(lang, "purchase.wiz_err_create_country", "Failed to create country."));
    } finally {
      setNewCountryLoading(false);
    }
  };

  const handleAddNewGood = async () => {
    const { goodsName, chsCode } = newGoodForm;
    if (!goodsName.trim() || !chsCode.trim()) {
      setNewGoodError(t(lang, "purchase.wiz_goods_hscode_required", "Goods name and HS code are required."));
      return;
    }
    setNewGoodLoading(true);
    setNewGoodError("");
    try {
      const response = await fetch("/api/erp/goods", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          goodsName: goodsName.trim().toUpperCase(),
          chsCode: chsCode.trim(),
          originalLanguage: "en"
        })
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || !payload.ok) {
        throw new Error(payload?.error?.message || payload?.error || t(lang, "purchase.wiz_err_create_good", "Failed to create good."));
      }
      // Refresh goods list and auto-select the new good
      const reloadRes = await fetch(`/api/erp/goods?limit=500&lang=${lang}`).then(r => r.json()).catch(() => ({}));
      const goodsData = reloadRes?.data?.goods || reloadRes?.goods;
      if (goodsData) setDbGoods(goodsData);
      setValue("goodsName", goodsName.trim().toUpperCase());
      setValue("hsCode", chsCode.trim());
      setNewGoodModal(false);
      setNewGoodForm({ goodsName: "", chsCode: "" });
      setSaveMessage(`Good "${goodsName.trim().toUpperCase()}" saved to master.`);
    } catch (err) {
      setNewGoodError(err instanceof Error ? err.message : t(lang, "purchase.wiz_err_create_good", "Failed to create good."));
    } finally {
      setNewGoodLoading(false);
    }
  };

  const openCreateAccountModal = (type) => {
    const defaultName = type === "purchase"
      ? (supplierDetail ? (supplierDetail.company_name ? `${supplierDetail.customer_name} (${supplierDetail.company_name})` : supplierDetail.customer_name) : (form.supplierName || ""))
      : (customerDetail ? (customerDetail.customer_name ? `${customerDetail.customer_name} (${customerDetail.company_name})` : customerDetail.customer_name) : (form.customerName || ""));

    setCreateAccountType(type);
    setCreateAccountForm({
      code: "AUTO",
      name: defaultName,
      kind: type === "purchase" ? "liability" : "asset",
      currency: form.currencyType || "USD",
      parentId: "",
      isControlAccount: false
    });
    setCreateAccountError("");
    setCreateAccountModalOpen(true);
  };

  const handleAddNewAccount = async () => {
    const { code, name, kind, currency, parentId, isControlAccount } = createAccountForm;
    if (!name.trim() || !code.trim()) {
      setCreateAccountError(t(lang, "purchase.wiz_account_name_code_required", "Account name and code are required."));
      return;
    }
    setCreateAccountLoading(true);
    setCreateAccountError("");

    try {
      const scope = form.cityBranchId ? "city_branch" : form.countryBranchId ? "main_branch" : form.countryId ? "country" : "super_admin";
      const payload = {
        scope,
        countryId: form.countryId || null,
        countryBranchId: form.countryBranchId || null,
        cityBranchId: form.cityBranchId || null,
        parentId: parentId || null,
        customerId: createAccountType === "purchase" ? form.supplierId : form.customerId,
        code: code.trim(),
        manualReferenceNumber: null,
        name: name.trim(),
        kind,
        currency: currency.toUpperCase(),
        openingBalance: 0,
        isControlAccount
      };

      const response = await fetch("/api/erp/accounting/accounts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      const payloadData = await response.json().catch(() => ({}));
      if (!response.ok || !payloadData.ok) {
        throw new Error(payloadData?.error?.message || payloadData?.error || t(lang, "purchase.wiz_err_create_account", "Failed to create account."));
      }

      // Refresh accounts list
      const reloadRes = await fetch("/api/erp/accounting/accounts?limit=1000").then(r => r.json()).catch(() => ({}));
      if (reloadRes?.data?.accounts) {
        const mapped = reloadRes.data.accounts.map(acc => ({
            accountCode: acc.code || acc.account_number,
            accountName: acc.name,
            cityBranchName: acc.branch_code || "",
            ledgerCurrency: acc.currency || "USD",
            customerId: acc.customer_id || acc.customerId || null,
            companyId: acc.company_id || null,
            mobile: acc.customers?.mobile || "",
            whatsapp: acc.customers?.whatsapp || "",
            kind: acc.kind || "",
            isControlAccount: acc.is_control_account || false,
            currentBalance: acc.current_balance || 0,
            openingBalance: acc.opening_balance || 0,
            status: acc.status || "active",
            accountSerialNumber: acc.account_serial_number || "",
            countrySerialNumber: acc.country_serial_number || "",
            branchSerialNumber: acc.branch_serial_number || "",
            manualReferenceNumber: acc.manual_reference_number || "",
            countryId: acc.country_id || null,
            countryBranchId: acc.country_branch_id || null,
            cityBranchId: acc.city_branch_id || null
        }));
        setDbAccounts(mapped);

        // Find the created account
        const createdAcc = mapped.find(acc => acc.accountCode === payloadData.accountCode);
        if (createdAcc) {
          applyAccountMaster(createAccountType, createdAcc);
        } else {
          // Fallback if not found in reload (e.g. scoping lag)
          applyAccountMaster(createAccountType, {
            accountCode: payloadData.accountCode,
            accountName: name.trim(),
            cityBranchName: "",
            ledgerCurrency: currency.toUpperCase(),
            customerId: payload.customerId
          });
        }
      }

      setCreateAccountModalOpen(false);
    } catch (err) {
      setCreateAccountError(err instanceof Error ? err.message : t(lang, "purchase.wiz_err_create_account", "Failed to create account."));
    } finally {
      setCreateAccountLoading(false);
    }
  };

  const handleAddNewCompany = async () => {
    const { name, legalName, baseCurrency } = createCompanyForm;
    if (!name.trim()) {
      setCreateCompanyError(t(lang, "purchase.wiz_company_name_required", "Company name is required."));
      return;
    }
    setCreateCompanyLoading(true);
    setCreateCompanyError("");

    try {
      const lang = (typeof document !== "undefined" ? document.documentElement.lang : "en") || "en";
      const originalLanguage = ["ar", "ur", "fa", "ps"].includes(lang) ? lang : "en";

      const response = await fetch("/api/erp/companies", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          legalName: legalName.trim() || name.trim(),
          baseCurrency: baseCurrency || "USD",
          originalLanguage
        })
      });

      const payloadData = await response.json().catch(() => ({}));
      if (!response.ok || !payloadData.ok) {
        throw new Error(payloadData?.error?.message || payloadData?.error || t(lang, "purchase.wiz_err_create_company", "Failed to create company."));
      }

      const createdId = payloadData.companyId || payloadData.data?.companyId;
      const finalName = name.trim();
      const finalCode = "COM-" + finalName.slice(0, 3).toUpperCase();

      // Refresh companies list from database
      const reloadRes = await fetch("/api/erp/companies?limit=100").then(r => r.json()).catch(() => ({}));
      const companiesData = reloadRes?.data?.companies || reloadRes?.companies;
      if (companiesData) {
        setDbCompanies(companiesData);
      } else {
        // Fallback: append locally
        setDbCompanies(prev => [...prev, { id: createdId, name: finalName, legal_name: legalName.trim() || finalName }]);
      }

      // Automatically select the newly created company for the active card
      if (createCompanyType === "purchase") {
        setValue("purchaseCompanyId", createdId);
        setValue("purchaseCompanyName", finalName);
        setValue("purchaseCompanyCode", finalCode);
      } else {
        setValue("salesCompanyId", createdId);
        setValue("salesCompanyName", finalName);
        setValue("salesCompanyCode", finalCode);
      }

      setCreateCompanyModalOpen(false);
      setCreateCompanyForm({ name: "", legalName: "", baseCurrency: "USD" });
      setSaveMessage(`Company "${finalName}" created successfully.`);
    } catch (err) {
      setCreateCompanyError(err instanceof Error ? err.message : t(lang, "purchase.wiz_err_create_company", "Failed to create company."));
    } finally {
      setCreateCompanyLoading(false);
    }
  };

  const handleSaveCustomVariation = async () => {
    const { goodsName, brand, size } = customVariationForm;
    if (!brand.trim() || !size.trim()) {
      alert(t(lang, "purchase.wiz_fill_brand_size", "Please fill both Brand and Size."));
      return;
    }

    const searchName = goodsName?.trim().toUpperCase() || "";
    const selectedGood = dbGoods.find(g => {
      const gName = (g.goods_name || g.goodsName || "").trim().toUpperCase();
      return gName === searchName;
    });

    let targetGoodsId = null;

    if (!selectedGood) {
      // Auto-create the Good if it doesn't exist yet
      setSavingOrder(true);
      setSaveMessage(`Creating new Good "${searchName}" in master...`);
      try {
        let baseCode = searchName.substring(0, 10).trim();
        let finalCode = baseCode;
        let suffix = 1;
        while (dbGoods.some(g => (g.chs_code || g.chsCode || "").trim().toUpperCase() === finalCode.toUpperCase())) {
          const suffixStr = `-${suffix}`;
          finalCode = `${baseCode.substring(0, 10 - suffixStr.length)}${suffixStr}`;
          suffix++;
        }

        const createRes = await fetch("/api/erp/goods", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            goodsName: searchName,
            chsCode: finalCode,
            originalLanguage: "en",
            initialVariation: {
              size: size.trim().toUpperCase(),
              brand: brand.trim().toUpperCase()
            }
          })
        });
        const createData = await createRes.json().catch(() => ({}));
        if (!createRes.ok || !createData.ok) {
          throw new Error(createData?.error?.message || createData?.error || t(lang, "purchase.wiz_err_create_good_master", "Failed to create Good in master."));
        }
        targetGoodsId = createData.goodsId || createData.data?.goodsId;

        // Skip variation POST since initialVariation was passed, just reload
      } catch (err) {
        setSavingOrder(false);
        alert(err instanceof Error ? err.message : "Error creating Good.");
        return;
      }
    } else {
      targetGoodsId = selectedGood.id;
      setSavingOrder(true);
      setSaveMessage(`Registering variation ${brand.trim().toUpperCase()} - ${size.trim().toUpperCase()}...`);
      try {
        const response = await fetch("/api/erp/goods/variations", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            goodsId: targetGoodsId,
            size: size.trim().toUpperCase(),
            brand: brand.trim().toUpperCase()
          })
        });

        const payload = await response.json().catch(() => ({}));
        if (!response.ok || !payload.ok) {
          throw new Error(payload?.error?.message || payload?.error || t(lang, "purchase.wiz_err_save_variation", "Failed to save variation."));
        }
      } catch (err) {
        setSavingOrder(false);
        alert(err instanceof Error ? err.message : "Error saving variation.");
        return;
      }
    }

    try {

      const reloadRes = await fetch(`/api/erp/goods?limit=500&lang=${lang}`).then(r => r.json()).catch(() => ({}));
      const goodsData = reloadRes?.data?.goods || reloadRes?.goods;
      if (goodsData) {
        setDbGoods(goodsData);
      }

      setValue("brand", brand.trim().toUpperCase());
      setValue("size", size.trim().toUpperCase());

      const good = goodsData?.find((g) => g.id === targetGoodsId);
      if (good?.origin_country_id) {
        const matching = transitCountryOptions.find(c => c.id === good.origin_country_id);
        if (matching) {
          setValue("origin", matching.name);
        }
      }
      setCustomVariationModal(false);
      setSaveMessage(`Variation "${brand.trim().toUpperCase()} - ${size.trim().toUpperCase()}" saved successfully.`);
    } catch (err) {
      alert(err instanceof Error ? err.message : "Error saving variation.");
    } finally {
      setSavingOrder(false);
    }
  };

  const handleUpdateHsCode = async () => {
    const selectedGood = dbGoods.find(g => (g.goods_name || g.goodsName || "").trim().toUpperCase() === (form.goodsName || "").trim().toUpperCase());
    if (!selectedGood) return;
    
    setSavingOrder(true);
    setSaveMessage("Updating HS Code...");
    try {
      const response = await fetch(`/api/erp/goods/${selectedGood.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chsCode: form.hsCode })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.ok) throw new Error(data?.error || data?.error?.message || t(lang, "purchase.wiz_err_update_hs_code", "Failed to update HS Code."));
      
      const reloadRes = await fetch(`/api/erp/goods?limit=500&lang=${lang}`).then(r => r.json()).catch(() => ({}));
      const goodsData = reloadRes?.data?.goods || reloadRes?.goods;
      if (goodsData) setDbGoods(goodsData);
      
      setSaveMessage("HS Code updated successfully.");
    } catch (err) {
      alert(err instanceof Error ? err.message : "Error updating HS Code.");
    } finally {
      setSavingOrder(false);
      setTimeout(() => setSaveMessage(""), 3000);
    }
  };

  // "+ Add New Brand / Size / Variety" opens a dialog that shows the selected goods (name, HS code) and the values it
  // already has, then saves the new value to Goods Management under THAT goods (owner request 2026-12-13).
  const [paramDialog, setParamDialog] = useState(null); // { type: "brand" | "size" | "variety", value: string, error: string }
  const goodsParamValues = (good, type) => {
    if (!good) return [];
    const masterKey = type === "brand" ? "master_brands" : type === "size" ? "master_sizes" : "master_varieties";
    return Array.from(new Set([...(good[masterKey] || []), ...(good.variations || []).map((v) => v?.[type]).filter(Boolean)].filter(Boolean)));
  };
  const openParamDialog = (type) => {
    const selGood = dbGoods.find(g => (g.goods_name || g.goodsName || "").trim().toUpperCase() === (form.goodsName || "").trim().toUpperCase());
    if (!selGood) {
      alert(type === "size"
        ? t(lang, "purchase.select_good_first_size", "Please select a Good first before adding a new Size.")
        : t(lang, "purchase.select_good_first_brand", "Please select a Good first before adding a new Brand."));
      return;
    }
    setParamDialog({ type, value: "", error: "" });
  };
  const submitParamDialog = async () => {
    if (!paramDialog) return;
    const value = (paramDialog.value || "").trim();
    if (!value) { setParamDialog((d) => d && { ...d, error: t(lang, "pbk.param_value_required", "Enter a value.") }); return; }
    const selGood = dbGoods.find(g => (g.goods_name || g.goodsName || "").trim().toUpperCase() === (form.goodsName || "").trim().toUpperCase());
    if (goodsParamValues(selGood, paramDialog.type).some((v) => String(v).trim().toUpperCase() === value.toUpperCase())) {
      setValue(paramDialog.type, goodsParamValues(selGood, paramDialog.type).find((v) => String(v).trim().toUpperCase() === value.toUpperCase()));
      setParamDialog(null);
      return;
    }
    setValue(paramDialog.type, value);
    setParamDialog(null);
    await handleSaveParamToMaster(paramDialog.type, value);
  };

  const handleSaveParamToMaster = async (paramType, paramValue) => {
    const selectedGood = dbGoods.find(g => (g.goods_name || g.goodsName || "").trim().toUpperCase() === (form.goodsName || "").trim().toUpperCase());
    if (!selectedGood || !paramValue || !paramValue.trim()) return;

    setSavingOrder(true);
    setSaveMessage(`Saving ${paramType.replace("_", " ")} to Goods Master...`);
    try {
      const response = await fetch("/api/erp/goods/parameters", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          goodsId: selectedGood.id,
          paramType,
          paramValue: paramValue.trim(),
          sortOrder: 1,
          isActive: true
        })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.ok) throw new Error(data?.error || data?.error?.message || "Failed to save parameter to master.");

      const reloadRes = await fetch(`/api/erp/goods?limit=500&lang=${lang}`).then(r => r.json()).catch(() => ({}));
      const goodsData = reloadRes?.data?.goods || reloadRes?.goods;
      if (goodsData) setDbGoods(goodsData);

      setSaveMessage(`Saved "${paramValue.trim()}" to Goods Master.`);
    } catch (err) {
      alert(err instanceof Error ? err.message : "Error saving parameter.");
    } finally {
      setSavingOrder(false);
      setTimeout(() => setSaveMessage(""), 3000);
    }
  };

  const handleAddNewVariationItem = async (type) => {
    const selectedGood = dbGoods.find(g => (g.goods_name || g.goodsName || "").trim().toUpperCase() === (form.goodsName || "").trim().toUpperCase());
    if (!selectedGood) {
       alert(`Please select a Good first before adding a new ${type}.`);
       return;
    }
    
    const value = window.prompt(`Enter New ${type === 'brand' ? 'Brand' : 'Size'}:`);
    if (!value || !value.trim()) return;
    
    setSavingOrder(true);
    setSaveMessage(`Saving new ${type}...`);
    try {
      const response = await fetch("/api/erp/goods/variations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          goodsId: selectedGood.id,
          size: type === 'size' ? value.trim().toUpperCase() : (form.size || "-").trim().toUpperCase(),
          brand: type === 'brand' ? value.trim().toUpperCase() : (form.brand || "-").trim().toUpperCase()
        })
      });

      const payload = await response.json().catch(() => ({}));
      if (!response.ok || !payload.ok) {
        throw new Error(payload?.error?.message || payload?.error || `Failed to save ${type}.`);
      }
      
      const reloadRes = await fetch(`/api/erp/goods?limit=500&lang=${lang}`).then(r => r.json()).catch(() => ({}));
      const goodsData = reloadRes?.data?.goods || reloadRes?.goods;
      if (goodsData) setDbGoods(goodsData);
      
      setValue(type, value.trim().toUpperCase());
      setSaveMessage(`New ${type} saved successfully.`);
    } catch (err) {
      alert(err instanceof Error ? err.message : `Error saving ${type}.`);
    } finally {
      setSavingOrder(false);
      setTimeout(() => setSaveMessage(""), 3000);
    }
  };

  const handleAddNewLocationItem = async (type, targetField) => {
    const value = window.prompt(`Enter New ${type === 'country' ? 'Country' : 'Port'} Name:`);
    if (!value || !value.trim()) return;
    const trimmed = value.trim();

    setSavingOrder(true);
    setSaveMessage(`Saving new ${type}...`);

    try {
      if (type === "country") {
        const iso2 = trimmed.slice(0, 2).toUpperCase();
        const iso3 = trimmed.slice(0, 3).toUpperCase();
        const code = iso2.toLowerCase();
        
        const response = await fetch("/api/erp/locations/countries", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: trimmed,
            iso2,
            iso3,
            currencyCode: "USD",
            officialEmail: `official.${code}@dgtllc.com`,
            adminEmail: `admin.${code}@dgtllc.com`,
            whatsappNumber: null
          })
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok || !payload.ok) throw new Error(payload?.error?.message || payload?.error || t(lang, "purchase.wiz_err_create_country", "Failed to create country."));
        
        const reloadRes = await fetch(`/api/erp/locations/countries?all=true&limit=500&lang=${lang}`).then(r => r.json()).catch(() => ({}));
        const countriesData = reloadRes?.data?.countries || reloadRes?.countries;
        if (countriesData) setAllCountries(countriesData);
        
        if (targetField === "loadingCountry") {
          setValue("loadingCountry", trimmed);
          setValue("originCountry", trimmed);
          setValue("origin", trimmed);
          setValue("loadingPort", "");
          setValue("loadingLocation", "");
        } else if (targetField === "receivingCountry") {
          setValue("receivingCountry", trimmed);
          setValue("receivedCountry", trimmed);
          setValue("destinationCountry", trimmed);
          setValue("receivingPort", "");
          setValue("destinationPort", "");
          setValue("receivedPort", "");
        }
      } else if (type === "port") {
        let countryName = "";
        let isReceiving = false;
        if (targetField === "loadingPort") {
           countryName = form.loadingCountry;
        } else if (targetField === "receivingPort") {
           countryName = form.receivingCountry;
           isReceiving = true;
        }
        
        const countryObj = allCountries.find(c => c.name === countryName);
        const countryId = countryObj ? countryObj.id : null;
        
        const transportTypeMapping = {
          "By Sea": "sea",
          "By Road": "road",
          "By Air": "air"
        };
        const transportType = transportTypeMapping[form.shippingMode] || "sea";

        const endpoint = isReceiving ? "/api/erp/ports/received" : "/api/erp/ports/loading";
        
        const response = await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            portName: trimmed,
            countryId: countryId,
            portCode: trimmed.slice(0, 3).toUpperCase(),
            transportType: transportType,
            isActive: true
          })
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok || !payload.ok) throw new Error(payload?.error?.message || payload?.error || t(lang, "purchase.wiz_err_create_port", "Failed to create port."));

        const [loadRes, recRes] = await Promise.all([
          fetch("/api/erp/ports/loading?all=true&limit=500"),
          fetch("/api/erp/ports/received?all=true&limit=500")
        ]);
        const loadPorts = await loadRes.json().then(r => r?.data?.ports || r?.ports).catch(() => null);
        const recPorts = await recRes.json().then(r => r?.data?.ports || r?.ports).catch(() => null);
        
        if (loadPorts) setDbLoadingPorts(loadPorts);
        if (recPorts) setDbReceivedPorts(recPorts);

        if (targetField === "loadingPort") {
          setValue("loadingPort", trimmed);
          setValue("loadingLocation", trimmed);
          if (form.shippingMode === "By Air") setValue("airportName", trimmed);
          if (form.shippingMode === "By Road") setValue("loadingBorder", trimmed);
        } else if (targetField === "receivingPort") {
          setValue("receivingPort", trimmed);
          setValue("destinationPort", trimmed);
          setValue("receivedPort", trimmed);
          if (form.shippingMode === "By Air") setValue("destinationAirportName", trimmed);
          if (form.shippingMode === "By Road") setValue("receivingBorder", trimmed);
        }
      }
      
      setSaveMessage(`New ${type} saved successfully.`);
    } catch (err) {
      alert(err instanceof Error ? err.message : `Error saving ${type}.`);
    } finally {
      setSavingOrder(false);
      setTimeout(() => setSaveMessage(""), 3000);
    }
  };

  // Unified top bar (design board "Main"): title + Draft badge + Order/Report tabs on the left.
  const unifiedTop = Boolean(onBackToRegister && stepsPortal);
  const statusPosted = Boolean(isTransferred || loadedBillSerials?.posted);
  const statusBadge = (
    <span
      data-testid="pbk-status-badge"
      className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider ${statusPosted ? "border-emerald-300 bg-emerald-50 text-emerald-700" : "border-amber-300 bg-amber-50 text-amber-700"}`}
    >
      {statusPosted ? t(lang, "pbk.status_posted", "Posted") : t(lang, "pbk.status_draft", "Draft")}
    </span>
  );
  const headerTitle = unifiedTop ? (
    <div className="flex min-w-0 flex-wrap items-center gap-x-3.5 gap-y-1.5">
      <div className="flex min-w-0 items-center gap-2">
        <h1 data-testid="pbk-title" className="truncate text-base font-bold tracking-tight text-slate-900 dark:text-slate-100 sm:text-[17px]">
          {savedOrderNo || form.purchaseOrderNo
            ? t(lang, "pbk.title_editing", "Editing Purchase Booking Order ({no})").replace("{no}", savedOrderNo || form.purchaseOrderNo)
            : urlLoadState === "loading" || urlLoadState === "failed"
              ? t(lang, "pbk.opening_booking", "Opening Purchase Booking {no}…").replace("{no}", searchParams.get("purchaseOrderNo") || "")
              : t(lang, "pbk.title_new", "New Purchase Booking Order")}
        </h1>
        {statusBadge}
      </div>
    </div>
  ) : (
    <div className="flex items-center gap-3 shrink-0">
      <div className="flex items-center gap-2">
        <Building2 className="h-4 w-4 text-primary" />
        <h2 className="text-[11px] sm:text-xs font-black tracking-tight uppercase text-foreground">
          {t(lang, "purchase.header_order_title", "Purchase Booking Order")}
        </h2>
      </div>
      <div className="h-4 w-px bg-border/60"></div>
      <h2 className="text-[11px] sm:text-xs font-black tracking-tight uppercase text-primary/80">
        {t(lang, "purchase.header_report_title", "Purchase Booking Report")}
      </h2>
    </div>
  );

  const headerActions = (
    <div className="flex flex-wrap items-center gap-1.5 min-w-0 max-w-full relative" ref={dropdownRef}>
        {/* Booking steps live in the page (PurchaseBookingStepper). Header: status + Save / Next for the current step. */}
        {!unifiedTop && (
        <div className="flex w-full sm:w-auto max-w-[calc(100vw-3rem)] sm:max-w-full !flex-nowrap items-center gap-1.5 sm:mr-2">
          <span
            data-testid="pbk-status-badge"
            className={`shrink-0 rounded-lg border px-2.5 py-1 text-[11px] font-black uppercase tracking-wider ${isTransferred || loadedBillSerials?.posted ? "border-emerald-300 bg-emerald-50 text-emerald-700" : "border-amber-300 bg-amber-50 text-amber-700"}`}
          >
            {isTransferred || loadedBillSerials?.posted ? t(lang, "pbk.status_posted", "Posted") : t(lang, "pbk.status_draft", "Draft")}
          </span>
          {["booking", "goods", "shipping"].includes(activeTab) && (
            <Button
              type="button"
              data-testid="pbk-header-save"
              disabled={stepSaving}
              onClick={() => handleStepSave(activeTab)}
              className="flex items-center gap-1 h-8 px-3 bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 shadow-sm font-bold text-[11px] rounded-lg"
            >
              <Save className="h-3.5 w-3.5" /> {stepSaving ? t(lang, "pbk.saving", "Saving…") : t(lang, "pbk.save", "Save")}
            </Button>
          )}
          {activeTab !== "report" && (
            <Button
              type="button"
              data-testid="pbk-header-next"
              disabled={stepSaving}
              onClick={handleStepNext}
              className="flex items-center gap-1 h-8 px-3 bg-emerald-600 hover:bg-emerald-700 text-white shadow-md font-bold text-[11px] rounded-lg"
            >
              {t(lang, "pbk.next", "Next")} <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" />
            </Button>
          )}
        </div>
        )}
        <div className="flex w-full sm:w-auto max-w-[calc(100vw-3rem)] sm:max-w-full !flex-nowrap sm:!flex-wrap items-center gap-1.5 overflow-x-auto sm:overflow-visible [&>*]:shrink-0">
        <div className={unifiedTop ? "hidden sm:flex h-8 items-center overflow-hidden rounded-lg border border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-900" : "hidden sm:flex items-center gap-1.5 bg-background border border-input rounded-lg px-2.5 py-1 shadow-xs"}>
          <Search className={unifiedTop ? "ms-2.5 me-1.5 h-3.5 w-3.5 text-slate-400" : "h-3.5 w-3.5 text-muted-foreground"} />
          <input
            type="text"
            placeholder={t(lang, "purchase.search_booking_placeholder", "Load Booking / PO No...")}
            value={bookingSearchInput}
            onChange={(e) => setBookingSearchInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                handleSearchBookingOrder(bookingSearchInput);
              }
            }}
            className={unifiedTop ? "w-36 bg-transparent text-xs font-medium outline-none text-slate-900 placeholder:text-slate-400 dark:text-slate-100 md:w-40" : "w-36 sm:w-56 md:w-64 bg-transparent text-[11px] font-bold outline-none text-foreground placeholder:text-muted-foreground/70"}
          />
          <button
            type="button"
            disabled={bookingSearchLoading || !bookingSearchInput.trim()}
            onClick={() => handleSearchBookingOrder(bookingSearchInput)}
            className={unifiedTop ? "h-full border-s border-slate-200 bg-slate-50 px-2.5 text-[11px] font-bold uppercase text-slate-600 hover:bg-slate-100 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300" : "text-[11px] font-black uppercase text-primary hover:text-primary/80 disabled:opacity-40 px-1"}
          >
            {bookingSearchLoading ? "..." : t(lang, "common.load", "Load")}
          </button>
        </div>
        {/* The unified top bar already has "← Back to Register" — no second back button here. */}
        {(unifiedTop || !(onBackToRegister && stepsPortal)) && (
        <Button
          type="button"
          data-testid="pbk-header-register"
          onClick={() => (unifiedTop ? onBackToRegister() : setIsFormOpen(false))}
          className={unifiedTop ? BK_TOP_BTN : "flex items-center gap-1 h-8 px-3 bg-slate-700 hover:bg-slate-800 text-white transition-all shadow-md font-bold text-[11px] rounded-lg"}
        >
          {t(lang, "purchase.back_to_register", "← Register")}
        </Button>
        )}
        <Button
          type="button"
          onClick={() => setEntryMethodModalOpen(true)}
          className={unifiedTop ? BK_TOP_BTN : "flex items-center gap-1 h-8 px-3 bg-emerald-600 hover:bg-emerald-700 text-white transition-all shadow-md font-bold text-[11px] rounded-lg"}
        >
          {t(lang, "purchase.new_short", "+ New")}
        </Button>
        <Button
          type="button"
          onClick={() => {
            setReportSaved(!!form.orderReportRemarks);
            setIsTransferred(Boolean(isTransferred || loadedBillSerials?.posted));
            setActiveTab("report");
          }}
          className={unifiedTop ? BK_TOP_BTN : "flex items-center gap-1 h-8 px-3 bg-blue-600 hover:bg-blue-700 text-white transition-all shadow-md font-bold text-[11px] rounded-lg"}
        >
          <FileText className="h-3.5 w-3.5" /> {t(lang, "purchase.report_short", "Report")}
        </Button>
        <Button
          type="button"
          onClick={() => setHandoverModalOpen(true)}
          className={unifiedTop ? BK_TOP_BTN : "flex items-center gap-1 h-8 px-2.5 bg-violet-700 hover:bg-violet-800 text-white transition-all shadow-md font-bold text-[11px] rounded-lg"}
          title={t(lang, "tc.handover_task", "Handover / Delegate Task to User")}
        >
          <Send className="h-3.5 w-3.5" /> {t(lang, "tc.handover_btn", "Handover")}
        </Button>
        <Button
          type="button"
          onClick={() => setViewDropdownOpen(!viewDropdownOpen)}
          className={unifiedTop ? BK_TOP_BTN : "flex items-center gap-1 h-8 px-2.5 bg-primary text-primary-foreground hover:bg-primary/95 transition-all shadow-md font-bold text-[11px] rounded-lg"}
        >
          {unifiedTop ? <>{t(lang, "purchase.actions_short", "Actions")} <ChevronDown className="h-3.5 w-3.5 text-slate-500" /></> : <><MoreVertical className="h-3.5 w-3.5" /> {t(lang, "purchase.actions_short", "Actions")}</>}
        </Button>
        {unifiedTop && (
          <>
            <span aria-hidden="true" className="mx-0.5 h-5 w-px bg-slate-200 dark:bg-slate-700" />
            <button
              type="button"
              data-testid="pbk-header-fullscreen"
              onClick={() => { try { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen(); } catch { /* not supported */ } }}
              title={t(lang, "pbk.full_screen", "Full screen")}
              aria-label={t(lang, "pbk.full_screen", "Full screen")}
              className="grid h-8 w-8 place-items-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              data-testid="pbk-header-close"
              onClick={() => onBackToRegister()}
              title={t(lang, "purchase.dd_close_form", "Close Form")}
              aria-label={t(lang, "purchase.dd_close_form", "Close Form")}
              className="grid h-8 w-8 place-items-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </>
        )}
        </div>

        {viewDropdownOpen && (
          <div className="absolute right-0 top-full mt-1 w-48 rounded-xl bg-card border border-border shadow-2xl z-50 p-1.5 overflow-hidden animate-in fade-in slide-in-from-top-2 duration-200">
            <button
              type="button"
              onClick={() => {
                setViewDropdownOpen(false);
                setEntryMethodModalOpen(true);
              }}
              className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold text-foreground hover:bg-muted/80 text-left transition"
            >
              <span className="h-3.5 w-3.5 flex items-center justify-center font-bold text-sm text-primary">+</span>
              <span>{t(lang, "purchase.dd_new_booking", "New Booking")}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setViewDropdownOpen(false);
                setGoodsEntries([]);
              }}
              className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold text-red-600 hover:bg-red-50 dark:hover:bg-red-950/20 text-left transition"
            >
              <Trash2 className="h-3.5 w-3.5 text-red-500" />
              <span>{t(lang, "purchase.dd_clear_goods", "Clear Goods")}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setViewDropdownOpen(false);
                setIsFormOpen(false);
                handleReset();
                if (searchParams.get("id") || searchParams.get("purchaseOrderNo")) {
                  router.push("/dashboard/purchase/purchase-booking-journal-report");
                }
              }}
              className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-900 text-left transition border-b border-border/40 pb-2 mb-1"
            >
              <X className="h-3.5 w-3.5 text-slate-500" />
              <span>{t(lang, "purchase.dd_close_form", "Close Form")}</span>
            </button>
            <button
              type="button"
              onClick={() => { setViewDropdownOpen(false); import("@/lib/reports/print-dom-fragment").then((m) => { if (!m.printDomFragmentViaModal("wizard-root-print", t(lang, "purchase.dd_print_screen", "Print Screen"), { lang })) printScreen(); }); }}
              className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold text-foreground hover:bg-muted/80 text-left transition border-b border-border/40 pb-2 mb-1"
            >
              <Printer className="h-3.5 w-3.5 text-blue-500" />
              <span>{t(lang, "purchase.dd_print_screen", "Print Screen")}</span>
            </button>
              <button
                type="button"
                onClick={() => {
                  setViewDropdownOpen(false);
                  setPreviewModalOpen(true);
                }}
                className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold text-foreground hover:bg-muted/80 text-left transition"
              >
                <Eye className="h-3.5 w-3.5 text-sky-500" />
                <span>{t(lang, "purchase.dd_open_large_preview", "Open Large Preview")}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setViewDropdownOpen(false);
                  handleOpenA4Report(false);
                }}
                className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold text-foreground hover:bg-muted/80 text-left transition border-b border-border/40 pb-2 mb-1"
              >
                <Download className="h-3.5 w-3.5 text-blue-500" />
                <span>{t(lang, "purchase.dd_open_a4_template", "Open A4 / PDF Template")}</span>
              </button>

            <button
              type="button"
              onClick={() => {
                setViewDropdownOpen(false);
                setReportSaved(!!form.orderReportRemarks);
                setIsTransferred(Boolean(isTransferred || loadedBillSerials?.posted));
                setActiveTab("report");
              }}
              className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold text-foreground hover:bg-muted/80 text-left transition border-b border-border/40 pb-2 mb-1"
            >
              <Eye className="h-3.5 w-3.5 text-emerald-500 animate-pulse" />
              <span className="font-bold text-emerald-600 dark:text-emerald-400">{t(lang, "purchase.dd_view_check_entry", "View / Check Entry")}</span>
            </button>
            <button
              type="button"
              disabled={!savedOrderId}
              title={savedOrderId ? undefined : t(lang, "tdoc.save_first", "Save the order first. Documents print only from a saved record.")}
              onClick={() => {
                setViewDropdownOpen(false);
                setTradeDocsInitialType("contract");
                setTradeDocsOpen(true);
              }}
              className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold text-foreground hover:bg-muted/80 text-left transition disabled:cursor-not-allowed disabled:opacity-50"
            >
              <FileSignature className="h-3.5 w-3.5 text-purple-500" />
              <span>{t(lang, "purchase.dd_print_contract", "Print Contract")}</span>
            </button>
            <button
              type="button"
              disabled={!savedOrderId}
              title={savedOrderId ? undefined : t(lang, "tdoc.save_first", "Save the order first. Documents print only from a saved record.")}
              onClick={() => {
                setViewDropdownOpen(false);
                setTradeDocsInitialType("commercial_invoice");
                setTradeDocsOpen(true);
              }}
              className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold text-foreground hover:bg-muted/80 text-left transition disabled:cursor-not-allowed disabled:opacity-50"
            >
              <FileText className="h-3.5 w-3.5 text-blue-500" />
              <span>{t(lang, "invtpl.invoice_templates", "Invoice Templates")}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setViewDropdownOpen(false);
                alert(t(lang, "purchase.wiz_email_triggered", "Email action triggered!"));
              }}
              className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold text-foreground hover:bg-muted/80 text-left transition border-t border-border/40 pt-2 mt-1"
            >
              <Mail className="h-3.5 w-3.5 text-indigo-500" />
              <span>{t(lang, "purchase.dd_email", "Email")}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setViewDropdownOpen(false);
                alert(t(lang, "purchase.wiz_whatsapp_triggered", "WhatsApp action triggered!"));
              }}
              className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold text-foreground hover:bg-muted/80 text-left transition"
            >
              <MessageCircle className="h-3.5 w-3.5 text-emerald-500" />
              <span>{t(lang, "purchase.dd_whatsapp", "WhatsApp")}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setViewDropdownOpen(false);
                alert(t(lang, "purchase.wiz_checkup_triggered", "Checkup action triggered!"));
              }}
              className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold text-foreground hover:bg-muted/80 text-left transition"
            >
              <CheckSquare className="h-3.5 w-3.5 text-yellow-500" />
              <span>{t(lang, "purchase.dd_checkup", "Checkup")}</span>
            </button>
          </div>
        )}
    </div>
  );

  if (!isFormOpen) {
    return (
      <div className="space-y-6 text-foreground bg-background">
        <ScannedDraftsStrip targetModule="purchase_orders" lang={lang} />
        <PurchaseBookingJournalReportView
          refreshKey={registerRefreshKey}
          highlightPurchaseOrderNo={savedOrderNo}
          onNewBooking={() => {
            handleReset();
            setSavedOrderId(""); setSavedOrderVersion(""); setLoadedBillSerials(null);
            setSavedOrderNo("");
            setIsFormOpen(true);
            setActiveTab("booking");
          }}
        />
      </div>
    );
  }

  const handleSelectReportTemplate = (type) => {
    setSelectedReportTemplate(type);
    let name = "";
    let description = "";
    let notes = "";

    if (type === "payment") {
      name = t(lang, "purchase.rpt_payment_title", "Payment & Settlement Terms Report");
      description = t(lang, "purchase.rpt_payment_desc", "Payment terms, advance conditions & currency breakdown");
      const advPct = Number(form.advancePercent || 0);
      const remPct = Math.max(0, 100 - advPct);
      notes = `=== ${t(lang, "purchase.rpt_payment_header", "PAYMENT & SETTLEMENT TERMS")} ===\n` +
        `• ${t(lang, "purchase.rpt_payment_type", "Payment Type / Mode")}: ${form.paymentType || "N/A"}\n` +
        `• ${t(lang, "purchase.rpt_advance_pct", "Advance Percentage")}: ${advPct}%\n` +
        `• ${t(lang, "purchase.rpt_advance_date", "Advance Payment Date")}: ${form.advancePaymentDate || "N/A"}\n` +
        `• ${t(lang, "purchase.rpt_remaining_pct", "Remaining Percentage")}: ${remPct}%\n` +
        `• ${t(lang, "purchase.rpt_final_date", "Final Payment Date")}: ${form.paymentDate || form.dueDate || "N/A"}\n` +
        `• ${t(lang, "purchase.rpt_primary_total", "Order Total (Primary)")}: ${form.currencyType || "USD"} ${Number(reportTotals.grandPrimaryFinal || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}\n` +
        `• ${t(lang, "purchase.rpt_secondary_total", "Order Total (Secondary)")}: ${form.secondaryCurrency || "AED"} ${Number(reportTotals.grandFinal || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}\n\n` +
        `=== ${t(lang, "purchase.rpt_additional_remarks", "ADDITIONAL REMARKS & INSTRUCTIONS")} ===\n`;
    } else if (type === "shipping") {
      name = t(lang, "purchase.rpt_shipping_title", "Loading, Shipping & Route Report");
      description = t(lang, "purchase.rpt_shipping_desc", "Shipping mode, loading/received ports, borders & transit dates");
      notes = `=== ${t(lang, "purchase.rpt_shipping_header", "LOADING, SHIPPING & TRANSIT DETAILS")} ===\n` +
        `• ${t(lang, "purchase.rpt_ship_mode", "Shipping Mode")}: ${form.shippingMode || "By Sea"}\n` +
        `• ${t(lang, "purchase.rpt_ship_line", "Shipping Line / Agent")}: ${form.shippingLine || form.shippingCompany || "N/A"}\n` +
        `• ${t(lang, "purchase.rpt_loading_port", "Loading Port / Terminal")}: ${form.loadingPort || form.loadingBorder || form.airportName || "N/A"} (${form.loadingCountry || form.origin || "N/A"})\n` +
        `• ${t(lang, "purchase.rpt_loading_date", "Loading Date")}: ${form.loadingDate || "N/A"}\n` +
        `• ${t(lang, "purchase.rpt_transit_country", "Transit Country")}: ${form.transitCountry || "N/A"}\n` +
        `• ${t(lang, "purchase.rpt_receiving_port", "Destination / Receiving Port")}: ${form.receivingPort || form.receivedPort || form.receivedBorder || form.destinationAirportName || "N/A"} (${form.receivingCountry || form.receivedCountry || "N/A"})\n` +
        `• ${t(lang, "purchase.rpt_receiving_date", "Expected Receiving Date / ETA")}: ${form.receivingDate || form.receivedDate || form.eta || "N/A"}\n` +
        `• ${t(lang, "purchase.rpt_container_info", "Container / Vessel / BL")}: Container: ${form.containerNumbers || "N/A"} (${form.containerSize || "N/A"}) | Vessel: ${form.vesselName || "N/A"} | BL No: ${form.blNo || form.billOfLadingNo || "N/A"}\n\n` +
        `=== ${t(lang, "purchase.rpt_additional_remarks", "ADDITIONAL REMARKS & INSTRUCTIONS")} ===\n`;
    } else if (type === "goods") {
      name = t(lang, "purchase.rpt_goods_title", "Goods Specification & Cargo Weight Report");
      description = t(lang, "purchase.rpt_goods_desc", "Summary of items, quantities, gross weight, net weight & total value");
      
      const itemsList = goodsEntries.map((g, idx) => {
        const qtyNo = Number(g.qtyNo || 0);
        const qtyKgs = Number(g.qtyKgs || 0);
        const emptyKgs = Number(g.emptyKgs || 0);
        const gross = qtyNo * qtyKgs;
        const net = qtyNo * (qtyKgs - emptyKgs);
        return `  ${idx + 1}. ${g.goodsName || "N/A"} | Grade: ${g.size || "N/A"} | Brand: ${g.brand || g.allotName || "N/A"} | Qty: ${qtyNo.toLocaleString()} ${translateOptionLabel(lang, g.qtyName) || translateOptionLabel(lang, "Bags")} | Gross: ${gross.toLocaleString()} KG | Net: ${net.toLocaleString()} KG | Rate: ${g.coursePrice || 0} | Amount: ${Number(g.totalAmount || 0).toLocaleString()}`;
      }).join("\n");

      notes = `=== ${t(lang, "purchase.rpt_goods_header", "GOODS & CARGO WEIGHT SPECIFICATION")} ===\n` +
        `• ${t(lang, "purchase.rpt_total_items", "Total Goods Lots")}: ${goodsEntries.length} Item(s)\n` +
        `• ${t(lang, "purchase.rpt_total_qty", "Total Quantity")}: ${Number(reportTotals.totalQty || 0).toLocaleString()} ${translateOptionLabel(lang, goodsEntries[0]?.qtyName) || t(lang, "uom.units", "Units")}\n` +
        `• ${t(lang, "purchase.rpt_total_gross", "Total Gross Weight")}: ${Number(reportTotals.totalGross || 0).toLocaleString()} KGS\n` +
        `• ${t(lang, "purchase.rpt_total_net", "Total Net Weight")}: ${Number(reportTotals.totalNet || 0).toLocaleString()} KGS\n` +
        `• ${t(lang, "purchase.rpt_total_empty", "Total Deductions (Empty)")}: ${Number(reportTotals.totalDeductions || 0).toLocaleString()} KGS\n` +
        `• ${t(lang, "purchase.rpt_grand_total", "Grand Total Value")}: ${form.currencyType || "USD"} ${Number(reportTotals.grandPrimaryFinal || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })} (${form.secondaryCurrency || "AED"} ${Number(reportTotals.grandFinal || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })})\n\n` +
        `--- ${t(lang, "purchase.rpt_items_breakdown", "Items Breakdown")} ---\n${itemsList || "  No items entered yet."}\n\n` +
        `=== ${t(lang, "purchase.rpt_additional_remarks", "ADDITIONAL REMARKS & INSTRUCTIONS")} ===\n`;
    } else {
      name = "";
      description = "";
      notes = "";
    }

    setNewReportForm({ name, description, notes });
  };

  const handleOpenNewReportModal = () => {
    setIsNewReportModalOpen(true);
    handleSelectReportTemplate("payment");
  };

  const handleNewReportSubmit = (e) => {
    e.preventDefault();
    if (!newReportForm.name.trim()) {
      alert(t(lang, "purchase.report_name_required", "Report name is required."));
      return;
    }
    const newReport = {
      id: crypto.randomUUID(),
      name: newReportForm.name,
      description: newReportForm.description,
      notes: newReportForm.notes,
      templateType: selectedReportTemplate,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    const updatedReports = [...reportsList, newReport];
    setReportsList(updatedReports);
    setSelectedReportId(newReport.id);
    setNewReportForm({ name: "", description: "", notes: "" });
    setIsNewReportModalOpen(false);

    // Auto-save the purchase order to persist the new report in form_data
    if (savedOrderId) {
      setTimeout(() => {
        handleSavePurchaseOrder(false);
      }, 100);
    }
  };

  const handleUpdateCurrentReport = () => {
    if (!selectedReportId) return;
    const currentReportIndex = reportsList.findIndex(r => r.id === selectedReportId);
    if (currentReportIndex === -1) return;

    const updatedReports = [...reportsList];
    updatedReports[currentReportIndex] = {
      ...updatedReports[currentReportIndex],
      updatedAt: new Date().toISOString()
    };
    setReportsList(updatedReports);
    handleSavePurchaseOrder(false);
  };

  const handleDeleteReport = (id) => {
    if (!window.confirm(t(lang, "purchase.confirm_delete_report", "Are you sure you want to delete this report?"))) return;
    const updatedReports = reportsList.filter(r => r.id !== id);
    setReportsList(updatedReports);
    if (selectedReportId === id) setSelectedReportId("");
    if (savedOrderId) {
      setTimeout(() => {
        handleSavePurchaseOrder(false);
      }, 100);
    }
  };

  // Banner over the workspace: the selected purchase account and only the company that account links to.
  const bannerPurchaseAccount = findSelectedAccount(dbAccounts, form.purchaseAccountId, form.purchaseAccountNo, form.purchaseAccountName);
  const bannerPurchaseCompany = accountCompanyName(bannerPurchaseAccount, resolveAccountCompany(bannerPurchaseAccount, dbCompanies, form.purchaseCompanyId));

  return (
    <div id="wizard-root-print" dir={isRtl ? "rtl" : "ltr"} className="w-full min-w-0 space-y-2 text-foreground bg-background mt-[-10px] print:max-w-none">
      {draftPrefillRef && (
        <div className="rounded-lg bg-emerald-50 px-3 py-2 text-[11px] font-semibold text-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-200">
          {t(lang, "dintake.wizard_prefilled", "Pre-filled from reviewed document draft")} — {draftPrefillRef}. {t(lang, "dintake.wizard_prefilled_hint", "Review every field, then save and post as usual.")}
        </div>
      )}

      {/* Active Task Handover Banner */}
      {activeHandover && (
        <div className="rounded-xl border border-blue-200 bg-blue-50/80 p-4 shadow-sm dark:border-blue-900/60 dark:bg-blue-950/30 animate-in fade-in duration-200">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-600 text-white shadow-xs shrink-0">
                <Repeat2 className="h-4 w-4" />
              </span>
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-black uppercase tracking-wider text-blue-900 dark:text-blue-300">
                    {t(lang, "tc.active_handover_task", "Active Handover Task")}
                  </span>
                  <Badge variant="outline" className="text-[11px] font-bold border-blue-300 text-blue-700 bg-white dark:bg-slate-900">
                    {activeHandover.metadata?.requestedTask || activeHandover.narration || t(lang, "tc.task_assigned", "Task Assigned")}
                  </Badge>
                  {activeHandover.metadata?.priority && (
                    <Badge variant={activeHandover.metadata.priority === "urgent" ? "destructive" : "secondary"} className="text-[11px] uppercase">
                      {activeHandover.metadata.priority}
                    </Badge>
                  )}
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                  {t(lang, "tc.assigned_by", "Assigned by")}: <span className="font-bold text-slate-800 dark:text-slate-200">{activeHandover.sender_name || t(lang, "tc.branch_user", "Branch User")}</span> • {t(lang, "tc.instruction", "Instruction")}: <span className="italic font-medium">"{activeHandover.remarks || activeHandover.narration || t(lang, "tc.please_complete_work", "Please review and complete assigned work.")}"</span>
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {activeHandover.status === "pending" && (
                <Button size="sm" type="button" onClick={() => void runHandoverAction(activeHandover.id, "accept")} className="gap-1.5 bg-emerald-600 text-xs font-bold text-white hover:bg-emerald-700">
                  <CheckCircle2 className="h-3.5 w-3.5" /> {t(lang, "tc.accept_task", "Accept Task")}
                </Button>
              )}
              {activeHandover.status === "accepted" && (
                <Button size="sm" type="button" onClick={() => void runHandoverAction(activeHandover.id, "complete")} className="gap-1.5 bg-emerald-600 text-xs font-bold text-white hover:bg-emerald-700">
                  <CheckCheck className="h-3.5 w-3.5" /> {t(lang, "tc.complete_task", "Mark Done")}
                </Button>
              )}
              <Button size="sm" type="button" variant="outline" onClick={() => setHandoverModalOpen(true)} className="gap-1.5 text-xs font-bold border-blue-200 text-blue-700 hover:bg-blue-50 dark:border-blue-900 dark:text-blue-300">
                <Send className="h-3.5 w-3.5" /> {t(lang, "tc.transfer_next", "Handover to Next User")}
              </Button>
            </div>
          </div>
        </div>
      )}
      {entryMethodModalOpen && (
        <SimpleModal
          isOpen={true}
          onClose={() => {
            setEntryMethodModalOpen(false);
            setShowSavedDraftsPicker(false);
          }}
          title={t(lang, "dintake.em_title", "Select Entry Method")}
          width="lg"
        >
          {showSavedDraftsPicker ? (
            <div className="space-y-4 p-2">
              <div className="flex items-center justify-between pb-2 border-b border-border/60">
                <button
                  type="button"
                  onClick={() => setShowSavedDraftsPicker(false)}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:underline"
                >
                  ← {t(lang, "common.back", "Back")}
                </button>
                <span className="text-[11px] font-bold text-muted-foreground">
                  {t(lang, "dintake.em_draft", "Saved Drafts")}
                </span>
              </div>
              {loadingSavedDrafts ? (
                <div className="py-8 text-center">
                  <Loader2 className="mx-auto h-6 w-6 animate-spin text-indigo-500" />
                  <p className="mt-2 text-xs text-muted-foreground">{t(lang, "common.loading", "Loading drafts...")}</p>
                </div>
              ) : (savedDraftsList || []).length === 0 ? (
                <div className="py-8 text-center border-2 border-dashed border-border rounded-xl">
                  <FileClock className="mx-auto h-8 w-8 text-muted-foreground/50 mb-2" />
                  <p className="text-xs font-bold text-muted-foreground">{t(lang, "dintake.em_no_drafts", "No saved drafts for this screen.")}</p>
                  <p className="text-[11px] text-muted-foreground/70 mt-1">{t(lang, "dintake.em_scan_desc", "Upload a document to extract fields.")}</p>
                </div>
              ) : (
                <div className="space-y-2 max-h-60 overflow-y-auto">
                  {savedDraftsList.map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => applyDraft(d)}
                      className="w-full text-left p-3 rounded-xl border border-border/70 hover:border-indigo-500/60 bg-muted/20 hover:bg-muted/50 transition flex items-center justify-between"
                    >
                      <div>
                        <div className="text-xs font-black text-foreground">{d.draft_no || d.draftNo}</div>
                        <div className="text-[11px] text-muted-foreground">{[d.country_name, d.original_filename].filter(Boolean).join(" · ")}</div>
                      </div>
                      <ChevronRight className="h-4 w-4 text-muted-foreground" />
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-4 p-2">
              <div className="flex items-center gap-2.5 pb-2 border-b border-border/60">
                <div className="h-8 w-8 rounded-lg bg-emerald-500/10 text-emerald-600 dark:bg-emerald-500/20 dark:text-emerald-400 flex items-center justify-center font-bold shrink-0">
                  <Sparkles className="h-4 w-4" />
                </div>
                <div>
                  <span className="text-[11px] font-black tracking-widest uppercase text-emerald-600 dark:text-emerald-400 block leading-tight">
                    {t(lang, "dintake.nav_center", "Document Intake Center")}
                  </span>
                  <p className="text-xs text-muted-foreground font-medium">
                    {t(lang, "dintake.em_subtitle", "Choose how you want to start. Both paths end in the same form, validation and approval.")}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                {/* 1. Manual Entry */}
                <button
                  type="button"
                  onClick={() => {
                    setEntryMethodModalOpen(false);
                    handleReset();
                    if (isSuperAdmin) {
                      setShowScopeModal(true);
                      setScopeConfirmed(false);
                    }
                  }}
                  className="group flex flex-col justify-between p-4 rounded-xl border border-border/80 hover:border-emerald-500/70 hover:bg-emerald-50/40 dark:hover:bg-emerald-950/20 text-left transition-all shadow-xs"
                >
                  <div>
                    <div className="flex items-center justify-between mb-3">
                      <div className="h-9 w-9 rounded-lg bg-emerald-500 text-white flex items-center justify-center shadow-sm">
                        <FilePlus2 className="h-5 w-5" />
                      </div>
                      <span className="text-[11px] font-black uppercase tracking-wider text-emerald-700 bg-emerald-100 dark:bg-emerald-900/60 dark:text-emerald-300 px-2 py-0.5 rounded whitespace-nowrap">
                        Standard
                      </span>
                    </div>
                    <h4 className="text-xs font-black text-foreground group-hover:text-emerald-600 transition-colors">
                      {t(lang, "dintake.em_manual", "Manual Entry")}
                    </h4>
                    <p className="text-[11px] text-muted-foreground mt-1 leading-snug">
                      {t(lang, "dintake.em_manual_desc", "Fill the form yourself. Always available.")}
                    </p>
                  </div>
                  <div className="mt-3 pt-2 border-t border-border/40 flex items-center justify-between text-[11px] font-bold text-emerald-600">
                    <span>{t(lang, "common.create", "Create")}</span>
                    <ArrowRight className="h-3.5 w-3.5 group-hover:translate-x-1 transition-transform" />
                  </div>
                </button>

                {/* 2. Scan / Upload Document */}
                <button
                  type="button"
                  onClick={() => {
                    setEntryMethodModalOpen(false);
                    router.push("/dashboard/document-intelligence?module=purchase_booking");
                  }}
                  className="group flex flex-col justify-between p-4 rounded-xl border border-border/80 hover:border-blue-500/70 hover:bg-blue-50/40 dark:hover:bg-blue-950/20 text-left transition-all shadow-xs"
                >
                  <div>
                    <div className="flex items-center justify-between mb-3">
                      <div className="h-9 w-9 rounded-lg bg-blue-600 text-white flex items-center justify-center shadow-sm">
                        <ScanLine className="h-5 w-5" />
                      </div>
                      <span className="text-[11px] font-black uppercase tracking-wider text-blue-700 bg-blue-100 dark:bg-blue-900/60 dark:text-blue-300 px-2 py-0.5 rounded whitespace-nowrap">
                        {t(lang, "dintake.st_ocr", "OCR")}
                      </span>
                    </div>
                    <h4 className="text-xs font-black text-foreground group-hover:text-blue-600 transition-colors">
                      {t(lang, "dintake.em_scan", "Scan / Upload Document")}
                    </h4>
                    <p className="text-[11px] text-muted-foreground mt-1 leading-snug">
                      {t(lang, "dintake.em_scan_desc", "Upload a PDF or photo — local OCR extracts the fields for your review.")}
                    </p>
                  </div>
                  <div className="mt-3 pt-2 border-t border-border/40 flex items-center justify-between text-[11px] font-bold text-blue-600">
                    <span>{t(lang, "common.view", "View")}</span>
                    <ArrowRight className="h-3.5 w-3.5 group-hover:translate-x-1 transition-transform" />
                  </div>
                </button>

                {/* 3. AI Voice Assistant */}
                <button
                  type="button"
                  onClick={() => {
                    setEntryMethodModalOpen(false);
                    handleReset();
                    if (isSuperAdmin) {
                      setShowScopeModal(true);
                      setScopeConfirmed(false);
                    }
                    setTimeout(() => {
                      const voiceBtn = document.querySelector('[data-voice-trigger="true"]') || document.querySelector('button[aria-label*="voice" i]');
                      if (voiceBtn) voiceBtn.click();
                    }, 300);
                  }}
                  className="group flex flex-col justify-between p-4 rounded-xl border border-border/80 hover:border-purple-500/70 hover:bg-purple-50/40 dark:hover:bg-purple-950/20 text-left transition-all shadow-xs"
                >
                  <div>
                    <div className="flex items-center justify-between mb-3">
                      <div className="h-9 w-9 rounded-lg bg-purple-600 text-white flex items-center justify-center shadow-sm">
                        <Mic className="h-5 w-5" />
                      </div>
                      <span className="text-[11px] font-black uppercase tracking-wider text-purple-700 bg-purple-100 dark:bg-purple-900/60 dark:text-purple-300 px-2 py-0.5 rounded whitespace-nowrap">
                        AI
                      </span>
                    </div>
                    <h4 className="text-xs font-black text-foreground group-hover:text-purple-600 transition-colors">
                      {t(lang, "ait.type_voice", "Voice")}
                    </h4>
                    <p className="text-[11px] text-muted-foreground mt-1 leading-snug">
                      Speak vendor names, quantities, rates, and terms to auto-populate the form.
                    </p>
                  </div>
                  <div className="mt-3 pt-2 border-t border-border/40 flex items-center justify-between text-[11px] font-bold text-purple-600">
                    <span>{t(lang, "ait.type_voice", "Voice")}</span>
                    <ArrowRight className="h-3.5 w-3.5 group-hover:translate-x-1 transition-transform" />
                  </div>
                </button>

                {/* 4. Continue Saved Draft */}
                <button
                  type="button"
                  onClick={async () => {
                    setShowSavedDraftsPicker(true);
                    setLoadingSavedDrafts(true);
                    try {
                      const r = await fetch("/api/erp/document-intelligence/drafts?targetModule=purchase_orders&status=prepared");
                      const json = await r.json();
                      setSavedDraftsList(json?.rows || []);
                    } catch (e) {
                      setSavedDraftsList([]);
                    } finally {
                      setLoadingSavedDrafts(false);
                    }
                  }}
                  className="group flex flex-col justify-between p-4 rounded-xl border border-border/80 hover:border-amber-500/70 hover:bg-amber-50/40 dark:hover:bg-amber-950/20 text-left transition-all shadow-xs"
                >
                  <div>
                    <div className="flex items-center justify-between mb-3">
                      <div className="h-9 w-9 rounded-lg bg-amber-500 text-white flex items-center justify-center shadow-sm">
                        <FileClock className="h-5 w-5" />
                      </div>
                      <span className="text-[11px] font-black uppercase tracking-wider text-amber-700 bg-amber-100 dark:bg-amber-900/60 dark:text-amber-300 px-2 py-0.5 rounded whitespace-nowrap">
                        {t(lang, "dintake.st_draft_ready", "Draft Ready")}
                      </span>
                    </div>
                    <h4 className="text-xs font-black text-foreground group-hover:text-amber-600 transition-colors">
                      {t(lang, "dintake.em_draft", "Continue Saved Draft")}
                    </h4>
                    <p className="text-[11px] text-muted-foreground mt-1 leading-snug">
                      {t(lang, "dintake.em_draft_desc", "A reviewed draft prepared by the Document Intake Center pre-fills this form.")}
                    </p>
                  </div>
                  <div className="mt-3 pt-2 border-t border-border/40 flex items-center justify-between text-[11px] font-bold text-amber-600">
                    <span>{t(lang, "common.view", "View")}</span>
                    <ArrowRight className="h-3.5 w-3.5 group-hover:translate-x-1 transition-transform" />
                  </div>
                </button>
              </div>
            </div>
          )}
        </SimpleModal>
      )}

      {isSuperAdmin && showScopeModal && (
        <SimpleModal
          isOpen={true}
          onClose={() => setShowScopeModal(false)}
          title={t(lang, "purchase.working_scope_title", "Super Admin: Select Working Scope")}
          width="sm"
        >
          <div className="space-y-4 p-2">
            <div className="flex items-center gap-2.5 pb-2 border-b border-border/60">
              <div className="h-8 w-8 rounded-lg bg-indigo-500/10 text-indigo-600 dark:bg-indigo-500/20 dark:text-indigo-400 flex items-center justify-center font-bold shrink-0">
                <ShieldCheck className="h-4 w-4" />
              </div>
              <div>
                <span className="text-[11px] font-black tracking-widest uppercase text-indigo-600 dark:text-indigo-400 block leading-tight">{t(lang, "purchase.super_admin_control", "SUPER ADMIN CONTROL")}</span>
                <p className="text-xs text-muted-foreground font-medium">
                  {t(lang, "purchase.working_scope_desc", "Select Country, Main Branch, and City Branch scope.")}
                </p>
              </div>
            </div>

            <div className="space-y-3">
              <div>
                <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground block mb-1">{t(lang, "purchase.f_country", "Country")}</label>
                <select
                  value={form.countryId || ""}
                  onChange={(e) => {
                    const cId = e.target.value;
                    const country = (scopeCountries || []).find(c => c.id === cId);
                    setForm(p => ({
                      ...p,
                      countryId: cId,
                      countryBranchId: "",
                      cityBranchId: "",
                      branchCountry: country?.name || p.branchCountry,
                      purchaseCurrency: country ? (country.currency_code || country.currencyCode || "USD") : p.purchaseCurrency,
                      secondaryCurrency: country ? (country.currency_code || country.currencyCode || "USD") : p.secondaryCurrency,
                      paymentCurrency: country ? (country.currency_code || country.currencyCode || "USD") : p.paymentCurrency
                    }));
                  }}
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-xs font-medium outline-none focus:border-primary focus:ring-1 focus:ring-primary shadow-xs transition"
                >
                  <option value="">{t(lang, "purchase.select_country_ellipsis", "Select Country...")}</option>
                  {(scopeCountries || []).map((c) => (
                    <option key={c.id} value={c.id}>{c.name} ({c.currency_code || c.currencyCode || "USD"})</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground block mb-1">{t(lang, "purchase.f_branch", "Branch")}</label>
                <select
                  value={form.countryBranchId || ""}
                  onChange={(e) => {
                    const bId = e.target.value;
                    const branch = (mainBranches || []).find(b => b.id === bId);
                    setForm(p => ({
                      ...p,
                      countryBranchId: bId,
                      cityBranchId: "",
                      branchName: branch?.name || p.branchName,
                      branchCode: branch?.code || p.branchCode,
                      branchCity: branch?.cityName || branch?.city_name || p.branchCity
                    }));
                  }}
                  disabled={!form.countryId}
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-xs font-medium outline-none focus:border-primary focus:ring-1 focus:ring-primary shadow-xs transition disabled:opacity-50"
                >
                  <option value="">{t(lang, "purchase.select_branch_ellipsis", "Select Branch...")}</option>
                  {(mainBranches || []).map((b) => (
                    <option key={b.id} value={b.id}>{b.name} ({b.code})</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground block mb-1">{t(lang, "branch.city_label", "City Branch")}</label>
                <select
                  value={form.cityBranchId || ""}
                  onChange={(e) => {
                    const cbId = e.target.value;
                    const cb = (cityBranches || []).find(b => b.id === cbId);
                    setForm(p => ({
                      ...p,
                      cityBranchId: cbId,
                      branchName: cb ? (cb.city_name || cb.name) : p.branchName,
                      branchCode: cb ? (cb.code || cb.branch_code) : p.branchCode,
                      branchCity: cb ? (cb.city_name || cb.name) : p.branchCity
                    }));
                  }}
                  disabled={!form.countryBranchId}
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-xs font-medium outline-none focus:border-primary focus:ring-1 focus:ring-primary shadow-xs transition disabled:opacity-50"
                >
                  <option value="">{t(lang, "purchase.select_city_branch_ellipsis", "Select City Branch...")}</option>
                  {(cityBranches || []).map((b) => (
                    <option key={b.id} value={b.id}>{b.city_name || b.name} ({b.code || b.branch_code})</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="pt-3 flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setShowScopeModal(false)}
                className="h-9 text-xs px-4"
              >
                {t(lang, "common.cancel", "Cancel")}
              </Button>
              <Button
                type="button"
                onClick={() => {
                  setScopeConfirmed(true);
                  setShowScopeModal(false);
                }}
                disabled={!form.countryId || !form.countryBranchId}
                className="bg-primary text-primary-foreground font-bold h-9 text-xs px-5 rounded-lg shadow-sm hover:opacity-90 disabled:opacity-50 cursor-pointer"
              >
                {t(lang, "purchase.confirm_scope", "Confirm Scope")} &rarr;
              </Button>
            </div>
          </div>
        </SimpleModal>
      )}
      {false && isTransferred ? (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-5 space-y-4 animate-in fade-in duration-300">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="bg-emerald-600 text-white text-[11px] font-black uppercase px-2 py-0.5 rounded border border-emerald-500/30 whitespace-nowrap">
                  {t(lang, "purchase.posted_voucher_registration", "POSTED VOUCHER REGISTRATION")}
                </span>
                <span className="bg-blue-600 text-white text-[11px] font-black uppercase px-2 py-0.5 rounded whitespace-nowrap">
                  ✓ LEDGER OK
                </span>
              </div>
              <h2 className="text-lg font-black text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                {t(lang, "purchase.voucher_registered_success", "Voucher JV-{no} Successfully Registered").replace("{no}", (transferredData?.purchaseOrderNo || form.purchaseOrderNo).slice(-6))}
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-300 font-medium">
                {t(lang, "purchase.transferred_to_payment_notice", "The purchase booking has been successfully transferred to payment records and logged into the accounts ledger database.")}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                onClick={handleReset}
                className="bg-slate-800 hover:bg-slate-900 text-white font-extrabold text-xs uppercase px-4 py-2.5 rounded-xl shadow-md"
              >
                + {t(lang, "purchase.dd_new_booking", "New Booking")}
              </Button>
              <Button
                type="button"
                onClick={() => {
                  const targetUrl = transferredData?.destinationPath || buildPurchaseBookingTransferUrl(form.paymentType, form.purchaseOrderNo);
                  window.location.href = targetUrl;
                }}
                className="bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs uppercase px-5 py-2.5 rounded-xl shadow-md flex items-center gap-1.5"
              >
                {t(lang, "purchase.proceed_to_payment_records", "Proceed to Payment Records →")}
              </Button>
            </div>
          </div>

          {/* Transferred Audit Summary Badges */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 pt-3 border-t border-emerald-500/20 text-xs">
            <div className="bg-white dark:bg-slate-900 p-2.5 rounded-lg border border-emerald-200 dark:border-emerald-800">
              <span className="block text-[11px] text-slate-500 font-bold uppercase">{t(lang, "purchase.lbl_transfer_date", "Transfer Date")}</span>
              <span className="font-bold text-slate-900 dark:text-slate-100 font-mono">
                {transferredData?.transferDate || form.workflow?.transferredAt?.slice(0, 10) || new Date().toISOString().slice(0, 10)}
              </span>
            </div>
            <div className="bg-white dark:bg-slate-900 p-2.5 rounded-lg border border-emerald-200 dark:border-emerald-800">
              <span className="block text-[11px] text-slate-500 font-bold uppercase">{t(lang, "purchase.lbl_roznamcha_serial", "Roznamcha Serial (Business)")}</span>
              <span className="font-bold text-blue-600 font-mono">
                {transferredData?.roznamchaSerialNo || form.workflow?.roznamchaSerialNo || form.workflow?.superAdminSerialNo || "RS-POSTED"}
              </span>
            </div>
            <div className="bg-white dark:bg-slate-900 p-2.5 rounded-lg border border-emerald-200 dark:border-emerald-800">
              <span className="block text-[11px] text-slate-500 font-bold uppercase">{t(lang, "purchase.lbl_paydid_serial", "Pay-Did / Credit Serial")}</span>
              <span className="font-bold text-emerald-600 font-mono">
                {transferredData?.payDidSerialNo || form.workflow?.payDidSerialNo || "PAY-POSTED"}
              </span>
            </div>
            <div className="bg-white dark:bg-slate-900 p-2.5 rounded-lg border border-emerald-200 dark:border-emerald-800">
              <span className="block text-[11px] text-slate-500 font-bold uppercase">{t(lang, "purchase.lbl_ledger_status", "Ledgers Posting")}</span>
              <span className="inline-flex items-center gap-1 font-bold text-emerald-600">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                {t(lang, "purchase.lbl_ledger_ok", "OK / Posted")}
              </span>
            </div>
          </div>
        </div>
      ) : (
        <div className="w-full">
          {titlePortal && actionsPortal ? (
            <>
              {createPortal(headerTitle, titlePortal)}
              {createPortal(headerActions, actionsPortal)}
            </>
          ) : (
            <div className="pb-2 border-b border-border/60 flex items-center justify-between">
               {headerTitle}
               {headerActions}
            </div>
          )}

          {(urlLoadState === "loading" || urlLoadState === "failed") && (() => {
            const ref = searchParams.get("purchaseOrderNo") || searchParams.get("id") || searchParams.get("purchaseOrderId") || searchParams.get("purchaseId") || searchParams.get("orderId") || "";
            const failed = urlLoadState === "failed";
            return (
              <div data-testid="pbk-url-open" data-state={urlLoadState} className="fixed inset-0 z-[60] flex items-center justify-center bg-white/85 p-4 backdrop-blur-sm dark:bg-slate-950/85">
                <div className="max-h-[calc(100dvh-2rem)] overflow-y-auto w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-5 text-center shadow-xl dark:border-slate-700 dark:bg-slate-900">
                  {failed ? (
                    <X className="mx-auto h-8 w-8 text-rose-600" />
                  ) : (
                    <Loader2 className="mx-auto h-8 w-8 animate-spin text-blue-600" />
                  )}
                  <p className="mt-3 break-words text-sm font-black text-slate-900 dark:text-slate-100">
                    {(failed ? t(lang, "pbk.open_failed", "Booking {no} could not be opened.") : t(lang, "pbk.opening_booking", "Opening Purchase Booking {no}…")).replace("{no}", ref)}
                  </p>
                  {!failed && <p className="mt-1 text-xs font-semibold text-slate-500">{t(lang, "pbk.opening_hint", "Loading the saved booking — please wait, do not fill the form yet.")}</p>}
                  {failed && saveMessage && <p className="mt-1 break-words text-xs font-semibold text-rose-700">{saveMessage}</p>}
                  {failed && (
                    <div className="mt-4 flex flex-wrap justify-center gap-2">
                      <button type="button" onClick={() => { setUrlLoadState("loading"); handleSearchBookingOrder(ref, { fromUrl: true }).then(() => setUrlLoadState(initialUrlLoadDoneRef.current === ref ? "done" : "failed")); }} className="min-h-[44px] rounded-xl bg-blue-600 px-4 text-sm font-black text-white">
                        {t(lang, "pbk.open_retry", "Try again")}
                      </button>
                      <button type="button" onClick={() => { setUrlLoadState("idle"); if (onBackToRegister) onBackToRegister(); else router.push("/dashboard/purchase/new-purchase-booking-order"); }} className="min-h-[44px] rounded-xl border border-slate-300 px-4 text-sm font-black text-slate-800 dark:border-slate-600 dark:text-slate-100">
                        {t(lang, "pbk.open_back", "Back to register")}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })()}

          {/* Title + 5-step navigation (Booking → Goods → Shipping & Payment → Reports → Verify) —
              portaled into the unified top bar when the page provides #pbk-top-steps-slot. */}
          {(() => { const stepsBlock = (
          <div className={stepsPortal ? "flex w-full flex-wrap items-center gap-x-4 gap-y-2 [&>nav]:flex-1" : "mt-2 flex flex-col gap-2"}>
            {!unifiedTop && activeTab !== "reports_tab" && activeTab !== "report" && (
              <h1 data-testid="pbk-title" className="text-base sm:text-lg font-black tracking-tight text-slate-900 dark:text-slate-100">
                {savedOrderNo || form.purchaseOrderNo
                  ? t(lang, "pbk.title_editing", "Editing Purchase Booking Order ({no})").replace("{no}", savedOrderNo || form.purchaseOrderNo)
                  : urlLoadState === "loading" || urlLoadState === "failed"
                    ? t(lang, "pbk.opening_booking", "Opening Purchase Booking {no}…").replace("{no}", searchParams.get("purchaseOrderNo") || "")
                    : t(lang, "pbk.title_new", "New Purchase Booking Order")}
              </h1>
            )}
            <PurchaseBookingStepper
              lang={lang}
              variant={unifiedTop ? "pill" : undefined}
              active={activeTab}
              completed={{
                booking: Boolean(savedOrderId && form.paymentType && form.purchaseAccountNo),
                goods: goodsEntries.length > 0 && Boolean(savedOrderId),
                shipping: Boolean(savedOrderId && form.loadingDate && form.receivedDate),
                reports_tab: Boolean(savedOrderId && (form.remarks || form.loadingReport || form.orderReportRemarks)),
                report: Boolean(isTransferred || loadedBillSerials?.posted),
              }}
              onSelect={(step) => {
                if (step === activeTab) return;
                if (activeTab === "booking" && step !== "booking" && !validateStep1Ownership()) return;
                setActiveTab(step);
              }}
            />
            {stepNotice && ["booking", "goods", "shipping"].includes(activeTab) && (
              <p role="status" data-testid="pbk-save-message" className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">{stepNotice}</p>
            )}
          </div>
          ); return stepsPortal ? createPortal(stepsBlock, stepsPortal) : stepsBlock; })()}

          {/* Save / Next for the current step now stand at the foot of each entry form (owner design, 18 Dec). */}

          {activeTab !== "report" && (
            activeTab === "reports_tab" ? (
              <PurchaseBookingStep4View
                orderId={savedOrderId || null}
                data={stepReportData}
                meta={stepExtendedMeta}
                lang={lang}
                formValues={{
                  loadingReport: form.loadingReport || "",
                  paymentReport: form.paymentReport || "",
                  quantityReport: form.quantityReport || "",
                  remarks: form.remarks || "",
                }}
                brandingScope={stepBrandingScope}
                roznamchaDetails={loadedOrderRecord?.roznamchaDetails || null}
                savedRemarks={(() => {
                  // What the SERVER holds for each report card — a card is "Saved" only when its text matches this.
                  let fd = loadedOrderRecord?.form_data;
                  if (typeof fd === "string") { try { fd = JSON.parse(fd); } catch { fd = null; } }
                  const f = (fd && typeof fd === "object" && fd.form && typeof fd.form === "object") ? fd.form : {};
                  return { loading: String(f.loadingReport || ""), payment: String(f.paymentReport || ""), quantity: String(f.quantityReport || ""), journal: String(f.remarks || "") };
                })()}
                isTransferred={Boolean(isTransferred || loadedBillSerials?.posted)}
                onUpdateFormFields={(patch) => setForm((prev) => ({ ...prev, ...patch }))}
                canEditPosted={canEditPosted}
                onSaveRemark={(kind, value) => patchStepRemarks({ [kind]: value })}
                onSaveAllRemarks={(all) => patchStepRemarks(all)}
                onSaveBooking={() => handleSavePurchaseOrder(false)}
                onConfirmVerify={handleConfirmStepVerification}
                onNext={() => {
                  setActiveTab("report");
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
                onBackToEdit={() => setActiveTab("booking")}
                onBackToRegister={onBackToRegister || (() => setIsFormOpen(false))}
                onSwitchStep={(step) => setActiveTab(step)}
                saving={savingOrder}
              />
            ) : (
                <div className="w-full space-y-4 animate-in fade-in duration-200 mt-3">
                  {/* Saved but not transferred: say why it is not in Loading yet (display only; rules unchanged) */}
                  {(() => {
                    const note = loadingReadinessNote({ saved: Boolean(savedOrderId), posted: isTransferred || Boolean(loadedBillSerials?.posted), paymentTerms: form.paymentType });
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
                  {(isTransferred || loadedBillSerials?.posted) && (
                    <p role="status" data-testid="posted-edit-note" className="rounded-xl border border-sky-300 bg-sky-50 px-4 py-2.5 text-[13px] font-semibold text-sky-950 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-100">
                      {canEditPosted
                        ? t(lang, "pbk.posted_edit_yes", "This bill is already posted. You can correct goods, price, weight, dates and shipping; the reason is asked when you save. Accounts and currency stay as posted.")
                        : t(lang, "pbk.posted_edit_no", "This bill is already posted. Only an admin can correct it.")}
                    </p>
                  )}
                  {(isTransferred || loadedBillSerials?.posted) && canEditPosted && savedOrderId && savedOrderVersion && (loadedOrderRecord?.country_id || form.countryId) && (
                    <div className="flex justify-end">
                      <PostedAccountCorrection lang={lang} orderId={savedOrderId} version={savedOrderVersion}
                        countryId={loadedOrderRecord?.country_id || form.countryId}
                        debitName={[form.purchaseAccountNo, form.purchaseAccountName].filter(Boolean).join(" · ")}
                        creditName={[form.salesAccountNo, form.salesAccountName].filter(Boolean).join(" · ")}
                        onDone={() => setTimeout(() => window.location.reload(), 1800)} />
                    </div>
                  )}
                  {/* ================= MAIN 2-COLUMN WORKSPACE ================= */}
                  <div className="grid w-full min-w-0 items-start gap-2 rounded-xl bg-[#f2f6f7] p-2 dark:bg-slate-950 lg:grid-cols-[minmax(340px,28%)_minmax(0,1fr)]">
                    {/* LEFT COLUMN: Form (Step 1 Booking or Step 2 Goods) */}
                    <div className="min-w-0 w-full space-y-2">
                      {activeTab === "booking" && (
                        <fieldset disabled={isTransferred && !canEditPosted} className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-xs space-y-4 w-full">
                          <div className="space-y-3">
                            <FormPart icon={Users} tone="orange" title={pbkT("part_accounts", "Accounts")} testId="pbk-part-accounts">
                            {/* Purchase Account (DR) */}
                            <div className="relative col-span-2 min-[1800px]:col-span-1" ref={purchaseDropdownRef}>
                              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">{t(lang, "purchase.purchase_account_dr_star", "Purchase Account (DR)*")}</label>
                              <div className="relative flex items-center">
                                <input
                                  type="text"
                                  placeholder={form.purchaseAccountName ? formatAccountDisplayLabel(form.purchaseAccountName, form.purchaseAccountNo, form.purchaseAccountManualReferenceNumber) : t(lang, "purchase.search_code_name_branch", "Search Code, Name, Branch, Manual A/C...")}
                                  value={purchaseDropdownOpen ? purchaseSearch : (form.purchaseAccountName ? formatAccountDisplayLabel(form.purchaseAccountName, form.purchaseAccountNo, form.purchaseAccountManualReferenceNumber) : form.purchaseAccountNo || "")}
                                  onChange={(e) => handleTextChange("purchase", e.target.value)}
                                  onFocus={() => {
                                    setPurchaseDropdownOpen(true);
                                    setPurchasePinDropdownOpen(false);
                                    if (!purchaseSearch && form.purchaseAccountNo) {
                                      setPurchaseSearch(form.purchaseAccountNo);
                                    }
                                  }}
                                  onKeyDown={(e) => {
                                    if (e.key === "Enter") {
                                      e.preventDefault();
                                      handleAccountLookup("purchase");
                                      setPurchaseDropdownOpen(false);
                                    }
                                  }}
                                  onBlur={() => {
                                    if (purchaseSearch && !form.purchaseAccountId) {
                                      handleAccountLookup("purchase");
                                    }
                                  }}
                                  className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg pl-2.5 pr-8 py-1.5 text-slate-900 dark:text-slate-100 font-semibold outline-none focus:border-blue-500 text-xs h-9"
                                />
                                <button
                                  type="button"
                                  disabled={!form.supplierId}
                                  onClick={() => {
                                    setPurchasePinDropdownOpen(prev => !prev);
                                    setPurchaseDropdownOpen(false);
                                  }}
                                  className="absolute right-2 text-slate-400 hover:text-blue-600 transition-colors disabled:opacity-30"
                                >
                                  <Pin className={`h-3.5 w-3.5 ${purchasePinDropdownOpen ? "text-blue-600 rotate-45" : ""}`} />
                                </button>
                              </div>

                              {purchaseDropdownOpen && (
                                <div className="absolute start-0 mt-1.5 w-full min-w-[290px] sm:min-w-[440px] md:min-w-[520px] rounded-2xl bg-white dark:bg-slate-900 border-2 border-blue-500/40 shadow-2xl z-[80] p-2 overflow-hidden backdrop-blur-md">
                                  <div className="flex justify-between items-center px-2.5 py-1.5 bg-blue-50 dark:bg-blue-950/40 rounded-lg mb-1.5 border border-blue-100 dark:border-blue-900">
                                    <span className="text-[11px] font-black uppercase text-blue-600 dark:text-blue-400 tracking-wider">{t(lang, "purchase.select_purchase_account_dr_header", "Select Purchase Account (DR)")}</span>
                                    <span className="text-[11px] font-mono font-bold text-slate-500 bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded whitespace-nowrap">
                                      {t(lang, "purchase.found_count_suffix", "{n} found").replace("{n}", String(dbAccounts.filter(acc => accountMatchesScope(acc) && accountMatchesSearch(acc, purchaseSearch)).length))}
                                    </span>
                                  </div>
                                  <div className="max-h-72 overflow-y-auto space-y-2 pr-1">
                                    {dbAccounts.filter(acc => accountMatchesScope(acc) && accountMatchesSearch(acc, purchaseSearch)).map((acc) => {
                                      const compName = acc.companyName || acc.company_name || (acc.companyId && dbCompanies.find(c => c.id === acc.companyId)?.name) || t(lang, "purchase.card_none_label", "None");
                                      return (
                                        <button
                                          key={acc.accountCode}
                                          type="button"
                                          onClick={() => {
                                            applyAccountMaster("purchase", acc);
                                            setPurchaseDropdownOpen(false);
                                            setPurchaseSearch("");
                                          }}
                                          className="w-full text-left p-3 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-blue-500 hover:bg-blue-50/50 dark:hover:bg-blue-950/30 transition duration-150 group bg-white dark:bg-slate-900 shadow-2xs"
                                        >
                                          <div className="flex flex-wrap justify-between items-start gap-1.5 mb-1.5">
                                            <span className="font-black text-xs text-slate-900 dark:text-slate-100 group-hover:text-blue-600 transition-colors">
                                              {acc.accountName || t(lang, "purchase.wiz_unnamed_account", "Unnamed Account")}
                                            </span>
                                            <div className="flex flex-wrap items-center gap-1">
                                              <span className="font-mono text-[11px] font-black bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300 border border-blue-200 dark:border-blue-800 px-1.5 py-0.5 rounded whitespace-nowrap">
                                                {acc.accountCode}
                                              </span>
                                              {acc.manualReferenceNumber && (
                                                <span className="font-mono text-[11px] font-black bg-purple-50 text-purple-700 dark:bg-purple-950/50 dark:text-purple-300 border border-purple-200 dark:border-purple-800 px-1.5 py-0.5 rounded whitespace-nowrap">
                                                  Ref: {acc.manualReferenceNumber}
                                                </span>
                                              )}
                                            </div>
                                          </div>
                                          <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 text-[11px] text-slate-500 border-t border-slate-100 dark:border-slate-800 pt-1.5">
                                            <div>
                                              <span className="font-bold text-slate-700 dark:text-slate-300">{t(lang, "purchase.branch_colon_label", "Branch:")}</span> {acc.cityBranchName || t(lang, "purchase.card_main_branch_fallback", "Main Branch")}
                                            </div>
                                            <div>
                                              <span className="font-bold text-slate-700 dark:text-slate-300">{t(lang, "purchase.curr_colon", "Curr:")}</span> <span className="font-black text-emerald-600 dark:text-emerald-400">{acc.ledgerCurrency || "USD"}</span>
                                            </div>
                                            {acc.contactPerson ? (
                                              <div>
                                                <span className="font-bold text-slate-700 dark:text-slate-300">{t(lang, "purchase.owner_colon", "Owner:")}</span> <span className="font-bold text-emerald-700 dark:text-emerald-300">👤 {acc.contactPerson}</span>
                                              </div>
                                            ) : (
                                              <div>
                                                <span className="font-bold text-slate-700 dark:text-slate-300">{t(lang, "purchase.card_company_colon", "Company:")}</span> <span className="truncate inline-block max-w-[120px] align-bottom font-medium">{compName}</span>
                                              </div>
                                            )}
                                          </div>
                                        </button>
                                      );
                                    })}
                                  </div>
                                </div>
                              )}
                            </div>

                            {/* Sales Account (CR) */}
                            <div className="relative col-span-2 min-[1800px]:col-span-1" ref={salesDropdownRef}>
                              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">{t(lang, "purchase.sales_account_cr_star", "Sales Account (CR)*")}</label>
                              <div className="relative flex items-center">
                                <input
                                  type="text"
                                  placeholder={form.salesAccountName ? formatAccountDisplayLabel(form.salesAccountName, form.salesAccountNo, form.salesAccountManualReferenceNumber) : t(lang, "purchase.search_code_name_branch", "Search Code, Name, Branch, Manual A/C...")}
                                  value={salesDropdownOpen ? salesSearch : (form.salesAccountName ? formatAccountDisplayLabel(form.salesAccountName, form.salesAccountNo, form.salesAccountManualReferenceNumber) : form.salesAccountNo || "")}
                                  onChange={(e) => handleTextChange("sales", e.target.value)}
                                  onFocus={() => {
                                    setSalesDropdownOpen(true);
                                    setSalesPinDropdownOpen(false);
                                    if (!salesSearch && form.salesAccountNo) {
                                      setSalesSearch(form.salesAccountNo);
                                    }
                                  }}
                                  onKeyDown={(e) => {
                                    if (e.key === "Enter") {
                                      e.preventDefault();
                                      handleAccountLookup("sales");
                                      setSalesDropdownOpen(false);
                                    }
                                  }}
                                  onBlur={() => {
                                    if (salesSearch && !form.salesAccountId) {
                                      handleAccountLookup("sales");
                                    }
                                  }}
                                  className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg pl-2.5 pr-8 py-1.5 text-slate-900 dark:text-slate-100 font-semibold outline-none focus:border-blue-500 text-xs h-9"
                                />
                                <button
                                  type="button"
                                  disabled={!form.customerId}
                                  onClick={() => {
                                    setSalesPinDropdownOpen(prev => !prev);
                                    setSalesDropdownOpen(false);
                                  }}
                                  className="absolute right-2 text-slate-400 hover:text-blue-600 transition-colors disabled:opacity-30"
                                >
                                  <Pin className={`h-3.5 w-3.5 ${salesPinDropdownOpen ? "text-blue-600 rotate-45" : ""}`} />
                                </button>
                              </div>

                              {salesDropdownOpen && (
                                <div className="absolute start-0 mt-1.5 w-full min-w-[290px] sm:min-w-[440px] md:min-w-[520px] rounded-2xl bg-white dark:bg-slate-900 border-2 border-blue-500/40 shadow-2xl z-[80] p-2 overflow-hidden backdrop-blur-md">
                                  <div className="flex justify-between items-center px-2.5 py-1.5 bg-blue-50 dark:bg-blue-950/40 rounded-lg mb-1.5 border border-blue-100 dark:border-blue-900">
                                    <span className="text-[11px] font-black uppercase text-blue-600 dark:text-blue-400 tracking-wider">{t(lang, "purchase.select_sales_account_cr_header", "Select Sales Account (CR)")}</span>
                                    <span className="text-[11px] font-mono font-bold text-slate-500 bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded whitespace-nowrap">
                                      {t(lang, "purchase.found_count_suffix", "{n} found").replace("{n}", String(dbAccounts.filter(acc => accountMatchesScope(acc) && accountMatchesSearch(acc, salesSearch)).length))}
                                    </span>
                                  </div>
                                  <div className="max-h-72 overflow-y-auto space-y-2 pr-1">
                                    {dbAccounts.filter(acc => accountMatchesScope(acc) && accountMatchesSearch(acc, salesSearch)).map((acc) => {
                                      const compName = acc.companyName || acc.company_name || (acc.companyId && dbCompanies.find(c => c.id === acc.companyId)?.name) || t(lang, "purchase.card_none_label", "None");
                                      return (
                                        <button
                                          key={acc.accountCode}
                                          type="button"
                                          onClick={() => {
                                            applyAccountMaster("sales", acc);
                                            setSalesDropdownOpen(false);
                                            setSalesSearch("");
                                          }}
                                          className="w-full text-left p-3 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-blue-500 hover:bg-blue-50/50 dark:hover:bg-blue-950/30 transition duration-150 group bg-white dark:bg-slate-900 shadow-2xs"
                                        >
                                          <div className="flex flex-wrap justify-between items-start gap-1.5 mb-1.5">
                                            <span className="font-black text-xs text-slate-900 dark:text-slate-100 group-hover:text-blue-600 transition-colors">
                                              {acc.accountName || t(lang, "purchase.wiz_unnamed_account", "Unnamed Account")}
                                            </span>
                                            <div className="flex flex-wrap items-center gap-1">
                                              <span className="font-mono text-[11px] font-black bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 px-1.5 py-0.5 rounded whitespace-nowrap">
                                                {acc.accountCode}
                                              </span>
                                              {acc.manualReferenceNumber && (
                                                <span className="font-mono text-[11px] font-black bg-purple-50 text-purple-700 dark:bg-purple-950/50 dark:text-purple-300 border border-purple-200 dark:border-purple-800 px-1.5 py-0.5 rounded whitespace-nowrap">
                                                  Ref: {acc.manualReferenceNumber}
                                                </span>
                                              )}
                                            </div>
                                          </div>
                                          <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 text-[11px] text-slate-500 border-t border-slate-100 dark:border-slate-800 pt-1.5">
                                            <div>
                                              <span className="font-bold text-slate-700 dark:text-slate-300">{t(lang, "purchase.branch_colon_label", "Branch:")}</span> {acc.cityBranchName || t(lang, "purchase.card_main_branch_fallback", "Main Branch")}
                                            </div>
                                            <div>
                                              <span className="font-bold text-slate-700 dark:text-slate-300">{t(lang, "purchase.curr_colon", "Curr:")}</span> <span className="font-black text-emerald-600 dark:text-emerald-400">{acc.ledgerCurrency || "USD"}</span>
                                            </div>
                                            {acc.contactPerson ? (
                                              <div>
                                                <span className="font-bold text-slate-700 dark:text-slate-300">{t(lang, "purchase.owner_colon", "Owner:")}</span> <span className="font-bold text-emerald-700 dark:text-emerald-300">👤 {acc.contactPerson}</span>
                                              </div>
                                            ) : (
                                              <div>
                                                <span className="font-bold text-slate-700 dark:text-slate-300">{t(lang, "purchase.card_company_colon", "Company:")}</span> <span className="truncate inline-block max-w-[120px] align-bottom font-medium">{compName}</span>
                                              </div>
                                            )}
                                          </div>
                                        </button>
                                      );
                                    })}
                                  </div>
                                </div>
                              )}
                            </div>

                            </FormPart>

                            <FormPart icon={FileText} tone="blue" title={pbkT("part_contract", "Contract and payment")} testId="pbk-part-contract">
                            {/* Contract No */}
                            <div>
                              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">{pbkT("contract_no", "Contract No.")} *</label>
                              <input
                                type="text"
                                value={form.purchaseContractNo || ""}
                                onChange={(e) => setValue("purchaseContractNo", e.target.value)}
                                className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-900 dark:text-slate-100 font-mono font-bold outline-none focus:border-blue-500 text-xs h-9"
                              />
                            </div>

                            {/* Contract / Booking Date */}
                            <div>
                              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">{pbkT("contract_date", "Contract Date")} *</label>
                              <input
                                type="date"
                                value={form.purchaseDate || ""}
                                onChange={(e) => setValue("purchaseDate", e.target.value)}
                                className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-900 dark:text-slate-100 font-semibold outline-none focus:border-blue-500 text-xs h-9"
                              />
                            </div>

                            {/* Payment Condition — Step 3 inherits it (read-only there) */}
                            <div>
                              <label className={pbkLabelCls}>{pbkT("payment_condition", "Payment Condition")} *</label>
                              <SearchableSelect
                                value={form.paymentType || ""}
                                onChange={(val) => {
                                  const apply = (v) => setForm((prev) => ({ ...prev, paymentType: v, ...(paymentConditionKind(v) === "credit" ? { advancePercent: 0 } : {}) }));
                                  if (val !== "__ADD_NEW__") return apply(val);
                                  addMasterChoice("payment_condition", paymentConditionMasters, pbkT("new_payment_condition", "New Payment Condition"), apply);
                                }}
                                options={masterChoices(paymentConditionMasters, PAYMENT_TYPES, (c) => paymentConditionLabel(pbkT, c), form.paymentType)}
                                placeholder={t(lang, "common.select", "Select…")}
                                addOptionLabel={pbkT("new_payment_condition", "New Payment Condition")}
                              />
                            </div>

                            {/* Send / Receive Term */}
                            <div>
                              <label className={pbkLabelCls}>{pbkT("send_receive_term", "Send / Receive Term")} *</label>
                              <SearchableSelect
                                value={form.sendReceiveTerm || ""}
                                onChange={(val) => {
                                  if (val !== "__ADD_NEW__") return setValue("sendReceiveTerm", val);
                                  addMasterChoice("send_receive_term", sendReceiveTermMasters, pbkT("new_send_receive_term", "New Send / Receive Term"), (v) => setValue("sendReceiveTerm", v));
                                }}
                                options={masterChoices(sendReceiveTermMasters, SEND_RECEIVE_TERMS, (term) => pbkT(`term_${term}`, term === "send_at_origin" ? "Send at Origin (Send-up)" : "Receive at Destination (Receive-up)"), form.sendReceiveTerm)}
                                placeholder={t(lang, "common.select", "Select…")}
                                addOptionLabel={pbkT("new_send_receive_term", "New Send / Receive Term")}
                              />
                            </div>

                            {/* Payment Country */}
                            <div>
                              <label className={pbkLabelCls}>{pbkT("payment_country", "Payment Country")} *</label>
                              <SearchableSelect
                                value={form.paymentCountry || ""}
                                onChange={(val) => setValue("paymentCountry", val === "__ADD_NEW__" ? "" : val)}
                                options={distinctOptions(masterCountryOptions.map((c) => c.name), [form.paymentCountry]).map((name) => ({ label: name, value: name }))}
                                placeholder={pbkT("select_country", "Select Country")}
                              />
                            </div>

                            {/* Payment Method — a name only (Cash / Bank / Transfer Account), so the other side knows how the money comes. No posting logic. */}
                            <div>
                              <label className={pbkLabelCls}>{pbkT("payment_method", "Payment Method")}</label>
                              <SearchableSelect
                                value={form.paymentMethod || ""}
                                onChange={(val) => {
                                  if (val !== "__ADD_NEW__") return setValue("paymentMethod", val);
                                  addMasterChoice("payment_method", paymentMethodMasters, pbkT("new_payment_method", "New Payment Method"), (v) => setValue("paymentMethod", v));
                                }}
                                options={masterChoices(paymentMethodMasters, PAYMENT_METHODS, (m) => paymentMethodLabel(pbkT, m), form.paymentMethod)}
                                placeholder={t(lang, "common.select", "Select…")}
                                addOptionLabel={pbkT("new_payment_method", "New Payment Method")}
                              />
                            </div>

                            </FormPart>

                            <FormPart icon={Ship} tone="amber" title={pbkT("part_shipping", "Shipping")} testId="pbk-part-shipping">
                            {/* Ship Type + only the fields that belong to it */}
                            <div className="col-span-2">
                              <label className={pbkLabelCls}>{pbkT("ship_type", "Ship Type")} *</label>
                              <ShipTypeField form={form} saved={shipRoutes} lang={lang} testId="pbk-ship-type" className={pbkFieldCls}
                                onPick={(route) => setForm((prev) => {
                                  const patch = routePatch(route);
                                  return { ...prev, ...patch, shipmentType: patch.shippingMode === "By Sea" ? "By Ship" : patch.shippingMode,
                                    ...(route.transit ? {} : { transitCountryId: "", transitCountry: "", transitLocationId: "", transitPort: "", transitExitLocationId: "", transitExitPort: "", transitDate: "" }) };
                                })} />
                            </div>

                            {shipModes.includes("By Sea") && (
                              <div data-testid="pbk-transport-sea" className="col-span-2 flex flex-col sm:grid sm:grid-cols-2 gap-2.5">
                                <div>
                                  <label className={pbkLabelCls}>{pbkT("container_size", "Container Size")} *</label>
                                  <SearchableSelect
                                    value={form.containerSize || ""}
                                    onChange={(val) => {
                                      if (val !== "__ADD_NEW__") return setValue("containerSize", val);
                                      const v = window.prompt(pbkT("new_container_size", "New Container Size"))?.trim();
                                      if (v) {
                                        setValue("containerSize", v.slice(0, 80));
                                        void addOptionMaster("container_size", v.slice(0, 80)).then(() => containerSizeMasters.reload());
                                      }
                                    }}
                                    options={distinctOptions(DEFAULT_CONTAINER_SIZES, containerSizeMasters.options.map((o) => o.name), transportOptions.containerSize, LEGACY_CONTAINER_SIZES, [form.containerSize]).map((v) => ({ label: v, value: v }))}
                                    placeholder={pbkT("select_container_size", "Select Container Size")}
                                    addOptionLabel={pbkT("new_container_size", "New Container Size")}
                                  />
                                </div>
                                <div>
                                  <label className={pbkLabelCls}>{pbkT("container_name", "Container Name")} *</label>
                                  <SearchableSelect
                                    value={form.containerName || ""}
                                    onChange={(val) => {
                                      if (val !== "__ADD_NEW__") return setValue("containerName", val);
                                      const v = window.prompt(pbkT("new_container_name", "New Container Name"))?.trim();
                                      if (v) {
                                        setValue("containerName", v.slice(0, 80));
                                        void addOptionMaster("container_name", v.slice(0, 80)).then(() => containerNameMasters.reload());
                                      }
                                    }}
                                    options={distinctOptions(containerNameMasters.options.map((o) => o.name), transportOptions.containerName, [form.containerName]).map((v) => ({ label: v, value: v }))}
                                    placeholder={pbkT("select_container_name", "Select Container Name")}
                                    addOptionLabel={pbkT("new_container_name", "New Container Name")}
                                  />
                                </div>
                                <div className="col-span-2">
                                  <label className={pbkLabelCls}>{pbkT("container_qty", "Container Qty")} *</label>
                                  <input type="number" min="1" step="1" data-testid="pbk-container-qty"
                                    value={form.containerCount ?? ""}
                                    onChange={(e) => setValue("containerCount", e.target.value === "" ? "" : Math.max(0, Math.floor(Number(e.target.value))))}
                                    className={`${pbkFieldCls} font-mono`} />
                                </div>
                              </div>
                            )}
                            {shipModes.includes("By Road") && (
                              <div data-testid="pbk-transport-road" className="col-span-2 flex flex-col sm:grid sm:grid-cols-2 gap-2.5">
                                <div>
                                  <label className={pbkLabelCls}>{pbkT("truck_name", "Truck Name")} *</label>
                                  <SearchableSelect
                                    value={form.truckName || ""}
                                    onChange={(val) => {
                                      if (val !== "__ADD_NEW__") return setValue("truckName", val);
                                      const v = window.prompt(pbkT("new_truck_name", "New Truck Name"))?.trim();
                                      if (v) {
                                        setValue("truckName", v.slice(0, 80));
                                        void addOptionMaster("truck_name", v.slice(0, 80)).then(() => truckNameMasters.reload());
                                      }
                                    }}
                                    options={distinctOptions(truckNameMasters.options.map((o) => o.name), transportOptions.truckName, [form.truckName]).map((v) => ({ label: v, value: v }))}
                                    placeholder={pbkT("select_truck_name", "Select Truck Name")}
                                    addOptionLabel={pbkT("new_truck_name", "New Truck Name")}
                                  />
                                </div>
                                <div>
                                  <label className={pbkLabelCls}>{pbkT("truck_qty", "Truck Qty")} *</label>
                                  <input type="number" min="1" step="1" data-testid="pbk-truck-qty"
                                    value={form.truckCount ?? ""}
                                    onChange={(e) => setValue("truckCount", e.target.value === "" ? "" : Math.max(0, Math.floor(Number(e.target.value))))}
                                    className={`${pbkFieldCls} font-mono`} />
                                </div>
                              </div>
                            )}
                            {shipModes.includes("By Train") && (
                              <div data-testid="pbk-transport-train" className="col-span-2">
                                <label className={pbkLabelCls}>{pbkT("train_name", "Train Name")} <span className="font-semibold text-slate-400">({pbkT("optional", "optional")})</span></label>
                                <SearchableSelect
                                  value={form.trainName || ""}
                                  onChange={(val) => {
                                    if (val !== "__ADD_NEW__") return setValue("trainName", val);
                                    const v = window.prompt(pbkT("new_train_name", "New Train Name"))?.trim();
                                    if (v) setValue("trainName", v.slice(0, 80));
                                  }}
                                  options={distinctOptions(transportOptions.trainName, [form.trainName]).map((v) => ({ label: v, value: v }))}
                                  placeholder={pbkT("select_train_name", "Select Train Name")}
                                  addOptionLabel={pbkT("new_train_name", "New Train Name")}
                                />
                              </div>
                            )}
                            {shipModes.includes("By Air") && (
                              <div data-testid="pbk-transport-air" className="col-span-2">
                                <label className={pbkLabelCls}>{pbkT("cargo_plane_name", "Cargo Plane Name")} *</label>
                                <SearchableSelect
                                  value={form.cargoPlaneName || ""}
                                  onChange={(val) => {
                                    if (val !== "__ADD_NEW__") return setValue("cargoPlaneName", val);
                                    const v = window.prompt(pbkT("new_cargo_plane_name", "New Cargo Plane Name"))?.trim();
                                    if (v) setValue("cargoPlaneName", v.slice(0, 80));
                                  }}
                                  options={distinctOptions(transportOptions.cargoPlaneName, [form.cargoPlaneName]).map((v) => ({ label: v, value: v }))}
                                  placeholder={pbkT("select_cargo_plane_name", "Select Cargo Plane Name")}
                                  addOptionLabel={pbkT("new_cargo_plane_name", "New Cargo Plane Name")}
                                />
                              </div>
                            )}

                            </FormPart>

                            <FormPart icon={Coins} tone="green" title={pbkT("part_currency", "Currency")} testId="pbk-part-currency">
                            {/* Currency: Purchase Currency × / ÷ Exchange Rate → Final Currency */}
                            <div className="col-span-2 space-y-2.5">
                              <div className="flex flex-col sm:grid sm:grid-cols-2 gap-2.5">
                                <div>
                                  <label className={pbkLabelCls}>{pbkT("purchase_currency", "Purchase Currency")} *</label>
                                  <select
                                    data-testid="pbk-purchase-currency"
                                    value={form.currencyType || ""}
                                    onChange={(e) => { const val = e.target.value; setForm((prev) => ({ ...prev, currencyType: val, purchaseCurrency: val })); }}
                                    className={pbkFieldCls}
                                  >
                                    {distinctOptions(CURRENCY_OPTIONS, [form.currencyType]).map((c) => <option key={c} value={c}>{c}</option>)}
                                  </select>
                                </div>
                                <div>
                                  <label className={pbkLabelCls}>{pbkT("final_currency", "Final Currency")} *</label>
                                  <select
                                    data-testid="pbk-final-currency"
                                    value={form.secondaryCurrency || ""}
                                    onChange={(e) => { const val = e.target.value; setForm((prev) => ({ ...prev, secondaryCurrency: val, paymentCurrency: val })); }}
                                    className={pbkFieldCls}
                                  >
                                    <option value="">{t(lang, "common.select", "Select…")}</option>
                                    {distinctOptions(CURRENCY_OPTIONS, [form.secondaryCurrency]).map((c) => <option key={c} value={c}>{c}</option>)}
                                  </select>
                                </div>
                              </div>
                              <div>
                                <label className={pbkLabelCls}>{pbkT("print_currency", "Print Currency")}</label>
                                <select
                                  data-testid="pbk-print-currency"
                                  value={form.printCurrencyMode === "final" ? "final" : "full"}
                                  onChange={(e) => { const val = e.target.value; setForm((prev) => ({ ...prev, printCurrencyMode: val })); }}
                                  className={pbkFieldCls}
                                >
                                  <option value="full">{pbkT("print_currency_full", "Full (purchase currency + rate + final)")}</option>
                                  <option value="final">{pbkT("print_currency_final", "Final currency only")}</option>
                                </select>
                              </div>
                              <div>
                                <label className={pbkLabelCls}>
                                  {pbkT("exchange_rate", "Exchange Rate")} * <span className="font-mono text-slate-500">({form.currencyType || "—"} → {form.secondaryCurrency || "—"})</span>
                                </label>
                                <div className="flex gap-1.5">
                                  <input
                                    type="text" inputMode="decimal" autoComplete="off" lang="en" dir="ltr" data-testid="pbk-exchange-rate"
                                    value={fxRateText ?? (form.exchangeRate ?? "")}
                                    onChange={(e) => onFxRateType(e.target.value)}
                                    onBlur={() => setFxRateText(null)}
                                    className={`${pbkFieldCls} font-mono`}
                                  />
                                  <div role="radiogroup" aria-label={pbkT("fx_method", "Multiply / Divide")} className="flex shrink-0 gap-1">
                                    {[["*", pbkT("fx_multiply", "Multiply"), "×"], ["/", pbkT("fx_divide", "Divide"), "÷"]].map(([op, label, sym]) => (
                                      <button key={op} type="button" role="radio" aria-checked={(form.operator || "*") === op} data-testid={`pbk-fx-${op === "*" ? "multiply" : "divide"}`}
                                        onClick={() => setValue("operator", op)}
                                        className={`h-9 rounded-lg border px-2 text-[11px] font-black ${(form.operator || "*") === op ? "border-blue-600 bg-blue-600 text-white" : "border-slate-300 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"}`}>
                                        {sym} {label}
                                      </button>
                                    ))}
                                  </div>
                                </div>
                              </div>
                            </div>

                            </FormPart>

                          </div>
                        </fieldset>
                      )}

                      {activeTab === "booking" && (
                        <BkStepFooter lang={lang} saving={stepSaving}
                          
                          onSave={isTransferred && !canEditPosted ? undefined : () => handleStepSave("booking")}
                          onNext={handleStepNext}
                          saveLabel={stepSaving ? pbkT("saving", "Saving…") : ((isTransferred || loadedBillSerials?.posted) && canEditPosted ? pbkT("update", "Update") : pbkT("save", "Save"))}
                          saveTestId="pbk-step1-save" nextTestId="pbk-step1-next" />
                      )}

                      {activeTab === "goods" && (
                        <fieldset disabled={isTransferred && !canEditPosted} className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-xs space-y-4 w-full animate-in fade-in duration-200">
                          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2.5">
                            <h3 className="text-xs font-black uppercase tracking-wider text-slate-900 dark:text-slate-100 flex items-center gap-2">
                              <Package className="h-4 w-4 text-blue-600" />
                              {t(lang, "purchase.goods_entry_title", "GOODS ENTRY")}
                            </h3>
                            <button
                              type="button"
                              onClick={() => setActiveTab("booking")}
                              className="text-[11px] font-bold text-slate-500 hover:text-slate-800 underline"
                            >
                              {t(lang, "purchase.back_to_booking", "← Back to Booking")}
                            </button>
                          </div>

                          <div className="space-y-3">
                            <BkFormPart n={1} title={pbkT("part_goods", "Goods")} testId="pbk-part-goods">
                            {/* Origin Country */}
                            <div>
                              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">{pbkT("origin_country", "Origin Country")} *</label>
                              <select
                                data-testid="pbk-origin"
                                value={form.origin || ""}
                                onChange={(e) => {
                                  if (e.target.value === "__ADD_NEW_COUNTRY__") { setNewCountryError(""); setNewCountryForm({ name: "" }); setNewCountryModal(true); return; }
                                  setValue("origin", e.target.value);
                                }}
                                className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-900 dark:text-slate-100 outline-none focus:border-blue-500 text-xs h-9 font-semibold"
                              >
                                <option value="">{t(lang, "purchase.select_origin", "Select Origin")}</option>
                                {distinctOptions(masterCountryOptions.map((c) => c.name), [form.origin]).map((c) => (
                                  <option key={c} value={c}>{c}</option>
                                ))}
                                <option value="__ADD_NEW_COUNTRY__">+ {t(lang, "purchase.add_new_country_label", "Add New Country")}</option>
                              </select>
                            </div>

                            {/* Goods Name */}
                            <div className="relative">
                              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">{t(lang, "purchase.goods_name_star", "Goods Name*")}</label>
                              <SearchableSelect
                                value={form.goodsName || ""}
                                onChange={(val) => {
                                  if (val === "__ADD_NEW__") {
                                    setNewGoodForm({ goodsName: "", chsCode: "", size: "", brand: "", originCountryId: "" });
                                    setNewGoodError("");
                                    setNewGoodModal(true);
                                  } else {
                                    setValue("goodsName", val);
                                    const foundGood = dbGoods.find(g => (g.goods_name || g.goodsName) === val);
                                    if (foundGood) {
                                      const hs = foundGood.chs_code || foundGood.chsCode || "";
                                      const firstVar = foundGood.variations?.[0] || {};
                                      const br = firstVar.brand || foundGood.brand || "";
                                      const sz = firstVar.size || foundGood.size || "";
                                      const originId = foundGood.origin_country_id || foundGood.originCountryId;
                                      const originCountryObj = originId ? (allCountries.find(c => c.id === originId) || countries.find(c => c.id === originId) || transitCountryOptions.find(c => c.id === originId)) : null;
                                      const cName = originCountryObj?.name || foundGood.origin || "";

                                      setForm(prev => ({
                                        ...prev,
                                        goodsName: val,
                                        hsCode: hs || prev.hsCode,
                                        brand: br || prev.brand,
                                        size: sz || prev.size,
                                        origin: cName || prev.origin
                                      }));
                                    }
                                  }
                                }}
                                options={dbGoods.map(g => ({ label: g.goods_name || g.goodsName, value: g.goods_name || g.goodsName }))}
                                placeholder={t(lang, "purchase.select_goods_name", "Select Goods")}
                                addOptionLabel={t(lang, "purchase.add_new_goods_item", "Add New Good")}
                              />
                            </div>

                            {/* HS Code & Allot Name / ID */}
                            <div className="flex flex-col sm:grid sm:grid-cols-2 gap-2.5">
                              <div>
                                <div className="flex items-center justify-between mb-1">
                                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300">{t(lang, "purchase.th_hs_code", "HS Code")}</label>
                                  {form.goodsName && (() => {
                                    const selectedGood = dbGoods.find(g => (g.goods_name || g.goodsName || "").trim().toUpperCase() === form.goodsName.trim().toUpperCase());
                                    if (selectedGood && (selectedGood.chs_code || selectedGood.chsCode || "") !== (form.hsCode || "")) {
                                      return (
                                        <button
                                          type="button"
                                          onClick={handleUpdateHsCode}
                                          className="text-[11px] font-bold text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/50 px-1 py-0.5 rounded border border-blue-200 dark:border-blue-800 hover:bg-blue-100 whitespace-nowrap"
                                        >
                                          {t(lang, "purchase.save_short", "Save")}
                                        </button>
                                      );
                                    }
                                    return null;
                                  })()}
                                </div>
                                <input
                                  type="text"
                                  value={form.hsCode || ""}
                                  onChange={(e) => setValue("hsCode", e.target.value)}
                                  className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-900 dark:text-slate-100 outline-none focus:border-blue-500 text-xs h-9 font-mono"
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">{t(lang, "purchase.allot_name_id", "Allot Name / ID")}</label>
                                <input
                                  type="text"
                                  value={form.allotName || ""}
                                  onChange={(e) => setValue("allotName", e.target.value)}
                                  className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-900 dark:text-slate-100 outline-none focus:border-blue-500 text-xs h-9"
                                />
                              </div>
                            </div>

                            </BkFormPart>

                            <BkFormPart n={2} title={pbkT("part_brand_quality", "Brand & Quality")} testId="pbk-part-brand">
                            {/* Brand & Size */}
                            <div className="flex flex-col sm:grid sm:grid-cols-2 gap-2.5">
                              <div>
                                <div className="flex items-center justify-between mb-1">
                                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300">{t(lang, "purchase.brand_label", "Brand")}</label>
                                  {form.goodsName && form.brand && (() => {
                                    const selGood = dbGoods.find(g => (g.goods_name || g.goodsName || "").trim().toUpperCase() === (form.goodsName || "").trim().toUpperCase());
                                    const masterBrands = selGood?.master_brands || (selGood?.variations || []).map(v => v.brand).filter(Boolean);
                                    if (selGood && !masterBrands.includes(form.brand)) {
                                      return (
                                        <button
                                          type="button"
                                          onClick={() => handleSaveParamToMaster("brand", form.brand)}
                                          className="text-[11px] font-bold text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/50 px-1 py-0.5 rounded border border-blue-200 dark:border-blue-800 hover:bg-blue-100 whitespace-nowrap"
                                        >
                                          {t(lang, "purchase.save_short", "Save")}
                                        </button>
                                      );
                                    }
                                    return null;
                                  })()}
                                </div>
                                <SearchableSelect
                                  value={form.brand || ""}
                                  onChange={(val) => {
                                    if (val === "__ADD_NEW__") {
                                      openParamDialog("brand");
                                    } else {
                                      setValue("brand", val);
                                    }
                                  }}
                                  options={(() => {
                                    const selGood = dbGoods.find(g => (g.goods_name || g.goodsName || "").trim().toUpperCase() === (form.goodsName || "").trim().toUpperCase());
                                    // The selected goods' own brands (Goods Management); every goods' brands only when none is selected.
                                    const own = goodsParamValues(selGood, "brand");
                                    const brands = Array.from(new Set([
                                      ...(selGood ? own : dbGoods.flatMap(g => goodsParamValues(g, "brand"))),
                                      form.brand
                                    ].filter(Boolean))).sort();
                                    return brands.map(b => ({ label: b, value: b }));
                                  })()}
                                  placeholder={t(lang, "purchase.select_brand", "Select Brand")}
                                  addOptionLabel={t(lang, "purchase.add_new_brand", "Add New Brand")}
                                />
                              </div>
                              <div>
                                <div className="flex items-center justify-between mb-1">
                                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300">{t(lang, "purchase.size_label", "Size")}</label>
                                  {form.goodsName && form.size && (() => {
                                    const selGood = dbGoods.find(g => (g.goods_name || g.goodsName || "").trim().toUpperCase() === (form.goodsName || "").trim().toUpperCase());
                                    const masterSizes = selGood?.master_sizes || (selGood?.variations || []).map(v => v.size).filter(Boolean);
                                    if (selGood && !masterSizes.includes(form.size)) {
                                      return (
                                        <button
                                          type="button"
                                          onClick={() => handleSaveParamToMaster("size", form.size)}
                                          className="text-[11px] font-bold text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/50 px-1 py-0.5 rounded border border-blue-200 dark:border-blue-800 hover:bg-blue-100 whitespace-nowrap"
                                        >
                                          {t(lang, "purchase.save_short", "Save")}
                                        </button>
                                      );
                                    }
                                    return null;
                                  })()}
                                </div>
                                <SearchableSelect
                                  value={form.size || ""}
                                  onChange={(val) => {
                                    if (val === "__ADD_NEW__") {
                                      openParamDialog("size");
                                    } else {
                                      setValue("size", val);
                                    }
                                  }}
                                  options={(() => {
                                    const selGood = dbGoods.find(g => (g.goods_name || g.goodsName || "").trim().toUpperCase() === (form.goodsName || "").trim().toUpperCase());
                                    const sizes = Array.from(new Set([
                                      ...(selGood ? goodsParamValues(selGood, "size") : dbGoods.flatMap(g => goodsParamValues(g, "size"))),
                                      form.size
                                    ].filter(Boolean))).sort();
                                    return sizes.map(s => ({ label: s, value: s }));
                                  })()}
                                  placeholder={t(lang, "purchase.select_size", "Select Size")}
                                  addOptionLabel={t(lang, "purchase.add_new_size", "Add New Size")}
                                />
                              </div>
                            </div>

                            {/* Variety & Quality / Extra Details */}
                            <div className="flex flex-col sm:grid sm:grid-cols-2 gap-2.5">
                              <div>
                                <div className="flex items-center justify-between mb-1">
                                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300">{t(lang, "purchase.variety_label", "Variety")}</label>
                                  {form.goodsName && form.variety && (() => {
                                    const selGood = dbGoods.find(g => (g.goods_name || g.goodsName || "").trim().toUpperCase() === (form.goodsName || "").trim().toUpperCase());
                                    const masterVars = selGood?.master_varieties || [];
                                    if (selGood && !masterVars.includes(form.variety)) {
                                      return (
                                        <button
                                          type="button"
                                          onClick={() => handleSaveParamToMaster("variety", form.variety)}
                                          className="text-[11px] font-bold text-amber-600 bg-amber-50 px-1 py-0.5 rounded border border-amber-200 hover:bg-amber-100 whitespace-nowrap"
                                        >
                                          {t(lang, "purchase.save_short", "Save")}
                                        </button>
                                      );
                                    }
                                    return null;
                                  })()}
                                </div>
                                <SearchableSelect
                                  value={form.variety || ""}
                                  onChange={(val) => {
                                    if (val === "__ADD_NEW__") {
                                      openParamDialog("variety");
                                    } else {
                                      setValue("variety", val);
                                    }
                                  }}
                                  options={(() => {
                                    const selGood = dbGoods.find(g => (g.goods_name || g.goodsName || "").trim().toUpperCase() === (form.goodsName || "").trim().toUpperCase());
                                    const varieties = Array.from(new Set([
                                      ...(selGood ? goodsParamValues(selGood, "variety") : dbGoods.flatMap(g => goodsParamValues(g, "variety"))),
                                      form.variety
                                    ].filter(Boolean))).sort();
                                    return varieties.map(v => ({ label: v, value: v }));
                                  })()}
                                  placeholder={t(lang, "purchase.select_variety", "Select Variety")}
                                  addOptionLabel={t(lang, "purchase.add_new_variety", "Add New Variety")}
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">{t(lang, "purchase.extra_details_label", "Quality / Extra Details")}</label>
                                <SearchableSelect
                                  value={form.extraDetails || ""}
                                  onChange={(val) => {
                                    if (val !== "__ADD_NEW__") return setValue("extraDetails", val);
                                    addMasterChoice("quality_detail", qualityDetailMasters, t(lang, "purchase.new_quality_detail", "New Quality / Extra Detail"), (v) => setValue("extraDetails", v));
                                  }}
                                  options={masterChoices(qualityDetailMasters, [], (c) => c, form.extraDetails)}
                                  placeholder={t(lang, "purchase.extra_details_placeholder", "e.g. Soft Shell / Light Color")}
                                  addOptionLabel={t(lang, "purchase.new_quality_detail", "New Quality / Extra Detail")}
                                />
                              </div>
                            </div>

                            </BkFormPart>

                            <BkFormPart n={3} title={pbkT("part_qty_weight", "Quantity & Weight")} testId="pbk-part-qty">
                            {/* Qty Name & Quantity No */}
                            <div className="flex flex-col sm:grid sm:grid-cols-2 gap-2.5">
                              <div>
                                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">{pbkT("qty_name", "Quantity Name")} *</label>
                                <SearchableSelect
                                  value={form.qtyName || "BAGS"}
                                  onChange={(val) => {
                                    if (val === "__ADD_NEW__") {
                                      const newQty = window.prompt(t(lang, "purchase.enter_new_qty_name_prompt", "Enter New Qty Name:"));
                                      if (newQty && newQty.trim()) {
                                        setValue("qtyName", newQty.trim());
                                        setCustomQtyNames(prev => [...prev, newQty.trim()]);
                                        void addOptionMaster("quantity_name", newQty.trim()).then(() => qtyMasters.reload());
                                      }
                                    } else {
                                      setValue("qtyName", val);
                                    }
                                  }}
                                  options={Array.from(new Set([...qtyMasters.options.map((o) => o.code), ...customQtyNames, form.qtyName])).filter(Boolean).map(q => ({ label: translateOptionLabel(lang, q), value: q }))}
                                  placeholder={t(lang, "purchase.select_qty_name", "Select Qty Name")}
                                  addOptionLabel={t(lang, "purchase.add_new_qty_name", "Add New Qty Name")}
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">{pbkT("qty_no", "Quantity No.")} *</label>
                                <input
                                  type="number"
                                  value={form.qtyNo || ""}
                                  onChange={(e) => {
                                    const val = Number(e.target.value);
                                    setValue("qtyNo", val);
                                    setValue("manualTotalAmount", "");
                                    setValue("manualFinalAmount", "");
                                    const qtyKgs = Number(form.qtyKgs || 0);
                                    const emptyKgs = Number(form.emptyKgs || 0);
                                    setValue("netWeight", val * qtyKgs - val * emptyKgs);
                                  }}
                                  className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-900 dark:text-slate-100 font-mono font-bold outline-none focus:border-blue-500 text-xs h-9"
                                  placeholder="100"
                                />
                              </div>
                            </div>

                            {/* 1 Qty KGS & 1 Empty KGS */}
                            <div className="flex flex-col sm:grid sm:grid-cols-2 gap-2.5">
                              <div>
                                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">{pbkT("qty_kgs", "Weight per Quantity (KG)")}</label>
                                <input
                                  type="number"
                                  value={form.qtyKgs || ""}
                                  onChange={(e) => {
                                    const val = Number(e.target.value);
                                    setValue("qtyKgs", val);
                                    setValue("manualTotalAmount", "");
                                    setValue("manualFinalAmount", "");
                                    const qtyNo = Number(form.qtyNo || 0);
                                    const emptyKgs = Number(form.emptyKgs || 0);
                                    setValue("netWeight", qtyNo * val - qtyNo * emptyKgs);
                                  }}
                                  className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-900 dark:text-slate-100 font-mono font-bold outline-none focus:border-blue-500 text-xs h-9"
                                  placeholder="50"
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">{pbkT("empty_kgs", "Empty / Bardana Weight per Qty (KG)")}</label>
                                <input
                                  type="number"
                                  value={form.emptyKgs || ""}
                                  onChange={(e) => {
                                    const val = Number(e.target.value);
                                    setValue("emptyKgs", val);
                                    setValue("manualTotalAmount", "");
                                    setValue("manualFinalAmount", "");
                                    const qtyNo = Number(form.qtyNo || 0);
                                    const qtyKgs = Number(form.qtyKgs || 0);
                                    setValue("netWeight", qtyNo * qtyKgs - qtyNo * val);
                                  }}
                                  className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-900 dark:text-slate-100 font-mono font-bold outline-none focus:border-blue-500 text-xs h-9"
                                  placeholder="0.1"
                                />
                              </div>
                            </div>

                            </BkFormPart>

                            <BkFormPart n={4} title={pbkT("part_price", "Price")} testId="pbk-part-price">
                            {/* Divide Type & Divide Weight / Value */}
                            <div className="flex flex-col sm:grid sm:grid-cols-2 gap-2.5">
                              <div>
                                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">{t(lang, "purchase.divide_type", "Divide Type")}</label>
                                <select
                                  data-testid="pbk-divide-type"
                                  value={String(form.divideType || "D/KGs").startsWith(DIVIDE_CUSTOM_PREFIX) && !divideMasters.options.some((o) => o.code === form.divideType) ? "D/NEW" : (form.divideType || "D/KGs")}
                                  onChange={(e) => {
                                    const v = e.target.value;
                                    const kg = (divideMasters.options.find((u) => u.code === v) || {}).kgPerUnit;
                                    setValue("divideType", v === "D/NEW" ? DIVIDE_CUSTOM_PREFIX : v);
                                    if (v === "D/Pack") setValue("divideWeight", Number(form.qtyKgs) > 0 ? Number(form.qtyKgs) : 1);
                                    else if (kg) setValue("divideWeight", kg);
                                    setValue("manualTotalAmount", "");
                                    setValue("manualFinalAmount", "");
                                  }}
                                  className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-900 dark:text-slate-100 font-semibold outline-none focus:border-blue-500 text-xs h-9"
                                >
                                  {divideMasters.options.map((o) => (
                                    <option key={o.code} value={o.code}>
                                      {o.code === "D/KGs" ? t(lang, "purchase.opt_divide_per_kg", "Divide / Kg")
                                        : o.code === "D/LBs" ? t(lang, "purchase.opt_divide_per_lb", "Divide / Lb")
                                        : o.code === "D/Maund" ? t(lang, "purchase.opt_divide_per_maund", "Divide / Maund (40 kg)")
                                        : o.code === "D/Ton" ? t(lang, "purchase.opt_divide_per_ton", "Divide / Ton")
                                        : o.code === "D/Pack" ? t(lang, "purchase.opt_divide_per_pack", "Divide / {unit}").replace("{unit}", String(form.qtyName || "").trim() || "Pack")
                                        : `${t(lang, "purchase.opt_divide_prefix", "Divide /")} ${o.name}`}
                                    </option>
                                  ))}
                                  <option value="D/NEW">{t(lang, "purchase.opt_divide_new", "+ New unit")}</option>
                                </select>
                                {String(form.divideType || "").startsWith(DIVIDE_CUSTOM_PREFIX) && !divideMasters.options.some((o) => o.code === form.divideType) && (
                                  <input
                                    data-testid="pbk-divide-new-name"
                                    type="text"
                                    value={String(form.divideType).slice(DIVIDE_CUSTOM_PREFIX.length)}
                                    onChange={(e) => setValue("divideType", DIVIDE_CUSTOM_PREFIX + e.target.value)}
                                    onBlur={(e) => {
                                      const nm = e.target.value.trim();
                                      if (nm) void addOptionMaster("divide_type", nm, Number(form.divideWeight) > 0 ? Number(form.divideWeight) : null, DIVIDE_CUSTOM_PREFIX + nm).then(() => divideMasters.reload());
                                    }}
                                    placeholder={t(lang, "purchase.divide_unit_name", "Unit name")}
                                    className="mt-1.5 w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-900 dark:text-slate-100 font-semibold outline-none focus:border-blue-500 text-xs h-9"
                                  />
                                )}
                              </div>
                              <div>
                                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">{t(lang, "purchase.divide_weight_value", "Divide Weight / Value")}</label>
                                <input
                                  type="number"
                                  value={form.divideWeight || 1}
                                  onChange={(e) => {
                                    setValue("divideWeight", Number(e.target.value));
                                    setValue("manualTotalAmount", "");
                                    setValue("manualFinalAmount", "");
                                  }}
                                  className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-900 dark:text-slate-100 font-mono font-bold outline-none focus:border-blue-500 text-xs h-9"
                                />
                              </div>
                            </div>

                            {/* Price Type & Price Rate */}
                            <div className="flex flex-col sm:grid sm:grid-cols-2 gap-2.5">
                              <div>
                                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">{t(lang, "purchase.price_type", "Price Type")}</label>
                                <SearchableSelect
                                  value={form.priceType || "P/KGs"}
                                  onChange={(val) => {
                                    if (val !== "__ADD_NEW__") return setValue("priceType", val);
                                    addMasterChoice("price_type", priceMasters, pbkT("new_price_type", "New Price Type"), (v) => setValue("priceType", v));
                                  }}
                                  options={Array.from(new Set([...priceMasters.options.map((o) => o.code), ...PRICE_TYPES])).map((pt) => {
                                    const m = priceMasters.options.find((o) => o.code === pt);
                                    const builtIn = PRICE_TYPES.includes(pt);
                                    return { value: pt, label: builtIn || !m ? priceTypeLabel(pbkT, pt, translateOptionLabel(lang, form.qtyName || "")) : m.name };
                                  })}
                                  placeholder={t(lang, "common.select", "Select…")}
                                  addOptionLabel={pbkT("new_price_type", "New Price Type")}
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                                  {pbkT("price_rate", "Price Rate")} ({form.currencyType || "—"}{(form.priceType || "P/KGs") === "P/KGs" ? ` ${t(lang, "purchase.rate_per_unit", "per {unit}").replace("{unit}", divideUnitLabel((k, d) => t(lang, k, d), form, divideMasters.options))}` : ""}) *
                                </label>
                                <input
                                  type="number"
                                  value={form.coursePrice || ""}
                                  onChange={(e) => {
                                    setValue("coursePrice", Number(e.target.value));
                                    setValue("manualTotalAmount", "");
                                    setValue("manualFinalAmount", "");
                                  }}
                                  className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-900 dark:text-slate-100 font-mono font-bold outline-none focus:border-blue-500 text-xs h-9"
                                  placeholder="12.5"
                                />
                              </div>
                            </div>

                            {/* Quality Report Reference */}
                            <div>
                              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">{t(lang, "purchase.quality_report_reference", "Quality Report Reference")}</label>
                              <input
                                type="text"
                                value={form.qualityReport || ""}
                                onChange={(e) => setValue("qualityReport", e.target.value)}
                                className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-900 dark:text-slate-100 outline-none focus:border-blue-500 text-xs h-9"
                                placeholder={t(lang, "purchase.quality_passed_placeholder", "Passed")}
                              />
                            </div>

                            </BkFormPart>

                            {/* Automatic calculation for the item in the form (read-only) */}
                            <div data-testid="pbk-line-preview" className="grid grid-cols-2 sm:grid-cols-4 gap-1 rounded-xl border border-emerald-200 bg-emerald-50/50 p-2 text-center text-[11px] dark:border-emerald-900/50 dark:bg-emerald-950/20">
                              {[
                                [pbkT("col_gw", "G.W"), currentLineCalc.grossWeight.toLocaleString("en-US", { maximumFractionDigits: 2 })],
                                [pbkT("col_nw", "N.W"), currentLineCalc.netWeight.toLocaleString("en-US", { maximumFractionDigits: 2 })],
                                [t(lang, "purchase.total_in_unit", "Total {unit}").replace("{unit}", divideUnitLabel((k, d) => t(lang, k, d), form, divideMasters.options)), (currentLineCalc.netWeight / (Number(form.divideWeight) > 0 ? Number(form.divideWeight) : 1)).toLocaleString("en-US", { maximumFractionDigits: 3 })],
                                [`${pbkT("col_purchase_amount", "Purchase Amount")}`, `${currentLineCalc.totalAmount.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`],
                              ].map(([label, value]) => (
                                <div key={label} className="min-w-0">
                                  <div className="break-words font-semibold text-slate-500">{label}</div>
                                  <div className="break-words font-mono font-black text-slate-900 dark:text-slate-100">{value}</div>
                                </div>
                              ))}
                            </div>

                            <div className="pt-1 grid grid-cols-2 gap-2">
                              {editingGoodsIndex !== null ? (
                                <button type="button" data-testid="pbk-cancel-edit" onClick={handleCancelEditGoodsEntry}
                                  className="h-10 rounded-xl border border-slate-300 bg-white text-slate-700 font-bold text-xs hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
                                  {t(lang, "common.cancel", "Cancel")}
                                </button>
                              ) : (
                                <button type="button" data-testid="pbk-add-item" onClick={() => { if (commitPendingGoods()) setStepNotice(pbkT("item_added", "Item added to the list.")); }}
                                  className="h-10 rounded-xl border border-blue-300 bg-white text-blue-700 font-black text-[11px] hover:bg-blue-50 flex items-center justify-center gap-1 dark:border-blue-800 dark:bg-slate-900 dark:text-blue-300">
                                  <span aria-hidden="true">⊕</span> {pbkT("add_item", "Add Item to List")}
                                </button>
                              )}
                              <button type="button" data-testid="pbk-save-item" disabled={stepSaving} onClick={() => handleStepSave("goods")}
                                className="h-10 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-black text-[11px] flex items-center justify-center gap-1 shadow-sm disabled:opacity-60">
                                <Save className="h-3.5 w-3.5" /> {editingGoodsIndex !== null ? pbkT("update_item", "Update Item") : pbkT("save_item", "Save Item")}
                              </button>
                            </div>
                          </div>
                        </fieldset>
                      )}

                      {activeTab === "goods" && (
                        <BkStepFooter lang={lang} saving={stepSaving}
                          onBack={() => setActiveTab("booking")}
                          onSave={isTransferred && !canEditPosted ? undefined : () => handleStepSave("goods")}
                          onNext={handleStepNext}
                          saveLabel={stepSaving ? pbkT("saving", "Saving…") : pbkT("save", "Save")}
                          saveTestId="pbk-step2-save" nextTestId="pbk-step2-next" />
                      )}

                      {/* STEP 3: SHIPPING, LOCATION & PAYMENT TERMS */}
                      {activeTab === "shipping" && (
                        <fieldset disabled={isTransferred && !canEditPosted} className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-xs space-y-4 w-full animate-in fade-in duration-200">
                          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2.5">
                            <h3 className="text-xs font-black uppercase tracking-wider text-slate-900 dark:text-slate-100 flex items-center gap-2">
                              <Ship className="h-4 w-4 text-blue-600" />
                              {t(lang, "purchase.shipping_payment_title", "Shipping & Payment Details")}
                            </h3>
                            <button
                              type="button"
                              onClick={() => setActiveTab("goods")}
                              className="text-[11px] font-bold text-slate-500 hover:text-slate-800 underline"
                            >
                              {t(lang, "purchase.back_to_goods_arrow", "← Back to Goods")}
                            </button>
                          </div>

                          <div className="space-y-3">
                            {/* A. PAYMENT TERMS — condition comes from Step 1 (read-only here) */}
                            {(() => {
                              const kind = paymentConditionKind(form.paymentType);
                              const adv = advanceSplit(stepTotals, form.advancePercent);
                              const pc = form.currencyType || "";
                              const fc = form.secondaryCurrency || "";
                              const fmt = (n) => Number(n || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
                              const dateField = (key, label, testId) => (
                                <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] items-center gap-2">
                                  <label htmlFor={`pbk-${key}`} className="text-[11px] font-bold text-slate-700 dark:text-slate-300">{label} *</label>
                                  <input id={`pbk-${key}`} type="date" data-testid={testId} value={form[key] || ""} onChange={(e) => setValue(key, e.target.value)} className={pbkFieldCls} />
                                </div>
                              );
                              return (
                                <section data-testid="pbk-payment-terms" className="rounded-xl border border-blue-200 bg-blue-50/40 p-3 space-y-2.5 dark:border-blue-900/50 dark:bg-blue-950/10">
                                  <h4 className="flex items-center gap-2 text-[11px] font-black uppercase tracking-wider text-blue-800 dark:text-blue-200">
                                    <CreditCard className="h-4 w-4" /> {pbkT("payment_terms", "Payment Terms")}
                                  </h4>
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-xs font-black text-slate-800 dark:text-slate-100">{pbkT("payment_condition", "Payment Condition")}</span>
                                    <span data-testid="pbk-step3-condition" className="rounded-lg border border-blue-200 bg-blue-100 px-3 py-1 text-sm font-black text-blue-900 dark:border-blue-800 dark:bg-blue-900/40 dark:text-blue-100">
                                      {paymentConditionLabel(pbkT, form.paymentType)}
                                    </span>
                                  </div>
                                  {kind === "none" && (
                                    <p className="text-[11px] font-semibold text-amber-700">{pbkT("condition_missing", "Select the Payment Condition in Step 1 — Booking.")}</p>
                                  )}
                                  {kind === "advance" && (
                                    <div data-testid="pbk-terms-advance" className="space-y-2">
                                      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] items-center gap-2">
                                        <label htmlFor="pbk-advancePercent" className="text-[11px] font-bold text-slate-700 dark:text-slate-300">{pbkT("advance_percent", "Advance %")} *</label>
                                        <input id="pbk-advancePercent" type="number" min="0" max="100" step="any" data-testid="pbk-advance-percent"
                                          value={form.advancePercent ?? ""}
                                          onChange={(e) => setValue("advancePercent", e.target.value === "" ? null : Math.min(100, Math.max(0, Number(e.target.value))))}
                                          className={`${pbkFieldCls} font-mono`} />
                                      </div>
                                      {dateField("advancePaymentDate", pbkT("advance_payment_date", "Advance Payment Date"), "pbk-advance-date")}
                                      {dateField("paymentDate", pbkT("remaining_payment_date", "Remaining Payment Date"), "pbk-remaining-date")}
                                      <dl data-testid="pbk-advance-amounts" className="grid grid-cols-2 gap-1.5 rounded-lg bg-white/70 p-2 text-[11px] dark:bg-slate-900/60">
                                        <dt className="font-semibold text-slate-500">{pbkT("advance_amount_purchase", "Advance Amount")}</dt>
                                        <dd className="text-end font-mono font-black">{fmt(adv.advancePurchase)} {pc}</dd>
                                        <dt className="font-semibold text-slate-500">{pbkT("advance_amount_final", "Advance Amount (Final)")}</dt>
                                        <dd className="text-end font-mono font-black">{fmt(adv.advanceFinal)} {fc}</dd>
                                        <dt className="font-semibold text-slate-500">{pbkT("remaining_amount", "Remaining Amount")}</dt>
                                        <dd className="text-end font-mono font-black">{fmt(adv.remainingPurchase)} {pc} · {fmt(adv.remainingFinal)} {fc}</dd>
                                      </dl>
                                    </div>
                                  )}
                                  {kind === "endorse" && (
                                    <div data-testid="pbk-terms-endorse" className="space-y-2">
                                      {dateField("endorseDate", pbkT("endorse_date", "Endorse Date"), "pbk-endorse-date")}
                                      {dateField("paymentDate", pbkT("remaining_payment_date", "Remaining Payment Date"), "pbk-remaining-date")}
                                    </div>
                                  )}
                                  {(kind === "credit" || kind === "due") && (
                                    <div data-testid="pbk-terms-credit" className="space-y-2">
                                      {dateField("paymentDate", pbkT("payment_due_date", "Payment Due Date"), "pbk-due-date")}
                                    </div>
                                  )}
                                </section>
                              );
                            })()}

                            {/* B. LOADING DETAILS — ports / borders follow the country and the Step 1 ship type */}
                            <section data-testid="pbk-loading-details" className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900 flex flex-col sm:grid sm:grid-cols-2 sm:items-start gap-2.5">
                              <h4 className="col-span-2 relative flex items-center gap-2 text-[13px] font-bold text-[#0b1f44] dark:text-slate-100">
                                <BkNum n={1} /> {pbkT("loading_details", "Loading Details")}
                              </h4>
                              <BookingRouteFields
                                side="loading"
                                testId="purchase-booking-loading-route"
                                className="contents" modeSpan={false}
                                shippingMode={legMode(form, "loading")}
                                onModeChange={(mode) => setForm((prev) => ({ ...prev, loadingMode: mode }))}
                                countryLabel={`${pbkT("loading_country", "Loading Country")} *`}
                                value={{
                                  countryId: form.loadingCountryId || "",
                                  countryName: form.loadingCountry || "",
                                  locationId: form.loadingLocationId || "",
                                  locationName: form.loadingPort || form.airportName || form.loadingBorder || ""
                                }}
                                onChange={(leg) => setForm((prev) => {
                                  const mode = legMode(prev, "loading");
                                  return {
                                    ...prev,
                                    loadingCountryId: leg.countryId,
                                    loadingCountry: leg.countryName,
                                    loadingLocationId: leg.locationId,
                                    loadingPort: leg.locationName,
                                    loadingLocation: leg.locationName,
                                    ...(mode === "By Air" ? { airportName: leg.locationName } : {}),
                                    ...(mode === "By Road" ? { loadingBorder: leg.locationName } : {})
                                  };
                                })}
                              />
                              <div>
                                <label htmlFor="pbk-loadingDate" className={pbkLabelCls}>{pbkT("loading_date", "Loading Date")} *</label>
                                <input id="pbk-loadingDate" type="date" data-testid="pbk-loading-date" value={form.loadingDate || ""} onChange={(e) => setValue("loadingDate", e.target.value)} className={pbkFieldCls} />
                              </div>
                            </section>

                            {/* B2. TRANSIT (optional) — a road shipment often crosses another country before it arrives:
                                Yes → that country, its border / port and the date; No → nothing. */}
                            <section data-testid="pbk-transit-details" className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900 flex flex-col sm:grid sm:grid-cols-2 sm:items-start gap-2.5">
                              <div className="col-span-2 flex items-center justify-between gap-2">
                                <h4 className="relative flex items-center gap-2 text-[13px] font-bold text-[#0b1f44] dark:text-slate-100">
                                  <BkNum n={2} /> {pbkT("transit_details", "Transit (via another country)")}
                                </h4>
                                <div role="radiogroup" aria-label={pbkT("transit_details", "Transit (via another country)")} className="flex gap-1">
                                  {[["yes", pbkT("yes", "Yes")], ["no", pbkT("no", "No")]].map(([v, label]) => (
                                    <button key={v} type="button" role="radio" data-testid={`pbk-transit-${v}`}
                                      aria-checked={(form.hasTransit === "yes" ? "yes" : "no") === v}
                                      onClick={() => setForm((prev) => (v === "yes" ? { ...prev, hasTransit: "yes" } : { ...prev, hasTransit: "no", transitCountryId: "", transitCountry: "", transitLocationId: "", transitPort: "", transitExitLocationId: "", transitExitPort: "", transitDate: "" }))}
                                      className={`h-7 rounded-lg border px-3 text-[11px] font-bold ${(form.hasTransit === "yes" ? "yes" : "no") === v ? "border-blue-700 bg-blue-700 text-white" : "border-slate-300 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"}`}>
                                      {label}
                                    </button>
                                  ))}
                                </div>
                              </div>
                              {form.hasTransit === "yes" && (
                                <>
                                  <BookingRouteFields
                                    side="loading"
                                    testId="purchase-booking-transit-route"
                                    className="contents" modeSpan={false}
                                    shippingMode={legMode(form, "transit")}
                                onModeChange={(mode) => setForm((prev) => ({ ...prev, transitMode: mode }))}
                                    countryLabel={`${pbkT("transit_country", "Transit Country")} *`}
                                    locationLabel={`${pbkT("transit_entry_port", "Transit Entry Port / Border")} *`}
                                    value={{
                                      countryId: form.transitCountryId || "",
                                      countryName: form.transitCountry || "",
                                      locationId: form.transitLocationId || "",
                                      locationName: form.transitPort || ""
                                    }}
                                    onChange={(leg) => setForm((prev) => ({
                                      ...prev,
                                      transitCountryId: leg.countryId,
                                      transitCountry: leg.countryName,
                                      transitLocationId: leg.locationId,
                                      transitPort: leg.locationName,
                                      // a new transit country clears the exit border chosen for the old one
                                      ...(leg.countryId !== (prev.transitCountryId || "") ? { transitExitLocationId: "", transitExitPort: "" } : {})
                                    }))}
                                  />
                                  {/* Transit exit: the port / border where the goods leave the transit country */}
                                  <div className="min-w-0">
                                    <LocationPicker
                                      testId="purchase-booking-transit-exit"
                                      countryId={form.transitCountryId || ""}
                                      transportMode={shippingModeToLegMode(legMode(form, "transit"))}
                                      anyPortOrBorder
                                      value={form.transitExitLocationId || ""}
                                      valueName={form.transitExitPort || undefined}
                                      canonicalNames
                                      label={`${pbkT("transit_exit_port", "Transit Exit Port / Border")} *`}
                                      onChange={(locationId, name) => setForm((prev) => ({ ...prev, transitExitLocationId: locationId.startsWith("city:") ? "" : locationId, transitExitPort: name }))}
                                    />
                                  </div>
                                  <div>
                                    <label htmlFor="pbk-transitDate" className={pbkLabelCls}>{pbkT("transit_date", "Transit Date")}</label>
                                    <input id="pbk-transitDate" type="date" data-testid="pbk-transit-date" value={form.transitDate || ""} onChange={(e) => setValue("transitDate", e.target.value)} className={pbkFieldCls} />
                                  </div>
                                </>
                              )}
                            </section>

                            {/* C. RECEIVING DETAILS */}
                            <section data-testid="pbk-receiving-details" className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900 flex flex-col sm:grid sm:grid-cols-2 sm:items-start gap-2.5">
                              <h4 className="col-span-2 relative flex items-center gap-2 text-[13px] font-bold text-[#0b1f44] dark:text-slate-100">
                                <BkNum n={3} /> {pbkT("receiving_details", "Receiving Details")}
                              </h4>
                              <BookingRouteFields
                                side="receiving"
                                testId="purchase-booking-receiving-route"
                                className="contents" modeSpan={false}
                                shippingMode={legMode(form, "receiving")}
                                onModeChange={(mode) => setForm((prev) => ({ ...prev, receivingMode: mode }))}
                                countryLabel={`${pbkT("receiving_country", "Receiving Country")} *`}
                                value={{
                                  countryId: form.receivedCountryId || "",
                                  countryName: form.receivingCountry || form.destinationCountry || form.receivedCountry || "",
                                  locationId: form.receivedLocationId || "",
                                  locationName: form.receivingPort || form.destinationPort || form.receivedPort || ""
                                }}
                                onChange={(leg) => setForm((prev) => {
                                  const mode = legMode(prev, "receiving");
                                  return {
                                    ...prev,
                                    receivedCountryId: leg.countryId,
                                    receivingCountry: leg.countryName,
                                    receivedCountry: leg.countryName,
                                    destinationCountry: leg.countryName,
                                    receivedLocationId: leg.locationId,
                                    receivingPort: leg.locationName,
                                    destinationPort: leg.locationName,
                                    receivedPort: leg.locationName,
                                    receivedPortName: leg.locationName,
                                    ...(mode === "By Air" ? { destinationAirportName: leg.locationName } : {}),
                                    ...(mode === "By Road" ? { receivingBorder: leg.locationName } : {})
                                  };
                                })}
                              />
                              <div>
                                <label htmlFor="pbk-receivedDate" className={pbkLabelCls}>{pbkT("receiving_date", "Receiving Date")} *</label>
                                <input id="pbk-receivedDate" type="date" data-testid="pbk-receiving-date" value={form.receivedDate || ""} onChange={(e) => setValue("receivedDate", e.target.value)} className={pbkFieldCls} />
                              </div>
                              {/* Country-to-Country purchase: optional receiving branch (kept from the previous Step 3). */}
                              <details className="group col-span-2 rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" open={Boolean(form.destCountryId)}>
                                <summary className="cursor-pointer list-none px-2.5 py-1.5 text-[11px] font-bold text-[#0b1f44] dark:text-slate-100 [&::-webkit-details-marker]:hidden">
                                  {pbkT("receiving_branch_optional", "Receiving Branch (optional)")}
                                </summary>
                                <div className="grid grid-cols-1 gap-2 px-2.5 pb-2.5 sm:grid-cols-3">
                                  <select aria-label={t(lang, "purchase.destination_country_colon", "Destination Country:")}
                                    value={form.destCountryId || ""}
                                    onChange={(e) => setForm((p) => ({ ...p, destCountryId: e.target.value, destCountryBranchId: "", destCityBranchId: "" }))}
                                    className={pbkFieldCls}>
                                    <option value="">{t(lang, "purchase.select_country_ellipsis", "Select Country...")}</option>
                                    {(allCountries.length ? allCountries : countries).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                                  </select>
                                  <select aria-label={t(lang, "purchase.select_branch_ellipsis", "Select Branch...")}
                                    value={form.destCountryBranchId || ""} disabled={!form.destCountryId}
                                    onChange={(e) => setForm((p) => ({ ...p, destCountryBranchId: e.target.value, destCityBranchId: "" }))}
                                    className={`${pbkFieldCls} disabled:opacity-50`}>
                                    <option value="">{t(lang, "purchase.select_branch_ellipsis", "Select Branch...")}</option>
                                    {destMainBranches.map((b) => <option key={b.id} value={b.id}>{b.name} ({b.code})</option>)}
                                  </select>
                                  <select aria-label={t(lang, "purchase.select_city_branch_ellipsis", "Select City Branch...")}
                                    value={form.destCityBranchId || ""} disabled={!form.destCountryId}
                                    onChange={(e) => setForm((p) => ({ ...p, destCityBranchId: e.target.value }))}
                                    className={`${pbkFieldCls} disabled:opacity-50`}>
                                    <option value="">{t(lang, "purchase.select_city_branch_ellipsis", "Select City Branch...")}</option>
                                    {destCityBranches.map((b) => <option key={b.id} value={b.id}>{b.name} ({b.code})</option>)}
                                  </select>
                                </div>
                              </details>
                            </section>

                          </div>
                        </fieldset>
                      )}

                      {activeTab === "shipping" && (
                        <BkStepFooter lang={lang} saving={stepSaving}
                          onBack={() => setActiveTab("goods")}
                          onSave={isTransferred && !canEditPosted ? undefined : () => handleStepSave("shipping")}
                          onNext={handleStepNext}
                          saveLabel={stepSaving ? pbkT("saving", "Saving…") : pbkT("save", "Save")}
                          saveTestId="pbk-step3-save" nextTestId="pbk-step3-next" />
                      )}
                    </div>

                    {/* RIGHT COLUMN — identical on Steps 1-3: Bill / Purchase (DR) / Sales (CR) cards, Goods Table,
                        Loading & Receiving / Payment / Goods summary cards (features/purchases/components/purchase-booking-step-panels.tsx). */}
                    <div className="flex-1 min-w-0 w-full">
                      {(() => {
                        const pAccRec = findSelectedAccount(dbAccounts, form.purchaseAccountId, form.purchaseAccountNo, form.purchaseAccountName);
                        const sAccRec = findSelectedAccount(dbAccounts, form.salesAccountId, form.salesAccountNo, form.salesAccountName);
                        const pComp = resolveAccountCompany(pAccRec, dbCompanies, form.purchaseCompanyId) || null;
                        const sComp = resolveAccountCompany(sAccRec, dbCompanies, form.salesCompanyId) || null;
                        const addressOf = (comp, acc) => (comp?.address || comp?.registeredAddress || comp?.registered_address || acc?.address || "");
                        const viewAccount = (acc) => (acc?.id ? () => window.open(`/dashboard/accounts/view?accountId=${encodeURIComponent(acc.id)}`, "_blank", "noopener") : undefined);
                        const sessionBranchName = isSuperAdmin ? "" : (cityBranches.find((b) => b.id === form.cityBranchId)?.name || mainBranches.find((b) => b.id === form.countryBranchId)?.name || "");
                        const sessionBranchCode = isSuperAdmin ? "" : (cityBranches.find((b) => b.id === form.cityBranchId)?.code || mainBranches.find((b) => b.id === form.countryBranchId)?.code || "");
                        return (
                          <PurchaseBookingStepPanels
                            lang={lang}
                            bill={{
                              branchName: form.branchName || sessionBranchName,
                              branchCode: form.branchCode || sessionBranchCode,
                              bookingNo: savedOrderNo || form.purchaseOrderNo || "",
                              saved: Boolean(savedOrderId),
                              bookingDate: form.purchaseDate,
                              paymentCondition: form.paymentType,
                              shipType: routeOf(form).name,
                              purchaseCurrency: form.currencyType || form.purchaseCurrency,
                              userName: form.userName || activeSession?.user?.fullName || activeSession?.fullName || session?.fullName || "",
                              contractNo: form.purchaseContractNo || "",
                              billNo: savedOrderId ? form.billNo || "" : "",
                            }}
                            purchaseAccount={{
                              code: form.purchaseAccountNo,
                              name: form.purchaseAccountName,
                              company: accountCompanyName(pAccRec, pComp?.id ? pComp : null),
                              address: addressOf(pComp, pAccRec),
                              currency: form.purchaseAccountCurrency || pAccRec?.ledgerCurrency || "",
                              onView: viewAccount(pAccRec),
                              companyId: form.purchaseCompanyId || "",
                              // the pencil keeps another of this account's own companies on the bill (saved with the next Save)
                              onPickCompany: (c) => setForm((prev) => ({ ...prev, purchaseCompanyId: c.id, purchaseCompanyName: c.name })),
                            }}
                            salesAccount={{
                              code: form.salesAccountNo,
                              name: form.salesAccountName,
                              company: accountCompanyName(sAccRec, sComp?.id ? sComp : null),
                              address: addressOf(sComp, sAccRec),
                              currency: form.salesAccountCurrency || sAccRec?.ledgerCurrency || "",
                              onView: viewAccount(sAccRec),
                              companyId: form.salesCompanyId || "",
                              onPickCompany: (c) => setForm((prev) => ({ ...prev, salesCompanyId: c.id, salesCompanyName: c.name })),
                            }}
                            form={form}
                            lines={pricedGoods}
                            totals={stepTotals}
                            editingIndex={editingGoodsIndex}
                            readOnly={isTransferred && !canEditPosted}
                            onViewLine={handleViewGoodsEntry}
                            onEditLine={handleEditGoodsEntry}
                            onDeleteLine={(index) => {
                              if (!window.confirm(t(lang, "pbk.confirm_delete_item", "Remove this goods item from the list? Click Save to keep the change."))) return;
                              setGoodsEntries((prev) => prev.filter((_, idx) => idx !== index));
                              if (editingGoodsIndex === index) { setEditingGoodsIndex(null); setForm((prev) => ({ ...prev, ...CLEARED_GOODS_FIELDS })); }
                            }}
                          />
                        );
                      })()}
                    </div>
                  </div>
                </div>
              )
            )}

      {activeTab === "report" && (
        <div className="w-full mt-2 animate-in fade-in duration-300">
          <PurchaseBookingStep5View
            orderId={savedOrderId || null}
            data={stepReportData}
            meta={stepExtendedMeta}
            lang={lang}
            brandingScope={stepBrandingScope}
            isTransferred={Boolean(isTransferred || loadedBillSerials?.posted)}
            roznamchaDetails={
              loadedOrderRecord?.roznamchaDetails ||
              (transferredData
                ? {
                    superAdminSerialNo: transferredData.roznamchaSerialNo || null,
                    drRoznamchaNo: transferredData.drRoznamchaNo || null,
                    crRoznamchaNo: transferredData.crRoznamchaNo || null,
                    transferAt: transferredData.transferDate || null,
                    transferredBy: transferredData.transferredBy || null,
                  }
                : null)
            }
            actionHistory={loadedOrderRecord?.actionHistory || []}
            saving={savingOrder}
            onBackToEdit={() => {
              setActiveTab("reports_tab");
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
            onBackToRegister={onBackToRegister || (() => setIsFormOpen(false))}
            onConfirmVerify={handleConfirmStepVerification}
            onTransfer={handleTransfer}
            onSwitchStep={(step) => setActiveTab(step)}
          />
        </div>
      )}
      {viewingGoodsItem && (
        <SimpleModal
          isOpen={true}
          onClose={() => setViewingGoodsItem(null)}
          title={t(lang, "purchase.goods_overview_manifest", "Goods Overview Manifest")}
          width="md"
        >
          <div className="p-4 space-y-4">
            <div className="flex items-center gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="h-10 w-10 rounded-xl bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 flex items-center justify-center text-blue-600 dark:text-blue-400">
                <Package className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-sm font-black text-slate-900 dark:text-slate-100 uppercase tracking-tight">{viewingGoodsItem.goodsName || "-"}</h3>
                <p className="text-[11px] text-slate-500 font-medium">{t(lang, "purchase.brand_label", "BRAND")}: <strong className="text-slate-800 dark:text-slate-200">{viewingGoodsItem.brand || "-"}</strong> • {t(lang, "purchase.origin_country_lbl", "ORIGIN")}: <strong className="text-slate-800 dark:text-slate-200">{viewingGoodsItem.origin || "-"}</strong></p>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
              <div className="bg-slate-50 dark:bg-slate-850 p-3 rounded-xl border border-slate-200 dark:border-slate-800">
                <span className="block text-[11px] uppercase font-bold text-slate-400 mb-0.5">{t(lang, "purchase.size_label", "SIZE")}</span>
                <span className="font-bold text-slate-800 dark:text-slate-200">{viewingGoodsItem.size || "-"}</span>
              </div>
              <div className="bg-slate-50 dark:bg-slate-850 p-3 rounded-xl border border-slate-200 dark:border-slate-800">
                <span className="block text-[11px] uppercase font-bold text-slate-400 mb-0.5">{t(lang, "purchase.th_hs_code", "HS CODE")}</span>
                <span className="font-mono font-bold text-slate-800 dark:text-slate-200">{viewingGoodsItem.hsCode || "-"}</span>
              </div>
              <div className="bg-slate-50 dark:bg-slate-850 p-3 rounded-xl border border-slate-200 dark:border-slate-800">
                <span className="block text-[11px] uppercase font-bold text-slate-400 mb-0.5">{t(lang, "purchase.qty", "QTY")}</span>
                <span className="font-mono font-black text-slate-900 dark:text-slate-100">{Number(viewingGoodsItem.qtyNo || 0).toLocaleString()} {translateOptionLabel(lang, viewingGoodsItem.qtyName)}</span>
              </div>
              <div className="bg-slate-50 dark:bg-slate-850 p-3 rounded-xl border border-slate-200 dark:border-slate-800">
                <span className="block text-[11px] uppercase font-bold text-slate-400 mb-0.5">{t(lang, "purchase.th_gross_wt", "Gross Wt")}</span>
                <span className="font-mono font-bold text-slate-800 dark:text-slate-200">{Number(viewingGoodsItem.grossWeight || 0).toFixed(2)}</span>
              </div>
              <div className="bg-slate-50 dark:bg-slate-850 p-3 rounded-xl border border-slate-200 dark:border-slate-800">
                <span className="block text-[11px] uppercase font-bold text-slate-400 mb-0.5">{t(lang, "purchase.th_net_wt", "Net Wt")}</span>
                <span className="font-mono font-bold text-slate-800 dark:text-slate-200">{Number(viewingGoodsItem.netWeight || 0).toFixed(2)}</span>
              </div>
              <div className="bg-slate-50 dark:bg-slate-850 p-3 rounded-xl border border-slate-200 dark:border-slate-800">
                <span className="block text-[11px] uppercase font-bold text-slate-400 mb-0.5">{t(lang, "purchase.th_rate", "Rate")}</span>
                <span className="font-mono font-bold text-slate-800 dark:text-slate-200">{Number(viewingGoodsItem.coursePrice || viewingGoodsItem.price || 0).toFixed(2)}</span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 p-3 rounded-xl bg-slate-100/70 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-xs">
              <div>
                <span className="block text-[11px] uppercase font-bold text-slate-500 mb-0.5">{t(lang, "purchase.col_amount_ccy", "AMOUNT")}</span>
                <span className="font-mono font-black text-amber-600 dark:text-amber-400 text-sm">{Number(viewingGoodsItem.totalAmount || viewingGoodsItem.amount || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
              </div>
              <div>
                <span className="block text-[11px] uppercase font-bold text-slate-500 mb-0.5">{t(lang, "purchase.col_final_ccy", "FINAL")}</span>
                <span className="font-mono font-black text-emerald-600 dark:text-emerald-400 text-sm">{Number(viewingGoodsItem.finalAmount || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <Button type="button" onClick={() => setViewingGoodsItem(null)} className="h-9 px-5 text-xs font-bold bg-slate-800 hover:bg-slate-900 text-white rounded-lg">
                {t(lang, "common.close", "Close")}
              </Button>
            </div>
          </div>
        </SimpleModal>
      )}
      {previewModalOpen && (
        <A4DocumentViewer
          isOpen
          onClose={() => setPreviewModalOpen(false)}
          fit="width"
          bodyClassName="!p-0"
          icon={<Printer className="h-4 w-4 text-blue-600" />}
          title={t(lang, "purchase.print_preview_title", "Print Preview")}
          actions={<Button type="button" onClick={() => { import("@/lib/reports/print-dom-fragment").then((m) => { if (!m.printDomFragmentViaModal("wizard-a4-preview", t(lang, "purchase.print_document_btn", "Print Document"), { lang })) printScreen(); }); }} className="bg-blue-600 hover:bg-blue-700 text-white h-8 px-4 text-xs font-bold rounded shadow transition-all">{t(lang, "purchase.print_document_btn", "Print Document")}</Button>}
        >
              <div id="wizard-a4-preview" className="w-[210mm] min-h-[297mm] mx-auto bg-white p-8 print:scale-100 print:shadow-none print:m-0 print:border-none print:p-6">

                {/* Header */}
                <div className="text-center border-b-2 border-slate-800 pb-4 mb-5">
                  <h1 className="text-2xl font-black uppercase text-slate-900 tracking-widest">{t(lang, "purchase.header_order_title", "Purchase Booking Order")}</h1>
                  <div className="flex justify-between items-end mt-3 text-xs font-bold text-slate-700">
                    <div className="text-left">
                      <p>{t(lang, "purchase.print_booking_date_label", "Booking Date:")} {form.purchaseDate}</p>
                      <p>{t(lang, "purchase.print_branch_paren_label", "Branch:")} {form.branchName} ({form.branchCode})</p>
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-black text-slate-900">{t(lang, "purchase.print_po_no_label", "PO No:")} {form.purchaseOrderNo}</p>
                      <p>{t(lang, "purchase.print_contract_no_label", "Contract No:")} {form.purchaseContractNo || "N/A"}</p>
                    </div>
                  </div>
                </div>

                {/* Account Info — orange DR / green CR */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-5 text-[11px]">
                  {/* DR card */}
                  <div className="rounded overflow-hidden border border-orange-300">
                    <div className="bg-orange-500 px-3 py-2 flex items-center justify-between">
                      <span className="font-black uppercase tracking-wider text-white text-[11px]">{t(lang, "purchase.purchase_account_dr_badge", "Purchase Account (DR)")}</span>
                      <span className="px-1.5 py-0.5 rounded bg-white text-orange-700 text-[10px] font-black">DR</span>
                    </div>
                    <div className="p-3 grid grid-cols-[90px_1fr] gap-y-1 gap-x-2">
                      <span className="text-slate-500 font-semibold">{t(lang, "purchase.f_account_code", "Account Code")}:</span><span className="font-bold">{form.purchaseAccountNo || "N/A"}</span>
                      <span className="text-slate-500 font-semibold">{t(lang, "purchase.f_account_name", "Account Name")}:</span><span className="font-bold">{localizeBiz(form, lang, "purchaseAccountName", form.purchaseAccountName || "N/A")}</span>
                      <span className="text-slate-500 font-semibold">{t(lang, "purchase.f_company", "Company")}:</span><span className="font-bold">{form.purchaseCompanyName || "N/A"}</span>
                      {form.purchaseCompanyAddress && form.purchaseCompanyAddress !== "—" && (<><span className="text-slate-500 font-semibold">{t(lang, "pbr.address", "Address")}:</span><span className="font-semibold">{form.purchaseCompanyAddress}</span></>)}
                      {form.purchaseCompanyPhone && form.purchaseCompanyPhone !== "—" && (<><span className="text-slate-500 font-semibold">{t(lang, "pbr.phone", "Phone")}:</span><span className="font-semibold">{form.purchaseCompanyPhone}</span></>)}
                    </div>
                  </div>
                  {/* CR card */}
                  <div className="rounded overflow-hidden border border-emerald-300">
                    <div className="bg-emerald-600 px-3 py-2 flex items-center justify-between">
                      <span className="font-black uppercase tracking-wider text-white text-[11px]">{t(lang, "purchase.sales_account_cr_badge", "Sales Account (CR)")}</span>
                      <span className="px-1.5 py-0.5 rounded bg-white text-emerald-700 text-[10px] font-black">CR</span>
                    </div>
                    <div className="p-3 grid grid-cols-[90px_1fr] gap-y-1 gap-x-2">
                      <span className="text-slate-500 font-semibold">{t(lang, "purchase.f_account_code", "Account Code")}:</span><span className="font-bold">{form.salesAccountNo || "N/A"}</span>
                      <span className="text-slate-500 font-semibold">{t(lang, "purchase.f_account_name", "Account Name")}:</span><span className="font-bold">{localizeBiz(form, lang, "salesAccountName", form.salesAccountName || "N/A")}</span>
                      <span className="text-slate-500 font-semibold">{t(lang, "purchase.f_company", "Company")}:</span><span className="font-bold">{form.salesCompanyName || "N/A"}</span>
                      {form.salesCompanyAddress && form.salesCompanyAddress !== "—" && (<><span className="text-slate-500 font-semibold">{t(lang, "pbr.address", "Address")}:</span><span className="font-semibold">{form.salesCompanyAddress}</span></>)}
                      {form.salesCompanyPhone && form.salesCompanyPhone !== "—" && (<><span className="text-slate-500 font-semibold">{t(lang, "pbr.phone", "Phone")}:</span><span className="font-semibold">{form.salesCompanyPhone}</span></>)}
                    </div>
                  </div>
                </div>

                {/* Goods Table */}
                <div className="mb-5">
                  <div className="flex items-center gap-2 mb-2">
                    <div className="w-1 h-4 rounded bg-blue-500 shrink-0" />
                    <h3 className="font-black text-xs uppercase text-slate-800">{t(lang, "purchase.goods_details_title", "Goods Details")}</h3>
                  </div>
                  <table className="w-full text-[11px] border-collapse border border-slate-300">
                    <thead>
                      <tr className="bg-slate-800 text-white border-b border-slate-600">
                        <Th className="border-r border-slate-600 p-1.5 text-left">{t(lang, "purchase.th_hash", "#")}</Th>
                        <Th className="border-r border-slate-600 p-1.5 text-left">{t(lang, "purchase.th_goods_name", "Goods Name")}</Th>
                        <Th className="border-r border-slate-600 p-1.5 text-center">{t(lang, "purchase.th_hs_code", "HS Code")}</Th>
                        <Th className="border-r border-slate-600 p-1.5 text-center">{t(lang, "purchase.th_origin", "Origin")}</Th>
                        <Th className="border-r border-slate-600 p-1.5 text-right">{t(lang, "purchase.th_qty", "Qty")}</Th>
                        <Th className="border-r border-slate-600 p-1.5 text-center">{t(lang, "purchase.th_unit", "Unit")}</Th>
                        <Th className="border-r border-slate-600 p-1.5 text-right">{t(lang, "purchase.th_price_currency", "Price ({currency})").replace("{currency}", form.currencyType || "USD")}</Th>
                        <Th className="border-r border-slate-600 p-1.5 text-center">{t(lang, "purchase.th_ex_rate", "Ex. Rate")}</Th>
                        <Th className="p-1.5 text-right">{t(lang, "purchase.th_final_currency", "Final ({currency})").replace("{currency}", form.secondaryCurrency || "PKR")}</Th>
                      </tr>
                    </thead>
                    <tbody>
                      {goodsEntries.length === 0 ? (
                        <tr><td colSpan={9} className="p-3 text-center italic text-slate-500">{t(lang, "purchase.no_goods_entries", "No goods entries.")}</td></tr>
                      ) : (
                        goodsEntries.map((g, i) => (
                          <tr key={i} className={`border-b border-slate-200 ${i % 2 === 1 ? "bg-slate-50" : "bg-white"}`}>
                            <td className="border-r border-slate-200 p-1.5 text-center text-slate-500">{i + 1}</td>
                            <td className="border-r border-slate-200 p-1.5 font-bold text-slate-900">{g.goodsName} {g.brand ? `(${g.brand})` : ""}</td>
                            <td className="border-r border-slate-200 p-1.5 text-center font-mono">{g.hsCode}</td>
                            <td className="border-r border-slate-200 p-1.5 text-center">{g.origin}</td>
                            <td className="border-r border-slate-200 p-1.5 text-right font-bold">{Number(g.qtyNo || 0).toLocaleString()}</td>
                            <td className="border-r border-slate-200 p-1.5 text-center text-slate-600">{g.qtyName}</td>
                            <td className="border-r border-slate-200 p-1.5 text-right font-mono">{g.coursePrice}</td>
                            <td className="border-r border-slate-200 p-1.5 text-center font-mono">{g.exchangeRate}</td>
                            <td className="p-1.5 text-right font-bold text-emerald-700">{Number(g.finalAmount || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                    <tfoot>
                      <tr className="bg-slate-100 border-t-2 border-slate-500 font-bold">
                        <td colSpan={4} className="p-1.5 text-right text-slate-600">{t(lang, "purchase.total_colon", "Total:")}</td>
                        <td className="border-r border-slate-300 p-1.5 text-right font-black">{Number(reportTotals.totalQty || 0).toLocaleString()}</td>
                        <td colSpan={3} className="border-r border-slate-300 p-1.5 text-right text-[11px] text-slate-500 uppercase">{t(lang, "purchase.grand_total_colon", "Grand Total:")}</td>
                        <td className="p-1.5 text-right font-black text-emerald-700">{form.secondaryCurrency || "PKR"} {Number(reportTotals.grandFinal || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>

                {/* Loading Details */}
                <div className="mb-4 border border-slate-200 rounded overflow-hidden text-[11px]">
                  <div className="flex items-center gap-2 bg-slate-50 border-b border-slate-200 px-3 py-2">
                    <div className="w-1 h-4 rounded bg-cyan-500 shrink-0" />
                    <h3 className="font-black uppercase text-slate-800">{t(lang, "purchase.loading_transit_report", "Loading & Transit Report")}</h3>
                  </div>
                  <div className="p-3 grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="grid grid-cols-[110px_1fr] gap-y-1 gap-x-2">
                      <span className="text-slate-500 font-semibold">{t(lang, "purchase.shipping_mode_colon", "Shipping Mode:")}</span><span className="font-bold">{form.shippingMode ? translateOptionLabel(lang, form.shippingMode) : "N/A"}</span>
                      <span className="text-slate-500 font-semibold">{t(lang, "purchase.origin_country_colon", "Origin Country:")}</span><span className="font-bold">{form.origin || "N/A"}</span>
                      <span className="text-slate-500 font-semibold">{t(lang, "purchase.loading_port_border_colon", "Loading Port/Border:")}</span><span className="font-bold">{form.loadingPort || form.loadingBorder || form.airportName || "N/A"}</span>
                      <span className="text-slate-500 font-semibold">{t(lang, "purchase.loading_date_colon", "Loading Date:")}</span><span className="font-bold">{form.loadingDate || "N/A"}</span>
                    </div>
                    <div className="grid grid-cols-[110px_1fr] gap-y-1 gap-x-2">
                      <span className="text-slate-500 font-semibold">{t(lang, "purchase.transit_country_colon", "Transit Country:")}</span><span className="font-bold">{form.transitCountry || "N/A"}</span>
                      <span className="text-slate-500 font-semibold">{t(lang, "purchase.destination_country_colon", "Destination Country:")}</span><span className="font-bold">{form.receivedCountry || "N/A"}</span>
                      <span className="text-slate-500 font-semibold">{t(lang, "purchase.received_port_border_colon", "Received Port/Border:")}</span><span className="font-bold">{form.receivedPort || form.receivedBorder || form.receivedPortName || "N/A"}</span>
                      <span className="text-slate-500 font-semibold">{t(lang, "purchase.received_date_colon", "Received Date:")}</span><span className="font-bold">{form.receivedDate || "N/A"}</span>
                    </div>
                  </div>
                </div>

                {/* Payment Condition */}
                <div className="mb-4 border border-slate-200 rounded overflow-hidden text-[11px]">
                  <div className="flex items-center gap-2 bg-slate-50 border-b border-slate-200 px-3 py-2">
                    <div className="w-1 h-4 rounded bg-violet-500 shrink-0" />
                    <h3 className="font-black uppercase text-slate-800">{t(lang, "purchase.payment_conditions_report", "Payment Conditions Report")}</h3>
                  </div>
                  <div className="p-3 grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="grid grid-cols-[130px_1fr] gap-y-1 gap-x-2">
                      <span className="text-slate-500 font-semibold">{t(lang, "purchase.payment_term_colon", "Payment Term:")}</span><span className="font-bold">{form.paymentType ? translateOptionLabel(lang, form.paymentType) : "N/A"}</span>
                      <span className="text-slate-500 font-semibold">{t(lang, "purchase.advance_pct_colon", "Advance (%):")}</span><span className="font-bold">{form.advancePercent || 0}%</span>
                      <span className="text-slate-500 font-semibold">{t(lang, "purchase.advance_payment_date_colon", "Advance Payment Date:")}</span><span className="font-bold">{form.advancePaymentDate || "N/A"}</span>
                    </div>
                    <div className="grid grid-cols-[130px_1fr] gap-y-1 gap-x-2">
                      <span className="text-slate-500 font-semibold">{t(lang, "purchase.invoice_terms_colon", "Invoice Terms:")}</span><span className="font-bold">{form.invoicePayment || "N/A"}</span>
                      <span className="text-slate-500 font-semibold">{t(lang, "purchase.remaining_pct_colon", "Remaining (%):")}</span><span className="font-bold">{100 - (form.advancePercent || 0)}%</span>
                      <span className="text-slate-500 font-semibold">{t(lang, "purchase.final_payment_date_colon", "Final Payment Date:")}</span><span className="font-bold">{form.paymentDate || "N/A"}</span>
                    </div>
                  </div>
                </div>

                {/* Remarks & Narration */}
                {form.remarks && (
                  <div className="mb-4 border border-slate-200 rounded overflow-hidden text-[11px]">
                    <div className="flex items-center gap-2 bg-slate-50 border-b border-slate-200 px-3 py-2">
                      <div className="w-1 h-4 rounded bg-amber-500 shrink-0" />
                      <h3 className="font-black uppercase text-slate-800">{t(lang, "purchase.remarks_narration_title", "Remarks & Narration")}</h3>
                    </div>
                    <p className="whitespace-pre-wrap font-medium text-slate-800 p-3">{localizeBiz(form, lang, "remarks", form.remarks)}</p>
                  </div>
                )}

                {/* User Remarks (Report) */}
                {form.orderReportRemarks && (
                  <div className="mb-4 border border-slate-200 rounded overflow-hidden text-[11px]">
                    <div className="flex items-center gap-2 bg-slate-50 border-b border-slate-200 px-3 py-2">
                      <div className="w-1 h-4 rounded bg-amber-400 shrink-0" />
                      <h3 className="font-black uppercase text-slate-800">{t(lang, "purchase.user_remarks_report_title", "User Remarks (Report)")}</h3>
                    </div>
                    <p className="whitespace-pre-wrap font-medium text-slate-800 p-3">{localizeBiz(form, lang, "remarks", form.orderReportRemarks)}</p>
                  </div>
                )}

                {/* Dynamic Reports */}
                {reportsList.length > 0 && (
                  <div className="mb-4 border border-slate-200 rounded overflow-hidden text-[11px]">
                    <div className="flex items-center gap-2 bg-slate-50 border-b border-slate-200 px-3 py-2">
                      <div className="w-1 h-4 rounded bg-blue-400 shrink-0" />
                      <h3 className="font-black uppercase text-slate-800">{t(lang, "purchase.dynamic_reports_notes_title", "Dynamic Reports & Notes")}</h3>
                    </div>
                    <div className="space-y-3 p-3">
                      {reportsList.map((r, i) => (
                        <div key={r.id}>
                          <h4 className="font-bold text-slate-900 underline underline-offset-2 mb-1">{r.name}</h4>
                          <p className="whitespace-pre-wrap text-slate-800">{r.notes || r.description}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Signatures */}
                <div className="mt-10 grid grid-cols-3 gap-8 text-center text-[11px] font-bold">
                  <div>
                    <div className="border-t border-slate-400 pt-1">{t(lang, "purchase.prepared_by_label", "Prepared By")}</div>
                  </div>
                  <div>
                    <div className="border-t border-slate-400 pt-1">{t(lang, "purchase.checked_by_label", "Checked By")}</div>
                  </div>
                  <div>
                    <div className="border-t border-slate-400 pt-1">{t(lang, "purchase.authorized_signatory_label", "Authorized Signatory")}</div>
                  </div>
                </div>
              </div>
        </A4DocumentViewer>
      )}

      {/* --- NEW COUNTRY MODAL --- */}
      {newCountryModal && (
        <div className="fixed inset-0 z-[80] grid place-items-center bg-slate-950/70 p-4 backdrop-blur-sm">
          <div className="max-h-[calc(100dvh-2rem)] overflow-y-auto w-full max-w-xs rounded-xl border border-border bg-card shadow-2xl animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between px-5 py-4 border-b border-border">
              <div>
                <h3 className="text-sm font-bold tracking-tight text-foreground">{trUi("Add New Country")}</h3>
                <p className="text-[11px] text-muted-foreground mt-0.5">{trUi("ISO codes and emails are auto-generated")}</p>
              </div>
              <button
                type="button"
                onClick={() => { setNewCountryModal(false); setNewCountryError(""); setNewCountryForm({ name: "" }); }}
                className="text-muted-foreground hover:text-foreground transition-colors text-lg leading-none font-bold"
              >✕</button>
            </div>
            <div className="p-5 space-y-3">
              {newCountryError && (
                <div className="bg-destructive/10 border border-destructive/30 text-destructive text-[11px] rounded px-3 py-2">{newCountryError}</div>
              )}
              <div>
                <label className="block text-[11px] text-muted-foreground mb-1">{trUi("Country Name")} *</label>
                <input
                  type="text"
                  value={newCountryForm.name}
                  onChange={(e) => setNewCountryForm({ name: e.target.value })}
                  onKeyDown={(e) => { if (e.key === "Enter") handleAddNewCountry(); }}
                  placeholder={t(lang, "purchase.wiz_ph_country_example", "e.g. Iran")}
                  autoFocus
                  className="w-full bg-background border border-input rounded px-3 py-1.5 text-foreground text-[11px] outline-none focus:border-primary"
                />
              </div>
              <p className="text-[11px] text-muted-foreground/60">{trUi("ISO-2, ISO-3, currency code and system emails will be auto-generated. You can update them later in Location Setup.")}</p>
            </div>
            <div className="flex justify-end gap-2 px-5 pb-4">
              <button
                type="button"
                onClick={() => { setNewCountryModal(false); setNewCountryError(""); setNewCountryForm({ name: "" }); }}
                className="px-4 py-1.5 text-[11px] rounded border border-input text-muted-foreground hover:text-foreground transition-colors"
              >{trUi("Cancel")}</button>
              <button
                type="button"
                onClick={handleAddNewCountry}
                disabled={newCountryLoading}
                className="px-4 py-1.5 text-[11px] rounded bg-primary text-primary-foreground font-semibold hover:opacity-90 transition-opacity disabled:opacity-60"
              >{newCountryLoading ? "Saving…" : "Save Country"}</button>
            </div>
          </div>
        </div>
      )}

      {/* --- NEW GOOD MODAL --- */}
      {newGoodModal && (
        <div className="fixed inset-0 z-[80] grid place-items-center bg-slate-950/70 p-4 backdrop-blur-sm">
          <div className="max-h-[calc(100dvh-2rem)] overflow-y-auto w-full max-w-sm rounded-xl border border-border bg-card shadow-2xl animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between px-5 py-4 border-b border-border">
              <div>
                <h3 className="text-sm font-bold tracking-tight text-foreground">{trUi("Add New Good")}</h3>
                <p className="text-[11px] text-muted-foreground mt-0.5">{trUi("Creates a new item in the Goods Master")}</p>
              </div>
              <button
                type="button"
                onClick={() => { setNewGoodModal(false); setNewGoodError(""); setNewGoodForm({ goodsName: "", chsCode: "" }); }}
                className="text-muted-foreground hover:text-foreground transition-colors text-lg leading-none font-bold"
              >✕</button>
            </div>
            <div className="p-5 space-y-3">
              {newGoodError && (
                <div className="bg-destructive/10 border border-destructive/30 text-destructive text-[11px] rounded px-3 py-2">{newGoodError}</div>
              )}
              <div className="flex flex-col sm:grid sm:grid-cols-2 gap-3">
                <div className="col-span-2">
                  <label className="block text-[11px] text-muted-foreground mb-1">{trUi("Goods Name")} *</label>
                  <input
                    type="text"
                    value={newGoodForm.goodsName}
                    onChange={(e) => setNewGoodForm(p => ({ ...p, goodsName: e.target.value.toUpperCase() }))}
                    placeholder={t(lang, "purchase.wiz_ph_goods_name_example", "e.g. PINE NUTS INSHELL")}
                    className="w-full bg-background border border-input rounded px-3 py-1.5 text-foreground text-[11px] outline-none focus:border-primary uppercase"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-muted-foreground mb-1">{trUi("HS Code")} *</label>
                  <input
                    type="text"
                    value={newGoodForm.chsCode}
                    onChange={(e) => setNewGoodForm(p => ({ ...p, chsCode: e.target.value }))}
                    placeholder="0802.90"
                    className="w-full bg-background border border-input rounded px-3 py-1.5 text-foreground text-[11px] outline-none focus:border-primary font-mono"
                  />
                </div>
              </div>
              <p className="text-[11px] text-muted-foreground/60">{trUi("After saving, this good will be auto-selected with HS Code pre-filled.")}</p>
            </div>
            <div className="flex justify-end gap-2 px-5 pb-4">
              <button
                type="button"
                onClick={() => { setNewGoodModal(false); setNewGoodError(""); setNewGoodForm({ goodsName: "", chsCode: "" }); }}
                className="px-4 py-1.5 text-[11px] rounded border border-input text-muted-foreground hover:text-foreground transition-colors"
              >{trUi("Cancel")}</button>
              <button
                type="button"
                onClick={handleAddNewGood}
                disabled={newGoodLoading}
                className="px-4 py-1.5 text-[11px] rounded bg-primary text-primary-foreground font-semibold hover:opacity-90 transition-opacity disabled:opacity-60"
              >{newGoodLoading ? "Saving…" : "Save Good"}</button>
            </div>
          </div>
        </div>
      )}

      {/* --- NEW PORT / BORDER / AIRPORT MODAL --- */}
      {newPortModal && (
        <div className="fixed inset-0 z-[80] grid place-items-center bg-slate-950/70 p-4 backdrop-blur-sm">
          <div className="max-h-[calc(100dvh-2rem)] overflow-y-auto w-full max-w-xs rounded-xl border border-border bg-card shadow-2xl animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between px-5 py-4 border-b border-border">
              <div>
                <h3 className="text-sm font-bold tracking-tight text-foreground uppercase">
                  Add New {newPortForm.transportType === "sea" ? "Port" : newPortForm.transportType === "road" ? "Border" : "Airport"}
                </h3>
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  Adding to {newPortForm.side === "loading" ? "Loading" : "Received"} registry
                </p>
              </div>
              <button
                type="button"
                onClick={() => { setNewPortModal(false); setNewPortError(""); setNewPortForm(p => ({ ...p, portName: "" })); }}
                className="text-muted-foreground hover:text-foreground transition-colors text-lg leading-none font-bold"
              >✕</button>
            </div>
            <div className="p-5 space-y-3">
              {newPortError && (
                <div className="bg-destructive/10 border border-destructive/30 text-destructive text-[11px] rounded px-3 py-2">{newPortError}</div>
              )}
              <div>
                <label className="block text-[11px] text-muted-foreground mb-1">{trUi("Country Name")} *</label>
                <select
                  value={newPortForm.countryName || ""}
                  onChange={(e) => setNewPortForm(p => ({ ...p, countryName: e.target.value }))}
                  className="w-full bg-background border border-input rounded px-3 py-1.5 text-foreground text-[11px] outline-none focus:border-primary"
                >
                  <option value="">{trUi("Select Country")}</option>
                  {transitCountryOptions.map(c => <option key={c.name || c.id} value={c.name}>{c.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-muted-foreground mb-1">
                  {newPortForm.transportType === "sea" ? "Port" : newPortForm.transportType === "road" ? "Border" : "Airport"} Name *
                </label>
                <input
                  type="text"
                  value={newPortForm.portName}
                  onChange={(e) => setNewPortForm(p => ({ ...p, portName: e.target.value }))}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && newPortForm.portName.trim()) {
                      handleCreatePort(newPortForm.portName.trim(), newPortForm.countryName, newPortForm.transportType, newPortForm.side);
                      setNewPortModal(false);
                    }
                  }}
                  placeholder={`e.g. ${newPortForm.transportType === "sea" ? "Karachi Port" : newPortForm.transportType === "road" ? "Torkham" : "Kabul Airport"}`}
                  autoFocus
                  className="w-full bg-background border border-input rounded px-3 py-1.5 text-foreground text-[11px] outline-none focus:border-primary"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 px-5 pb-4">
              <button
                type="button"
                onClick={() => { setNewPortModal(false); setNewPortError(""); setNewPortForm(p => ({ ...p, portName: "" })); }}
                className="px-4 py-1.5 text-[11px] rounded border border-input text-muted-foreground hover:text-foreground transition-colors"
              >{trUi("Cancel")}</button>
              <button
                type="button"
                disabled={!newPortForm.portName.trim()}
                onClick={() => {
                  if (newPortForm.portName.trim()) {
                    handleCreatePort(newPortForm.portName.trim(), newPortForm.countryName, newPortForm.transportType, newPortForm.side);
                    setNewPortModal(false);
                  }
                }}
                className="px-4 py-1.5 text-[11px] rounded bg-primary text-primary-foreground font-semibold hover:opacity-90 transition-opacity disabled:opacity-60"
              >{trUi("Save")}</button>
            </div>
          </div>
        </div>
      )}

      {/* --- NEW GOOD VARIATION MODAL --- */}
      {paramDialog && (() => {
        const selGood = dbGoods.find(g => (g.goods_name || g.goodsName || "").trim().toUpperCase() === (form.goodsName || "").trim().toUpperCase());
        const existing = goodsParamValues(selGood, paramDialog.type);
        const typeLabel = paramDialog.type === "brand" ? t(lang, "purchase.brand_label", "Brand") : paramDialog.type === "size" ? t(lang, "purchase.size_label", "Size") : t(lang, "purchase.variety_label", "Variety");
        const title = paramDialog.type === "brand" ? t(lang, "purchase.add_new_brand", "Add New Brand") : paramDialog.type === "size" ? t(lang, "purchase.add_new_size", "Add New Size") : t(lang, "purchase.add_new_variety", "Add New Variety");
        return (
          <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/50 p-4" role="dialog" aria-modal="true" data-testid="pbk-param-dialog">
            <div dir={isRtl ? "rtl" : "ltr"} className="max-h-[calc(100dvh-2rem)] w-full max-w-md overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900">
              <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5 dark:border-slate-800">
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">{title}</h3>
                <button type="button" onClick={() => setParamDialog(null)} aria-label={t(lang, "common.close", "Close")} className="grid h-7 w-7 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"><X className="h-4 w-4" /></button>
              </div>
              <div className="space-y-3 p-5">
                <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 rounded-xl bg-slate-50 p-3 text-xs dark:bg-slate-800/60">
                  <dt className="text-slate-500">{t(lang, "pbk.goods_name", "Goods Name")}</dt>
                  <dd className="font-bold text-slate-900 dark:text-slate-100">{selGood?.goods_name || selGood?.goodsName || form.goodsName}</dd>
                  <dt className="text-slate-500">{t(lang, "purchase.th_hs_code", "HS Code")}</dt>
                  <dd className="font-mono font-semibold text-slate-800 dark:text-slate-200" dir="ltr">{selGood?.chs_code || selGood?.chsCode || form.hsCode || "—"}</dd>
                </dl>
                <div>
                  <p className="mb-1.5 text-[11px] font-bold text-slate-600 dark:text-slate-300">
                    {t(lang, "pbk.param_existing", "Already in Goods Management")} — {typeLabel} ({existing.length})
                  </p>
                  {existing.length === 0 ? (
                    <p className="text-[11px] text-slate-400">{t(lang, "pbk.param_none_yet", "None yet.")}</p>
                  ) : (
                    <ol className="flex max-h-32 flex-wrap gap-1.5 overflow-y-auto">
                      {existing.map((v, i) => (
                        <li key={v} className="rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
                          <span className="me-1 text-slate-400" dir="ltr">{i + 1}.</span>{v}
                        </li>
                      ))}
                    </ol>
                  )}
                </div>
                <div>
                  <label htmlFor="pbk-param-new" className="mb-1 block text-[11px] font-bold text-slate-700 dark:text-slate-300">
                    {t(lang, "pbk.param_new_value", "New value")} ({typeLabel} #{existing.length + 1})
                  </label>
                  <input
                    id="pbk-param-new"
                    autoFocus
                    value={paramDialog.value}
                    onChange={(e) => setParamDialog((d) => d && { ...d, value: e.target.value, error: "" })}
                    onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); submitParamDialog(); } }}
                    className="h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-sm font-semibold text-slate-900 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                  {paramDialog.error && <p className="mt-1 text-[11px] font-semibold text-rose-600">{paramDialog.error}</p>}
                </div>
              </div>
              <div className="flex justify-end gap-2 border-t border-slate-100 px-5 py-3 dark:border-slate-800">
                <button type="button" onClick={() => setParamDialog(null)} className="h-9 rounded-lg border border-slate-300 px-4 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200">{t(lang, "common.cancel", "Cancel")}</button>
                <button type="button" data-testid="pbk-param-save" onClick={submitParamDialog} className="h-9 rounded-lg bg-emerald-600 px-4 text-xs font-bold text-white hover:bg-emerald-700">{t(lang, "pbk.param_save_to_goods", "Save to Goods Management")}</button>
              </div>
            </div>
          </div>
        );
      })()}

      {customVariationModal && (
        <div className="fixed inset-0 z-[80] grid place-items-center bg-slate-950/70 p-4 backdrop-blur-sm">
          <div className="max-h-[calc(100dvh-2rem)] overflow-y-auto w-full max-w-xs rounded-xl border border-border bg-card shadow-2xl animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between px-5 py-4 border-b border-border">
              <div>
                <h3 className="text-sm font-bold tracking-tight text-foreground uppercase">
                  {t(lang, "purchase.wiz_add_good_variation", "Add Good Variation")}
                </h3>
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  {t(lang, "purchase.wiz_specify_size_brand", "Specify size/brand under selected good")}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCustomVariationModal(false)}
                className="text-muted-foreground hover:text-foreground transition-colors text-lg leading-none font-bold"
              >✕</button>
            </div>
            <div className="p-5 space-y-3">
              <div>
                <label className="block text-[11px] text-muted-foreground mb-1">{trUi("Goods Name")}</label>
                <input
                  type="text"
                  value={customVariationForm.goodsName}
                  disabled
                  className="w-full bg-muted border border-input rounded px-3 py-1.5 text-muted-foreground text-[11px] outline-none uppercase"
                />
              </div>

              <div>
                <label className="block text-[11px] text-muted-foreground mb-1">{trUi("Brand Name")} *</label>
                <input
                  type="text"
                  value={customVariationForm.brand}
                  onChange={(e) => setCustomVariationForm(p => ({ ...p, brand: e.target.value.toUpperCase() }))}
                  placeholder={t(lang, "purchase.wiz_ph_brand_example", "e.g. PREMIUM")}
                  className="w-full bg-background border border-input rounded px-3 py-1.5 text-foreground text-[11px] outline-none focus:border-primary uppercase"
                />
              </div>
              <div>
                <label className="block text-[11px] text-muted-foreground mb-1">{trUi("Size Specification")} *</label>
                <input
                  type="text"
                  value={customVariationForm.size}
                  onChange={(e) => setCustomVariationForm(p => ({ ...p, size: e.target.value.toUpperCase() }))}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      handleSaveCustomVariation();
                    }
                  }}
                  placeholder={t(lang, "purchase.wiz_ph_size_example", "e.g. 20/22")}
                  className="w-full bg-background border border-input rounded px-3 py-1.5 text-foreground text-[11px] outline-none focus:border-primary uppercase"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 px-5 pb-4">
              <button
                type="button"
                onClick={() => setCustomVariationModal(false)}
                className="px-4 py-1.5 text-[11px] rounded border border-input text-muted-foreground hover:text-foreground transition-colors"
              >{trUi("Cancel")}</button>
              <button
                type="button"
                onClick={handleSaveCustomVariation}
                className="px-4 py-1.5 text-[11px] rounded bg-primary text-primary-foreground font-semibold hover:opacity-90 transition-opacity"
              >{trUi("Save")}</button>
            </div>
          </div>
        </div>
      )}

      {/* --- CREATE NEW ACCOUNT MODAL --- */}
      {createAccountModalOpen && (
        <div className="fixed inset-0 z-[80] grid place-items-center bg-slate-950/70 p-4 backdrop-blur-sm">
          <div className="max-h-[calc(100dvh-2rem)] overflow-y-auto w-full max-w-sm rounded-xl border border-border bg-card shadow-2xl animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between px-5 py-4 border-b border-border">
              <div>
                <h3 className="text-sm font-bold tracking-tight text-foreground">
                  Create New {createAccountType === "purchase" ? "Supplier Account" : "Customer Account"}
                </h3>
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  Scope: {form.cityBranchId ? "City Branch" : form.countryBranchId ? "Main Branch" : form.countryId ? "Country Scope" : "Super Admin"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCreateAccountModalOpen(false)}
                className="text-muted-foreground hover:text-foreground transition-colors text-lg leading-none font-bold"
              >✕</button>
            </div>
            <div className="p-5 space-y-3">
              {createAccountError && (
                <div className="bg-destructive/10 border border-destructive/30 text-destructive text-[11px] rounded px-3 py-2">
                  {createAccountError}
                </div>
              )}

              <div>
                <label className="block text-[11px] text-muted-foreground mb-1">{trUi("Account Name")} *</label>
                <input
                  type="text"
                  value={createAccountForm.name}
                  onChange={(e) => setCreateAccountForm(p => ({ ...p, name: e.target.value }))}
                  placeholder={t(lang, "purchase.wiz_ph_account_name_example", "e.g. Haji Ahmad Dry Fruits")}
                  className="w-full bg-background border border-input rounded px-3 py-1.5 text-foreground text-[11px] outline-none focus:border-primary"
                />
              </div>

              <div className="flex flex-col sm:grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] text-muted-foreground mb-1">{trUi("Account Code")} *</label>
                  <input
                    type="text"
                    value={createAccountForm.code}
                    onChange={(e) => setCreateAccountForm(p => ({ ...p, code: e.target.value }))}
                    placeholder={t(lang, "purchase.wiz_ph_auto", "AUTO")}
                    className="w-full bg-background border border-input rounded px-3 py-1.5 text-foreground text-[11px] outline-none focus:border-primary font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-muted-foreground mb-1">{trUi("Currency")} *</label>
                  <select
                    value={createAccountForm.currency}
                    onChange={(e) => setCreateAccountForm(p => ({ ...p, currency: e.target.value }))}
                    className="w-full bg-background border border-input rounded px-3 py-1.5 text-foreground text-[11px] outline-none focus:border-primary"
                  >
                    {CURRENCY_OPTIONS.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex flex-col sm:grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] text-muted-foreground mb-1">{trUi("Account Category")} *</label>
                  <select
                    value={createAccountForm.kind}
                    onChange={(e) => setCreateAccountForm(p => ({ ...p, kind: e.target.value }))}
                    className="w-full bg-background border border-input rounded px-3 py-1.5 text-foreground text-[11px] outline-none focus:border-primary"
                  >
                    <option value="liability">{trUi("Liability")}</option>
                    <option value="asset">{trUi("Asset")}</option>
                    <option value="expense">{trUi("Expense")}</option>
                    <option value="income">{trUi("Income")}</option>
                    <option value="equity">{trUi("Equity")}</option>
                  </select>
                </div>
                <div className="flex items-center pt-5">
                  <label className="flex items-center gap-1.5 text-[11px] font-semibold text-foreground cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={createAccountForm.isControlAccount}
                      onChange={(e) => setCreateAccountForm(p => ({ ...p, isControlAccount: e.target.checked }))}
                      className="rounded border-input text-primary focus:ring-primary h-3.5 w-3.5"
                    />
                    {t(lang, "purchase.wiz_control_account", "Control Account")}
                  </label>
                </div>
              </div>

              <p className="text-[11px] text-muted-foreground/60">
                This account will be created under the selected country and branch scoping, and auto-selected.
              </p>
            </div>
            <div className="flex justify-end gap-2 px-5 pb-4">
              <button
                type="button"
                onClick={() => setCreateAccountModalOpen(false)}
                className="px-4 py-1.5 text-[11px] rounded border border-input text-muted-foreground hover:text-foreground transition-colors"
              >{trUi("Cancel")}</button>
              <button
                type="button"
                onClick={handleAddNewAccount}
                disabled={createAccountLoading}
                className="px-4 py-1.5 text-[11px] rounded bg-primary text-primary-foreground font-semibold hover:opacity-90 transition-opacity disabled:opacity-60"
              >
                {createAccountLoading ? "Saving…" : "Save Account"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* New Report Modal */}
      {isNewReportModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl overflow-hidden animate-in zoom-in-95 duration-200 flex flex-col max-h-[90vh]">
            {/* Modal Header */}
            <div className="flex items-center justify-between p-4 px-6 border-b border-slate-100 bg-slate-50/80">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-emerald-100 text-emerald-700">
                  <FileText className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="font-black text-sm uppercase tracking-wider text-slate-900">
                    {t(lang, "purchase.wiz_create_new_report", "Create Dynamic Report")}
                  </h3>
                  <p className="text-[11px] text-slate-500 font-medium">
                    {t(lang, "purchase.wiz_report_modal_sub", "Select an auto-populated template or write custom booking notes")}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsNewReportModalOpen(false)}
                className="text-slate-400 hover:text-slate-700 transition-colors p-1.5 rounded-lg hover:bg-slate-200/60"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 overflow-y-auto space-y-4 flex-1">
              {/* Template Selector Grid */}
              <div>
                <label className="text-[11px] font-black uppercase tracking-wider text-slate-700 mb-2 block flex items-center justify-between">
                  <span>{t(lang, "purchase.select_report_preset", "Choose Report Preset / Template")}</span>
                  <span className="text-[11px] font-semibold text-blue-600 lowercase">{t(lang, "purchase.auto_fills_data", "Auto-fills current booking data")}</span>
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <button
                    type="button"
                    onClick={() => handleSelectReportTemplate("payment")}
                    className={`flex flex-col items-start p-2.5 rounded-xl border text-left transition-all ${
                      selectedReportTemplate === "payment"
                        ? "bg-blue-50 border-blue-500 shadow-xs ring-1 ring-blue-400"
                        : "bg-slate-50/70 border-slate-200 hover:bg-slate-100 hover:border-slate-300"
                    }`}
                  >
                    <div className="flex items-center gap-1.5 mb-1">
                      <CreditCard className={`h-4 w-4 ${selectedReportTemplate === "payment" ? "text-blue-600" : "text-slate-500"}`} />
                      <span className={`text-[11px] font-black ${selectedReportTemplate === "payment" ? "text-blue-900" : "text-slate-800"}`}>
                        {t(lang, "purchase.tpl_payment", "Payment Terms")}
                      </span>
                    </div>
                    <span className="text-[11px] text-slate-500 leading-tight">
                      {t(lang, "purchase.tpl_payment_sub", "Advance, dates & total")}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleSelectReportTemplate("shipping")}
                    className={`flex flex-col items-start p-2.5 rounded-xl border text-left transition-all ${
                      selectedReportTemplate === "shipping"
                        ? "bg-emerald-50 border-emerald-500 shadow-xs ring-1 ring-emerald-400"
                        : "bg-slate-50/70 border-slate-200 hover:bg-slate-100 hover:border-slate-300"
                    }`}
                  >
                    <div className="flex items-center gap-1.5 mb-1">
                      <Truck className={`h-4 w-4 ${selectedReportTemplate === "shipping" ? "text-emerald-600" : "text-slate-500"}`} />
                      <span className={`text-[11px] font-black ${selectedReportTemplate === "shipping" ? "text-emerald-900" : "text-slate-800"}`}>
                        {t(lang, "purchase.tpl_shipping", "Loading & Route")}
                      </span>
                    </div>
                    <span className="text-[11px] text-slate-500 leading-tight">
                      {t(lang, "purchase.tpl_shipping_sub", "Ports, borders & ETA")}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleSelectReportTemplate("goods")}
                    className={`flex flex-col items-start p-2.5 rounded-xl border text-left transition-all ${
                      selectedReportTemplate === "goods"
                        ? "bg-amber-50 border-amber-500 shadow-xs ring-1 ring-amber-400"
                        : "bg-slate-50/70 border-slate-200 hover:bg-slate-100 hover:border-slate-300"
                    }`}
                  >
                    <div className="flex items-center gap-1.5 mb-1">
                      <Package className={`h-4 w-4 ${selectedReportTemplate === "goods" ? "text-amber-600" : "text-slate-500"}`} />
                      <span className={`text-[11px] font-black ${selectedReportTemplate === "goods" ? "text-amber-900" : "text-slate-800"}`}>
                        {t(lang, "purchase.tpl_goods", "Goods & Weight")}
                      </span>
                    </div>
                    <span className="text-[11px] text-slate-500 leading-tight">
                      {t(lang, "purchase.tpl_goods_sub", "Gross/Net wt & items")}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleSelectReportTemplate("custom")}
                    className={`flex flex-col items-start p-2.5 rounded-xl border text-left transition-all ${
                      selectedReportTemplate === "custom"
                        ? "bg-purple-50 border-purple-500 shadow-xs ring-1 ring-purple-400"
                        : "bg-slate-50/70 border-slate-200 hover:bg-slate-100 hover:border-slate-300"
                    }`}
                  >
                    <div className="flex items-center gap-1.5 mb-1">
                      <FileText className={`h-4 w-4 ${selectedReportTemplate === "custom" ? "text-purple-600" : "text-slate-500"}`} />
                      <span className={`text-[11px] font-black ${selectedReportTemplate === "custom" ? "text-purple-900" : "text-slate-800"}`}>
                        {t(lang, "purchase.tpl_custom", "Custom Blank")}
                      </span>
                    </div>
                    <span className="text-[11px] text-slate-500 leading-tight">
                      {t(lang, "purchase.tpl_custom_sub", "Blank report format")}
                    </span>
                  </button>
                </div>
              </div>

              {/* Live Preview Card */}
              {selectedReportTemplate === "payment" && (
                <div className="bg-blue-50/70 border border-blue-200 rounded-xl p-3 text-[11px] space-y-1.5 text-blue-950">
                  <div className="font-black uppercase tracking-wider text-[11px] text-blue-700 flex items-center gap-1.5">
                    <CreditCard className="h-3.5 w-3.5" /> {t(lang, "purchase.live_payment_snapshot", "Live Payment Snapshot")}
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                    <div className="bg-white/80 p-2 rounded-lg border border-blue-100">
                      <span className="text-[11px] text-slate-500 font-bold block">{t(lang, "purchase.f_payment_type", "Payment Type")}</span>
                      <span className="font-black text-slate-800">{form.paymentType || "N/A"}</span>
                    </div>
                    <div className="bg-white/80 p-2 rounded-lg border border-blue-100">
                      <span className="text-[11px] text-slate-500 font-bold block">{t(lang, "purchase.f_advance_percentage", "Advance %")}</span>
                      <span className="font-black text-blue-700">{form.advancePercent || 0}% ({form.advancePaymentDate || "N/A"})</span>
                    </div>
                    <div className="bg-white/80 p-2 rounded-lg border border-blue-100">
                      <span className="text-[11px] text-slate-500 font-bold block">{t(lang, "purchase.f_remaining_percentage", "Remaining %")}</span>
                      <span className="font-black text-amber-700">{Math.max(0, 100 - Number(form.advancePercent || 0))}% ({form.paymentDate || "N/A"})</span>
                    </div>
                    <div className="bg-white/80 p-2 rounded-lg border border-blue-100">
                      <span className="text-[11px] text-slate-500 font-bold block">{t(lang, "purchase.f_total_amount", "Order Total")}</span>
                      <span className="font-black text-emerald-700 font-mono">{form.currencyType || "USD"} {Number(reportTotals.grandPrimaryFinal || 0).toLocaleString()}</span>
                    </div>
                  </div>
                </div>
              )}

              {selectedReportTemplate === "shipping" && (
                <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-3 text-[11px] space-y-1.5 text-emerald-950">
                  <div className="font-black uppercase tracking-wider text-[11px] text-emerald-700 flex items-center gap-1.5">
                    <Truck className="h-3.5 w-3.5" /> {t(lang, "purchase.live_shipping_snapshot", "Live Route & Shipping Snapshot")}
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                    <div className="bg-white/80 p-2 rounded-lg border border-emerald-100">
                      <span className="text-[11px] text-slate-500 font-bold block">{t(lang, "purchase.f_shipping_mode", "Mode")}</span>
                      <span className="font-black text-slate-800">{form.shippingMode || "By Sea"}</span>
                    </div>
                    <div className="bg-white/80 p-2 rounded-lg border border-emerald-100">
                      <span className="text-[11px] text-slate-500 font-bold block">{t(lang, "purchase.f_loading_port", "Loading Port")}</span>
                      <span className="font-black text-slate-800 break-words block">{form.loadingPort || form.loadingBorder || "N/A"}</span>
                    </div>
                    <div className="bg-white/80 p-2 rounded-lg border border-emerald-100">
                      <span className="text-[11px] text-slate-500 font-bold block">{t(lang, "purchase.f_destination_port", "Destination Port")}</span>
                      <span className="font-black text-slate-800 break-words block">{form.receivingPort || form.receivedPort || "N/A"}</span>
                    </div>
                    <div className="bg-white/80 p-2 rounded-lg border border-emerald-100">
                      <span className="text-[11px] text-slate-500 font-bold block">{t(lang, "purchase.f_eta", "Expected ETA")}</span>
                      <span className="font-black text-emerald-700">{form.receivingDate || form.receivedDate || "N/A"}</span>
                    </div>
                  </div>
                </div>
              )}

              {selectedReportTemplate === "goods" && (
                <div className="bg-amber-50/70 border border-amber-200 rounded-xl p-3 text-[11px] space-y-1.5 text-amber-950">
                  <div className="font-black uppercase tracking-wider text-[11px] text-amber-700 flex items-center gap-1.5">
                    <Package className="h-3.5 w-3.5" /> {t(lang, "purchase.live_goods_snapshot", "Live Goods & Cargo Weight Snapshot")}
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                    <div className="bg-white/80 p-2 rounded-lg border border-amber-100">
                      <span className="text-[11px] text-slate-500 font-bold block">{t(lang, "purchase.f_total_items", "Total Lots")}</span>
                      <span className="font-black text-slate-800">{goodsEntries.length} Item(s)</span>
                    </div>
                    <div className="bg-white/80 p-2 rounded-lg border border-amber-100">
                      <span className="text-[11px] text-slate-500 font-bold block">{t(lang, "purchase.f_total_quantity", "Total Quantity")}</span>
                      <span className="font-black text-slate-800">{Number(reportTotals.totalQty || 0).toLocaleString()} {goodsEntries[0]?.qtyName || "Bags"}</span>
                    </div>
                    <div className="bg-white/80 p-2 rounded-lg border border-amber-100">
                      <span className="text-[11px] text-slate-500 font-bold block">{t(lang, "purchase.f_total_gross_wt", "Gross Weight")}</span>
                      <span className="font-black text-amber-800">{Number(reportTotals.totalGross || 0).toLocaleString()} KG</span>
                    </div>
                    <div className="bg-white/80 p-2 rounded-lg border border-amber-100">
                      <span className="text-[11px] text-slate-500 font-bold block">{t(lang, "purchase.f_total_net_wt", "Net Weight")}</span>
                      <span className="font-black text-emerald-700">{Number(reportTotals.totalNet || 0).toLocaleString()} KG</span>
                    </div>
                  </div>
                </div>
              )}

              {/* Form Inputs */}
              <form id="newReportModalForm" onSubmit={handleNewReportSubmit} className="space-y-3.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-[11px] font-black text-slate-700 mb-1 block uppercase tracking-wider">
                      {trUi("Report Name")} <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={newReportForm.name}
                      onChange={(e) => setNewReportForm({ ...newReportForm, name: e.target.value })}
                      className="flex h-9 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-1 text-xs font-bold text-slate-900 shadow-2xs transition-colors focus:border-blue-500 focus:bg-white focus:outline-none"
                      placeholder={t(lang, "purchase.wiz_ph_report_name_example", "e.g. Loading Report, Shipping Report")}
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-black text-slate-700 mb-1 block uppercase tracking-wider">
                      {trUi("Description")}
                    </label>
                    <input
                      type="text"
                      value={newReportForm.description}
                      onChange={(e) => setNewReportForm({ ...newReportForm, description: e.target.value })}
                      className="flex h-9 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-1 text-xs text-slate-800 shadow-2xs transition-colors focus:border-blue-500 focus:bg-white focus:outline-none"
                      placeholder={t(lang, "purchase.wiz_ph_optional_description", "Optional summary description")}
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[11px] font-black text-slate-700 block uppercase tracking-wider">
                      {trUi("Report Content & Notes")}
                    </label>
                    <span className="text-[11px] text-slate-400 font-medium">
                      {t(lang, "purchase.editable_report_hint", "Structured details above are loaded. Add remarks or edit freely.")}
                    </span>
                  </div>
                  <textarea
                    rows={8}
                    value={newReportForm.notes}
                    onChange={(e) => setNewReportForm({ ...newReportForm, notes: e.target.value })}
                    className="flex w-full rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs font-mono leading-relaxed text-slate-900 shadow-2xs transition-colors focus:border-blue-500 focus:bg-white focus:outline-none"
                    placeholder={t(lang, "purchase.wiz_ph_additional_notes", "Write or edit report details, payment conditions, goods specifications, and remarks...")}
                  />
                </div>
              </form>
            </div>

            {/* Modal Footer */}
            <div className="flex justify-end gap-2.5 p-4 px-6 border-t border-slate-100 bg-slate-50/80">
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsNewReportModalOpen(false)}
                className="h-9 px-4 text-xs font-bold text-slate-600 border-slate-200 hover:bg-slate-100"
              >
                {t(lang, "common.cancel", "Cancel")}
              </Button>
              <Button
                type="submit"
                form="newReportModalForm"
                className="h-9 px-5 bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs uppercase tracking-wider shadow-sm flex items-center gap-1.5"
              >
                <CheckCircle2 className="h-4 w-4" /> {t(lang, "purchase.wiz_create_and_save", "Create & Save Report")}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* --- CREATE NEW COMPANY MODAL --- */}
      {createCompanyModalOpen && (
        <div className="fixed inset-0 z-[80] grid place-items-center bg-slate-950/70 p-4 backdrop-blur-sm">
          <div className="max-h-[calc(100dvh-2rem)] overflow-y-auto w-full max-w-sm rounded-xl border border-border bg-card shadow-2xl animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between px-5 py-4 border-b border-border">
              <div>
                <h3 className="text-sm font-bold tracking-tight text-foreground">
                  {t(lang, "purchase.wiz_create_new_company", "Create New Company")}
                </h3>
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  {t(lang, "purchase.wiz_adding_to_company_registry", "Adding to Company Master Settings registry")}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCreateCompanyModalOpen(false)}
                className="text-muted-foreground hover:text-foreground transition-colors text-lg leading-none font-bold"
              >✕</button>
            </div>
            <div className="p-5 space-y-3">
              {createCompanyError && (
                <div className="bg-destructive/10 border border-destructive/30 text-destructive text-[11px] rounded px-3 py-2">
                  {createCompanyError}
                </div>
              )}

              <div>
                <label className="block text-[11px] text-muted-foreground mb-1">{trUi("Company Name")} *</label>
                <input
                  type="text"
                  value={createCompanyForm.name}
                  onChange={(e) => setCreateCompanyForm(p => ({ ...p, name: e.target.value }))}
                  placeholder={t(lang, "purchase.wiz_ph_company_example", "e.g. Apex Trading LLC")}
                  className="w-full bg-background border border-input rounded px-3 py-1.5 text-foreground text-[11px] outline-none focus:border-primary"
                />
              </div>

              <div>
                <label className="block text-[11px] text-muted-foreground mb-1">{trUi("Legal Name")}</label>
                <input
                  type="text"
                  value={createCompanyForm.legalName}
                  onChange={(e) => setCreateCompanyForm(p => ({ ...p, legalName: e.target.value }))}
                  placeholder={t(lang, "purchase.wiz_ph_company_legal_example", "e.g. Apex Imports (Optional)")}
                  className="w-full bg-background border border-input rounded px-3 py-1.5 text-foreground text-[11px] outline-none focus:border-primary"
                />
              </div>

              <div>
                <label className="block text-[11px] text-muted-foreground mb-1">{trUi("Base Currency")} *</label>
                <select
                  value={createCompanyForm.baseCurrency}
                  onChange={(e) => setCreateCompanyForm(p => ({ ...p, baseCurrency: e.target.value }))}
                  className="w-full bg-background border border-input rounded px-3 py-1.5 text-foreground text-[11px] outline-none focus:border-primary"
                >
                  {CURRENCY_OPTIONS.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>

              <p className="text-[11px] text-muted-foreground/60">
                This company will be saved to the master company registry and auto-selected for the current account.
              </p>
            </div>
            <div className="flex justify-end gap-2 px-5 pb-4">
              <button
                type="button"
                onClick={() => setCreateCompanyModalOpen(false)}
                className="px-4 py-1.5 text-[11px] rounded border border-input text-muted-foreground hover:text-foreground transition-colors"
              >{trUi("Cancel")}</button>
              <button
                type="button"
                onClick={handleAddNewCompany}
                disabled={createCompanyLoading}
                className="px-4 py-1.5 text-[11px] rounded bg-primary text-primary-foreground font-semibold hover:opacity-90 transition-opacity disabled:opacity-60"
              >
                {createCompanyLoading ? "Saving…" : "Save Company"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* --- TRANSFER CONFIRMATION MODAL --- */}
      {transferConfirmModal && (
        <div className="fixed inset-0 z-[150] grid place-items-center bg-slate-950/80 p-4 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="max-h-[calc(100dvh-2rem)] bg-white rounded-xl shadow-2xl overflow-y-auto w-full max-w-lg animate-in zoom-in-95 duration-200">
            <div className="bg-blue-900 text-white p-4 flex items-center justify-between border-b border-blue-800">
              <h2 className="font-black tracking-wider uppercase text-sm flex items-center gap-2">
                <FileSignature className="h-4 w-4 text-blue-300" /> {t(lang, "purchase.wiz_transfer_to_payment_module", "Transfer to Payment Module")}
              </h2>
              <button type="button" onClick={() => setTransferConfirmModal(false)} className="text-blue-300 hover:text-white transition">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-6 space-y-5 text-xs text-slate-800 bg-slate-50/50">
              <div className="flex items-start gap-3 bg-blue-50 text-blue-800 p-3 rounded-lg border border-blue-100">
                <CheckSquare className="h-5 w-5 shrink-0 mt-0.5 text-blue-600" />
                <p className="font-semibold leading-relaxed">
                  {trUi("You are about to transfer this Purchase Booking to the")} <strong>{trUi("Purchase Transfer Payment")}</strong> {trUi("module")}.
                  <br/><br/>
                  <em>{trUi("The transfer posts the booking through Business Roznamcha and then opens the selected payment flow.")}</em>
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="border border-slate-200 rounded p-2.5 bg-white shadow-sm flex justify-between items-center">
                  <span className="text-[11px] text-slate-500 font-bold uppercase tracking-wider">{trUi("Invoice No")}</span>
                  <div className="font-black font-mono text-slate-900">{form.purchaseOrderNo}</div>
                </div>
                <div className="border border-slate-200 rounded p-2.5 bg-white shadow-sm flex justify-between items-center">
                  <span className="text-[11px] text-slate-500 font-bold uppercase tracking-wider">{trUi("Base Entry No")}</span>
                  <div className="font-black font-mono text-slate-900">{savedOrderNo || t(lang, "purchase.wiz_pending_ellipsis", "Pending...")}</div>
                </div>
              </div>
            </div>

            <div className="bg-slate-100 border-t border-slate-200 p-4 flex justify-end gap-3 rounded-b-xl">
              <Button type="button" variant="outline" className="font-bold border-slate-300 text-slate-600" onClick={() => setTransferConfirmModal(false)}>
                {t(lang, "common.cancel", "Cancel")}
              </Button>
              <Button
                type="button"
                className="bg-emerald-600 hover:bg-emerald-700 text-white font-black px-6 shadow-md transition-all uppercase tracking-wider"
                disabled={savingOrder}
                onClick={() => {
                  setTransferConfirmModal(false);
                  handleTransfer();
                }}
              >
                {savingOrder ? "Processing..." : "Confirm & Transfer"}
              </Button>
            </div>
          </div>
        </div>
      )}
        </div>
      )}

      {tradeDocsOpen && (
        <TradeDocumentCenter
          open={tradeDocsOpen}
          onClose={() => setTradeDocsOpen(false)}
          initialDocType={tradeDocsInitialType}
          txnKind="purchase"
          source="purchase_order"
          record={{
            id: savedOrderId || undefined,
            purchase_order_no: form.purchaseOrderNo,
            purchase_contract_no: form.purchaseContractNo,
            currency_code: form.purchaseCurrency || form.currencyType,
            exchange_rate: form.exchangeRate,
            order_total: form.orderTotal,
            country_id: form.countryId,
            country_branch_id: form.countryBranchId,
            city_branch_id: form.cityBranchId,
            form_data: { form, goodsEntries },
          }}
          companyId={form.purchaseCompanyId || null}
          scope={{
            countryId: form.countryId || null,
            countryBranchId: form.countryBranchId || null,
            cityBranchId: form.cityBranchId || null,
          }}
        />
      )}

      {handoverModalOpen && (
        <TaskHandoverModal
          open={handoverModalOpen}
          onClose={() => setHandoverModalOpen(false)}
          orderReference={form.purchaseOrderNo || form.purchaseContractNo || "New Purchase Booking"}
          sourceTable="purchase_orders"
          sourceId={savedOrderId || form.purchaseOrderNo || undefined}
          targetUrl={
            savedOrderId
              ? `/dashboard/purchase/purchase-booking-journal-report?id=${savedOrderId}`
              : `/dashboard/purchase/purchase-booking-journal-report`
          }
          currentStage={activeTab}
          defaultTask="Verify Goods & Ledger Account"
          sourceCountryId={form.countryId}
          sourceCountryBranchId={form.countryBranchId}
          sourceCityBranchId={form.cityBranchId}
          domain="business"
          customerPartyName={form.purchaseAccountName || form.salesAccountName}
          lang={lang}
          onSuccess={() => {
            setHandoverModalOpen(false);
          }}
        />
      )}
    </div>
  );
}
