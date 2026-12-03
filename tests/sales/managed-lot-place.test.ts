import { afterEach, expect, it, vi } from "vitest";
const db = vi.hoisted(() => ({ reserve: vi.fn(), tx: vi.fn(), read: vi.fn() }));
vi.mock("@/lib/db/local-postgres", () => ({ withLocalPg: db.read }));
vi.mock("@/lib/services/goods-transfer-service", () => ({ finalizeSaleStock: vi.fn(), releaseSaleReservations: vi.fn(), syncSaleReservations: db.reserve }));
vi.mock("@/lib/sales/journal-sale-lots", () => ({ journalSaleLinesOf: () => [], releaseJournalLinksForOrder: vi.fn(), syncJournalLinksForOrder: vi.fn() }));

import { assertManagedSaleTransferStock, assertManagedLotSelections, assertReservationsReady, extractManagedEntries, reserveForOrder } from "@/lib/sales/managed-lot-sales";
import { managedFieldsFromPicker, managedLotReselectMessage } from "@/lib/sales/managed-lot-place";

const lot = "12345678-1234-4234-8234-123456789001";
const wh = "12345678-1234-4234-8234-123456789002";
const orderId = "12345678-1234-4234-8234-123456789003";
const canonical = { managedLotId: lot, managedWarehouseId: wh, managedRack: "A/1", managedLabel: "North",
  saleSource: "lot", qtyNo: 4, selectedLotId: `${lot}|${wh}|A/1|North` };
const data = (...goodsEntries: unknown[]) => ({ form: { saleMode: "local" }, goodsEntries });
const row = { lot_id: lot, source_warehouse_id: wh, source_rack_bin: "A/1", source_location_label: "North", purpose: "local_sale", qty: 4 };

afterEach(() => vi.resetAllMocks());

it("requires an exact picker place, including explicit no-warehouse places", () => {
  const item = { id: canonical.selectedLotId, lotId: lot, warehouseId: wh, rackBin: "A/1", placeLabel: "North", source: "lot" };
  expect(managedFieldsFromPicker(item)).toMatchObject({ managedLotId: lot, managedWarehouseId: wh, managedRack: "A/1" });
  expect(managedFieldsFromPicker({ ...item, id: lot })).toBeNull();
  expect(managedFieldsFromPicker({ ...item, warehouseId: null, id: `${lot}|-|A/1|North` })).toMatchObject({ managedWarehouseId: null });
  expect(managedFieldsFromPicker({ ...item, placeLabel: undefined })).toBeNull();
});

it("old bare managed IDs fail before reservation or transfer, while legacy and direct rows are unchanged", async () => {
  const old = data({ lotId: lot, saleSource: "lot", qtyNo: 4 });
  expect(() => assertManagedLotSelections(old)).toThrowError(expect.objectContaining({ code: "MANAGED_LOT_RESELECT_REQUIRED" }));
  expect(() => assertManagedLotSelections(data({ managedLotId: lot, qtyNo: 4 }))).toThrowError(expect.objectContaining({ code: "MANAGED_LOT_RESELECT_REQUIRED" }));
  expect(() => assertManagedLotSelections(data({ ...canonical, lotId: orderId }))).toThrowError(expect.objectContaining({ code: "MANAGED_LOT_RESELECT_REQUIRED" }));
  await expect(assertReservationsReady(orderId, old)).rejects.toMatchObject({ code: "MANAGED_LOT_RESELECT_REQUIRED" });
  await expect(reserveForOrder({ salesOrderId: orderId, salesOrderNo: null, formData: old, countryId: null, userId: null })).rejects.toMatchObject({ code: "MANAGED_LOT_RESELECT_REQUIRED" });
  const legacy = data({ lotId: "legacy-id", saleSource: "warehouse", stockLotNo: "WH-123", qtyNo: 4 }, { goodsName: "Direct", qtyNo: 1 });
  expect(extractManagedEntries(legacy).entries).toEqual([]);
  await expect(assertReservationsReady(orderId, legacy)).resolves.toBeUndefined();
  expect(db.read).not.toHaveBeenCalled();
});

it("reserves exactly the chosen lot and place", async () => {
  db.read.mockImplementation(fn => fn({ begin: (inside: any) => inside(db.tx) }));
  await reserveForOrder({ salesOrderId: orderId, salesOrderNo: null, formData: data(canonical), countryId: null, userId: null });
  expect(db.reserve).toHaveBeenCalledWith(db.tx, expect.objectContaining({ entries: [{ lotId: lot, warehouseId: wh, rack: "A/1", label: "North", qty: 4 }] }));
});

it("requires exact and balanced reservations per place with no excess or mismatched purpose", async () => {
  const tx = (rows: any[]) => (tmpl: TemplateStringsArray) => tmpl.join().includes("goods_transfers") ? rows : "";
  await expect(assertReservationsReady(orderId, data(canonical), tx([row]))).resolves.toBeUndefined();
  for (const rows of [[{ ...row, source_rack_bin: "A/2" }], [{ ...row, qty: 5 }], [{ ...row, qty: 3 }], [{ ...row, purpose: "export_customer" }], [row, { ...row, source_rack_bin: "A/2" }]]) {
    await expect(assertReservationsReady(orderId, data(canonical), tx(rows))).rejects.toMatchObject({ code: "STOCK_NOT_RESERVED" });
  }
});

it("refuses managed plus physical warehouse/local/transit on non-Local Sales only", () => {
  for (const physical of [
    { saleSource: "warehouse", lotNo: "warehouse-source" },
    { saleSource: "local", lotNo: "LP-123" },
    { saleSource: "in_transit", stockLotNo: "transit-source" },
    { lotNo: "PLR-123" },
  ]) {
    expect(() => assertManagedSaleTransferStock(data(canonical, physical), false)).toThrowError(expect.objectContaining({ code: "MANAGED_LEGACY_MIX_UNSUPPORTED" }));
    expect(() => assertManagedSaleTransferStock(data(canonical, physical), true)).not.toThrow();
    expect(() => assertManagedSaleTransferStock(data(physical), false)).not.toThrow();
  }
  expect(() => assertManagedSaleTransferStock(data(canonical, { goodsName: "Direct", qtyNo: 1 }), false)).not.toThrow();
  expect(() => assertManagedSaleTransferStock(data(canonical, { saleSource: "warehouse", lotNo: "WH-REF", journalTransferId: orderId }), false))
    .toThrowError(expect.objectContaining({ code: "MANAGED_LEGACY_MIX_UNSUPPORTED" }));
  const journal = { saleSource: "journal", stockLotNo: "WH-REF", journalTransferId: orderId, qtyNo: 4 };
  expect(() => assertManagedSaleTransferStock(data(canonical, journal), false)).not.toThrow();
});

it("requires exact four decimal quantities on managed rows without rounding or altering other sources", async () => {
  for (const qtyNo of [.00061, .00065, "0.100000000000000001", true, 0, Number.MAX_SAFE_INTEGER]) {
    expect(() => assertManagedLotSelections(data({ ...canonical, qtyNo }))).toThrowError(expect.objectContaining({ code: "INVALID_MANAGED_LOT_QUANTITY" }));
  }
  for (const qtyNo of [.0001, 1.2345, "0.10000", "37.8901"]) {
    expect(() => assertManagedLotSelections(data({ ...canonical, qtyNo }))).not.toThrow();
  }
  const secondPlace = { ...canonical, managedRack: "A/2", selectedLotId: `${lot}|${wh}|A/2|North`, qtyNo: .0002 };
  const first = { ...canonical, qtyNo: .0001 };
  expect(() => assertManagedLotSelections(data(first, first))).toThrowError(expect.objectContaining({ code: "DUPLICATE_MANAGED_LOT_PLACE" }));
  await expect(assertReservationsReady(orderId, data(first, secondPlace), ((tmpl: TemplateStringsArray) =>
    tmpl.join().includes("goods_transfers") ? [{ ...row, qty: .0001 }, { ...row, qty: .0002, source_rack_bin: "A/2" }] : ""))).resolves.toBeUndefined();
  expect(() => assertManagedLotSelections(data({ saleSource: "warehouse", lotNo: "WH-L", qtyNo: .00061 }))).not.toThrow();
});

it("provides distinct reselect prompts in all five supported languages", () => {
  const messages = ["en", "ur", "ar", "fa", "ps"].map(managedLotReselectMessage);
  expect(new Set(messages).size).toBe(5);
  expect(messages[0]).toBe("Reselect the exact stock lot and location before saving.");
});
