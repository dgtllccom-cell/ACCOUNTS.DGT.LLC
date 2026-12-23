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
import { SalesStockPanel } from "@/features/sales/components/sales-stock-panel";
import type { AvailableLot } from "@/lib/sales/available-lots";
import { basisDivisor, billedQty, lineWeights, perUnit, type PriceBasis } from "@/lib/sales/local-sale-line";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SearchSelect, type SearchSelectOption } from "@/components/ui/search-select";
import { ErpDatePicker } from "@/components/ui/erp-date-picker";
import { UnifiedActionMenu } from "@/components/ui/unified-action-menu";
import { TradeDocumentCenter } from "@/features/reports/components/trade-document-center";
import { apiGet, apiPatch, apiPost } from "@/lib/api/client";
import { t } from "@/lib/i18n/ui";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { rtlLanguages } from "@/lib/i18n/languages";
import { accountInBookingScope, isCustomerAccount, isLocalSalesDebitAccount } from "@/lib/sales/ledger-scope";
import {
  ArrowLeft, Save, Printer, ChevronLeft, Package, Receipt, ArrowDownLeft, ArrowUpRight, Check, Pencil,
  Truck, Wallet, FileText, Plus, CheckCircle2, Loader2, AlertTriangle, X, Search, Send
} from "lucide-react";
import { BkCard, BkFormPart, BkRows, BkStepFooter, bkCardClass } from "@/components/booking/booking-ui";
import { LocalSalesStep5 } from "@/features/sales/components/local-sales-step5";
import { salesWorkflowDestination } from "@/lib/sales/payment-workflow";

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
        remarks, billReport, billReportRequired: true, goodsName: items.map((i) => i.name).join(", "),
      },
      goodsEntries,
      totals: { grandFinal: totals.grand, grandPrimaryFinal: totals.grand, subtotal: totals.sub, tax: totals.tax, totalNet: totals.netKg, totalGross: totals.grossKg },
      reports: { delivery: deliveryReport, payment: paymentReport, goods: goodsReport, bill: billReport },
      saleSource: "local", saleMode: "local",
    };
  }, [items, customerAcc, salesAcc, paymentCondition, payBy, payBankName, payRef, chequeNo, chequeDate, chequeBank, deliveryType, deliveryDate, deliverTo, costPaidBy, creditDays, creditFrom, creditToDate, advancePct, advanceAmount, remainingAmount, brokerYes, brokerAcc, remarks, billReport, totals, deliveryReport, paymentReport, goodsReport]);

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

  const postDisabled = !billReport.trim() || items.length === 0 || !customerAcc || !debitAccountEligible || !salesAcc || posting || Boolean(posted) || editLocked;

  async function saveDraft() {
    if (!customerAcc || !debitAccountEligible || !salesAcc || items.length === 0) { setPostError(tt("ls.err_incomplete", "Select customer, sales account and at least one item first.")); return; }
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
    } catch (e: any) {
      setPostError(e?.message || tt("ls.err_save", "Could not save the draft."));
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

  const [topBarSlot, setTopBarSlot] = useState<HTMLElement | null>(null);
  useEffect(() => { setTopBarSlot(document.getElementById("erp-page-actions-slot")); }, []);
  const headerActions = (
    <div className="flex flex-wrap items-center gap-1.5" data-testid="ls-header-actions">
      <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700 ring-1 ring-inset ring-emerald-700/10 dark:bg-emerald-950/50 dark:text-emerald-300">{roleLabel}</span>
      <Button variant="outline" size="sm" className="h-8 gap-1.5" data-testid="ls-save-top" onClick={saveDraft} disabled={savingDraft || posting || Boolean(posted) || (editLocked && !canEditPosted)}>
        {savingDraft ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}{editLocked ? tt("ls.save_changes", "Save changes") : tt("ls.save_draft", "Save draft")}
      </Button>
      <Button type="button" variant="outline" size="sm" className="h-8 gap-1.5" data-testid="ls-print-top" onClick={() => {
        // the A4 bill is on step 4: show it first, then print what is there
        if (step !== 4) setStep(4);
        setTimeout(printA4, 120);
      }}>
        <Printer className="h-3.5 w-3.5" />{tt("ls.print_a4", "Print / PDF (A4)")}
      </Button>
      <Button type="button" variant="outline" size="sm" className="h-8 gap-1.5"
        onClick={openInvoiceTemplates} disabled={!savedOrderId || invoiceBusy} title={!savedOrderId ? tt("ls.save_first", "Save the bill first") : undefined}>
        <FileText className="h-3.5 w-3.5" />{tt("invtpl.invoice_templates", "Invoice Templates")}
      </Button>
      {invoiceError && <span role="alert" className="text-xs text-rose-700">{tt("tdoc.preview_failed", "Could not build this document. Please try again.")}</span>}
    </div>
  );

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
  const goStep = (n: number) => { if (n === 5 && !finished && !editLocked) return; setStep(n); };
  const statusBadge = (
    <span className={`whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-bold ${finished || editLocked ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-amber-200 bg-amber-50 text-amber-700"}`}>
      {finished || editLocked ? tt("ls.posted", "Posted") : tt("ls.draft", "Draft")}
    </span>
  );
  const partyRows = (a: AccountRow | null): Array<[React.ReactNode, React.ReactNode]> => [
    [tt("ls.account_no", "Account no."), a?.accountCode || AUTO],
    [tt("ls.account_name", "Account name"), a?.accountName || AUTO],
    [tt("ls.company", "Company"), a?.companyName || AUTO],
    [tt("ls.trn", "TRN / tax no."), a?.trn || AUTO],
    [tt("ls.address", "Address"), a?.address || AUTO],
    [tt("ls.phone_email", "Phone · email"), [a?.mobile, a?.email].filter(Boolean).join(" · ") || AUTO],
  ];
  const topCards = (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-[1.25fr_1fr_1fr]" data-testid="ls-top-cards">
      <BkCard testId="ls-card-bill" title={tt("ls.bill_details", "Bill details")} icon={Receipt} actions={statusBadge}>
        <BkRows rows={[
          [tt("ls.booking_no", "Booking no."), billNoShown || AUTO],
          [tt("ls.booking_date", "Booking date"), bookingDate],
          [tt("ls.delivery_date", "Delivery date"), deliveryDate],
          [tt("ls.delivery_type", "Delivery type"), dtLabel],
          [tt("ls.payment_condition", "Payment condition"), pcLabel],
          [tt("ls.pay_by", "Pay by"), pbLabel],
          [tt("ls.currency", "Currency"), branchCurrency],
          ...(brokerYes && brokerAcc ? [[tt("ls.broker", "Broker"), `${brokerAcc.accountCode} · ${brokerAcc.accountName}`] as [React.ReactNode, React.ReactNode]] : []),
        ]} />
        <div data-testid="ls-bill-user" className="mt-1 flex items-center gap-2.5 rounded-xl border border-slate-100 bg-slate-50 px-3 py-2 dark:border-slate-800 dark:bg-slate-800/50">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[#0b1f44] text-[11px] font-bold text-white">{initials}</span>
          <div className="min-w-0 flex-1"><b className="block truncate text-[12.5px]">{userName}</b><small className="block text-[11px] text-slate-500">{roleLabel}</small></div>
          <div className="shrink-0 border-s border-slate-200 ps-3 text-end dark:border-slate-700"><small className="block text-[10.5px] text-slate-500">{tt("ls.branch", "Branch")}</small><b className="block text-[12px] text-blue-700 dark:text-blue-300">{branchName}</b></div>
        </div>
      </BkCard>
      <BkCard testId="ls-card-sales" title={tt("ls.sales_account_cr", "Sales account (Cr)")} icon={ArrowUpRight}><BkRows rows={partyRows(salesAcc)} /></BkCard>
      <BkCard testId="ls-card-customer" title={tt("ls.customer_account_dr", "Customer account (Dr)")} icon={ArrowDownLeft}><BkRows rows={partyRows(customerAcc)} /></BkCard>
    </div>
  );
  const goodsTable = (withActions: boolean) => (
    <BkCard flush testId="ls-goods-table" title={tt("ls.goods_table", "Goods table")} icon={Package}
      actions={<span className="rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-bold text-blue-700 dark:bg-blue-950/40 dark:text-blue-300">{items.length}</span>}>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] text-[12px]">
          <thead>
            <tr className="bg-slate-50 text-[10.5px] uppercase text-slate-500 dark:bg-slate-900">
              <th className="px-3 py-2 text-start">#</th>
              <th className="px-3 py-2 text-start">{tt("ls.col_goods", "Goods · brand · size · HS")}</th>
              <th className="px-3 py-2 text-end">{tt("ls.col_qty", "Qty / unit")}</th>
              <th className="px-3 py-2 text-end">{tt("ls.col_weight", "Gross / net")}</th>
              <th className="px-3 py-2 text-end">{tt("ls.col_price", "Unit price / freight")}</th>
              <th className="px-3 py-2 text-end">{tt("ls.col_subtotal", "Subtotal")}</th>
              <th className="px-3 py-2 text-end">{tt("ls.col_tax", "Tax (% · amt)")}</th>
              <th className="px-3 py-2 text-end">{tt("ls.col_final", "Final amount")}</th>
              {withActions && <th className="px-3 py-2 text-center">{tt("ls.col_action", "Action")}</th>}
            </tr>
          </thead>
          <tbody>
            {items.length === 0 && (
              <tr><td colSpan={9} className="py-8 text-center text-slate-400">{tt("ls.no_goods", "No goods entered yet")}</td></tr>
            )}
            {items.map((it, idx) => (
              <tr key={it.key} className="border-b border-slate-100 dark:border-slate-800/70">
                <td className="px-3 py-2">{idx + 1}</td>
                <td className="px-3 py-2"><div className="font-bold text-slate-900 dark:text-slate-100">{it.name}</div><div className="text-[11px] text-slate-500">{[it.brand, it.size].filter(Boolean).join(" · ")}{it.hsCode ? ` · HS ${it.hsCode}` : ""}{it.lot ? ` · ${it.lot}` : ""}{it.warehouse ? ` · ${it.warehouse}` : ""}</div></td>
                <td className="px-3 py-2 text-end">{it.qty} {it.unit}</td>
                <td className="px-3 py-2 text-end">{fmt(it.grossKg)} / {fmt(it.netKg)}</td>
                <td className="px-3 py-2 text-end">{fmt(it.unitPrice)} / {fmt(it.freight)}{(it.priceBasis || "unit") !== "unit" && <div className="text-[10.5px] text-slate-500"><bdi>{fmt(it.netKg)} kg ÷ {fmt(basisDivisor(it.priceBasis, it.divisor))} = {fmt(billedQty(it))}</bdi></div>}</td>
                <td className="px-3 py-2 text-end">{fmt(lineSubtotal(it))}</td>
                <td className="px-3 py-2 text-end">{it.taxPct ? `${it.taxPct}% · ${fmt(lineTax(it))}` : "—"}</td>
                <td className="px-3 py-2 text-end font-black text-[#0b1f44] dark:text-slate-100">{branchCurrency} {fmt(lineFinal(it))}</td>
                {withActions && (
                  <td className="px-3 py-2 text-center">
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
            ))}
          </tbody>
          {items.length > 0 && (
            <tfoot>
              <tr className="bg-slate-50 font-black dark:bg-slate-900">
                <td className="px-3 py-2" />
                <td className="px-3 py-2">{tt("ls.grand_total", "Total")}</td>
                <td className="px-3 py-2 text-end">{fmt(totals.qty)}</td>
                <td className="px-3 py-2 text-end">{fmt(totals.grossKg)} / {fmt(totals.netKg)}</td>
                <td className="px-3 py-2" />
                <td className="px-3 py-2 text-end">{fmt(totals.sub)}</td>
                <td className="px-3 py-2 text-end">{fmt(totals.tax)}</td>
                <td className="px-3 py-2 text-end text-[#0b1f44] dark:text-slate-100">{branchCurrency} {fmt(totals.grand)}</td>
                {withActions && <td />}
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </BkCard>
  );
  const deliveryRows: Array<[React.ReactNode, React.ReactNode]> = [[tt("ls.delivery_type", "Delivery type"), dtLabel], [tt("ls.delivery_date", "Delivery date"), deliveryDate], [tt("ls.deliver_to", "Deliver to"), dtoLabel], [tt("ls.cost_paid_by", "Cost paid by"), cpLabel]];
  const paymentRows: Array<[React.ReactNode, React.ReactNode]> = [
    [tt("ls.payment_condition", "Condition"), pcLabel], [tt("ls.pay_by", "Pay by"), pbLabel],
    ...(paymentCondition === "credit" ? [[tt("ls.to_date", "To date (pay by)"), creditToDate] as [React.ReactNode, React.ReactNode]] : []),
    ...(paymentCondition === "cash" ? [[tt("ls.pay_by_date", "Pay by date"), cashPayDate] as [React.ReactNode, React.ReactNode]] : []),
    [tt("ls.grand_total", "Total"), `${branchCurrency} ${fmt(totals.grand)}`],
  ];
  const goodsRowsCard: Array<[React.ReactNode, React.ReactNode]> = [[tt("ls.items_qty", "Items · qty"), `${items.length} · ${fmt(totals.qty)}`], [tt("ls.net_gross", "Net / gross"), `${fmt(totals.netKg)} / ${fmt(totals.grossKg)} kg`], [tt("ls.col_subtotal", "Subtotal"), `${branchCurrency} ${fmt(totals.sub)}`], [tt("ls.col_tax", "Tax"), `${branchCurrency} ${fmt(totals.tax)}`], [tt("ls.col_final", "Final amount"), `${branchCurrency} ${fmt(totals.grand)}`]];
  const bottomCards = (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-3" data-testid="ls-bottom-cards">
      <BkCard title={tt("ls.delivery_details", "Delivery details")} icon={Truck}><BkRows rows={deliveryRows} /></BkCard>
      <BkCard title={tt("ls.payment_details", "Payment details")} icon={Wallet}><BkRows rows={paymentRows} /></BkCard>
      <BkCard title={tt("ls.goods_details", "Goods details")} icon={Package}><BkRows rows={goodsRowsCard} /></BkCard>
    </div>
  );
  const reportCards = (canEdit: boolean) => (
    <div className="space-y-3">
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <LsReportCard lang={lang} testId="ls-report-delivery" kind="loading" icon={Truck} title={tt("ls.delivery_report", "Delivery report")} rows={deliveryRows}
          value={deliveryReport} onChange={setDeliveryReport} ph={tt("ls.write_delivery", "Write the delivery report…")} editable={canEdit} />
        <LsReportCard lang={lang} testId="ls-report-payment" kind="payment" icon={Wallet} title={tt("ls.payment_report", "Payment report")} rows={paymentRows}
          value={paymentReport} onChange={setPaymentReport} ph={tt("ls.write_payment", "Write the payment report…")} editable={canEdit} />
        <LsReportCard lang={lang} testId="ls-report-goods" kind="goods" icon={Package} title={tt("ls.goods_report", "Goods report")} rows={goodsRowsCard}
          value={goodsReport} onChange={setGoodsReport} ph={tt("ls.write_goods", "Write the goods report…")} editable={canEdit} />
      </div>
      <LsReportCard lang={lang} testId="ls-report-bill" kind="final" icon={FileText} title={tt("ls.bill_report", "Bill report")} required
        value={billReport} onChange={setBillReport} ph={tt("ls.bill_report_ph", "Write the bill report…")} editable={canEdit} />
      {brokerYes && brokerAcc && (
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-[12px] font-semibold text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200">
          {tt("ls.broker_details", "Broker details")}: {brokerAcc.companyName ? brokerAcc.companyName + " · " : ""}{brokerAcc.accountCode} · {brokerAcc.accountName}{brokerAcc.trn ? ` · TRN ${brokerAcc.trn}` : ""}{brokerAcc.mobile ? ` · ${brokerAcc.mobile}` : ""}{brokerAcc.email ? ` · ${brokerAcc.email}` : ""}
        </div>
      )}
    </div>
  );
  const ledgerPreview = (
    <BkCard flush testId="ls-ledger" title={tt("ls.ledger_report", "Ledger report (Dr / Cr)")} icon={FileText}
      actions={<span className="rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-bold text-blue-700 dark:bg-blue-950/40 dark:text-blue-300">{posted?.voucherNo || AUTO}</span>}>
      <div className="overflow-x-auto">
        <table className="w-full text-[12px]">
          <thead>
            <tr className="bg-slate-50 text-[10.5px] uppercase text-slate-500 dark:bg-slate-900">
              <th className="px-3 py-2 text-start">{tt("ls.sr", "Sr")}</th>
              <th className="px-3 py-2 text-start">{tt("ls.account_no", "Account no.")}</th>
              <th className="px-3 py-2 text-start">{tt("ls.account_name", "Account name")}</th>
              <th className="px-3 py-2 text-start">{tt("ls.serial_no", "Serial no.")}</th>
              <th className="px-3 py-2 text-end">{tt("ls.debit", "Debit")}</th>
              <th className="px-3 py-2 text-end">{tt("ls.credit", "Credit")}</th>
            </tr>
          </thead>
          <tbody>
            <tr className="border-b border-slate-100 dark:border-slate-800/70">
              <td className="px-3 py-2">1</td>
              <td className="px-3 py-2 font-mono font-bold">{customerAcc?.accountCode || AUTO}</td>
              <td className="px-3 py-2">{customerAcc?.accountName || AUTO}</td>
              <td className="px-3 py-2 text-slate-500">{posted?.debitSerial || AUTO}</td>
              <td className="px-3 py-2 text-end font-black">{branchCurrency} {fmt(totals.grand)}</td>
              <td className="px-3 py-2 text-end">—</td>
            </tr>
            <tr>
              <td className="px-3 py-2">2</td>
              <td className="px-3 py-2 font-mono font-bold">{salesAcc?.accountCode || AUTO}</td>
              <td className="px-3 py-2">{salesAcc?.accountName || AUTO}</td>
              <td className="px-3 py-2 text-slate-500">{posted?.creditSerial || AUTO}</td>
              <td className="px-3 py-2 text-end">—</td>
              <td className="px-3 py-2 text-end font-black">{branchCurrency} {fmt(totals.grand)}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p className="px-4 py-2 text-[11px] text-slate-500">{tt("ls.posting_rule", "Posting rule: Dr customer account / Cr sales account. The server generates the voucher, Rojnamcha no. and all serials on transfer.")}</p>
    </BkCard>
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
        [tt("ls.bill_report", "Bill report"), billReport],
        [tt("ls.delivery_report", "Delivery report"), deliveryReport],
        [tt("ls.payment_report", "Payment report"), paymentReport],
        [tt("ls.goods_report", "Goods report"), goodsReport],
        [tt("ls.booking_remarks", "Booking remarks / terms"), remarks],
      ]} />
  );
  const lblCls = "mb-1 block text-[12px] font-semibold text-slate-600 dark:text-slate-300";

  return (
    <div dir={isRtl ? "rtl" : "ltr"} className="min-h-screen bg-slate-50 dark:bg-slate-950">
      {invoiceRecord && <TradeDocumentCenter open onClose={() => setInvoiceRecord(null)} txnKind="sales" source="sales_order"
        record={invoiceRecord} scope={{
          countryId: invoiceRecord.country_id ?? null,
          countryBranchId: invoiceRecord.country_branch_id ?? null,
          cityBranchId: invoiceRecord.city_branch_id ?? null,
        }} />}

      {/* Title + five equal step buttons (same as Local Purchase) */}
      <div className="px-4 pt-3" data-testid="ls-topbar">
       <div className="space-y-2 rounded-2xl border border-blue-100 bg-gradient-to-b from-white to-blue-50/70 px-3 py-2 shadow-[0_1px_2px_rgba(16,24,40,0.05),0_6px_16px_-10px_rgba(16,24,40,0.18)] dark:border-slate-800 dark:from-slate-900 dark:to-slate-900">
        <div className="flex flex-wrap items-center gap-2.5">
          <span aria-hidden="true" className="grid h-[30px] w-[30px] shrink-0 place-items-center rounded-lg bg-blue-50 text-blue-600 dark:bg-blue-950/40 dark:text-blue-400"><FileText className="h-4 w-4" /></span>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <h1 className="truncate text-base font-bold text-[#0b1f44] dark:text-white sm:text-[17px]">{tt("ls.local_sales", "Local Sales")}{draftSavedNo && <> · <bdi data-testid="ls-bill-no" className="font-mono text-blue-700">{draftSavedNo}</bdi></>}</h1>
              {statusBadge}
            </div>
            <p className="truncate text-[11.5px] text-slate-500">{draftSavedNo ? <>{tt("ls.editing", "Editing")} <bdi className="font-mono font-bold text-blue-700">{draftSavedNo}</bdi></> : AUTO} · {branchName}</p>
            {editError && <p role="alert" className="text-[11px] font-semibold text-rose-600">{editError}</p>}
            {editLocked && <p role="status" data-testid="ls-edit-locked" className="text-[11px] font-semibold text-amber-700">{canEditPosted ? tt("ls.posted_edit_hint", "Posted bill: a changed amount is posted to the ledger as an adjustment. Goods, accounts and branch stay fixed.") : tt("sreg.edit_locked", "Transferred bookings are locked")}</p>}
          </div>
          {/* Save / Print / Invoice Templates live in the page's top bar (Back … ✕); shown here only when there is no top bar */}
          {topBarSlot ? createPortal(headerActions, topBarSlot) : headerActions}
        </div>
        <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-2 dark:border-slate-800">
          <nav className="flex w-full flex-1 gap-1 sm:grid sm:grid-cols-5 sm:gap-1.5 lg:w-auto lg:min-w-[560px]" data-testid="ls-steps" aria-label={tt("ls.steps", "Steps")}>
            {steps.map((st) => {
              const active = step === st.n;
              const done = st.n < step || (finished && st.n < 5);
              return (
                <button key={st.n} type="button" onClick={() => goStep(st.n)} data-testid={`ls-tab-${st.n}`} aria-label={`${st.n} ${st.label}`}
                  aria-current={active ? "step" : undefined} disabled={st.n === 5 && !finished && !editLocked}
                  title={st.n === 5 && !finished && !editLocked ? tt("ls.s5_locked_hint", "Opens after the bill is transferred") : undefined}
                  className={`flex h-10 min-w-0 items-center justify-center gap-2 rounded-xl border px-2 text-[13px] font-bold transition disabled:cursor-not-allowed disabled:opacity-50 ${active ? "flex-[3] border-blue-700 bg-blue-700 text-white shadow-sm sm:flex-none" : "flex-1 border-slate-200 bg-white text-slate-700 hover:bg-slate-50 sm:flex-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"}`}>
                  <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-full text-[11px] ${active ? "bg-white text-blue-700" : done ? "bg-blue-700 text-white" : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"}`}>
                    {done && !active ? <CheckCircle2 className="h-3 w-3" /> : st.n}
                  </span>
                  <span className={`truncate ${active ? "inline" : "hidden sm:inline"}`}>{st.label}</span>
                </button>
              );
            })}
          </nav>
          <div className="flex flex-wrap items-center gap-1.5 border-s border-blue-100 ps-2 dark:border-slate-700">
            <a href="/dashboard/sales/local-sales" data-testid="ls-register" className="inline-flex h-10 min-w-[96px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-[13px] font-bold text-[#0b1f44] hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
              <ArrowLeft className="h-3.5 w-3.5 rtl:rotate-180" />{tt("lpw.register", "Register")}
            </a>
            <a href="/dashboard/sales/local-sales?mode=new" data-testid="ls-new" className="inline-flex h-10 min-w-[96px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-[13px] font-bold text-[#0b1f44] hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
              <Plus className="h-3.5 w-3.5" />{tt("lpw.new", "New")}
            </a>
          </div>
        </div>
       </div>
      </div>

      <div className="px-4 pb-6 pt-3">
        {step <= 2 ? (
          <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[400px_minmax(0,1fr)]">
            <div className="min-w-0 space-y-3" data-testid="ls-left">
              {step === 1 && (
                <>
                  <BkFormPart n={1} title={tt("ls.part_accounts", "Accounts")} testId="ls-part-accounts">
                    <Field label={tt("ls.booking_date", "Booking date") + " *"}>
                      <ErpDatePicker mode="single" lang={lang as any} size="sm" value={{ from: bookingDate }} onApply={(v: any) => { if (v.from) setBookingDate(v.from); }} />
                    </Field>
                    <Field label={tt("ls.customer_account_dr", "Customer account (Dr)") + " *"}>
                      <SearchSelect label="" options={customerOptions} value={customerAccId} onValueChange={setCustomerAccId} placeholder={tt("ls.select_account", "Select account…")} />
                    </Field>
                    <Field label={tt("ls.sales_account_cr", "Sales account (Cr)") + " *"}>
                      <SearchSelect label="" options={sellerOptions} value={salesAccId} onValueChange={setSalesAccId} placeholder={tt("ls.select_account", "Select account…")} />
                    </Field>
                  </BkFormPart>

                  <BkFormPart n={2} title={tt("ls.delivery", "Delivery")} testId="ls-part-delivery" grid>
                    <Field label={tt("ls.delivery_type", "Delivery type") + " *"}>
                      <Select value={deliveryType} onChange={setDeliveryType} options={[
                        ["warehouse_transfer", tt("ls.dt_warehouse", "Warehouse transfer")],
                        ["loading", tt("ls.dt_loading", "Loading")],
                        ["direct", tt("ls.dt_direct", "Direct delivery")],
                        ["pickup", tt("ls.dt_pickup", "Customer pickup")],
                      ]} />
                    </Field>
                    <Field label={tt("ls.delivery_date", "Delivery date") + " *"}>
                      <ErpDatePicker mode="single" lang={lang as any} size="sm" value={{ from: deliveryDate }} onApply={(v: any) => setDeliveryDate(v.from ?? "")} />
                    </Field>
                    <Field label={tt("ls.deliver_to", "Deliver to")}>
                      <Select value={deliverTo} onChange={setDeliverTo} options={[
                        ["customer_wh", tt("ls.dto_customer_wh", "Customer warehouse")],
                        ["our_wh", tt("ls.dto_our_wh", "Our warehouse")],
                        ["port_other", tt("ls.dto_port_other", "Port / other")],
                      ]} />
                    </Field>
                    <Field label={tt("ls.cost_paid_by", "Delivery cost paid by")}>
                      <Select value={costPaidBy} onChange={setCostPaidBy} options={[
                        ["seller", tt("ls.cp_seller", "Seller (us)")],
                        ["customer", tt("ls.cp_customer", "Customer")],
                      ]} />
                    </Field>
                  </BkFormPart>

                  <BkFormPart n={3} title={tt("ls.payment", "Payment")} testId="ls-part-payment">
                    <div className="grid grid-cols-2 gap-2.5">
                      <Field label={tt("ls.payment_condition", "Payment condition") + " *"}>
                        <Select value={paymentCondition} onChange={setPaymentCondition} options={[
                          ["cash", tt("ls.pc_cash", "Cash pay")],
                          ["credit", tt("ls.pc_credit", "Credit pay")],
                          ["advance", tt("ls.pc_advance", "Advance pay")],
                          ["invoice", tt("ls.pc_invoice", "Invoice pay")],
                        ]} />
                      </Field>
                      <Field label={tt("ls.pay_by", "Pay by (method)") + " *"}>
                        <Select value={payBy} onChange={setPayBy} options={[
                          ["invoice", tt("ls.pb_invoice", "Invoice payment")],
                          ["bank", tt("ls.pb_bank", "Bank transfer")],
                          ["cash", tt("ls.pb_cash", "Cash")],
                          ["cheque", tt("ls.pb_cheque", "Cheque")],
                        ]} />
                      </Field>
                    </div>
                    {payBy === "bank" && (
                      <div className="grid grid-cols-2 gap-2.5">
                        <Field label={tt("ls.pay_bank_name", "Bank name")}><Input value={payBankName} onChange={(e) => setPayBankName(e.target.value)} className="h-10 rounded-xl" /></Field>
                        <Field label={tt("ls.pay_ref", "Reference no.")}><Input value={payRef} onChange={(e) => setPayRef(e.target.value)} className="h-10 rounded-xl" /></Field>
                      </div>
                    )}
                    {payBy === "cheque" && (
                      <div className="grid grid-cols-2 gap-2.5">
                        <Field label={tt("ls.pay_cheque_no", "Cheque no.")}><Input value={chequeNo} onChange={(e) => setChequeNo(e.target.value)} className="h-10 rounded-xl" /></Field>
                        <Field label={tt("ls.pay_cheque_date", "Cheque date")}><ErpDatePicker mode="single" lang={lang as any} size="sm" value={{ from: chequeDate }} onApply={(v: any) => setChequeDate(v.from ?? "")} /></Field>
                        <Field label={tt("ls.pay_cheque_bank", "Cheque bank")}><Input value={chequeBank} onChange={(e) => setChequeBank(e.target.value)} className="h-10 rounded-xl" /></Field>
                        <Field label={tt("ls.pay_ref", "Reference no.")}><Input value={payRef} onChange={(e) => setPayRef(e.target.value)} className="h-10 rounded-xl" /></Field>
                      </div>
                    )}
                    {paymentCondition === "cash" && (
                      <Field label={tt("ls.pay_by_date", "Pay by date") + " *"}>
                        <ErpDatePicker mode="single" lang={lang as any} size="sm" value={{ from: cashPayDate }} onApply={(v: any) => setCashPayDate(v.from ?? "")} />
                      </Field>
                    )}
                    {paymentCondition === "credit" && (
                      <div className="grid grid-cols-2 gap-2.5">
                        <Field label={tt("ls.credit_days", "Credit days") + " *"}><Input type="number" value={creditDays} onChange={(e) => setCreditDays(Number(e.target.value))} className="h-10 rounded-xl" /></Field>
                        <Field label={tt("ls.from_date", "From date") + " *"}><ErpDatePicker mode="single" lang={lang as any} size="sm" value={{ from: creditFrom }} onApply={(v: any) => setCreditFrom(v.from ?? "")} /></Field>
                        <Field label={tt("ls.to_date", "To date (pay by)")}><Input value={creditToDate} readOnly className="h-10 rounded-xl bg-slate-50 dark:bg-slate-800" /></Field>
                      </div>
                    )}
                    {paymentCondition === "advance" && (
                      <div className="grid grid-cols-2 gap-2.5">
                        <Field label={tt("ls.advance_pct", "Advance %") + " *"}><Input type="number" value={advancePct} onChange={(e) => setAdvancePct(Number(e.target.value))} className="h-10 rounded-xl" /></Field>
                        <Field label={tt("ls.advance_amount", "Advance amount")}><Input value={fmt(advanceAmount)} readOnly className="h-10 rounded-xl bg-slate-50 dark:bg-slate-800" /></Field>
                        <Field label={tt("ls.advance_pay_date", "Advance pay-by date")}><ErpDatePicker mode="single" lang={lang as any} size="sm" value={{ from: advancePayDate }} onApply={(v: any) => setAdvancePayDate(v.from ?? "")} /></Field>
                        <Field label={tt("ls.remaining_amount", "Remaining amount")}><Input value={fmt(remainingAmount)} readOnly className="h-10 rounded-xl bg-slate-50 dark:bg-slate-800" /></Field>
                        <Field label={tt("ls.remaining_pay_date", "Remaining pay-by date")}><ErpDatePicker mode="single" lang={lang as any} size="sm" value={{ from: remainingPayDate }} onApply={(v: any) => setRemainingPayDate(v.from ?? "")} /></Field>
                      </div>
                    )}
                    {paymentCondition === "invoice" && (
                      <div className="grid grid-cols-2 gap-2.5">
                        <Field label={tt("ls.invoice_ref", "Invoice reference") + " *"}><Input value={invoiceRef} onChange={(e) => setInvoiceRef(e.target.value)} className="h-10 rounded-xl" /></Field>
                        <Field label={tt("ls.invoice_due", "Due date")}><ErpDatePicker mode="single" lang={lang as any} size="sm" value={{ from: invoiceDue }} onApply={(v: any) => setInvoiceDue(v.from ?? "")} /></Field>
                      </div>
                    )}
                    <p className="text-[11px] text-slate-500">{tt("ls.amounts_after_goods", "Amounts are calculated after goods are entered.")}</p>
                  </BkFormPart>

                  <BkFormPart n={4} title={tt("ls.part_broker_remarks", "Broker & Remarks")} testId="ls-part-broker">
                    <div className="grid grid-cols-2 gap-2.5">
                      <Field label={tt("ls.broker_q", "Broker?")}>
                        <Select value={brokerYes ? "yes" : "no"} onChange={(v) => setBrokerYes(v === "yes")} options={[["no", tt("ls.no", "No")], ["yes", tt("ls.yes", "Yes")]]} />
                      </Field>
                      {brokerYes && (
                        <Field label={tt("ls.broker_name", "Broker name") + " *"}>
                          <SearchSelect label="" options={accountOptions()} value={brokerAccId} onValueChange={setBrokerAccId} placeholder={tt("ls.select_broker", "Select broker…")} />
                        </Field>
                      )}
                    </div>
                    {brokerYes && brokerAcc && (
                      <p className="text-[11.5px] font-semibold text-slate-700 dark:text-slate-200">
                        {tt("ls.broker_account", "Broker account")}: {brokerAcc.accountCode} · {brokerAcc.accountName}{brokerAcc.trn ? ` · TRN ${brokerAcc.trn}` : ""}{brokerAcc.mobile ? ` · ${brokerAcc.mobile}` : ""}
                      </p>
                    )}
                    <div>
                      <div className="mb-1 flex items-center justify-between gap-2">
                        <span className={lblCls}>{tt("ls.booking_remarks", "Booking remarks / terms")}</span>
                        <BillReportLibraryPicker variant="light" kind="final" lang={lang} onPick={(text) => setRemarks(text)} />
                      </div>
                      <textarea value={remarks} onChange={(e) => setRemarks(e.target.value)} rows={3}
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-[13px] shadow-xs dark:border-slate-700 dark:bg-slate-950"
                        placeholder={tt("ls.remarks_ph", "Payment terms, invoice note, delivery instruction…")} />
                    </div>
                  </BkFormPart>
                </>
              )}

              {step === 2 && (
                <>
                  <BkFormPart n={1} title={tt("ls.part_warehouse_stock", "Warehouse & Stock")} testId="ls-part-stock">
                    <Field label={tt("ls.warehouse", "Warehouse")}>
                      <Select value={warehouseFilter} onChange={setWarehouseFilter} options={[["", tt("ls.all_warehouses", "All warehouses")] as [string, string], ...warehouseNames.map((w) => [w, w] as [string, string])]} />
                    </Field>
                    <Field label={tt("ls.item", "Item (from stock)") + " *"}>
                      <div className="flex gap-1.5">
                        <div className="min-w-0 flex-1">
                          <SearchSelect label="" options={goodsOptions} value={draft.goodsId || ""} onValueChange={pickGoods} placeholder={tt("ls.select_item", "Select item…")} />
                        </div>
                        <Button type="button" variant="outline" data-testid="ls-open-stock" onClick={() => setStockPanelOpen(true)}
                          className="h-10 shrink-0 gap-1 rounded-xl border-blue-200 bg-blue-50 px-2.5 text-xs font-semibold text-blue-800 hover:bg-blue-100">
                          <Search className="h-3.5 w-3.5" />{tt("sbk.open_stock", "Open Stock")}
                        </Button>
                      </div>
                    </Field>
                    {draft.goodsId && (
                      <div data-testid="ls-goods-details" className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700">
                        <div className="flex items-center justify-between gap-2 bg-slate-50 px-3 py-1.5 text-[12px] font-bold text-[#0b1f44] dark:bg-slate-800/60 dark:text-slate-100">
                          <span className="flex items-center gap-1.5"><Package className="h-3.5 w-3.5 text-blue-700" />{draft.name || tt("ls.goods_details", "Goods details")}</span>
                          {draft.lotNo && <bdi className="font-mono">{draft.lotNo}</bdi>}
                        </div>
                        <div className="grid grid-cols-2 gap-x-3 gap-y-1 p-2.5 text-[11.5px]">
                          <KV k={tt("ls.hs_code", "HS code")} v={draft.hsCode || "—"} />
                          <KV k={tt("ls.brand", "Brand")} v={draft.brand || "—"} />
                          <KV k={tt("ls.size", "Size")} v={draft.size || "—"} />
                          <KV k={tt("ls.origin", "Origin")} v={draft.origin || "—"} />
                          <KV k={tt("ls.warehouse", "Warehouse")} v={draft.warehouse || "—"} />
                          <KV k={tt("ls.purchase_account", "Purchase account")} v={[draft.purchaseAccountNo, draft.purchaseAccountName].filter(Boolean).join(" · ") || "—"} />
                        </div>
                        {(() => {
                          // whole lot → already sold → balance, each with its KG (per-unit KG × quantity) — same figures as before
                          const bal = draftLot?.available ?? draft.availableQty ?? 0;
                          const sold = draftLot?.soldQty ?? 0;
                          const total = draftLot?.totalQty || bal + sold;
                          const g1 = Number(draft.grossPerUnit) || 0, n1 = Number(draft.netPerUnit) || 0;
                          const u = draft.unit || "";
                          const kg = (q: number) => (g1 || n1 ? `${fmt(q * g1)} / ${fmt(q * n1)} kg` : "—");
                          const cell = (testId: string, label: string, q: number, strong?: boolean) => (
                            <div data-testid={testId} className="px-2 py-1.5 text-center">
                              <div className="text-[10px] font-bold uppercase tracking-wide text-slate-500">{label}</div>
                              <div className={`text-[14px] font-black tabular-nums ${strong ? "text-blue-700 dark:text-blue-300" : "text-[#0b1f44] dark:text-slate-100"}`}><bdi>{fmt(q)} {u}</bdi></div>
                              <div className="text-[10px] tabular-nums text-slate-500"><bdi>{kg(q)}</bdi></div>
                            </div>
                          );
                          return (
                            <div className="grid grid-cols-3 divide-x divide-slate-100 border-t border-slate-100 rtl:divide-x-reverse dark:divide-slate-800 dark:border-slate-800">
                              {cell("ls-lot-total", tt("ls.lot_total", "Total in lot"), total)}
                              {cell("ls-lot-sold", tt("ls.lot_sold", "Already sold"), sold)}
                              {cell("ls-lot-balance", tt("ls.lot_balance", "Balance"), bal, true)}
                            </div>
                          );
                        })()}
                      </div>
                    )}
                  </BkFormPart>

                  <BkFormPart n={2} title={tt("ls.part_qty_weight", "Quantity & Weight")} testId="ls-part-qty">
                    <div className="grid grid-cols-2 gap-2.5" data-testid="ls-line-form">
                      <Field label={tt("ls.qty", "Quantity")}><Input type="number" data-testid="ls-qty" value={draft.qty ?? 0} onChange={(e) => setDraft((d) => withWeights({ ...d, qty: Number(e.target.value) }))} className="h-10 rounded-xl" /></Field>
                      <Field label={tt("ls.unit", "Unit")}>
                        {draft.goodsId
                          ? <div data-testid="ls-unit" className="flex h-10 items-center rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm font-bold text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">{draft.unit || "—"}</div>
                          : <Input value={draft.unit ?? "kg"} onChange={(e) => setDraft((d) => ({ ...d, unit: e.target.value }))} className="h-10 rounded-xl" />}
                      </Field>
                      <Field label={`${tt("ls.gross_per_unit", "Gross per unit (kg)")}${draft.unit ? ` · 1 ${draft.unit}` : ""}`}><Input type="number" data-testid="ls-gross-unit" value={draft.grossPerUnit ?? 0} onChange={(e) => setDraft((d) => withWeights({ ...d, grossPerUnit: Number(e.target.value) }))} className="h-10 rounded-xl" /></Field>
                      <Field label={`${tt("ls.net_per_unit", "Net per unit (kg)")}${draft.unit ? ` · 1 ${draft.unit}` : ""}`}><Input type="number" data-testid="ls-net-unit" value={draft.netPerUnit ?? 0} onChange={(e) => setDraft((d) => withWeights({ ...d, netPerUnit: Number(e.target.value) }))} className="h-10 rounded-xl" /></Field>
                    </div>
                    <div className="grid grid-cols-2 gap-2 rounded-xl border border-blue-100 bg-blue-50/60 p-2 text-[11px] dark:border-blue-900 dark:bg-blue-950/30" data-testid="ls-line-weights">
                      <div><div className="font-bold text-slate-500">{tt("ls.total_gross", "Total gross (kg)")}</div><div className="text-[14px] font-black tabular-nums" data-testid="ls-total-gross"><bdi>{fmt(Number(draft.grossKg) || 0)}</bdi></div></div>
                      <div><div className="font-bold text-slate-500">{tt("ls.total_net", "Total net (kg)")}</div><div className="text-[14px] font-black tabular-nums" data-testid="ls-total-net"><bdi>{fmt(Number(draft.netKg) || 0)}</bdi></div></div>
                    </div>
                  </BkFormPart>

                  <BkFormPart n={3} title={tt("ls.part_price_tax", "Price & Tax")} testId="ls-part-price">
                    <div className="grid grid-cols-2 gap-2.5">
                      <Field label={tt("ls.price_basis", "Price per")}>
                        <Select value={draft.priceBasis || "unit"} onChange={(v) => setDraft((d) => ({ ...d, priceBasis: v as PriceBasis }))}
                          options={[["unit", `${tt("ls.basis_unit", "Per unit")}${draft.unit ? ` (${draft.unit})` : ""}`], ["kg", tt("ls.basis_kg", "Per KG")], ["ton", tt("ls.basis_ton", "Per Ton (1,000 kg)")], ["custom", tt("ls.basis_custom", "Per custom KG")]] as [string, string][]} />
                      </Field>
                      <Field label={tt("ls.divide_by", "Divide by (kg)")}>
                        {draft.priceBasis === "custom"
                          ? <Input type="number" data-testid="ls-divisor" value={draft.divisor ?? 0} onChange={(e) => setDraft((d) => ({ ...d, divisor: Number(e.target.value) }))} className="h-10 rounded-xl" />
                          : <div className="flex h-10 items-center rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm font-bold text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"><bdi>{(draft.priceBasis || "unit") === "unit" ? "—" : fmt(basisDivisor(draft.priceBasis, draft.divisor))}</bdi></div>}
                      </Field>
                      <Field label={tt("ls.unit_price", "Unit price")}><Input type="number" data-testid="ls-price" value={draft.unitPrice ?? 0} onChange={(e) => setDraft((d) => ({ ...d, unitPrice: Number(e.target.value) }))} className="h-10 rounded-xl" /></Field>
                      <Field label={tt("ls.freight", "Freight")}><Input type="number" value={draft.freight ?? 0} onChange={(e) => setDraft((d) => ({ ...d, freight: Number(e.target.value) }))} className="h-10 rounded-xl" /></Field>
                      <Field label={tt("ls.tax_q", "Tax?")}>
                        <Select value={taxOn ? "yes" : "no"} onChange={(v) => setTaxOn(v === "yes")} options={[["no", tt("ls.no", "No")], ["yes", tt("ls.yes", "Yes")]]} />
                      </Field>
                      {taxOn && (
                        <Field label={tt("ls.tax_type", "Tax type")}>
                          <Select value={taxes.find((x) => x.name === draft.taxName && x.pct === Number(draft.taxPct))?.id || ""} onChange={(v) => { const tx = taxes.find((x) => x.id === v); setDraft((d) => ({ ...d, taxName: tx?.name ?? v, taxPct: tx?.pct ?? d.taxPct ?? 0 })); }}
                            options={taxes.map((x) => [x.id, `${x.name} (${x.pct}%)${x.country ? " · " + x.country : ""}`] as [string, string])} />
                        </Field>
                      )}
                      {taxOn && (
                        <Field label={tt("ls.tax_pct", "Tax %")}><Input type="number" value={draft.taxPct ?? 0} onChange={(e) => setDraft((d) => ({ ...d, taxPct: Number(e.target.value) }))} className="h-10 rounded-xl" /></Field>
                      )}
                    </div>
                    <div className="rounded-xl border border-blue-100 bg-blue-50/60 p-2 text-[11.5px] text-[#0b1f44] dark:border-blue-900 dark:bg-blue-950/30 dark:text-slate-100" data-testid="ls-line-calc">
                      {(draft.priceBasis || "unit") !== "unit" && (
                        <div className="flex justify-between gap-2"><span className="font-bold">{tt("ls.divided_total", "Divided total")}</span>
                          <bdi className="tabular-nums" data-testid="ls-divided">{fmt(Number(draft.netKg) || 0)} kg ÷ {fmt(basisDivisor(draft.priceBasis, draft.divisor))} = <b>{fmt(draftBilled)}</b></bdi></div>
                      )}
                      <div className="flex justify-between gap-2"><span className="font-bold">{tt("ls.line_amount", "Amount")}</span>
                        <bdi className="tabular-nums" data-testid="ls-amount">{fmt(draftBilled)} × {fmt(Number(draft.unitPrice) || 0)} = <b className="text-[13px]">{branchCurrency} {fmt(draftAmount)}</b></bdi></div>
                    </div>
                  </BkFormPart>
                  {/* Local sale has NO custom duty (owner spec). */}
                  <Button type="button" onClick={addItem} disabled={finished} className="h-10 w-full gap-1.5 rounded-xl bg-blue-700 hover:bg-blue-800"><Plus className="h-4 w-4" />{tt("ls.add_item", "Add item")}</Button>
                  {itemError && <p className="flex items-center gap-1 text-[11px] font-semibold text-rose-600"><AlertTriangle className="h-3.5 w-3.5" />{itemError}</p>}
                </>
              )}

              <BkStepFooter
                lang={lang}
                saving={savingDraft}
                onBack={step > 1 ? () => setStep(step - 1) : undefined}
                onSave={finished ? undefined : saveDraft}
                saveTestId="ls-save"
                onNext={() => setStep(step + 1)}
                nextTestId="ls-next"
                className="shadow-none"
              />
              {postError && <p className="flex items-center gap-1 rounded-lg bg-rose-50 px-2.5 py-1.5 text-[11px] font-semibold text-rose-700 dark:bg-rose-950/30 dark:text-rose-300"><AlertTriangle className="h-3.5 w-3.5 shrink-0" />{postError}</p>}
              {justSaved && !posted && <p data-testid="ls-saved-msg" className="flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300"><CheckCircle2 className="h-3.5 w-3.5" />{tt("ls.draft_saved", "Draft saved")}: <bdi className="font-mono">{draftSavedNo || "—"}</bdi></p>}
            </div>

            <div className="min-w-0 space-y-3">
              {topCards}
              {goodsTable(true)}
              {bottomCards}
            </div>
          </div>
        ) : step === 3 ? (
          <div className="space-y-3" data-testid="ls-step3-reports">
            {topCards}
            {goodsTable(true)}
            {reportCards(editable)}
            <BkStepFooter
              lang={lang}
              saving={savingDraft}
              onBack={() => setStep(2)}
              onSave={finished ? undefined : saveDraft}
              saveTestId="ls-save"
              onNext={() => { keepReports(); setStep(4); }}
              nextLabel={tt("ls.next_verify", "Next: Verify")}
              nextTestId="ls-next"
            />
            {justSaved && !posted && <p data-testid="ls-saved-msg" className="flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300"><CheckCircle2 className="h-3.5 w-3.5" />{tt("ls.draft_saved", "Draft saved")}: <bdi className="font-mono">{draftSavedNo || "—"}</bdi></p>}
          </div>
        ) : step === 4 ? (
          <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[280px_minmax(0,1fr)]" data-testid="ls-step4-bill">
            <aside className="space-y-3 lg:sticky lg:top-3">
              <BkCard title={tt("ls.check", "Check")} icon={CheckCircle2}>
                <BkRows rows={[
                  [tt("ls.col_goods", "Goods"), items.length ? `✓ ${items.length}` : "—"],
                  [tt("ls.accounts", "Accounts"), customerAcc && salesAcc ? "✓ Dr / Cr" : "—"],
                  [tt("ls.bill_report", "Bill report"), billReport.trim() ? "✓" : "—"],
                  [tt("ls.grand_total", "Total"), `${branchCurrency} ${fmt(totals.grand)}`],
                ]} />
              </BkCard>
              <BkCard title={tt("ls.posting_rule_short", "Dr customer / Cr sales")} icon={FileText}>
                <BkRows rows={[
                  ["DR", customerAcc ? `${customerAcc.accountCode} · ${customerAcc.accountName}` : "—"],
                  ["CR", salesAcc ? `${salesAcc.accountCode} · ${salesAcc.accountName}` : "—"],
                ]} />
              </BkCard>
              <div className={`${bkCardClass} space-y-2 p-3`}>
                <Button type="button" variant="outline" onClick={() => setShowA4((v) => !v)} className="h-10 w-full gap-1.5 rounded-xl" data-testid="ls-view-a4">
                  <FileText className="h-4 w-4" />{tt("ls.view_bill_a4", "View Bill (A4)")}
                </Button>
                <Button type="button" variant="outline" onClick={openInvoiceTemplates} disabled={!savedOrderId || invoiceBusy} className="h-10 w-full gap-1.5 rounded-xl">
                  <FileText className="h-4 w-4" />{tt("invtpl.invoice_templates", "Invoice Templates")}
                </Button>
              </div>
            </aside>
            <div className="min-w-0 space-y-3">
              <div className={`${bkCardClass} flex items-center gap-3 px-4 py-3`}>
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-blue-700 text-white"><CheckCircle2 className="h-5 w-5" /></span>
                <div className="min-w-0"><b className="block text-[15px] text-[#0b1f44] dark:text-white">{tt("ls.step4_title", "Step 4 – Verify & Transfer")}</b>
                  <p className="text-[11.5px] text-slate-500">{tt("ls.step4_hint", "Check the whole bill below. If everything is correct, press Transfer & Post (Dr customer / Cr sales).")}</p></div>
              </div>
              {topCards}
              {goodsTable(false)}
              {reportCards(false)}
              {ledgerPreview}
              <div className={showA4 ? "overflow-x-auto rounded-2xl bg-slate-200/70 p-3 dark:bg-slate-800/60 sm:p-5" : "hidden"}>{a4Bill}</div>

              <div data-testid="ls-step4-footer" className={`${bkCardClass} flex flex-wrap items-center justify-end gap-2 p-2`}>
                <Button type="button" variant="outline" onClick={() => setStep(3)} className="h-10 min-w-[130px] flex-1 gap-1.5 rounded-xl sm:flex-none"><ChevronLeft className="h-4 w-4 rtl:rotate-180" />{tt("ls.back_to_edit", "Back to Edit")}</Button>
                <Button type="button" variant="outline" onClick={saveDraft} disabled={savingDraft || posting || finished} className="h-10 min-w-[130px] flex-1 gap-1.5 rounded-xl sm:flex-none">{savingDraft ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}{editLocked ? tt("ls.save_changes", "Save changes") : tt("ls.save_draft", "Save draft")}</Button>
                <Button type="button" variant="outline" onClick={() => printA4()} className="h-10 min-w-[130px] flex-1 gap-1.5 rounded-xl sm:flex-none" data-testid="ls-print-a4"><Printer className="h-4 w-4" />{tt("ls.print_a4", "Print / PDF (A4)")}</Button>
                <Button type="button" data-testid="ls-transfer" onClick={postTransfer} disabled={postDisabled} className="h-10 min-w-[200px] flex-1 gap-1.5 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-50 sm:flex-none">
                  {posting ? <Loader2 className="h-4 w-4 animate-spin" /> : posted ? <CheckCircle2 className="h-4 w-4" /> : <Send className="h-4 w-4" />}
                  {posted ? tt("ls.posted_done", "Posted to ledger") : tt("ls.transfer_post_v2", "Transfer & Post (Dr customer / Cr sales)")}
                </Button>
              </div>
              {!posted && !posting && (!billReport.trim() || items.length === 0 || !customerAcc || !salesAcc) && (
                <p className="text-[11px] text-amber-700">{tt("ls.post_disabled", "Posting is enabled once goods, accounts and the bill report are complete.")}</p>
              )}
              {postError && <p className="flex items-center gap-1 rounded-lg bg-rose-50 px-2.5 py-1.5 text-[11px] font-semibold text-rose-700 dark:bg-rose-950/30 dark:text-rose-300"><AlertTriangle className="h-3.5 w-3.5 shrink-0" />{postError}</p>}
              {justSaved && !posted && <p data-testid="ls-saved-msg" className="flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300"><CheckCircle2 className="h-3.5 w-3.5" />{tt("ls.draft_saved", "Draft saved")}: <bdi className="font-mono">{draftSavedNo || "—"}</bdi></p>}
            </div>
          </div>
        ) : (
          <>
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
              onPrint={() => printA4()}
              onViewBill={() => setShowA4((v) => !v)}
              registerHref="/dashboard/sales/local-sales"
            >
              {topCards}
              {goodsTable(false)}
            </LocalSalesStep5>
            <div className={showA4 ? "mt-3 overflow-x-auto rounded-2xl bg-slate-200/70 p-3 dark:bg-slate-800/60 sm:p-5" : "hidden"}>{a4Bill}</div>
          </>
        )}
      </div>

      {stockPanelOpen && typeof document !== "undefined" && createPortal(
        <SalesStockPanel open lang={lang} initialGroup="warehouse" onClose={() => setStockPanelOpen(false)} onConfirm={(lot) => pickPanelLot(lot)} />,
        document.body
      )}

      {/* Row detail modal — View (line) / Check (stock) from the 3-dot menu */}
      {rowDetail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => setRowDetail(null)}>
          <div dir={isRtl ? "rtl" : "ltr"} className="w-full max-w-md rounded-2xl bg-white p-4 shadow-xl dark:bg-slate-900" onClick={(e) => e.stopPropagation()}>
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

// ── small presentational helpers (owner-approved design: same look as Local Purchase) ─────────────
function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[12px] font-semibold text-slate-600 dark:text-slate-300">{label}</span>
      {children}
    </label>
  );
}

function Select({ value, onChange, options }: { value: string; onChange: (v: string) => void; options: Array<[string, string]> }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)}
      className="h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-[13px] font-semibold shadow-xs outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100">
      {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    </select>
  );
}

function KV({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex justify-between gap-2">
      <span className="font-medium text-slate-500">{k}</span>
      <span className="truncate text-end font-bold text-slate-800 dark:text-slate-200">{v}</span>
    </div>
  );
}

/** A report card: its figures, then the report text written with the pencil (or a saved text from the library). */
function LsReportCard({ lang, testId, kind, icon, title, rows, value, onChange, ph, editable, required }: {
  lang: string; testId: string; kind: "loading" | "payment" | "goods" | "final"; icon: React.ComponentType<{ className?: string }>; title: string;
  rows?: Array<[React.ReactNode, React.ReactNode]>; value: string; onChange: (v: string) => void; ph: string; editable: boolean; required?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const s = (k: string, f: string) => t(lang as any, k as any, f);
  return (
    <BkCard testId={testId} icon={icon}
      title={<>{title}{required && <span className="ms-1 text-rose-600">*</span>}{value.trim() && <CheckCircle2 className="ms-1 inline h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />}</>}
      actions={editable ? (
        <button type="button" data-testid={`${testId}-edit`} onClick={() => setOpen((o) => !o)} aria-label={s("lpw.edit", "Edit")} title={s("lpw.edit", "Edit")}
          className="grid h-8 w-8 place-items-center rounded-lg border border-blue-100 bg-blue-50 text-blue-700 hover:bg-blue-100 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-300">
          {open ? <Check className="h-4 w-4" /> : <Pencil className="h-3.5 w-3.5" />}
        </button>
      ) : null}>
      {rows?.length ? <BkRows rows={rows} /> : null}
      <div className="rounded-xl border border-slate-100 bg-slate-50/80 px-3 py-2 dark:border-slate-800 dark:bg-slate-800/40">
        <div className="mb-1 flex items-center justify-between gap-2">
          <span className="text-[11px] font-bold text-blue-700 dark:text-blue-300">{s("ls.report", "Report")}</span>
          {editable && open ? <BillReportLibraryPicker variant="light" kind={kind} lang={lang} suggestion={value} onPick={(text) => onChange(text)} /> : null}
        </div>
        {editable && open ? (
          <textarea value={value} onChange={(e) => onChange(e.target.value)} rows={3} aria-label={title} data-testid={`${testId}-text`}
            className="block w-full resize-y rounded-lg border border-slate-300 bg-white px-3 py-2 text-[12.5px] leading-relaxed outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 dark:border-slate-700 dark:bg-slate-950"
            placeholder={ph} />
        ) : value.trim() ? (
          <p data-testid={`${testId}-saved`} className="whitespace-pre-wrap text-[12.5px] leading-relaxed text-slate-700 dark:text-slate-200">{value}</p>
        ) : (
          <p className="text-[11.5px] italic text-slate-400">{editable ? s("lpw.report_empty_pencil", "No report yet. Press the pencil to write one.") : s("lpw.report_empty", "No report saved.")}</p>
        )}
      </div>
    </BkCard>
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
