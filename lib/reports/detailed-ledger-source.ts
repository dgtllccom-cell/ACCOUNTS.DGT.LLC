import type { ErpSession } from "@/lib/auth/session";
import { storedRoleScopeLevel } from "@/lib/permissions/enterprise-roles";
import { isLocalSalesFormData } from "@/lib/sales/local-sales-source";

export type LedgerBillKind = "local_purchase" | "purchase_booking" | "local_sales" | "sales_booking";
export type LedgerBill = {
  kind: LedgerBillKind;
  number: string | null;
  goods: string | null;
  quantity: number | null;
  unit: string | null;
  grossKg: number | null;
  netKg: number | null;
  purchaseCurrency: string | null;
  purchaseAmount: number | null;
};

export const LEDGER_BILL_TABLES = {
  local_purchases: "id,country_id,country_branch_id,city_branch_id,journal_serial_no,manual_bill_no,goods_name,quantity_kgs,quantity_name,line_items,total_gross_weight,net_weight,purchase_currency,purchase_cost",
  purchase_orders: "id,country_id,country_branch_id,city_branch_id,purchase_order_no,currency_code,total_goods_original,form_data",
  sales_orders: "id,country_id,country_branch_id,city_branch_id,sales_order_no,product_summary,form_data",
} as const;

type SourceTable = keyof typeof LEDGER_BILL_TABLES;
type RecordRow = Record<string, unknown>;
const object = (value: unknown): RecordRow => {
  if (typeof value === "string") {
    try { return object(JSON.parse(value)); } catch { return {}; }
  }
  return value && typeof value === "object" && !Array.isArray(value) ? value as RecordRow : {};
};
const label = (value: unknown) => typeof value === "string" && value.trim() ? value.trim() : null;
const num = (...values: unknown[]) => {
  for (const value of values) {
    if (typeof value !== "number" && (typeof value !== "string" || !value.trim())) continue;
    const n = Number(typeof value === "string" ? value.replace(/,/g, "") : value);
    if (Number.isFinite(n) && n >= 0) return n;
  }
  return null;
};

export function ledgerBillSource(entry: RecordRow): SourceTable | null {
  if (entry.entry_category !== "business") return null;
  switch (entry.source_module) {
    case "local_purchase": return "local_purchases";
    case "purchase_booking": return "purchase_orders";
    case "purchase":
      // Payment postings can use their own Roznamcha UUID instead of the order UUID.
      return entry.source_transaction_type === "purchase_booking_transfer" || entry.source_transaction_type === "purchase_booking_adjustment" ? "purchase_orders" : null;
    case "sales":
    case "sales_booking":
    case "local_sales": return "sales_orders";
    default: return null;
  }
}

/** Do not reveal source details from an unrelated branch, even if a posting points to its ID. */
export function ledgerBillMatches(entry: RecordRow, source: RecordRow | undefined) {
  return Boolean(source && source.id === entry.source_transaction_id &&
    ["country_id", "country_branch_id", "city_branch_id"].every((key) => (source[key] ?? null) === (entry[key] ?? null)));
}

export function projectLedgerBill(table: SourceTable, source: RecordRow): LedgerBill {
  const data = object(source.form_data);
  const form = object(data.form);
  const totals = object(data.totals);
  const items = table === "local_purchases" ? source.line_items : (data.goodsEntries ?? data.goods_entries);
  const units = Array.isArray(items)
    ? [...new Set(items.map((item) => label(item?.quantityName ?? item?.qtyName)?.toLowerCase()).filter(Boolean))]
    : [];
  const commonUnit = (fallback: unknown): string | null => units.length > 1 ? null : label(fallback) ?? units[0] ?? null;
  if (table === "local_purchases") {
    return {
      kind: "local_purchase",
      number: label(source.journal_serial_no)?.replace(/^JV-(?=LP-JRN-)/i, "") ?? label(source.manual_bill_no),
      goods: label(source.goods_name),
      quantity: num(source.quantity_kgs),
      unit: commonUnit(source.quantity_name),
      grossKg: num(source.total_gross_weight),
      netKg: num(source.net_weight),
      purchaseCurrency: label(source.purchase_currency),
      purchaseAmount: num(source.purchase_cost),
    };
  }
  const isPurchase = table === "purchase_orders";
  // a booking with its goods in lines leaves the single-goods field of the form empty
  const lineGoods = Array.isArray(items) ? [...new Set(items.map((item) => label(item?.goodsName ?? item?.name)).filter(Boolean))].join(", ") : "";
  return {
    kind: isPurchase ? "purchase_booking" : isLocalSalesFormData(data) ? "local_sales" : "sales_booking",
    number: label(isPurchase ? source.purchase_order_no : source.sales_order_no),
    goods: label(isPurchase ? label(form.goodsName) ?? label(form.productName) ?? lineGoods : source.product_summary),
    quantity: num(totals.totalQty, totals.totalQuantity, form.qtyNo, form.quantity),
    unit: commonUnit(label(form.qtyName) ?? form.quantityUnit),
    grossKg: num(totals.totalGross, form.grossWeight),
    netKg: num(totals.totalNet, form.netWeight),
    purchaseCurrency: isPurchase ? label(source.currency_code) : null,
    purchaseAmount: isPurchase ? num(source.total_goods_original, form.totalAmount, totals.grandPrimaryFinal) : null,
  };
}

/** Restricted roles can see the statement's native currency, not a separate foreign-currency amount. */
export function restrictLedgerBillCurrency(bill: LedgerBill, ledgerCurrency: string, isSuperAdmin: boolean): LedgerBill {
  return isSuperAdmin || (bill.purchaseCurrency?.toUpperCase() === ledgerCurrency.toUpperCase())
    ? bill
    : { ...bill, purchaseCurrency: null, purchaseAmount: null };
}

export function ledgerSerialVisibility(session: Pick<ErpSession, "isSuperAdmin" | "assignments">, countryId: string | null) {
  return {
    global: session.isSuperAdmin,
    country: session.isSuperAdmin || Boolean(countryId && session.assignments?.some((assignment) =>
      assignment.countryId === countryId && assignment.operationalDomain !== "shipping" &&
      storedRoleScopeLevel(assignment.storedRole ?? assignment.role) === "country"
    )),
  };
}
