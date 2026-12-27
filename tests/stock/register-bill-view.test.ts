import { describe, expect, it } from "vitest";
import type { BillDetail, LaneSummary, SaleSummary } from "@/lib/stock/register-detail";
import {
  billLinks, billSummaryCards, goodsLoadingSummary, groupBillLoadings, isPlaceholderLoad, loadState, qtyOf, qtyText,
} from "@/lib/stock/register-bill-view";
import { renderWarehouseBillPrintHtml } from "@/lib/stock/register-bill-print-html";

const load = (over: Partial<LaneSummary>): LaneSummary => ({
  id: over.id ?? Math.random().toString(36).slice(2), loadingNo: "PLR-1", loadingDate: "2026-12-22", goodsName: "Walnut In Shell",
  qty: 440, unit: "BAGS", gross: 22000, net: 22000, container: "—", truck: "—", driver: "—", bl: "—", loadingPort: "Tianjin", receivingPort: "Jebel Ali",
  status: "loaded", disposition: "—", ...over,
});
const sale = (over: Partial<SaleSummary>): SaleSummary => ({
  id: over.id ?? "s1", saleNo: "SO-1", date: "2026-12-26", customer: "Customer", goodsName: "Walnut In Shell", qty: 100, unit: "BAGS", net: 5000,
  amount: 1, currency: "AED", status: "confirmed", paymentStatus: "unpaid", deliveryStatus: "pending", ...over,
});

const containers = [
  load({ id: "c1", loadingNo: "PLR-24", container: "TGHU1", seal: "SL1", bl: "BL-MUN-15", loadingDate: "2026-12-23" }),
  load({ id: "c2", loadingNo: "PLR-25", container: "TGHU2", seal: "SL2", bl: "BL-MUN-15", loadingDate: "2026-12-22", receivedAt: "2026-12-30" }),
  load({ id: "c3", loadingNo: "PLR-26", container: "TGHU3", bl: "BL-MUN-15" }),
  load({ id: "t1", loadingNo: "LD-01", truck: "TRK-9", qty: 200, gross: 10000, net: 9900, loadingDate: "2026-12-28" }),
  // the zero-quantity pending header the booking transfer saves (not a loading entry)
  load({ id: "hdr", loadingNo: "PLR-MY3", qty: 0, gross: null, net: null, status: "pending" }),
];

const bill: Pick<BillDetail, "goods" | "loads" | "sales" | "quantityGroups"> = {
  goods: [{ goodsName: "Walnut In Shell", qty: 2000, unit: "BAGS", gross: 100000, net: 100000, totalAmount: 1, currency: "USD", brand: "Golden Peak", size: "185 Grade", packing: 50 }],
  loads: containers,
  sales: [
    sale({ id: "s1", qty: 100, deliveryStatus: "delivered" }),
    sale({ id: "s2", qty: 50, deliveryStatus: "pending" }),
    sale({ id: "s3", qty: 999, status: "cancelled", deliveryStatus: "delivered" }),
    sale({ id: "s4", qty: null, unit: "", quantityLines: [{ unit: "BAGS", qty: 30 }], deliveryStatus: "undelivered" }),
  ],
  quantityGroups: [{ unit: "BAGS", original: 2000, loaded: 1520, transferred: 0, sold: null, remaining: null }],
};

describe("warehouse register bill view — loading grouping", () => {
  it("groups the containers of one B/L into one loading entry and keeps a truck entry separate, in loading order", () => {
    const groups = groupBillLoadings(containers);
    expect(groups.map((g) => [g.index, g.key, g.children.length])).toEqual([[1, "bl:bl-mun-15", 3], [2, "id:t1", 1]]);
    const [first, second] = groups;
    expect(first.date).toBe("2026-12-22");
    expect(first.containers).toBe(3);
    expect(first.trucks).toBe(0);
    expect(qtyOf(first.qty, "BAGS")).toBe(1320);
    expect(first.gross).toBe(66000);
    expect(first.children.map((c) => c.id)).toEqual(["c2", "c3", "c1"]);
    expect(first.state).toBe("partly_received");
    expect(second.trucks).toBe(1);
    expect(second.state).toBe("on_the_way");
    expect(groups.flatMap((g) => g.children).some((c) => c.id === "hdr")).toBe(false);
  });

  it("uses a saved loading batch before the B/L", () => {
    const groups = groupBillLoadings([
      load({ id: "a", bl: "BL-1", batchKey: "batch-1", batchNo: "LB-0001" }),
      load({ id: "b", bl: "BL-2", batchKey: "batch-1", batchNo: "LB-0001" }),
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0].loadingNo).toBe("LB-0001");
  });

  it("classifies placeholders and received loads", () => {
    expect(isPlaceholderLoad(containers[4])).toBe(true);
    expect(isPlaceholderLoad(containers[0])).toBe(false);
    expect(loadState(containers[1])).toBe("received");
    expect(loadState(load({ shipmentStatus: "arrived" }))).toBe("received");
    expect(loadState(containers[0])).toBe("on_the_way");
    expect(loadState(load({ status: "draft" }))).toBe("pending");
  });

  it("sums loaded quantities per loading into the goods summary and leaves the rest as not loaded", () => {
    const groups = groupBillLoadings(containers);
    const [row] = goodsLoadingSummary(bill.goods, groups);
    expect(row.perLoading).toEqual([1320, 200]);
    expect(row.loaded).toBe(1520);
    expect(row.notLoaded).toBe(480);
    expect(row.brand).toBe("Golden Peak");
  });

  it("keeps loads it cannot match on a multi-line bill in their own row", () => {
    const goods = [
      { goodsName: "Walnut", qty: 10, unit: "BAGS", gross: null, net: null, totalAmount: null, currency: "USD" },
      { goodsName: "Almond", qty: 5, unit: "BAGS", gross: null, net: null, totalAmount: null, currency: "USD" },
    ];
    const groups = groupBillLoadings([load({ id: "w", goodsName: "Walnut", qty: 4 }), load({ id: "x", goodsName: "Walnut, Almond", qty: 3 })]);
    const rows = goodsLoadingSummary(goods, groups);
    expect(rows.map((r) => [r.goodsName, r.loaded, r.notLoaded, !!r.unmatched])).toEqual([
      ["Walnut", 4, 6, false], ["Almond", 0, 5, false], ["—", 3, null, true],
    ]);
  });
});

describe("warehouse register bill view — the three summary cards reconcile with the tables", () => {
  const cards = billSummaryCards(bill);
  const u = "BAGS";

  it("purchased equals the goods table", () => {
    expect(qtyOf(cards.purchased.qty, u)).toBe(2000);
    expect(cards.purchased.gross).toBe(100000);
  });

  it("loaded = received + on the way, and not loaded = purchased − loaded (the loadings table)", () => {
    expect(qtyOf(cards.loaded, u)).toBe(1520);
    expect(qtyOf(cards.received, u)).toBe(440);
    expect(qtyOf(cards.onTheWay, u)).toBe(1080);
    expect(qtyOf(cards.received, u) + qtyOf(cards.onTheWay, u)).toBe(qtyOf(cards.loaded, u));
    expect(qtyOf(cards.notLoaded, u)).toBe(qtyOf(cards.purchased.qty, u) - qtyOf(cards.loaded, u));
    const summaryLoaded = goodsLoadingSummary(bill.goods, groupBillLoadings(bill.loads)).reduce((n, r) => n + r.loaded, 0);
    expect(summaryLoaded).toBe(qtyOf(cards.loaded, u));
  });

  it("sold sums the live sales lines; with customers only delivered ones; remaining = purchased − sold", () => {
    expect(qtyOf(cards.sold, u)).toBe(180);
    expect(qtyOf(cards.withCustomers, u)).toBe(100);
    expect(qtyOf(cards.remaining, u)).toBe(1820);
    expect(cards.stockRemaining).toBeNull();
  });

  it("subtracts recorded shortage and shows the stock register's own balance when it is complete", () => {
    const withLots = billSummaryCards({ ...bill, quantityGroups: [{ unit: u, original: 2000, loaded: 0, transferred: 0, sold: 0, remaining: 1800, shortage: 20 }] });
    expect(qtyOf(withLots.remaining, u)).toBe(1800);
    expect(withLots.stockRemaining).toEqual([{ unit: u, qty: 1800 }]);
  });

  it("formats quantities per unit", () => {
    expect(qtyText([{ unit: "CARTONS", qty: 700 }, { unit: "BAGS", qty: 10 }])).toBe("10 BAGS · 700 CARTONS");
    expect(qtyText([])).toBe("—");
  });
});

describe("warehouse register bill A4 print", () => {
  const detail: BillDetail = {
    kind: "bill", billType: "booking", id: "po-1", purchaseNo: "AE-001-0015", purchaseDate: "2026-12-25", manualNo: "M-1", supplier: "Supplier <X>",
    purchaseAccount: "P", salesAccount: "S", country: "UAE", branch: "Dubai", currency: "USD", exchangeRate: 3.675, totalAmount: 1000,
    paymentType: "Advance", status: "posted", paymentStatus: "unpaid", transfers: [], quantities: { original: null, loaded: null, transferred: null, sold: null, remaining: null },
    serials: { superAdmin: "SA-1", country: "AE-2", branch: "DXB-3", entry: "E-4" },
    ...bill,
  } as BillDetail;

  it("is an A4 portrait document with slim fonts, thin grid lines and repeated headers", () => {
    const html = renderWarehouseBillPrintHtml(detail, { lang: "en", printedAt: "2026-12-27 22:00" });
    expect(html).toContain("size: A4 portrait");
    expect(html).toContain('"Arial Narrow"');
    expect(html).toContain("0.5pt solid");
    expect(html).toContain("display: table-header-group");
    expect(html).toContain("Loading 1");
    expect(html).toContain("TGHU1");
    expect(html).toContain("SL1");
    expect(html).toContain("Supplier &lt;X&gt;");
    expect(html).not.toContain("Supplier <X>");
    expect(html).toContain("SA-1");
  });

  it.each(["ur", "ar", "fa", "ps"])("renders right-to-left in %s without English section titles", (lang) => {
    const html = renderWarehouseBillPrintHtml(detail, { lang, orientation: "landscape" });
    expect(html).toContain('dir="rtl"');
    expect(html).toContain("size: A4 landscape");
    expect(html).not.toContain("Goods loading summary");
    expect(html).not.toContain("Total purchased in this bill");
  });

  it("links to the bill and its loading screens", () => {
    expect(billLinks(detail)).toEqual({ bill: "/dashboard/purchase/purchase-order/view?id=po-1", loading: "/dashboard/purchase/loading-form?purchaseOrderNo=AE-001-0015" });
    expect(billLinks({ ...detail, billType: "local", id: "lp-1" }).bill).toBe("/dashboard/purchase/local-purchase/lp-1");
  });
});

describe("warehouse register bill view — load units", () => {
  it("gives unit-less booking loads the single unit of the bill, and leaves mixed-unit bills alone", async () => {
    const { fillLoadUnits } = await import("@/lib/stock/register-bill-view");
    const loads = [load({ id: "u", unit: "" })];
    expect(fillLoadUnits(loads, [{ unit: "BAGS" }])[0].unit).toBe("BAGS");
    expect(fillLoadUnits(loads, [{ unit: "BAGS" }, { unit: "CARTONS" }])[0].unit).toBe("");
    expect(qtyOf(billSummaryCards({ ...bill, loads: [load({ id: "v", unit: "", qty: 100 })] }).notLoaded, "BAGS")).toBe(1900);
  });
});
