import { describe, expect, it } from "vitest";
import { redactLoadingRecords } from "@/lib/purchases/loading-redaction";
import {
  EXPORT_MODES,
  EXPORT_MODE_FIELDS,
  blankEntryValues,
  parseDestination,
  storedEntryFields,
  validateDestination,
  type LoadingEntryValues,
} from "@/lib/loading/entry-model";

/** The report_payload exactly as the loading-records POST stores it for a New Loading panel entry (view payload + the route's merged keys). */
function storedRecord(values: LoadingEntryValues) {
  const extra = storedEntryFields(values);
  return {
    id: "r1", loading_status: "loaded", loaded_quantity: 100, vehicle_no: values.truckNo,
    loaded_purchase_amount: 5000, exchange_rate: 3.67, payment_made: 1000, // financial columns the redaction must still remove
    report_payload: {
      sourceRecordId: "p1", entryCount: 1, action: "new_loading_entry", truckNo: values.truckNo,
      loadedQuantity: 100, loadingQuantity: 100, loadingDate: values.loadingDate, goodsName: "Walnuts", qtyName: "CARTON", quantityNo: 100,
      grossWeight: 1010, netWeight: 1000, blNumber: "", containerNumber: values.truckNo, sealNumber: "",
      goodsEntries: [{ goodsName: "Walnuts", quantityNo: 100, qtyName: "CARTON" }],
      ...(extra.truckName ? { truckName: extra.truckName } : {}),
      ...(extra.driverMobile ? { driverMobile: extra.driverMobile } : {}),
      ...(extra.truckId ? { truckId: extra.truckId } : {}),
      destination: extra.destination,
    },
  };
}

const base = (over: Partial<LoadingEntryValues>) => blankEntryValues("2026-12-05", {
  truckNo: "DXB 11111", truckName: "Truck A", driverName: "Ali", driverMobile: "+971500000002", truckId: "6f1c6b0e-0000-4000-8000-000000000001", quantity: "100", ...over,
});
const allExportFields = (mode: (typeof EXPORT_MODES)[number]) =>
  Object.fromEntries(EXPORT_MODE_FIELDS[mode].map((f) => [f.key, f.kind === "mobile" ? "+93700000001" : `${f.key}-value`]));

const variants: Array<[string, LoadingEntryValues]> = [
  ["warehouse", base({ destinationKind: "warehouse", warehouseId: "w1", warehouseName: "Main Warehouse", warehouseMobile: "+971500000001" })],
  ["warehouse (other)", base({ destinationKind: "warehouse", warehouseOther: true, warehouseName: "Kabul Store", warehouseMobile: "+93700000000" })],
  ["shift", base({ destinationKind: "shift", shiftToTruckNo: "DXB 22222", shiftToTruckName: "Truck B", shiftToDriverMobile: "+971500000003", shiftDate: "2026-12-06" })],
  ...EXPORT_MODES.map((mode): [string, LoadingEntryValues] => [`export by ${mode}`, base({ destinationKind: "export", exportMode: mode, exportFields: allExportFields(mode) })]),
];

describe("New Loading entry on a Purchase Booking loading record — redaction for a login without financial access", () => {
  it.each(variants)("keeps the whole %s destination and the truck keys", (_name, values) => {
    expect(validateDestination(values).ok).toBe(true);
    const rec = storedRecord(values);
    const [out] = redactLoadingRecords([rec], false) as Array<typeof rec>;
    expect(out.report_payload.destination).toEqual(rec.report_payload.destination);
    expect(parseDestination(out.report_payload.destination)).toEqual(rec.report_payload.destination);
    expect(out.report_payload).toMatchObject({ truckName: "Truck A", truckNo: "DXB 11111", driverMobile: "+971500000002", truckId: "6f1c6b0e-0000-4000-8000-000000000001" });
    expect(out.report_payload.goodsEntries).toEqual(rec.report_payload.goodsEntries);
    expect(out.report_payload.loadedQuantity).toBe(100);
  });

  it("still removes the money columns of the same record", () => {
    const [out] = redactLoadingRecords([storedRecord(variants[0][1])], false) as Array<Record<string, unknown>>;
    for (const col of ["loaded_purchase_amount", "exchange_rate", "payment_made"]) expect(out).not.toHaveProperty(col);
  });

  it("passes the record through untouched for a login with financial access", () => {
    const rec = storedRecord(variants[2][1]);
    expect(redactLoadingRecords([rec], true)).toEqual([rec]);
  });
});
