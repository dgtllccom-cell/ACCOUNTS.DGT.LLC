import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({ inserted: [] as any[], withDb: vi.fn() }));
vi.mock("@/lib/auth/session", () => ({
  requireErpSession: vi.fn(async () => ({ userId: "actor", isSuperAdmin: true, cityBranchIds: [], countryBranchIds: [], countryIds: [], preferredLanguage: "en" })),
}));
vi.mock("@/lib/api/scope-middleware", () => ({ authorizeLogistics: vi.fn(), authorizeApiScope: vi.fn(), enforceScopeFilter: vi.fn() }));
vi.mock("@/lib/api/supabase", () => ({ requireSupabaseData: vi.fn(), writeAuditLog: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdminClient: () => ({ rpc: async () => ({ data: "PLR-TEST-1", error: null }) }) }));
vi.mock("@/lib/i18n/record-translation-sync", () => ({ syncRecordTranslations: vi.fn() }));
vi.mock("@/lib/i18n/localize-records", () => ({ localizeRecordNames: vi.fn() }));
vi.mock("@/lib/db/local-postgres", () => ({
  // `sql` is both the tagged template and the `sql(object)` row helper of postgres.js — a load with no booking inserts one row.
  withLocalPg: async (fn: (sql: unknown) => unknown) => {
    mocks.withDb();
    const sql: any = (first: any, ...values: any[]) => {
      if (Array.isArray(first) && "raw" in first) { mocks.inserted.push(values[0]?.__row); return Promise.resolve([{ id: "new-id", loading_record_no: "PLR-TEST-1" }]); }
      return { __row: first };
    };
    return fn(sql);
  },
}));
vi.mock("@/lib/api/response", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/response")>();
  return { ...actual, handleApiError: (error: unknown) => ({ error }), apiCreated: (data: unknown) => ({ created: data }), apiOk: (data: unknown) => data };
});

import { POST } from "@/app/api/erp/purchases/loading-records/route";

const post = (body: Record<string, unknown>) => POST({ json: async () => body, headers: { get: () => null } } as unknown as NextRequest) as Promise<any>;
const load = (over: Record<string, unknown> = {}) => ({
  containerNumber: "DXB 11111", vehicleNo: "DXB 11111", loadingStatus: "loaded", loadedQuantity: 100, truckName: "Truck A", driverMobile: "+971500000002",
  reportPayload: { goodsEntries: [{ goodsName: "Walnuts", quantityNo: 100 }] }, ...over,
});
const warehouse = { kind: "warehouse", warehouse: { name: "Main Warehouse", mobile: "+971500000001" } };

beforeEach(() => { vi.clearAllMocks(); mocks.inserted.length = 0; });

describe("POST /api/erp/purchases/loading-records — destination of a New Loading entry", () => {
  it.each([
    // purchase loading asks only for the warehouse itself — its mobile is optional
    ["a warehouse with no name", { kind: "warehouse", warehouse: {} }, ["warehouse.name"]],
    ["a shift back onto the same truck", { kind: "shift", shift: { toTruckNo: "dxb  11111", toDriverMobile: "+971500000003" } }, ["shift.toTruckNo"]],
    // Purchase loading: export details are optional (completed at the Sale) — only the export mode is required.
    ["an export with no mode", { kind: "export", export: { fields: {} } }, ["export.mode"]],
    ["a destination of an unknown kind", { kind: "teleport" }, ["destination.kind"]],
    ["a null destination", null, ["destination.kind"]],
  ])("refuses %s with a 400 and writes nothing", async (_name, destination, keys) => {
    const result = await post(load({ destination }));
    expect(result.error).toMatchObject({ status: 400, code: "INVALID_DESTINATION" });
    expect(Object.keys(result.error.details.errors)).toEqual(keys);
    expect(mocks.withDb).not.toHaveBeenCalled();
    expect(mocks.inserted).toHaveLength(0);
  });

  it("stores only the sanitised destination plus the truck keys, as one row, never marked received", async () => {
    const result = await post(load({
      destination: { ...warehouse, price: 99, warehouse: { ...warehouse.warehouse, id: "w1", evil: true } },
      reportPayload: { goodsEntries: [{ goodsName: "Walnuts", quantityNo: 100 }], destination: { kind: "export", hacked: true } },
    }));
    expect(result.created).toEqual({ loadingRecordId: "new-id", loadingRecordNo: "PLR-TEST-1" });
    expect(mocks.inserted).toHaveLength(1);
    const row = mocks.inserted[0];
    expect(row.report_payload.destination).toEqual({ kind: "warehouse", warehouse: { id: "w1", name: "Main Warehouse", mobile: "+971500000001" } });
    expect(row.report_payload).toMatchObject({ truckName: "Truck A", driverMobile: "+971500000002" });
    expect(row.loading_status).toBe("loaded");
    expect(row.loaded_quantity).toBe(100);
    expect(row).not.toHaveProperty("receiving_warehouse_id");
  });

  it("drops a destination that only rode inside reportPayload (it was never validated)", async () => {
    await post(load({ reportPayload: { goodsEntries: [], destination: { kind: "export", hacked: true } } }));
    expect(mocks.inserted).toHaveLength(1);
    expect(mocks.inserted[0].report_payload).not.toHaveProperty("destination");
  });
});
