import { beforeEach, describe, expect, it, vi } from "vitest";
import { authorize } from "@/lib/permissions/middleware";
import type { ErpSession } from "@/lib/auth/session";
import { listLaneLoads } from "@/lib/services/purchase-lane-service";

const mock = vi.hoisted(() => ({ sql: vi.fn(), rows: [] as Record<string, unknown>[] }));
vi.mock("@/lib/db/local-postgres", () => ({ withLocalPg: (fn: (sql: unknown) => unknown) => fn(mock.sql), withReadPg: (fn: (sql: unknown) => unknown) => fn(mock.sql) }));
const uid = (n: number) => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
const country = uid(1), branch = uid(2), destination = uid(3), origin = uid(4), other = uid(5);
const scope = (city_branch_id: string) => ({ country_id: country, country_branch_id: branch, city_branch_id });
const account = (overrides: Partial<ErpSession> = {}) => ({
  isSuperAdmin: false, canViewFinancials: true, roles: ["accountant"], permissions: ["purchases:read"],
  userId: uid(20), countryIds: [country], countryBranchIds: [branch], cityBranchIds: [origin],
  assignments: [], operationalDomains: ["business"], ...overrides,
}) as unknown as ErpSession;
const linked = (num: number, city: string) => ({
  id: uid(num), source_type: "local_purchase", local_purchase_id: uid(100 + num), source_id: uid(100 + num),
  owner_city_branch_id: destination, lane_status: "loaded", lane_stock_qty: 50,
  payment_status: "completed", payment_condition: "Credit", payment_advance_percent: "15",
  expense_total: 750, _financial_source_scope: scope(city),
});

beforeEach(() => {
  mock.rows = [];
  mock.sql.mockReset();
  mock.sql.mockImplementation((parts: TemplateStringsArray) => {
    const query = parts.join("?").trim();
    if (query.startsWith("select l.*")) return Promise.resolve(mock.rows.map(row => ({ ...row })));
    if (query.startsWith("select id, purchase_currency")) return Promise.resolve([]);
    if (query.startsWith("select local_purchase_id, amount")) return Promise.resolve([]);
    return { query };
  });
  Object.assign(mock.sql, { unsafe: (v: string) => ({ v }) });
});

describe("P/S Lane list financial projection", () => {
  it("does not enrich or return financial fields to an operations-only viewer", async () => {
    mock.rows = [linked(10, origin)];
    const result = await listLaneLoads(account({ canViewFinancials: false, roles: ["city_operations_admin"] }));
    expect(result?.rows[0]).toMatchObject({ lane_status: "loaded", payment_details_visible: false });
    for (const field of ["payment_status", "payment_condition", "payment_advance_percent", "expense_total", "_financial_source_scope"]) {
      expect(result?.rows[0]).not.toHaveProperty(field);
    }
    expect(mock.sql.mock.calls.filter(c => c[0]?.join?.("").includes("from public.purchase_order_payments"))).toHaveLength(0);
  });

  it("scopes finance to the real bill, not the lane's destination, and reads only permitted IDs", async () => {
    mock.rows = [linked(10, origin), linked(11, other)];
    authorize(account(), { resource: "purchases", action: "read" });
    const result = await listLaneLoads(account());
    expect(result?.rows[0]).toMatchObject({ payment_details_visible: true, payment_status: "completed", expense_total: 750 });
    expect(result?.rows[1]).toMatchObject({ payment_details_visible: false });
    expect(result?.rows[1]).not.toHaveProperty("expense_total");
    expect(result?.rows[0]).not.toHaveProperty("_financial_source_scope");
    const lookup = mock.sql.mock.calls.find(c => c[0]?.join?.("").includes("from public.purchase_order_payments"));
    expect(lookup?.[1]).toEqual([uid(110)]);
  });

  it("does not reveal a bill even with finance visibility when bill module read permission is missing", async () => {
    mock.rows = [linked(10, origin)];
    expect((await listLaneLoads(account({ permissions: ["logistics:read"] })))?.rows[0].payment_details_visible).toBe(false);
  });
});
