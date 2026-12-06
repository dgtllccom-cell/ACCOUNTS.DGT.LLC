import { NextRequest } from "next/server";
import { beforeEach, expect, it, vi } from "vitest";
import { DELETE, PATCH } from "@/app/api/erp/sales/loading/[id]/route";

const mocks = vi.hoisted(() => ({ query: vi.fn(), allow: vi.fn(), getSession: vi.fn() }));
vi.mock("@/lib/auth/session", () => ({ requireErpSession: mocks.getSession, ErpAuthError: class extends Error {} }));
vi.mock("@/lib/api/scope-middleware", () => ({
  authorizeApiScope: mocks.allow,
  sessionSqlScope: () => ({ cityBranchIds: ["city-a"] }),
  sqlScopeCondition: (sql: any, scope: { cityBranchIds: string[] }) => sql`o.city_branch_id = any(${scope.cityBranchIds}::uuid[])`,
}));
vi.mock("@/lib/db/local-postgres", () => {
  type Fragment = { text: string; values: unknown[] };
  const fragment = (input: unknown): input is Fragment => !!input && typeof input === "object" && "text" in input && "values" in input;
  const sql = (parts: TemplateStringsArray, ...args: unknown[]) => {
    const values = args.flatMap((a) => (fragment(a) ? a.values : [a]));
    const text = parts.reduce((s, part, i) => (!i ? part : s + (fragment(args[i - 1]) ? (args[i - 1] as Fragment).text : "?") + part), "");
    return /^\s*(select l\.id|select goods|select 1|select transfer_destination|insert|update|delete)/i.test(text) ? mocks.query(text, values) : { text, values };
  };
  sql.begin = (fn: (conn: typeof sql) => unknown) => fn(sql);
  sql.json = (val: unknown) => JSON.stringify(val);
  return { withLocalPg: (fn: (conn: typeof sql) => unknown) => fn(sql) };
});

const id = "278555ce-e7fc-4ad2-81be-61871064b7cf";
const orderId = "e73b8a60-042e-4ff5-a7e1-fce71c64a502";
const saved = { id, entry_no: 2, sales_order_id: orderId, container_number: "MSKU1234567", container_type: "40 FT", loading_date: "2026-12-04", received_date: null,
  details: { bl: "BL1", seal: "S1" }, goods: [{ line: 0, quantity: 800, gross: 1, net: 1 }], sales_order_no: "SO-1", city_branch_id: "city-a",
  form_data: { form: { paymentType: "Cash" }, transferTrace: { paymentKind: "cash" }, goodsEntries: [{ goodsName: "Cashew", qtyNo: 1300 }] } };
const container = (quantity: number, containerNumber = "MSKU1234567") => ({ containerNumber, containerType: "40 FT", loadingDate: "2026-12-04", transportMode: "By Sea",
  bl: "BL1", blDate: "2026-12-04", vessel: "MSC ANNA", seal: "S1", tare: "100", items: [{ line: 0, quantity, gross: 1100, net: 1000 }] });
const req = (method: string, body?: unknown) => new NextRequest(`http://test/api/erp/sales/loading/${id}`, { method, body: body ? JSON.stringify(body) : undefined });
const ctx = { params: Promise.resolve({ id }) };
const admin = { userId: "11111111-1111-4111-8111-111111111111", fullName: "Branch Admin", roles: ["city_branch_admin"], isSuperAdmin: false };

beforeEach(() => { vi.clearAllMocks(); mocks.getSession.mockResolvedValue(admin); });

it("refuses edit and delete for a role outside Super / Country / Branch Admin, before any database work", async () => {
  mocks.getSession.mockResolvedValue({ ...admin, roles: ["staff_user"] });
  expect((await PATCH(req("PATCH", { container: container(500) }), ctx)).status).toBe(403);
  expect((await DELETE(req("DELETE"), ctx)).status).toBe(403);
  expect(mocks.query).not.toHaveBeenCalled();
});

it("edits a loading: the old quantity is free again (limit = remaining + old), keeps the number, stamps who updated it, audits", async () => {
  // 1,300 contract; another loading holds 500 → this one may go up to 800 (its old 800 is free again).
  mocks.query.mockResolvedValueOnce([saved]).mockResolvedValueOnce([]).mockResolvedValueOnce([{ goods: [{ line: 0, quantity: 500 }], container_number: "OTHER0000001" }])
    .mockResolvedValueOnce([]).mockResolvedValueOnce([{ id, entry_no: 2 }]).mockResolvedValueOnce([]);
  const res = await PATCH(req("PATCH", { container: container(800) }), ctx);
  expect(res.status).toBe(200);
  const update = mocks.query.mock.calls.find(([text]) => /^\s*update/i.test(text))!;
  expect(update[0]).not.toMatch(/entry_no\s*=/);
  expect(JSON.parse(update[1].find((v: unknown) => typeof v === "string" && v.includes("updatedBy")))).toMatchObject({ updatedByName: "Branch Admin", seal: "S1" });
  const audit = mocks.query.mock.calls.find(([text]) => text.includes("audit_logs"))!;
  expect(audit[0]).toContain("sales_loading.edit");
});

it("refuses an edit above remaining + old quantity and a container used by another loading", async () => {
  mocks.query.mockResolvedValueOnce([saved]).mockResolvedValueOnce([]).mockResolvedValueOnce([{ goods: [{ line: 0, quantity: 500 }], container_number: "OTHER0000001" }]);
  const over = await PATCH(req("PATCH", { container: container(801) }), ctx);
  expect(over.status).toBe(409);
  expect((await over.json()).error.code).toBe("OVERLOAD");
  mocks.query.mockReset();
  mocks.query.mockResolvedValueOnce([saved]).mockResolvedValueOnce([]).mockResolvedValueOnce([]).mockResolvedValueOnce([{ "?column?": 1 }]);
  const clash = await PATCH(req("PATCH", { container: container(100, "CAAU8020851") }), ctx);
  expect(clash.status).toBe(409);
  expect((await clash.json()).error.code).toBe("DUPLICATE_CONTAINER");
  expect(mocks.query.mock.calls.some(([text]) => /^\s*update/i.test(text))).toBe(false);
});

it("By Sea rules are re-checked on the server: container format and seal", async () => {
  const res = await PATCH(req("PATCH", { container: { ...container(10, "ABC123"), seal: "" } }), ctx);
  expect(res.status).toBe(422);
  expect(mocks.query).not.toHaveBeenCalled();
});

it("deletes a loading in scope and audits the old quantity; an unknown / out-of-scope one is 404", async () => {
  mocks.query.mockResolvedValueOnce([saved]).mockResolvedValueOnce([]).mockResolvedValueOnce([]).mockResolvedValueOnce([]);
  expect((await DELETE(req("DELETE"), ctx)).status).toBe(200);
  expect(mocks.query.mock.calls[2][0]).toMatch(/delete from public\.sales_loading_records/);
  expect(mocks.query.mock.calls[3][0]).toContain("sales_loading.delete");
  expect(JSON.parse(mocks.query.mock.calls[3][1].find((v: unknown) => typeof v === "string" && v.includes("quantity")))).toMatchObject({ quantity: 800, containerNumber: "MSKU1234567" });
  mocks.query.mockReset();
  mocks.query.mockResolvedValueOnce([]);
  expect((await DELETE(req("DELETE"), ctx)).status).toBe(404);
});

it("refuses edit and delete once the loading was transferred onward (its quantity is in the next module)", async () => {
  mocks.query.mockResolvedValueOnce([saved]).mockResolvedValueOnce([{ transfer_destination: "remaining_payment" }]);
  const edit = await PATCH(req("PATCH", { container: container(100) }), ctx);
  expect(edit.status).toBe(409);
  expect((await edit.json()).error.code).toBe("LOADING_TRANSFERRED");
  mocks.query.mockReset();
  mocks.query.mockResolvedValueOnce([saved]).mockResolvedValueOnce([{ transfer_destination: "own_branch" }]);
  expect((await DELETE(req("DELETE"), ctx)).status).toBe(409);
  expect(mocks.query.mock.calls.some(([text]) => /^\s*(update|delete)/i.test(text))).toBe(false);
});
