import { bookingCurrencies } from "@/lib/purchases/booking-currency";
import { loadingRouteOf, type LoadingRoute } from "@/lib/purchases/loading-route";

type Rec = Record<string, any>;

/** Amounts of one slice of a bill (one container, or the whole loaded part), in the purchase currency and in AED. */
export type LoadingAmounts = {
  qty: number;
  purchase: number;
  final: number;
  advance: number;
  advanceFinal: number;
  remaining: number;
  remainingFinal: number;
};

export type LoadingDashboardContainer = {
  id: string;
  loadingNo: string;
  containerNo: string;
  sealNo: string;
  loadingDate: string;
  gross: number;
  net: number;
  inTransit: boolean;
  amounts: LoadingAmounts;
};

export type LoadingDashboardRow = {
  order: Rec;
  serial: number;
  bookingNo: string;
  bookingDate: string;
  purchaseAccount: string;
  salesAccount: string;
  goodsName: string;
  brand: string;
  unit: string;
  blNos: string;
  shippingLine: string;
  vessel: string;
  totalQty: number;
  loadedQty: number;
  gross: number;
  net: number;
  /** Gross / net weight of the whole booking (goods entries), whatever has been loaded. */
  totalGross: number;
  totalNet: number;
  purchaseCurrency: string;
  finalCurrency: string;
  rate: number;
  loadingNos: string[];
  loadingDate: string;
  loadingRoute: string;
  receivingRoute: string;
  status: "pending" | "partial" | "loaded";
  inTransit: boolean;
  containers: LoadingDashboardContainer[];
  amounts: LoadingAmounts;
  /** Loading / received country, port and date, each on its own (display only). */
  route: LoadingRoute;
  /** Booking's country, main branch name and branch code (role-wise Branch column). */
  countryName: string;
  branchName: string;
  branchCode: string;
};

const num = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const text = (...vals: unknown[]) => {
  for (const v of vals) {
    const s = String(v ?? "").trim();
    if (s) return s;
  }
  return "";
};
const join = (parts: string[], sep = " · ") => parts.filter(Boolean).join(sep);
const unique = (list: string[]) => Array.from(new Set(list.filter(Boolean)));

/** A proportional slice of the bill: its quantity share of the goods total, of the advance paid so far, and what is left of that share. */
function slice(qty: number, totalQty: number, purchaseTotal: number, finalTotal: number, advancePaid: number, rate: number): LoadingAmounts {
  const share = totalQty > 0 ? qty / totalQty : 0;
  const purchase = purchaseTotal * share;
  const final = finalTotal * share;
  const advance = advancePaid * share;
  const advanceFinal = advance * rate;
  return {
    qty,
    purchase,
    final,
    advance,
    advanceFinal,
    remaining: Math.max(0, purchase - advance),
    remainingFinal: Math.max(0, final - advanceFinal),
  };
}

const sumAmounts = (items: LoadingAmounts[]): LoadingAmounts =>
  items.reduce(
    (a, b) => ({
      qty: a.qty + b.qty,
      purchase: a.purchase + b.purchase,
      final: a.final + b.final,
      advance: a.advance + b.advance,
      advanceFinal: a.advanceFinal + b.advanceFinal,
      remaining: a.remaining + b.remaining,
      remainingFinal: a.remainingFinal + b.remainingFinal,
    }),
    { qty: 0, purchase: 0, final: 0, advance: 0, advanceFinal: 0, remaining: 0, remainingFinal: 0 },
  );

/**
 * One row of the Loading & Dispatch dashboard: a Purchase Booking with its loaded containers.
 * The currency comes from the booking form first (bookingCurrencies), never from a column that may hold the base currency.
 */
export function buildLoadingDashboardRow(order: Rec, allRecords: Rec[], serial: number): LoadingDashboardRow {
  const form: Rec = order.form_data?.form || {};
  const goods: Rec[] = order.form_data?.goodsEntries || [];
  const g0: Rec = goods[0] || {};
  const cur = bookingCurrencies(order, form);

  const totalQty = goods.reduce((s, g) => s + num(g.qtyNo || g.quantity), 0) || num(form.qtyNo || form.quantity);
  const purchaseTotal = num(order.total_goods_original) || goods.reduce((s, g) => s + num(g.totalAmount), 0);
  const finalTotal = num(order.order_total) || goods.reduce((s, g) => s + num(g.finalAmount), 0);
  const rate = num(order.exchange_rate || form.exchangeRate || g0.exchangeRate) || (purchaseTotal > 0 ? finalTotal / purchaseTotal : 1);
  const advancePaid = num(order.advance_paid);
  const grossTotal = goods.reduce((s, g) => s + num(g.grossWeight), 0) || num(form.grossWeight);
  const netTotal = goods.reduce((s, g) => s + num(g.netWeight), 0) || num(form.netWeight);

  const records = allRecords
    .filter((r) => r.purchase_order_no === order.purchase_order_no && r.loading_status === "loaded")
    .filter((r) => num(r.report_payload?.loadedQuantity ?? r.report_payload?.loadingQuantity ?? r.loadedQuantity) > 0)
    .sort((a, b) => String(a.loaded_at || "").localeCompare(String(b.loaded_at || "")));

  const containers: LoadingDashboardContainer[] = records.map((r) => {
    const p: Rec = r.report_payload || {};
    const qty = num(p.loadedQuantity ?? p.loadingQuantity ?? r.loadedQuantity);
    const share = totalQty > 0 ? qty / totalQty : 0;
    return {
      id: String(r.id),
      loadingNo: text(r.loading_record_no, p.loadingNo),
      containerNo: text(r.container_number),
      sealNo: text(r.seal_number, p.sealNumber),
      loadingDate: text(p.loadingDate, String(r.loaded_at || "").slice(0, 10)),
      gross: num(r.gross_weight ?? p.grossWeight) || grossTotal * share,
      net: num(r.net_weight ?? p.netWeight) || netTotal * share,
      inTransit: /transit/i.test(String(r.shipment_status || "")),
      amounts: slice(qty, totalQty, purchaseTotal, finalTotal, advancePaid, rate),
    };
  });

  const loadedQty = containers.reduce((s, c) => s + c.amounts.qty, 0);
  const status: LoadingDashboardRow["status"] = loadedQty <= 0 ? "pending" : loadedQty >= totalQty ? "loaded" : "partial";
  // A bill with nothing loaded yet shows its whole figures; once containers exist the row totals are those of its entries.
  const amounts = containers.length > 0
    ? sumAmounts(containers.map((c) => c.amounts))
    : slice(totalQty, totalQty, purchaseTotal, finalTotal, advancePaid, rate);

  const first: Rec = records[0]?.report_payload || {};
  const lastRec: Rec = records[records.length - 1] || {};
  const loadingPlace = join([text(first.loadingCountry, form.loadingCountry, form.originCountry), text(first.loadingPort, records[0]?.loading_location, form.loadingLocation, form.loadingPort)]);
  const receivingPlace = join([text(first.receivingCountry, form.destinationCountry), text(first.receivingPort, records[0]?.receiving_location, form.destinationPort, form.receivingPort)]);

  return {
    order,
    serial,
    bookingNo: text(order.purchase_order_no),
    bookingDate: text(form.billDate, form.issueDate, form.bookingDate, String(order.created_at || "").slice(0, 10)),
    purchaseAccount: text(form.purchaseAccountName),
    salesAccount: text(form.salesAccountName, form.supplierName),
    goodsName: text(g0.goodsName, form.goodsName),
    brand: text(g0.brand, form.brand),
    unit: text(g0.qtyName, form.qtyName, "Bags"),
    blNos: unique(records.map((r) => text(r.bl_number, r.report_payload?.blNumber))).join(", "),
    shippingLine: unique(records.map((r) => text(r.shipping_line, r.report_payload?.shippingLine))).join(", "),
    vessel: unique(records.map((r) => text(r.vessel_name, r.report_payload?.vesselName))).join(", "),
    totalQty,
    loadedQty,
    gross: containers.length ? containers.reduce((s, c) => s + c.gross, 0) : grossTotal,
    net: containers.length ? containers.reduce((s, c) => s + c.net, 0) : netTotal,
    totalGross: grossTotal,
    totalNet: netTotal,
    purchaseCurrency: cur.purchase || String(order.currency_code || "USD").toUpperCase(),
    finalCurrency: cur.final || "AED",
    rate,
    loadingNos: containers.map((c) => c.loadingNo).filter(Boolean),
    loadingDate: text(lastRec.report_payload?.loadingDate, String(lastRec.loaded_at || "").slice(0, 10)),
    loadingRoute: loadingPlace,
    receivingRoute: receivingPlace,
    status,
    inTransit: containers.some((c) => c.inTransit),
    containers,
    amounts,
    route: loadingRouteOf(form, records),
    countryName: text(order.countryName, order.countries?.name, form.branchCountry),
    branchName: text(order.branchName, order.country_branches?.name, form.cityBranchName, form.branchName),
    branchCode: text(order.country_branches?.code),
  };
}
