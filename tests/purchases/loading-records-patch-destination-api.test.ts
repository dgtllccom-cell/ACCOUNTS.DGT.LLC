import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({ updated: [] as any[], touched: vi.fn(), quantity: false, downstream: false, bookingWrites: [] as any[] }));
vi.mock("@/lib/auth/session", () => ({
  requireErpSession: vi.fn(async () => ({ userId: "actor", isSuperAdmin: true, cityBranchIds: [], countryBranchIds: [], countryIds: [] })),
}));
vi.mock("@/lib/api/scope-middleware", () => ({ authorizeLogistics: vi.fn() }));
vi.mock("@/lib/api/supabase", () => ({ writeAuditLog: vi.fn() }));
vi.mock("@/lib/db/local-postgres", () => ({
  // `sql` is both the tagged template and the `sql(object)` row helper of postgres.js.
  withLocalPg: async (fn: (sql: unknown) => unknown) => {
    const sql: any = (first: any, ...values: any[]) => {
      if (!(Array.isArray(first) && "raw" in first)) return { __row: first };
      const text = first.join("?");
      if (/select \* from purchase_loading_records/.test(text)) {
        return Promise.resolve([{ id: "rec-1", loading_record_no: "PLR-1", vehicle_no: "DXB 11111", ...(mocks.quantity ? { purchase_order_id: "booking-1", loading_status: "loaded", loaded_quantity: 30 } : {}), country_id: null, country_branch_id: null, city_branch_id: null }]);
      }
      if (/select \* from purchase_orders/.test(text)) {
        return Promise.resolve([{ form_data: { workflow: { totalQuantity: 100 } } }]);
      }
      if (/as blocked/.test(text)) return Promise.resolve([{ blocked: mocks.downstream }]);
      if (/select loaded_quantity, report_payload/.test(text)) return Promise.resolve([{ loaded_quantity: 20 }]);
      if (/update purchase_orders/.test(text)) {
        mocks.bookingWrites.push(values[0]);
        return Promise.resolve([]);
      }
      if (/update purchase_loading_records/.test(text)) {
        mocks.touched();
        mocks.updated.push(values[0]?.__row);
        return Promise.resolve([{ id: "rec-1", loading_record_no: "PLR-1" }]);
      }
      return Promise.resolve([]);
    };
    sql.json = (value: unknown) => value;
    sql.begin = async (callback: (transaction: unknown) => unknown) => callback(sql);
    return fn(sql);
  },
}));
vi.mock("@/lib/api/response", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/response")>();
  return { ...actual, handleApiError: (error: unknown) => ({ error }), apiOk: (data: unknown) => data };
});

import { PATCH } from "@/app/api/erp/purchases/loading-records/[id]/route";

const patch = (body: Record<string, unknown>) =>
  PATCH({ json: async () => body, headers: { get: () => null } } as unknown as NextRequest, { params: Promise.resolve({ id: "6f1c6b0e-0000-4000-8000-000000000001" }) }) as Promise<any>;

beforeEach(() => {
  vi.clearAllMocks();
  mocks.updated.length = 0;
  mocks.bookingWrites.length = 0;
  mocks.quantity = false;
  mocks.downstream = false;
});

describe("PATCH /api/erp/purchases/loading-records/[id] — the destination an Edit Entry echoes back", () => {
  it.each([
    ["a warehouse with no name and no mobile", { kind: "warehouse", warehouse: {} }, ["warehouse.name", "warehouse.mobile"]],
    ["a shift back onto the entry's own truck", { kind: "shift", shift: { toTruckNo: "dxb 11111", toDriverMobile: "+971500000003" } }, ["shift.toTruckNo"]],
    ["an air export without AWB / airports", { kind: "export", export: { mode: "air", fields: {} } }, ["export.awbNo", "export.fromAirport", "export.toAirport"]],
  ])("refuses %s with a 400 and writes nothing", async (_name, destination, keys) => {
    const result = await patch({ reportPayload: { loadedQuantity: 10, destination } });
    expect(result.error).toMatchObject({ status: 400, code: "INVALID_DESTINATION" });
    expect(Object.keys(result.error.details.errors)).toEqual(keys);
    expect(mocks.touched).not.toHaveBeenCalled();
  });

  it("stores only the sanitised copy of a valid destination", async () => {
    await patch({
      reportPayload: {
        loadedQuantity: 10,
        destination: { kind: "warehouse", price: 5, warehouse: { id: "w1", name: "Main Warehouse", mobile: "+971500000001", evil: true } },
      },
    });
    expect(mocks.updated).toHaveLength(1);
    expect(mocks.updated[0].report_payload.destination).toEqual({ kind: "warehouse", warehouse: { id: "w1", name: "Main Warehouse", mobile: "+971500000001" } });
    expect(mocks.updated[0].report_payload.loadedQuantity).toBe(10);
  });

  it("refuses a present-but-unparseable destination instead of storing junk the Journal reader would trust", async () => {
    const result = await patch({ reportPayload: { loadedQuantity: 10, destination: "Kabul" } });
    expect(result.error).toMatchObject({ status: 400, code: "INVALID_DESTINATION" });
    expect(mocks.touched).not.toHaveBeenCalled();
  });

  it("drops an explicit null destination and stores the rest of the payload", async () => {
    await patch({ reportPayload: { loadedQuantity: 10, destination: null } });
    await patch({ reportPayload: { loadedQuantity: 10 } });
    expect(mocks.updated).toHaveLength(2);
    expect(mocks.updated[0].report_payload).toEqual({ loadedQuantity: 10 });
    expect(mocks.updated[1].report_payload).toEqual({ loadedQuantity: 10 });
  });
});

describe("PATCH Purchase Booking loading quantity", () => {
  it("updates the authoritative quantity, report and booking remainder together", async () => {
    mocks.quantity = true;
    await patch({ loadedQuantity: 35, reportPayload: { loadedQuantity: 35, balanceQuantity: 50 } });
    expect(mocks.updated).toHaveLength(1);
    expect(mocks.updated[0]).toMatchObject({
      loaded_quantity: 35, report_payload: { loadedQuantity: 35, balanceQuantity: 45 }
    });
    expect(mocks.bookingWrites[0]).toMatchObject({ workflow: { loadedQuantity: 55, remainingQuantity: 45 } });
  });

  it("rejects a quantity above the booking balance without writing", async () => {
    mocks.quantity = true;
    const result = await patch({ loadedQuantity: 81 });
    expect(result.error).toMatchObject({ status: 422, code: "LOADING_QUANTITY_EXCEEDS_REMAINING" });
    expect(mocks.touched).not.toHaveBeenCalled();
    expect(mocks.bookingWrites).toEqual([]);
  });

  it("does not rewrite a load with downstream movements or payments", async () => {
    mocks.quantity = true;
    mocks.downstream = true;
    const result = await patch({ loadedQuantity: 35 });
    expect(result.error).toMatchObject({ status: 409, code: "LOADING_QUANTITY_LOCKED" });
    expect(mocks.touched).not.toHaveBeenCalled();
    expect(mocks.bookingWrites).toEqual([]);
  });
});
