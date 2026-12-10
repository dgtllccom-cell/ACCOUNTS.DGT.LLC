import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { assertCompanyAccess, getCompanyUses } = vi.hoisted(() => ({
  assertCompanyAccess: vi.fn(async () => ({ id: "ok" })),
  getCompanyUses: vi.fn(async () => [
    { date: "2026-12-01", form: "purchase", partyType: "supplier", partyName: "PO-1", userName: "Fixture User", userRole: "branch_manager", branch: "Main" },
  ]),
}));
vi.mock("@/lib/auth/session", () => ({
  requireErpSession: async () => ({ isSuperAdmin: false, countryIds: ["pk"], roles: ["branch_manager"], userId: "actor" }),
}));
vi.mock("@/lib/api/scope-middleware", () => ({ authorizeApiScope: vi.fn() }));
vi.mock("@/lib/services/company-master-service", () => ({ assertCompanyAccess }));
vi.mock("@/lib/services/company-dashboard-service", () => ({ getCompanyUses }));

import { ApiClientError } from "@/lib/api/response";
import { GET } from "@/app/api/erp/companies/[id]/usage/route";

const ID = "11111111-1111-4111-8111-111111111111";
const call = (id: string) => GET(new NextRequest(`http://localhost/api/erp/companies/${id}/usage`), { params: Promise.resolve({ id }) });

beforeEach(() => vi.clearAllMocks());

describe("GET /api/erp/companies/[id]/usage (where-used, read-only)", () => {
  it("returns the company's uses after the scope check", async () => {
    const res = await call(ID);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(JSON.stringify(body)).toContain("PO-1");
    expect(assertCompanyAccess).toHaveBeenCalledWith(expect.anything(), ID);
    expect(getCompanyUses).toHaveBeenCalledWith(ID);
  });

  it("rejects a malformed id before touching the database", async () => {
    const res = await call("not-a-uuid");
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(res.status).toBeLessThan(500);
    expect(assertCompanyAccess).not.toHaveBeenCalled();
    expect(getCompanyUses).not.toHaveBeenCalled();
  });

  it("returns 404 and no usage for a company outside the caller's scope", async () => {
    assertCompanyAccess.mockRejectedValueOnce(new ApiClientError("Company not found", { status: 404, code: "NOT_FOUND" }));
    const res = await call(ID);
    expect(res.status).toBe(404);
    expect(getCompanyUses).not.toHaveBeenCalled();
  });
});
