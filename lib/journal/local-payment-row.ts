import { parseJsonish } from "@/lib/stock-journal/model";
import { localLoadingLines } from "@/lib/purchases/local-purchase-loading-entry";
import type { LoadingRecord } from "@/lib/sales/loading-workflow";

type Row = Record<string, any>;
export type LocalPlace = { how: string; place: string; detail: string; date: string };
export type LocalPaymentRow = {
  id: string; billNo: string; date: string; serials: [super_: string, country: string, branch: string];
  /** on a sale the customer, on a purchase the supplier; and our own account of the bill */
  partyName: string; partyNo: string; ownName: string; ownNo: string;
  goods: string; sizeBrand: string; hsOrigin: string; quantity: number; unit: string; gross: number; net: number;
  currency: string; total: number; paid: number; balance: number;
  /** credit | advance | cash | bank … exactly as saved on the bill */
  condition: string; conditionDetail: string;
  loading: LocalPlace; receiving: LocalPlace;
};

const text = (...values: unknown[]) => { for (const v of values) { const s = String(v ?? "").trim(); if (s && !["-", "—", "null", "undefined", "false", "n/a"].includes(s.toLowerCase())) return s; } return ""; };
const num = (...values: unknown[]) => { for (const v of values) { const n = Number(String(v ?? "").replace(/,/g, "")); if (Number.isFinite(n) && n !== 0) return n; } return 0; };
const iso = (...values: unknown[]) => text(...values).slice(0, 10);
const list = (goods: Row[], ...keys: string[]) => [...new Set(goods.map((g) => text(...keys.map((k) => g[k]))).filter(Boolean))].join(", ");
const join = (...parts: string[]) => parts.filter(Boolean).join(" · ");

/** "Credit (Due: 2026-12-08)" is how a local purchase keeps the date its credit ends. */
export const localPurchaseDueDate = (paymentMode: unknown) => String(paymentMode ?? "").match(/due:\s*(\d{4}-\d{2}-\d{2})/i)?.[1] ?? "";

/** The goods of a local purchase with everything its own form saved: brand, size, HS code, origin, quantity, weights, price. */
export function localPurchaseGoods(lp: Row, total: number): Row[] {
  const saved = parseJsonish(lp.line_items), lines: Row[] = Array.isArray(saved) && saved.length ? saved : [{}];
  const values = lines.map((g) => num(g.finalCost, g.finalAed, g.amount)), all = values.reduce((a, b) => a + b, 0);
  // the lines always add up to the total of the bill, which is what the payment form works with
  return lines.map((g, i) => ({
    goodsId: g.goodsId, goodsName: text(g.goodsName, lp.goods_name), brand: text(g.brand, lines.length === 1 && lp.brand), size: text(g.size, lines.length === 1 && lp.size),
    hsCode: text(g.hsCode), origin: text(g.origin, lp.origin_country_name), lotNo: text(g.lotNo, lp.lot_no),
    qtyNo: num(g.quantityCount, g.numbers, g.quantityKgs, lp.numbers, lp.quantity_kgs), qtyName: text(g.quantityName, lp.quantity_name),
    grossWeight: num(g.totalGrossWeight, lp.total_gross_weight), netWeight: num(g.netWeight, lp.net_weight, lp.total_gross_weight),
    coursePrice: num(g.purchaseRate, lp.purchase_rate), divideType: text(g.divideType), divideWeight: num(g.divideKgs, lp.divide_kgs), priceType: text(g.priceType),
    totalAmount: all > 0 ? (values[i] * total) / all : total / lines.length,
  }));
}

/** Loading and receiving of a local bill in one line each, for its bill page. */
export function localBillPlaces(row: Row, side: "purchase" | "sales", purchaseLocation: string, loadings: readonly LoadingRecord[] = []): { loading: string; receiving: string } {
  const r = localPaymentRow(row, side, loadings), line = (p: LocalPlace) => join(p.place === "Purchase location" ? purchaseLocation : p.place, p.detail, p.date.split("-").reverse().join("/"));
  return { loading: line(r.loading), receiving: line(r.receiving) };
}

/** One local bill as its payment lists show it. Display only: nothing is calculated into the ledger from here. */
export function localPaymentRow(row: Row, side: "purchase" | "sales", loadings: readonly LoadingRecord[] = []): LocalPaymentRow {
  const data: Row = parseJsonish(row.form_data) || {}, form: Row = data.form || {}, transport: Row = data.transportDetails || data.transport || {};
  const saved = side === "purchase" ? parseJsonish(row.line_items) : null;
  const goods: Row[] = Array.isArray(saved) && saved.length ? saved : Array.isArray(data.goodsEntries) ? data.goodsEntries : [];
  const sum = (...keys: string[]) => goods.reduce((total, g) => total + num(...keys.map((k) => g[k])), 0);
  const base = {
    id: String(row.id ?? ""), goods: list(goods, "goodsName", "name") || text(row.goods_name, form.goodsName, row.product_summary),
    sizeBrand: join(list(goods, "size") || text(row.size), list(goods, "brand") || text(row.brand)),
    hsOrigin: join(...[list(goods, "hsCode")].filter(Boolean).map((x) => `HS ${x}`), list(goods, "origin") || text(row.origin_country_name, form.origin)),
  };
  if (side === "purchase") {
    const details: Row = parseJsonish(row.loading_details) || {};
    const last = localLoadingLines(row).filter((l) => !l.draft && l.quantity > 0).pop();
    const truck = text(last?.truckNo, row.truck_no, details.truckNo), warehouse = text(row.warehouse_name, details.warehouseName);
    return {
      ...base, billNo: text(row.purchase_order_no, row.journal_serial_no, row.manual_bill_no), date: iso(row.order_date, row.transfer_date, row.created_at),
      serials: [text(row.super_admin_serial), text(row.country_serial, row.country_serial_no), text(row.branch_serial, row.branch_serial_no)],
      partyName: text(row.sales_account_name !== row.sales_account_no && row.sales_account_name, row.supplier_name !== row.sales_account_no && row.supplier_name), partyNo: text(row.sales_account_no, row.supplier_account_no),
      ownName: text(!/^Purchase( \(|$| Account$)/.test(String(row.purchase_account_name ?? "")) && row.purchase_account_name), ownNo: text(row.purchase_account_no, form.purchaseAccountNo),
      quantity: sum("quantityCount", "numbers", "qtyNo", "quantityKgs") || num(row.numbers, row.quantity_kgs), unit: list(goods, "quantityName", "qtyName", "unit") || text(row.quantity_name),
      gross: sum("totalGrossWeight", "grossWeight") || num(row.total_gross_weight), net: sum("netWeight") || num(row.net_weight),
      currency: text(row.currency_code, row.local_currency).toUpperCase(), total: num(row.order_total, row.final_cost), paid: num(row.advance_paid) + num(row.remaining_paid), balance: Math.max(0, Number(row.remaining_due ?? 0) || 0),
      condition: text(form.paymentType, String(row.payment_mode ?? "").replace(/\s*\(.*$/, "")), conditionDetail: num(row.advance_percentage) ? `${num(row.advance_percentage)}%` : "",
      loading: { how: truck ? "" : text(details.shipmentType), place: text(last?.from, details.loadingPort, details.loadingBorder, row.origin_country_name), detail: join(truck, text(last?.driver, row.driver_name, details.driverName)), date: iso(last?.date, row.loading_date, details.loadingDate) },
      receiving: { how: warehouse ? "warehouse" : "", place: warehouse || text(row.country_name, row.countries?.name), detail: text(row.warehouse_plot_no, details.warehousePlotNo), date: iso(row.warehouse_transferred_at) },
    };
  }
  const own = loadings.filter((l) => l.sales_order_id === row.id);
  const lots = [...new Set(goods.map((g) => text(g.stockLotNo, g.lotNo)).filter(Boolean))].map((x) => x.split("@"));
  const from = own.length ? join(...new Set(own.map((l) => text(l.container_number)).filter(Boolean))) : "";
  const total = num(form.finalAmount, row.order_total);
  return {
    ...base, billNo: text(row.sales_order_no, form.billNo), date: iso(form.saleDate, form.bookingDate, row.order_date, row.created_at),
    serials: [text(row.super_admin_serial, row.super_admin_serial_number), text(row.country_serial, row.country_transaction_serial_number), text(row.branch_serial, row.branch_transaction_serial_number)],
    partyName: text(form.customerAccountName, form.customerName, row.customer_name), partyNo: text(form.customerAccountNo, form.customerAccountName ? "" : row.account_number),
    ownName: text(form.salesAccountName), ownNo: text(form.salesAccountNo),
    quantity: sum("qtyNo", "quantity", "qty") || num(row.quantity, form.quantity), unit: list(goods, "qtyName", "unit") || text(form.quantityUnit, form.unit),
    gross: sum("grossWeight", "grossWt", "qtyKgs"), net: sum("netWeight", "netKgs", "netWt") || num(row.total_weight),
    currency: text(row.currency_code).toUpperCase(), total, paid: num(row.paid_amount), balance: Math.max(0, Number(row.remaining_amount ?? total - num(row.paid_amount)) || 0),
    condition: text(form.paymentCondition, form.paymentType),
    conditionDetail: /credit/i.test(text(form.paymentCondition, form.paymentType)) ? (num(form.creditDays) ? `days:${num(form.creditDays)}` : "") : num(form.advancePercent) ? `${num(form.advancePercent)}%` : "",
    loading: { how: own.length ? "loading" : text(form.deliveryType), place: text(own[0]?.details?.loadingLocation, own[0]?.details?.loadingPort, transport.loadingPort, form.loadingPort, list(goods, "warehouseName", "warehouse"), ...lots.map((x) => x[1])), detail: from || lots.map((x) => x[0]).join(", "), date: iso(own[0]?.loading_date, transport.loadingDate, form.loadingDate, form.deliveryDate) },
    receiving: { how: text(form.deliverTo), place: text(own[0]?.details?.receivingLocation, own[0]?.details?.receivingPort, transport.receivingPort, form.receivingPort, form.deliverTo === "customer_wh" && text(form.customerAccountName, row.customer_name)), detail: "", date: iso(own[0]?.received_date, transport.receivedDate, form.receivedDate) },
  };
}
