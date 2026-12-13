import { beforeEach, describe, expect, it, vi } from "vitest";

const queue: unknown[][] = [];
const statements: string[] = [];
const createAccount = vi.fn();

// A tagged-template stand-in for the postgres client: nested fragments are not queries of their own.
const sql = (strings: TemplateStringsArray) => {
  const text = strings.join("?").replace(/\s+/g, " ").trim();
  if (!/^(select|insert|update)/i.test(text)) return text;
  statements.push(text);
  return Promise.resolve(queue.shift() ?? []);
};

vi.mock("@/lib/db/local-postgres", () => ({ withLocalPg: (fn: (s: unknown) => unknown) => fn(sql) }));
vi.mock("@/lib/services/form-serials", () => ({ allocateFormSerials: vi.fn(async () => ({})) }));
vi.mock("@/app/api/erp/accounting/accounts/route", () => ({ POST: (req: Request) => createAccount(req) }));

import { createBranchWarehouse } from "@/lib/branch-network/branch-warehouse";

const input = {
  countryId: "c", countryBranchId: "m", cityBranchId: "b" as string | null, branchName: "Karachi City Branch",
  branchCode: "PK-KHI-001", currency: "PKR", stateProvinceId: null, districtId: null, cityId: null,
  address: null, phone: null, actorId: null
};
const request = new Request("http://localhost/api/branch-management/city-branches", { method: "POST" });

beforeEach(() => {
  queue.length = 0;
  statements.length = 0;
  createAccount.mockReset();
  createAccount.mockResolvedValue(new Response(JSON.stringify({ data: { accountCode: "PK-KHI-WH-001" } }), { status: 201 }));
});

describe("automatic branch warehouse", () => {
  it("creates one warehouse and links a WH account of that branch", async () => {
    queue.push([], [], [{ id: "cat" }], [], [{ id: "w1" }]);
    const result = await createBranchWarehouse(request, input);
    expect(result).toEqual({ created: true, existed: false, warehouseId: "w1", accountCode: "PK-KHI-WH-001" });
    const body = await createAccount.mock.calls[0][0].json();
    expect(body).toMatchObject({ scope: "city_branch", cityBranchId: "b", category: "WH", warehouseId: "w1", operationalDomain: "business" });
  });

  it("uses the main-branch scope when there is no city branch", async () => {
    queue.push([], [], [], [], [{ id: "w2" }]);
    await createBranchWarehouse(request, { ...input, cityBranchId: null });
    const body = await createAccount.mock.calls[0][0].json();
    expect(body.scope).toBe("main_branch");
    expect(body.cityBranchId).toBeUndefined();
  });

  it("creates nothing for a branch that already has a warehouse account", async () => {
    queue.push([{ code: "PK-KHI-WH-001" }]);
    const result = await createBranchWarehouse(request, input);
    expect(result).toMatchObject({ created: true, existed: true });
    expect(createAccount).not.toHaveBeenCalled();
    expect(statements.some((s) => s.startsWith("insert"))).toBe(false);
  });

  it("reuses a warehouse left unlinked by a failed attempt and reports account errors", async () => {
    queue.push([], [{ id: "w3", linked: false }], []);
    createAccount.mockResolvedValue(new Response(JSON.stringify({ error: { message: "No permission" } }), { status: 403 }));
    const result = await createBranchWarehouse(request, input);
    expect(result).toEqual({ created: false, reason: "No permission" });
    expect(statements.some((s) => s.startsWith("insert"))).toBe(false);
  });
});
