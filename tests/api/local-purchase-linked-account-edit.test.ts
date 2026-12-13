// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const state = vi.hoisted(() => ({
  row: {} as Record<string, unknown>,
  role: "super_admin",
  queries: [] as string[],
  race: false,
  fallbackFilters: [] as string[],
}));
vi.mock("@/lib/auth/session", () => ({
  ErpAuthError: class extends Error {},
  requireErpSession: async () => ({ roles: [state.role] }),
}));
vi.mock("@/lib/api/scope-middleware", () => ({ authorizeApiScope: vi.fn() }));
vi.mock("@/lib/api/branch-scope-guard", () => ({ assertBusinessCityBranch: vi.fn() }));
vi.mock("@/lib/api/supabase", () => ({ writeAuditLog: vi.fn() }));
vi.mock("@/lib/i18n/record-translation-sync", () => ({ syncRecordTranslations: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdminClient: () => ({
  from: () => {
    const query: any = {
      update: () => query,
      select: () => query,
      eq: (column: string) => { state.fallbackFilters.push(column); return query; },
      is: (column: string) => { state.fallbackFilters.push(column); return query; },
      maybeSingle: async () => ({ data: null, error: null }),
    };
    return query;
  },
}) }));
vi.mock("@/lib/db/local-postgres", () => ({
  withLocalPg: async (fn: any) => {
    const sql: any = async (strings: TemplateStringsArray) => {
      const query = strings.join("?");
      state.queries.push(query);
      if (query.includes("select id, country_id")) return [state.row];
      if (query.includes("update public.local_purchases")) return state.race ? [] : [state.row];
      return [];
    };
    sql.json = (value: unknown) => value;
    return fn(sql);
  },
}));
import { PATCH } from "@/app/api/erp/purchases/local-purchase/[id]/route";

const id = "11111111-1111-4111-8111-111111111111";
function edit(accounts: Record<string, unknown> = {}) {
  const request = new NextRequest("http://localhost/api/erp/purchases/local-purchase/" + id, {
    method: "PATCH",
    body: JSON.stringify({
      purchaseAccountNo: "DR-1", salesAccountNo: "CR-1", goodsName: "Walnuts",
      quantityKgs: 100, totalGrossWeight: 100, emptyKgs: 0, netWeight: 100,
      divideKgs: 10, numbers: 10, purchaseRate: 10, exchangeRate: 1,
      purchaseCost: 1000, finalCost: 1000, ...accounts,
    }),
  });
  return PATCH(request, { params: Promise.resolve({ id }) });
}
beforeEach(() => {
  state.row = {
    id, status: "posted", purchase_account_no: "DR-1", sales_account_no: "CR-1",
    broker_account_no: null, roznamcha_entry_id: "voucher", journal_entry_id: null,
  };
  state.role = "super_admin";
  state.queries = [];
  state.race = false;
  state.fallbackFilters = [];
});

describe("Local Purchase linked accounting guard", () => {
  it.each([
    { purchaseAccountNo: "DR-2" },
    { salesAccountNo: "CR-2" },
    { brokerAccountNo: "BROKER-2" },
  ])("blocks account changes before writing posted purchase or voucher (%j)", async (account) => {
    const result = await edit(account);
    expect(result.status).toBe(409);
    expect((await result.json()).error.code).toBe("LOCAL_PURCHASE_ACCOUNT_CORRECTION_REQUIRED");
    expect(state.queries.some((sql) => sql.includes("update public."))).toBe(false);
    expect(state.fallbackFilters).toEqual([]);
  });
  it("preserves the existing posted role restriction", async () => {
    state.role = "main_branch_admin";
    expect((await edit()).status).toBe(403);
    expect(state.queries.some((sql) => sql.includes("update public."))).toBe(false);
  });
  it("blocks mismatched linked but non-posted records", async () => {
    state.row.status = "accepted";
    expect((await edit({ salesAccountNo: "CR-2" })).status).toBe(409);
    expect(state.queries.some((sql) => sql.includes("update public."))).toBe(false);
  });
  it("preserves normal draft edits for branch admins", async () => {
    Object.assign(state.row, { status: "draft", roznamcha_entry_id: null });
    state.role = "main_branch_admin";
    expect((await edit({ purchaseAccountNo: "DR-2", salesAccountNo: "CR-2" })).status).toBe(200);
    expect(state.queries.some((sql) => sql.includes("update public.local_purchases"))).toBe(true);
  });
  it("leaves the authorized admin path for an unlinked accepted bill intact", async () => {
    Object.assign(state.row, { status: "accepted", roznamcha_entry_id: null });
    expect((await edit({ salesAccountNo: "CR-2" })).status).toBe(200);
  });
  it("fails closed if a concurrent posting wins before either write path", async () => {
    Object.assign(state.row, { status: "accepted", roznamcha_entry_id: null });
    state.race = true;
    expect((await edit({ salesAccountNo: "CR-2" })).status).toBe(409);
    expect(state.queries.some((sql) => sql.includes("and roznamcha_entry_id is null and journal_entry_id is null"))).toBe(true);
    expect(state.fallbackFilters).toEqual(["id", "deleted_at", "status", "roznamcha_entry_id", "journal_entry_id"]);
    expect(state.queries.some((sql) => sql.includes("update public.roznamcha"))).toBe(false);
  });
});
