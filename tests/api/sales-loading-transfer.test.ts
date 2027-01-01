import { NextRequest } from "next/server";
import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ query: vi.fn(), allow: vi.fn(), getSession: vi.fn(), transfer: vi.fn() }));
vi.mock("@/lib/auth/session", () => ({ requireErpSession: mocks.getSession, ErpAuthError: class extends Error {} }));
vi.mock("@/lib/api/scope-middleware", () => ({
  authorizeApiScope: mocks.allow,
  sessionSqlScope: () => ({ cityBranchIds: ["city-a"] }),
  sqlScopeCondition: (sql: any) => sql`o.city_branch_id = any(?)`,
}));
vi.mock("@/lib/services/purchase-lane-service", () => ({ transferSalesLoading: mocks.transfer }));
vi.mock("@/lib/db/local-postgres", () => {
  type Fragment = { text: string; values: unknown[] };
  const fragment = (input: unknown): input is Fragment => !!input && typeof input === "object" && "text" in input && "values" in input;
  const sql = (parts: TemplateStringsArray, ...args: unknown[]) => {
    const values = args.flatMap((a) => (fragment(a) ? a.values : [a]));
    const text = parts.reduce((s, part, i) => (!i ? part : s + (fragment(args[i - 1]) ? (args[i - 1] as Fragment).text : "?") + part), "");
    return /^\s*select l\.id/i.test(text) ? mocks.query(text, values) : { text, values };
  };
  return { withReadPg: (fn: (conn: typeof sql) => unknown) => fn(sql) };
});
import { POST } from "@/app/api/erp/sales/loading/[id]/transfer/route";
import { destinationRoute } from "@/lib/purchases/lane-rules";

const id = "278555ce-e7fc-4ad2-81be-61871064b7cf";
const orderId = "e73b8a60-042e-4ff5-a7e1-fce71c64a502";
const call = (transfer: unknown) => POST(new NextRequest(`http://test/api/erp/sales/loading/${id}/transfer`, { method: "POST", body: JSON.stringify({ transfer }) }), { params: Promise.resolve({ id }) });
beforeEach(() => { vi.clearAllMocks(); mocks.getSession.mockResolvedValue({ userId: "u1", roles: ["country_user"], isSuperAdmin: false }); });

it("transfers one loading to Remaining Payment under Sales scope and returns the Sales Remaining journal link for that booking and loading", async () => {
  mocks.query.mockResolvedValueOnce([{ id, sales_order_id: orderId, sales_order_no: "SO-1" }]);
  mocks.transfer.mockResolvedValueOnce({ id: "lane-1", from: "loaded", to: "assigned", laneId: "lane-1" });
  const res = await call({ type: "remaining_payment" });
  expect(res.status).toBe(200);
  expect(mocks.allow).toHaveBeenCalledWith(expect.anything(), { resource: "sales", action: "update" });
  expect(mocks.transfer).toHaveBeenCalledWith(expect.anything(), id, expect.objectContaining({ type: "remaining_payment" }));
  const link = new URL((await res.json()).data.destinationRoute, "http://x");
  expect(link.pathname).toBe("/dashboard/journal/sales-order-payment/remaining");
  expect(Object.fromEntries(link.searchParams)).toEqual({ orderId, salesOrderNo: "SO-1", source: "booking", fromLoading: "true", loadingRecordId: id });
});

it("is 404 for a loading outside the user's sales scope, before any lane write", async () => {
  mocks.query.mockResolvedValueOnce([]);
  expect((await call({ type: "remaining_payment" })).status).toBe(404);
  expect(mocks.transfer).not.toHaveBeenCalled();
});

it("rejects an unknown destination", async () => {
  expect((await call({ type: "somewhere_else" })).status).toBe(422);
  expect(mocks.transfer).not.toHaveBeenCalled();
});

it("keeps the old Sales route when no booking id is given (lane screen), and the new one with it", () => {
  expect(destinationRoute("remaining_payment", "sales_booking")).toBe("/dashboard/sales/sales-order");
  expect(destinationRoute("remaining_payment", "sales_booking", "SO-1", id, orderId)).toBe(`/dashboard/journal/sales-order-payment/remaining?orderId=${orderId}&salesOrderNo=SO-1&source=booking&fromLoading=true&loadingRecordId=${id}`);
});
