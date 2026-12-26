import type { PrintColumn, PrintFamily, PrintLang, PrintOrientation } from "./types";
import { printName, printWord, type PrintWordKey } from "@/lib/i18n/print-documents";

export const PRINT_CATEGORIES = ["sales", "purchase", "shipping", "accounts", "stock", "letters", "staff", "labels"] as const;
export type PrintCategory = (typeof PRINT_CATEGORIES)[number];

type ColumnKey = PrintWordKey;
const NUMERIC = new Set<ColumnKey>(["qty", "price", "amount", "cartons", "net_weight", "gross_weight", "volume", "ordered", "received", "difference", "debit", "credit", "balance", "opening", "closing", "stock_in", "stock_out", "earnings", "deductions"]);
const WIDTH: Partial<Record<ColumnKey, number>> = { sn: 7, description: 30, goods: 24, date: 11, code: 11 };

const C = {
  goods: ["sn", "description", "qty", "unit", "price", "amount"],
  customs: ["sn", "description", "hs_code", "origin", "qty", "price", "amount"],
  packing: ["sn", "description", "cartons", "qty", "net_weight", "gross_weight", "volume"],
  delivery: ["sn", "description", "lot", "qty", "unit", "remarks"],
  receiving: ["sn", "description", "ordered", "received", "difference", "remarks"],
  cargo: ["container", "seal", "description", "cartons", "gross_weight", "volume"],
  ledger: ["date", "reference", "description", "debit", "credit", "balance"],
  trial: ["code", "account", "opening", "debit", "credit", "closing"],
  stock: ["code", "goods", "lot", "opening", "stock_in", "stock_out", "balance"],
  loading: ["sn", "date", "truck", "driver", "container", "goods", "qty", "gross_weight", "destination", "status"],
  register: ["sn", "date", "number", "customer", "goods", "qty", "amount", "paid", "balance", "status"],
  payslip: ["description", "earnings", "deductions"],
  attendance: ["sn", "date", "employee", "department", "check_in", "check_out", "status"],
  employees: ["sn", "employee", "designation", "department", "nationality", "joining_date", "status"],
  till: ["description", "qty", "amount"],
  none: [],
} as const satisfies Record<string, readonly ColumnKey[]>;

export type PrintDocumentKind = {
  id: string;
  category: PrintCategory;
  family: PrintFamily;
  paper: string;
  orientation: PrintOrientation;
  columns: readonly ColumnKey[];
  parties: readonly PrintWordKey[];
  fields: readonly PrintWordKey[];
  signatures: readonly PrintWordKey[];
  design?: string;
  /**
   * A document the ERP itself makes from a real record (not a sample written here). Its look is the form design kept under this
   * key — the same one the record's own Print button and screen read — so a design saved for it here is the design it prints in.
   */
  formKey?: string;
};

/** The purchase bill shown and printed by the Purchase Booking "Transfer payment" window (and its full-bill view). */
export const PURCHASE_BILL_FORM_KEY = "purchase|bill-with-payments";
export const PURCHASE_TRANSFER_BILL_KIND = "purchase-booking-transfer-bill";
/** The bill payment screen's own prints (Advance / Remaining / Credit, Purchase and Sales): A4 landscape statement, A4 portrait entry voucher. */
export const BILL_PAYMENT_STATEMENT_KIND = "bill-payment-statement";
export const BILL_PAYMENT_VOUCHER_KIND = "bill-payment-entry-voucher";
/** Purchase Loading Booking (one bill): A4 portrait Loading advice for a loading entry, and the Container loading slip for one container. */
export const LOADING_ADVICE_KIND = "purchase-loading-advice";
export const CONTAINER_LOADING_SLIP_KIND = "purchase-container-loading-slip";

/** The customer order of the clearing agent, printed from its live report, review and details screens. */
export const CUSTOMER_ORDER_KIND = "customer-order";
export const CUSTOMER_ORDER_FORM_KEY = "shipping|customer-order";

type Extra = Partial<Pick<PrintDocumentKind, "paper" | "orientation" | "parties" | "fields" | "signatures" | "design" | "formKey">>;
const kind = (category: PrintCategory, family: PrintFamily, id: string, columns: keyof typeof C = "none", extra: Extra = {}): PrintDocumentKind => ({
  id, category, family, columns: C[columns], paper: "a4", orientation: "portrait", parties: [], fields: [], signatures: ["authorised"], ...extra,
});

const SHIP = ["vessel", "port_loading", "port_discharge", "origin"] as const;
const THREE = ["prepared_by", "checked_by", "approved_by"] as const;

export const PRINT_DOCUMENTS: readonly PrintDocumentKind[] = [
  // Sales
  kind("sales", "trade", "tax-invoice", "goods", { parties: ["customer"], fields: ["due_date", "reference", "payment_method"] }),
  kind("sales", "trade", "sales-invoice", "goods", { parties: ["customer"], fields: ["due_date", "reference"] }),
  kind("sales", "trade", "commercial-invoice", "customs", { parties: ["shipper", "consignee"], fields: [...SHIP, "incoterm"] }),
  kind("sales", "trade", "proforma-invoice", "goods", { parties: ["customer"], fields: ["valid_until", "incoterm"] }),
  kind("sales", "trade", "quotation", "goods", { parties: ["customer"], fields: ["valid_until", "reference"] }),
  kind("sales", "trade", "sales-order", "goods", { parties: ["customer"], fields: ["reference", "destination"] }),
  kind("sales", "trade", "credit-note", "goods", { parties: ["customer"], fields: ["reference"] }),
  kind("sales", "trade", "sales-return", "goods", { parties: ["customer"], fields: ["reference"] }),
  kind("sales", "report", "sales-register", "register", { orientation: "landscape", fields: ["period"], signatures: THREE }),
  // Purchase
  kind("purchase", "trade", "purchase-order", "goods", { parties: ["supplier"], fields: ["reference", "incoterm", "destination"], signatures: ["prepared_by", "approved_by"] }),
  kind("purchase", "trade", "purchase-bill", "goods", { parties: ["supplier"], fields: ["due_date", "reference"] }),
  kind("purchase", "trade", "request-for-quotation", "delivery", { parties: ["supplier"], fields: ["valid_until"] }),
  kind("purchase", "trade", "goods-received-note", "receiving", { parties: ["supplier"], fields: ["reference", "truck"], signatures: ["received_by", "checked_by"] }),
  kind("purchase", "trade", "debit-note", "goods", { parties: ["supplier"], fields: ["reference"] }),
  kind("purchase", "trade", PURCHASE_TRANSFER_BILL_KIND, "none", { formKey: PURCHASE_BILL_FORM_KEY, signatures: ["prepared_by", "approved_by"] }),
  kind("purchase", "report", BILL_PAYMENT_STATEMENT_KIND, "ledger", { orientation: "landscape", signatures: THREE }),
  kind("shipping", "trade", CUSTOMER_ORDER_KIND, "cargo", { formKey: CUSTOMER_ORDER_FORM_KEY, parties: ["customer"], fields: ["reference", "destination"], signatures: THREE }),
  kind("shipping", "trade", LOADING_ADVICE_KIND, "cargo", { parties: ["shipper", "consignee", "notify"], fields: [...SHIP], signatures: THREE }),
  kind("shipping", "trade", CONTAINER_LOADING_SLIP_KIND, "cargo", { parties: ["shipper", "consignee", "notify"], fields: [...SHIP], signatures: THREE }),
  kind("accounts", "voucher", BILL_PAYMENT_VOUCHER_KIND, "none", { parties: ["paid_to"], fields: ["payment_method", "purpose"], signatures: ["prepared_by", "received_by", "approved_by"] }),
  kind("purchase", "report", "purchase-register", "register", { orientation: "landscape", fields: ["period"], signatures: THREE }),
  // Shipping
  kind("shipping", "trade", "packing-list", "packing", { parties: ["shipper", "consignee"], fields: [...SHIP] }),
  kind("shipping", "trade", "delivery-note", "delivery", { parties: ["customer"], fields: ["truck", "driver", "destination"], signatures: ["prepared_by", "received_by"] }),
  kind("shipping", "trade", "bill-of-lading-draft", "cargo", { parties: ["shipper", "consignee", "notify"], fields: [...SHIP], design: "boxed" }),
  kind("shipping", "trade", "truck-waybill", "cargo", { parties: ["shipper", "consignee"], fields: ["truck", "driver", "destination"], design: "boxed" }),
  kind("shipping", "trade", "cargo-manifest", "cargo", { orientation: "landscape", fields: [...SHIP] }),
  kind("shipping", "trade", "certificate-of-origin", "customs", { parties: ["shipper", "consignee"], fields: [...SHIP], design: "boxed" }),
  kind("shipping", "report", "loading-report", "loading", { orientation: "landscape", fields: ["period"], signatures: THREE }),
  kind("shipping", "form", "gate-pass", "delivery", { paper: "a5", orientation: "landscape", fields: ["truck", "driver", "destination", "reference"], signatures: ["prepared_by", "approved_by"] }),
  // Accounts
  kind("accounts", "voucher", "receipt-voucher", "none", { paper: "a5", orientation: "landscape", parties: ["received_from"], fields: ["payment_method", "purpose"], signatures: ["prepared_by", "received_by"] }),
  kind("accounts", "voucher", "payment-voucher", "none", { paper: "a5", orientation: "landscape", parties: ["paid_to"], fields: ["payment_method", "purpose"], signatures: ["prepared_by", "approved_by", "received_by"] }),
  kind("accounts", "report", "journal-voucher", "trial", { fields: ["reference"], signatures: THREE }),
  kind("accounts", "report", "account-ledger", "ledger", { fields: ["account", "period"] }),
  kind("accounts", "report", "cash-book", "ledger", { orientation: "landscape", fields: ["period"], signatures: THREE }),
  kind("accounts", "report", "trial-balance", "trial", { fields: ["period"], signatures: THREE }),
  kind("accounts", "letter", "payment-reminder", "none", { parties: ["to"] }),
  // Stock
  kind("stock", "report", "stock-register", "stock", { orientation: "landscape", fields: ["period"], signatures: THREE }),
  kind("stock", "trade", "stock-transfer", "delivery", { parties: ["from", "to"], fields: ["truck", "reference"], signatures: ["prepared_by", "received_by"] }),
  kind("stock", "report", "stock-count", "receiving", { fields: ["period"], signatures: ["prepared_by", "checked_by"] }),
  // Letters and contracts
  kind("letters", "letter", "business-letter", "none", { parties: ["to"] }),
  kind("letters", "letter", "supply-contract", "none", { parties: ["first_party", "second_party"], signatures: ["first_party", "second_party", "witness"], design: "classic" }),
  kind("letters", "letter", "agreement", "none", { parties: ["first_party", "second_party"], signatures: ["first_party", "second_party", "witness"], design: "classic" }),
  kind("letters", "letter", "power-of-attorney", "none", { parties: ["first_party", "second_party"], signatures: ["first_party", "witness"], design: "elegant" }),
  kind("letters", "letter", "no-objection", "none", { parties: ["to"] }),
  kind("letters", "certificate", "appreciation", "none", { orientation: "landscape", design: "elegant" }),
  // Staff
  kind("staff", "form", "payslip", "payslip", { paper: "a5", orientation: "landscape", fields: ["employee", "designation", "department", "period"], signatures: ["prepared_by", "received_by"] }),
  kind("staff", "letter", "offer-letter", "none", { parties: ["to"], signatures: ["authorised", "employee"] }),
  kind("staff", "letter", "salary-certificate", "none", { parties: ["to"] }),
  kind("staff", "letter", "experience-certificate", "none"),
  kind("staff", "form", "leave-form", "none", { fields: ["employee", "designation", "department", "from", "to", "purpose", "phone", "remarks"], signatures: ["employee", "approved_by"], design: "boxed" }),
  kind("staff", "report", "attendance", "attendance", { fields: ["period"], signatures: THREE }),
  kind("staff", "report", "employee-list", "employees", { orientation: "landscape" }),
  // Labels, cards, receipts
  kind("labels", "label", "product-label", "none", { fields: ["goods", "lot", "net_weight"], signatures: [] }),
  kind("labels", "label", "carton-label", "none", { paper: "label-100x150", fields: ["goods", "lot", "cartons", "gross_weight", "origin"], signatures: [] }),
  kind("labels", "label", "shipping-label", "none", { paper: "label-100x150", parties: ["from", "to"], fields: ["reference", "gross_weight"], signatures: [] }),
  kind("labels", "receipt", "till-receipt", "till", { paper: "roll-80", signatures: [], fields: ["payment_method"] }),
  kind("labels", "card", "employee-card", "none", { paper: "card", fields: ["name", "designation", "id_number"], signatures: [], design: "black-gold" }),
  kind("labels", "card", "business-card", "none", { paper: "card", orientation: "landscape", fields: ["name", "designation", "phone"], signatures: [], design: "black-gold" }),
  kind("labels", "label", "envelope", "none", { paper: "dl", orientation: "landscape", parties: ["from", "to"], signatures: [], design: "minimal" }),
];

export function findDocumentKind(id: string): PrintDocumentKind {
  return PRINT_DOCUMENTS.find((d) => d.id === id) ?? PRINT_DOCUMENTS[0];
}

export const documentTitle = (k: PrintDocumentKind, lang: PrintLang) => printName("t", k.id, lang);

export function columnsFor(k: PrintDocumentKind, lang: PrintLang): PrintColumn[] {
  return k.columns.map((key) => ({ key, label: printWord(key, lang), align: key === "sn" ? "center" : NUMERIC.has(key) ? "end" : "start", width: WIDTH[key] ?? 12 }));
}
