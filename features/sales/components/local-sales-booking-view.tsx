"use client";

/**
 * Local Sales — Sales Booking Order (dedicated 3-step screen).
 *
 * Owner package "Local Sales": a LOCAL sale has NO currency / exchange-rate
 * field, NO loading / receiving / shipping, NO container / B-L. Everything is in
 * the branch's local currency (shown only in Bill details). Country / Branch
 * Admins never see USD or exchange fields. Posting rule (next phase): Dr customer
 * account / Cr sales account; stock is deducted on transfer/post (owner rule).
 *
 * This file is the UI-first build: Step 1 Booking, Step 2 Goods, Step 3 Reports +
 * Dr/Cr ledger PREVIEW. Real data only (companies / accounts / stock / taxes from
 * the existing APIs); the demo ls_data.js from the prototype is never used. The
 * server-side posting / voucher / serial generation lands in a follow-up PR.
 */

import { printStore } from "@/lib/store/print-store";
import { BillReportLibraryPicker, keepBillReportText } from "@/components/reports/bill-report-library-picker";
import React, { forwardRef, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { SalesStockPanel } from "@/features/sales/components/sales-stock-panel";
import type { AvailableLot } from "@/lib/sales/available-lots";
import { basisDivisor, billedQty, lineWeights, perUnit, type PriceBasis } from "@/lib/sales/local-sale-line";
import { SearchSelect, type SearchSelectOption } from "@/components/ui/search-select";
import { UnifiedActionMenu } from "@/components/ui/unified-action-menu";
import { TradeDocumentCenter } from "@/features/reports/components/trade-document-center";
import { apiGet, apiPatch, apiPost } from "@/lib/api/client";
import { t } from "@/lib/i18n/ui";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { rtlLanguages } from "@/lib/i18n/languages";
import { accountInBookingScope, isCustomerAccount, isLocalSalesDebitAccount } from "@/lib/sales/ledger-scope";
import { autoLocalSalesReports, reportOrAuto } from "@/lib/sales/local-sales-auto-reports";
import {
  AlertTriangle, ArrowLeftRight, BookOpen, Boxes, Building2, Calculator, Check, CheckCircle2, ChevronLeft, ChevronRight, CreditCard, Eye, FileCheck2, FileText,
  Layers, Loader2, MapPin, NotebookPen, Package, Plus, Printer, Save, Search, Truck, UserRound, Users, X, Ban
} from "lucide-react";
import { cn } from "@/lib/utils";
import { bkCardClass } from "@/components/booking/booking-ui";
import { linePricing } from "@/lib/sales/booking-options";
// @ts-expect-error JSX view module
import * as shell from "@/features/sales/components/sales-booking-shell";
// @ts-expect-error JSX view module
import { SbkLotReport } from "@/features/sales/components/sales-booking-lot-report";
// @ts-expect-error JSX view module
import { SbkReportCards } from "@/features/sales/components/sales-booking-report-cards";
// @ts-expect-error JSX view module
import { SbkNumberPick, rememberNumber } from "@/features/sales/components/sales-booking-options";
import { LocalSalesStep5 } from "@/features/sales/components/local-sales-step5";
import { salesWorkflowDestination } from "@/lib/sales/payment-workflow";

// the same frame, cards and fields as Sales Booking (owner, 23 Dec 2026); only the entries are fewer
const { BookingStepFrame, SbkCard, SbkField, SbkPanelTitle, SbkRows, SbkSection, SbkTopBar, dividedText, priceUnitText, sbkInput, sbkLabel } = shell;
type CardRow = [string, React.ReactNode, { strong?: boolean }?];

type AccountRow = {
  id: string | null;
  accountCode: string;
  accountName: string;
  companyId: string | null;
  companyName: string;
  mobile?: string;
  email?: string;
  trn?: string;
  address?: string;
  kind?: string;
  countryId?: string | null;
  countryBranchId?: string | null;
  cityBranchId?: string | null;
  operationalDomain?: string | null;
  status?: string;
  category?: string | null;
  customerId?: string | null;
};

type GoodsItem = {
  key: string;
  goodsId: string | null;
  name: string;
  brand?: string;
  size?: string;
  hsCode?: string;
  lot?: string;
  warehouse?: string;
  qty: number;
  unit: string;
  grossKg: number;
  netKg: number;
  unitPrice: number;
  freight: number;
  taxName?: string;
  taxPct: number;
  // real sellable-stock lot refs — drive the server-side stock deduction on transfer
  lotNo?: string;
  lotId?: string | null;
  stockSource?: string;
  availableQty?: number;
  warehouseId?: string | null;
  countryId?: string | null;
  origin?: string;
  purchaseAccountNo?: string;
  purchaseAccountName?: string;
  /** weights of ONE unit (from the lot) and how the price is counted — per unit, per KG, per Ton or per custom KG */
  grossPerUnit?: number;
  netPerUnit?: number;
  priceBasis?: PriceBasis;
  divisor?: number;
};

/** A sellable stock lot (local purchase or warehouse balance) offered in Step 2. */
type StockLot = {
  id: string;
  lotNo: string;
  lotId: string | null;
  source: string;
  goodsId: string | null;
  name: string;
  brand?: string;
  size?: string;
  hsCode?: string;
  warehouse?: string;
  warehouseId?: string | null;
  countryId?: string | null;
  available: number;
  unit: string;
  coursePrice: number;
  origin?: string;
  netWeight?: number;
  purchaseAccountNo?: string;
  purchaseAccountName?: string;
  totalQty?: number;
  soldQty?: number;
  grossPerUnit?: number;
  netPerUnit?: number;
};

/** Server posting result — voucher / Rojnamcha / serials generated on transfer. */
type PostedResult = {
  salesOrderNo?: string;
  voucherNo?: string;
  superAdminSerial?: string;
  countrySerial?: string;
  branchSerial?: string;
  debitSerial?: string;
  creditSerial?: string;
};

type SessionInfo = {
  user?: { id?: string; email?: string | null; fullName?: string | null };
  roles?: string[];
  scopes?: {
    isSuperAdmin?: boolean;
    summary?: { level?: string | null; scopeLabel?: string | null; countryId?: string | null; branchCountryId?: string | null; countryBranchId?: string | null; cityBranchId?: string | null };
  };
};

const fmt = (n: number) =>
  Number.isFinite(n) ? n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "0.00";

const todayIso = () => new Date().toISOString().slice(0, 10);

function lineSubtotal(it: GoodsItem) {
  return billedQty(it) * it.unitPrice + (it.freight || 0);
}
function lineTax(it: GoodsItem) {
  return (lineSubtotal(it) * (it.taxPct || 0)) / 100;
}
// Local sale has NO custom duty (owner spec): final = subtotal + tax.
function lineFinal(it: GoodsItem) {
  return lineSubtotal(it) + lineTax(it);
}

/** report card field → record_translations field (lib/i18n/sales-order-translations.ts) */
const REPORT_FIELD_KEY: Record<string, string> = { loadingReport: "loading_report", paymentReport: "payment_report", orderReportRemarks: "quantity_report", finalBookingReport: "final_report" };

/** One saved goods line (Local Sales or Sales Booking shape) → a Local Sales goods row. */

export function goodsItemFromSaved(g: any, i: number): GoodsItem {
  const n = (v: unknown) => { const x = Number(v); return Number.isFinite(x) ? x : 0; };
  return {
    key: `saved-${i}-${g?.stockLotNo || g?.lotNo || g?.goodsId || i}`,
    goodsId: g?.goodsId ?? null, name: g?.goodsName || g?.productName || "",
    brand: g?.brand || "", size: g?.size || "", hsCode: g?.hsCode || "",
    lot: g?.stockLotNo || g?.lotNo || g?.allotName || "", warehouse: g?.warehouseName || g?.warehouse || "",
    qty: n(g?.qtyNo ?? g?.quantity), unit: g?.qtyName || g?.unit || "kg",
    grossKg: n(g?.grossWeight), netKg: n(g?.netWeight),
    unitPrice: n(g?.coursePrice ?? g?.rateLocal ?? g?.rateOriginal), freight: n(g?.freight),
    taxName: g?.taxName || "", taxPct: n(g?.vatRate),
    lotNo: g?.stockLotNo || g?.lotNo || "", lotId: g?.selectedLotId ?? null,
    stockSource: g?.stockSource || g?.saleSource || "", warehouseId: g?.warehouseId ?? null,
    origin: g?.origin || "",
    grossPerUnit: n(g?.grossPerUnit), netPerUnit: n(g?.netPerUnit),
    priceBasis: (["unit", "kg", "ton", "custom"].includes(g?.priceBasis) ? g.priceBasis : "unit") as PriceBasis,
    divisor: n(g?.divideKgs),
  };
}

export function LocalSalesBookingView({ lang: langProp, orderId }: { lang?: string; orderId?: string }) {
  const activeLang = useActiveLanguage();
  const lang = (activeLang !== "en" ? activeLang : (langProp as any)) || activeLang;
  const router = useRouter();
  const isRtl = rtlLanguages.includes(lang as any);
  const tt = useCallback((key: string, fallback: string) => t(lang as any, key as any, fallback), [lang]);

  const [session, setSession] = useState<SessionInfo | null>(null);
  const [accounts, setAccounts] = useState<AccountRow[]>([]);
  const [goods, setGoods] = useState<StockLot[]>([]);
  const [taxes, setTaxes] = useState<Array<{ id: string; name: string; pct: number; country: string }>>([]);

  const [step, setStep] = useState(1);

  // Step 1 state
  const [customerAccId, setCustomerAccId] = useState("");
  const [salesAccId, setSalesAccId] = useState("");
  const [deliveryType, setDeliveryType] = useState("warehouse_transfer");
  const [deliveryDate, setDeliveryDate] = useState(todayIso());
  const [deliverTo, setDeliverTo] = useState("customer_wh");
  const [costPaidBy, setCostPaidBy] = useState("seller");
  const [paymentCondition, setPaymentCondition] = useState("cash");
  const [payBy, setPayBy] = useState("cash");
  const [payBankName, setPayBankName] = useState("");
  const [payRef, setPayRef] = useState("");
  const [chequeNo, setChequeNo] = useState("");
  const [chequeDate, setChequeDate] = useState("");
  const [chequeBank, setChequeBank] = useState("");
  const [cashPayDate, setCashPayDate] = useState(todayIso());
  const [creditDays, setCreditDays] = useState(30);
  const [creditFrom, setCreditFrom] = useState(todayIso());
  const [advancePct, setAdvancePct] = useState(0);
  const [advancePayDate, setAdvancePayDate] = useState(todayIso());
  const [remainingPayDate, setRemainingPayDate] = useState(todayIso());
  const [invoiceRef, setInvoiceRef] = useState("");
  const [invoiceDue, setInvoiceDue] = useState(todayIso());
  const [brokerYes, setBrokerYes] = useState(false);
  const [brokerAccId, setBrokerAccId] = useState("");
  const [remarks, setRemarks] = useState("");

  // Step 2 state
  const [items, setItems] = useState<GoodsItem[]>([]);
  const [draft, setDraft] = useState<Partial<GoodsItem>>({ qty: 0, unit: "kg", grossKg: 0, netKg: 0, grossPerUnit: 0, netPerUnit: 0, priceBasis: "unit", divisor: 0, unitPrice: 0, freight: 0, taxPct: 0 });
  const [taxOn, setTaxOn] = useState(false);
  const [rowDetail, setRowDetail] = useState<{ it: GoodsItem; mode: "view" | "check" } | null>(null);

  // Step 3 state
  const [deliveryReport, setDeliveryReport] = useState("");
  const [paymentReport, setPaymentReport] = useState("");
  const [goodsReport, setGoodsReport] = useState("");
  const [billReport, setBillReport] = useState("");
  /** the report texts as they stand in the saved bill (Saved / Not Saved chips) */
  const [savedReports, setSavedReports] = useState<Record<string, string>>({});
  // the saved trusted translations of this bill (record_translations); a report shows in the chosen language while its
  // text is the one that was saved (a report being re-written shows as typed)
  const [reportTranslations, setReportTranslations] = useState<Record<string, Record<string, string>>>({});
  const inLang = (field: string, text: string, savedText: string | undefined) => {
    const t = lang !== "en" && text && text === savedText ? String(reportTranslations[field]?.[lang] ?? "").trim() : "";
    return t || text;
  };

  const [bookingDate, setBookingDate] = useState(todayIso());

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const s = await apiGet<SessionInfo>("/api/erp/auth/session");
        if (active) setSession(s);
      } catch { /* ignore */ }
      try {
        const res = await apiGet<any>("/api/erp/accounting/accounts?limit=1000");
        const rows = (res?.accounts ?? res?.data?.accounts ?? []) as any[];
        if (active) setAccounts(rows.map((a) => ({
          id: a.id ?? null,
          accountCode: a.code || a.account_number || "",
          accountName: a.name || "",
          companyId: a.company_id ?? a.companyId ?? null,
          companyName: a.company_name || a.companyName || a.company?.name || "",
          mobile: a.customers?.mobile || a.mobile || "",
          email: a.customers?.email || a.email || "",
          trn: a.gst_trn || a.trn || a.customers?.gst_trn || "",
          address: a.address || a.customers?.address || "",
          kind: (a.kind || "").toLowerCase(),
          countryId: a.country_id ?? null,
          countryBranchId: a.country_branch_id ?? null,
          cityBranchId: a.city_branch_id ?? null,
          operationalDomain: a.operational_domain ?? null,
          status: String(a.status || "").toLowerCase(),
          category: a.category ?? null,
          customerId: a.customer_id ?? null,
        })));
      } catch { /* ignore */ }
      try {
        // Real sellable stock only — local purchases first, then warehouse balances.
        // Each lot carries the id the server needs to DEDUCT the stock on transfer.
        const mapLot = (l: any, source: string): StockLot => ({
          id: String(l.lotId || l.id || l.lotNo),
          lotNo: l.lotNo || "",
          lotId: l.lotId ?? l.id ?? null,
          source,
          goodsId: l.goodsId ?? null,
          name: l.goodsName || "",
          brand: l.brand || "",
          size: l.size || "",
          hsCode: l.hsCode || "",
          warehouse: l.warehouseName || l.location || "",
          warehouseId: l.warehouseId ?? null,
          countryId: l.countryId ?? null,
          available: Number(l.remainingQty ?? l.availableQty ?? 0) || 0,
          unit: l.qtyName || "kg",
          coursePrice: Number(l.coursePrice ?? 0) || 0,
          origin: l.origin || "",
          netWeight: Number(l.netWeight ?? 0) || 0,
          purchaseAccountNo: l.purchaseAccountNo || "",
          purchaseAccountName: l.purchaseAccountName || "",
          totalQty: Number(l.totalQty ?? 0) || 0,
          soldQty: Number(l.soldQty ?? 0) || 0,
          grossPerUnit: Number(l.grossPerUnit ?? 0) || 0,
          netPerUnit: Number(l.netPerUnit ?? 0) || perUnit(l.netWeight, l.availableQty ?? l.remainingQty),
        });
        // local purchases, the Goods Transfer Journal warehouse stock (the same stock Sales Booking sells) and the
        // older warehouse balances — one lot is listed once.
        const [localRes, whAllRes, whRes] = await Promise.all([
          apiGet<any>("/api/erp/sales/available-lots?source=local&limit=500").catch(() => null),
          apiGet<any>("/api/erp/sales/available-lots?source=warehouse_all&limit=500").catch(() => null),
          apiGet<any>("/api/erp/sales/available-lots?source=warehouse&limit=500").catch(() => null),
        ]);
        const read = (r: any, source: string) => ((r?.lots ?? r?.data?.lots ?? []) as any[]).map((l) => mapLot(l, l.source || source));
        const seen = new Set<string>();
        const all = [...read(localRes, "local"), ...read(whAllRes, "warehouse_all"), ...read(whRes, "warehouse")]
          .filter((l) => l.available > 0)
          .filter((l) => { const k = `${l.source}|${l.lotNo}|${l.id}`; if (seen.has(k)) return false; seen.add(k); return true; });
        if (active) setGoods(all);
      } catch { /* ignore */ }
      try {
        const res = await apiGet<any>("/api/erp/master-data/taxes?limit=200");
        const rows = (res?.taxes ?? res?.data?.taxes ?? res?.data ?? []) as any[];
        if (active) setTaxes(rows.map((x) => ({ id: x.id, name: x.taxName || x.name || x.tax_name || "", pct: Number(x.taxPct ?? x.rate ?? x.percentage ?? x.pct ?? 0) || 0, country: x.countryName || "" })));
      } catch { /* ignore */ }
    })();
    return () => { active = false; };
  }, []);

  const isSuperAdmin = Boolean(session?.scopes?.isSuperAdmin || (session?.roles ?? []).includes("super_admin"));
  // Same roles the server allows to edit a posted bill (the server decides; this only opens the screen for them).
  const canEditPosted = isSuperAdmin || (session?.roles ?? []).some((r) => r === "admin" || r === "country_admin");
  const canCancelPosted = isSuperAdmin || (session?.roles ?? []).some((r) => ["business_super_admin", "country_admin", "main_branch_admin", "city_branch_admin"].includes(r));
  const roleLabel = isSuperAdmin
    ? tt("ls.role_super", "Super Admin")
    : (session?.roles ?? []).some((r) => r.includes("country"))
      ? tt("ls.role_country", "Country Admin")
      : tt("ls.role_branch", "Branch Admin");

  // Full party details for the cards and the bill: the account's address / contact and its linked company (name, TRN, address).
  const [profiles, setProfiles] = useState<Record<string, Partial<AccountRow> & { companyTrn?: string; companyAddress?: string }>>({});
  useEffect(() => {
    const ids = [customerAccId, salesAccId].filter((x) => x && !profiles[x]);
    if (!ids.length) return;
    let active = true;
    apiGet<any>(`/api/erp/accounting/account-profile?ids=${ids.map(encodeURIComponent).join(",")}&lang=${encodeURIComponent(lang)}`)
      .then((res) => {
        const list = (res?.profiles ?? res?.data?.profiles ?? []) as any[];
        if (active && list.length) setProfiles((prev) => ({ ...prev, ...Object.fromEntries(list.map((p) => [p.id, p])) }));
      })
      .catch(() => { /* cards keep the account list values */ });
    return () => { active = false; };
  }, [customerAccId, salesAccId, profiles]);
  const withProfile = useCallback((a: AccountRow | undefined | null): AccountRow | null => {
    if (!a) return null;
    const p = (a.id && profiles[a.id]) || {};
    return {
      ...a,
      companyName: a.companyName || p.companyName || "",
      trn: a.trn || p.companyTrn || "",
      address: a.address || p.address || p.companyAddress || "",
      mobile: a.mobile || p.mobile || "",
      email: a.email || p.email || "",
    };
  }, [profiles]);
  const customerAcc = useMemo(() => withProfile(accounts.find((a) => a.id === customerAccId)), [accounts, customerAccId, withProfile]);
  const salesAcc = useMemo(() => withProfile(accounts.find((a) => a.id === salesAccId)), [accounts, salesAccId, withProfile]);
  const brokerAcc = useMemo(() => accounts.find((a) => a.id === brokerAccId) || null, [accounts, brokerAccId]);

  const branchCurrency = "AED"; // local branch currency; server scopes the real one per branch
  const branchName = tt("ls.your_branch", "Your Branch");

  // The user's own scope (country / main branch / city branch; all empty for a global Super Admin). The accounts API already
  // returns only accounts the user may see; the shared Sales rule (lib/sales/ledger-scope.ts) keeps the business accounts of
  // this scope — an account tied to another branch or country, or to the shipping side only, is not offered.
  const userScope = useMemo(() => {
    // The summary also names a default branch for wider logins (display only), so each level keeps only its own levels:
    // a Country Admin sees the whole country, a Main Branch user that main branch, a city-branch user that city branch.
    const sm = session?.scopes?.summary;
    // Levels from resolveReportScope: "global" | "country" (Country or Main Branch) | "branch" (city branch).
    const level = sm?.level ?? null;
    const branchLevel = level === "branch";
    return {
      countryId: level && level !== "global" ? sm?.countryId || sm?.branchCountryId || null : null,
      countryBranchId: branchLevel || (level === "country" && sm?.scopeLabel === "Main Branch") ? sm?.countryBranchId || null : null,
      cityBranchId: branchLevel ? sm?.cityBranchId || null : null,
    };
  }, [session]);

  const accountOptions = useCallback((filterKinds?: string[], only?: (a: AccountRow) => boolean): SearchSelectOption[] =>
    accounts
      .filter((a) => a.id && a.status === "active" && accountInBookingScope(a, userScope) && (!only || only(a)))
      .filter((a) => !filterKinds || filterKinds.length === 0 || filterKinds.some((k) => (a.kind || "").includes(k)))
      .map((a) => ({
        value: a.id || "",
        label: `${a.accountCode ? a.accountCode + " · " : ""}${a.accountName}${a.companyName ? ` (${a.companyName})` : ""}`,
      })), [accounts, userScope]);

  // A warehouse-transfer debit is additionally allowed only within the seller’s Business scope.
  const sellingScope = useMemo(() => ({
    countryId: salesAcc?.countryId || userScope.countryId,
    countryBranchId: salesAcc?.countryBranchId || userScope.countryBranchId,
    cityBranchId: salesAcc?.cityBranchId || userScope.cityBranchId,
  }), [salesAcc, userScope]);

  // Customer (Dr): every customer account of this country, plus scoped warehouse accounts for warehouse transfer.
  const customerOptions: SearchSelectOption[] = useMemo(() =>
    accounts
      .filter((a) => a.id && a.status === "active" && isLocalSalesDebitAccount(a, deliveryType, sellingScope) && accountInBookingScope(a, sellingScope))
      .filter((a) => !userScope.countryId || !a.countryId || a.countryId === userScope.countryId)
      .map((a) => ({
        value: a.id || "",
        label: `${a.accountCode ? a.accountCode + " · " : ""}${a.accountName}${a.companyName ? ` (${a.companyName})` : ""}`,
      })), [accounts, userScope, deliveryType, sellingScope]);
  const debitAccountEligible = customerOptions.some((option) => option.value === customerAccId);

  // Seller / Sales (Cr): this branch's accounts — the accounts its stock was purchased into come first.
  const purchaseAccountCodes = useMemo(() => new Set(goods.map((g) => g.purchaseAccountNo).filter(Boolean) as string[]), [goods]);
  const sellerOptions: SearchSelectOption[] = useMemo(() => {
    const list = accounts.filter((a) => a.id && a.status === "active" && accountInBookingScope(a, userScope));
    const bought = list.filter((a) => a.accountCode && purchaseAccountCodes.has(a.accountCode));
    const isTradeAccount = (a: AccountRow) => String(a.category || "").trim().toLowerCase() === "p/s";
    const rest = list
      .filter((a) => !(a.accountCode && purchaseAccountCodes.has(a.accountCode)) && (isTradeAccount(a) || !isCustomerAccount(a)))
      .sort((a, b) => Number(isTradeAccount(b)) - Number(isTradeAccount(a)));
    const label = (a: AccountRow) => `${a.accountCode ? a.accountCode + " · " : ""}${a.accountName}${a.companyName ? ` (${a.companyName})` : ""}`;
    return [
      ...bought.map((a) => ({ value: a.id || "", label: label(a), description: tt("ls.purchased_stock_account", "Purchase account of this branch's stock") })),
      ...rest.map((a) => ({ value: a.id || "", label: label(a) })),
    ];
  }, [accounts, userScope, purchaseAccountCodes, tt]);

  // Step 2: choose the warehouse first; the item list then shows that warehouse's stock only (display filter, same lots).
  const [warehouseFilter, setWarehouseFilter] = useState("");
  const warehouseNames = useMemo(() => Array.from(new Set(goods.map((g) => g.warehouse).filter(Boolean))).sort(), [goods]);
  const [showA4, setShowA4] = useState(false);
  const goodsOptions: SearchSelectOption[] = useMemo(() =>
    goods.filter((g) => !warehouseFilter || g.warehouse === warehouseFilter).map((g) => ({
      value: g.id,
      label: `${g.name}${g.brand ? " · " + g.brand : ""}${g.lotNo ? " · " + g.lotNo : ""} · ${tt("ls.avail", "avail")} ${fmt(g.available)} ${g.unit}`,
    })), [goods, tt, warehouseFilter]);

  // ---- amounts (local currency) ----
  const totals = useMemo(() => {
    const sub = items.reduce((s, it) => s + lineSubtotal(it), 0);
    const tax = items.reduce((s, it) => s + lineTax(it), 0);
    const grand = items.reduce((s, it) => s + lineFinal(it), 0);
    const netKg = items.reduce((s, it) => s + (it.netKg || 0), 0);
    const grossKg = items.reduce((s, it) => s + (it.grossKg || 0), 0);
    const qty = items.reduce((s, it) => s + (it.qty || 0), 0);
    return { sub, tax, grand, netKg, grossKg, qty };
  }, [items]);

  const creditToDate = useMemo(() => {
    const d = new Date(creditFrom);
    if (isNaN(d.getTime())) return "";
    d.setDate(d.getDate() + Number(creditDays || 0));
    return d.toISOString().slice(0, 10);
  }, [creditFrom, creditDays]);

  const advanceAmount = useMemo(() => (totals.grand * (advancePct || 0)) / 100, [totals.grand, advancePct]);
  const remainingAmount = useMemo(() => totals.grand - advanceAmount, [totals.grand, advanceAmount]);

  /** Quantity × per-unit KG → the line's total gross / net KG. */
  function withWeights(d: Partial<GoodsItem>): Partial<GoodsItem> {
    const w = lineWeights(Number(d.qty) || 0, Number(d.grossPerUnit) || 0, Number(d.netPerUnit) || 0);
    return { ...d, grossKg: w.grossKg, netKg: w.netKg };
  }
  const draftLot = useMemo(() => goods.find((x) => x.id === draft.goodsId) || null, [goods, draft.goodsId]);
  const draftBilled = billedQty({ qty: Number(draft.qty) || 0, netKg: Number(draft.netKg) || 0, priceBasis: draft.priceBasis, divisor: draft.divisor });
  const draftAmount = draftBilled * (Number(draft.unitPrice) || 0);

  function addItem() {
    if (!draft.goodsId || !draft.name) return;
    const lot = goods.find((x) => x.id === draft.goodsId) || null;
    const qty = Number(draft.qty) || 0;
    const avail = lot?.available ?? draft.availableQty ?? Number.POSITIVE_INFINITY;
    if (!(qty > 0)) { setItemError(tt("ls.err_qty", "Enter a quantity greater than zero.")); return; }
    if (qty > avail) { setItemError(tt("ls.err_overstock", "Quantity exceeds available stock ({n}).").replace("{n}", fmt(avail))); return; }
    setItemError("");
    const it: GoodsItem = {
      key: `${Date.now()}`,
      goodsId: lot?.goodsId ?? null,
      name: draft.name || "",
      brand: draft.brand, size: draft.size, hsCode: draft.hsCode, lot: draft.lot, warehouse: draft.warehouse,
      qty, unit: draft.unit || "kg",
      grossKg: Number(draft.grossKg) || 0, netKg: Number(draft.netKg) || 0,
      unitPrice: Number(draft.unitPrice) || 0, freight: Number(draft.freight) || 0,
      taxName: taxOn ? draft.taxName : undefined, taxPct: taxOn ? Number(draft.taxPct) || 0 : 0,
      lotNo: draft.lotNo, lotId: draft.lotId ?? null, stockSource: draft.stockSource,
      availableQty: draft.availableQty, warehouseId: draft.warehouseId ?? null, countryId: draft.countryId ?? null,
      origin: draft.origin, purchaseAccountNo: draft.purchaseAccountNo, purchaseAccountName: draft.purchaseAccountName,
      grossPerUnit: Number(draft.grossPerUnit) || 0, netPerUnit: Number(draft.netPerUnit) || 0,
      priceBasis: draft.priceBasis || "unit", divisor: Number(draft.divisor) || 0,
    };
    if (it.priceBasis !== "unit" && !(billedQty(it) > 0)) { setItemError(tt("ls.err_basis", "Enter the net weight and the KG to divide by.")); return; }
    setItems((prev) => [...prev, it]);
    rememberNumber("qty", qty);
    setDraft({ qty: 0, unit: "kg", grossKg: 0, netKg: 0, grossPerUnit: 0, netPerUnit: 0, priceBasis: "unit", divisor: 0, unitPrice: 0, freight: 0, taxPct: 0 });
    setTaxOn(false);
  }

  // 3-dot row menu: Edit loads the line back into the Step-2 form, Delete removes it.
  function editItem(it: GoodsItem) {
    setItems((prev) => prev.filter((x) => x.key !== it.key));
    setDraft({
      goodsId: it.lotId || it.goodsId || "", name: it.name, brand: it.brand, size: it.size, hsCode: it.hsCode,
      lot: it.lot, warehouse: it.warehouse, qty: it.qty, unit: it.unit, grossKg: it.grossKg, netKg: it.netKg,
      unitPrice: it.unitPrice, freight: it.freight, taxName: it.taxName, taxPct: it.taxPct,
      lotNo: it.lotNo, lotId: it.lotId ?? null, stockSource: it.stockSource,
      availableQty: it.availableQty, warehouseId: it.warehouseId ?? null, countryId: it.countryId ?? null,
      grossPerUnit: it.grossPerUnit || (it.qty ? it.grossKg / it.qty : 0), netPerUnit: it.netPerUnit || (it.qty ? it.netKg / it.qty : 0),
      priceBasis: it.priceBasis || "unit", divisor: it.divisor || 0,
    });
    setTaxOn((it.taxPct || 0) > 0);
    setStep(2);
    setRowDetail(null);
  }

  function pickGoods(id: string) {
    const g = goods.find((x) => x.id === id);
    if (!g) { setDraft((d) => ({ ...d, goodsId: id })); return; }
    setItemError("");
    setDraft((d) => ({
      ...d, goodsId: id, name: g.name, brand: g.brand, size: g.size, hsCode: g.hsCode,
      lot: g.lotNo, warehouse: g.warehouse, unit: g.unit || "kg",
      unitPrice: g.coursePrice || d.unitPrice || 0,
      lotNo: g.lotNo, lotId: g.lotId, stockSource: g.source,
      availableQty: g.available, warehouseId: g.warehouseId, countryId: g.countryId,
      origin: g.origin, purchaseAccountNo: g.purchaseAccountNo, purchaseAccountName: g.purchaseAccountName,
      grossPerUnit: g.grossPerUnit || 0, netPerUnit: g.netPerUnit || 0, ...lineWeights(Number(d.qty) || 0, g.grossPerUnit || 0, g.netPerUnit || 0),
    }));
  }

  // "Open stock" — the same Select Stock panel Sales Booking uses (warehouse / booking / export / endorse / journal).
  const [stockPanelOpen, setStockPanelOpen] = useState(false);
  function pickPanelLot(l: AvailableLot) {
    const lot: StockLot = {
      id: String(l.lotId || l.id || l.lotNo), lotNo: l.lotNo || "", lotId: l.lotId ?? l.id ?? null, source: l.source,
      goodsId: l.goodsId ?? null, name: l.goodsName || "", brand: l.brand || "", size: l.size || "", hsCode: l.hsCode || "",
      warehouse: l.warehouseName || l.location || "", warehouseId: l.warehouseId ?? null, countryId: l.countryId ?? null,
      available: Number(l.remainingQty ?? l.availableQty ?? 0) || 0, unit: l.qtyName || "kg", coursePrice: Number(l.coursePrice ?? 0) || 0,
      origin: l.origin || "", netWeight: Number(l.netWeight ?? 0) || 0,
      purchaseAccountNo: l.purchaseAccountNo || "", purchaseAccountName: l.purchaseAccountName || "",
      totalQty: Number(l.totalQty ?? 0) || 0, soldQty: Number(l.soldQty ?? 0) || 0,
      grossPerUnit: Number(l.grossPerUnit ?? 0) || 0,
      netPerUnit: Number(l.netPerUnit ?? 0) || perUnit(l.netWeight, l.availableQty ?? l.remainingQty),
    };
    setGoods((prev) => (prev.some((x) => x.id === lot.id) ? prev : [lot, ...prev]));
    setItemError("");
    setDraft((d) => ({
      ...d, goodsId: lot.id, name: lot.name, brand: lot.brand, size: lot.size, hsCode: lot.hsCode,
      lot: lot.lotNo, warehouse: lot.warehouse, unit: lot.unit || "kg", unitPrice: lot.coursePrice || d.unitPrice || 0,
      lotNo: lot.lotNo, lotId: lot.lotId, stockSource: lot.source, availableQty: lot.available,
      warehouseId: lot.warehouseId, countryId: lot.countryId, origin: lot.origin,
      purchaseAccountNo: lot.purchaseAccountNo, purchaseAccountName: lot.purchaseAccountName,
      grossPerUnit: lot.grossPerUnit || 0, netPerUnit: lot.netPerUnit || 0, ...lineWeights(Number(d.qty) || 0, lot.grossPerUnit || 0, lot.netPerUnit || 0),
    }));
    setStockPanelOpen(false);
  }

  // ─── Edit: an existing Local Sale opens here, in its own form (not in Sales Booking) ───
  const [editLoaded, setEditLoaded] = useState<{ order: any } | null>(null);
  const [editError, setEditError] = useState("");
  const [editLocked, setEditLocked] = useState(false);
  useEffect(() => {
    if (!orderId) return;
    let active = true;
    apiGet<{ order: any }>(`/api/erp/sales/orders/${encodeURIComponent(orderId)}`)
      .then((res) => { if (active && res?.order) setEditLoaded({ order: res.order }); })
      .catch((e: any) => { if (active) setEditError(e?.message || "Could not load the booking."); });
    return () => { active = false; };
  }, [orderId]);
  const editApplied = useRef(false);
  useEffect(() => {
    if (!editLoaded || editApplied.current || accounts.length === 0) return;
    editApplied.current = true;
    const o = editLoaded.order;
    if (o.order_date) setBookingDate(String(o.order_date).slice(0, 10));
    const data = o.form_data || {};
    const f = data.form || {};
    const findAcc = (id: unknown, code: unknown) =>
      accounts.find((a) => (id && a.id === id) || (code && a.accountCode === code))?.id || "";
    setCustomerAccId(findAcc(f.customerAccountId || o.customer_account_id, f.customerAccountNo));
    setSalesAccId(findAcc(f.salesAccountId, f.salesAccountNo));
    if (f.deliveryType) setDeliveryType(f.deliveryType);
    if (f.deliveryDate) setDeliveryDate(String(f.deliveryDate).slice(0, 10));
    if (f.deliverTo) setDeliverTo(f.deliverTo);
    if (f.costPaidBy) setCostPaidBy(f.costPaidBy);
    const pc = String(f.paymentCondition || f.paymentType || "").toLowerCase();
    if (["cash", "credit", "advance", "invoice"].includes(pc)) setPaymentCondition(pc);
    if (f.payBy) setPayBy(f.payBy);
    setPayBankName(String(f.payBankName || ""));
    setPayRef(String(f.payRef || ""));
    setChequeNo(String(f.chequeNo || ""));
    setChequeDate(String(f.chequeDate || "").slice(0, 10));
    setChequeBank(String(f.chequeBank || ""));
    if (f.creditDays) setCreditDays(Number(f.creditDays) || 30);
    if (f.creditFrom) setCreditFrom(String(f.creditFrom).slice(0, 10));
    if (f.advancePercent) setAdvancePct(Number(f.advancePercent) || 0);
    if (f.brokerUsed) { setBrokerYes(true); setBrokerAccId(findAcc(null, f.brokerAccountNo)); }
    setRemarks(f.remarks || "");
    const goodsEntries = Array.isArray(data.goodsEntries) ? data.goodsEntries : Array.isArray(f.goodsEntries) ? f.goodsEntries : [];
    setItems(goodsEntries.map(goodsItemFromSaved));
    const r = data.reports || {};
    setBillReport(r.bill || f.billReport || f.remarksBill || "");
    setDeliveryReport(r.delivery || f.loadingRemarks || "");
    setPaymentReport(r.payment || f.paymentRemarks || "");
    setGoodsReport(r.goods || f.goodsRemarks || "");
    setSavedReports({
      loadingReport: r.delivery || f.loadingRemarks || "", paymentReport: r.payment || f.paymentRemarks || "",
      orderReportRemarks: r.goods || f.goodsRemarks || "", finalBookingReport: r.bill || f.billReport || f.remarksBill || "",
    });
    setReportTranslations(o.translations && typeof o.translations === "object" ? o.translations : {});
    setSavedOrderId(o.id);
    setDraftSavedNo(o.sales_order_no || "");
    const lp = String(o.ledger_posting_status || "").toLowerCase();
    setEditLocked(["posted", "transferred"].includes(lp) || data.workflow?.transferStatus === "transferred");
  }, [editLoaded, accounts]);

  // ─── server posting (Dr customer / Cr sales) ───────────────────────────────
  const [itemError, setItemError] = useState("");
  const [posting, setPosting] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const [postError, setPostError] = useState("");
  const [draftSavedNo, setDraftSavedNo] = useState("");
  const [justSaved, setJustSaved] = useState(false);
  const [posted, setPosted] = useState<PostedResult | null>(null);
  const [savedOrderId, setSavedOrderId] = useState<string | null>(null);
  // Owner rule 2-Jan-2027: an admin can cancel a posted Local Sales bill; the server reverses its ledger entries and receipts,
  // returns the lot stock and marks the bill cancelled, all at once.
  const [cancelBusy, setCancelBusy] = useState(false);
  const [cancelError, setCancelError] = useState("");
  const cancelBill = async () => {
    if (!savedOrderId || cancelBusy) return;
    const reason = window.prompt(tt("ls.cancel_reason", "Why is this bill cancelled? Its ledger entries and receipts will be reversed and its stock returned."));
    if (!reason || reason.trim().length < 3) return;
    if (!window.confirm(tt("ls.cancel_confirm", "Cancel this bill now? This cannot be undone."))) return;
    setCancelBusy(true); setCancelError("");
    try {
      const res = await fetch(`/api/erp/sales/orders/${encodeURIComponent(savedOrderId)}/cancel`, { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ reason: reason.trim() }) });
      const j = await res.json().catch(() => null);
      if (!res.ok || j?.ok === false) throw new Error(j?.error?.message || tt("ls.cancel_failed", "The bill was not cancelled."));
      window.location.href = "/dashboard/sales/local-sales";
    } catch (e: any) {
      setCancelError(e?.message || tt("ls.cancel_failed", "The bill was not cancelled."));
    } finally {
      setCancelBusy(false);
    }
  };
  const [invoiceRecord, setInvoiceRecord] = useState<Record<string, any> | null>(null);
  const [invoiceBusy, setInvoiceBusy] = useState(false);
  const [invoiceError, setInvoiceError] = useState(false);

  async function openInvoiceTemplates() {
    if (!savedOrderId || invoiceBusy) return;
    setInvoiceBusy(true);
    setInvoiceError(false);
    try {
      const response = await apiGet<{ order: Record<string, any> }>(
        `/api/erp/sales/orders/${encodeURIComponent(savedOrderId)}`
      );
      if (!response?.order) throw new Error("Missing saved order");
      setInvoiceRecord(response.order);
    } catch {
      setInvoiceError(true);
    } finally {
      setInvoiceBusy(false);
    }
  }

  const langForApi = (["en", "ur", "ar", "fa", "ps"].includes(lang) ? lang : "en") as "en" | "ur" | "ar" | "fa" | "ps";

  // The four reports write themselves from the bill (as in Purchase Booking); what the user writes or picks from the
  // Bill Report Details master always wins over the automatic text.
  const autoReports = useMemo(() => autoLocalSalesReports({
    billNo: posted?.salesOrderNo || draftSavedNo || "", billDate: bookingDate,
    customerName: customerAcc?.accountName || "", customerCode: customerAcc?.accountCode || "",
    salesName: salesAcc?.accountName || "", salesCode: salesAcc?.accountCode || "",
    goods: items.map((it) => ({ name: it.name, qty: it.qty, unit: it.unit, lotNo: it.lotNo })),
    netKg: totals.netKg, grossKg: totals.grossKg, total: totals.grand, currency: branchCurrency,
    deliveryType: tt(`ls.dt_${deliveryType === "warehouse_transfer" ? "warehouse" : deliveryType}`, deliveryType),
    deliveryDate, deliverTo: tt(`ls.dto_${deliverTo}`, deliverTo), costPaidBy: tt(`ls.cp_${costPaidBy}`, costPaidBy),
    paymentCondition: tt(`ls.pc_${paymentCondition}`, paymentCondition), payBy: tt(`ls.pb_${payBy}`, payBy),
    creditDays, payByDate: creditToDate, advanceAmount, remainingAmount,
  }, tt), [posted, draftSavedNo, bookingDate, customerAcc, salesAcc, items, totals, branchCurrency, deliveryType, deliveryDate, deliverTo, costPaidBy, paymentCondition, payBy, creditDays, creditToDate, advanceAmount, remainingAmount, tt]);
  const deliveryReportShown = reportOrAuto(deliveryReport, autoReports.delivery);
  const paymentReportShown = reportOrAuto(paymentReport, autoReports.payment);
  const goodsReportShown = reportOrAuto(goodsReport, autoReports.goods);
  const billReportShown = reportOrAuto(billReport, autoReports.bill);

  const buildFormData = useCallback(() => {
    const goodsEntries = items.map((it, i) => ({
      rowNo: i + 1, goodsId: it.goodsId, goodsName: it.name, productName: it.name,
      brand: it.brand || "", size: it.size || "", hsCode: it.hsCode || "",
      qtyNo: it.qty, quantity: it.qty, qtyName: it.unit, unit: it.unit,
      grossWeight: it.grossKg, netWeight: it.netKg, grossPerUnit: it.grossPerUnit || 0, netPerUnit: it.netPerUnit || 0,
      priceBasis: it.priceBasis || "unit", divideKgs: basisDivisor(it.priceBasis, it.divisor), billedQty: billedQty(it),
      coursePrice: it.unitPrice, rateLocal: it.unitPrice, rateOriginal: it.unitPrice, freight: it.freight,
      totalAmount: lineSubtotal(it), totalOriginal: lineSubtotal(it), totalLocal: lineFinal(it), finalAmount: lineFinal(it),
      isTaxable: (it.taxPct || 0) > 0, vatRate: it.taxPct || 0, taxName: it.taxName || "",
      // real sellable-stock lot refs → the server DEDUCTS this stock on transfer
      stockLotNo: it.lotNo || "", lotNo: it.lotNo || "", selectedLotId: it.lotId || null,
      stockSource: it.stockSource || "", saleSource: it.stockSource || "", warehouseId: it.warehouseId || null,
    }));
    return {
      form: {
        saleSource: "local", saleMode: "local",
        customerAccountNo: customerAcc?.accountCode || "", customerAccountName: customerAcc?.accountName || "",
        customerAccountId: customerAcc?.id || null, customerAccountLedgerId: customerAcc?.id || null,
        salesAccountNo: salesAcc?.accountCode || "", salesAccountName: salesAcc?.accountName || "",
        salesAccountId: salesAcc?.id || null, salesAccountLedgerId: salesAcc?.id || null,
        paymentType: paymentCondition, paymentCondition, payBy,
        payBankName: payBy === "bank" ? payBankName.trim() : "", payRef: payBy === "bank" || payBy === "cheque" ? payRef.trim() : "",
        chequeNo: payBy === "cheque" ? chequeNo.trim() : "", chequeDate: payBy === "cheque" ? chequeDate : "", chequeBank: payBy === "cheque" ? chequeBank.trim() : "",
        deliveryType, deliveryDate, deliverTo, costPaidBy,
        creditDays, creditFrom, creditToDate, advancePercent: advancePct, advanceAmount, remainingAmount,
        brokerUsed: brokerYes, broker: brokerYes ? (brokerAcc?.accountName || "") : "",
        brokerAccountNo: brokerYes ? (brokerAcc?.accountCode || "") : "",
        remarks, billReport: billReportShown, billReportRequired: true, goodsName: items.map((i) => i.name).join(", "),
      },
      goodsEntries,
      totals: { grandFinal: totals.grand, grandPrimaryFinal: totals.grand, subtotal: totals.sub, tax: totals.tax, totalNet: totals.netKg, totalGross: totals.grossKg },
      reports: { delivery: deliveryReportShown, payment: paymentReportShown, goods: goodsReportShown, bill: billReportShown },
      saleSource: "local", saleMode: "local",
    };
  }, [items, customerAcc, salesAcc, paymentCondition, payBy, payBankName, payRef, chequeNo, chequeDate, chequeBank, deliveryType, deliveryDate, deliverTo, costPaidBy, creditDays, creditFrom, creditToDate, advancePct, advanceAmount, remainingAmount, brokerYes, brokerAcc, remarks, totals, deliveryReportShown, paymentReportShown, goodsReportShown, billReportShown]);

  const buildOrderPayload = useCallback((forPost: boolean) => ({
    ...((!editLoaded?.order || (!editLoaded.order.country_id && !editLoaded.order.country_branch_id && !editLoaded.order.city_branch_id)) ? {
      countryId: sellingScope.countryId || undefined,
      countryBranchId: sellingScope.countryBranchId || undefined,
      cityBranchId: sellingScope.cityBranchId || undefined,
    } : {}),
    orderDate: bookingDate,
    customerAccountId: customerAcc?.id || undefined,
    customerName: customerAcc?.accountName || undefined,
    accountNumber: customerAcc?.accountCode || undefined,
    quantity: totals.qty, totalWeight: totals.netKg,
    currencyCode: branchCurrency, exchangeRate: 1,
    orderTotal: totals.grand, totalGoodsOriginal: totals.grand, totalGoodsLocal: totals.grand, totalGoodsUsd: 0,
    paidAmount: 0, remainingAmount: totals.grand,
    salesStatus: forPost ? "confirmed" : "draft",
    paymentStatus: "pending", deliveryStatus: "pending",
    productSummary: items.map((i) => i.name).join(", ") || undefined,
    formData: buildFormData(),
    originalLanguage: langForApi,
  }), [customerAcc, totals, branchCurrency, items, buildFormData, langForApi, bookingDate, sellingScope, editLoaded]);

  const postDisabled = !billReportShown.trim() || items.length === 0 || !customerAcc || !debitAccountEligible || !salesAcc || posting || Boolean(posted) || editLocked;

  const reportForm: Record<string, string> = { loadingReport: deliveryReportShown, paymentReport: paymentReportShown, orderReportRemarks: goodsReportShown, finalBookingReport: billReportShown };
  const setReport = (field: string, value: string) => {
    ({ loadingReport: setDeliveryReport, paymentReport: setPaymentReport, orderReportRemarks: setGoodsReport, finalBookingReport: setBillReport } as Record<string, (v: string) => void>)[field]?.(value);
  };

  async function saveDraft(): Promise<boolean> {
    if (!customerAcc || !debitAccountEligible || !salesAcc || items.length === 0) { setPostError(tt("ls.err_incomplete", "Select customer, sales account and at least one item first.")); return false; }
    setSavingDraft(true); setPostError(""); setJustSaved(false);
    try {
      if (savedOrderId) {
        // Editing an existing Local Sale: update it in place (same number), never create a second booking.
        await apiPatch<any>(`/api/erp/sales/orders/${encodeURIComponent(savedOrderId)}`, buildOrderPayload(false));
        setJustSaved(true);
      } else {
        const res = await apiPost<any>("/api/erp/sales/orders", buildOrderPayload(false));
        const newId = res?.salesOrderId || res?.data?.salesOrderId || null;
        setSavedOrderId(newId);
        setDraftSavedNo(res?.salesOrderNo || res?.data?.salesOrderNo || "");
        setJustSaved(true);
        // the saved bill keeps its own address: a refresh / Back returns to this bill and then the register
        if (newId && typeof window !== "undefined") {
          const url = new URL(window.location.href);
          url.searchParams.delete("mode");
          url.searchParams.set("salesOrderId", newId);
          if (!url.searchParams.get("returnTo")) url.searchParams.set("returnTo", "/dashboard/sales/local-sales");
          window.history.replaceState(window.history.state, "", url.toString());
        }
      }
      setSavedReports(reportForm);
      return true;
    } catch (e: any) {
      setPostError(e?.message || tt("ls.err_save", "Could not save the draft."));
      return false;
    } finally { setSavingDraft(false); }
  }

  async function postTransfer() {
    if (postDisabled) return;
    setPosting(true); setPostError("");
    try {
      let id: string | undefined;
      let soNo: string | undefined;
      if (savedOrderId) {
        await apiPatch<any>(`/api/erp/sales/orders/${encodeURIComponent(savedOrderId)}`, buildOrderPayload(true));
        id = savedOrderId;
        soNo = draftSavedNo || undefined;
      } else {
        const created = await apiPost<any>("/api/erp/sales/orders", buildOrderPayload(true));
        id = created?.salesOrderId || created?.data?.salesOrderId;
        soNo = created?.salesOrderNo || created?.data?.salesOrderNo;
      }
      if (!id) throw new Error(tt("ls.err_no_id", "The booking could not be created."));
      setSavedOrderId(id);
      const tr = await apiPost<any>(`/api/erp/sales/orders/${id}/transfer`, { source: "local", remarks });
      const v = (tr?.transferVerification || tr?.data?.transferVerification || {}) as any;
      const sc = (v?.scopeSerials || {}) as any;
      const voucherScope = sc?.voucher || sc?.debit || {};
      setPosted({
        salesOrderNo: soNo,
        voucherNo: v?.voucherNo,
        superAdminSerial: voucherScope?.superAdmin || undefined,
        countrySerial: voucherScope?.country || undefined,
        branchSerial: voucherScope?.cityBranch || voucherScope?.mainBranch || undefined,
        debitSerial: v?.debitSerial,
        creditSerial: v?.creditSerial,
      });
      setStep(5);
    } catch (e: any) {
      setPostError(e?.message || tt("ls.err_post", "Posting failed — nothing was posted."));
    } finally { setPosting(false); }
  }

  const AUTO = tt("ls.auto_on_save", "Auto on save");

  // Step 3 → keep the written texts in the shared Bill Report Details library (Settings).
  function keepReports() {
    void keepBillReportText("final", billReport);
    void keepBillReportText("loading", deliveryReport);
    void keepBillReportText("payment", paymentReport);
    void keepBillReportText("goods", goodsReport);
  }

  // Step 4 → print the A4 bill exactly as previewed (same stylesheets, A4 page).
  const a4Ref = useRef<HTMLDivElement | null>(null);
  function printA4() {
    const el = a4Ref.current;
    if (!el) return;
    const styles = Array.from(document.querySelectorAll('link[rel="stylesheet"], style')).map((n) => n.outerHTML).join("");
    printStore.openPrint(`<!doctype html><html lang="${lang}" dir="${isRtl ? "rtl" : "ltr"}" data-erp-paginate="true"><head><meta charset="utf-8">${styles}<style>@page{size:A4;margin:8mm}html,body{background:#fff!important;margin:0}.ls-a4{box-shadow:none!important;margin:0!important;padding:0!important;width:100%!important;min-height:0!important}</style></head><body>${el.outerHTML}</body></html>`, `${tt("ls.sales_bill", "Sales Bill")} - ${posted?.salesOrderNo || draftSavedNo || ""}`, { lang, templateKey: "local-sales-bill" });
  }

  // ---- render helpers (owner-approved design, 18 Dec 2026: same look as Local Purchase; fields, formulas and posting unchanged) ----
  // A posted bill stays editable for the roles that may post an adjustment; everyone else sees it locked.
  const finished = Boolean(posted) || (editLocked && !canEditPosted);
  const editable = !finished;
  const steps = [
    { n: 1, label: tt("ls.step_booking", "Booking") },
    { n: 2, label: tt("ls.step_goods", "Goods") },
    { n: 3, label: tt("ls.step_reports", "Reports") },
    { n: 4, label: tt("ls.step_verify", "Verify & Transfer") },
    { n: 5, label: tt("ls.step_posted", "Posted & Next") },
  ];
  const dtLabel = tt(`ls.dt_${deliveryType === "warehouse_transfer" ? "warehouse" : deliveryType}`, deliveryType);
  const dtoLabel = tt(`ls.dto_${deliverTo}`, deliverTo);
  const cpLabel = tt(`ls.cp_${costPaidBy}`, costPaidBy);
  const pcLabel = tt(`ls.pc_${paymentCondition}`, paymentCondition);
  const pbLabel = tt(`ls.pb_${payBy}`, payBy);
  const billNoShown = posted?.salesOrderNo || draftSavedNo || "";
  const userName = session?.user?.fullName || session?.user?.email || "—";
  const initials = String(userName).split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("") || "—";
  const payHref = salesWorkflowDestination(paymentCondition, { billNo: billNoShown || null, orderId: savedOrderId, local: true })?.href ?? null;
  const step5Open = finished || editLocked;
  const goStep = (n: number) => { if (n === 5 && !step5Open) return; setStep(n); };
  // facts of an account and, on the same card, its company — "—" where nothing is linked
  const partyCard = (testId: string, title: string, icon: React.ComponentType<{ className?: string }>, a: AccountRow | null) => (
    <SbkCard testId={testId} title={title} icon={icon}>
      <SbkRows rows={[[tt("ls.account_no", "Account no."), a?.accountCode], [tt("ls.account_name", "Account name"), a?.accountName, { strong: true }]] as CardRow[]} />
      <div className="-mx-4 mt-1 border-t border-slate-100 px-4 pt-2.5 dark:border-slate-800">
        <h4 className="mb-1.5 flex items-center gap-1.5 text-xs font-bold text-[#0b1f44] dark:text-slate-100"><Building2 className="h-3.5 w-3.5 text-blue-700 dark:text-blue-300" aria-hidden="true" />{tt("sbk.company_details", "Company Details")}</h4>
        <SbkRows className="text-xs" rows={[
          [tt("ls.company", "Company"), a?.companyName], [tt("ls.trn", "TRN / tax no."), a?.trn], [tt("ls.address", "Address"), a?.address],
          [tt("ls.phone_email", "Phone · email"), [a?.mobile, a?.email].filter(Boolean).join(" · ")],
        ] as CardRow[]} />
      </div>
    </SbkCard>
  );
  const topCards = (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-[1.25fr_1fr_1fr]" data-testid="ls-top-cards">
      <SbkCard testId="ls-card-bill" title={tt("ls.bill_details", "Bill details")} icon={FileText}>
        <SbkRows rows={[
          [tt("ls.booking_no", "Booking no."), billNoShown || AUTO],
          [tt("ls.booking_date", "Booking date"), bookingDate],
          [tt("ls.delivery_date", "Delivery date"), deliveryDate],
          [tt("ls.delivery_type", "Delivery type"), dtLabel],
          [tt("ls.payment_condition", "Payment condition"), pcLabel],
          [tt("ls.pay_by", "Pay by"), pbLabel],
          [tt("ls.currency", "Currency"), branchCurrency],
          ...(brokerYes && brokerAcc ? [[tt("ls.broker", "Broker"), `${brokerAcc.accountCode} · ${brokerAcc.accountName}`]] : []),
        ] as CardRow[]} />
        <div data-testid="ls-bill-user" className="-mx-4 mt-auto flex items-center gap-2.5 border-t border-slate-100 px-4 pt-2.5 dark:border-slate-800">
          <span aria-hidden="true" className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[#0b1f44] text-[11px] font-bold text-white">{initials}</span>
          <div className="min-w-0 flex-1"><b className="block break-words text-[13px]"><bdi>{userName}</bdi></b><small className="block text-[11px] text-slate-500">{roleLabel}</small></div>
          <div className="shrink-0 border-s border-slate-200 ps-3 text-end dark:border-slate-700"><small className="block text-[11px] text-slate-500">{tt("ls.branch", "Branch")}</small><b className="block text-[13px] text-blue-700 dark:text-blue-300">{branchName}</b></div>
        </div>
      </SbkCard>
      {partyCard("ls-card-customer", tt("ls.customer_account_dr", "Customer account (Dr)"), UserRound, customerAcc)}
      {partyCard("ls-card-sales", tt("ls.sales_account_cr", "Sales account (Cr)"), Building2, salesAcc)}
    </div>
  );
  // the goods table of Sales Booking with freight and tax in place of the exchange rate; no Total row (the totals stand in the card below)
  const cellLine = "border-e border-slate-300 last:border-e-0 dark:border-slate-700";
  const cell = `whitespace-nowrap px-2 py-2 align-middle ${cellLine}`;
  const under = "block text-[11px] font-medium text-slate-500 dark:text-slate-400";
  const qtyText = (n: number) => (Number(n) || 0).toLocaleString("en-US", { maximumFractionDigits: 3 });
  const goodsTable = (withActions: boolean) => (
    <section data-testid="ls-goods-table" className={cn(bkCardClass, "print:break-inside-avoid")}>
      <h3 className="relative flex items-center gap-2 border-b border-slate-100 px-4 py-2.5 text-sm font-bold text-[#0b1f44] before:absolute before:inset-y-2.5 before:start-0 before:w-[3px] before:rounded-e before:bg-blue-700 dark:border-slate-800 dark:text-slate-100">
        <Package className="h-4 w-4 text-blue-700" aria-hidden="true" />{tt("ls.goods_table", "Goods table")}
      </h3>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-xs tabular-nums">
          <thead className="border-b border-slate-300 bg-slate-50 text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100">
            <tr>
              <th scope="col" className={cn(cell, "text-center")}>#</th>
              {([
                [tt("sbk.col_goods_full", "Goods Name · Brand · Size"), "text-start"], [tt("sbk.col_hs", "HS Code"), "text-center"], [tt("sbk.col_qty", "Quantity"), "text-end"],
                [tt("sbk.col_gross_net", "Gross / Net Weight"), "text-start"], [tt("sbk.col_divide", "Divide"), "text-end"], [tt("sbk.col_price_on", "Price On"), "text-center"],
                [tt("ls.col_price", "Unit price / freight"), "text-end"], [tt("ls.col_subtotal", "Subtotal"), "text-end"], [tt("ls.col_tax", "Tax (% · amt)"), "text-end"], [tt("ls.col_final", "Final amount"), "text-end"],
              ] as Array<[string, string]>).map(([label, align]) => <th key={label} scope="col" className={cn(cell, "whitespace-normal font-bold leading-snug", align)}>{label}</th>)}
              {withActions && <th scope="col" className={cn(cell, "text-center font-bold")}>{tt("ls.col_action", "Action")}</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-300 dark:divide-slate-700">
            {items.length === 0 && (
              <tr><td colSpan={withActions ? 12 : 11} className="px-3 py-5 text-center text-xs italic text-slate-500">{tt("ls.no_goods", "No goods entered yet")}</td></tr>
            )}
            {items.map((it, idx) => {
              const pricing = linePricing({ priceBasis: it.priceBasis, divideKgs: basisDivisor(it.priceBasis, it.divisor), billedQty: billedQty(it), netWeight: it.netKg, unit: it.unit });
              const priceUnit = priceUnitText(pricing, lang);
              return (
                <tr key={it.key} data-testid="ls-goods-row" className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className={cn(cell, "text-center")}>{idx + 1}</td>
                  <td className={cn(cell, "text-start")}><b className="block"><bdi>{it.name}</bdi></b>{(it.brand || it.size) && <span className={under}><bdi>{[it.brand, it.size].filter(Boolean).join(" · ")}</bdi></span>}</td>
                  <td className={cn(cell, "text-center font-semibold")}><bdi>{it.hsCode || "—"}</bdi></td>
                  <td className={cn(cell, "text-end")}><b className="block"><bdi>{qtyText(it.qty)}</bdi></b><span className={under}><bdi>{it.unit}</bdi></span></td>
                  <td className={cell}>
                    {([[tt("sbk.gross", "Gross"), it.grossKg], [tt("sbk.net", "Net"), it.netKg]] as Array<[string, number]>).map(([label, value]) => (
                      <span key={label} className="flex justify-between gap-3"><span className="text-slate-500 dark:text-slate-400">{label}</span><b><bdi>{qtyText(value)} kg</bdi></b></span>
                    ))}
                  </td>
                  <td className={cn(cell, "text-end")}><b className="block"><bdi>{dividedText(pricing, pricing.divided, lang) || "—"}</bdi></b>{pricing.divisor > 0 && <span className={under}><bdi dir="ltr">÷ {qtyText(pricing.divisor)}</bdi></span>}</td>
                  <td className={cn(cell, "text-center font-semibold")}>{priceUnit ? tt("sbk.per_unit_of", "Per {x}").replace("{x}", priceUnit) : "—"}</td>
                  <td className={cn(cell, "text-end")}><b className="block"><bdi>{branchCurrency} {fmt(it.unitPrice)}</bdi></b><span className={under}><bdi>+ {fmt(it.freight)}</bdi></span></td>
                  <td className={cn(cell, "text-end font-bold")}><bdi>{branchCurrency} {fmt(lineSubtotal(it))}</bdi></td>
                  <td className={cn(cell, "text-end")}>{it.taxPct ? <><b className="block"><bdi>{fmt(lineTax(it))}</bdi></b><span className={under}><bdi>{it.taxPct}%</bdi></span></> : "—"}</td>
                  <td className={cn(cell, "text-end text-[13px] font-bold text-blue-700 dark:text-blue-300")}><bdi>{branchCurrency} {fmt(lineFinal(it))}</bdi></td>
                  {withActions && (
                    <td className={cn(cell, "text-center")}>
                      {/* 3-dot menu: View / Check (stock) / Edit / Delete — no delete after posting */}
                      <UnifiedActionMenu
                        ariaLabel={tt("ls.col_action", "Action")}
                        onView={() => setRowDetail({ it, mode: "view" })}
                        onEdit={finished ? undefined : () => editItem(it)}
                        onDelete={finished ? undefined : () => setItems((p) => p.filter((x) => x.key !== it.key))}
                        customItems={[{ key: "check", label: tt("ls.check_stock", "Check stock"), icon: <Package className="h-4 w-4" />, onClick: () => setRowDetail({ it, mode: "check" }) }]}
                      />
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
  const deliveryRows: CardRow[] = [[tt("ls.delivery_type", "Delivery type"), dtLabel], [tt("ls.delivery_date", "Delivery date"), deliveryDate], [tt("ls.deliver_to", "Deliver to"), dtoLabel], [tt("ls.cost_paid_by", "Cost paid by"), cpLabel]];
  const paymentRows: CardRow[] = [
    [tt("ls.payment_condition", "Condition"), pcLabel], [tt("ls.pay_by", "Pay by"), pbLabel],
    ...(paymentCondition === "credit" ? [[tt("ls.to_date", "To date (pay by)"), creditToDate] as CardRow] : []),
    ...(paymentCondition === "cash" ? [[tt("ls.pay_by_date", "Pay by date"), cashPayDate] as CardRow] : []),
    [tt("ls.grand_total", "Total"), `${branchCurrency} ${fmt(totals.grand)}`],
  ];
  const goodsRowsCard: CardRow[] = [[tt("ls.items_qty", "Items · qty"), `${items.length} · ${fmt(totals.qty)}`], [tt("ls.net_gross", "Net / gross"), `${fmt(totals.netKg)} / ${fmt(totals.grossKg)} kg`], [tt("ls.col_subtotal", "Subtotal"), `${branchCurrency} ${fmt(totals.sub)}`], [tt("ls.col_tax", "Tax"), `${branchCurrency} ${fmt(totals.tax)}`], [tt("ls.col_final", "Final amount"), `${branchCurrency} ${fmt(totals.grand)}`]];
  const reportNames: Record<string, { title: string; ph: string }> = {
    loadingReport: { title: tt("ls.delivery_report", "Delivery report"), ph: tt("ls.write_delivery", "Write the delivery report…") },
    paymentReport: { title: tt("ls.payment_report", "Payment report"), ph: tt("ls.write_payment", "Write the payment report…") },
    orderReportRemarks: { title: tt("ls.goods_report", "Goods report"), ph: tt("ls.write_goods", "Write the goods report…") },
    finalBookingReport: { title: tt("ls.bill_report", "Bill report"), ph: tt("ls.bill_report_ph", "Write the bill report…") },
  };
  /** The three fact cards; with the written reports as plain text under them on the last two steps. */
  const bottomCards = (showReports: boolean) => (
    <>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3" data-testid="ls-bottom-cards">
        {([
          ["ls-report-delivery", tt("ls.delivery_details", "Delivery details"), Truck, deliveryRows, "loadingReport"],
          ["ls-report-payment", tt("ls.payment_details", "Payment details"), CreditCard, paymentRows, "paymentReport"],
          ["ls-report-goods", tt("ls.goods_details", "Goods details"), Boxes, goodsRowsCard, "orderReportRemarks"],
        ] as Array<[string, string, React.ComponentType<{ className?: string }>, CardRow[], string]>).map(([testId, title, icon, rows, field]) => (
          <SbkCard key={field} testId={testId} title={title} icon={icon}>
            <SbkRows rows={rows} />
            {showReports && (
              <div className="-mx-4 mt-auto border-t border-slate-100 px-4 pt-2 dark:border-slate-800">
                <h4 className="text-xs font-bold text-blue-700 dark:text-blue-300">{reportNames[field].title}</h4>
                <p dir="auto" className="whitespace-pre-wrap break-words text-[13px]">{inLang(REPORT_FIELD_KEY[field], reportForm[field], savedReports[field]) || "—"}</p>
              </div>
            )}
          </SbkCard>
        ))}
      </div>
      {showReports && (
        <SbkCard testId="ls-report-bill" title={reportNames.finalBookingReport.title} icon={FileText}>
          <p dir="auto" className="whitespace-pre-wrap break-words text-sm leading-relaxed">{inLang("final_report", billReportShown, savedReports.finalBookingReport) || "—"}</p>
          {brokerYes && brokerAcc && (
            <p className="-mx-4 border-t border-slate-100 px-4 pt-2 text-xs font-semibold dark:border-slate-800">
              {tt("ls.broker_details", "Broker details")}: {[brokerAcc.companyName, brokerAcc.accountCode, brokerAcc.accountName, brokerAcc.trn && `TRN ${brokerAcc.trn}`, brokerAcc.mobile, brokerAcc.email].filter(Boolean).join(" · ")}
            </p>
          )}
        </SbkCard>
      )}
    </>
  );
  const ledgerPreview = (
    <section data-testid="ls-ledger" className={bkCardClass}>
      <h3 className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-2.5 text-sm font-bold text-[#0b1f44] dark:border-slate-800 dark:text-slate-100">
        <span>{tt("ls.ledger_report", "Ledger report (Dr / Cr)")}</span>{posted?.voucherNo && <bdi className="font-mono text-xs">{posted.voucherNo}</bdi>}
      </h3>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-xs tabular-nums">
          <thead className="border-b border-slate-300 bg-slate-50 dark:border-slate-700 dark:bg-slate-800">
            <tr>
              {([[tt("ls.sr", "Sr"), "text-center"], [tt("ls.account_no", "Account no."), "text-start"], [tt("ls.account_name", "Account name"), "text-start"], [tt("ls.serial_no", "Serial no."), "text-start"], [tt("ls.debit", "Debit"), "text-end"], [tt("ls.credit", "Credit"), "text-end"]] as Array<[string, string]>)
                .map(([label, align]) => <th key={label} scope="col" className={cn(cell, "font-bold", align)}>{label}</th>)}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-300 dark:divide-slate-700">
            {([[customerAcc, posted?.debitSerial, true], [salesAcc, posted?.creditSerial, false]] as Array<[AccountRow | null, string | undefined, boolean]>).map(([acc, serial, debit], i) => (
              <tr key={i}>
                <td className={cn(cell, "text-center")}>{i + 1}</td>
                <td className={cn(cell, "font-mono font-bold")}>{acc?.accountCode || "—"}</td>
                <td className={cn(cell, "whitespace-normal")}>{acc?.accountName || "—"}</td>
                <td className={cell}>{serial || AUTO}</td>
                <td className={cn(cell, "text-end font-bold")}>{debit ? `${branchCurrency} ${fmt(totals.grand)}` : "—"}</td>
                <td className={cn(cell, "text-end font-bold")}>{debit ? "—" : `${branchCurrency} ${fmt(totals.grand)}`}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="border-t border-slate-100 px-4 py-2 text-[11px] text-slate-500 dark:border-slate-800">{tt("ls.posting_rule", "Posting rule: Dr customer account / Cr sales account. The server generates the voucher, Rojnamcha no. and all serials on transfer.")}</p>
    </section>
  );
  const a4Bill = (
    <LocalSaleA4Bill ref={a4Ref} tt={tt} dir={isRtl ? "rtl" : "ltr"} currency={branchCurrency} branchName={branchName}
      bookingNo={billNoShown} bookingDate={bookingDate} voucherNo={posted?.voucherNo || ""}
      customer={customerAcc} seller={salesAcc} items={items} totals={totals}
      rows={[
        [tt("ls.delivery_type", "Delivery type"), dtLabel],
        [tt("ls.delivery_date", "Delivery date"), deliveryDate],
        [tt("ls.deliver_to", "Deliver to"), dtoLabel],
        [tt("ls.payment_condition", "Payment condition"), pcLabel],
        [tt("ls.pay_by", "Pay by"), pbLabel],
        ...(paymentCondition === "credit" ? [[tt("ls.to_date", "To date (pay by)"), creditToDate] as [string, string]] : []),
        ...(brokerYes && brokerAcc ? [[tt("ls.broker", "Broker"), `${brokerAcc.accountCode} · ${brokerAcc.accountName}`] as [string, string]] : []),
      ]}
      reports={[
        [tt("ls.bill_report", "Bill report"), inLang("final_report", billReportShown, savedReports.finalBookingReport)],
        [tt("ls.delivery_report", "Delivery report"), inLang("loading_report", deliveryReportShown, savedReports.loadingReport)],
        [tt("ls.payment_report", "Payment report"), inLang("payment_report", paymentReportShown, savedReports.paymentReport)],
        [tt("ls.goods_report", "Goods report"), inLang("quantity_report", goodsReportShown, savedReports.orderReportRemarks)],
        [tt("ls.booking_remarks", "Booking remarks / terms"), remarks],
      ]} />
  );
  // the lots of this bill, and the one being entered now
  const lotLines = useMemo(() => {
    const line = (x: Partial<GoodsItem>) => ({ lotNo: x.lotNo || x.lot, goodsName: x.name, qtyNo: x.qty, qtyName: x.unit, lotAvailableQty: x.availableQty, lotSource: x.stockSource });
    return [...items.map(line), ...(step === 2 && draft.goodsId && draft.lotNo ? [line(draft)] : [])];
  }, [items, draft, step]);

  const btn = "inline-flex h-10 min-w-0 items-center justify-center gap-1 rounded-lg px-2 text-sm font-semibold disabled:opacity-50";
  const plainBtn = cn(btn, "border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100");
  const mainBtn = cn(btn, "bg-blue-700 text-white shadow hover:bg-blue-800");
  const saveButton = (
    <button type="button" data-testid="ls-save" disabled={savingDraft || posting || finished} onClick={() => void saveDraft()} className={plainBtn}>
      {savingDraft ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Save className="h-4 w-4" aria-hidden="true" />}{tt("common.save", "Save")}
    </button>
  );
  const messages = (
    <>
      {postError && <p role="alert" className="flex items-start gap-1 text-xs font-semibold text-rose-700 dark:text-rose-300"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />{postError}</p>}
      {justSaved && !posted && <p role="status" data-testid="ls-saved-msg" className="flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300"><CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />{tt("ls.draft_saved", "Draft saved")}: <bdi className="font-mono">{draftSavedNo || "—"}</bdi></p>}
    </>
  );
  /** Back · Save · Next at the foot of the entry form. */
  const footer = (onNext: () => void) => (
    <>
      <div className={cn("grid gap-2", step > 1 ? "grid-cols-3" : "grid-cols-2")}>
        {step > 1 && <button type="button" data-testid="ls-back" onClick={() => setStep(step - 1)} className={plainBtn}><ChevronLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />{tt("sbk.back", "Back")}</button>}
        {saveButton}
        <button type="button" data-testid="ls-next" onClick={onNext} className={mainBtn}>{tt("sbk.next", "Next")}<ChevronRight className="h-4 w-4 rtl:rotate-180" aria-hidden="true" /></button>
      </div>
      {messages}
    </>
  );
  // filled by the transfer itself, never typed
  const filled = (label: string, value: string | undefined, wide = false) => (
    <SbkField label={label} className={wide ? "col-span-2" : ""}><input readOnly aria-label={label} value={value || ""} placeholder="—" className={cn(sbkInput, "font-semibold")} /></SbkField>
  );

  const checks: Array<[string, boolean, string]> = [
    [tt("sbk.chk_accounts", "Accounts (DR / CR)"), Boolean(customerAcc && salesAcc && debitAccountEligible), "accounts"],
    [tt("sbk.chk_goods", "Goods & quantity"), items.length > 0, "goods"],
    [tt("ls.bill_report", "Bill report"), Boolean(billReportShown.trim()), "report"],
  ];

  let left: React.ReactNode = null;
  let right: React.ReactNode = null;
  if (step === 1) {
    left = (
      <>
        <div className="space-y-3" data-testid="ls-part-accounts">
          <SbkSection icon={Users}>{tt("ls.part_accounts", "Accounts")}</SbkSection>
          <Field label={tt("ls.booking_date", "Booking date")} required><DateInput label={tt("ls.booking_date", "Booking date")} value={bookingDate} onChange={(v) => { if (v) setBookingDate(v); }} /></Field>
          <Field label={tt("ls.customer_account_dr", "Customer account (Dr)")} required>
            <SearchSelect label="" options={customerOptions} value={customerAccId} onValueChange={setCustomerAccId} placeholder={tt("ls.select_account", "Select account…")} />
          </Field>
          <Field label={tt("ls.sales_account_cr", "Sales account (Cr)")} required>
            <SearchSelect label="" options={sellerOptions} value={salesAccId} onValueChange={setSalesAccId} placeholder={tt("ls.select_account", "Select account…")} />
          </Field>
        </div>

        <SbkSection icon={Truck}>{tt("ls.delivery", "Delivery")}</SbkSection>
        <div className="flex flex-col sm:grid sm:grid-cols-2 gap-2" data-testid="ls-part-delivery">
          <Field label={tt("ls.delivery_type", "Delivery type")} required>
            <Select label={tt("ls.delivery_type", "Delivery type")} value={deliveryType} onChange={setDeliveryType} options={[
              ["warehouse_transfer", tt("ls.dt_warehouse", "Warehouse transfer")],
              ["loading", tt("ls.dt_loading", "Loading")],
              ["direct", tt("ls.dt_direct", "Direct delivery")],
              ["pickup", tt("ls.dt_pickup", "Customer pickup")],
            ]} />
          </Field>
          <Field label={tt("ls.delivery_date", "Delivery date")} required><DateInput label={tt("ls.delivery_date", "Delivery date")} value={deliveryDate} onChange={setDeliveryDate} /></Field>
          <Field label={tt("ls.deliver_to", "Deliver to")}>
            <Select label={tt("ls.deliver_to", "Deliver to")} value={deliverTo} onChange={setDeliverTo} options={[
              ["customer_wh", tt("ls.dto_customer_wh", "Customer warehouse")],
              ["our_wh", tt("ls.dto_our_wh", "Our warehouse")],
              ["port_other", tt("ls.dto_port_other", "Port / other")],
            ]} />
          </Field>
          <Field label={tt("ls.cost_paid_by", "Delivery cost paid by")}>
            <Select label={tt("ls.cost_paid_by", "Delivery cost paid by")} value={costPaidBy} onChange={setCostPaidBy} options={[
              ["seller", tt("ls.cp_seller", "Seller (us)")],
              ["customer", tt("ls.cp_customer", "Customer")],
            ]} />
          </Field>
        </div>

        <SbkSection icon={CreditCard}>{tt("ls.payment", "Payment")}</SbkSection>
        <div className="flex flex-col sm:grid sm:grid-cols-2 gap-2" data-testid="ls-part-payment">
          <Field label={tt("ls.payment_condition", "Payment condition")} required>
            <Select label={tt("ls.payment_condition", "Payment condition")} value={paymentCondition} onChange={setPaymentCondition} options={[
              ["cash", tt("ls.pc_cash", "Cash pay")],
              ["credit", tt("ls.pc_credit", "Credit pay")],
              ["advance", tt("ls.pc_advance", "Advance pay")],
              ["invoice", tt("ls.pc_invoice", "Invoice pay")],
            ]} />
          </Field>
          <Field label={tt("ls.pay_by", "Pay by (method)")} required>
            <Select label={tt("ls.pay_by", "Pay by (method)")} value={payBy} onChange={setPayBy} options={[
              ["invoice", tt("ls.pb_invoice", "Invoice payment")],
              ["bank", tt("ls.pb_bank", "Bank transfer")],
              ["cash", tt("ls.pb_cash", "Cash")],
              ["cheque", tt("ls.pb_cheque", "Cheque")],
            ]} />
          </Field>
          {payBy === "bank" && <Field label={tt("ls.pay_bank_name", "Bank name")}><input aria-label={tt("ls.pay_bank_name", "Bank name")} value={payBankName} onChange={(e) => setPayBankName(e.target.value)} className={sbkInput} /></Field>}
          {payBy === "cheque" && (
            <>
              <Field label={tt("ls.pay_cheque_no", "Cheque no.")}><input aria-label={tt("ls.pay_cheque_no", "Cheque no.")} value={chequeNo} onChange={(e) => setChequeNo(e.target.value)} className={sbkInput} /></Field>
              <Field label={tt("ls.pay_cheque_date", "Cheque date")}><DateInput label={tt("ls.pay_cheque_date", "Cheque date")} value={chequeDate} onChange={setChequeDate} /></Field>
              <Field label={tt("ls.pay_cheque_bank", "Cheque bank")}><input aria-label={tt("ls.pay_cheque_bank", "Cheque bank")} value={chequeBank} onChange={(e) => setChequeBank(e.target.value)} className={sbkInput} /></Field>
            </>
          )}
          {(payBy === "bank" || payBy === "cheque") && <Field label={tt("ls.pay_ref", "Reference no.")}><input aria-label={tt("ls.pay_ref", "Reference no.")} value={payRef} onChange={(e) => setPayRef(e.target.value)} className={sbkInput} /></Field>}
          {paymentCondition === "cash" && <Field label={tt("ls.pay_by_date", "Pay by date")} required wide><DateInput label={tt("ls.pay_by_date", "Pay by date")} value={cashPayDate} onChange={setCashPayDate} /></Field>}
          {paymentCondition === "credit" && (
            <>
              <Field label={tt("ls.credit_days", "Credit days")} required><NumberInput label={tt("ls.credit_days", "Credit days")} value={creditDays} onChange={setCreditDays} /></Field>
              <Field label={tt("ls.from_date", "From date")} required><DateInput label={tt("ls.from_date", "From date")} value={creditFrom} onChange={setCreditFrom} /></Field>
              <Field label={tt("ls.to_date", "To date (pay by)")} wide><input aria-label={tt("ls.to_date", "To date (pay by)")} value={creditToDate} readOnly className={sbkInput} /></Field>
            </>
          )}
          {paymentCondition === "advance" && (
            <>
              <Field label={tt("ls.advance_pct", "Advance %")} required><NumberInput label={tt("ls.advance_pct", "Advance %")} value={advancePct} onChange={setAdvancePct} /></Field>
              <Field label={tt("ls.advance_amount", "Advance amount")}><input aria-label={tt("ls.advance_amount", "Advance amount")} value={fmt(advanceAmount)} readOnly className={sbkInput} /></Field>
              <Field label={tt("ls.advance_pay_date", "Advance pay-by date")}><DateInput label={tt("ls.advance_pay_date", "Advance pay-by date")} value={advancePayDate} onChange={setAdvancePayDate} /></Field>
              <Field label={tt("ls.remaining_amount", "Remaining amount")}><input aria-label={tt("ls.remaining_amount", "Remaining amount")} value={fmt(remainingAmount)} readOnly className={sbkInput} /></Field>
              <Field label={tt("ls.remaining_pay_date", "Remaining pay-by date")} wide><DateInput label={tt("ls.remaining_pay_date", "Remaining pay-by date")} value={remainingPayDate} onChange={setRemainingPayDate} /></Field>
            </>
          )}
          {paymentCondition === "invoice" && (
            <>
              <Field label={tt("ls.invoice_ref", "Invoice reference")} required><input aria-label={tt("ls.invoice_ref", "Invoice reference")} value={invoiceRef} onChange={(e) => setInvoiceRef(e.target.value)} className={sbkInput} /></Field>
              <Field label={tt("ls.invoice_due", "Due date")}><DateInput label={tt("ls.invoice_due", "Due date")} value={invoiceDue} onChange={setInvoiceDue} /></Field>
            </>
          )}
        </div>
        <p className="text-[11px] text-slate-500">{tt("ls.amounts_after_goods", "Amounts are calculated after goods are entered.")}</p>

        <SbkSection icon={NotebookPen} actions={<BillReportLibraryPicker variant="light" kind="final" lang={lang} onPick={(text) => setRemarks(text)} />}>{tt("ls.part_broker_remarks", "Broker & Remarks")}</SbkSection>
        <div className="space-y-2" data-testid="ls-part-broker">
          <Field label={tt("ls.broker_q", "Broker?")}>
            <Select label={tt("ls.broker_q", "Broker?")} value={brokerYes ? "yes" : "no"} onChange={(v) => setBrokerYes(v === "yes")} options={[["no", tt("ls.no", "No")], ["yes", tt("ls.yes", "Yes")]]} />
          </Field>
          {brokerYes && (
            <Field label={tt("ls.broker_name", "Broker name")} required>
              <SearchSelect label="" options={accountOptions()} value={brokerAccId} onValueChange={setBrokerAccId} placeholder={tt("ls.select_broker", "Select broker…")} />
            </Field>
          )}
          <Field label={tt("ls.booking_remarks", "Booking remarks / terms")}>
            <textarea aria-label={tt("ls.booking_remarks", "Booking remarks / terms")} value={remarks} onChange={(e) => setRemarks(e.target.value)} rows={3} className={areaCls} placeholder={tt("ls.remarks_ph", "Payment terms, invoice note, delivery instruction…")} />
          </Field>
        </div>
        {footer(() => setStep(2))}
      </>
    );
    right = <>{goodsTable(true)}{bottomCards(false)}</>;
  } else if (step === 2) {
    left = (
      <>
        <SbkSection icon={Layers}>{tt("ls.part_warehouse_stock", "Warehouse & Stock")}</SbkSection>
        <div className="space-y-2" data-testid="ls-part-stock">
          <Field label={tt("ls.warehouse", "Warehouse")}>
            <div className="flex gap-1.5">
              <Select label={tt("ls.warehouse", "Warehouse")} value={warehouseFilter} onChange={setWarehouseFilter} options={[["", tt("ls.all_warehouses", "All warehouses")] as [string, string], ...warehouseNames.map((w) => [w, w] as [string, string])]} />
              <button type="button" data-testid="ls-open-stock" onClick={() => setStockPanelOpen(true)}
                className="inline-flex h-9 shrink-0 items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 text-xs font-semibold text-blue-800 hover:bg-blue-100">
                <Search className="h-3.5 w-3.5" aria-hidden="true" />{tt("sbk.open_stock", "Open Stock")}
              </button>
            </div>
          </Field>
          <Field label={tt("ls.item", "Item (from stock)")} required>
            <SearchSelect label="" options={goodsOptions} value={draft.goodsId || ""} onValueChange={pickGoods} placeholder={tt("ls.select_item", "Select item…")} />
          </Field>
          {draft.goodsId && (
            <div data-testid="ls-goods-details">
              <SbkRows className="text-xs" rows={[
                [tt("ls.lot", "Lot"), draft.lotNo], [tt("ls.hs_code", "HS code"), draft.hsCode], [tt("ls.brand", "Brand"), draft.brand], [tt("ls.size", "Size"), draft.size],
                [tt("ls.origin", "Origin"), draft.origin], [tt("ls.warehouse", "Warehouse"), draft.warehouse],
                [tt("ls.purchase_account", "Purchase account"), [draft.purchaseAccountNo, draft.purchaseAccountName].filter(Boolean).join(" · ")],
              ] as CardRow[]} />
            </div>
          )}
        </div>

        <SbkSection icon={Calculator}>{tt("ls.part_qty_weight", "Quantity & Weight")}</SbkSection>
        <div className="flex flex-col sm:grid sm:grid-cols-2 gap-2" data-testid="ls-line-form">
          <Field label={tt("ls.qty", "Quantity")} required>
            <SbkNumberPick lang={lang} id="ls-qty" name="qty" value={draft.qty ?? 0} label={tt("ls.qty", "Quantity")} onChange={(value: number) => setDraft((d) => withWeights({ ...d, qty: value }))}
              invalid={Boolean(draftLot && (Number(draft.qty) || 0) > draftLot.available)} offered={draftLot && draftLot.available > 0 ? [{ value: draftLot.available, label: tt("ls.lot_balance", "Balance") }] : []} />
          </Field>
          <Field label={tt("ls.unit", "Unit")}><input aria-label={tt("ls.unit", "Unit")} data-testid="ls-unit" value={draft.unit ?? "kg"} readOnly={Boolean(draft.goodsId)} onChange={(e) => setDraft((d) => ({ ...d, unit: e.target.value }))} className={cn(sbkInput, "font-semibold")} /></Field>
          <Field label={tt("ls.gross_per_unit", "Gross per unit (kg)")}><NumberInput testId="ls-gross-unit" label={tt("ls.gross_per_unit", "Gross per unit (kg)")} value={draft.grossPerUnit} onChange={(v) => setDraft((d) => withWeights({ ...d, grossPerUnit: v }))} /></Field>
          <Field label={tt("ls.net_per_unit", "Net per unit (kg)")}><NumberInput testId="ls-net-unit" label={tt("ls.net_per_unit", "Net per unit (kg)")} value={draft.netPerUnit} onChange={(v) => setDraft((d) => withWeights({ ...d, netPerUnit: v }))} /></Field>
          <Field label={tt("ls.total_gross", "Total gross (kg)")}><input data-testid="ls-total-gross" aria-label={tt("ls.total_gross", "Total gross (kg)")} readOnly value={fmt(Number(draft.grossKg) || 0)} className={sbkInput} /></Field>
          <Field label={tt("ls.total_net", "Total net (kg)")}><input data-testid="ls-total-net" aria-label={tt("ls.total_net", "Total net (kg)")} readOnly value={fmt(Number(draft.netKg) || 0)} className={sbkInput} /></Field>
        </div>

        <SbkSection icon={CreditCard}>{tt("ls.part_price_tax", "Price & Tax")}</SbkSection>
        <div className="flex flex-col sm:grid sm:grid-cols-2 gap-2" data-testid="ls-part-price">
          <Field label={tt("ls.price_basis", "Price per")}>
            <Select label={tt("ls.price_basis", "Price per")} value={draft.priceBasis || "unit"} onChange={(v) => setDraft((d) => ({ ...d, priceBasis: v as PriceBasis }))}
              options={[["unit", `${tt("ls.basis_unit", "Per unit")}${draft.unit ? ` (${draft.unit})` : ""}`], ["kg", tt("ls.basis_kg", "Per KG")], ["ton", tt("ls.basis_ton", "Per Ton (1,000 kg)")], ["custom", tt("ls.basis_custom", "Per custom KG")]] as [string, string][]} />
          </Field>
          <Field label={tt("ls.divide_by", "Divide by (kg)")}>
            {draft.priceBasis === "custom"
              ? <NumberInput testId="ls-divisor" label={tt("ls.divide_by", "Divide by (kg)")} value={draft.divisor} onChange={(v) => setDraft((d) => ({ ...d, divisor: v }))} />
              : <input readOnly aria-label={tt("ls.divide_by", "Divide by (kg)")} value={(draft.priceBasis || "unit") === "unit" ? "—" : qtyText(basisDivisor(draft.priceBasis, draft.divisor))} className={sbkInput} />}
          </Field>
          <Field label={tt("ls.unit_price", "Unit price")} required><NumberInput testId="ls-price" label={tt("ls.unit_price", "Unit price")} value={draft.unitPrice} onChange={(v) => setDraft((d) => ({ ...d, unitPrice: v }))} /></Field>
          <Field label={tt("ls.freight", "Freight")}><NumberInput label={tt("ls.freight", "Freight")} value={draft.freight} onChange={(v) => setDraft((d) => ({ ...d, freight: v }))} /></Field>
          <Field label={tt("ls.tax_q", "Tax?")}>
            <Select label={tt("ls.tax_q", "Tax?")} value={taxOn ? "yes" : "no"} onChange={(v) => setTaxOn(v === "yes")} options={[["no", tt("ls.no", "No")], ["yes", tt("ls.yes", "Yes")]]} />
          </Field>
          {taxOn && <Field label={tt("ls.tax_pct", "Tax %")}><NumberInput label={tt("ls.tax_pct", "Tax %")} value={draft.taxPct} onChange={(v) => setDraft((d) => ({ ...d, taxPct: v }))} /></Field>}
          {taxOn && (
            <Field label={tt("ls.tax_type", "Tax type")} wide>
              <Select label={tt("ls.tax_type", "Tax type")} value={taxes.find((x) => x.name === draft.taxName && x.pct === Number(draft.taxPct))?.id || ""} onChange={(v) => { const tx = taxes.find((x) => x.id === v); setDraft((d) => ({ ...d, taxName: tx?.name ?? v, taxPct: tx?.pct ?? d.taxPct ?? 0 })); }}
                options={[["", tt("sbk.select", "Select")], ...taxes.map((x) => [x.id, `${x.name} (${x.pct}%)${x.country ? " · " + x.country : ""}`] as [string, string])]} />
            </Field>
          )}
        </div>
        <div data-testid="ls-line-calc" className="-mx-3 space-y-0.5 bg-emerald-50 px-3 py-2 text-[11px] text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-100">
          {(draft.priceBasis || "unit") !== "unit" && (
            <div className="flex justify-between gap-2"><span className="font-bold">{tt("ls.divided_total", "Divided total")}</span>
              <bdi className="tabular-nums" data-testid="ls-divided">{fmt(Number(draft.netKg) || 0)} kg ÷ {fmt(basisDivisor(draft.priceBasis, draft.divisor))} = <b>{fmt(draftBilled)}</b></bdi></div>
          )}
          <div className="flex justify-between gap-2"><span className="font-bold">{tt("ls.line_amount", "Amount")}</span>
            <bdi className="tabular-nums" data-testid="ls-amount">{fmt(draftBilled)} × {fmt(Number(draft.unitPrice) || 0)} = <b className="text-[13px]">{branchCurrency} {fmt(draftAmount)}</b></bdi></div>
        </div>
        {/* Local sale has NO custom duty (owner spec). */}
        <button type="button" data-testid="ls-add-item" onClick={addItem} disabled={finished} className={cn(btn, "w-full border border-blue-200 bg-blue-50 text-blue-800 hover:bg-blue-100")}><Plus className="h-4 w-4" aria-hidden="true" />{tt("ls.add_item", "Add item")}</button>
        {itemError && <p role="alert" className="flex items-center gap-1 text-xs font-semibold text-rose-700"><AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />{itemError}</p>}
        {footer(() => setStep(3))}
      </>
    );
    right = <>{goodsTable(true)}{bottomCards(false)}</>;
  } else if (step === 3) {
    left = (
      <>
        <SbkSection icon={MapPin}>{tt("sbk.process_status", "Process Status")}</SbkSection>
        <ol data-testid="ls-steps" className="space-y-1">
          {steps.map((st) => {
            const active = step === st.n, done = st.n < step || (step5Open && !active), can = !active && (st.n < 5 || step5Open);
            return (
              <li key={st.n} aria-current={active ? "step" : undefined}>
                <button type="button" data-testid={`ls-tab-${st.n}`} disabled={!can} onClick={() => { keepReports(); goStep(st.n); }}
                  title={st.n === 5 && !step5Open ? tt("ls.s5_locked_hint", "Opens after the bill is transferred") : undefined}
                  className={cn("flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-start text-xs", active ? "bg-blue-50 font-semibold text-blue-800 dark:bg-blue-950/40 dark:text-blue-200" : "enabled:hover:bg-slate-50 dark:enabled:hover:bg-slate-800")}>
                  <span className={cn("grid h-5 w-5 shrink-0 place-items-center rounded-full text-[10px] font-bold", done ? "bg-emerald-600 text-white" : active ? "bg-blue-700 text-white" : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300")}>
                    {done ? <Check className="h-3 w-3" aria-hidden="true" /> : st.n}
                  </span>
                  {st.n}. {st.label}
                </button>
              </li>
            );
          })}
        </ol>
        <SbkSection icon={NotebookPen}>{tt("ls.booking_remarks", "Booking remarks / terms")}</SbkSection>
        <textarea aria-label={tt("ls.booking_remarks", "Booking remarks / terms")} value={remarks} readOnly={!editable} onChange={(e) => setRemarks(e.target.value)} rows={3} className={areaCls} placeholder={tt("ls.remarks_ph", "Payment terms, invoice note, delivery instruction…")} />
        {footer(() => { keepReports(); setStep(4); })}
      </>
    );
    right = (
      <>
        {goodsTable(true)}
        <SbkReportCards form={reportForm} lang={lang} labels={reportNames} saved={savedReports} facts={{ loadingReport: deliveryRows, paymentReport: paymentRows, orderReportRemarks: goodsRowsCard }}
          setField={setReport} onSave={saveDraft} readOnly={!editable} busy={savingDraft} notice={null} onPrint={printA4} onDownloadPdf={printA4} />
      </>
    );
  } else if (step === 4) {
    left = (
      <>
        <SbkSection icon={FileText}>{tt("sbk.booking_details", "Booking Details")}</SbkSection>
        <SbkRows rows={[
          [tt("ls.booking_no", "Booking no."), billNoShown || AUTO], [tt("ls.customer_account_dr", "Customer account (Dr)"), customerAcc?.accountName], [tt("ls.sales_account_cr", "Sales account (Cr)"), salesAcc?.accountName],
          [tt("ls.payment_condition", "Payment condition"), pcLabel], [tt("ls.col_final", "Final amount"), `${branchCurrency} ${fmt(totals.grand)}`, { strong: true }],
          [tt("sbk.status", "Status"), step5Open ? tt("ls.posted", "Posted") : tt("sbk.pending_transfer", "Pending Transfer")],
        ] as CardRow[]} />
        <SbkSection icon={Search}>{tt("sbk.check_before_transfer", "Check Before Transfer")}</SbkSection>
        <ul data-testid="ls-checklist" className="-my-1 divide-y divide-slate-100 dark:divide-slate-800">
          {checks.map(([label, ok, key]) => (
            <li key={key} data-testid={`ls-check-${key}`} data-ok={ok ? "1" : "0"} className="flex min-h-9 items-center gap-2 py-1 text-xs">
              <span className={cn("grid h-4 w-4 shrink-0 place-items-center rounded", ok ? "bg-emerald-600 text-white" : "border border-slate-300 bg-white")}>{ok && <Check className="h-3 w-3" aria-hidden="true" />}</span>
              <span className="min-w-0 flex-1 font-semibold">{label}</span>
              <span className={cn("shrink-0 rounded px-1.5 py-0.5 text-[11px] font-bold", ok ? "bg-emerald-50 text-emerald-700" : "bg-amber-100 text-amber-800")}>{ok ? tt("sbk.confirmed", "Confirmed") : tt("sbk.missing", "Missing")}</span>
            </li>
          ))}
        </ul>
        <SbkSection icon={BookOpen}>{tt("sbk.transfer_roznamcha", "Transfer → Business Roznamcha")}</SbkSection>
        <div className="flex flex-col sm:grid sm:grid-cols-2 gap-2">
          {filled(tt("sbk.roznamcha", "Roznamcha"), tt("sbk.business_roznamcha", "Business Roznamcha"), true)}
          {filled(tt("sbk.dr_serial", "DR Serial No."), posted?.debitSerial)}
          {filled(tt("sbk.cr_serial", "CR Serial No."), posted?.creditSerial)}
        </div>
        {!step5Open && <p className="text-[11px] text-slate-600 dark:text-slate-300">{tt("sbk.serials_after_transfer", "Serial numbers, date and user are filled automatically after Transfer.")}</p>}
        <div className="grid grid-cols-3 gap-2" data-testid="ls-step4-footer">
          <button type="button" data-testid="ls-back" onClick={() => setStep(3)} className={plainBtn}><ChevronLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />{tt("sbk.back", "Back")}</button>
          {saveButton}
          {step5Open ? (
            <button type="button" data-testid="ls-next" onClick={() => setStep(5)} className={mainBtn}>{tt("sbk.next", "Next")}<ChevronRight className="h-4 w-4 rtl:rotate-180" aria-hidden="true" /></button>
          ) : (
            <button type="button" data-testid="ls-transfer" title={tt("ls.transfer_post_v2", "Transfer & Post (Dr customer / Cr sales)")} onClick={postTransfer} disabled={postDisabled} className={mainBtn}>
              {posting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <ArrowLeftRight className="h-4 w-4" aria-hidden="true" />}{tt("sbk.transfer", "Transfer")}
            </button>
          )}
        </div>
        {!step5Open && !posting && checks.some(([, ok]) => !ok) && <p className="text-[11px] font-semibold text-amber-800 dark:text-amber-200">{tt("ls.post_disabled", "Posting is enabled once goods, accounts and the bill report are complete.")}</p>}
        {messages}
      </>
    );
    right = <>{goodsTable(false)}{bottomCards(true)}{ledgerPreview}</>;
  }
  const lotReport = <SbkLotReport goodsEntries={lotLines} lang={lang} orderId={savedOrderId || ""} posted={step5Open} />;
  const testIds: Record<number, string> = { 1: "ls-step1-booking", 2: "ls-step2-goods", 3: "ls-step3-reports", 4: "ls-step4-bill" };

  return (
    <div dir={isRtl ? "rtl" : "ltr"} className="w-full space-y-3 pb-6">
      {invoiceRecord && <TradeDocumentCenter open onClose={() => setInvoiceRecord(null)} txnKind="sales" source="sales_order"
        record={invoiceRecord} scope={{
          countryId: invoiceRecord.country_id ?? null,
          countryBranchId: invoiceRecord.country_branch_id ?? null,
          cityBranchId: invoiceRecord.city_branch_id ?? null,
        }} />}

      <SbkTopBar lang={lang} orderNo={billNoShown} isLocal posted={step5Open} busy={savingDraft || posting}
        onRegister={() => router.push("/dashboard/sales/local-sales")}
        // a full load, so the open bill's entries never stay in the new form
        onNew={() => { window.location.href = "/dashboard/sales/local-sales?mode=new"; }}
        onClose={() => router.push("/dashboard/sales/local-sales")}
        actions={[
          { key: "save", label: editLocked ? tt("ls.save_changes", "Save changes") : tt("ls.save_draft", "Save draft"), icon: Save, disabled: savingDraft || posting || finished, onClick: () => void saveDraft() },
          { key: "view-a4", label: tt("ls.view_bill_a4", "View Bill (A4)"), icon: Eye, onClick: () => setShowA4(true) },
          { key: "print", label: tt("ls.print_a4", "Print / PDF (A4)"), icon: Printer, onClick: printA4 },
          { key: "invoice-templates", label: tt("invtpl.invoice_templates", "Invoice Templates"), icon: FileCheck2, disabled: !savedOrderId || invoiceBusy, onClick: openInvoiceTemplates },
          ...(savedOrderId && editLocked && canCancelPosted ? [{ key: "cancel-bill", label: tt("ls.cancel_bill", "Cancel Bill (with reversal)"), icon: Ban, disabled: cancelBusy, onClick: () => void cancelBill() }] : []),
        ]} />
      {cancelError && <p role="alert" data-testid="ls-cancel-error" className="text-xs font-semibold text-rose-700">{cancelError}</p>}
      {editError && <p role="alert" className="text-xs font-semibold text-rose-700">{editError}</p>}
      {invoiceError && <p role="alert" className="text-xs font-semibold text-rose-700">{tt("tdoc.preview_failed", "Could not build this document. Please try again.")}</p>}
      {editLocked && <p role="status" data-testid="ls-edit-locked" className="text-xs font-semibold text-amber-800 dark:text-amber-200">{canEditPosted ? tt("ls.posted_edit_hint", "Posted bill: a changed amount is posted to the ledger as an adjustment. Goods, accounts and branch stay fixed.") : tt("sreg.edit_locked", "Transferred bookings are locked")}</p>}

      {step <= 4 ? (
        <BookingStepFrame testId={testIds[step]} step={step} name={steps[step - 1].label} lang={lang} left={<div className="-mt-3 space-y-3">{left}</div>} lotReport={lotReport}>
          {topCards}
          {right}
        </BookingStepFrame>
      ) : (
        <LocalSalesStep5
          lang={lang}
          orderId={savedOrderId}
          billNo={billNoShown}
          total={totals.grand}
          currency={branchCurrency}
          conditionLabel={`${pcLabel} · ${pbLabel}`}
          branchName={branchName}
          debitName={customerAcc ? `${customerAcc.accountCode} · ${customerAcc.accountName}` : ""}
          creditName={salesAcc ? `${salesAcc.accountCode} · ${salesAcc.accountName}` : ""}
          payHref={payHref}
          deliveryHref="/dashboard/sales/sales-loading"
          deliveryLabel={dtLabel}
          lotReport={lotReport}
          onBack={() => setStep(4)}
        >
          {topCards}
          {goodsTable(false)}
          {bottomCards(true)}
        </LocalSalesStep5>
      )}

      {/* the A4 bill: always ready for Print, shown over the page by View Bill */}
      <div role={showA4 ? "dialog" : undefined} aria-modal={showA4 || undefined} aria-label={tt("ls.view_bill_a4", "View Bill (A4)")}
        className={showA4 ? "fixed inset-0 z-50 overflow-auto bg-black/50 p-4" : "hidden"} onClick={() => setShowA4(false)}>
        <div className="mx-auto w-fit" onClick={(e) => e.stopPropagation()}>
          <div className="mb-2 flex justify-end gap-2">
            <button type="button" data-testid="ls-print-a4" onClick={printA4} className={plainBtn}><Printer className="h-4 w-4" aria-hidden="true" />{tt("ls.print_a4", "Print / PDF (A4)")}</button>
            <button type="button" onClick={() => setShowA4(false)} aria-label={tt("sbk.close", "Close")} className={plainBtn}><X className="h-4 w-4" aria-hidden="true" /></button>
          </div>
          {a4Bill}
        </div>
      </div>

      {stockPanelOpen && typeof document !== "undefined" && createPortal(
        <SalesStockPanel open lang={lang} initialGroup="warehouse" onClose={() => setStockPanelOpen(false)} onConfirm={(lot) => pickPanelLot(lot)} />,
        document.body
      )}

      {/* Row detail modal — View (line) / Check (stock) from the 3-dot menu */}
      {rowDetail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => setRowDetail(null)}>
          <div dir={isRtl ? "rtl" : "ltr"} className="max-h-[calc(100dvh-2rem)] overflow-y-auto w-full max-w-md rounded-2xl bg-white p-4 shadow-xl dark:bg-slate-900" onClick={(e) => e.stopPropagation()}>
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-black text-slate-900 dark:text-white">
                {rowDetail.mode === "check" ? tt("ls.check_stock", "Check stock") : tt("ls.view_item", "Item details")} · {rowDetail.it.name}
              </h3>
              <button type="button" onClick={() => setRowDetail(null)} className="text-slate-400 hover:text-slate-700"><X className="h-4 w-4" /></button>
            </div>
            {rowDetail.mode === "check" ? (
              <div className="space-y-1.5 text-xs">
                <KV k={tt("ls.lot", "Lot")} v={rowDetail.it.lotNo || "—"} />
                <KV k={tt("ls.warehouse", "Warehouse")} v={rowDetail.it.warehouse || "—"} />
                <KV k={tt("ls.avail_in_lot", "Available in lot")} v={`${fmt(rowDetail.it.availableQty ?? 0)} ${rowDetail.it.unit}`} />
                <KV k={tt("ls.this_line", "This line")} v={`${fmt(rowDetail.it.qty)} ${rowDetail.it.unit}`} />
                <KV k={tt("ls.after_sale", "Remaining after sale")} v={`${fmt(Math.max(0, (rowDetail.it.availableQty ?? 0) - rowDetail.it.qty))} ${rowDetail.it.unit}`} />
              </div>
            ) : (
              <div className="space-y-1.5 text-xs">
                <KV k={tt("ls.col_goods", "Goods")} v={[rowDetail.it.name, rowDetail.it.brand, rowDetail.it.size].filter(Boolean).join(" · ")} />
                <KV k={tt("ls.hs_code", "HS code")} v={rowDetail.it.hsCode || "—"} />
                <KV k={tt("ls.qty", "Quantity")} v={`${fmt(rowDetail.it.qty)} ${rowDetail.it.unit}`} />
                <KV k={tt("ls.col_weight", "Gross / net")} v={`${fmt(rowDetail.it.grossKg)} / ${fmt(rowDetail.it.netKg)} kg`} />
                <KV k={tt("ls.unit_price", "Unit price")} v={`${branchCurrency} ${fmt(rowDetail.it.unitPrice)}`} />
                <KV k={tt("ls.freight", "Freight")} v={`${branchCurrency} ${fmt(rowDetail.it.freight)}`} />
                <KV k={tt("ls.col_tax", "Tax")} v={rowDetail.it.taxPct ? `${rowDetail.it.taxPct}% · ${branchCurrency} ${fmt(lineTax(rowDetail.it))}` : "—"} />
                <KV k={tt("ls.col_final", "Final amount")} v={`${branchCurrency} ${fmt(lineFinal(rowDetail.it))}`} />
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ── small presentational helpers (the fields of Sales Booking) ─────────────
const areaCls = "w-full resize-y rounded-lg border border-slate-200 bg-white p-2.5 text-base outline-none focus:border-blue-500 read-only:bg-slate-50 sm:text-xs dark:border-slate-700 dark:bg-slate-950 dark:read-only:bg-slate-900";

function Field({ label, required, wide, children }: { label: string; required?: boolean; wide?: boolean; children: React.ReactNode }) {
  return (
    <div className={wide ? "col-span-2 min-w-0" : "min-w-0"}>
      <span className={sbkLabel}>{label}{required && <span className="text-red-500"> *</span>}</span>
      {children}
    </div>
  );
}

function DateInput({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  return <input type="date" aria-label={label} value={value || ""} onChange={(e) => onChange(e.target.value)} className={sbkInput} />;
}

function NumberInput({ value, onChange, label, testId }: { value: number | undefined; onChange: (v: number) => void; label: string; testId?: string }) {
  return <input type="number" inputMode="decimal" min="0" step="any" dir="ltr" placeholder="0" aria-label={label} data-testid={testId} value={value || ""} onChange={(e) => onChange(Number(e.target.value))} className={sbkInput} />;
}

function Select({ value, onChange, options, label }: { value: string; onChange: (v: string) => void; options: Array<[string, string]>; label: string }) {
  return (
    <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className={sbkInput}>
      {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    </select>
  );
}

function KV({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex justify-between gap-2">
      <span className="font-medium text-slate-500">{k}</span>
      <span className="min-w-0 break-words text-end font-bold text-slate-800 dark:text-slate-200">{v}</span>
    </div>
  );
}

type A4Props = {
  tt: (key: string, fallback: string) => string;
  dir: "rtl" | "ltr";
  currency: string;
  branchName: string;
  bookingNo: string;
  bookingDate: string;
  voucherNo: string;
  customer: AccountRow | null;
  seller: AccountRow | null;
  items: GoodsItem[];
  totals: { sub: number; tax: number; grand: number; netKg: number; grossKg: number; qty: number };
  rows: Array<[string, string]>;
  reports: Array<[string, string]>;
};

/** The Local Sale bill on an A4 page (210 × 297 mm) — what Print / PDF produces. */
const LocalSaleA4Bill = forwardRef<HTMLDivElement, A4Props>(function LocalSaleA4Bill(
  { tt, dir, currency, branchName, bookingNo, bookingDate, voucherNo, customer, seller, items, totals, rows, reports }, ref
) {
  const party = (title: string, acc: AccountRow | null, accent: string) => (
    <div className="overflow-hidden rounded-md border border-slate-300">
      <div className={`px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-white ${accent}`}>{title}</div>
      <div className="space-y-0.5 p-2.5">
        <div className="text-[13px] font-black leading-tight text-slate-900">{acc?.companyName || acc?.accountName || "—"}</div>
        {acc?.companyName && <div className="text-[11px] font-bold text-slate-700">{acc.accountName}</div>}
        <div className="font-mono text-[10.5px] text-slate-600"><bdi>{acc?.accountCode || "—"}</bdi></div>
        {acc?.trn && <div className="text-[10.5px] text-slate-600"><span className="font-semibold">{tt("ls.trn", "TRN / tax no.")}:</span> <bdi>{acc.trn}</bdi></div>}
        {acc?.address && <div className="text-[10.5px] leading-snug text-slate-600">{acc.address}</div>}
        {(acc?.mobile || acc?.email) && <div className="text-[10.5px] text-slate-600"><bdi>{[acc?.mobile, acc?.email].filter(Boolean).join(" · ")}</bdi></div>}
      </div>
    </div>
  );
  const written = reports.filter(([, text]) => text && text.trim());
  return (
    <div ref={ref} dir={dir} data-testid="ls-a4-bill"
      className="ls-a4 mx-auto flex w-[210mm] max-w-none flex-col bg-white p-[12mm] text-slate-900 shadow-xl"
      style={{ minHeight: "297mm" }}>
      <div className="flex items-start justify-between gap-4 border-b-4 border-blue-900 pb-3">
        <div>
          <div className="text-[20px] font-black tracking-tight text-blue-900">{tt("ls.sales_bill", "Sales Bill")}</div>
          <div className="text-[11px] font-semibold text-slate-500">{tt("ls.local_sales", "Local Sales")}</div>
          <div className="text-[11px] text-slate-500">{branchName}</div>
        </div>
        <div className="min-w-[60mm] rounded-md bg-blue-900 px-3 py-2 text-[11px] text-white">
          <div className="flex justify-between gap-3"><span className="opacity-80">{tt("ls.booking_no", "Booking no.")}</span><bdi className="font-mono font-bold">{bookingNo || "—"}</bdi></div>
          <div className="flex justify-between gap-3"><span className="opacity-80">{tt("ls.booking_date", "Booking date")}</span><bdi className="font-bold">{bookingDate}</bdi></div>
          {voucherNo && <div className="flex justify-between gap-3"><span className="opacity-80">{tt("ls.voucher_no", "Voucher / Rojnamcha no.")}</span><bdi className="font-mono font-bold">{voucherNo}</bdi></div>}
          <div className="flex justify-between gap-3"><span className="opacity-80">{tt("ls.currency", "Currency")}</span><bdi className="font-bold">{currency}</bdi></div>
        </div>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-3">
        {party(tt("ls.sales_account_cr", "Sales account (Cr)"), seller, "bg-emerald-700")}
        {party(tt("ls.customer_account_dr", "Customer account (Dr)"), customer, "bg-blue-900")}
      </div>

      <div className="mt-3 grid grid-cols-3 gap-x-4 gap-y-1 rounded-md border border-slate-200 bg-slate-50 p-2.5 text-[10.5px]">
        {rows.map(([k, v]) => (
          <div key={k} className="flex justify-between gap-2"><span className="text-slate-500">{k}</span><span className="text-end font-bold">{v || "—"}</span></div>
        ))}
      </div>

      <table className="mt-3 w-full border-collapse text-[10.5px]">
        <thead>
          <tr className="bg-blue-900 text-white">
            <th className="border border-blue-900 px-1.5 py-1 text-start">#</th>
            <th className="border border-blue-900 px-1.5 py-1 text-start">{tt("ls.col_goods", "Goods · brand · size · HS")}</th>
            <th className="border border-blue-900 px-1.5 py-1 text-start">{tt("ls.lot", "Lot")}</th>
            <th className="border border-blue-900 px-1.5 py-1 text-end">{tt("ls.col_qty", "Qty / unit")}</th>
            <th className="border border-blue-900 px-1.5 py-1 text-end">{tt("ls.col_weight", "Gross / net")}</th>
            <th className="border border-blue-900 px-1.5 py-1 text-end">{tt("ls.unit_price", "Unit price")}</th>
            <th className="border border-blue-900 px-1.5 py-1 text-end">{tt("ls.col_tax", "Tax (% · amt)")}</th>
            <th className="border border-blue-900 px-1.5 py-1 text-end">{tt("ls.col_final", "Final amount")}</th>
          </tr>
        </thead>
        <tbody>
          {items.length === 0 && (
            <tr><td colSpan={8} className="border border-slate-300 py-6 text-center text-slate-400">{tt("ls.no_goods", "No goods entered yet")}</td></tr>
          )}
          {items.map((it, i) => (
            <tr key={it.key} className="even:bg-slate-50">
              <td className="border border-slate-300 px-1.5 py-1">{i + 1}</td>
              <td className="border border-slate-300 px-1.5 py-1">
                <div className="font-bold">{it.name}</div>
                <div className="text-[9.5px] text-slate-500">{[it.brand, it.size, it.hsCode ? `HS ${it.hsCode}` : "", it.warehouse].filter(Boolean).join(" · ")}</div>
              </td>
              <td className="border border-slate-300 px-1.5 py-1 font-mono text-[9.5px]"><bdi>{it.lotNo || it.lot || "—"}</bdi></td>
              <td className="border border-slate-300 px-1.5 py-1 text-end"><bdi>{fmt(it.qty)} {it.unit}</bdi></td>
              <td className="border border-slate-300 px-1.5 py-1 text-end"><bdi>{fmt(it.grossKg)} / {fmt(it.netKg)}</bdi></td>
              <td className="border border-slate-300 px-1.5 py-1 text-end"><bdi>{fmt(it.unitPrice)}</bdi></td>
              <td className="border border-slate-300 px-1.5 py-1 text-end"><bdi>{it.taxPct ? `${it.taxPct}% · ${fmt(lineTax(it))}` : "—"}</bdi></td>
              <td className="border border-slate-300 px-1.5 py-1 text-end font-bold"><bdi>{fmt(lineFinal(it))}</bdi></td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="mt-3 flex justify-end">
        <div className="w-[80mm] overflow-hidden rounded-md border border-slate-300 text-[11px]">
          <div className="flex justify-between px-2.5 py-1"><span className="text-slate-500">{tt("ls.items_qty", "Items · qty")}</span><bdi className="font-bold">{items.length} · {fmt(totals.qty)}</bdi></div>
          <div className="flex justify-between px-2.5 py-1"><span className="text-slate-500">{tt("ls.net_gross", "Net / gross")}</span><bdi className="font-bold">{fmt(totals.netKg)} / {fmt(totals.grossKg)} kg</bdi></div>
          <div className="flex justify-between px-2.5 py-1"><span className="text-slate-500">{tt("ls.col_subtotal", "Subtotal")}</span><bdi className="font-bold">{currency} {fmt(totals.sub)}</bdi></div>
          <div className="flex justify-between px-2.5 py-1"><span className="text-slate-500">{tt("ls.col_tax", "Tax")}</span><bdi className="font-bold">{currency} {fmt(totals.tax)}</bdi></div>
          <div className="flex justify-between bg-blue-900 px-2.5 py-1.5 text-white"><span className="font-bold">{tt("ls.grand_total", "Total")}</span><bdi className="font-black">{currency} {fmt(totals.grand)}</bdi></div>
        </div>
      </div>

      {written.length > 0 && (
        <div className="mt-3 space-y-1.5">
          {written.map(([title, text]) => (
            <div key={title} className="rounded-md border border-slate-200 px-2.5 py-1.5">
              <div className="text-[9.5px] font-black uppercase tracking-wider text-slate-500">{title}</div>
              <p className="whitespace-pre-wrap text-[10.5px] leading-relaxed">{text}</p>
            </div>
          ))}
        </div>
      )}

      <div className="mt-auto grid grid-cols-3 gap-6 pt-10 text-center text-[10.5px]">
        {[tt("vch.prepared_by", "Prepared by"), tt("vch.approved_by", "Approved by"), tt("ls.customer_signature", "Customer signature")].map((label) => (
          <div key={label}><div className="border-t border-slate-400 pt-1 text-slate-600">{label}</div></div>
        ))}
      </div>
    </div>
  );
});
