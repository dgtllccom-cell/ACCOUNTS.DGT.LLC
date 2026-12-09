import { describe, expect, it } from "vitest";
import { describeWarehouseReceiptMovements as project } from "../../lib/stock/warehouse-account-receipt-ledger";

const incoming = { id: "a", purchase_lot_id: "lot", qty_direction: "in", movement_date: "2026-12-01", quantity: 2500, movement_type: "STOCK_IN" };
const outgoing = { id: "b", purchase_lot_id: "lot", qty_direction: "out", movement_date: "2026-12-04", quantity: 400, movement_type: "TRANSFER" };

describe("warehouse account receipt movement projection", () => {
  it("uses real movements for separate quantities and actual source and destination dates", () => {
    const d = project([outgoing, incoming, { ...outgoing, id: "other", purchase_lot_id: "not-this-lot" }]);
    expect(d.traceability.receipts.a).toMatchObject({ cameIn: 2500, wentOut: 400, balance: 2100 });
    expect(d.traceability.receipts.a.allocations).toMatchObject([{ loadingId: "b", qtyOut: 400, leftAfter: 2100 }]);
    expect(d.dateOut.get("a")).toBe(outgoing.movement_date);
    expect(d.dateIn.get("b")).toBe(incoming.movement_date);
  });
  it("does not invent FIFO or fabricate an outbound date", () => {
    expect(project([incoming, { ...incoming, id: "a2" }, outgoing]).traceability.receipts).toEqual({});
    expect(project([incoming, { ...outgoing, quantity: 5000 }]).traceability.receipts).toEqual({});
    expect(project([incoming, { ...outgoing, qty_direction: null }]).traceability.receipts).toEqual({});
    expect(project([incoming]).dateOut.has("a")).toBe(false);
  });
});
