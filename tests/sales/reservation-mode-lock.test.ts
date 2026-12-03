import { expect, it, vi } from "vitest";
import { syncSaleReservations } from "@/lib/services/goods-transfer-service";

const lotId = "12345678-1234-4234-8234-123456789001";
const warehouseId = "12345678-1234-4234-8234-123456789002";
const salesOrderId = "12345678-1234-4234-8234-123456789003";
const entry = { lotId, warehouseId, rack: "A/1", label: "North", qty: 1.2345 };
const key = `sale:${salesOrderId}:${lotId}:${warehouseId}:A/1:North`;
const row = { lot_id: lotId, source_warehouse_id: warehouseId, source_rack_bin: "A/1", source_location_label: "North",
  qty: "1.2345", status: "confirmed", purpose: "local_sale", idempotency_key: key };
const order = { salesOrderId, salesOrderNo: "TEST", countryId: null, userId: null, entries: [entry], mode: "local" as const };
function fakeLockedTx(rows: any[]) {
  return vi.fn(async (sql: TemplateStringsArray) => {
    const query = sql.join("?");
    if (/from public\.goods_transfers/.test(query) && /for update/.test(query)) return rows;
    if (/from public\.purchase_lots/.test(query) && /for update/.test(query)) return [{ id: lotId }];
    throw new Error("Unexpected stock mutation: " + query);
  });
}

it("refuses mode changes after locking any existing reservation, including removing its last line", async () => {
  const fromLocal = fakeLockedTx([row]);
  await expect(syncSaleReservations(fromLocal, { ...order, mode: "export" })).rejects.toMatchObject({ code: "MANAGED_SALE_MODE_LOCKED" });
  expect(fromLocal).toHaveBeenCalledTimes(1);
  const dispatched = fakeLockedTx([{ ...row, purpose: "export_customer" }]); // loading/transit retains confirmed transfer
  await expect(syncSaleReservations(dispatched, { ...order, entries: [] })).rejects.toMatchObject({ code: "MANAGED_SALE_MODE_LOCKED" });
  expect(dispatched).toHaveBeenCalledTimes(1);
});
it("refuses completed stock reservation edits after selecting under lock and before any mutation", async () => {
  const tx = fakeLockedTx([{ ...row, status: "completed" }]);
  await expect(syncSaleReservations(tx, order)).rejects.toMatchObject({ code: "MANAGED_STOCK_ALREADY_FINALIZED" });
  expect(tx).toHaveBeenCalledTimes(1);
});
it("keeps an unchanged valid exact decimal reservation with the same lot, location and purpose", async () => {
  const tx = fakeLockedTx([row]);
  await expect(syncSaleReservations(tx, order)).resolves.toEqual([row]);
  expect(tx).toHaveBeenCalledTimes(2);
});
it("fails safely on an old idempotency-key collision between distinct location tuples", async () => {
  const [a,b] = [{ ...entry, rack: "A:B", label: "C" }, { ...entry, rack: "A", label: "B:C" }];
  const untouched = fakeLockedTx([]);
  await expect(syncSaleReservations(untouched, { ...order, entries: [a,b] })).rejects.toMatchObject({ code: "MANAGED_LOT_PLACE_CONFLICT" });
  expect(untouched).not.toHaveBeenCalled();
  const prior = fakeLockedTx([{ ...row, source_rack_bin: a.rack, source_location_label: a.label, idempotency_key: `sale:${salesOrderId}:${lotId}:${warehouseId}:A:B:C` }]);
  await expect(syncSaleReservations(prior, { ...order, entries: [b] })).rejects.toMatchObject({ code: "MANAGED_LOT_PLACE_CONFLICT" });
  expect(prior).toHaveBeenCalledTimes(1);
});
