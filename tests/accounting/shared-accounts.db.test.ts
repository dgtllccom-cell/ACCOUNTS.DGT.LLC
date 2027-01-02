// @vitest-environment node
/** Business and Shipping Line post on each other's accounts, against a real (throw-away, local) PostgreSQL. Runs only with ORDER_FLOW_TEST_DB. */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import postgres from "postgres";

const URL_ = process.env.ORDER_FLOW_TEST_DB || "";
const local = /@(localhost|127\.0\.0\.1)[:/]/.test(URL_);
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const holder = vi.hoisted(() => ({ session: null as any }));
vi.mock("@/lib/auth/session", async (real) => ({ ...(await real<any>()), requireErpSession: async () => holder.session, getCurrentErpSession: async () => holder.session }));
vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdminClient: () => { throw new Error("no admin client in this test"); } }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined, getAll: () => [], set: () => undefined }), headers: async () => new Headers() }));

describe.skipIf(!local)("Business and Shipping Line share their accounts in one country", () => {
  let sql: any;
  const ME = id(601), PK = id(610), AE = id(611), MAIN = id(612), QUETTA = id(613), CHAMAN = id(614), DUBAI_MAIN = id(615), DUBAI = id(616);
  const BIZ = id(621), SHIP = id(622), FAR = id(623), WAIT = id(624);
  const acc = [BIZ, SHIP, FAR, WAIT];
  const tokens = ["accounts:read", "roznamcha:create", "roznamcha:read", "roznamcha:post_cross_branch", "cross_branch_payment:lookup", "cross_branch_payment:post"];
  const login = (branch: string, domain: string, x: any = {}) => { holder.session = { userId: ME, fullName: "Sample", isSuperAdmin: false, isGlobalScope: false, roles: ["city_branch_admin"], permissions: tokens, assignments: [], shippingLineIds: [], canViewFinancials: true, countryIds: [PK], countryBranchIds: [MAIN], cityBranchIds: [branch], operationalDomains: [domain], preferredLanguage: "en", ...x }; };
  const ledgerOf = async (a: string) => (await sql`select id, debit_total::float as dr, credit_total::float as cr from ledgers where enterprise_account_id = ${a}`)[0];
  let n = 0;
  const post = async (from: string, account: string, side: "debit" | "credit", amount: number) => {
    const { postRoznamchaWithErpSession } = await import("@/app/api/erp/roznamcha/posting"); n += 1;
    const l = await ledgerOf(account);
    return postRoznamchaWithErpSession({ sessionUserId: ME, session: holder.session, body: { mode: "post", type: "branch", countryId: PK, countryBranchId: MAIN, cityBranchId: from, entryDate: "2027-01-02", journalNo: `SHJ-${n}`, voucherNo: `SHV-${n}`, lines: [{ ledgerId: l.id, enterpriseAccountId: account, paymentEntryType: side, debit: side === "debit" ? amount : 0, credit: side === "credit" ? amount : 0, currency: "PKR", exchangeRate: 1 }] } as any });
  };
  const lookup = async (q: string) => {
    const { NextRequest } = await import("next/server"), { GET } = await import("@/app/api/erp/accounts/cross-branch-lookup/route");
    return (await (await GET(new NextRequest(`http://localhost/api?q=${q}`))).json()) as any;
  };
  const clean = async () => {
    await sql`set session_replication_role = replica`;
    await sql`delete from roznamcha_lines where roznamcha_entry_id in (select id from roznamcha_entries where voucher_no like 'SHV-%')`; await sql`delete from roznamcha_entries where voucher_no like 'SHV-%'`;
    await sql`delete from ledgers where enterprise_account_id = any(${acc}::uuid[])`; await sql`delete from enterprise_accounts where id = any(${acc}::uuid[])`;
    await sql`delete from city_branches where id = any(${[QUETTA, CHAMAN, DUBAI]}::uuid[])`; await sql`delete from country_branches where id = any(${[MAIN, DUBAI_MAIN]}::uuid[])`; await sql`delete from countries where id = any(${[PK, AE]}::uuid[])`;
  };
  beforeAll(async () => {
    process.env.DATABASE_URL = URL_; sql = postgres(URL_, { max: 1 }); await clean();
    await sql`insert into profiles ${sql({ id: ME, full_name: "Sample" })} on conflict do nothing`;
    await sql`insert into countries ${sql([{ id: PK, name: "Testland One", iso2: "X1", currency_code: "PKR", official_email: "x1@example.com", admin_email: "x1@example.com" }, { id: AE, name: "Testland Two", iso2: "X2", currency_code: "AED", official_email: "x2@example.com", admin_email: "x2@example.com" }])}`;
    await sql`insert into country_branches ${sql([{ id: MAIN, country_id: PK, name: "T Main", code: "T-M1", local_currency: "PKR", email: "m1@example.com" }, { id: DUBAI_MAIN, country_id: AE, name: "T Main 2", code: "T-M2", local_currency: "AED", email: "m2@example.com" }])}`;
    await sql`insert into city_branches ${sql([[QUETTA, PK, MAIN, "T Quetta", "business"], [CHAMAN, PK, MAIN, "T Chaman", "shipping"], [DUBAI, AE, DUBAI_MAIN, "T Dubai", "business"]].map(([i, c, m, name, operational_domain], k) => ({ id: i, country_id: c, country_branch_id: m, name, city_name: name, code: `T-C${k}`, local_currency: "PKR", email: `c${k}@example.com`, operational_domain })))}`;
    let k = 0;
    for (const [a, c, m, b, domain, status] of [[BIZ, PK, MAIN, QUETTA, "business", "active"], [SHIP, PK, MAIN, CHAMAN, "shipping", "active"], [FAR, AE, DUBAI_MAIN, DUBAI, "business", "active"], [WAIT, PK, MAIN, CHAMAN, "shipping", "pending_approval"]] as const) {
      k += 1; const no = `SHARE-${k}`;
      await sql`insert into enterprise_accounts ${sql({ id: a, code: no, account_number: no, name: `Sharetest ${domain} ${k}`, operational_domain: domain, status, country_id: c, country_branch_id: m, city_branch_id: b, scope: "city_branch", category: "C", kind: "asset", currency: "PKR", customer_number: no, account_serial_number: 7700 + k, creation_date: new Date(), branch_code: "T", branch_account_sequence: 7700 + k, country_serial_number: no, branch_serial_number: no })}`;
      await sql`insert into ledgers ${sql({ enterprise_account_id: a, scope: "city_branch", country_id: c, country_branch_id: m, city_branch_id: b, code: no, name: no, currency: "PKR", normal_balance: "debit", is_active: status === "active" })}`;
    }
    await sql`set session_replication_role = origin`;
  }, 60_000);
  afterAll(async () => { if (sql) { await clean(); await sql.end(); } });

  it("each side finds the other side's active accounts of the same country, without a balance", async () => {
    for (const [b, d] of [[QUETTA, "business"], [CHAMAN, "shipping"]]) {
      login(b, d); const r = await lookup("Sharetest");
      expect(r.ok, JSON.stringify(r)).toBe(true);
      expect(r.data.accounts.map((a: any) => a.code).sort()).toEqual(["SHARE-1", "SHARE-2"]);
      expect(r.data.accounts.every((a: any) => a.currentBalance === null)).toBe(true);
      expect(r.data.accounts.find((a: any) => a.code === "SHARE-2").operationalDomain).toBe("shipping");
    }
  }, 60_000);
  it("a Business branch posts on a Shipping Line account; the entry stands in its own Roznamcha", async () => {
    login(QUETTA, "business"); const r = await post(QUETTA, SHIP, "debit", 500);
    expect((await sql`select operational_domain as d, city_branch_id as b from roznamcha_entries where id = ${r!.entryId}`)[0]).toMatchObject({ d: "business", b: QUETTA });
    expect(await ledgerOf(SHIP)).toMatchObject({ dr: 500, cr: 0 });
  }, 60_000);
  it("a Shipping Line branch posts on a Business account", async () => {
    login(CHAMAN, "shipping"); const r = await post(CHAMAN, BIZ, "credit", 300);
    expect((await sql`select operational_domain as d from roznamcha_entries where id = ${r!.entryId}`)[0].d).toBe("shipping");
    expect(await ledgerOf(BIZ)).toMatchObject({ dr: 0, cr: 300 });
  }, 60_000);
  it("the Shipping Line owner sees the Business entry on its account; on a Business account only its own entries", async () => {
    const { getAccountStatement } = await import("@/lib/services/shipping-account-access-service");
    login(CHAMAN, "shipping");
    expect((await getAccountStatement(holder.session, { enterpriseAccountId: SHIP }))!.lines.map((l) => l.debit)).toEqual([500]);
    const biz = (await getAccountStatement(holder.session, { enterpriseAccountId: BIZ }))!;
    expect(biz).toMatchObject({ mode: "own", closingBalance: null }); expect(biz.account.currentBalance).toBeNull(); expect(biz.lines.map((l) => l.credit)).toEqual([300]);
  }, 60_000);
  it("another country and a login without the right are refused", async () => {
    login(QUETTA, "business"); await expect(post(QUETTA, FAR, "debit", 10)).rejects.toThrow();
    login(QUETTA, "business", { permissions: ["accounts:read", "roznamcha:create"] }); await expect(post(QUETTA, SHIP, "debit", 10)).rejects.toThrow(/posting branch/);
    expect(await ledgerOf(FAR)).toMatchObject({ dr: 0 }); expect(await ledgerOf(SHIP)).toMatchObject({ dr: 500 });
  }, 60_000);
});
