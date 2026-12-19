// @vitest-environment node
/**
 * Issue #753 end to end: the real API routes and the real posting engine against a real (throw-away) PostgreSQL that carries
 * migration 20261279. Runs when INVESTMENT_TEST_DB is set — see scripts/investment/test-local-db.sh and the CI workflow.
 */
import { beforeAll, describe, expect, it, vi } from "vitest";
import postgres from "postgres";

const DB = process.env.INVESTMENT_TEST_DB ?? "";
const local = /@(localhost|127\.0\.0\.1)[:/]/.test(DB);
const state = vi.hoisted(() => ({ session: null as any }));
vi.mock("@/lib/auth/session", async (original) => ({ ...(await original<any>()), requireErpSession: async () => state.session, getCurrentErpSession: async () => state.session }));
vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdminClient: () => { throw new Error("no admin client in this test"); }, hasRealServiceRoleKey: () => false }));
vi.mock("@/lib/services/form-serials", () => ({ allocateFormSerials: async () => { throw new Error("not under test"); } }));
vi.mock("@/lib/services/translation-trigger-service", () => ({ translateMasterRecord: async () => undefined }));
vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => ({ get: () => undefined }) }));

describe.skipIf(!local)("Investment accounts API on PostgreSQL", { timeout: 60_000 }, () => {
  const ids: Record<string, string> = {};
  let sql: ReturnType<typeof postgres>;
  const session = (key: string, over: Record<string, unknown> = {}) => ({
    userId: ids[key], email: null, fullName: key, preferredLanguage: "en", roles: ["cashier"], permissions: ["roznamcha:read", "roznamcha:post"], assignments: [],
    countryIds: [], countryBranchIds: [], cityBranchIds: [], isSuperAdmin: false, clearingAgentIds: [], ledgerVisibility: "scoped", isShippingScoped: false,
    operationalDomains: ["business"], mobileProfile: "standard", mustChangePassword: false, isGlobalScope: false, shippingLineIds: [], canViewFinancials: true, ...over
  });
  const as = (key: string) => {
    const map: Record<string, any> = {
      super: session("super", { roles: ["super_admin"], isSuperAdmin: true, operationalDomains: ["both"] }),
      pkadmin: session("pkadmin", { roles: ["country_admin"], countryIds: [ids.pk], cityBranchIds: [ids.que, ids.chm] }),
      que: session("que", { cityBranchIds: [ids.que] }),
      chm: session("chm", { cityBranchIds: [ids.chm], operationalDomains: ["shipping"], roles: ["staff_user"] }),
      dei: session("dei", { cityBranchIds: [ids.dei] })
    };
    state.session = map[key];
  };
  const req = (method: string, body?: unknown, query = "") => {
    const r: any = new Request(`http://localhost/api/x${query}`, { method, body: body ? JSON.stringify(body) : undefined, headers: { "Content-Type": "application/json" } });
    r.nextUrl = new URL(r.url);
    return r;
  };
  const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
  const read = async (res: Response) => { const b = await res.json(); return { status: res.status, data: b.data ?? b, raw: JSON.stringify(b) }; };
  const list = async () => read(await (await import("@/app/api/erp/investment-accounts/route")).GET());
  const journal = async (id: string, q = "") => read(await (await import("@/app/api/erp/investment-accounts/[id]/journal/route")).GET(req("GET", undefined, q), ctx(id)));
  const save = async (id: string, visibility: string, grants: unknown[]) => read(await (await import("@/app/api/erp/investment-accounts/[id]/access/route")).PUT(req("PUT", { visibility, grants }), ctx(id)));
  const post = async (id: string, body: unknown) => read(await (await import("@/app/api/erp/investment-accounts/[id]/post/route")).POST(req("POST", body), ctx(id)));
  const grant = (b: "dei" | "chm" | "que", r: Partial<Record<"canRead" | "canPostDebit" | "canPostCredit" | "canViewHistory", boolean>>) =>
    ({ countryId: b === "dei" ? ids.ae : ids.pk, cityBranchId: ids[b], canRead: false, canPostDebit: false, canPostCredit: false, canViewHistory: false, ...r });
  const today = (c: string) => sql`select public.investment_business_date(${ids[c]}::uuid)::text d`.then((r) => r[0].d as string);
  const entry = async (branch: string, direction: string, amount: number, country = "pk") => ({ cityBranchId: ids[branch], direction, amount, entryDate: await today(country), description: "TEST ENTRY" });

  beforeAll(async () => {
    process.env.DATABASE_URL = DB;
    sql = postgres(DB, { max: 1, ssl: false });
    // load the routes once up front, so a slow first compile cannot eat into a test's time
    await Promise.all([
      import("@/app/api/erp/investment-accounts/route"), import("@/app/api/erp/investment-accounts/[id]/journal/route"),
      import("@/app/api/erp/investment-accounts/[id]/access/route"), import("@/app/api/erp/investment-accounts/[id]/post/route")
    ]);
    for (const [k, code] of [["que", "PAK-QUE-001"], ["chm", "PAK-CHM-SHIP-01"], ["dei", "UAE-DEI-001"]] as const) {
      const [b] = await sql`select id, country_id, country_branch_id from city_branches where code = ${code}`;
      ids[k] = b.id; ids[k + "Mb"] = b.country_branch_id; ids[k === "dei" ? "ae" : "pk"] = b.country_id;
    }
    const users: Array<[string, string, string | null, string | null, string | null, string]> = [
      ["super", "super_admin", null, null, null, "both"], ["pkadmin", "country_admin", ids.pk, null, null, "business"], ["queUser", "cashier", ids.pk, ids.queMb, ids.que, "business"],
      ["chmUser", "staff", ids.pk, ids.chmMb, ids.chm, "shipping"], ["deiUser", "cashier", ids.ae, ids.deiMb, ids.dei, "business"]
    ];
    const branchIds = { que: ids.que, chm: ids.chm, dei: ids.dei };
    for (const [key, role, c, m, b, domain] of users) {
      const [u] = await sql`insert into profiles (id, full_name) values (gen_random_uuid(), ${key}) returning id`;
      await sql`insert into user_role_assignments (user_id, role, country_id, country_branch_id, city_branch_id, is_active, operational_domain) values (${u.id}, ${role}, ${c}, ${m}, ${b}, true, ${domain})`;
      ids["u_" + key] = u.id;
    }
    ids.super = ids.u_super; ids.pkadmin = ids.u_pkadmin;
    for (const [key, name, branch, domain] of [["naj", "Najeebullah Investment Account", "que", "business"], ["nas", "Naseebullah Investment Account", "chm", "shipping"]] as const) {
      const [a] = await sql`insert into enterprise_accounts (scope, country_id, country_branch_id, city_branch_id, code, name, kind, currency, status, operational_domain, category, account_number)
        values ('city_branch', ${ids.pk}, ${ids[branch + "Mb"]}, ${ids[branch]}, ${"T-" + key}, ${name}, 'equity', 'PKR', 'active', ${domain}, 'AN', ${"ACC-" + key}) returning id`;
      await sql`insert into ledgers (scope, country_id, country_branch_id, city_branch_id, code, name, currency, is_active, enterprise_account_id, normal_balance) values ('city_branch', ${ids.pk}, ${ids[branch + "Mb"]}, ${ids[branch]}, ${"L-" + key}, ${name}, 'PKR', true, ${a.id}, 'credit')`;
      ids[key] = a.id;
    }
    // the branch keys above are branches; sessions need the users
    const original = { ...branchIds };
    Object.assign(ids, { queB: original.que, chmB: original.chm, deiB: original.dei });
    const make = (u: string, b: string, over: Record<string, unknown>) => ({ ...session("super"), userId: ids[u], cityBranchIds: [b], ...over });
    Object.assign(sessions, {
      que: make("u_queUser", ids.que, {}), dei: make("u_deiUser", ids.dei, {}),
      chm: make("u_chmUser", ids.chm, { operationalDomains: ["shipping"], roles: ["staff_user"] })
    });
  }, 120_000);
  const sessions: Record<string, any> = {};
  const login = (key: string) => { if (sessions[key]) state.session = { ...sessions[key] }; else as(key); };
  const codes = async () => (await list()).data.accounts.map((a: any) => a.code).sort();

  it("shows each branch only its own account by default, zero balances, both to the Country and Super Admin", async () => {
    login("que"); expect(await codes()).toEqual(["T-naj"]);
    login("chm"); expect(await codes()).toEqual(["T-nas"]);
    login("dei"); expect(await codes()).toEqual([]);
    login("pkadmin"); const both = (await list()).data.accounts;
    expect(both.map((a: any) => [a.code, a.current_balance, a.can_manage]).sort()).toEqual([["T-naj", 0, true], ["T-nas", 0, true]]);
    login("super"); expect(await codes()).toEqual(["T-naj", "T-nas"]);
  });

  it("refuses posting, reading and permission changes without authorization", async () => {
    login("dei");
    expect((await post(ids.naj, await entry("dei", "debit", 10, "ae"))).status).toBe(403);
    expect((await post(ids.naj, await entry("que", "debit", 10))).status).toBe(403); // another branch's id in the request
    expect((await journal(ids.naj)).data.entries).toEqual([]);
    expect((await save(ids.naj, "all_authorized", [grant("dei", { canRead: true })])).status).toBe(403);
    login("que"); expect((await save(ids.naj, "all_authorized", [])).status).toBe(403);
  });

  it("only the Super Admin authorizes a branch of another country", async () => {
    login("pkadmin");
    expect((await save(ids.naj, "own_branch", [grant("dei", { canPostDebit: true })])).status).toBe(403);
    expect((await save(ids.naj, "own_branch", [grant("chm", { canPostCredit: true })])).status).toBe(200);
    login("super");
    expect((await save(ids.naj, "own_branch", [grant("chm", { canPostCredit: true }), grant("dei", { canPostDebit: true })])).status).toBe(200);
  });

  it("posts across country and domain into the same single ledger, keeping the source", async () => {
    login("dei");
    const masked = (await list()).data.accounts[0];
    expect([masked.code, masked.can_read, masked.current_balance]).toEqual(["T-naj", false, null]);
    const ok = await post(ids.naj, await entry("dei", "debit", 1500, "ae"));
    expect(ok.status, ok.raw).toBe(201);
    expect((await post(ids.naj, await entry("dei", "credit", 5, "ae"))).status).toBe(403); // direction
    login("chm");
    expect((await post(ids.naj, await entry("chm", "credit", 400))).status).toBe(201);
    login("que");
    expect((await post(ids.naj, await entry("que", "debit", 100))).status).toBe(201);

    const lines = await sql`select e.country_id, e.city_branch_id, e.operational_domain, e.created_by, l.ledger_id, l.debit, l.credit, l.currency, l.usd_rate from roznamcha_lines l join roznamcha_entries e on e.id = l.roznamcha_entry_id where l.enterprise_account_id = ${ids.naj} order by e.created_at`;
    expect(new Set(lines.map((l) => l.ledger_id)).size).toBe(1);
    expect(lines.map((l) => [l.country_id, l.city_branch_id, l.operational_domain, l.created_by, Number(l.debit), Number(l.credit), l.currency, Number(l.usd_rate)])).toEqual([
      [ids.ae, ids.dei, "business", ids.u_deiUser, 1500, 0, "PKR", 280],
      [ids.pk, ids.chm, "shipping", ids.u_chmUser, 0, 400, "PKR", 280],
      [ids.pk, ids.que, "business", ids.u_queUser, 100, 0, "PKR", 280]
    ]);
    expect(Number((await sql`select current_balance b from enterprise_accounts where id = ${ids.naj}`)[0].b)).toBe(1200);
    expect(Number((await sql`select count(*) n from ledgers where enterprise_account_id = ${ids.naj}`)[0].n)).toBe(1);
  });

  it("a poster without read permission sees only the own entry of today; the home branch sees the day", async () => {
    login("dei"); const own = (await journal(ids.naj)).data;
    expect([own.mode, own.entries.map((e: any) => e.debit)]).toEqual(["today", [1500]]);
    login("que"); expect((await journal(ids.naj)).data.entries).toHaveLength(3);
  });

  it("hides earlier days from ordinary users, whatever dates they ask for, and keeps them for admins", async () => {
    await sql`update roznamcha_entries set entry_date = entry_date - 1 where created_by = ${ids.u_queUser}`;
    const old = "?from=2000-01-01&to=2999-01-01";
    login("que"); expect((await journal(ids.naj, old)).data.entries).toHaveLength(2);
    login("pkadmin"); const all = (await journal(ids.naj, old)).data;
    expect([all.mode, all.entries.length]).toEqual(["history", 3]);
    login("que");
    const back = { ...(await entry("que", "debit", 1)), entryDate: "2020-01-01" };
    expect((await post(ids.naj, back)).status).toBe(422);
  });

  it("revoking ends posting at once, keeps history and is audited", async () => {
    login("super"); expect((await save(ids.naj, "own_branch", [])).status).toBe(200);
    login("dei");
    expect((await list()).data.accounts).toEqual([]);
    expect((await post(ids.naj, await entry("dei", "debit", 1, "ae"))).status).toBe(403);
    login("pkadmin"); expect((await journal(ids.naj)).data.entries).toHaveLength(3);
    const audit = await sql`select action, actor_id from audit_logs where entity_id = ${ids.naj}`;
    expect(audit.filter((a) => a.action === "investment_access.revoked" && a.actor_id === ids.super)).toHaveLength(2);
    expect(Number((await sql`select count(*) n from investment_account_grants where enterprise_account_id = ${ids.naj}`)[0].n)).toBe(2);
  });
});
