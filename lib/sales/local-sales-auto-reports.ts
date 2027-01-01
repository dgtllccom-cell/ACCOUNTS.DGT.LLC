/**
 * Local Sales — the four bill reports written automatically from the bill's own data, the same way Purchase Booking
 * fills its reports (lib/purchases/booking-report.ts → suggestedRemarks). A report the user wrote (or picked from the
 * Bill Report Details master) always wins; the automatic text is used only while that report is empty.
 * Pure: nothing is invented — a value the bill does not carry shows as "—".
 */
export type LocalSalesReportKind = "delivery" | "payment" | "goods" | "bill";

export interface LocalSalesReportFacts {
  billNo: string;
  billDate: string;
  customerName: string;
  customerCode: string;
  salesName: string;
  salesCode: string;
  goods: Array<{ name: string; qty: number; unit: string; lotNo?: string }>;
  netKg: number;
  grossKg: number;
  total: number;
  currency: string;
  deliveryType: string;
  deliveryDate: string;
  deliverTo: string;
  costPaidBy: string;
  paymentCondition: string;
  payBy: string;
  creditDays: number | string;
  payByDate: string;
  advanceAmount: number;
  remainingAmount: number;
}

type Tr = (key: string, fallback: string) => string;

const D = "—";
const val = (v: unknown) => (v === null || v === undefined || String(v).trim() === "" ? D : String(v).trim());
const num = (v: number, digits = 2) => (Number.isFinite(v) ? v.toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: digits }) : D);
const money = (v: number) => (Number.isFinite(v) ? v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : D);
const fill = (template: string, vars: Record<string, string>) => template.replace(/\{(\w+)\}/g, (_, k: string) => vars[k] ?? D);

/** The automatic text of each report; all "" while the bill has no goods yet (nothing to write about). */
export function autoLocalSalesReports(f: LocalSalesReportFacts, tr: Tr): Record<LocalSalesReportKind, string> {
  if (!f.goods.length) return { delivery: "", payment: "", goods: "", bill: "" };
  const qtyByUnit = new Map<string, number>();
  for (const g of f.goods) qtyByUnit.set(g.unit || "", (qtyByUnit.get(g.unit || "") || 0) + (Number(g.qty) || 0));
  const qty = [...qtyByUnit].map(([unit, q]) => `${num(q)} ${unit}`.trim()).join(", ");
  const goods = [...new Set(f.goods.map((g) => g.name).filter(Boolean))].join(", ");
  const lots = [...new Set(f.goods.map((g) => g.lotNo || "").filter(Boolean))].join(", ");
  const vars: Record<string, string> = {
    no: val(f.billNo), date: val(f.billDate),
    customer: val(f.customerName), customerCode: val(f.customerCode), sales: val(f.salesName), salesCode: val(f.salesCode),
    qty: val(qty), goods: val(goods), lots: val(lots), items: String(f.goods.length),
    net: num(f.netKg), gross: num(f.grossKg),
    total: money(f.total), cur: val(f.currency),
    deliveryType: val(f.deliveryType), deliveryDate: val(f.deliveryDate), deliverTo: val(f.deliverTo), costPaidBy: val(f.costPaidBy),
    paymentCondition: val(f.paymentCondition), payBy: val(f.payBy), creditDays: val(f.creditDays), payByDate: val(f.payByDate),
    advance: money(f.advanceAmount || 0), remaining: money(f.remainingAmount || f.total),
  };
  return {
    delivery: fill(tr("lsrep.sug_delivery", "{qty} {goods} (lot {lots}) — {deliveryType} to {customer} on {deliveryDate}; deliver to: {deliverTo}; delivery cost paid by: {costPaidBy}."), vars),
    payment: fill(tr("lsrep.sug_payment", "Payment: {paymentCondition}, by {payBy}. Bill total {total} {cur}; advance {advance} {cur}; balance {remaining} {cur} due by {payByDate} ({creditDays} days)."), vars),
    goods: fill(tr("lsrep.sug_goods", "{items} item(s): {qty} {goods}; gross {gross} KG, net {net} KG."), vars),
    bill: fill(tr("lsrep.sug_bill", "Local sale {no} dated {date}: {qty} {goods} sold to {customer} ({customerCode}); Dr {customerCode} {customer} / Cr {salesCode} {sales}, {total} {cur}."), vars),
  };
}

/** A written report wins; otherwise the automatic one. */
export const reportOrAuto = (written: string, auto: string) => (written && written.trim() ? written : auto);
