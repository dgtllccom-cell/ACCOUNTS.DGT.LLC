/**
 * Map a real Purchase / Sales transaction record into a `TradeDocumentInput`.
 *
 * One transaction → many documents. Nothing is invented:
 *  - parties, goods, currency, amounts come straight from the record;
 *  - the exchange rate is the record's FROZEN historical rate (never recomputed);
 *  - `tradeScope` is INFERRED — international if the record carries shipping /
 *    port / BL / container data, otherwise local (shipping sections hidden);
 *  - critical fields that are absent are listed in `missingFields` for the user
 *    to confirm, not filled with placeholders.
 */

import { billAccounts } from "@/lib/purchases/bill-accounts";
import { localPurchaseBillNo } from "@/lib/purchases/local-purchase-number";
import { countryTaxTerms } from "@/lib/tax/country-tax-terms";
import type { DocumentBranding } from "@/lib/reports/resolve-document-branding";
import type {
  TradeDocumentInput, TradeDocType, TradeLineItem, TradeParty, TradeScope, BeneficiaryBank,
} from "./types";
import { isShippingDocType } from "./loading-documents";
import { buildSalesPaymentTerms } from "./payment-terms";
import type { SupportedLanguage } from "@/lib/i18n/languages";

type AnyRec = Record<string, any>;

/** An address saved from the map picker is "City, Country | lat, lng | https://maps…": print only the readable part. */
function cleanPrintAddress(v: unknown): string | undefined {
  if (v === undefined || v === null) return undefined;
  const kept = String(v).split("|").map((x) => x.trim())
    .filter((x) => x && !/^https?:\/\//i.test(x) && !/^-?\d{1,3}(\.\d+)?\s*,\s*-?\d{1,3}(\.\d+)?$/.test(x));
  return kept.join(", ") || undefined;
}

const pick = (obj: AnyRec, ...keys: string[]): any => {
  for (const k of keys) {
    const v = obj?.[k];
    if (v !== undefined && v !== null && String(v).trim() !== "") return v;
  }
  return undefined;
};
const n = (v: any): number | undefined => {
  if (v === undefined || v === null || v === "") return undefined;
  const x = Number(String(v).replace(/[^0-9.\-]/g, ""));
  return Number.isFinite(x) ? x : undefined;
};

/** Document-number prefix per document type, so a Purchase Invoice is "PI-…", not the proforma's "PFI-…". */
function docNoPrefix(docType: TradeDocType): string {
  switch (docType) {
    case "commercial_invoice": return "CI";
    case "packing_list": return "PL";
    case "contract": return "CT";
    case "proforma_invoice": return "PFI";
    case "purchase_invoice": return "PI";
    case "sales_invoice": return "SI";
    case "tax_invoice": return "TI";
    case "export_invoice": return "EI";
    case "purchase_order": return "PO";
    case "bl_receipt": return "BLR";
    case "air_waybill": return "AWB";
    case "truck_receipt": return "TR";
    case "bilty":
    case "freight_bilty": return "BT";
    case "loading_slip": return "LS";
    default: return "DOC";
  }
}

/**
 * A real company name for a party box. Branding falls back to the COUNTRY name when a scope has no
 * company name configured; printing "Pakistan" as the buyer/consignee company would be wrong, so the
 * country is never used here (the blank party is then listed in `missingFields`).
 */
function companyNameOrNull(b: Pick<DocumentBranding, "entityName" | "legalName" | "countryName">): string | null {
  const legal = (b.legalName || "").trim();
  const name = (b.entityName || "").trim();
  if (!name) return legal || null;
  if (b.countryName && name.toLowerCase() === b.countryName.trim().toLowerCase()) return legal || null;
  return name;
}

function goodsFrom(entries: AnyRec[]): TradeLineItem[] {
  return (entries || []).map((g) => {
    const qty = n(pick(g, "qtyNo", "quantity", "totalQuantity", "qty", "numbers"));
    const netW = n(pick(g, "netWeight", "net_weight", "totalNetWeight"));
    const grossW = n(pick(g, "grossWeight", "gross_weight", "totalGrossWeight", "total_gross_weight"));
    const rate = n(pick(g, "coursePrice", "unitPrice", "price", "priceRateC1", "purchase_rate", "rate"));
    // totalAmount is the line value in the transaction (document) currency. finalAmount is the local-currency
    // equivalent (value x exchange rate) and must not be printed under the document currency.
    const amount = n(pick(g, "totalAmount", "finalAmount", "amount", "final_cost", "lineTotal"));
    const unit = pick(g, "qtyName", "unit", "quantity_name", "uom");
    const discount = n(pick(g, "discount", "discountAmount", "discount_amount"));
    const taxAmount = n(pick(g, "taxAmount", "tax_amount", "vatAmount", "gstAmount"));
    return {
      description: pick(g, "goodsName", "description", "productName", "goods_name", "name"),
      hsCode: pick(g, "hsCode", "chsCode", "hs_code", "pctCode", "hsPctCode"),
      origin: pick(g, "origin", "countryOfOrigin", "originCountry", "origin_country"),
      brand: pick(g, "brand", "brandName"),
      size: pick(g, "size", "sizeSpec", "grade"),
      packing: pick(g, "packing") || (qty && unit ? `${qty} ${unit}` : undefined),
      packages: n(pick(g, "packages", "packageCount")) ?? qty,
      quantity: qty,
      unit,
      unitPrice: rate,
      netWeight: netW,
      grossWeight: grossW,
      amount: amount ?? (qty != null && rate != null ? qty * rate : undefined),
      // finalAmount is the local value only when the line also carries its own document-currency totalAmount.
      localAmount: n(pick(g, "totalAmount")) ? n(pick(g, "finalAmount")) : undefined,
      divideWeight: n(pick(g, "divideWeight")),
      discount,
      taxAmount,
    };
  });
}

function inferScope(form: AnyRec, rec: AnyRec): TradeScope {
  const shippingSignals = [
    pick(form, "loadingPort", "portOfLoading", "loading_port", "loadingBorder", "loadingCountry"),
    pick(form, "receivedPort", "receivingPort", "portOfDischarge", "received_port", "exitPort", "receivedCountry"),
    pick(form, "blNumber", "bl_number"),
    pick(form, "containerNumbers", "container_numbers", "containers"),
    pick(form, "shippingMode", "shipping_mode", "transportMode"),
    pick(form, "vesselName", "vessel"),
    pick(rec, "dest_country_id"),
  ];
  return shippingSignals.some((v) => v !== undefined) ? "international" : "local";
}

export type MapOptions = {
  docType: TradeDocType;
  lang: SupportedLanguage;
  branding: DocumentBranding;
  bank?: BeneficiaryBank | null;
  salesInvoiceBuyer?: TradeParty | null;
  /** user-confirmed overrides for missing / to-review fields */
  overrides?: Partial<Pick<TradeDocumentInput, "buyer" | "seller" | "notifyParty" | "delivery" | "validity" | "notes" | "signatureName">>;
  orientation?: "portrait" | "landscape";
  autoPrint?: boolean;
  /** the country's configured tax name (Settings → Tax Rate Management default), when known */
  configuredTaxName?: string | null;
};

function companyField(value: unknown): string | undefined {
  const text = String(value ?? "").trim();
  return text && !/^(?:[-—]+|n\/?a|none)$/i.test(text) ? text : undefined;
}

function baseFromForm(rec: AnyRec, kind: "purchase" | "sales", opts: MapOptions): TradeDocumentInput {
  const fd = rec.form_data || rec.formData || {};
  const form: AnyRec = fd.form || fd || {};
  const entries: AnyRec[] = form.goodsEntries || fd.goodsEntries || fd.goods || form.goods || rec.goods || [];
  // Saved trusted translations of the record (record_translations): the size and brand of each line print in the document
  // language when one exists, instead of a word-by-word transliteration ("10-15 BROKEN" read as "بروکین").
  const itemMaps: AnyRec = (rec.translations && typeof rec.translations === "object" ? rec.translations : null)
    ?? (fd.translations && typeof fd.translations === "object" ? fd.translations : {});
  const itemInLang = (field: string, value: string | undefined | null) => {
    const map = itemMaps[field];
    const t = value && opts.lang && opts.lang !== "en" && map && typeof map === "object" ? String(map[opts.lang] ?? "").trim() : "";
    return t || value || undefined;
  };
  const goods = goodsFrom(entries).map((g, i) => ({ ...g, size: itemInLang(`items.${i}.size`, g.size), brand: itemInLang(`items.${i}.brand`, g.brand) }));
  // A local sale (saleSource local, not marked as an export) is domestic: a received or loading country on its form does not make it an export.
  const isLocalSaleForm = kind === "sales"
    && String(pick(form, "saleSource") || "").toLowerCase() === "local"
    && String(pick(form, "saleMode") || "").toLowerCase() !== "export";
  const scope: TradeScope = isLocalSaleForm ? "local" : inferScope(form, rec);

  // A sale's document currency is the currency it was booked in (original_currency_code, the wizard's sales currency).
  // currency_code on a sales row is the country's currency, so it is only the fallback.
  const currency = kind === "sales"
    ? pick(rec, "original_currency_code") || pick(form, "currencyType", "salesCurrency", "currencyCode") || pick(rec, "currency_code", "currency") || "USD"
    : pick(rec, "currency_code", "currency") || pick(form, "purchaseCurrency", "currencyCode", "currencyType", "currency") || "USD";
  const exchangeRate = n(pick(rec, "exchange_rate")) ?? n(pick(form, "exchangeRate")) ?? undefined;
  const functionalCurrency = pick(form, "secondaryCurrency", "localCurrency", "functionalCurrency", "paymentCurrency") || pick(rec, "local_currency");

  const supplier = pick(form, "supplierName", "supplier_name") || rec.companies?.name || pick(rec, "supplier_name");
  const customer = pick(form, "customerName", "customer_name", "buyerName") || pick(rec, "customer_name");
  const isSales = kind === "sales";
  const accounts = isSales ? null : billAccounts("purchase_order", rec);
  const sellerCompany = companyField(form.salesCompanyName);
  const seller: TradeParty = accounts ? {
    name: sellerCompany || accounts.credit.name || undefined,
    accountCode: accounts.credit.code || undefined,
    accountName: accounts.credit.name || undefined,
    address: sellerCompany ? companyField(form.salesCompanyAddress) : undefined,
    phone: sellerCompany ? companyField(form.salesCompanyPhone) : undefined,
    email: sellerCompany ? companyField(form.salesCompanyEmail) : undefined,
    taxId: sellerCompany ? companyField(form.salesCompanyTaxId || form.salesCompanyTrn) : undefined,
  } : {
    // A sale is issued by the selling company chosen on the booking; branding is the fallback.
    name: (isSales ? (pick(form, "salesCompanyName") || companyNameOrNull(opts.branding)) : supplier) || undefined,
    accountCode: isSales ? pick(form, "salesAccountNo") : (pick(form, "purchaseAccountNo") || pick(rec, "purchase_account_number")),
    accountName: isSales ? pick(form, "salesAccountName") : (pick(form, "purchaseAccountName") || supplier),
    address: isSales ? opts.branding.address : pick(form, "supplierAddress"),
    phone: isSales ? opts.branding.phone : pick(form, "supplierMobile", "supplierContact", "purchaseContact"),
    email: isSales ? opts.branding.email : pick(form, "supplierEmail"),
    taxId: isSales ? opts.branding.taxNumber : pick(form, "supplierTaxId", "supplierTrn"),
    country: isSales ? opts.branding.countryName : pick(form, "loadingCountry", "supplierCountry"),
  };
  const buyerCompany = companyField(form.purchaseCompanyName);
  const buyerBranding = buyerCompany && buyerCompany !== companyNameOrNull(opts.branding) ? null : opts.branding;
  const invoiceBuyer = opts.salesInvoiceBuyer;
  const buyer: TradeParty = accounts ? {
    name: companyField(form.purchaseCompanyName) || companyNameOrNull(opts.branding) || accounts.debit.name || undefined,
    accountCode: accounts.debit.code || undefined,
    accountName: accounts.debit.name || undefined,
    address: companyField(form.purchaseCompanyAddress) || buyerBranding?.address,
    phone: companyField(form.purchaseCompanyPhone) || buyerBranding?.phone,
    email: companyField(form.purchaseCompanyEmail) || buyerBranding?.email,
    taxId: companyField(form.purchaseCompanyTaxId || form.purchaseCompanyTrn) || buyerBranding?.taxNumber,
    country: opts.branding.countryName,
  } : {
    name: companyField(form.customerCompanyName) && companyField(form.customerCompanyName) !== companyField(form.customerAccountName)
      ? companyField(form.customerCompanyName) : invoiceBuyer?.name || companyField(form.customerCompanyName) || customer,
    accountCode: companyField(form.customerAccountNo || form.customerAccountCode) || invoiceBuyer?.accountCode || companyField(rec.account_number),
    accountName: companyField(form.customerAccountName) || invoiceBuyer?.accountName || customer,
    accountNumber: invoiceBuyer?.accountNumber,
    address: cleanPrintAddress(companyField(form.customerCompanyAddress || form.customerAddress) || invoiceBuyer?.address),
    phone: companyField(form.customerCompanyPhone || form.customerAccountPhone || form.customerAccountMobile || form.customerContact || form.customerMobile) || invoiceBuyer?.phone,
    email: companyField(form.customerCompanyEmail || form.customerAccountEmail || form.customerEmail) || invoiceBuyer?.email,
    taxId: companyField(form.customerGstTrn || form.customerTrn || form.customerTaxId) || invoiceBuyer?.taxId,
    registrationNumber: companyField(form.customerLicenseNo) || invoiceBuyer?.registrationNumber,
    country: pick(form, "customerCountry", "receivedCountry"),
  };

  const totalNet = goods.reduce((s, g) => s + (Number(g.netWeight) || 0), 0);
  const totalGross = goods.reduce((s, g) => s + (Number(g.grossWeight) || 0), 0);
  const totalQty = goods.reduce((s, g) => s + (Number(g.quantity) || 0), 0);
  const totalPkg = goods.reduce((s, g) => s + (Number(g.packages) || 0), 0);
  const subTotal = goods.reduce((s, g) => s + (Number(g.amount) || 0), 0);
  // The grand total is the sum of the lines in the document currency when the lines carry one; the stored
  // order_total can be in the local currency, so it is only used when there are no lines to add up.
  // With no priced lines, the document total is the stored document-currency amount (total_goods_original). order_total is the
  // local-currency equivalent (original x rate), so it is converted back with the record's own rate, never printed as is.
  const storedOriginal = n(pick(rec, "total_goods_original"));
  const storedLocal = n(pick(rec, "order_total"));
  const fromLocal = storedLocal !== undefined && exchangeRate && exchangeRate > 0 ? Number((storedLocal / exchangeRate).toFixed(2)) : storedLocal;
  const grand = goods.length && subTotal > 0 ? subTotal : ((storedOriginal && storedOriginal > 0 ? storedOriginal : undefined) ?? fromLocal ?? n(pick(form, "orderTotal", "grandTotal")) ?? subTotal);
  const advance = n(pick(rec, "advance_paid")) ?? n(pick(form, "advanceAmount"));

  // Report texts print in the document language when an approved 5-language record translation exists (owner, 31-Dec-2026:
  // a report must read A-to-Z in the chosen language); otherwise the saved text.
  const translationMaps: AnyRec = (rec.translations && typeof rec.translations === "object" ? rec.translations : null)
    ?? (fd.translations && typeof fd.translations === "object" ? fd.translations : {});
  const inLang = (translationField: string, value: string) => {
    const map = translationMaps[translationField];
    const t = opts.lang && opts.lang !== "en" && map && typeof map === "object" ? String(map[opts.lang] ?? "").trim() : "";
    return t || value;
  };
  const saved = (key: string) => String(pick(form, key) || "").trim();
  // a Local Sale keeps its four reports in form_data.reports (delivery / payment / goods / bill)
  const localReports: AnyRec = fd.reports && typeof fd.reports === "object" && !Array.isArray(fd.reports) ? fd.reports : {};
  const local = (key: string) => String(localReports[key] ?? "").trim();
  const bookingReports = String(pick(form, "showRemarksOnA4") ?? "") === "false" ? null : {
    loading: inLang("loading_report", saved("loadingReport") || local("delivery")),
    quantity: inLang("quantity_report", saved("quantityReport") || local("goods")),
    payment: inLang("payment_report", saved("paymentReport") || local("payment")),
    final: (local("bill") ? [inLang("final_report", local("bill"))] : [saved("orderReportRemarks"), inLang("remarks", saved("remarks"))]).filter(Boolean).join("\n"),
  };

  const transport = scope === "international" ? {
    mode: pick(form, "shipRoute", "shippingMode", "transportMode"),
    vessel: pick(form, "vesselName", "vessel"),
    portOfLoading: pick(form, "loadingPort", "loadingBorder", "airportName"),
    loadingCountry: pick(form, "loadingCountry"),
    portOfDischarge: pick(form, "receivedPort", "receivingPort", "receivedBorder", "exitPort"),
    dischargeCountry: pick(form, "receivedCountry"),
    shippingLine: pick(form, "shippingLineName", "shippingLine"),
    blNumber: pick(form, "blNumber", "bl_number"),
    containers: String(pick(form, "containerNumbers", "container_numbers") || "").split(/[,\s]+/).filter(Boolean),
    containerSize: pick(form, "containerSize"),
    marks: pick(form, "shippingMarks", "marks"),
    etd: pick(form, "loadingDate", "etd"),
    eta: pick(form, "receivedDate", "eta"),
  } : null;

  const missing: string[] = [];
  if (!buyer.name) missing.push("Buyer");
  if (!(opts.overrides?.seller?.name || seller.name)) missing.push("Seller");
  if (goods.length === 0) missing.push("Goods lines");
  if (!isShippingDocType(opts.docType) && !grand) missing.push("Total amount");

  const refs = {
    contract: pick(rec, "purchase_contract_no", "sales_contract_no") || pick(form, "purchaseContractNo", "salesContractNo", "contractNo"),
    po: pick(rec, "purchase_order_no") || pick(form, "purchaseOrderNo"),
    so: pick(rec, "sales_order_no") || pick(form, "salesOrderNo"),
    invoice: pick(form, "billNo", "invoiceNo", "manualBillNumber", "manualReferenceNumber"),
    quotation: pick(form, "quotationNo", "quotationNumber"),
    booking: pick(rec, "purchaseBookingOrderNumber") || pick(form, "bookingReference"),
  };

  return {
    docType: opts.docType,
    txnKind: kind,
    // A local sale (sold from local purchase stock) uses the local tax layout; every other document keeps the standard layout.
    layout: kind === "sales" && (String(pick(form, "saleSource") || "").toLowerCase() === "local" || Boolean(rec.purchase_order_id))
      ? "uae_tax" : "standard",
    tradeScope: scope,
    lang: opts.lang,
    branding: opts.branding,
    docNo: `${docNoPrefix(opts.docType)}-${refs.invoice || refs.contract || refs.po || refs.so || rec.id?.slice(0, 8) || "NEW"}`,
    docDate: pick(form, "purchaseDate", "orderDate", "bookingDate", "invoiceDate") || pick(rec, "created_at") || new Date().toISOString(),
    referenceNos: refs,
    seller: { ...seller, ...(opts.overrides?.seller || {}) },
    buyer: { ...buyer, ...(opts.overrides?.buyer || {}) },
    notifyParty: opts.overrides?.notifyParty ?? null,
    delivery: {
      incoterms: pick(form, "incoterms", "deliveryTerms"),
      deliveryTerms: pick(form, "deliveryTerms"),
      paymentTerms: (kind === "sales" ? buildSalesPaymentTerms(form, opts.lang) : undefined) ?? pick(form, "paymentDaysAndMethodDetails", "paymentTerms", "paymentType"),
      ...(opts.overrides?.delivery || {}),
    },
    transport,
    bookingReports,
    goods,
    currency,
    exchangeRate,
    exchangeRateDivides: ["/", "÷"].includes(String(pick(entries?.[0] || {}, "op") || pick(form, "operator", "exchangeRateOperator") || pick(rec, "operator") || "").trim()),
    functionalCurrency,
    totals: {
      totalPackages: totalPkg || undefined,
      totalQuantity: totalQty || undefined,
      totalNetWeight: totalNet || undefined,
      totalGrossWeight: totalGross || undefined,
      subTotal: subTotal || undefined,
      grandTotal: grand || undefined,
      advanceAmount: advance || undefined,
      balanceAmount: grand != null && advance != null ? grand - advance : undefined,
    },
    bank: opts.bank ?? null,
    validity: opts.overrides?.validity ?? null,
    notes: opts.overrides?.notes ?? (pick(form, "remarks") ? inLang("remarks", String(pick(form, "remarks"))) : pick(form, "orderReportRemarks", "purchaseInvoiceRemarks")),
    signatureName: opts.overrides?.signatureName ?? null,
    missingFields: missing,
    orientation: opts.orientation,
    autoPrint: opts.autoPrint,
  };
}

/** The tax words of the bill's country: the issuing branch's country (branding), else the record's own country name. */
function taxTermsFor(rec: AnyRec, opts: MapOptions, billTaxType?: unknown): TradeDocumentInput["taxTerms"] {
  const fd = rec.form_data || rec.formData || {};
  const form: AnyRec = fd.form || fd || {};
  return countryTaxTerms({
    iso2: (opts.branding.raw as any)?.countryIso2 ?? (opts.branding.raw as any)?.iso2 ?? null,
    countryName: opts.branding.countryName || pick(form, "branchCountry") || pick(rec, "country_name", "countryName") || null,
    configuredTaxName: (billTaxType as string) || opts.configuredTaxName || null,
  });
}

export function purchaseOrderToTradeInput(rec: AnyRec, opts: MapOptions): TradeDocumentInput {
  return { ...baseFromForm(rec, "purchase", opts), taxTerms: taxTermsFor(rec, opts) };
}

export function salesOrderToTradeInput(rec: AnyRec, opts: MapOptions): TradeDocumentInput {
  return { ...baseFromForm(rec, "sales", opts), taxTerms: taxTermsFor(rec, opts) };
}

/** `line_items` (jsonb) holds the goods lines of a Local Purchase. Some rows have none, and a string is parsed. */
function localPurchaseLines(rec: AnyRec): AnyRec[] {
  let raw: unknown = rec.line_items;
  if (typeof raw === "string") {
    try { raw = JSON.parse(raw); } catch { raw = null; }
  }
  return Array.isArray(raw) ? raw.filter((x): x is AnyRec => !!x && typeof x === "object") : [];
}

/** Text the record actually carries. The "-" placeholder stored for an empty size or brand is not printed. */
const realText = (v: any): string | undefined => {
  const s = v === undefined || v === null ? "" : String(v).trim();
  return s && s !== "-" ? s : undefined;
};

/** One printed row for one saved line. Quantities and amounts are that line's own values. */
function localPurchaseLineToItem(rec: AnyRec, x: AnyRec): TradeLineItem {
  const count = n(x.quantityCount) ?? n(x.numbers);
  const amount = n(x.finalCost) ?? n(x.amount) ?? n(x.purchaseCost);
  const unit = realText(x.quantityName) ?? realText(rec.quantity_name);
  return {
    description: realText(x.goodsName) ?? realText(rec.goods_name),
    brand: realText(x.brand),
    size: realText(x.size),
    packing: count !== undefined && unit ? `${count} ${unit}` : undefined,
    packages: count,
    quantity: count,
    unit,
    // Derived from this line's own amount and count, so it matches the printed unit. Nothing is stored for it.
    unitPrice: amount !== undefined && count ? Number((amount / count).toFixed(4)) : undefined,
    netWeight: n(x.netWeight),
    grossWeight: n(x.totalGrossWeight),
    amount,
  };
}

/** Local Purchase (`local_purchases` table) — one printed row per saved goods line; no shipping. */
export function localPurchaseToTradeInput(rec: AnyRec, opts: MapOptions): TradeDocumentInput {
  const qty = n(rec.numbers) ?? n(rec.quantity_kgs);
  const li: TradeLineItem = {
    description: rec.goods_name,
    hsCode: rec.chassis_code,
    brand: rec.brand,
    size: rec.size,
    packing: rec.quantity_name && rec.quantity_kgs ? `${rec.numbers || ""} ${rec.quantity_name}` : undefined,
    packages: n(rec.numbers),
    quantity: qty,
    unit: rec.quantity_name,
    unitPrice: n(rec.purchase_rate),
    netWeight: n(rec.net_weight),
    grossWeight: n(rec.total_gross_weight),
    amount: n(rec.final_cost) ?? n(rec.purchase_cost),
  };
  const grand = n(rec.final_cost) ?? n(rec.purchase_cost) ?? (li.amount || 0);
  const lines = localPurchaseLines(rec);
  const goods: TradeLineItem[] = lines.length ? lines.map((x) => localPurchaseLineToItem(rec, x)) : [li];
  const lineSum = goods.reduce((sum, g) => sum + (g.amount ?? 0), 0);
  // The supplier is the bill's Cr party (sales / supplier account) — by name. Ledger codes are not printed on the invoice
  // (the View shows both accounts with their codes above the document); the buyer is our company (branding).
  const sellerName = realText(rec.sales_account_name) || realText(rec._crName) || realText(rec.supplier_name) || undefined;

  return {
    docType: opts.docType,
    txnKind: "purchase",
    tradeScope: "local",
    lang: opts.lang,
    branding: opts.branding,
    // the bill's own number, by the one Local Purchase numbering rule (system journal serial, never the typed contract ref)
    docNo: `${docNoPrefix(opts.docType)}-${rec.id || rec.journal_serial_no || rec.manual_bill_no ? localPurchaseBillNo(rec) : "LP-NEW"}`,
    docDate: rec.created_at || new Date().toISOString(),
    // The ledger code (purchase_account_no, e.g. 1002) is not an invoice number. The bill number is manual_bill_no.
    referenceNos: { invoice: realText(rec.manual_bill_no), contract: rec.chassis_code },
    seller: { name: sellerName, ...(opts.overrides?.seller || {}) },
    buyer: { name: companyNameOrNull(opts.branding) || undefined, address: opts.branding.address, taxId: opts.branding.taxNumber, ...(opts.overrides?.buyer || {}) },
    notifyParty: null,
    delivery: { ...(opts.overrides?.delivery || {}) },
    transport: null,
    goods,
    currency: rec.purchase_currency || "USD",
    exchangeRate: n(rec.exchange_rate),
    functionalCurrency: rec.local_currency,
    totals: {
      totalQuantity: qty || undefined,
      totalNetWeight: n(rec.net_weight) || undefined,
      totalGrossWeight: n(rec.total_gross_weight) || undefined,
      subTotal: (lines.length ? lineSum : li.amount) || undefined,
      grandTotal: grand || undefined,
    },
    bank: opts.bank ?? null,
    validity: opts.overrides?.validity ?? null,
    notes: opts.overrides?.notes ?? null,
    signatureName: opts.overrides?.signatureName ?? null,
    // a Local Purchase bill names its own tax type (e.g. "VAT"); that wins over the country's default word
    taxTerms: taxTermsFor(rec, opts, rec.tax_type || rec.taxType),
    missingFields: [
      ...(rec.supplier_name || opts.overrides?.seller?.name ? [] : ["Supplier"]),
      ...(companyNameOrNull(opts.branding) ? [] : ["Buyer (company name not set in company profile)"]),
      ...(lines.length || rec.goods_name ? [] : ["Goods"]),
    ],
    orientation: opts.orientation,
    autoPrint: opts.autoPrint,
  };
}
