import { NextRequest } from "next/server";
import { beforeEach, expect, it, vi } from "vitest";
import { POST } from "@/app/api/erp/sales/orders/route";
import { PATCH } from "@/app/api/erp/sales/orders/[id]/route";

const mocks = vi.hoisted(() => ({ insert: vi.fn(), update: vi.fn(), from: vi.fn(), serial: vi.fn(), localPg: vi.fn(), stored: vi.fn() }));
vi.mock("@/lib/auth/session", async original => ({
  ...await original<typeof import("@/lib/auth/session")>(),
  getCurrentErpSession: async () => null,
  requireErpSession: async () => ({ preferredLanguage: "en", countryIds: [], countryBranchIds: [], cityBranchIds: [] }),
}));
vi.mock("@/lib/api/idempotency", () => ({
  acquireIdempotencyLock: async () => ({ acquired: true }), commitIdempotencySuccess: vi.fn(),
  releaseIdempotencyLock: vi.fn(), buildReplayedResponse: vi.fn(),
}));
vi.mock("@/lib/api/scope-middleware", () => ({ authorizeApiScope: vi.fn(), authorizeApiScopeEither: vi.fn() }));
vi.mock("@/lib/api/branch-scope-guard", () => ({ assertBusinessCityBranch: vi.fn() }));
vi.mock("@/lib/sales/booking-rules", () => ({
  assertBookingCurrency: vi.fn(), assertConfiguredSalesSettlement: vi.fn(),
  assertSalesWithinStock: vi.fn(), resolveSalesCountryCurrency: vi.fn(),
}));
vi.mock("@/lib/db/local-postgres", () => ({ getDbUrl: () => "", withReadPg: vi.fn(), withLocalPg: mocks.localPg }));
vi.mock("@/lib/services/form-serials", () => ({ allocateFormSerials: mocks.serial }));
vi.mock("@/lib/api/supabase", () => ({
  createApiSupabaseClient: async () => ({ from: mocks.from }),
  requireSupabaseData: mocks.stored, writeAuditLog: vi.fn(),
}));

const id = "12345678-1234-4234-8234-123456789001";
const managed = { managedLotId: id, managedWarehouseId: null, managedRack: "A/1", managedLabel: "North", saleSource: "lot", qtyNo: 3 };
const request = (method: string, goodsEntries: any[], suffix = "") => new NextRequest(`http://test/api/erp/sales/orders${suffix}`, {
  method, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ formData: { goodsEntries } }),
});
beforeEach(() => {
  vi.resetAllMocks();
  mocks.localPg.mockResolvedValue(null);
  const table = { select: () => table, eq: () => table, is: () => table, maybeSingle: () => table,
    insert: mocks.insert, update: mocks.update };
  mocks.from.mockReturnValue(table);
  mocks.stored.mockResolvedValue({ id, sales_status: "draft", form_data: { goodsEntries: [] } });
});
it("POST refuses before serial allocation, local insert or fallback insert when managed reservations are unavailable", async () => {
  const response = await POST(request("POST", [managed]));
  expect(response.status).toBe(503);
  expect(await response.json()).toMatchObject({ error: { code: "MANAGED_RESERVATION_STORAGE_UNAVAILABLE" } });
  expect(mocks.insert).not.toHaveBeenCalled();
  expect(mocks.localPg).not.toHaveBeenCalled();
  expect(mocks.serial).not.toHaveBeenCalled();
});
it("PATCH refuses before any order update/legacy fallback when reservation storage is unavailable", async () => {
  const response = await PATCH(request("PATCH", [managed], "/" + id), { params: Promise.resolve({ id }) });
  expect(response.status).toBe(503);
  expect(await response.json()).toMatchObject({ error: { code: "MANAGED_RESERVATION_STORAGE_UNAVAILABLE" } });
  expect(mocks.localPg).toHaveBeenCalledTimes(1);
  expect(mocks.update).not.toHaveBeenCalled();
});
