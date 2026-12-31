import type { DocumentBranding } from "@/lib/reports/resolve-document-branding";
import type { SupportedLanguage } from "@/lib/i18n/languages";

export type TradeDocType =
  | "commercial_invoice"
  | "export_invoice"
  | "packing_list"
  | "proforma_invoice"
  | "contract"
  // 2026-11 additions: Purchase / Sales / Tax invoices. Share the shared builder so every template renders them automatically.
  | "purchase_invoice"
  | "sales_invoice"
  | "tax_invoice"
  | "purchase_order"
  // 2026-12 loading documents (owner, 08-Dec-2026): printed per loading from every loading screen; no prices.
  | "bl_receipt"
  | "air_waybill"
  | "truck_receipt"
  | "bilty"
  | "freight_bilty"
  | "loading_slip";
export type TradeTxnKind = "purchase" | "sales";
export type TradeScope = "international" | "local";

export type TradeParty = {
  name?: string | null;
  accountCode?: string | null;
  accountName?: string | null;
  accountNumber?: string | null;
  registrationNumber?: string | null;
  address?: string | null;
  phone?: string | null;
  email?: string | null;
  taxId?: string | null;
  country?: string | null;
  /** chosen or typed for this print in place of the bill's own party: our own address never fills its gaps */
  other?: boolean;
};

export type TradeLineItem = {
  description?: string | null;
  hsCode?: string | null;
  /** country of origin of the goods, only when the line carries it */
  origin?: string | null;
  brand?: string | null;
  size?: string | null;
  packing?: string | null;
  packages?: number | null;
  quantity?: number | null;
  unit?: string | null;
  unitPrice?: number | null;
  netWeight?: number | null;
  grossWeight?: number | null;
  amount?: number | null;
  /** the line value in the local currency, exactly as the bill stores it */
  localAmount?: number | null;
  /** weight the price is quoted per, e.g. 40 for a per-40-KG price */
  divideWeight?: number | null;
  /** optional — only populated when present on the source line; never fabricated */
  discount?: number | null;
  taxAmount?: number | null;
};

export type BeneficiaryBank = {
  bankName?: string | null;
  branchName?: string | null;
  accountTitle?: string | null;
  accountNumber?: string | null;
  iban?: string | null;
  swift?: string | null;
  currency?: string | null;
  /** beneficiary (account holder) address */
  address?: string | null;
  /** address of the bank branch that holds the account (printed as BENEFICIARY BANK ADDRESS) */
  bankAddress?: string | null;
};

export type TradeTransport = {
  mode?: string | null;
  vessel?: string | null;
  voyage?: string | null;
  portOfLoading?: string | null;
  loadingCountry?: string | null;
  portOfDischarge?: string | null;
  dischargeCountry?: string | null;
  placeOfDelivery?: string | null;
  finalDestination?: string | null;
  shippingLine?: string | null;
  blNumber?: string | null;
  containers?: string[] | null;
  containerSize?: string | null;
  marks?: string | null;
  etd?: string | null;
  eta?: string | null;
};

export type TradeDocumentInput = {
  docType: TradeDocType;
  txnKind: TradeTxnKind;
  tradeScope: TradeScope;
  lang: SupportedLanguage;
  branding: DocumentBranding;

  /** the heading this print carries (document-names.ts); left out = the document type's own heading */
  nameId?: string | null;
  /** a heading written by the user for this print only */
  customTitle?: string | null;
  /** set on a saved copy: what the user called it */
  copyName?: string | null;

  docNo: string;
  docDate?: string | null;
  referenceNos?: {
    contract?: string | null;
    po?: string | null;
    so?: string | null;
    invoice?: string | null;
    quotation?: string | null;
    booking?: string | null;
  };

  /** seller / shipper (the party issuing goods) */
  seller: TradeParty;
  /** buyer / consignee */
  buyer: TradeParty;
  notifyParty?: TradeParty | null;

  delivery?: {
    incoterms?: string | null;
    paymentTerms?: string | null;
    deliveryTerms?: string | null;
  };

  transport?: TradeTransport | null;
  /** the report remarks saved on the booking, printed with the contract */
  bookingReports?: { loading?: string; quantity?: string; payment?: string; final?: string } | null;

  goods: TradeLineItem[];

  currency: string;
  /** frozen historical rate from the source record — never invented here */
  exchangeRate?: number | null;
  /** true when the bill converts to the local currency by dividing by the rate */
  exchangeRateDivides?: boolean;
  functionalCurrency?: string | null;

  totals?: {
    totalPackages?: number | null;
    totalQuantity?: number | null;
    totalNetWeight?: number | null;
    totalGrossWeight?: number | null;
    subTotal?: number | null;
    taxAmount?: number | null;
    freight?: number | null;
    insurance?: number | null;
    grandTotal?: number | null;
    advanceAmount?: number | null;
    balanceAmount?: number | null;
  };

  bank?: BeneficiaryBank | null;

  validity?: string | null;
  notes?: string | null;
  /** the truck of this loading, printed on the bilties */
  truck?: { number?: string | null; driver?: string | null; phone?: string | null; company?: string | null } | null;
  /** lines the user added to the details box for this print */
  extraLines?: Array<{ label: string; value: string }>;
  signatureName?: string | null;
  /** Public invoice link encoded as the document's QR code (set when the document is printed). */
  publicUrl?: string | null;
  /** the tax and tax-registration words of the bill's country ("VAT" / "TRN", "Sales Tax" / "NTN / STRN", "GST" / "GSTIN") */
  taxTerms?: { taxLabel: string; taxIdLabel: string } | null;

  /** critical fields the source record was missing — surfaced to the user, not faked */
  missingFields?: string[];

  orientation?: "portrait" | "landscape";
  /** How the booking reports are laid out on their extra sheet (print window choice). "none" leaves them out. */
  reportsLayout?: "stacked" | "columns" | "grid" | "timeline" | "none";
  /**
   * Presentation only. "uae_tax" is the local-sales tax layout (proforma / tax invoice with VAT columns and a
   * tax summary). It is set from the source record (a local sale), never guessed from the amounts.
   */
  layout?: "standard" | "uae_tax";
  autoPrint?: boolean;
};
