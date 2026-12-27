"use client";

/**
 * International Sales Booking — Sales Booking Order (dedicated 6-step screen).
 *
 * Owner brief "International Sales Booking" (04 Dec 2026): DESIGN only — no change
 * to business logic, DB or accounting rules. 6 steps: 1 Booking · 2 Goods ·
 * 3 Shipping · 4 Reports · 5 Verify · 6 View. Step 6 (View + contract) opens only
 * after the transfer is posted.
 *
 * Changes in this round (vs the old sales booking):
 *  - Shipping line (ship NAME) and B/L number removed from the booking (sale first,
 *    shipping handled later) — gone from the cards and the contract text too.
 *  - Goods table columns: # · Goods · Qty/Unit · Gross wt (kg) · Net wt (kg) ·
 *    Net wt (MT) · Unit price (basis: per unit / per KG / per MT) · Subtotal & Tax
 *    (only if tax is used) · Sales amount · Final amount (AED).
 *  - Tax is optional per line (No/Yes). NO custom duty anywhere. NO Lot name.
 *    If no line has tax, the Tax / Subtotal-before-tax columns do not appear.
 *  - No total row under the goods table. Broker name shown in red.
 *  - Currency + exchange rate are entered only in Step 1, never in Shipping.
 *  - Payment: no bank/cash account selection — only the date for Cash; Advance
 *    without bank.
 *  - Contract option (Step 1): the printed/sent contract shows either Sales amount
 *    + Final amount (with exchange rate) OR Sales amount only. Internal screens
 *    always show both.
 *  - Bill report is mandatory before posting. Server generates voucher / Rojnamcha
 *    number and all serials on transfer.
 *  - Mobile: readable on a phone; the goods table scrolls sideways; desktop/print A4.
 *
 * Real data only (accounts / stock / taxes from the existing APIs). Posting reuses
 * the existing sales-order endpoints; the Dr/Cr block is a PREVIEW until transfer.
 */

import { Globe2 } from "lucide-react";
import { DemoTopBar, demoGhostBtn } from "@/components/design/demo-kit";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SearchSelect, type SearchSelectOption } from "@/components/ui/search-select";
import { ErpDatePicker } from "@/components/ui/erp-date-picker";
import { UnifiedActionMenu } from "@/components/ui/unified-action-menu";
import { apiGet, apiPost } from "@/lib/api/client";
import { t } from "@/lib/i18n/ui";
import { useOptionMasters } from "@/lib/master-data/option-masters-client";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { accountInBookingScope, isCustomerAccount } from "@/lib/sales/ledger-scope";
import { rtlLanguages } from "@/lib/i18n/languages";
import {
  ArrowLeft, Save, Printer, ChevronRight, ChevronLeft, Package, Users, Receipt,
  Truck, Wallet, FileText, Plus, Mic, CheckCircle2, Loader2, AlertTriangle, X,
  Ship, ClipboardCheck, Mail, MessageSquare, Download, FileCheck2,
} from "lucide-react";

type AccountRow = {
  id: string | null; accountCode: string; accountName: string;
  companyId: string | null; companyName: string;
  mobile?: string; email?: string; trn?: string; address?: string; kind?: string;
  countryId?: string | null; countryBranchId?: string | null; cityBranchId?: string | null;
  operationalDomain?: string | null; status?: string; category?: string | null; customerId?: string | null;
};

type PriceBasis = "unit" | "kg" | "mt";

type GoodsItem = {
  key: string; goodsId: string | null; name: string;
  brand?: string; size?: string; hsCode?: string; warehouse?: string;
  qty: number; unit: string;
  grossKg: number; netKg: number;           // net weight in KG
  unitPrice: number; priceBasis: PriceBasis; // per unit / per KG / per MT
  freight: number;
  taxName?: string; taxPct: number;
  lotNo?: string; lotId?: string | null; stockSource?: string;
  availableQty?: number; warehouseId?: string | null; countryId?: string | null;
};

type StockLot = {
  id: string; lotNo: string; lotId: string | null; source: string;
  goodsId: string | null; name: string; brand?: string; size?: string; hsCode?: string;
  warehouse?: string; warehouseId?: string | null; countryId?: string | null;
  available: number; unit: string; coursePrice: number;
};

type SessionInfo = { user?: { id?: string; email?: string | null; fullName?: string | null }; roles?: string[]; canViewFinancials?: boolean; scopes?: { isSuperAdmin?: boolean; summary?: { level?: string | null; scopeLabel?: string | null; countryId?: string | null; branchCountryId?: string | null; countryBranchId?: string | null; cityBranchId?: string | null } } };

type PostedResult = {
  salesOrderNo?: string; voucherNo?: string;
  superAdminSerial?: string; countrySerial?: string; branchSerial?: string;
  debitSerial?: string; creditSerial?: string; postedAt?: string;
};

const fmt = (n: number) => (Number.isFinite(n) ? n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "0.00");
const todayIso = () => new Date().toISOString().slice(0, 10);

/** Net weight in metric tonnes. */
function netMt(it: GoodsItem) { return (it.netKg || 0) / 1000; }
/** Quantity used for the unit-price basis: per unit → qty, per KG → net kg, per MT → net MT. */
function basisQty(it: GoodsItem) {
  return it.priceBasis === "kg" ? (it.netKg || 0) : it.priceBasis === "mt" ? netMt(it) : (it.qty || 0);
}
/** Sales amount (sales currency) = basis quantity × unit price, then + freight. */
function lineSubtotal(it: GoodsItem) { return basisQty(it) * (it.unitPrice || 0) + (it.freight || 0); }
function lineTax(it: GoodsItem) { return (lineSubtotal(it) * (it.taxPct || 0)) / 100; }
/** Sales amount before final-currency conversion. */
function lineSalesAmount(it: GoodsItem) { return lineSubtotal(it) + lineTax(it); }

export function InternationalSalesBookingView({ lang: langProp }: { lang?: string }) {
  const activeLang = useActiveLanguage();
  const lang = (activeLang !== "en" ? activeLang : (langProp as any)) || activeLang;
  const isRtl = rtlLanguages.includes(lang as any);
  const tt = useCallback((key: string, fallback: string) => t(lang as any, key as any, fallback), [lang]);

  const [session, setSession] = useState<SessionInfo | null>(null);
  const [accounts, setAccounts] = useState<AccountRow[]>([]);
  const [goods, setGoods] = useState<StockLot[]>([]);
  const [taxes, setTaxes] = useState<Array<{ id: string; name: string; pct: number; country: string }>>([]);
  const [step, setStep] = useState(1);

  // Step 1 — booking / currency / ship type / payment / broker / contract option
  const [customerAccId, setCustomerAccId] = useState("");
  const [salesAccId, setSalesAccId] = useState("");
  const [salesCurrency, setSalesCurrency] = useState("USD");
  const [exchangeRate, setExchangeRate] = useState(3.675);
  const [finalCurrency, setFinalCurrency] = useState("AED");
  const [contractShows, setContractShows] = useState<"both" | "sales_only">("both");
  const [shipType, setShipType] = useState("sea");
  const [deliveryDate, setDeliveryDate] = useState(todayIso());
  const [freightPaidBy, setFreightPaidBy] = useState("seller");
  const [paymentCondition, setPaymentCondition] = useState("credit");
  const [cashPayDate, setCashPayDate] = useState(todayIso());
  const [creditDays, setCreditDays] = useState(30);
  const [creditFrom, setCreditFrom] = useState(todayIso());
  const [advancePct, setAdvancePct] = useState(0);
  const [advancePayDate, setAdvancePayDate] = useState(todayIso());
  const [invoiceRef, setInvoiceRef] = useState("");
  const [invoiceDue, setInvoiceDue] = useState(todayIso());
  const [brokerYes, setBrokerYes] = useState(false);
  const [brokerAccId, setBrokerAccId] = useState("");
  const [remarks, setRemarks] = useState("");

  // Step 2 — goods
  const [items, setItems] = useState<GoodsItem[]>([]);
  const [draft, setDraft] = useState<Partial<GoodsItem>>({ qty: 0, unit: "kg", grossKg: 0, netKg: 0, unitPrice: 0, priceBasis: "unit", freight: 0, taxPct: 0 });
  const [taxOn, setTaxOn] = useState(false);
  const [itemError, setItemError] = useState("");
  const [rowDetail, setRowDetail] = useState<{ it: GoodsItem; mode: "view" | "check" } | null>(null);

  // Step 3 — shipping (NO currency / rate here; ship line + B/L removed)
  const [loadingCountry, setLoadingCountry] = useState("");
  const [loadingPort, setLoadingPort] = useState("");
  const [loadingDate, setLoadingDate] = useState(todayIso());
  const [receivingCountry, setReceivingCountry] = useState("");
  const [receivingPort, setReceivingPort] = useState("");
  const [receivingDate, setReceivingDate] = useState(todayIso());
  const [containerType, setContainerType] = useState("dry");
  const [containerSize, setContainerSize] = useState("40ft");
  // Masters (Settings → Option Masters / Locations / Ports), the same lists Purchase Booking uses
  const qtyNameMasters = useOptionMasters("quantity_name");
  const containerTypeMasters = useOptionMasters("container_type");
  const containerSizeMasters = useOptionMasters("container_size");
  const [masterCountries, setMasterCountries] = useState<string[]>([]);
  const [loadPortRows, setLoadPortRows] = useState<any[]>([]);
  const [recPortRows, setRecPortRows] = useState<any[]>([]);
  useEffect(() => {
    let live = true;
    const pick = (j: any, k: string) => j?.data?.[k] || j?.[k] || [];
    void Promise.all([
      fetch("/api/erp/locations/countries?all=true&limit=500").then((r) => r.json()).catch(() => null),
      fetch("/api/erp/ports/loading?all=true&limit=500").then((r) => r.json()).catch(() => null),
      fetch("/api/erp/ports/received?all=true&limit=500").then((r) => r.json()).catch(() => null),
    ]).then(([c, lp, rp]) => {
      if (!live) return;
      setMasterCountries(Array.from(new Set((pick(c, "countries") as any[]).map((x) => String(x?.name ?? "").trim()).filter(Boolean))).sort());
      setLoadPortRows(pick(lp, "ports")); setRecPortRows(pick(rp, "ports"));
    });
    return () => { live = false; };
  }, []);
  const portNames = (rows: any[], country: string) => {
    const c = country.trim().toLowerCase();
    const byCountry = rows.filter((p) => [p?.country?.name, p?.country_name, p?.countryName].some((n) => String(n ?? "").trim().toLowerCase() === c));
    return Array.from(new Set((c && byCountry.length ? byCountry : rows).map((p) => String(p?.name ?? p?.port_name ?? "").trim()).filter(Boolean))).sort();
  };
  // Payment condition: the SAME master Purchase Booking uses; each master entry opens the fields of its behaviour
  // (cash / credit / advance / invoice). Entries with no sales behaviour yet (Final Payment, Endorsement) are not offered.
  const payConditionMasters = useOptionMasters("payment_condition");
  const payConditionChoices: Array<[string, string]> = (() => {
    const label: Record<string, string> = { cash: tt("ls.pc_cash", "Cash pay"), credit: tt("ls.pc_credit", "Credit pay"), advance: tt("ls.pc_advance", "Advance pay"), invoice: tt("ls.pc_invoice", "Invoice pay") };
    const behaviour = (code: string) => { const c = code.toLowerCase(); return c.startsWith("adv") ? "advance" : c.startsWith("cred") ? "credit" : c.startsWith("cash") ? "cash" : c.startsWith("inv") ? "invoice" : ""; };
    const fromMaster = Array.from(new Set(payConditionMasters.options.map((o) => behaviour(o.code)).filter(Boolean)));
    const keys = fromMaster.length ? fromMaster : ["cash", "credit", "advance", "invoice"];
    if (paymentCondition && !keys.includes(paymentCondition)) keys.push(paymentCondition);
    return keys.map((k) => [k, label[k] ?? k] as [string, string]);
  })();
  const withCurrent = (names: string[], cur: string) => Array.from(new Set([...names, cur].filter(Boolean))).map((n) => ({ label: n, value: n }));
  const [containerNo, setContainerNo] = useState("");
  const [destinationBranch, setDestinationBranch] = useState("");

  // Step 4 — reports
  const [shippingReport, setShippingReport] = useState("");
  const [goodsReport, setGoodsReport] = useState("");
  const [paymentReport, setPaymentReport] = useState("");
  const [billReport, setBillReport] = useState("");

  // Step 5 — verify
  const [reviewerNote, setReviewerNote] = useState("");

  // posting
  const [posting, setPosting] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const [postError, setPostError] = useState("");
  const [draftSavedNo, setDraftSavedNo] = useState("");
  const [posted, setPosted] = useState<PostedResult | null>(null);

  const bookingDate = todayIso();
  const langForApi = (["en", "ur", "ar", "fa", "ps"].includes(lang) ? lang : "en") as "en" | "ur" | "ar" | "fa" | "ps";

  useEffect(() => {
    let active = true;
    (async () => {
      try { const s = await apiGet<SessionInfo>("/api/erp/auth/session"); if (active) setSession(s); } catch { /* ignore */ }
      try {
        const res = await apiGet<any>("/api/erp/accounting/accounts?limit=1000");
        const rows = (res?.accounts ?? res?.data?.accounts ?? []) as any[];
        if (active) setAccounts(rows.map((a) => ({
          id: a.id ?? null, accountCode: a.code || a.account_number || "", accountName: a.name || "",
          companyId: a.company_id ?? a.companyId ?? null, companyName: a.company_name || a.companyName || a.company?.name || "",
          mobile: a.customers?.mobile || a.mobile || "", email: a.customers?.email || a.email || "",
          trn: a.gst_trn || a.trn || a.customers?.gst_trn || "", address: a.address || a.customers?.address || "",
          kind: (a.kind || "").toLowerCase(), countryId: a.country_id ?? null, countryBranchId: a.country_branch_id ?? null, cityBranchId: a.city_branch_id ?? null,
          operationalDomain: a.operational_domain ?? null, status: String(a.status || "").toLowerCase(),
          category: a.category ?? null, customerId: a.customer_id ?? null,
        })));
      } catch { /* ignore */ }
      try {
        const mapLot = (l: any, source: string): StockLot => ({
          id: String(l.lotId || l.id || l.lotNo), lotNo: l.lotNo || "", lotId: l.lotId ?? l.id ?? null, source,
          goodsId: l.goodsId ?? null, name: l.goodsName || "", brand: l.brand || "", size: l.size || "", hsCode: l.hsCode || "",
          warehouse: l.warehouseName || l.location || "", warehouseId: l.warehouseId ?? null, countryId: l.countryId ?? null,
          available: Number(l.remainingQty ?? l.availableQty ?? 0) || 0, unit: l.qtyName || "kg", coursePrice: Number(l.coursePrice ?? 0) || 0,
        });
        const [wh, bk] = await Promise.all([
          apiGet<any>("/api/erp/sales/available-lots?source=warehouse&limit=500").catch(() => null),
          apiGet<any>("/api/erp/sales/available-lots?source=booking&limit=500").catch(() => null),
        ]);
        const whLots = ((wh?.lots ?? wh?.data?.lots ?? []) as any[]).map((l) => mapLot(l, "warehouse"));
        const bkLots = ((bk?.lots ?? bk?.data?.lots ?? []) as any[]).map((l) => mapLot(l, "booking"));
        if (active) setGoods([...whLots, ...bkLots].filter((l) => l.available > 0));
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
  // USD / exchange rate: Super Admin, or a login with financial access (Country / Branch Admin). The server also strips them from API data.
  const canSeeFx = isSuperAdmin || session?.canViewFinancials === true;
  const roleLabel = isSuperAdmin ? tt("ls.role_super", "Super Admin")
    : (session?.roles ?? []).some((r) => r.includes("country")) ? tt("ls.role_country", "Country Admin")
    : tt("ls.role_branch", "Branch Admin");

  const customerAcc = useMemo(() => accounts.find((a) => a.id === customerAccId) || null, [accounts, customerAccId]);
  const salesAcc = useMemo(() => accounts.find((a) => a.id === salesAccId) || null, [accounts, salesAccId]);
  const brokerAcc = useMemo(() => accounts.find((a) => a.id === brokerAccId) || null, [accounts, brokerAccId]);
  const branchName = tt("ls.your_branch", "Your Branch");

  // The user's own scope (country / main branch / city branch; empty for a global Super Admin). The accounts API already returns
  // only accounts the user may see; the shared Sales rule (lib/sales/ledger-scope.ts) keeps the active business accounts of this scope.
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
    accounts.filter((a) => a.id && a.status === "active" && accountInBookingScope(a, userScope) && (!only || only(a)))
      .filter((a) => !filterKinds || filterKinds.length === 0 || filterKinds.some((k) => (a.kind || "").includes(k)))
      .map((a) => ({ value: a.id || "", label: `${a.accountCode ? a.accountCode + " · " : ""}${a.accountName}${a.companyName ? ` (${a.companyName})` : ""}` })), [accounts, userScope]);

  const goodsOptions: SearchSelectOption[] = useMemo(() =>
    goods.map((g) => ({ value: g.id, label: `${g.name}${g.brand ? " · " + g.brand : ""}${g.lotNo ? " · " + g.lotNo : ""} · ${tt("ls.avail", "avail")} ${fmt(g.available)} ${g.unit}` })), [goods, tt]);

  const anyTax = useMemo(() => items.some((it) => (it.taxPct || 0) > 0), [items]);

  const totals = useMemo(() => {
    const sub = items.reduce((s, it) => s + lineSubtotal(it), 0);
    const tax = items.reduce((s, it) => s + lineTax(it), 0);
    const sales = items.reduce((s, it) => s + lineSalesAmount(it), 0);   // sales currency
    const finalAmt = sales * (exchangeRate || 1);                        // final currency
    const netKg = items.reduce((s, it) => s + (it.netKg || 0), 0);
    const grossKg = items.reduce((s, it) => s + (it.grossKg || 0), 0);
    const qty = items.reduce((s, it) => s + (it.qty || 0), 0);
    return { sub, tax, sales, finalAmt, netKg, grossKg, qty };
  }, [items, exchangeRate]);

  const creditToDate = useMemo(() => {
    const d = new Date(creditFrom); if (isNaN(d.getTime())) return "";
    d.setDate(d.getDate() + Number(creditDays || 0)); return d.toISOString().slice(0, 10);
  }, [creditFrom, creditDays]);
  const advanceAmount = useMemo(() => (totals.sales * (advancePct || 0)) / 100, [totals.sales, advancePct]);
  const remainingAmount = useMemo(() => totals.sales - advanceAmount, [totals.sales, advanceAmount]);

  function pickGoods(id: string) {
    const g = goods.find((x) => x.id === id);
    if (!g) { setDraft((d) => ({ ...d, goodsId: id })); return; }
    setItemError("");
    setDraft((d) => ({
      ...d, goodsId: id, name: g.name, brand: g.brand, size: g.size, hsCode: g.hsCode,
      warehouse: g.warehouse, unit: g.unit || "kg", unitPrice: g.coursePrice || d.unitPrice || 0,
      lotNo: g.lotNo, lotId: g.lotId, stockSource: g.source, availableQty: g.available,
      warehouseId: g.warehouseId, countryId: g.countryId,
    }));
  }

  function addItem() {
    if (!draft.goodsId || !draft.name) return;
    const lot = goods.find((x) => x.id === draft.goodsId) || null;
    const qty = Number(draft.qty) || 0;
    const avail = lot?.available ?? draft.availableQty ?? Number.POSITIVE_INFINITY;
    if (!(qty > 0)) { setItemError(tt("ls.err_qty", "Enter a quantity greater than zero.")); return; }
    if (qty > avail) { setItemError(tt("ls.err_overstock", "Quantity exceeds available stock ({n}).").replace("{n}", fmt(avail))); return; }
    setItemError("");
    const it: GoodsItem = {
      key: `${Date.now()}`, goodsId: lot?.goodsId ?? null, name: draft.name || "",
      brand: draft.brand, size: draft.size, hsCode: draft.hsCode, warehouse: draft.warehouse,
      qty, unit: draft.unit || "kg", grossKg: Number(draft.grossKg) || 0, netKg: Number(draft.netKg) || 0,
      unitPrice: Number(draft.unitPrice) || 0, priceBasis: (draft.priceBasis as PriceBasis) || "unit", freight: Number(draft.freight) || 0,
      taxName: taxOn ? draft.taxName : undefined, taxPct: taxOn ? Number(draft.taxPct) || 0 : 0,
      lotNo: draft.lotNo, lotId: draft.lotId ?? null, stockSource: draft.stockSource,
      availableQty: draft.availableQty, warehouseId: draft.warehouseId ?? null, countryId: draft.countryId ?? null,
    };
    setItems((prev) => [...prev, it]);
    setDraft({ qty: 0, unit: "kg", grossKg: 0, netKg: 0, unitPrice: 0, priceBasis: "unit", freight: 0, taxPct: 0 });
    setTaxOn(false);
  }

  function editItem(it: GoodsItem) {
    setItems((prev) => prev.filter((x) => x.key !== it.key));
    setDraft({
      goodsId: it.lotId || it.goodsId || "", name: it.name, brand: it.brand, size: it.size, hsCode: it.hsCode,
      warehouse: it.warehouse, qty: it.qty, unit: it.unit, grossKg: it.grossKg, netKg: it.netKg,
      unitPrice: it.unitPrice, priceBasis: it.priceBasis, freight: it.freight, taxName: it.taxName, taxPct: it.taxPct,
      lotNo: it.lotNo, lotId: it.lotId ?? null, stockSource: it.stockSource,
      availableQty: it.availableQty, warehouseId: it.warehouseId ?? null, countryId: it.countryId ?? null,
    });
    setTaxOn((it.taxPct || 0) > 0); setStep(2); setRowDetail(null);
  }

  const basisLabel = (b: PriceBasis) => b === "kg" ? tt("isb.per_kg", "per KG") : b === "mt" ? tt("isb.per_mt", "per MT") : tt("isb.per_unit", "per unit");

  // ── posting (reuses the existing sales-order + transfer endpoints) ──────────
  const buildFormData = useCallback(() => {
    const goodsEntries = items.map((it, i) => ({
      rowNo: i + 1, goodsId: it.goodsId, goodsName: it.name, productName: it.name,
      brand: it.brand || "", size: it.size || "", hsCode: it.hsCode || "",
      qtyNo: it.qty, quantity: it.qty, qtyName: it.unit, unit: it.unit,
      grossWeight: it.grossKg, netWeight: it.netKg, netWeightMt: netMt(it),
      coursePrice: it.unitPrice, rateOriginal: it.unitPrice, priceBasis: it.priceBasis, freight: it.freight,
      totalAmount: lineSubtotal(it), totalOriginal: lineSalesAmount(it), salesAmount: lineSalesAmount(it),
      finalAmount: lineSalesAmount(it) * (exchangeRate || 1),
      isTaxable: (it.taxPct || 0) > 0, vatRate: it.taxPct || 0, taxName: it.taxName || "",
      stockLotNo: it.lotNo || "", lotNo: it.lotNo || "", selectedLotId: it.lotId || null,
      stockSource: it.stockSource || "", saleSource: it.stockSource || "", warehouseId: it.warehouseId || null,
    }));
    return {
      form: {
        saleSource: "lot", saleMode: "international",
        bookingCurrencyConfigured: true, salesCurrency, secondaryCurrency: finalCurrency, exchangeRate, operator: "*",
        currencyType: salesCurrency, finalCurrency, contractShows,
        customerAccountNo: customerAcc?.accountCode || "", customerAccountName: customerAcc?.accountName || "",
        customerAccountId: customerAcc?.id || null, customerAccountLedgerId: customerAcc?.id || null,
        salesAccountNo: salesAcc?.accountCode || "", salesAccountName: salesAcc?.accountName || "",
        salesAccountId: salesAcc?.id || null, salesAccountLedgerId: salesAcc?.id || null,
        paymentType: paymentCondition, paymentCondition, shipType, deliveryDate, freightPaidBy,
        creditDays, creditFrom, creditToDate, advancePercent: advancePct, advanceAmount, remainingAmount,
        loadingCountry, loadingPort, loadingDate, receivedCountry: receivingCountry, receivingPort, receivingDate,
        containerType, containerSize, containerNo, destinationBranch,
        brokerUsed: brokerYes, broker: brokerYes ? (brokerAcc?.accountName || "") : "", brokerAccountNo: brokerYes ? (brokerAcc?.accountCode || "") : "",
        remarks, billReport, reviewerNote, goodsName: items.map((i) => i.name).join(", "),
      },
      goodsEntries,
      totals: { grandFinal: totals.finalAmt, grandPrimaryFinal: totals.sales, subtotal: totals.sub, tax: totals.tax, totalNet: totals.netKg, totalGross: totals.grossKg },
      reports: { shipping: shippingReport, goods: goodsReport, payment: paymentReport, bill: billReport },
      saleSource: "lot", saleMode: "international",
    };
  }, [items, salesCurrency, finalCurrency, exchangeRate, contractShows, customerAcc, salesAcc, paymentCondition, shipType, deliveryDate, freightPaidBy, creditDays, creditFrom, creditToDate, advancePct, advanceAmount, remainingAmount, loadingCountry, loadingPort, loadingDate, receivingCountry, receivingPort, receivingDate, containerType, containerSize, containerNo, destinationBranch, brokerYes, brokerAcc, remarks, billReport, reviewerNote, totals, shippingReport, goodsReport, paymentReport]);

  const buildOrderPayload = useCallback((forPost: boolean) => ({
    customerAccountId: customerAcc?.id || undefined, customerName: customerAcc?.accountName || undefined, accountNumber: customerAcc?.accountCode || undefined,
    quantity: totals.qty, totalWeight: totals.netKg,
    currencyCode: salesCurrency, exchangeRate: exchangeRate || 1,
    orderTotal: totals.finalAmt, totalGoodsOriginal: totals.sales, totalGoodsLocal: totals.finalAmt, totalGoodsUsd: 0,
    paidAmount: 0, remainingAmount: totals.finalAmt,
    salesStatus: forPost ? "confirmed" : "draft", paymentStatus: "pending", deliveryStatus: "pending",
    productSummary: items.map((i) => i.name).join(", ") || undefined,
    formData: buildFormData(), originalLanguage: langForApi,
  }), [customerAcc, totals, salesCurrency, exchangeRate, items, buildFormData, langForApi]);

  const canPost = Boolean(billReport.trim()) && items.length > 0 && customerAcc && salesAcc && !posting && !posted;

  async function saveDraft() {
    if (!customerAcc || !salesAcc || items.length === 0) { setPostError(tt("ls.err_incomplete", "Select customer, sales account and at least one item first.")); return; }
    setSavingDraft(true); setPostError(""); setDraftSavedNo("");
    try {
      const res = await apiPost<any>("/api/erp/sales/orders", buildOrderPayload(false));
      setDraftSavedNo(res?.salesOrderNo || res?.data?.salesOrderNo || tt("ls.saved", "Saved"));
    } catch (e: any) { setPostError(e?.message || tt("ls.err_save", "Could not save the draft.")); }
    finally { setSavingDraft(false); }
  }

  async function approveTransfer() {
    if (!canPost) return;
    setPosting(true); setPostError("");
    try {
      const created = await apiPost<any>("/api/erp/sales/orders", buildOrderPayload(true));
      const id = created?.salesOrderId || created?.data?.salesOrderId;
      const soNo = created?.salesOrderNo || created?.data?.salesOrderNo;
      if (!id) throw new Error(tt("ls.err_no_id", "The booking could not be created."));
      const tr = await apiPost<any>(`/api/erp/sales/orders/${id}/transfer`, { transferRegister: true, remarks });
      const v = (tr?.transferVerification || tr?.data?.transferVerification || {}) as any;
      const sc = (v?.scopeSerials || {}) as any; const vs = sc?.voucher || sc?.debit || {};
      setPosted({
        salesOrderNo: soNo, voucherNo: v?.voucherNo, postedAt: v?.postedAt,
        superAdminSerial: vs?.superAdmin || undefined, countrySerial: vs?.country || undefined,
        branchSerial: vs?.cityBranch || vs?.mainBranch || undefined,
        debitSerial: v?.debitSerial, creditSerial: v?.creditSerial,
      });
      setStep(6);
    } catch (e: any) { setPostError(e?.message || tt("ls.err_post", "Posting failed — nothing was posted.")); }
    finally { setPosting(false); }
  }

  const AUTO = tt("ls.auto_on_save", "Auto on save");
  const steps = [
    { n: 1, label: tt("ls.step_booking", "Booking") },
    { n: 2, label: tt("ls.step_goods", "Goods") },
    { n: 3, label: tt("isb.step_shipping", "Shipping") },
    { n: 4, label: tt("ls.step_reports", "Reports") },
    { n: 5, label: tt("isb.step_verify", "Verify") },
    { n: 6, label: tt("isb.step_view", "View") },
  ];

  // goods column count for the empty-row colSpan (base 8 + tax column when any tax)
  const goodsCols = anyTax ? 9 : 8;

  return (
    <div dir={isRtl ? "rtl" : "ltr"} className="min-h-screen bg-slate-50 dark:bg-slate-950">
      {/* Header */}
      <div className="px-3 pt-3 sm:px-4">
      <DemoTopBar
        title={tt("isb.title", "International Sales · Sales Booking Order")}
        icon={<Globe2 />}
        chips={[
          posted ? <span key="st">{tt("isb.transferred", "Transferred")}</span> : <span key="st">{tt("ls.draft", "Draft")}</span>,
          <span key="role">{roleLabel}</span>,
          <span key="br">{AUTO} · {branchName}</span>,
        ]}
      >
          <Button size="sm" className={demoGhostBtn}><ArrowLeft className="h-3.5 w-3.5 rtl:rotate-180" />{tt("ls.register", "Register")}</Button>
          <Button size="sm" className={demoGhostBtn} onClick={saveDraft} disabled={savingDraft || posting || Boolean(posted)}>
            {savingDraft ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}{tt("ls.save_draft", "Save draft")}
          </Button>
          <Button size="sm" className={demoGhostBtn}><Printer className="h-3.5 w-3.5" />{tt("ls.print", "Print")}</Button>
      </DemoTopBar>
      </div>

      {/* Stepper */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 sm:px-4">
        <h2 className="text-sm font-black text-slate-900 dark:text-slate-100">{tt("ls.order_step", "Sales Booking Order")} · {tt("isb.step_n_of_6", "Step {n} of 6").replace("{n}", String(step))}</h2>
        <div className="flex flex-wrap items-center gap-1">
          {steps.map((s) => {
            const done = posted ? s.n <= 5 : s.n < step;
            const viewLocked = s.n === 6 && !posted;
            return (
              <button key={s.n} type="button" disabled={viewLocked} onClick={() => !viewLocked && setStep(s.n)}
                className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${step === s.n ? "bg-blue-600 text-white" : viewLocked ? "bg-slate-50 text-slate-300 dark:bg-slate-900 dark:text-slate-600" : done ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300" : "bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400"}`}>
                {done && !viewLocked ? "✓ " : `${s.n} `}{s.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 px-3 pb-6 sm:px-4 xl:grid-cols-[minmax(300px,1fr)_2fr]">
        {/* LEFT — current step form */}
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          {step === 1 && (
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-sm font-black text-blue-700 dark:text-blue-400"><Receipt className="h-4 w-4" />{tt("ls.booking_bill_info", "Sales booking / bill info")}</div>
              <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 dark:border-slate-800 dark:bg-slate-800/50">
                <span className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500"><Mic className="h-3.5 w-3.5" />{tt("ls.voice_fill", "Voice fill · 5 languages")}</span>
                <Button size="sm" className="h-6 px-2 text-[11px]">{tt("ls.start", "Start")}</Button>
              </div>
              <Field label={tt("ls.customer_company_dr", "Customer company (Dr)") + " *"}>
                <SearchSelect label="" options={accountOptions(undefined, isCustomerAccount)} value={customerAccId} onValueChange={setCustomerAccId} placeholder={tt("ls.select_company", "Select company…")} />
              </Field>
              <Field label={tt("ls.sales_company_cr", "Sales company (Cr)") + " *"}>
                <SearchSelect label="" options={accountOptions(["sales", "income", "revenue"])} value={salesAccId} onValueChange={setSalesAccId} placeholder={tt("ls.select_company", "Select company…")} />
              </Field>

              <div className="flex items-center gap-2 pt-1 text-xs font-black text-slate-700 dark:text-slate-300"><Wallet className="h-4 w-4 text-emerald-500" />{tt("isb.currency", "Currency")}</div>
              <div className="grid grid-cols-2 gap-2">
                <Field label={tt("isb.sales_currency", "Sales currency") + " *"}><Input value={salesCurrency} onChange={(e) => setSalesCurrency(e.target.value.toUpperCase())} className="h-9" /></Field>
                <Field label={tt("isb.exchange_rate", "Exchange rate (1 {c})").replace("{c}", salesCurrency || "USD") + " *"}>{canSeeFx ? <Input type="number" value={exchangeRate} onChange={(e) => setExchangeRate(Number(e.target.value))} className="h-9" /> : <Input value="••••" readOnly disabled data-testid="fx-hidden" className="h-9 bg-slate-50 dark:bg-slate-800" />}</Field>
                <Field label={tt("isb.final_currency", "Final currency")}><Input value={finalCurrency} onChange={(e) => setFinalCurrency(e.target.value.toUpperCase())} className="h-9" /></Field>
                <Field label={tt("isb.final_amount", "Final amount")}><Input value={tt("isb.auto_after_goods", "Auto after goods")} readOnly className="h-9 bg-slate-50 text-[11px] dark:bg-slate-800" /></Field>
              </div>
              <p className="text-[10px] text-slate-400">{tt("isb.final_note", "Final amount = Sales amount × exchange rate. Set here once; not asked again in Shipping.")}</p>
              <Field label={tt("isb.contract_shows", "Customer contract shows")}>
                <Select value={contractShows} onChange={(v) => setContractShows(v as any)} options={[
                  ["both", tt("isb.contract_both", "Sales amount + Final amount (with exchange rate)")],
                  ["sales_only", tt("isb.contract_sales_only", "Sales amount only")],
                ]} />
              </Field>
              <p className="text-[10px] text-slate-400">{tt("isb.contract_note", "Choose per customer. This only changes the printed / sent contract; internal screens always show both.")}</p>

              <div className="flex items-center gap-2 pt-1 text-xs font-black text-slate-700 dark:text-slate-300"><Ship className="h-4 w-4 text-sky-500" />{tt("isb.shipping_type", "Shipping type")}</div>
              <div className="grid grid-cols-2 gap-2">
                <Field label={tt("isb.ship_type", "Ship type") + " *"}>
                  <Select value={shipType} onChange={setShipType} options={[
                    ["sea", tt("isb.by_sea", "By Sea")], ["air", tt("isb.by_air", "By Air")], ["land", tt("isb.by_land", "By Land")],
                  ]} />
                </Field>
                <Field label={tt("ls.delivery_date", "Delivery date") + " *"}>
                  <ErpDatePicker mode="single" lang={lang as any} size="sm" value={{ from: deliveryDate }} onApply={(v: any) => setDeliveryDate(v.from ?? "")} />
                </Field>
                <Field label={tt("isb.freight_paid_by", "Freight / shipping cost paid by")}>
                  <Select value={freightPaidBy} onChange={setFreightPaidBy} options={[["seller", tt("ls.cp_seller", "Seller (us)")], ["customer", tt("ls.cp_customer", "Customer")]]} />
                </Field>
              </div>

              <div className="flex items-center gap-2 pt-1 text-xs font-black text-slate-700 dark:text-slate-300"><Wallet className="h-4 w-4 text-emerald-500" />{tt("ls.payment", "Payment")}</div>
              <Field label={tt("ls.payment_condition", "Payment condition") + " *"}>
                <Select value={paymentCondition} onChange={setPaymentCondition} options={payConditionChoices} />
              </Field>
              <p className="text-[10px] text-slate-400">{tt("isb.no_bank_note", "No bank or cash account is selected here — only the date for Cash; Advance without bank.")}</p>
              {paymentCondition === "cash" && (
                <Field label={tt("ls.pay_by_date", "Pay by date") + " *"}><ErpDatePicker mode="single" lang={lang as any} size="sm" value={{ from: cashPayDate }} onApply={(v: any) => setCashPayDate(v.from ?? "")} /></Field>
              )}
              {paymentCondition === "credit" && (
                <div className="grid grid-cols-2 gap-2">
                  <Field label={tt("ls.credit_days", "Credit days") + " *"}><Input type="number" value={creditDays} onChange={(e) => setCreditDays(Number(e.target.value))} className="h-9" /></Field>
                  <Field label={tt("ls.from_date", "From date") + " *"}><ErpDatePicker mode="single" lang={lang as any} size="sm" value={{ from: creditFrom }} onApply={(v: any) => setCreditFrom(v.from ?? "")} /></Field>
                  <Field label={tt("ls.to_date", "To date (pay by)")}><Input value={creditToDate} readOnly className="h-9 bg-slate-50 dark:bg-slate-800" /></Field>
                </div>
              )}
              {paymentCondition === "advance" && (
                <div className="grid grid-cols-2 gap-2">
                  <Field label={tt("ls.advance_pct", "Advance %") + " *"}><Input type="number" value={advancePct} onChange={(e) => setAdvancePct(Number(e.target.value))} className="h-9" /></Field>
                  <Field label={tt("ls.advance_amount", "Advance amount")}><Input value={fmt(advanceAmount)} readOnly className="h-9 bg-slate-50 dark:bg-slate-800" /></Field>
                  <Field label={tt("ls.advance_pay_date", "Advance pay-by date")}><ErpDatePicker mode="single" lang={lang as any} size="sm" value={{ from: advancePayDate }} onApply={(v: any) => setAdvancePayDate(v.from ?? "")} /></Field>
                  <Field label={tt("ls.remaining_amount", "Remaining amount")}><Input value={fmt(remainingAmount)} readOnly className="h-9 bg-slate-50 dark:bg-slate-800" /></Field>
                </div>
              )}
              {paymentCondition === "invoice" && (
                <div className="grid grid-cols-2 gap-2">
                  <Field label={tt("ls.invoice_ref", "Invoice reference") + " *"}><Input value={invoiceRef} onChange={(e) => setInvoiceRef(e.target.value)} className="h-9" /></Field>
                  <Field label={tt("ls.invoice_due", "Due date")}><ErpDatePicker mode="single" lang={lang as any} size="sm" value={{ from: invoiceDue }} onApply={(v: any) => setInvoiceDue(v.from ?? "")} /></Field>
                </div>
              )}

              <div className="flex items-center gap-2 pt-1 text-xs font-black text-slate-700 dark:text-slate-300"><Users className="h-4 w-4 text-purple-500" />{tt("ls.broker", "Broker")}</div>
              <div className="grid grid-cols-2 gap-2">
                <Field label={tt("ls.broker_q", "Broker?")}><Select value={brokerYes ? "yes" : "no"} onChange={(v) => setBrokerYes(v === "yes")} options={[["no", tt("ls.no", "No")], ["yes", tt("ls.yes", "Yes")]]} /></Field>
                {brokerYes && <Field label={tt("ls.broker_name", "Broker name") + " *"}><SearchSelect label="" options={accountOptions()} value={brokerAccId} onValueChange={setBrokerAccId} placeholder={tt("ls.select_broker", "Select broker…")} /></Field>}
              </div>
              {brokerYes && brokerAcc && <p className="text-[11px] font-semibold text-rose-600 dark:text-rose-400">{tt("ls.broker_account", "Broker account")}: {brokerAcc.accountCode} · {brokerAcc.accountName}{brokerAcc.trn ? ` · TRN ${brokerAcc.trn}` : ""}</p>}
              <Field label={tt("ls.booking_remarks", "Booking remarks / terms")}>
                <textarea value={remarks} onChange={(e) => setRemarks(e.target.value)} rows={2} className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800" placeholder={tt("ls.remarks_ph", "Payment terms, invoice note, delivery instruction…")} />
              </Field>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-sm font-black text-blue-700 dark:text-blue-400"><Package className="h-4 w-4" />{tt("isb.goods_entry", "Goods entry details")}</div>
              <Field label={tt("ls.item", "Item (from stock)") + " *"}><SearchSelect label="" options={goodsOptions} value={draft.goodsId || ""} onValueChange={pickGoods} placeholder={tt("ls.select_item", "Select item…")} /></Field>
              {draft.goodsId && (
                <div className="grid grid-cols-2 gap-1 rounded-lg border border-slate-200 bg-slate-50 p-2 text-[11px] text-slate-600 dark:border-slate-800 dark:bg-slate-800/40">
                  <span>{tt("ls.hs_code", "HS code")}: <b>{draft.hsCode || "—"}</b></span>
                  <span>{tt("ls.brand", "Brand")}: <b>{draft.brand || "—"}</b></span>
                  <span>{tt("ls.size", "Size")}: <b>{draft.size || "—"}</b></span>
                  <span>{tt("ls.warehouse", "Warehouse")}: <b>{draft.warehouse || "—"}</b></span>
                </div>
              )}
              <div className="grid grid-cols-2 gap-2">
                <Field label={tt("isb.qty_unit", "Quantity unit")}><Select value={draft.unit ?? "kg"} onChange={(v) => setDraft((d) => ({ ...d, unit: v }))} options={mergeChoices([["kg", "kg"]], qtyNameMasters.options, draft.unit ?? "kg")} /></Field>
                <Field label={tt("isb.qty_no", "Quantity (no.)") + " *"}><Input type="number" value={draft.qty ?? 0} onChange={(e) => setDraft((d) => ({ ...d, qty: Number(e.target.value) }))} className="h-9" /></Field>
                <Field label={tt("isb.net_kg", "Net weight (auto, kg)")}><Input type="number" value={draft.netKg ?? 0} onChange={(e) => setDraft((d) => ({ ...d, netKg: Number(e.target.value) }))} className="h-9" /></Field>
                <Field label={tt("isb.gross_kg", "Gross weight (auto, kg)")}><Input type="number" value={draft.grossKg ?? 0} onChange={(e) => setDraft((d) => ({ ...d, grossKg: Number(e.target.value) }))} className="h-9" /></Field>
                <Field label={tt("isb.net_mt", "Net weight (MT)")}><Input value={fmt(((Number(draft.netKg) || 0) / 1000))} readOnly className="h-9 bg-slate-50 dark:bg-slate-800" /></Field>
                <Field label={tt("isb.unit_price_cur", "Unit price ({c})").replace("{c}", salesCurrency || "USD")}><Input type="number" value={draft.unitPrice ?? 0} onChange={(e) => setDraft((d) => ({ ...d, unitPrice: Number(e.target.value) }))} className="h-9" /></Field>
                <Field label={tt("isb.price_is_per", "Price is per")}>
                  <Select value={(draft.priceBasis as string) || "unit"} onChange={(v) => setDraft((d) => ({ ...d, priceBasis: v as PriceBasis }))} options={[
                    ["unit", tt("isb.per_unit", "per unit")], ["kg", tt("isb.per_kg", "per KG")], ["mt", tt("isb.per_mt", "per MT")],
                  ]} />
                </Field>
                <Field label={tt("isb.freight_ica", "Freight / ICA")}><Input type="number" value={draft.freight ?? 0} onChange={(e) => setDraft((d) => ({ ...d, freight: Number(e.target.value) }))} className="h-9" /></Field>
              </div>
              <Field label={tt("ls.tax_q", "Tax?")}>
                <Select value={taxOn ? "yes" : "no"} onChange={(v) => setTaxOn(v === "yes")} options={[["no", tt("ls.no", "No")], ["yes", tt("ls.yes", "Yes")]]} />
              </Field>
              {taxOn && (
                <div className="grid grid-cols-2 gap-2">
                  <Field label={tt("ls.tax_type", "Tax type")}><Select value={taxes.find((x) => x.name === draft.taxName && x.pct === Number(draft.taxPct))?.id || ""} onChange={(v) => { const tx = taxes.find((x) => x.id === v); setDraft((d) => ({ ...d, taxName: tx?.name ?? v, taxPct: tx?.pct ?? d.taxPct ?? 0 })); }} options={taxes.map((x) => [x.id, `${x.name} (${x.pct}%)${x.country ? " · " + x.country : ""}`] as [string, string])} /></Field>
                  <Field label={tt("ls.tax_pct", "Tax %")}><Input type="number" value={draft.taxPct ?? 0} onChange={(e) => setDraft((d) => ({ ...d, taxPct: Number(e.target.value) }))} className="h-9" /></Field>
                </div>
              )}
              {/* NO custom duty anywhere (owner brief). */}
              <div className="flex gap-2">
                <Button type="button" variant="outline" className="flex-1" onClick={() => { setDraft({ qty: 0, unit: "kg", grossKg: 0, netKg: 0, unitPrice: 0, priceBasis: "unit", freight: 0, taxPct: 0 }); setTaxOn(false); setItemError(""); }}>{tt("isb.clear", "Clear")}</Button>
                <Button type="button" className="flex-1 gap-1.5" onClick={addItem}><Plus className="h-4 w-4" />{tt("ls.add_item", "Add item")}</Button>
              </div>
              {itemError && <p className="flex items-center gap-1 text-[11px] font-semibold text-rose-600"><AlertTriangle className="h-3.5 w-3.5" />{itemError}</p>}
            </div>
          )}

          {step === 3 && (
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-sm font-black text-blue-700 dark:text-blue-400"><Ship className="h-4 w-4" />{tt("isb.shipping_details", "Shipping details")}</div>
              <p className="text-[11px] text-slate-400">{tt("isb.shipping_note", "Currency and exchange rate are already set in Step 1, so they are not asked here. No ship name or B/L number — sale first, shipping later.")}</p>
              <div className="grid grid-cols-2 gap-2">
                <Field label={tt("isb.loading_date", "Loading date") + " *"}><ErpDatePicker mode="single" lang={lang as any} size="sm" value={{ from: loadingDate }} onApply={(v: any) => setLoadingDate(v.from ?? "")} /></Field>
                <Field label={tt("isb.receiving_date", "Receiving date") + " *"}><ErpDatePicker mode="single" lang={lang as any} size="sm" value={{ from: receivingDate }} onApply={(v: any) => setReceivingDate(v.from ?? "")} /></Field>
                <Field label={tt("isb.loading_country", "Loading country") + " *"}><SearchSelect label="" options={withCurrent(masterCountries, loadingCountry)} value={loadingCountry} onValueChange={(v: string) => { setLoadingCountry(v); setLoadingPort(""); }} placeholder={tt("isb.loading_country", "Loading country")} /></Field>
                <Field label={tt("isb.loading_port", "Loading port") + " *"}><SearchSelect label="" options={withCurrent(portNames(loadPortRows, loadingCountry), loadingPort)} value={loadingPort} onValueChange={setLoadingPort} placeholder={tt("isb.loading_port", "Loading port")} /></Field>
                <Field label={tt("isb.receiving_country", "Receiving country") + " *"}><SearchSelect label="" options={withCurrent(masterCountries, receivingCountry)} value={receivingCountry} onValueChange={(v: string) => { setReceivingCountry(v); setReceivingPort(""); }} placeholder={tt("isb.receiving_country", "Receiving country")} /></Field>
                <Field label={tt("isb.receiving_port", "Receiving port") + " *"}><SearchSelect label="" options={withCurrent(portNames(recPortRows, receivingCountry), receivingPort)} value={receivingPort} onValueChange={setReceivingPort} placeholder={tt("isb.receiving_port", "Receiving port")} /></Field>
                <Field label={tt("isb.container_type", "Container type")}><Select value={containerType} onChange={setContainerType} options={mergeChoices([["dry", tt("isb.cont_dry", "Dry")], ["reefer", tt("isb.cont_reefer", "Reefer")], ["open_top", tt("isb.cont_open", "Open top")]], containerTypeMasters.options, containerType)} /></Field>
                <Field label={tt("isb.container_size", "Container size")}><Select value={containerSize} onChange={setContainerSize} options={mergeChoices([["20ft", "20 ft"], ["40ft", "40 ft"], ["40hc", "40 ft HC"]], containerSizeMasters.options, containerSize)} /></Field>
                <Field label={tt("isb.container_no", "Container no. (optional)")}><Input value={containerNo} onChange={(e) => setContainerNo(e.target.value)} className="h-9" /></Field>
                <Field label={tt("isb.destination_branch", "Destination branch") + " *"}><Input value={destinationBranch} onChange={(e) => setDestinationBranch(e.target.value)} className="h-9" placeholder={tt("isb.dest_ph", "e.g. Quetta City Branch")} /></Field>
              </div>
            </div>
          )}

          {step === 4 && (
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-sm font-black text-blue-700 dark:text-blue-400"><FileText className="h-4 w-4" />{tt("ls.step_reports", "Reports")}</div>
              <p className="text-[11px] text-slate-400">{tt("isb.reports_note", "Write the shipping, goods and payment reports in the cards, then the Bill report below (required).")}</p>
              <ReportBox label={tt("isb.shipping_report", "Shipping report")} value={shippingReport} onChange={setShippingReport} ph={tt("isb.write_shipping", "Write the shipping report…")} />
              <ReportBox label={tt("ls.goods_report", "Goods report")} value={goodsReport} onChange={setGoodsReport} ph={tt("ls.write_goods", "Write the goods report…")} />
              <ReportBox label={tt("ls.payment_report", "Payment report")} value={paymentReport} onChange={setPaymentReport} ph={tt("ls.write_payment", "Write the payment report…")} />
              <div className="flex items-center gap-2 pt-1 text-sm font-black text-blue-700 dark:text-blue-400"><FileText className="h-4 w-4" />{tt("ls.bill_report", "Bill report")} *</div>
              <p className="text-[11px] text-slate-400">{tt("ls.bill_report_hint", "A one-line bill report is mandatory before posting.")}</p>
              <textarea value={billReport} onChange={(e) => setBillReport(e.target.value)} rows={2} className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800" placeholder={tt("ls.bill_report_ph", "Write the bill report…")} />
            </div>
          )}

          {step === 5 && (
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-sm font-black text-blue-700 dark:text-blue-400"><ClipboardCheck className="h-4 w-4" />{tt("isb.final_voucher", "Final voucher & transfer")}</div>
              <div className="space-y-1.5 rounded-lg border border-slate-200 bg-slate-50 p-3 text-[11px] dark:border-slate-800 dark:bg-slate-800/40">
                <div className="mb-1 font-black uppercase tracking-wide text-slate-500">{tt("isb.check_before", "Check before transfer")}</div>
                {[
                  [tt("isb.chk_customer", "Customer account (Dr) selected"), Boolean(customerAcc)],
                  [tt("isb.chk_sales", "Sales account (Cr) selected"), Boolean(salesAcc)],
                  [tt("isb.chk_goods", "Goods added"), items.length > 0],
                  [tt("isb.chk_currency", "Currency & exchange rate set"), Boolean(salesCurrency) && (exchangeRate || 0) > 0],
                  [tt("isb.chk_shipping", "Shipping details filled"), Boolean(loadingPort && receivingPort)],
                  [tt("isb.chk_broker", "Broker selected (if any)"), !brokerYes || Boolean(brokerAcc)],
                  [tt("isb.chk_bill", "Bill report written"), Boolean(billReport.trim())],
                  [tt("isb.chk_balanced", "Dr = Cr (balanced)"), items.length > 0],
                ].map(([label, ok], i) => (
                  <div key={i} className="flex items-center gap-1.5">
                    {ok ? <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" /> : <AlertTriangle className="h-3.5 w-3.5 text-amber-500" />}
                    <span className={ok ? "text-slate-600 dark:text-slate-300" : "text-amber-600"}>{label as string}</span>
                  </div>
                ))}
              </div>
              <Field label={tt("isb.reviewer_note", "Reviewer report / note")}>
                <textarea value={reviewerNote} onChange={(e) => setReviewerNote(e.target.value)} rows={2} className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800" placeholder={tt("isb.reviewer_ph", "Write your verification / note…")} />
              </Field>
              <Button type="button" onClick={approveTransfer} disabled={!canPost} className="w-full gap-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50">
                {posting ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileCheck2 className="h-4 w-4" />}{tt("isb.approve_transfer", "Approve & Transfer")}
              </Button>
              {!canPost && !posting && <p className="text-[10px] text-amber-600">{tt("isb.approve_disabled", "Complete customer, sales account, goods and the Bill report to enable transfer.")}</p>}
              {postError && <p className="flex items-center gap-1 rounded-lg bg-rose-50 px-2.5 py-1.5 text-[11px] font-semibold text-rose-700 dark:bg-rose-950/30 dark:text-rose-300"><AlertTriangle className="h-3.5 w-3.5 shrink-0" />{postError}</p>}
              {draftSavedNo && !posted && <p className="flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300"><CheckCircle2 className="h-3.5 w-3.5" />{tt("ls.draft_saved", "Draft saved")}: {draftSavedNo}</p>}
            </div>
          )}

          {step === 6 && posted && (
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-sm font-black text-emerald-700 dark:text-emerald-400"><CheckCircle2 className="h-4 w-4" />{tt("isb.transfer_detail", "Transfer detail")}</div>
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-[11px] dark:border-emerald-900 dark:bg-emerald-950/30">
                <div className="font-black text-emerald-800 dark:text-emerald-200">{tt("isb.transferred_title", "Transferred")}</div>
                <div className="mt-1 space-y-0.5 font-semibold text-emerald-800 dark:text-emerald-200">
                  {posted.salesOrderNo && <div>{tt("ls.booking_no", "Booking no.")}: {posted.salesOrderNo}</div>}
                  {posted.voucherNo && <div>{tt("ls.voucher_no", "Voucher / Rojnamcha no.")}: {posted.voucherNo}</div>}
                </div>
              </div>
              <div className="space-y-1.5 text-[11px]">
                <div className="font-black uppercase tracking-wide text-slate-500">{tt("isb.where_it_went", "Where it went")}</div>
                <div className="rounded-lg border border-slate-200 p-2 dark:border-slate-800">
                  <div className="font-bold text-rose-600">{tt("isb.debit_dr", "Debit (Dr) · Customer")}</div>
                  <div className="text-slate-600 dark:text-slate-300">{customerAcc?.accountCode} · {customerAcc?.accountName}</div>
                  <div className="font-black text-slate-800 dark:text-slate-100">{finalCurrency} {fmt(totals.finalAmt)}</div>
                </div>
                <div className="rounded-lg border border-slate-200 p-2 dark:border-slate-800">
                  <div className="font-bold text-emerald-600">{tt("isb.credit_cr", "Credit (Cr) · Sales account")}</div>
                  <div className="text-slate-600 dark:text-slate-300">{salesAcc?.accountCode} · {salesAcc?.accountName}</div>
                  <div className="font-black text-slate-800 dark:text-slate-100">{finalCurrency} {fmt(totals.finalAmt)}</div>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Button variant="outline" size="sm" className="gap-1.5"><Printer className="h-3.5 w-3.5" />{tt("ls.print", "Print")}</Button>
                <Button variant="outline" size="sm" className="gap-1.5"><Download className="h-3.5 w-3.5" />{tt("isb.pdf", "PDF")}</Button>
                <Button variant="outline" size="sm" className="gap-1.5"><Mail className="h-3.5 w-3.5" />{tt("isb.email", "Email")}</Button>
                <Button variant="outline" size="sm" className="gap-1.5"><MessageSquare className="h-3.5 w-3.5" />{tt("isb.whatsapp", "WhatsApp")}</Button>
              </div>
            </div>
          )}

          {/* nav */}
          {step <= 5 && (
            <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
              <Button variant="outline" size="sm" disabled={step === 1} onClick={() => setStep((s) => Math.max(1, s - 1))} className="gap-1.5"><ChevronLeft className="h-4 w-4" />{tt("ls.back", "Back")}</Button>
              <Button variant="outline" size="sm" className="gap-1.5" onClick={saveDraft} disabled={savingDraft || posting || Boolean(posted)}>{savingDraft ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}{tt("ls.save", "Save")}</Button>
              <Button size="sm" disabled={step === 5} onClick={() => setStep((s) => Math.min(5, s + 1))} className="gap-1.5">{tt("ls.next", "Next")}<ChevronRight className="h-4 w-4" /></Button>
            </div>
          )}
        </div>

        {/* RIGHT — cards + goods + (contract on Step 6) */}
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <Card color="blue" title={tt("ls.bill_details", "Bill details")}>
              <KV k={tt("ls.booking_no", "Booking no.")} v={posted?.salesOrderNo || AUTO} />
              <KV k={tt("ls.booking_date", "Booking date")} v={bookingDate} />
              <KV k={tt("ls.delivery_date", "Delivery date")} v={deliveryDate} />
              <KV k={tt("isb.ship_type", "Ship type")} v={tt(`isb.by_${shipType}`, shipType)} />
              <KV k={tt("ls.payment_condition", "Payment condition")} v={tt(`ls.pc_${paymentCondition}`, paymentCondition)} />
              <KV k={tt("isb.sales_currency", "Sales currency")} v={salesCurrency} />
              {canSeeFx && <KV k={tt("isb.exchange_rate_short", "Exchange rate")} v={`1 ${salesCurrency} = ${fmt(exchangeRate)} ${finalCurrency}`} />}
              <KV k={tt("isb.final_currency", "Final currency")} v={finalCurrency} />
              <KV k={tt("ls.branch", "Branch")} v={branchName} />
              <KV k={tt("ls.user", "User")} v={session?.user?.fullName || session?.user?.email || "—"} />
              {brokerYes && brokerAcc && (<><div className="my-1 border-t border-slate-100 dark:border-slate-800" /><KV k={tt("ls.broker", "Broker")} v={brokerAcc.accountName} red /><KV k={tt("ls.broker_ac", "Broker a/c")} v={brokerAcc.accountCode} red /></>)}
            </Card>
            <Card color="emerald" title={tt("ls.sales_account_cr", "Sales account (Cr)")}>
              <KV k={tt("ls.company", "Company")} v={salesAcc?.companyName || AUTO} />
              <KV k={tt("ls.account_no", "Account no.")} v={salesAcc?.accountCode || AUTO} />
              <KV k={tt("ls.account_name", "Account name")} v={salesAcc?.accountName || AUTO} />
              <KV k={tt("ls.trn", "TRN / tax no.")} v={salesAcc?.trn || AUTO} />
              <KV k={tt("ls.address", "Address")} v={salesAcc?.address || AUTO} />
              <KV k={tt("ls.phone_email", "Phone · email")} v={[salesAcc?.mobile, salesAcc?.email].filter(Boolean).join(" · ") || AUTO} />
            </Card>
            <Card color="purple" title={tt("ls.customer_account_dr", "Customer account (Dr)")}>
              <KV k={tt("ls.company", "Company")} v={customerAcc?.companyName || AUTO} />
              <KV k={tt("ls.account_no", "Account no.")} v={customerAcc?.accountCode || AUTO} />
              <KV k={tt("ls.account_name", "Account name")} v={customerAcc?.accountName || AUTO} />
              <KV k={tt("ls.trn", "TRN / tax no.")} v={customerAcc?.trn || AUTO} />
              <KV k={tt("ls.address", "Address")} v={customerAcc?.address || AUTO} />
              <KV k={tt("ls.phone_email", "Phone · email")} v={[customerAcc?.mobile, customerAcc?.email].filter(Boolean).join(" · ") || AUTO} />
            </Card>
          </div>

          {/* Goods table */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-2 text-sm font-black text-slate-900 dark:text-slate-100">{tt("ls.goods_table", "Goods table")}</div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-[11px]">
                <thead>
                  <tr className="border-b border-slate-100 text-[10px] uppercase tracking-wider text-slate-400 dark:border-slate-800">
                    <th className="py-1.5 text-start font-bold">#</th>
                    <th className="py-1.5 text-start font-bold">{tt("isb.col_goods", "Goods · brand · size · HS")}</th>
                    <th className="py-1.5 text-end font-bold">{tt("isb.col_qty_unit", "Qty / unit")}</th>
                    <th className="py-1.5 text-end font-bold">{tt("isb.col_gross_kg", "Gross wt (kg)")}</th>
                    <th className="py-1.5 text-end font-bold">{tt("isb.col_net_kg", "Net wt (kg)")}</th>
                    <th className="py-1.5 text-end font-bold">{tt("isb.col_net_mt", "Net wt (MT)")}</th>
                    <th className="py-1.5 text-end font-bold">{tt("isb.col_unit_price", "Unit price")}</th>
                    {anyTax && <th className="py-1.5 text-end font-bold">{tt("isb.col_subtax", "Subtotal · Tax")}</th>}
                    <th className="py-1.5 text-end font-bold">{tt("isb.col_sales_amount", "Sales amount")}</th>
                    <th className="py-1.5 text-end font-bold">{tt("ls.col_final", "Final amount")}</th>
                    <th className="py-1.5 text-center font-bold">{tt("ls.col_action", "Action")}</th>
                  </tr>
                </thead>
                <tbody>
                  {items.length === 0 && <tr><td colSpan={goodsCols + 3} className="py-8 text-center text-slate-400">{tt("ls.no_goods", "No goods entered yet")}</td></tr>}
                  {items.map((it, idx) => (
                    <tr key={it.key} className="border-b border-slate-100 dark:border-slate-800/70">
                      <td className="py-1.5">{idx + 1}</td>
                      <td className="py-1.5"><div className="font-bold text-slate-800 dark:text-slate-200">{it.name}</div><div className="text-[10px] text-slate-400">{[it.brand, it.size].filter(Boolean).join(" · ")}{it.hsCode ? ` · HS ${it.hsCode}` : ""}</div></td>
                      <td className="py-1.5 text-end">{it.qty} {it.unit}</td>
                      <td className="py-1.5 text-end">{fmt(it.grossKg)}</td>
                      <td className="py-1.5 text-end">{fmt(it.netKg)}</td>
                      <td className="py-1.5 text-end">{fmt(netMt(it))}</td>
                      <td className="py-1.5 text-end">{fmt(it.unitPrice)}<span className="block text-[9px] text-slate-400">{basisLabel(it.priceBasis)}</span></td>
                      {anyTax && <td className="py-1.5 text-end">{it.taxPct ? <>{fmt(lineSubtotal(it))}<span className="block text-[9px] text-slate-400">{it.taxPct}% · {fmt(lineTax(it))}</span></> : fmt(lineSubtotal(it))}</td>}
                      <td className="py-1.5 text-end">{salesCurrency} {fmt(lineSalesAmount(it))}</td>
                      <td className="py-1.5 text-end font-black text-slate-900 dark:text-slate-100">{finalCurrency} {fmt(lineSalesAmount(it) * (exchangeRate || 1))}</td>
                      <td className="py-1.5 text-center">
                        <UnifiedActionMenu ariaLabel={tt("ls.col_action", "Action")}
                          onView={() => setRowDetail({ it, mode: "view" })}
                          onEdit={posted ? undefined : () => editItem(it)}
                          onDelete={posted ? undefined : () => setItems((p) => p.filter((x) => x.key !== it.key))}
                          customItems={[{ key: "check", label: tt("ls.check_stock", "Check stock"), icon: <Package className="h-4 w-4" />, onClick: () => setRowDetail({ it, mode: "check" }) }]} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {/* No total row under the goods table (owner brief). */}
          </div>

          {/* summary cards (loading/receiving · payment · goods) */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <Card color="amber" title={tt("isb.loading_receiving", "Loading & receiving details")}>
              <KV k={tt("isb.ship_type", "Ship type")} v={tt(`isb.by_${shipType}`, shipType)} />
              <KV k={tt("isb.loading", "Loading")} v={[loadingPort, loadingCountry].filter(Boolean).join(", ") + (loadingDate ? ` · ${loadingDate}` : "")} />
              <KV k={tt("isb.receiving", "Receiving")} v={[receivingPort, receivingCountry].filter(Boolean).join(", ") + (receivingDate ? ` · ${receivingDate}` : "")} />
              <KV k={tt("isb.container", "Container")} v={[tt(`isb.cont_${containerType}`, containerType), containerSize].filter(Boolean).join(" · ")} />
              <KV k={tt("isb.freight_paid", "Freight paid by")} v={tt(`ls.cp_${freightPaidBy}`, freightPaidBy)} />
            </Card>
            <Card color="purple" title={tt("isb.payment_details", "Payment details")}>
              <KV k={tt("ls.payment_condition", "Condition")} v={tt(`ls.pc_${paymentCondition}`, paymentCondition)} />
              {paymentCondition === "credit" && <KV k={tt("ls.credit_days", "Credit")} v={`${creditDays} ${tt("isb.days", "days")}`} />}
              {paymentCondition === "credit" && <KV k={tt("isb.from_to", "From → to")} v={`${creditFrom} → ${creditToDate}`} />}
              <KV k={tt("isb.sales_amount", "Sales amount")} v={`${salesCurrency} ${fmt(totals.sales)}`} />
              {canSeeFx && <KV k={tt("isb.exchange_rate_short", "Exchange rate")} v={`1 ${salesCurrency} = ${fmt(exchangeRate)} ${finalCurrency}`} />}
              <KV k={tt("isb.final_amount", "Final amount")} v={`${finalCurrency} ${fmt(totals.finalAmt)}`} />
            </Card>
            <Card color="emerald" title={tt("isb.goods_summary", "Goods summary")}>
              <KV k={tt("ls.items_qty", "Items · qty")} v={`${items.length} · ${fmt(totals.qty)}`} />
              <KV k={tt("isb.net_gross", "Net / gross")} v={`${fmt(totals.netKg)} / ${fmt(totals.grossKg)} kg`} />
              <KV k={tt("isb.sales_amount", "Sales amount")} v={`${salesCurrency} ${fmt(totals.sales)}`} />
              {anyTax && <KV k={tt("ls.col_tax", "Tax")} v={`${salesCurrency} ${fmt(totals.tax)}`} />}
              <KV k={tt("isb.final_amount", "Final amount")} v={`${finalCurrency} ${fmt(totals.finalAmt)}`} />
            </Card>
          </div>

          {/* Dr/Cr ledger (preview until posted) */}
          {(step >= 4 || posted) && (
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
              <div className="mb-2 flex items-center justify-between text-sm font-black text-slate-900 dark:text-slate-100">
                <span>{tt("isb.ledger_report", "Ledger report — Dr / Cr")}</span>
                <span className={`rounded px-2 py-0.5 text-[10px] font-bold ${posted ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300" : "bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300"}`}>{posted ? tt("isb.posted", "Posted") : tt("isb.preview_not_posted", "Preview — not posted")}</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[520px] text-[11px]">
                  <thead><tr className="border-b border-slate-100 text-[10px] uppercase tracking-wider text-slate-400 dark:border-slate-800">
                    <th className="py-1.5 text-start font-bold">{tt("ls.sr", "Sr")}</th>
                    <th className="py-1.5 text-start font-bold">{tt("ls.account_no", "Account no.")}</th>
                    <th className="py-1.5 text-start font-bold">{tt("ls.account_name", "Account name")}</th>
                    <th className="py-1.5 text-start font-bold">{tt("ls.serial_no", "Serial no.")}</th>
                    <th className="py-1.5 text-end font-bold">{tt("ls.debit", "Debit")}</th>
                    <th className="py-1.5 text-end font-bold">{tt("ls.credit", "Credit")}</th>
                  </tr></thead>
                  <tbody>
                    <tr className="border-b border-slate-100 dark:border-slate-800/70">
                      <td className="py-1.5">1</td>
                      <td className="py-1.5 font-mono">{customerAcc?.accountCode || AUTO}</td>
                      <td className="py-1.5 font-bold">{customerAcc?.accountName || AUTO}</td>
                      <td className="py-1.5 text-slate-400">{posted?.debitSerial || AUTO}</td>
                      <td className="py-1.5 text-end font-black text-rose-600">{finalCurrency} {fmt(totals.finalAmt)}</td>
                      <td className="py-1.5 text-end">—</td>
                    </tr>
                    <tr>
                      <td className="py-1.5">2</td>
                      <td className="py-1.5 font-mono">{salesAcc?.accountCode || AUTO}</td>
                      <td className="py-1.5 font-bold">{salesAcc?.accountName || AUTO}</td>
                      <td className="py-1.5 text-slate-400">{posted?.creditSerial || AUTO}</td>
                      <td className="py-1.5 text-end">—</td>
                      <td className="py-1.5 text-end font-black text-emerald-600">{finalCurrency} {fmt(totals.finalAmt)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <p className="mt-2 text-[10px] text-slate-400">{tt("isb.posting_rule", "Posting rule: Dr customer account / Cr sales account. The server generates the voucher, Rojnamcha no. and all serials on transfer.")}</p>
            </div>
          )}

          {/* Step 6 — Sales Contract (A4, print-friendly) */}
          {step === 6 && posted && (
            <SalesContract
              tt={tt} isRtl={isRtl} customerAcc={customerAcc} salesAcc={salesAcc} items={items}
              canSeeFx={canSeeFx} salesCurrency={salesCurrency} finalCurrency={finalCurrency} exchangeRate={exchangeRate}
              contractShows={contractShows} totals={totals} posted={posted}
              shipType={shipType} loadingCountry={loadingCountry} loadingPort={loadingPort} loadingDate={loadingDate}
              receivingCountry={receivingCountry} receivingPort={receivingPort} receivingDate={receivingDate}
              paymentCondition={paymentCondition} creditDays={creditDays} creditFrom={creditFrom} creditToDate={creditToDate}
              freightPaidBy={freightPaidBy} billReport={billReport} anyTax={anyTax} basisLabel={basisLabel} bookingDate={bookingDate}
            />
          )}
        </div>
      </div>

      {/* Row detail modal (View / Check) */}
      {rowDetail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => setRowDetail(null)}>
          <div dir={isRtl ? "rtl" : "ltr"} className="w-full max-w-md rounded-2xl bg-white p-4 shadow-xl dark:bg-slate-900" onClick={(e) => e.stopPropagation()}>
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-black text-slate-900 dark:text-white">{rowDetail.mode === "check" ? tt("ls.check_stock", "Check stock") : tt("ls.view_item", "Item details")} · {rowDetail.it.name}</h3>
              <button type="button" onClick={() => setRowDetail(null)} className="text-slate-400 hover:text-slate-700"><X className="h-4 w-4" /></button>
            </div>
            {rowDetail.mode === "check" ? (
              <div className="space-y-1.5 text-xs">
                <KV k={tt("ls.warehouse", "Warehouse")} v={rowDetail.it.warehouse || "—"} />
                <KV k={tt("ls.avail_in_lot", "Available in lot")} v={`${fmt(rowDetail.it.availableQty ?? 0)} ${rowDetail.it.unit}`} />
                <KV k={tt("ls.this_line", "This line")} v={`${fmt(rowDetail.it.qty)} ${rowDetail.it.unit}`} />
                <KV k={tt("ls.after_sale", "Remaining after sale")} v={`${fmt(Math.max(0, (rowDetail.it.availableQty ?? 0) - rowDetail.it.qty))} ${rowDetail.it.unit}`} />
              </div>
            ) : (
              <div className="space-y-1.5 text-xs">
                <KV k={tt("isb.col_goods", "Goods")} v={[rowDetail.it.name, rowDetail.it.brand, rowDetail.it.size].filter(Boolean).join(" · ")} />
                <KV k={tt("ls.hs_code", "HS code")} v={rowDetail.it.hsCode || "—"} />
                <KV k={tt("isb.qty_no", "Quantity")} v={`${fmt(rowDetail.it.qty)} ${rowDetail.it.unit}`} />
                <KV k={tt("isb.col_net_mt", "Net wt (MT)")} v={fmt(netMt(rowDetail.it))} />
                <KV k={tt("isb.col_unit_price", "Unit price")} v={`${salesCurrency} ${fmt(rowDetail.it.unitPrice)} ${basisLabel(rowDetail.it.priceBasis)}`} />
                <KV k={tt("isb.sales_amount", "Sales amount")} v={`${salesCurrency} ${fmt(lineSalesAmount(rowDetail.it))}`} />
                <KV k={tt("ls.col_final", "Final amount")} v={`${finalCurrency} ${fmt(lineSalesAmount(rowDetail.it) * (exchangeRate || 1))}`} />
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ── presentational helpers ───────────────────────────────────────────────────
function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block"><span className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">{label}</span>{children}</label>;
}
function mergeChoices(builtIn: Array<[string, string]>, masters: Array<{ code: string; name: string }>, current: string): Array<[string, string]> {
  const have = new Set(builtIn.map(([v]) => v));
  const extra: Array<[string, string]> = masters.filter((m) => m.code && !have.has(m.code)).map((m) => [m.code, m.name || m.code]);
  const out = [...builtIn, ...extra];
  if (current && !out.some(([v]) => v === current)) out.push([current, current]);
  return out;
}

function Select({ value, onChange, options }: { value: string; onChange: (v: string) => void; options: Array<[string, string]> }) {
  return <select value={value} onChange={(e) => onChange(e.target.value)} className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100">{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>;
}
function Card({ color, title, children }: { color: "blue" | "emerald" | "purple" | "amber"; title: string; children: React.ReactNode }) {
  const bar = color === "blue" ? "border-t-blue-500" : color === "emerald" ? "border-t-emerald-500" : color === "amber" ? "border-t-amber-500" : "border-t-purple-500";
  return <div className={`rounded-2xl border border-t-4 ${bar} border-slate-200 bg-white p-3.5 shadow-xs dark:border-slate-800 dark:bg-slate-900`}><div className="mb-2 text-[11px] font-black uppercase tracking-wider text-slate-700 dark:text-slate-300">{title}</div><div className="space-y-1 text-[11px]">{children}</div></div>;
}
function KV({ k, v, red }: { k: string; v: string; red?: boolean }) {
  return <div className="flex justify-between gap-2"><span className={`font-medium ${red ? "text-rose-600 dark:text-rose-400" : "text-slate-400"}`}>{k}</span><span className={`truncate text-end font-bold ${red ? "text-rose-600 dark:text-rose-400" : "text-slate-800 dark:text-slate-200"}`}>{v}</span></div>;
}
function ReportBox({ label, value, onChange, ph }: { label: string; value: string; onChange: (v: string) => void; ph: string }) {
  return <div><div className="mb-1 text-[11px] font-bold uppercase tracking-wide text-slate-500">{label}</div><textarea value={value} onChange={(e) => onChange(e.target.value)} rows={2} className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] dark:border-slate-700 dark:bg-slate-800" placeholder={ph} /></div>;
}

// ── Sales Contract (2-page A4, print-friendly; fluid on phone) ────────────────
function SalesContract(props: any) {
  const { tt, canSeeFx, items, salesCurrency, finalCurrency, exchangeRate, contractShows, totals, posted, shipType, loadingCountry, loadingPort, loadingDate, receivingCountry, receivingPort, receivingDate, paymentCondition, creditDays, creditFrom, creditToDate, freightPaidBy, billReport, anyTax, basisLabel, bookingDate, customerAcc, salesAcc } = props;
  const showFinal = contractShows === "both";
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
      <div className="mb-3 flex items-center justify-between">
        <div className="text-sm font-black text-slate-900 dark:text-slate-100">{tt("isb.sales_contract", "Sales Contract")}</div>
        <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-500 dark:bg-slate-800">{tt("isb.a4_2pages", "A4 · 2 pages")}</span>
      </div>
      {/* Page 1 */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 text-[11px] text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200">
        <div className="mb-2 border-b-2 border-blue-900 pb-2 text-center">
          <div className="text-sm font-black tracking-wide text-blue-900 dark:text-blue-300">{salesAcc?.companyName || "—"}</div>
          <div className="text-[10px] text-slate-500">{salesAcc?.address || ""}</div>
        </div>
        <div className="mb-2 flex items-center justify-between">
          <div className="rounded bg-blue-900 px-2 py-1 text-xs font-black text-white">{tt("isb.sales_contract", "SALES CONTRACT")}</div>
          <div className="text-end text-[10px] text-slate-500">{tt("isb.original_for_buyer", "ORIGINAL FOR BUYER")} · {tt("isb.page_1_of_2", "PAGE 1 OF 2")}</div>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <div className="mb-1 font-black text-blue-900 dark:text-blue-300">{tt("isb.seller_exporter", "SELLER / EXPORTER")}</div>
            <div className="font-bold">{salesAcc?.companyName || "—"}</div>
            <div className="text-[10px] text-slate-500">{salesAcc?.address || ""}</div>
            <div className="text-[10px] text-slate-500">{salesAcc?.trn ? `TRN ${salesAcc.trn} · ` : ""}{salesAcc?.accountCode || ""}</div>
            <div className="mb-1 mt-2 font-black text-blue-900 dark:text-blue-300">{tt("isb.buyer_consignee", "BUYER / CONSIGNEE")}</div>
            <div className="font-bold">{customerAcc?.companyName || "—"}</div>
            <div className="text-[10px] text-slate-500">{customerAcc?.address || ""}</div>
            <div className="text-[10px] text-slate-500">{customerAcc?.trn ? `TRN ${customerAcc.trn} · ` : ""}{customerAcc?.accountCode || ""}</div>
            <div className="text-[10px]"><b>{tt("isb.place_delivery", "Place of delivery")}:</b> {receivingPort}{receivingCountry ? `, ${receivingCountry}` : ""}</div>
          </div>
          <div>
            <div className="mb-1 font-black text-blue-900 dark:text-blue-300">{tt("isb.contract_details", "CONTRACT DETAILS")}</div>
            <KV k={tt("isb.contract_no", "Contract no.")} v={posted?.salesOrderNo || "—"} />
            <KV k={tt("ls.booking_date", "Date")} v={bookingDate} />
            <KV k={tt("isb.ship_type", "Ship type")} v={tt(`isb.by_${shipType}`, shipType)} />
            <KV k={tt("isb.sales_currency", "Sales currency")} v={salesCurrency} />
            {showFinal && canSeeFx && <KV k={tt("isb.exchange_rate_short", "Exchange rate")} v={`1 ${salesCurrency} = ${fmt(exchangeRate)} ${finalCurrency}`} />}
            {showFinal && <KV k={tt("isb.final_currency", "Final currency")} v={finalCurrency} />}
          </div>
        </div>
        {/* Goods details */}
        <div className="mt-3">
          <div className="mb-1 font-black text-blue-900 dark:text-blue-300">{tt("isb.goods_details", "GOODS DETAILS")}</div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-[10px]">
              <thead><tr className="border-b border-slate-200 text-slate-400 dark:border-slate-700">
                <th className="py-1 text-start">#</th><th className="py-1 text-start">{tt("isb.col_goods", "Goods")}</th>
                <th className="py-1 text-end">{tt("isb.col_qty_unit", "Qty/Unit")}</th>
                <th className="py-1 text-end">{tt("isb.col_gross_kg", "Gross")}</th>
                <th className="py-1 text-end">{tt("isb.col_net_kg", "Net kg")}</th>
                <th className="py-1 text-end">{tt("isb.col_net_mt", "Net MT")}</th>
                <th className="py-1 text-end">{tt("isb.col_unit_price", "Unit price")}</th>
                {anyTax && <th className="py-1 text-end">{tt("isb.col_subtax", "Subtotal · Tax")}</th>}
                <th className="py-1 text-end">{tt("isb.sales_amount", "Sales amt")}</th>
                {showFinal && <th className="py-1 text-end">{tt("ls.col_final", "Final amt")}</th>}
              </tr></thead>
              <tbody>
                {items.map((it: GoodsItem, i: number) => (
                  <tr key={it.key} className="border-b border-slate-100 dark:border-slate-800/60">
                    <td className="py-1">{i + 1}</td>
                    <td className="py-1"><div className="font-bold">{it.name}</div><div className="text-[9px] text-slate-400">{[it.brand, it.size].filter(Boolean).join(" · ")}{it.hsCode ? ` · HS ${it.hsCode}` : ""}</div></td>
                    <td className="py-1 text-end">{it.qty} {it.unit}</td>
                    <td className="py-1 text-end">{fmt(it.grossKg)}</td>
                    <td className="py-1 text-end">{fmt(it.netKg)}</td>
                    <td className="py-1 text-end">{fmt(netMt(it))}</td>
                    <td className="py-1 text-end">{fmt(it.unitPrice)} <span className="text-[8px] text-slate-400">{basisLabel(it.priceBasis)}</span></td>
                    {anyTax && <td className="py-1 text-end">{it.taxPct ? `${fmt(lineSubtotal(it))} · ${it.taxPct}%` : fmt(lineSubtotal(it))}</td>}
                    <td className="py-1 text-end">{salesCurrency} {fmt(lineSalesAmount(it))}</td>
                    {showFinal && <td className="py-1 text-end font-bold">{finalCurrency} {fmt(lineSalesAmount(it) * (exchangeRate || 1))}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-2 grid grid-cols-2 gap-2 border-t border-slate-200 pt-2 dark:border-slate-700">
            <KV k={tt("isb.sales_amount", "Sales amount")} v={`${salesCurrency} ${fmt(totals.sales)}`} />
            <KV k={tt("isb.net_gross_wt", "Net / gross weight")} v={`${fmt(totals.netKg)} / ${fmt(totals.grossKg)} kg`} />
            {showFinal && <KV k={tt("isb.final_amount_final", "Final amount")} v={`${finalCurrency} ${fmt(totals.finalAmt)}`} />}
          </div>
        </div>
      </div>

      {/* Page 2 — report & annexure */}
      <div className="mt-4 rounded-xl border border-slate-200 bg-white p-4 text-[11px] text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200">
        <div className="mb-2 flex items-center justify-between border-b-2 border-blue-900 pb-2">
          <div className="text-xs font-black text-blue-900 dark:text-blue-300">{tt("isb.contract_report_annexure", "CONTRACT REPORT & ANNEXURE")}</div>
          <div className="text-[10px] text-slate-500">{tt("isb.page_2_of_2", "PAGE 2 OF 2")}</div>
        </div>
        <ol className="space-y-2">
          <li><b>1. {tt("isb.loading_shipping", "Loading & shipping")}:</b> {tt("isb.goods_loaded_at", "Goods are loaded in")} {loadingCountry} {tt("isb.at_port", "at")} {loadingPort} ({tt("isb.on", "on")} {loadingDate}) {tt("isb.and_received", "and received at")} {receivingPort}, {receivingCountry} {tt("isb.on", "on")} {receivingDate}.</li>
          <li><b>2. {tt("isb.goods_summary", "Goods summary")}:</b> {tt("isb.contract_covers", "This contract covers")} {items.length} {tt("isb.items_word", "item(s)")}, {fmt(totals.netKg)} kg {tt("isb.net_word", "net")}. {tt("isb.sales_amount", "Sales amount")} {salesCurrency} {fmt(totals.sales)}{showFinal ? `, ${tt("isb.final_amount_final", "Final amount")} ${finalCurrency} ${fmt(totals.finalAmt)}` : ""}.</li>
          <li><b>3. {tt("isb.payment_settlement", "Payment & settlement")}:</b> {tt(`ls.pc_${paymentCondition}`, paymentCondition)}{paymentCondition === "credit" ? ` · ${creditDays} ${tt("isb.days", "days")} (${creditFrom} → ${creditToDate})` : ""}. {tt("isb.freight_paid", "Freight paid by")}: {tt(`ls.cp_${freightPaidBy}`, freightPaidBy)}.</li>
          <li><b>4. {tt("ls.bill_report", "Bill report")}:</b> {billReport || "—"}</li>
          <li><b>5. {tt("isb.declaration", "Declaration & acceptance")}:</b> {tt("isb.declaration_text", "Both parties confirm they have reviewed and accepted the terms and conditions of this sales contract.")}</li>
        </ol>
        <div className="mt-4 grid grid-cols-2 gap-4">
          <div><div className="font-black text-blue-900 dark:text-blue-300">{tt("isb.buyer_sign", "BUYER SIGNATURE & STAMP")}</div><div className="mt-6 border-t border-slate-300 dark:border-slate-700" /></div>
          <div><div className="font-black text-blue-900 dark:text-blue-300">{tt("isb.seller_sign", "SELLER SIGNATURE & STAMP")}</div><div className="mt-6 border-t border-slate-300 dark:border-slate-700" /></div>
        </div>
      </div>
    </div>
  );
}
