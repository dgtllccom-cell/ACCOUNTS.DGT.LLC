// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

/** Business and Shipping & Clearing records stay apart on the server, route by route. */
const h = vi.hoisted(() => ({ session: null as any, sql: [] as string[], tables: [] as { table: string; ops: any[] }[], rows: (_: string): any[] => [], db: (_: string): any => [] }));

function fakeSql(strings: any, ...values: any[]): any {
  if (typeof strings === "string") return { text: strings };
  if (!("raw" in strings)) return { text: "(list)" };
  const text = (strings as string[]).reduce((out, part, i) => out + part + (i < values.length ? (values[i]?.text ?? "?") : ""), "");
  return { text, catch: async () => [], then: (ok: any, no: any) => { h.sql.push(text); return Promise.resolve(h.rows(text)).then(ok, no); } };
}
fakeSql.unsafe = (text: string) => ({ text });
fakeSql.json = () => ({ text: "json" });
fakeSql.begin = (run: any) => run(fakeSql);
const supabase = () => ({
  rpc: async () => ({ data: null, error: null }),
  from: (table: string) => {
    const call = { table, ops: [] as any[] }; h.tables.push(call);
    const chain: any = new Proxy({}, { get: (_t, op: string) => {
      if (op === "then") return (ok: any, no: any) => {
        const one = call.ops.some(([o]: any[]) => o === "single" || o === "maybeSingle");
        const data = h.db(table);
        return Promise.resolve({ data: one ? data[0] ?? null : data, error: null }).then(ok, no);
      };
      return (...args: any[]) => { call.ops.push([op, ...args]); return chain; };
    } });
    return chain;
  },
});
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined, unstable_cache: (f: any) => f, revalidateTag: () => undefined }));
vi.mock("@/lib/auth/session", async (real) => ({ ...(await real<any>()), requireErpSession: async () => h.session, getCurrentErpSession: async () => h.session }));
vi.mock("@/lib/db/local-postgres", async (real) => ({ ...(await real<any>()), withLocalPg: async (run: any) => run(fakeSql), withReadPg: async (run: any) => run(fakeSql), getSharedPg: () => fakeSql }));
vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdminClient: supabase }));
vi.mock("@/lib/api/supabase", async (real) => ({ ...(await real<any>()), createApiSupabaseClient: async () => supabase(), writeAuditLog: async () => undefined }));
// handleApiError keeps a log of refused calls; it is not a read of the record
vi.mock("@/lib/services/enterprise-multilingual-service", async (real) => ({ ...(await real<any>()), recordEnterpriseMultilingualEvent: async () => undefined, saveVerifiedEnterpriseRecordTranslations: async () => undefined }));
vi.mock("@/lib/i18n/server", () => ({ getRequestLanguage: async () => "en" }));

const ID = "11111111-1111-4111-8111-111111111111";
const DUBAI = "22222222-2222-4222-8222-222222222222", KARACHI = "33333333-3333-4333-8333-333333333333", UAE = "44444444-4444-4444-8444-444444444444";
const ALL = ["purchases", "sales", "purchase_logistics", "shipping_records", "shipping", "reports", "inventory", "settings"].flatMap((r) => ["read", "create", "update", "delete", "approve"].map((a) => `${r}:${a}`));
const login = (domains: string[], extra: Record<string, unknown> = {}) => ({
  isSuperAdmin: false, userId: ID, roles: ["city_branch_admin"], permissions: ALL, countryIds: [UAE], countryBranchIds: [], cityBranchIds: [DUBAI], clearingAgentIds: [],
  shippingLineIds: [], assignments: [], operationalDomains: domains, canViewFinancials: true, preferredLanguage: "en", mobileProfile: "standard", ...extra,
});
const LOGINS = {
  shipping: () => login(["shipping"]), business: () => login(["business"]), both: () => login(["both"]), twoAssignments: () => login(["business", "shipping"]),
  superAdmin: () => ({ ...login(["business", "shipping"]), isSuperAdmin: true, roles: ["super_admin"] }),
  agentWithoutDomain: () => login(["business"], { roles: ["agent_user"] }),
};
const call = (route: any, method: string, query = "", body: any = {}) =>
  route[method](new NextRequest(`http://x/api/${query}`, { method, ...(method === "GET" || method === "DELETE" ? {} : { body: JSON.stringify(body) }) }), { params: Promise.resolve({ id: ID, legId: ID }) });
const touched = () => [...h.sql, ...h.tables.map((t) => t.table)];

beforeEach(() => { h.sql = []; h.tables = []; h.rows = () => []; h.db = () => []; });

const C = () => ({
  "clearing-agent/customer-order": [import("@/app/api/erp/clearing-agent/customer-order/route"), "GET POST"],
  "clearing-agent/customer-order/[id]": [import("@/app/api/erp/clearing-agent/customer-order/[id]/route"), "GET PATCH DELETE"],
  "clearing-agent/customer-order/[id]/workflow": [import("@/app/api/erp/clearing-agent/customer-order/[id]/workflow/route"), "GET POST"],
  "clearing-agent/customer-order/[id]/office-work": [import("@/app/api/erp/clearing-agent/customer-order/[id]/office-work/route"), "POST"],
  "clearing-agent/customer-order/[id]/bills": [import("@/app/api/erp/clearing-agent/customer-order/[id]/bills/route"), "POST"],
  "clearing-agent/customer-order/[id]/expense-transfer": [import("@/app/api/erp/clearing-agent/customer-order/[id]/expense-transfer/route"), "GET POST"],
  "legs/stage": [import("@/app/api/erp/clearing-agent/customer-order/[id]/legs/[legId]/stage/route"), "PATCH"],
  "legs/handoff": [import("@/app/api/erp/clearing-agent/customer-order/[id]/legs/[legId]/handoff/route"), "POST"],
  "legs/goods-verification": [import("@/app/api/erp/clearing-agent/customer-order/[id]/legs/[legId]/goods-verification/route"), "POST"],
  "legs/assign-truck-task": [import("@/app/api/erp/clearing-agent/customer-order/[id]/legs/[legId]/assign-truck-task/route"), "POST"],
  "legs/customs": [import("@/app/api/erp/clearing-agent/customer-order/[id]/legs/[legId]/customs/route"), "POST"],
  "clearing-agent/clearing-workspace": [import("@/app/api/erp/clearing-agent/clearing-workspace/route"), "GET"],
  "clearing-agent/import-loading": [import("@/app/api/erp/clearing-agent/import-loading/route"), "GET POST"],
  "clearing-agent/import-loading/[id]": [import("@/app/api/erp/clearing-agent/import-loading/[id]/route"), "PATCH DELETE"],
  "clearing-agent/transit-loading": [import("@/app/api/erp/clearing-agent/transit-loading/route"), "GET POST"],
  "clearing-agent/transit-loading/[id]": [import("@/app/api/erp/clearing-agent/transit-loading/[id]/route"), "PATCH DELETE"],
  "clearing-agent/truck-loading": [import("@/app/api/erp/clearing-agent/truck-loading/route"), "GET POST"],
  "clearing-agent/truck-loading/[id]": [import("@/app/api/erp/clearing-agent/truck-loading/[id]/route"), "PATCH DELETE"],
  "clearing-agent/transit-entry": [import("@/app/api/erp/clearing-agent/transit-entry/route"), "GET POST PATCH DELETE"],
  "clearing-agent/expense-accounts": [import("@/app/api/erp/clearing-agent/expense-accounts/route"), "GET PUT"],
  "clearing-agent/insurance-alerts": [import("@/app/api/erp/clearing-agent/insurance-alerts/route"), "GET"],
  "cross-stuffing": [import("@/app/api/erp/cross-stuffing/route"), "GET POST"],
  "cross-stuffing/[id]": [import("@/app/api/erp/cross-stuffing/[id]/route"), "GET PATCH DELETE"],
  "shipping-line/agent-entry": [import("@/app/api/erp/shipping-line/agent-entry/route"), "GET POST PATCH"],
  "shipping/line-records": [import("@/app/api/erp/shipping/line-records/route"), "GET POST"],
  "reports/route-border-insurance": [import("@/app/api/erp/reports/route-border-insurance/route"), "GET"],
  "reports/shipping-job-cost": [import("@/app/api/erp/reports/shipping-job-cost/route"), "GET"],
}) as Record<string, [Promise<any>, string]>;

const B = () => ({
  "purchases/lane": [import("@/app/api/erp/purchases/lane/route"), "GET POST"],
  "purchases/lane/[id]": [import("@/app/api/erp/purchases/lane/[id]/route"), "GET PATCH"],
  "purchases/lane/[id]/expenses": [import("@/app/api/erp/purchases/lane/[id]/expenses/route"), "POST PATCH"],
  "purchases/lane/[id]/payment-preview": [import("@/app/api/erp/purchases/lane/[id]/payment-preview/route"), "GET"],
  "purchases/loading-records": [import("@/app/api/erp/purchases/loading-records/route"), "GET"],
  "stock/ps-journal": [import("@/app/api/erp/stock/ps-journal/route"), "GET"],
  "stock/ps-journal/statement": [import("@/app/api/erp/stock/ps-journal/statement/route"), "GET"],
  "reports/stock-reports": [import("@/app/api/erp/reports/stock-reports/route"), "GET"],
}) as Record<string, [Promise<any>, string]>;

const isDomainRefusal = async (res: Response) => res.status === 403 && /domain|Business data|Shipping Line account/i.test(JSON.stringify(await res.clone().json()));

describe("Shipping & Clearing routes", () => {
  for (const [name, [mod, methods]] of Object.entries(C())) for (const method of methods.split(" ")) {
    it(`${method} ${name}: Business-only refused before any database access; shipping, both and Super Admin pass the gate`, async () => {
      const route = await mod;
      h.session = LOGINS.business();
      const res = await call(route, method);
      expect(res.status).toBe(403);
      expect((await res.json()).error.code).toBe("DOMAIN_FORBIDDEN");
      expect(touched()).toEqual([]);
      for (const who of ["shipping", "both", "twoAssignments", "superAdmin", "agentWithoutDomain"] as const) {
        h.session = LOGINS[who]();
        expect(await isDomainRefusal(await call(route, method)), who).toBe(false);
      }
    }, 60_000);
  }

  it("the mobile Field User keeps the truck loading form whatever the domain", async () => {
    const route: any = await import("@/app/api/erp/clearing-agent/truck-loading/route");
    h.session = login(["business"], { mobileProfile: "mobile_field", roles: ["staff_user"] });
    expect((await call(route, "GET")).status).toBe(200);
  });

  it("the shared BL read gives each side its own records", async () => {
    const route: any = await import("@/app/api/erp/shipping/bl-records/route");
    const filters = async (who: keyof typeof LOGINS) => {
      h.tables = []; h.session = LOGINS[who]();
      expect((await call(route, "GET")).status).toBe(200);
      return h.tables.filter((t) => t.table === "shipping_bl_records").flatMap((t) => t.ops.filter(([o]) => o === "or").map(([, v]) => v));
    };
    expect(await filters("business")).toEqual(["purchase_order_id.not.is.null,sales_order_id.not.is.null,loading_record_id.not.is.null"]);
    expect(await filters("shipping")).toEqual(["and(purchase_order_id.is.null,sales_order_id.is.null,loading_record_id.is.null),clearing_agent_id.not.is.null"]);
    expect(await filters("both")).toEqual([]);
    expect(await filters("superAdmin")).toEqual([]);
  });

  it("the data page refuses the shipping tables to a Business-only login", async () => {
    const route: any = await import("@/app/api/erp/data/table/route");
    const status = async (who: keyof typeof LOGINS) => { h.session = LOGINS[who](); return (await call(route, "GET", "?table=shipping_line_records")).status; };
    expect([await status("business"), await status("shipping"), await status("both"), await status("superAdmin")]).toEqual([403, 200, 200, 200]);
  });
});

describe("Business loading, order and stock routes", () => {
  for (const [name, [mod, methods]] of Object.entries(B())) for (const method of methods.split(" ")) {
    it(`${method} ${name}: Shipping-only refused before any database access; business, both and Super Admin pass the gate`, async () => {
      const route = await mod;
      // with the ordinary admin permissions, and with the operational permission alone
      for (const permissions of [ALL, ["purchase_logistics:read", "purchase_logistics:update", "inventory:read", "reports:read"]]) {
        h.sql = []; h.tables = []; h.session = { ...LOGINS.shipping(), permissions };
        expect((await call(route, method)).status).toBe(403);
        expect(touched()).toEqual([]);
      }
      for (const who of ["business", "both", "twoAssignments", "superAdmin"] as const) {
        h.session = LOGINS[who]();
        expect(await isDomainRefusal(await call(route, method).catch(() => new Response("{}"))), who).toBe(false);
      }
    }, 60_000);
  }

  it("loading records and lanes, every action: the operational permission alone is no way round the domain", async () => {
    const { authorizeLogistics } = await import("@/lib/api/scope-middleware");
    for (const action of ["read", "create", "update"]) for (const permissions of [ALL, [`purchase_logistics:${action}`]]) {
      const act = (who: keyof typeof LOGINS) => () => authorizeLogistics({ ...LOGINS[who](), permissions } as any, { action, cityBranchId: DUBAI });
      expect(act("shipping")).toThrow(/Business data/);
      for (const who of ["business", "both", "twoAssignments", "superAdmin"] as const) expect(act(who)).not.toThrow();
    }
  });

  it("one bill opened by its id: Shipping-only refused, the others allowed (purchase, sales, country timeline)", async () => {
    const { authorizeApiScopeEither } = await import("@/lib/api/scope-middleware");
    for (const resource of ["purchases", "sales"]) {
      const open = (who: keyof typeof LOGINS) => () => authorizeApiScopeEither(LOGINS[who]() as any, { resource, action: "read", source: { cityBranchId: DUBAI }, destination: null });
      expect(open("shipping")).toThrow(/Business data/);
      for (const who of ["business", "both", "twoAssignments", "superAdmin"] as const) expect(open(who)).not.toThrow();
    }
  });

  it("every stock journal action checks the domain of the login", async () => {
    const { assertRecordAccess } = await import("@/lib/services/stock-journal-service");
    const act = (who: keyof typeof LOGINS) => () => assertRecordAccess(LOGINS[who]() as any, "update", { country_id: UAE, city_branch_id: DUBAI });
    expect(act("shipping")).toThrow(/Business data/);
    for (const who of ["business", "both", "superAdmin"] as const) expect(act(who)).not.toThrow();
  });

  it("Arzi purchase & sales bills are refused to a Shipping-only login", async () => {
    const { financialModuleDenied } = await import("@/lib/permissions/middleware");
    const denied = (who: keyof typeof LOGINS) => financialModuleDenied(LOGINS[who]() as any, ["purchases", "sales"], "read");
    expect([denied("shipping"), denied("business"), denied("both"), denied("superAdmin")]).toEqual([true, false, false, false]);
  });

  it("due date of a bill: needs the right of its side and of its branch", async () => {
    const route: any = await import("@/app/api/erp/payment-tracking/due-date/route");
    let branch = DUBAI;
    h.rows = (q) => (/SELECT country_id, country_branch_id, city_branch_id/.test(q) ? [{ country_id: UAE, country_branch_id: null, city_branch_id: branch }] : [{ id: ID, form_data: {} }]);
    const save = async (session: any, module = "purchase") => { h.sql = []; h.session = session; const r = await call(route, "POST", "", { module, orderId: ID, agreedDueDate: "2027-01-10" }); return [r.status, h.sql.some((q) => /UPDATE public/.test(q))]; };
    for (const module of ["purchase", "sales"]) {
      expect(await save(LOGINS.shipping(), module)).toEqual([403, false]);
      expect(await save(login(["business"], { permissions: ["customers:read"] }), module)).toEqual([403, false]);
      for (const who of ["business", "both", "superAdmin"] as const) expect(await save(LOGINS[who](), module), who).toEqual([200, true]);
    }
    branch = KARACHI;
    expect(await save(LOGINS.business())).toEqual([403, false]);
  });
});

describe("shared lists show each side its own records", () => {
  for (const name of ["items", "summary"] as const) it(`smart-due/${name}`, async () => {
    const route: any = name === "items" ? await import("@/app/api/erp/smart-due/items/route") : await import("@/app/api/erp/smart-due/summary/route");
    const read = async (who: keyof typeof LOGINS) => {
      h.sql = []; h.session = LOGINS[who]();
      expect((await call(route, "GET")).status).toBe(200);
      const q = h.sql.filter((x) => x.includes("combined AS"));
      expect(q.length).toBeGreaterThan(0);
      return { business: q.every((x) => x.includes("SELECT * FROM purchases")), shipping: q.every((x) => !/WHERE FALSE AND (bl\.|sl\.)?deleted_at/.test(x)) };
    };
    expect(await read("shipping")).toEqual({ business: false, shipping: true });
    expect(await read("agentWithoutDomain")).toEqual({ business: false, shipping: true });
    expect(await read("business")).toEqual({ business: true, shipping: false });
    expect(await read("both")).toEqual({ business: true, shipping: true });
    expect(await read("superAdmin")).toEqual({ business: true, shipping: true });
  });

  it("smart-operations control checks", async () => {
    const { runControlChecks } = await import("@/lib/services/smart-operations-detectors");
    const run = async (who: keyof typeof LOGINS) => { const d = (await runControlChecks(LOGINS[who]() as any)).results.map((r) => r.detector); return [d.includes("overdue_payable"), d.includes("eta_passed_no_update"), d.includes("pending_approval")]; };
    expect(await run("shipping")).toEqual([false, true, true]);
    expect(await run("business")).toEqual([true, false, true]);
    expect(await run("both")).toEqual([true, true, true]);
    expect(await run("superAdmin")).toEqual([true, true, true]);
  });

  it("global search without report access", async () => {
    const { globalSearch } = await import("@/lib/search/global-search-service");
    const run = async (who: keyof typeof LOGINS) => {
      h.tables = [];
      await globalSearch({ ...LOGINS[who](), permissions: ["purchases:read", "shipping_records:read"] } as any, "abc", { modules: ["purchase_order", "shipping"] });
      const t = h.tables.map((x) => x.table);
      return [t.includes("purchase_orders"), t.some((x) => x.startsWith("shipping_"))];
    };
    expect(await run("shipping")).toEqual([false, true]);
    expect(await run("business")).toEqual([true, false]);
    expect(await run("agentWithoutDomain")).toEqual([false, true]);
    expect(await run("both")).toEqual([true, true]);
  });

  it("company page (Company 360)", async () => {
    const { getCompany360 } = await import("@/lib/services/company-master-service");
    h.rows = (q) => (/FROM public\.companies/i.test(q) ? [{ id: ID, name: "Co", country_id: UAE, company_status: "active" }] : []);
    const run = async (who: keyof typeof LOGINS) => {
      h.sql = [];
      await getCompany360(LOGINS[who]() as any, ID);
      const closed = (table: string) => /AND FALSE/.test(h.sql.find((q) => new RegExp(`FROM public\\.${table}|JOIN public\\.${table}`).test(q))!);
      return [!closed("purchase_orders"), !closed("clearing_customer_orders")];
    };
    expect(await run("shipping")).toEqual([false, true]);
    expect(await run("business")).toEqual([true, false]);
    expect(await run("both")).toEqual([true, true]);
    expect(await run("superAdmin")).toEqual([true, true]);
  });

  it("branch activity summary", async () => {
    const route: any = await import("@/app/api/erp/reports/activity-summary/route");
    const cb = "55555555-5555-4555-8555-555555555555";
    h.db = (t) => [{ id: t === "country_branches" ? cb : ID, name: "Dubai", country_id: UAE, country_branch_id: cb, created_at: "2026-12-01" }];
    const run = async (who: keyof typeof LOGINS) => { h.session = LOGINS[who](); const r = await call(route, "GET"); expect(r.status).toBe(200); const b = JSON.stringify(await r.json()); return [/"purchases":1/.test(b), /"ship[a-zA-Z]*":1/.test(b)]; };
    expect(await run("shipping")).toEqual([false, true]);
    expect(await run("business")).toEqual([true, false]);
    expect(await run("both")).toEqual([true, true]);
    expect(await run("superAdmin")).toEqual([true, true]);
  });
});

describe("branch scope of the clearing truck forms", () => {
  it("a login reaches its own branch, its own entries and old rows without any branch, never another branch", async () => {
    const { truckFormInScope } = await import("@/lib/api/truck-form-scope");
    const s = LOGINS.shipping() as any, other = "66666666-6666-4666-8666-666666666666";
    const row = (x: any) => ({ country_id: UAE, country_branch_id: null, city_branch_id: DUBAI, created_by: other, ...x });
    expect(truckFormInScope(s, row({}))).toBe(true);
    expect(truckFormInScope(s, row({ city_branch_id: KARACHI }))).toBe(false);
    expect(truckFormInScope(s, row({ city_branch_id: KARACHI, country_id: null }))).toBe(false);
    expect(truckFormInScope(s, row({ city_branch_id: KARACHI, created_by: ID }))).toBe(true);
    expect(truckFormInScope(s, row({ country_id: null, city_branch_id: null }))).toBe(true);
    expect(truckFormInScope(LOGINS.superAdmin() as any, row({ city_branch_id: KARACHI }))).toBe(true);
  });

  for (const name of ["import-loading", "transit-loading"] as const) it(`${name}: list, change and delete carry the scope rule`, async () => {
    const list: any = name === "import-loading" ? await import("@/app/api/erp/clearing-agent/import-loading/route") : await import("@/app/api/erp/clearing-agent/transit-loading/route");
    const one: any = name === "import-loading" ? await import("@/app/api/erp/clearing-agent/import-loading/[id]/route") : await import("@/app/api/erp/clearing-agent/transit-loading/[id]/route");
    h.session = LOGINS.shipping();
    expect((await call(list, "GET")).status).toBe(200);
    expect((await call(one, "PATCH")).status).toBe(404);
    expect((await call(one, "DELETE")).status).toBe(404);
    const own = h.sql.filter((q) => q.includes("_truck_loadings"));
    expect(own).toHaveLength(3);
    for (const q of own) expect(q).toContain("(city_branch_id = ANY(?::uuid[])");
  });

  it("truck-loading: another branch's record is not listed, changed or deleted", async () => {
    const list: any = await import("@/app/api/erp/clearing-agent/truck-loading/route");
    const one: any = await import("@/app/api/erp/clearing-agent/truck-loading/[id]/route");
    const wrote = () => h.tables.some((t) => t.ops.some(([o]) => o === "update"));
    const at = (city: string) => { h.tables = []; h.db = () => [{ id: ID, country_id: UAE, country_branch_id: null, city_branch_id: city, created_by: null }]; };
    h.session = LOGINS.shipping();
    at(KARACHI);
    expect((await (await call(list, "GET")).json()).records).toEqual([]);
    expect((await call(one, "PATCH")).status).toBe(404); expect((await call(one, "DELETE")).status).toBe(404);
    expect(wrote()).toBe(false);
    at(DUBAI);
    expect((await (await call(list, "GET")).json()).records).toHaveLength(1);
    expect((await call(one, "PATCH")).status).toBe(200); expect((await call(one, "DELETE")).status).toBe(200);
    expect(wrote()).toBe(true);
  });

  it("cross-stuffing list carries the scope rule", async () => {
    h.session = LOGINS.shipping();
    expect((await call(await import("@/app/api/erp/cross-stuffing/route"), "GET")).status).toBe(200);
    expect(h.sql[0]).toContain("e.city_branch_id = ANY(?::uuid[])");
  });
});
