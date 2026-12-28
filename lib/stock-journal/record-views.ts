/**
 * The full bill window of the stock pages (owner's approved demo, 28-Dec-2026): four cards (bill, who bought, from whom, sold / left),
 * three reports, the goods, every loading and the sales. Pure and READ-ONLY: every figure is the one the table line already shows.
 */
import type { RecordBar, RecordRow, RecordView } from "@/lib/reports/record-print";
import type { BillDetail, BillLoadingLine } from "@/lib/stock-journal/bill-detail";

export type RecordWords = (key: string, english: string) => string;
export type StockParties = { ownName?: string; ownNo?: string; sellerName?: string; sellerNo?: string };
export type PortLot = {
  goods: string; goodsSub: string; unit: string; bill: string; billSub: string; supplier: string; port: string; purchased: number; notLoaded: number; inTransit: number; atPort: number; sold: number; toWarehouse: number;
  warehouses: string[]; balance: number; sales: Array<{ ref: string; customer: string; qty: number; date: string | null; kind: string }>; countryName: string; branchName: string;
};

const EPS = 0.0001;
const fig = (x: number) => Number(x || 0).toLocaleString("en-US", { maximumFractionDigits: 3 });
const kg = (x: number) => Number(x || 0).toLocaleString("en-US", { maximumFractionDigits: 0 });
const day = (v: string | null | undefined) => (v ? String(v).slice(0, 10).split("-").reverse().join("-") : "—");
const unique = (list: string[]) => [...new Set(list.filter(Boolean))];
const share = (part: number, whole: number) => (whole > 0 ? (part / whole) * 100 : 0);

const statusTag = (w: RecordWords, l: BillLoadingLine) =>
  l.status === "received" ? { tag: w("received", "Received"), c: "g" as const } : l.status === "on_the_way" ? { tag: w("on_the_way", "On the way"), c: "b" as const }
    : l.status === "part" ? { tag: w("part_arrived", "Part arrived"), c: "y" as const } : { tag: w("not_loaded_yet", "Not loaded yet"), c: "x" as const };

function shared(w: RecordWords, d: BillDetail, unit: string, unitOf: (u: string) => string) {
  const q = (x: number) => `${fig(x)} ${unit}`.trim();
  return {
    q,
    goods: { key: "goods", title: w("goods", "Goods"), table: {
      cols: [["#"], [w("goods", "Goods")], [w("origin", "Origin")], [w("lot", "Lot no.")], [w("booked", "Booked"), 1], [w("gross_kg", "Gross (kg)"), 1], [w("net_kg", "Net (kg)"), 1]] as const,
      rows: d.goods.map((g, i) => [String(i + 1), [g.goods || "—", [g.brand, g.size].filter(Boolean).join(", ")], g.origin || "—", g.lotNo || "—", [fig(g.booked), unitOf(g.unit)], kg(g.gross), kg(g.net)]),
      foot: ["", w("total", "Total"), "", "", fig(d.totals.booked), kg(d.totals.gross), kg(d.totals.net)],
    } },
    loadings: { key: "loadings", title: w("loadings", "Loadings and containers"), table: {
      cols: [["#"], [w("loading", "Loading")], [w("bl_no", "B/L no.")], [w("container_truck", "Container or truck")], [w("from_to", "From, to")], [w("quantity", "Quantity"), 1], [w("gross_net_kg", "Gross, net (kg)"), 1], [w("status", "Status")]] as const,
      rows: d.loadings.map((l, i) => [String(i + 1), [l.localPurchase ? w("local_purchase", "Local purchase") : l.loadingNo || "—", day(l.loadingDate)], l.blNumber || "—", [l.container || "—"],
        [l.loadingPlace || "—", l.receivingPlace], [fig(l.qty), unit], l.status === "not_loaded" ? "—" : [kg(l.gross), kg(l.net)], statusTag(w, l)]),
      empty: w("nothing_loaded", "Nothing is loaded yet"),
    } },
  };
}
const party = (w: RecordWords, name: string | undefined, no: string | undefined) => ({ main: name || no || w("not_written", "Not written on the bill"), under: name && no ? no : "" });

/** #11: one bill of the stock pipeline. */
export function stockBillView(w: RecordWords, d: BillDetail, who: StockParties, unitOf: (u: string) => string): RecordView {
  const p = d.pipeline, t = d.totals, unit = unitOf(p.unit), { q, goods, loadings } = shared(w, d, unit, unitOf);
  const local = p.sourceType === "local_purchase", customers = unique(d.sold.map((x) => x.customer)), real = d.loadings.filter((l) => l.status !== "not_loaded"), first = real[0], last = d.sold[d.sold.length - 1];
  const place = d.branchName || d.countryName || "—", own = party(w, who.ownName, who.ownNo), seller = party(w, who.sellerName || d.supplier, who.sellerNo);
  const bar = (...x: Array<[string, number, string]>): RecordBar => x.map(([l, v, c]) => [l, share(v, t.booked), c, fig(v)] as const);
  return {
    title: w("stock_bill", "Stock Bill"), no: p.billNumber, sub: [day(p.date), local ? w("local_purchase", "Local purchase") : w("purchase_booking", "Purchase booking"), d.supplier].filter(Boolean).join(" · "),
    status: p.inHand.qty > EPS ? w("in_hand", "In hand") : p.onTheWay.qty > EPS ? w("on_the_way", "On the way") : p.sold.qty > EPS && p.notLoaded <= EPS ? w("sold_out", "Sold out") : w("not_loaded_yet", "Not loaded yet"), ok: p.inHand.qty > EPS,
    sections: [
      { key: "cards", title: w("cards", "Bill and accounts"), cards: [
        { title: w("bill_branch", "Bill and branch"), c: "bl", main: p.billNumber, under: `${w("bill_date", "Bill date")} ${day(p.date)}`, rows: [[w("bill_type", "Bill type"), local ? w("local_purchase", "Local purchase") : w("purchase_booking", "Purchase booking")], [w("country", "Country"), d.countryName], [w("branch", "Branch"), d.branchName], [w("goods_kinds", "Kinds of goods"), d.goods.length]] },
        { title: w("bought_by", "Bought by"), tag: "DR", c: "dr", ...own, rows: [[w("branch", "Branch"), place], [w("bought", "Bought"), q(t.booked)]] },
        { title: w("bought_from", "Bought from"), tag: "CR", c: "cr", ...seller, rows: [[w("goods_from", "Goods come from"), first?.loadingPlace || d.goods.find((g) => g.origin)?.origin], [w("supplied", "Supplied"), q(t.booked)]] },
        { title: w("sold_to", "Sold to"), c: "am", main: customers.length === 1 ? customers[0] : customers.length ? `${customers.length} ${w("customers", "customers")}` : w("not_sold", "Not sold yet"), under: customers.length > 1 ? customers.join(", ") : `${d.sold.length} ${w("sales_bills_n", "sales bills")}`, rows: [[w("sold", "Sold"), q(p.sold.qty)], [w("left_in_hand", "Left in hand"), q(p.inHand.qty)], [w("last_sale", "Last sale"), day(last?.date)]] },
      ] },
      { key: "three", title: w("reports", "Reports"), reports: [
        { key: "bill", ic: "pay", title: w("bill_report", "Bill report"), legs: [["", [[w("booked", "Booked"), q(t.booked)], [w("gross_weight", "Gross weight"), `${kg(t.gross)} kg`], [w("net_weight", "Net weight"), `${kg(t.net)} kg`], [w("loadings_n", "Loadings"), real.length], [w("sales_bills", "Sales bills"), d.sold.length]]]], noteTitle: w("goods", "Goods"), note: unique(d.goods.map((g) => g.goods)).join(", ") },
        { key: "load", ic: "load", title: w("loading_report", "Loading report"), legs: [[w("came_from", "Came from"), [[w("place", "Place"), first?.loadingPlace], [w("date", "Date"), day(first?.loadingDate)]]], [w("came_to", "Came to"), [[w("place", "Place"), first?.receivingPlace || d.branchName], [w("reached_us", "Reached us"), day(first?.reachedAt)]]]],
          bar: bar([w("loaded", "Loaded"), p.loaded.qty, "#1d4ed8"], [w("not_loaded", "Not loaded"), p.notLoaded, "#cbd5e1"]), noteTitle: w("loading_remarks", "Loading remarks"), note: p.notLoaded > EPS ? `${w("not_loaded", "Not loaded")}: ${q(p.notLoaded)}` : w("whole_loaded", "The whole bill is loaded.") },
        { key: "stock", ic: "stock", title: w("stock_report", "Stock report"), legs: [["", [[w("received", "Received"), q(p.received.qty)], [w("on_the_way", "On the way"), q(p.onTheWay.qty)], [w("sold", "Sold"), q(p.sold.qty)], [w("in_hand", "In hand"), q(p.inHand.qty)]]]],
          bar: bar([w("in_hand", "In hand"), p.inHand.qty, "#15803d"], [w("sold", "Sold"), p.sold.qty, "#b91c1c"], [w("on_the_way", "On the way"), p.onTheWay.qty, "#2563eb"], [w("not_loaded", "Not loaded"), p.notLoaded, "#cbd5e1"]), noteTitle: w("stock_remarks", "Stock remarks"), note: p.inHand.qty > EPS ? `${w("in_hand", "In hand")}: ${q(p.inHand.qty)}` : w("none_in_hand", "Nothing is in hand now.") },
      ] },
      goods, loadings,
      { key: "sold", title: w("sold", "Sold"), table: {
        cols: [["#"], [w("sales_bill", "Sales bill")], [w("date", "Date")], [w("customer", "Customer")], [w("container_truck", "Container or truck")], [w("quantity", "Quantity"), 1]],
        rows: d.sold.map((x, i) => [String(i + 1), [x.entryNo], day(x.date), [x.customer || "—"], x.container || "—", [fig(x.qty), unit]]), empty: w("not_sold", "Not sold yet"), foot: d.sold.length ? ["", w("total", "Total"), "", "", "", fig(t.sold)] : null,
      } },
    ],
  };
}

/** The four places of goods that are bought but not in our warehouse. */
export type PortPlace = "not_loaded" | "in_transit" | "at_port" | "sold";
export const PORT_COLOUR: Record<PortPlace, string> = { not_loaded: "#94a3b8", in_transit: "#2563eb", at_port: "#d97706", sold: "#15803d" };

/** #10: one goods line of a booking, while it is not in our warehouse. */
export function portBillView(w: RecordWords, l: PortLot, d: BillDetail, who: StockParties, unitOf: (u: string) => string, status: { text: string; ok: boolean }): RecordView {
  const unit = unitOf(l.unit), { q, goods, loadings } = shared(w, d, unit, unitOf), first = d.loadings.find((x) => x.status !== "not_loaded"), customers = unique(l.sales.map((x) => x.customer)), dates = l.sales.map((x) => x.date).filter(Boolean).sort();
  const own = party(w, who.ownName, who.ownNo), seller = party(w, who.sellerName || l.supplier, who.sellerNo), pc = (x: number) => share(x, l.purchased);
  const where: RecordRow[] = [[w("with_supplier", "With the supplier"), q(l.notLoaded)], [w("on_the_way", "On the way"), q(l.inTransit)], [w("at_port", "At port"), q(l.atPort)], [w("sold_port", "Sold from port"), q(l.sold)], [w("in_warehouse", "In our warehouse"), q(l.toWarehouse)]];
  let left = l.purchased - l.toWarehouse;
  return {
    title: w("port_bill", "Port Stock Bill"), no: l.bill, sub: [l.goods, l.goodsSub, l.supplier].filter(Boolean).join(" · "), status: status.text, ok: status.ok,
    sections: [
      { key: "cards", title: w("cards", "Bill and accounts"), cards: [
        { title: w("bill_branch", "Bill and branch"), c: "bl", main: l.bill, under: `${w("bill_date", "Bill date")} ${day(d.pipeline.date)}`, rows: [[w("bill_type", "Bill type"), w("purchase_booking", "Purchase booking")], [w("country", "Country"), l.countryName], [w("branch", "Branch"), l.branchName], [w("where_now", "Where now"), status.text]] },
        { title: w("bought_by", "Bought by"), tag: "DR", c: "dr", ...own, rows: [[w("branch", "Branch"), l.branchName || l.countryName], [w("quantity", "Quantity"), q(l.purchased)]] },
        { title: w("bought_from", "Bought from"), tag: "CR", c: "cr", ...seller, rows: [[w("goods_from", "Goods come from"), first?.loadingPlace || d.goods.find((g) => g.origin)?.origin], [w("quantity", "Quantity"), q(l.purchased)]] },
        { title: w("left_to_sell", "Left to sell"), c: "am", main: q(l.balance), under: `${w("bought", "Bought")}: ${q(l.purchased)}`, rows: [[w("sold_port", "Sold from port"), q(l.sold)], [w("in_warehouse", "In our warehouse"), q(l.toWarehouse)]], bar: [[w("sold", "Sold"), pc(l.sold), "#15803d", `${Math.round(pc(l.sold))}%`], [w("left", "Left"), pc(l.balance), "#e2b48a", `${Math.round(pc(l.balance))}%`]] },
      ] },
      goods,
      { key: "three", title: w("reports", "Reports"), reports: [
        { key: "load", ic: "load", title: w("from_where_to_where", "From where, to where"), legs: [[w("loading", "Loading"), [[w("place", "Place"), first?.loadingPlace], [w("date", "Date"), day(first?.loadingDate)]]], [w("receiving", "Receiving"), [[w("place", "Place"), l.port || first?.receivingPlace], [w("date", "Date"), day(first?.reachedAt || first?.expected)]]]], noteTitle: w("containers", "Containers"), note: unique(d.loadings.map((x) => x.container)).join(", ") || w("no_container", "No container yet.") },
        { key: "where", ic: "stock", title: w("where_goods", "Where the goods are"), legs: [["", where]], bar: [[w("supplier", "Supplier"), pc(l.notLoaded), "#94a3b8", fig(l.notLoaded)], [w("on_the_way", "On the way"), pc(l.inTransit), "#2563eb", fig(l.inTransit)], [w("at_port", "At port"), pc(l.atPort), "#d97706", fig(l.atPort)], [w("sold", "Sold"), pc(l.sold), "#15803d", fig(l.sold)], [w("warehouse", "Warehouse"), pc(l.toWarehouse), "#7c3aed", fig(l.toWarehouse)]] },
        { key: "sale", ic: "pay", title: w("sales_report", "Sales report"), legs: [["", [[w("sold", "Sold"), q(l.sold)], [w("left_to_sell", "Left to sell"), q(l.balance)], [w("sales_bills", "Sales bills"), l.sales.length], [w("sold_to", "Sold to"), customers.join(", ") || w("not_sold", "Not sold yet")], [w("last_sale", "Last sale"), day(dates[dates.length - 1])]]]] },
      ] },
      loadings,
      { key: "sold", title: w("sold_port", "Sold from port"), table: {
        cols: [["#"], [w("sales_bill", "Sales bill")], [w("customer", "Customer")], [w("date", "Date")], [w("quantity", "Quantity"), 1], [w("left_after", "Left after it"), 1]],
        rows: l.sales.map((x, i) => [String(i + 1), [x.ref, x.kind], [x.customer || "—"], day(x.date), [fig(x.qty), unit], fig((left -= x.qty))]), empty: w("not_sold", "Not sold yet"), foot: l.sales.length ? ["", w("total", "Total"), "", "", fig(l.sold), fig(l.balance)] : null,
      } },
      { key: "wh", title: w("moved_wh", "Moved to a warehouse"), extra: true, table: { cols: [[w("warehouse", "Warehouse")], [w("quantity", "Quantity"), 1]], rows: l.toWarehouse > EPS ? [[l.warehouses.join(", ") || w("in_warehouse", "In our warehouse"), [fig(l.toWarehouse), unit]]] : [], empty: w("not_moved", "Nothing moved to a warehouse yet") } },
    ],
  };
}
