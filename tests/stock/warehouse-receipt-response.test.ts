// @vitest-environment node
import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";

const fixture = vi.hoisted(() => {
  const transfer = {
    id: "6948665a-792a-493d-af97-015f7157da77",
    transfer_no: "GT-DEV-RECEIPT",
    status: "completed",
    local_purchase_id: "origin-purchase-uuid-is-private",
    transport: { driverPhone: "not-shared", details: "not-shared" },
    notes: "not-shared",
    cost_roznamcha_entry_id: "not-shared",
  };
  return { transfer, receive: vi.fn(), audit: vi.fn() };
});

vi.mock("@/lib/auth/session", () => ({ requireErpSession: async () => ({ userId: "destination-user" }) }));
vi.mock("@/lib/api/supabase", () => ({ writeAuditLog: fixture.audit }));
vi.mock("@/lib/api/scope-middleware", () => ({ authorizeApiScope: vi.fn() }));
vi.mock("@/lib/db/local-postgres", () => ({
  withLocalPg: async (fn: (sql: unknown) => Promise<unknown>) =>
    fn(Object.assign(async () => [{ id: fixture.transfer.id }], { begin: (fn: (tx: unknown) => unknown) => fn(async () => []) })),
}));
vi.mock("@/lib/services/goods-transfer-service", () => ({
  receiveTransfer: fixture.receive, advanceExportStock: vi.fn(), cancelTransfer: vi.fn(), postCostOfSales: vi.fn(),
}));
vi.mock("@/lib/services/warehouse-transfer-access", () => ({ assertWarehouseTransferAccess: vi.fn() }));
vi.mock("@/lib/api/response", () => ({
  apiOk: (data: unknown) => Response.json({ ok: true, data }),
  handleApiError: (e: Error) => Response.json({ ok: false, message: e.message }, { status: 500 }),
  ApiClientError: Error,
}));

import { POST } from "@/app/api/erp/goods-transfers/[id]/route";

describe("Warehouse receipt response for destination staff", () => {
  it.each([false, true])("returns only the receipt acknowledgement on fresh/replayed receipt (%s)", async (replayed) => {
    fixture.audit.mockClear();
    fixture.receive.mockResolvedValue({ transfer: fixture.transfer, replayed });
    const request = new NextRequest("http://localhost/api/erp/goods-transfers/" + fixture.transfer.id, {
      method: "POST",
      body: JSON.stringify({ action: "receive", unloading: { unloadingDate: "2026-12-08", receivedDate: "2026-12-08" } }),
    });
    const response = await POST(request, { params: Promise.resolve({ id: fixture.transfer.id }) });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      ok: true, data: { transfer: { id: fixture.transfer.id, transfer_no: fixture.transfer.transfer_no, status: "completed" }, replayed },
    });
    expect(fixture.audit).toHaveBeenCalledTimes(replayed ? 0 : 1);
  });
});
