import { describe, expect, it, vi } from "vitest";
import {
  buildBillPipelines, buildQualityLots, fetchAllJournalRows, fmtDay, ledger, lotKeyOf, onTheWayRows, placeColumns, receivedRows, rowWeight, whereOf,
  type LotRow,
} from "@/lib/stock-journal/lot-reports";

/** Stock lot reports are a READ-ONLY regrouping of the Stock Journal rows. */
const ld = (over: Record<string, unknown> = {}) => ({ loadingPlace: "Mundra", receivingPlace: "Jebel Ali", loadedAt: "2026-12-14", arrivalDate: "2027-01-05", receivedAt: "2026-12-19", ...over }) as LotRow["loadingDetail"];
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
  // loading 1: 4,400 loaded in 2 containers -> 1,000 still at port, 2,000 confirmed into a warehouse, 1,200 sold, 200 into the store
  row({ id: "RV1", stage: "receiving", quantity: 1000, loadingRecordId: "L1", loadingRecordNo: "PLR-29", truckOrContainer: "TGHU1", blNumber: "BL-15", loadingDetail: ld() }),
  row({ id: "CF1", stage: "available", quantity: 2000, loadingRecordId: "L1", loadingRecordNo: "PLR-29", truckOrContainer: "TGHU1", blNumber: "BL-15", loadingDetail: ld(), transferId: "t1", transferNo: "SJ-1", warehouseName: "Al Quoz", confirmedAt: "2026-12-20" }),
  row({ id: "CF2", stage: "sold", quantity: 1200, loadingRecordId: "L1", loadingRecordNo: "PLR-29", truckOrContainer: "TGHU2", blNumber: "BL-15", loadingDetail: ld(), transferId: "t2", transferNo: "SJ-2", destinationType: "local_sales", customerName: "Al Baraka", salesOrderNo: "AE-S01-0021", confirmedAt: "2026-12-21", issuedAt: "2026-12-23" }),
  row({ id: "CF3", stage: "reserved", quantity: 200, loadingRecordId: "L1", loadingRecordNo: "PLR-29", truckOrContainer: "TGHU2", blNumber: "BL-15", loadingDetail: ld(), transferId: "t3", transferNo: "SJ-3", confirmedAt: "2026-12-22" }),
  // loading 2: 5,000 on the way
  row({ id: "TR2", stage: "transit", quantity: 5000, loadingRecordId: "L2", loadingRecordNo: "PLR-30", truckOrContainer: "TGHU3", blNumber: "BL-16", loadingDetail: ld({ loadedAt: "2026-12-22", receivedAt: null }) }),
  // same quality, local purchase, in the store
  row({ id: "LP1", sourceType: "local_purchase", sourceId: "lp1", lineKey: "LOT-1", billNumber: "LP-21", systemBillNumber: "LP-21", date: "2026-12-24", stage: "available", quantity: 600, bookedQuantity: 600, grossWeight: 30240, netWeight: 30000, transferNo: "GT-1", supplierName: "Dubai Nuts" }),
  // another quality
  row({ id: "X", productName: "Black Pepper", sourceId: "po2", billNumber: "AE-001-0042", systemBillNumber: "AE-001-0042", stage: "transit", quantity: 1800, bookedQuantity: 1800, loadingRecordId: "L3", truckOrContainer: "MSKU7", loadingDetail: ld() }),
  // same goods, other branch -> separate lot
  row({ id: "PK", cityBranchId: "b9", sourceId: "po9", billNumber: "PK-001-0008", systemBillNumber: "PK-001-0008", stage: "transit", quantity: 2000, bookedQuantity: 2000, loadingRecordId: "L9", truckOrContainer: "MSCU6" }),
];

describe("quality lots", () => {
  const lots = buildQualityLots(rows);
  const cashew = lots.find((l) => l.goods === "CASHEW KERNEL" && l.branchCode === "AE-DXB-01")!;

  it("groups goods + brand + size + origin + unit per branch, booking is not stock", () => {
    expect(lots).toHaveLength(3);
    expect(lotKeyOf(rows[1])).toBe(lotKeyOf(row({ productName: "cashew kernel " })));
    expect(cashew.bills).toEqual(["AE-001-0015", "LP-21"]);
    expect(cashew.lotNo).toBe("AE-001-0015");
  });

  it("IN = loaded + local purchase, OUT = sold, balance = IN − OUT", () => {
    expect(cashew.inQty).toBe(1000 + 2000 + 1200 + 200 + 5000 + 600);
    expect(cashew.outQty).toBe(1200);
    expect(cashew.balance).toBe(cashew.inQty - 1200);
    expect(cashew.where).toEqual({ transit: 5000, port: 1000, warehouse: 2000, store: 800 });
  });

  it("balance weight is the row's share of the booked line weight", () => {
    expect(rowWeight(rows[1], 1000)).toEqual({ gross: 50400, net: 50000 });
    expect(rowWeight(rows[6], 300)).toEqual({ gross: 15120, net: 15000 });
  });

  it("events: one IN per loading, an arrival MOVE, Confirm-Stock MOVEs and SALEs; moves never change the total", () => {
    const ev = cashew.events;
    const ins = ev.filter((e) => e.kind === "in");
    expect(ins.map((e) => e.qty).sort((a, b) => a - b)).toEqual([600, 4400, 5000]);
    expect(ins.find((e) => e.qty === 4400)!.containers).toEqual(["TGHU1", "TGHU2"]);
    const arr = ev.find((e) => e.doc === "receiving")!;
    expect(arr.qty).toBe(4400);
    expect(arr.to?.name).toBe("Jebel Ali");
    expect(ev.filter((e) => e.doc === "confirm")).toHaveLength(3);
    const sale = ev.find((e) => e.kind === "sale")!;
    expect(sale).toMatchObject({ qty: 1200, entryNo: "AE-S01-0021", party: "Al Baraka", date: "2026-12-23" });
    expect(sale.from?.kind).toBe("store");
    expect(ev[ev.length - 1].balance).toBe(cashew.balance);
    // dates are in order
    const dates = ev.map((e) => e.date ?? "9999");
    expect([...dates].sort()).toEqual(dates);
  });

  it("per place: IN − OUT of that place equals the matrix cell", () => {
    for (const { place, qty } of cashew.places.values()) {
      const evs = ledger(cashew.events, place.key);
      expect(evs[evs.length - 1].balance).toBe(qty);
    }
    expect(placeColumns(lots).map((p) => p.kind)).toEqual(["transit", "port", "warehouse", "store"]);
  });

  it("where a row is now", () => {
    expect(whereOf(rows[0])).toBeNull();
    expect(whereOf(rows[1])?.kind).toBe("port");
    expect(whereOf(rows[2])?.place?.name).toBe("Al Quoz");
    expect(whereOf(rows[3])?.kind).toBe("sold");
    expect(whereOf(row({ stage: "transit", stockStatus: "at_port", loadingDetail: ld() }))?.kind).toBe("port");
  });
});

describe("bill pipeline", () => {
  const p = buildBillPipelines(rows).find((b) => b.sourceId === "po1")!;
  it("booked once per line; loaded = on the way + received; in hand = received − sold", () => {
    expect(p.booked).toBe(10000);
    expect(p.notLoaded).toBe(1000);
    expect(p.loaded.qty).toBe(9400);
    expect(p.onTheWay).toEqual({ qty: 5000, containers: 1 });
    expect(p.received).toEqual({ qty: 4400, containers: 2 });
    expect(p.sold).toEqual({ qty: 1200, containers: 1 });
    expect(p.inHand.qty).toBe(p.received.qty - p.sold.qty);
    expect(p.loaded.qty).toBe(p.onTheWay.qty + p.received.qty);
  });
  it("registers", () => {
    expect(receivedRows(rows).map((r) => r.id)).toEqual(["RV1", "CF1", "CF2", "CF3", "LP1"]);
    expect(onTheWayRows(rows).map((r) => r.id)).toEqual(["TR2", "X", "PK"]);
  });
});

describe("helpers", () => {
  it("fmtDay", () => {
    expect(fmtDay("2026-12-14T10:00:00Z")).toBe("14/12/2026");
    expect(fmtDay(null)).toBe("—");
  });
  it("pages through the journal API", async () => {
    const page = (n: number, total: number) => ({ ok: true, json: async () => ({ ok: true, data: { rows: [{ id: `r${n}` }], pagination: { totalPages: total } } }) });
    const f = vi.fn().mockResolvedValueOnce(page(1, 2)).mockResolvedValueOnce(page(2, 2));
    const out = await fetchAllJournalRows("en", f as unknown as typeof fetch);
    expect(out.map((r) => r.id)).toEqual(["r1", "r2"]);
    expect(String(f.mock.calls[1][0])).toContain("page=2");
    expect(String(f.mock.calls[0][0])).toContain("view=rows");
  });
});
