import { describe, expect, it } from "vitest";
import { buildQualityLots, type LotRow } from "@/lib/stock-journal/lot-reports";
import { cellDetail, cellValue, summarizeLots, type CellColumn } from "@/lib/stock-journal/lot-cell-detail";

/** Lot × Warehouse: the lines behind a clicked number always add up to it (READ-ONLY). */
const ld = (over: Record<string, unknown> = {}) => ({ loadingPlace: "Mundra", receivingPlace: "Jebel Ali", loadedAt: "2026-12-14", arrivalDate: "2027-01-05", receivedAt: "2026-12-19", ...over }) as LotRow["loadingDetail"];
const base: Partial<LotRow> = {
  sourceType: "purchase_booking", sourceId: "po1", lineKey: "0", billNumber: "AE-001-0015", systemBillNumber: "AE-001-0015", date: "2026-12-10",
  productName: "CASHEW KERNEL", brand: "Royal", size: "W320", origin: "India", unit: "CARTONS", bookedQuantity: 10000, grossWeight: 0, netWeight: 0,
  truckOrContainer: "", blNumber: "", loadingRecordId: null, loadingRecordNo: null, warehouseName: null, transferId: null, transferNo: null, destinationType: null,
  customerName: null, salesOrderNo: null, documentRef: null, confirmedAt: null, issuedAt: null, countryName: "UAE", branchName: "Dubai", supplierName: "Najeeb",
  cityBranchId: "b1", cityBranchCode: "AE-DXB-01", mainBranchCode: "AE-MAIN",
};
const row = (over: Partial<LotRow>) => ({ ...base, ...over }) as LotRow;

const rows: LotRow[] = [
  // loading 1 (B/L-15, 2 containers): 1,000 at port, 2,000 in Al Quoz, 1,200 sold
  row({ id: "RV1", stage: "receiving", quantity: 1000, loadingRecordId: "L1", loadingRecordNo: "PLR-29", truckOrContainer: "TGHU1", blNumber: "BL-15", loadingDetail: ld() }),
  row({ id: "CF1", stage: "available", quantity: 2000, loadingRecordId: "L1", loadingRecordNo: "PLR-29", truckOrContainer: "TGHU1", blNumber: "BL-15", loadingDetail: ld(), transferId: "t1", transferNo: "SJ-1", warehouseName: "Al Quoz", confirmedAt: "2026-12-20" }),
  row({ id: "CF2", stage: "sold", quantity: 1200, loadingRecordId: "L1", loadingRecordNo: "PLR-29", truckOrContainer: "TGHU2", blNumber: "BL-15", loadingDetail: ld(), transferId: "t2", transferNo: "SJ-2", warehouseName: "Al Quoz", customerName: "Al Baraka", salesOrderNo: "AE-S01-0021", confirmedAt: "2026-12-21", issuedAt: "2026-12-23" }),
  // loading 2 (B/L-16): 2,400 on the way, nothing received
  row({ id: "TR2", stage: "transit", quantity: 2400, loadingRecordId: "L2", loadingRecordNo: "PLR-30", truckOrContainer: "MSKU3", blNumber: "BL-16", loadingDetail: ld({ loadedAt: "2026-12-22", receivedAt: null }) }),
  // loading 3: 500 still on the way, 300 already at port (part arrived)
  row({ id: "TR3", stage: "transit", quantity: 500, loadingRecordId: "L3", loadingRecordNo: "PLR-31", truckOrContainer: "MSKU4", blNumber: "BL-17", loadingDetail: ld({ loadedAt: "2026-12-23" }) }),
  row({ id: "RV3", stage: "receiving", quantity: 300, loadingRecordId: "L3", loadingRecordNo: "PLR-31", truckOrContainer: "MSKU5", blNumber: "BL-17", loadingDetail: ld({ loadedAt: "2026-12-23" }) }),
];

const lot = buildQualityLots(rows)[0];

describe("cellDetail", () => {
  it("On the way: the loadings not yet received add up to the clicked number, with B/L and container nos.", () => {
    const d = cellDetail(lot, { kind: "place", placeKey: "transit" });
    expect(d.expected).toBe(2900);
    expect(d.lines[d.lines.length - 1].balance).toBe(2900);
    expect(d.fromRows).toBe(false);
    const l2 = d.lines.find((l) => l.entryNo === "PLR-30")!;
    expect(l2).toMatchObject({ kind: "in", doc: "loading", blNumber: "BL-16", containers: ["MSKU3"], inQty: 2400, status: "on_the_way" });
    const l3 = d.lines.find((l) => l.entryNo === "PLR-31" && l.kind === "in")!;
    expect(l3).toMatchObject({ status: "part", pending: 500 });
    expect(d.lines.find((l) => l.entryNo === "PLR-29" && l.kind === "in")!.status).toBe("received");
  });

  it("every place cell, Total IN, Sold and Lot balance reconcile with the matrix", () => {
    const cols: CellColumn[] = [...lot.places.keys()].map((k) => ({ kind: "place", placeKey: k }) as CellColumn)
      .concat([{ kind: "in" }, { kind: "sold" }, { kind: "balance" }]);
    for (const c of cols) {
      const d = cellDetail(lot, c);
      expect(d.lines.length).toBeGreaterThan(0);
      expect(d.lines[d.lines.length - 1].balance).toBe(cellValue(lot, c));
    }
  });

  it("Sold lists the sale lines (date, entry, customer); Total IN lists loadings only", () => {
    const sold = cellDetail(lot, { kind: "sold" });
    expect(sold.lines).toHaveLength(1);
    expect(sold.lines[0]).toMatchObject({ entryNo: "AE-S01-0021", party: "Al Baraka", outQty: 1200, status: "sold", date: "2026-12-23" });
    const ins = cellDetail(lot, { kind: "in" });
    expect(ins.lines.every((l) => l.kind === "in")).toBe(true);
    expect(ins.inTotal).toBe(lot.inQty);
  });

  it("falls back to the rows behind the number when the event history does not reconcile", () => {
    const broken = { ...lot, events: [] };
    const d = cellDetail(broken, { kind: "place", placeKey: "transit" });
    expect(d.fromRows).toBe(true);
    expect(d.lines.map((l) => l.inQty)).toEqual([2400, 500]);
    expect(d.lines[d.lines.length - 1].balance).toBe(2900);
    expect(d.lines.every((l) => l.status === "on_the_way")).toBe(true);
  });
});

describe("summarizeLots", () => {
  it("totals, received vs on the way and role-wise groups", () => {
    const sum = summarizeLots([lot], { groupOf: (l) => l.countryName, subOf: (l) => [l.branchCode] });
    expect(sum).toMatchObject({ lots: 1, inQty: lot.inQty, outQty: 1200, balance: lot.balance, onTheWay: 2900, received: lot.balance - 2900 });
    expect(sum.groups).toEqual([{ name: "UAE", balance: lot.balance, lots: 1, sub: 1 }]);
    const byPlace = summarizeLots([lot], { byPlace: (p) => p.kind });
    expect(byPlace.groups.reduce((a, g) => a + g.balance, 0)).toBe(lot.balance);
  });
});
