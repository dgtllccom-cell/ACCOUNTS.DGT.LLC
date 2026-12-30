import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ existing: [] as Array<{ manual_reference_number: string; name: string }>, bodies: [] as any[], categoryPosts: [] as any[], hasCategory: true }));

vi.mock("@/lib/auth/session", () => ({ requireErpSession: vi.fn(async () => ({ userId: "u", isSuperAdmin: true, roles: [], permissions: [] })) }));
vi.mock("@/lib/api/scope-middleware", () => ({ authorizeApiScope: vi.fn() }));
vi.mock("@/lib/api/audit", () => ({ auditApiAction: vi.fn(async () => undefined) }));
vi.mock("@/lib/db/local-postgres", () => ({
  withLocalPg: async (fn: any) => fn(async (parts: TemplateStringsArray) => {
    const text = parts.join("?");
    if (text.includes("from public.account_categories")) return state.hasCategory ? [{ id: "33333333-3333-4333-8333-333333333333", code: "TRK" }] : [];
    if (text.includes("from public.countries")) return [{ id: "11111111-1111-4111-8111-111111111111" }];
    if (text.includes("from public.enterprise_accounts")) return state.existing;
    if (text.includes("from public.city_branches")) return [{ id: "22222222-2222-4222-8222-222222222222", country_id: "11111111-1111-4111-8111-111111111111", country_branch_id: null, local_currency: "PKR", operational_domain: "shipping" }];
    return [];
  })
}));
vi.mock("@/app/api/erp/account-categories/route", () => ({
  POST: vi.fn(async (req: Request) => { state.categoryPosts.push(await req.json()); return Response.json({ ok: true, data: { category: { id: "33333333-3333-4333-8333-333333333333", code: "TRK" } } }, { status: 201 }); })
}));
vi.mock("@/app/api/erp/accounting/accounts/route", () => ({
  POST: vi.fn(async (req: Request) => { state.bodies.push(await req.json()); return Response.json({ ok: true, data: { accountCode: "PK-CHM-TRK-001" } }, { status: 201 }); })
}));

import { NextRequest } from "next/server";
import { POST } from "@/app/api/erp/accounting/accounts/bulk-create/route";
import { enterpriseAccountCreateSchema } from "@/lib/api/erp-validation";

const branch = "22222222-2222-4222-8222-222222222222";
const row = (reference: string, name: string) => ({
  code: reference, name, kind: "asset", currency: "USD", cityBranchId: branch, manualReferenceNumber: reference,
  categoryCode: "TRK", categoryName: "Truck Driver", contacts: [{ type: "Mobile", value: "+92 300 3984500" }], names: { en: "Ameer" }
});
const send = async (accounts: unknown[]) => {
  const res = await POST(new NextRequest("http://x/api", { method: "POST", body: JSON.stringify({ scope: "city_branch", countryId: null, cityBranchId: branch, accounts }) }));
  return { status: res.status, json: await res.json() as any };
};

describe("bulk-create with a structured account list", () => {
  beforeEach(() => { state.existing = []; state.bodies = []; state.categoryPosts = []; state.hasCategory = true; });

  it("takes section, country and currency from the branch and keeps reference, category and contacts", async () => {
    const { json } = await send([row("NAC-825", "امیر (NAC-825)")]);
    expect(json.data).toMatchObject({ createdCount: 1, skippedCount: 0, failedCount: 0 });
    expect(json.data.created[0].issuedCode).toBe("PK-CHM-TRK-001");
    expect(state.bodies[0]).toMatchObject({
      scope: "city_branch", operationalDomain: "shipping", currency: "PKR", cityBranchId: branch, code: "AUTO", category: "TRK",
      manualReferenceNumber: "NAC-825", openingBalance: 0, contacts: [{ type: "Mobile", value: "+92 300 3984500" }], nameTranslations: { values: { en: "Ameer" } }
    });
    expect(enterpriseAccountCreateSchema.safeParse(state.bodies[0]).success).toBe(true);
    expect(state.categoryPosts).toHaveLength(0);
  });

  it("skips an account that is already in the branch, so the same file can be confirmed again", async () => {
    state.existing = [{ manual_reference_number: "nac-825", name: "امیر (NAC-825)" }];
    const { json } = await send([row("NAC-825", "امیر (NAC-825)"), row("TKB-547", "حضرت علی (TKB-547)")]);
    expect(json.data).toMatchObject({ createdCount: 1, skippedCount: 1 });
    expect(state.bodies.map((b) => b.manualReferenceNumber)).toEqual(["TKB-547"]);
  });

  it("adds a missing category once, through the category endpoint", async () => {
    state.hasCategory = false;
    await send([row("A1", "Account one"), row("A2", "Account two")]);
    expect(state.categoryPosts).toEqual([{ name: "Truck Driver", code: "TRK", operationalDomain: "shipping" }]);
    expect(state.bodies).toHaveLength(2);
  });
});
