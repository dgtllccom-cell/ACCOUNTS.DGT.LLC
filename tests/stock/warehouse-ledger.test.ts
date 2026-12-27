import { describe, expect, it } from "vitest";
import {
  billForMovement,
  filterLedgerMoves,
  buildWarehouseLedger,
  buildWarehouseLotLedger,
  formatUnitQty,
  linkWarehouseOutsToReceiptsFifo,
  numberWarehouseBills,
  shortDay,
  type WarehouseLedgerMovement,
} from "@/lib/stock/warehouse-ledger";

const mv = (id: string, date: string, direction: "in" | "out" | null, quantity: number, lotRef: string, unit = "BAG", document = id): WarehouseLedgerMovement =>
  ({ id, date, direction, quantity, unit, lotRef, goodsName: "Walnut Kernel", document, containerOrTruck: `C-${id}` });

const moves: WarehouseLedgerMovement[] = [
  mv("r1", "2026-11-20T08:00:00Z", "in", 1000, "LOT-1"),
  mv("r2", "2026-12-02T08:00:00Z", "in", 600, "LOT-1"),
  mv("c1", "2026-12-03T08:00:00Z", null, 0, "LOT-1"),
  mv("o1", "2026-12-05T08:00:00Z", "out", 1200, "LOT-1"),
  mv("r3", "2026-12-06T08:00:00Z", "in", 300, "LOT-2", "CARTON"),
  mv("o2", "2026-12-20T08:00:00Z", "out", 100, "LOT-2", "CARTON"),
  mv("o3", "2027-01-03T08:00:00Z", "out", 50, "LOT-1"),
];

describe("warehouse goods ledger", () => {
  it("opening = before From, running balance per unit, closing = opening + in − out; nothing after To", () => {
    const l = buildWarehouseLedger([...moves].reverse(), { dateFrom: "2026-12-01", dateTo: "2026-12-31" });
    expect(l.opening).toEqual([{ unit: "BAG", qty: 1000 }]);
    expect(l.rows.map((r) => [r.movement.id, r.inQty, r.outQty, r.balance, r.unit])).toEqual([
      ["r2", 600, 0, 1600, "BAG"],
      ["c1", 0, 0, 1600, "BAG"],
      ["o1", 0, 1200, 400, "BAG"],
      ["r3", 300, 0, 300, "CARTON"],
      ["o2", 0, 100, 200, "CARTON"],
    ]);
    expect(l.totalIn).toEqual([{ unit: "BAG", qty: 600 }, { unit: "CARTON", qty: 300 }]);
    expect(l.totalOut).toEqual([{ unit: "BAG", qty: 1200 }, { unit: "CARTON", qty: 100 }]);
    expect(l.closing).toEqual([{ unit: "BAG", qty: 400 }, { unit: "CARTON", qty: 200 }]);
    expect(formatUnitQty(l.closing)).toBe("400 BAG · 200 CARTON");
  });

  it("without dates the whole history is listed and the opening is empty", () => {
    const l = buildWarehouseLedger(moves);
    expect(l.opening).toEqual([]);
    expect(l.rows).toHaveLength(7);
    expect(l.rows.at(-1)?.balance).toBe(350);
  });

  it("lot-wise: came in, went out, balance and the billed amount of each lot per currency", () => {
    const bills = [
      { id: "b1", billNo: "WHB-AE-0001", currency: "aed", totalAmount: 500, lotRefs: ["LOT-1", "LOT-2"], lotAmounts: { "LOT-1": 420, "LOT-2": 80 } },
      { id: "b2", billNo: "WHB-AE-0002", currency: "AED", totalAmount: 90, lotRefs: ["LOT-2"] },
    ];
    const lots = buildWarehouseLotLedger(moves, bills, { dateFrom: "2026-12-01", dateTo: "2026-12-31" });
    expect(lots.map((l) => [l.lotRef, l.unit, l.opening, l.qtyIn, l.qtyOut, l.closing, l.firstIn, l.lastOut])).toEqual([
      ["LOT-1", "BAG", 1000, 600, 1200, 400, "2026-11-20", "2026-12-05"],
      ["LOT-2", "CARTON", 0, 300, 100, 200, "2026-12-06", "2026-12-20"],
    ]);
    expect(lots[0].billedByCurrency).toEqual([{ currency: "AED", amount: 420 }]);
    expect(lots[1].billedByCurrency).toEqual([{ currency: "AED", amount: 170 }]);
    expect(lots[1].bills.map((b) => b.billNo)).toEqual(["WHB-AE-0001", "WHB-AE-0002"]);
  });

  it("FIFO: a goods-out takes from the oldest goods-in receipt of the same lot first, then the next", () => {
    const links = linkWarehouseOutsToReceiptsFifo(moves);
    expect(links.o1).toEqual([
      { receiptId: "r1", date: "2026-11-20T08:00:00Z", entryRef: "r1", containerOrTruck: "C-r1", cameIn: 1000, takenQty: 1000, leftOfReceipt: 0 },
      { receiptId: "r2", date: "2026-12-02T08:00:00Z", entryRef: "r2", containerOrTruck: "C-r2", cameIn: 600, takenQty: 200, leftOfReceipt: 400 },
    ]);
    expect(links.o3).toEqual([expect.objectContaining({ receiptId: "r2", takenQty: 50, leftOfReceipt: 350 })]);
    expect(links.o2).toEqual([expect.objectContaining({ receiptId: "r3", takenQty: 100, leftOfReceipt: 200 })]);
  });

  it("FIFO never links across lots and leaves a goods-out without a lot unlinked", () => {
    const links = linkWarehouseOutsToReceiptsFifo([mv("in", "2026-12-01", "in", 10, "LOT-A"), mv("x", "2026-12-02", "out", 5, "LOT-B"), mv("y", "2026-12-03", "out", 5, "")]);
    expect(links).toEqual({});
  });

  it("production case (DAMAAN Warehouse, 22 → 24 Dec): the sale out links to the GT-2026-000001 receipt", () => {
    const links = linkWarehouseOutsToReceiptsFifo([
      mv("sale", "2026-12-24T07:14:41Z", "out", 2100, "LOT-2612-000002", "UNIT", "SO-00000002"),
      mv("gt", "2026-12-22T18:01:23Z", "in", 2100, "LOT-2612-000002", "UNIT", "GT-2026-000001"),
    ]);
    expect(links.sale).toEqual([expect.objectContaining({ entryRef: "GT-2026-000001", takenQty: 2100, leftOfReceipt: 0 })]);
  });

  it("bills are numbered per warehouse in the order they were made", () => {
    const n = numberWarehouseBills([
      { id: "c", billNo: "WHB-AE-0009", billDate: "2027-01-31" },
      { id: "a", billNo: "WHB-AE-0003", billDate: "2026-11-30" },
      { id: "b", billNo: "WHB-AE-0005", billDate: "2026-12-31" },
    ]);
    expect(n.map((b) => [b.id, b.seq])).toEqual([["a", 1], ["b", 2], ["c", 3]]);
    expect(shortDay("2026-12-07T10:00:00Z")).toBe("07/12/26");
  });
});


describe("warehouse window: Bill column and the in-account filter", () => {
  const bills = [
    { id: "n", billNo: "WHB-AE-0001", lotRefs: ["LOT-1"], dateFrom: "2026-11-01", dateTo: "2026-11-30" },
    { id: "d", billNo: "WHB-AE-0002", lotRefs: ["LOT-1", "LOT-2"], dateFrom: "2026-12-01", dateTo: "2026-12-31" },
  ];
  it("picks the bill of the same lot whose period holds the date, else the latest bill of that lot", () => {
    expect(billForMovement(bills, "LOT-1", "2026-11-20")?.id).toBe("n");
    expect(billForMovement(bills, "LOT-1", "2026-12-05")?.id).toBe("d");
    expect(billForMovement(bills, "LOT-2", "2026-10-01")?.id).toBe("d");
    expect(billForMovement(bills, "LOT-9", "2026-12-05")).toBeNull();
    expect(billForMovement(bills, "", "2026-12-05")).toBeNull();
  });
  it("filters by lot, goods, quality / brand and document; every word must match", () => {
    const list = [
      { ...mv("a", "2026-12-01", "in", 1, "LOT-1"), goodsName: "Walnut Kernel", detail: "Chile / 32mm" },
      { ...mv("b", "2026-12-02", "in", 1, "LOT-2"), goodsName: "Almond", detail: "Nonpareil" },
    ];
    expect(filterLedgerMoves(list, "walnut").map((m) => m.id)).toEqual(["a"]);
    expect(filterLedgerMoves(list, "lot-2 nonpareil").map((m) => m.id)).toEqual(["b"]);
    expect(filterLedgerMoves(list, "walnut nonpareil")).toEqual([]);
    expect(filterLedgerMoves(list, "  ")).toHaveLength(2);
  });
});
