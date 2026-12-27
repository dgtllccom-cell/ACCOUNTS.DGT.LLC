import { describe, expect, it } from "vitest";
import { buildBillPipelines, type LotRow } from "@/lib/stock-journal/lot-reports";
import { buildBillDetail } from "@/lib/stock-journal/bill-detail";

/** Click a bill → full detail: a READ-ONLY regrouping of the same rows, always adding up to the bill's table line. */
const ld = (over: Record<string, unknown> = {}) => ({ loadingPlace: "Mundra", receivingPlace: "Jebel Ali", loadedAt: "2026-12-14", arrivalDate: "2027-01-05", receivedAt: "2026-12-19", transportMode: "sea", ...over }) as LotRow["loadingDetail"];
const base: Partial<LotRow> = {
  sourceType: "purchase_booking", sourceId: "po1", lineKey: "0", billNumber: "AE-001-0015", systemBillNumber: "AE-001-0015", date: "2026-12-10",
  productName: "CASHEW KERNEL", brand: "Royal", size: "W320", origin: "India", unit: "BAGS", bookedQuantity: 10000, grossWeight: 504000, netWeight: 500000,
  truckOrContainer: "", blNumber: "", loadingRecordId: null, loadingRecordNo: null, warehouseName: null, transferId: null, transferNo: null, destinationType: null,
  customerName: null, salesOrderNo: null, documentRef: null, confirmedAt: null, issuedAt: null, countryName: "UAE", branchName: "Dubai", supplierName: "Najeeb",
  cityBranchId: "b1", cityBranchCode: "AE-DXB-01", mainBranchCode: "AE-MAIN",
};
const row = (over: Partial<LotRow>) => ({ ...base, ...over }) as LotRow;

const rows: LotRow[] = [
  row({ id: "BK", stage: "booking", quantity: 1000 }),
  row({ id: "RV1", stage: "receiving", quantity: 1000, loadingRecordId: "L1", loadingRecordNo: "PLR-29", truckOrContainer: "TGHU1", blNumber: "BL-15", loadingDetail: ld() }),
  row({ id: "CF1", stage: "available", quantity: 2000, loadingRecordId: "L1", loadingRecordNo: "PLR-29", truckOrContainer: "TGHU1", blNumber: "BL-15", loadingDetail: ld(), transferId: "t1", transferNo: "SJ-1", warehouseName: "Al Quoz", confirmedAt: "2026-12-20" }),
  row({ id: "CF2", stage: "sold", quantity: 1200, loadingRecordId: "L1", loadingRecordNo: "PLR-29", truckOrContainer: "TGHU2", blNumber: "BL-15", loadingDetail: ld(), transferId: "t2", transferNo: "SJ-2", customerName: "Al Baraka", salesOrderNo: "AE-S01-0021", confirmedAt: "2026-12-21", issuedAt: "2026-12-23" }),
  row({ id: "TR2", stage: "transit", quantity: 800, loadingRecordId: "L1", loadingRecordNo: "PLR-29", truckOrContainer: "TGHU2", blNumber: "BL-15", loadingDetail: ld() }),
  row({ id: "TR3", stage: "transit", quantity: 4000, loadingRecordId: "L2", loadingRecordNo: "PLR-30", truckOrContainer: "TGHU3", blNumber: "BL-16", loadingDetail: ld({ loadedAt: "2026-12-22", receivedAt: null }) }),
  // second goods line of the same bill
  row({ id: "P1", lineKey: "1", productName: "Black Pepper", brand: "", size: "", bookedQuantity: 500, grossWeight: 25200, netWeight: 25000, stage: "booking", quantity: 500 }),
  // another bill — must not leak in
  row({ id: "X", sourceId: "po2", billNumber: "AE-001-0042", systemBillNumber: "AE-001-0042", stage: "transit", quantity: 1800, loadingRecordId: "L3", truckOrContainer: "MSKU7" }),
];

describe("bill detail", () => {
  const line = buildBillPipelines(rows).find((b) => b.sourceId === "po1")!;
  const d = buildBillDetail(rows, "po1", () => "LOT-A")!;

  it("adds up to the bill's table line", () => {
    expect(d.pipeline).toEqual(buildBillPipelines(rows.filter((r) => r.sourceId === "po1"), () => "LOT-A")[0]);
    expect(d.totals.booked).toBe(line.booked);
    expect(d.totals.loaded).toBe(line.loaded.qty);
    expect(d.totals.notLoaded).toBe(line.notLoaded);
    expect(d.totals.onTheWay).toBe(line.onTheWay.qty);
    expect(d.totals.received).toBe(line.received.qty);
    expect(d.totals.sold).toBe(line.sold.qty);
    expect(d.loadings.reduce((s, l) => s + l.qty, 0)).toBe(line.loaded.qty + line.notLoaded);
  });

  it("goods: one line per bill line with booked qty and the line weight", () => {
    expect(d.goods.map((g) => [g.goods, g.booked, g.gross, g.net])).toEqual([["CASHEW KERNEL", 10000, 504000, 500000], ["Black Pepper", 500, 25200, 25000]]);
    expect(d.goods[0].lotNo).toBe("LOT-A");
    expect(d.supplier).toBe("Najeeb");
  });

  it("loadings: one row per loading × container with B/L, container, places, dates and status", () => {
    const byKey = (c: string) => d.loadings.find((l) => l.container === c)!;
    expect(d.loadings).toHaveLength(4);
    expect(byKey("TGHU1")).toMatchObject({ loadingNo: "PLR-29", blNumber: "BL-15", qty: 3000, received: 3000, onTheWay: 0, status: "received", loadingPlace: "Mundra", receivingPlace: "Jebel Ali", reachedAt: "2026-12-19", loadingDate: "2026-12-14" });
    expect(byKey("TGHU1").gross).toBeCloseTo(151200);
    expect(byKey("TGHU2")).toMatchObject({ qty: 2000, received: 1200, onTheWay: 800, status: "part", expected: "2027-01-05" });
    expect(byKey("TGHU3")).toMatchObject({ loadingNo: "PLR-30", qty: 4000, status: "on_the_way", reachedAt: null });
    expect(d.loadings[d.loadings.length - 1]).toMatchObject({ status: "not_loaded", qty: 1500 });
  });

  it("sold lines", () => {
    expect(d.sold).toEqual([{ key: "CF2", entryNo: "AE-S01-0021", date: "2026-12-23", customer: "Al Baraka", container: "TGHU2", goods: "CASHEW KERNEL", qty: 1200 }]);
  });

  it("unknown bill → null", () => {
    expect(buildBillDetail(rows, "nope")).toBeNull();
  });
});
