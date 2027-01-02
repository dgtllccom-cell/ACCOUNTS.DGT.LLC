// @vitest-environment node
/** Accepting or refusing a waiting account against a real (throw-away, local) PostgreSQL. Runs only with ORDER_FLOW_TEST_DB. */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import postgres from "postgres";

const URL_ = process.env.ORDER_FLOW_TEST_DB || "";
const local = /@(localhost|127\.0\.0\.1)[:/]/.test(URL_);
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const holder = vi.hoisted(() => ({ session: null as any }));
vi.mock("@/lib/auth/session", async (real) => ({ ...(await real<any>()), requireErpSession: async () => holder.session, getCurrentErpSession: async () => holder.session }));
vi.mock("@/lib/api/audit", () => ({ auditApiAction: async () => undefined }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined, getAll: () => [], set: () => undefined }), headers: async () => new Headers() }));

describe.skipIf(!local)("accounts that wait to be accepted", () => {
  let sql: any;
  const ME = id(7), CO = id(974), WITH = id(971), OLD = id(972), CHAIN = id(973), NO = id(975), REQ = id(981), REQ2 = id(982), REQ3 = id(983);
  const all = [WITH, OLD, CHAIN, NO];
  const login = (x: any = {}) => { holder.session = { userId: ME, isSuperAdmin: true, isGlobalScope: true, roles: ["super_admin"], permissions: [], countryIds: [], countryBranchIds: [], cityBranchIds: [], operationalDomains: ["business", "shipping"], ...x }; };
  const call = async (method: "GET" | "POST", account: string, body?: any) => {
    const { NextRequest } = await import("next/server"), route = await import("@/app/api/erp/accounting/accounts/[id]/acceptance/route");
    const req = new NextRequest("http://localhost/api", { method, body: body ? JSON.stringify(body) : undefined });
    const res = await route[method](req, { params: Promise.resolve({ id: account }) });
    return { status: res.status, body: (await res.json()) as any };
  };
  const state = async (a: string) => (await sql`select ea.status::text as status, l.is_active, ar.status::text as request from enterprise_accounts ea left join ledgers l on l.enterprise_account_id = ea.id left join approval_requests ar on ar.id = ea.approval_request_id where ea.id = ${a}`)[0];
  const clean = async () => { await sql`set session_replication_role = replica`; await sql`delete from approval_status_history where approval_request_id = any(${[REQ, REQ2, REQ3]}::uuid[])`; await sql`delete from enterprise_account_history where enterprise_account_id = any(${all}::uuid[])`; await sql`delete from ledgers where enterprise_account_id = any(${all}::uuid[])`; await sql`delete from enterprise_accounts where id = any(${all}::uuid[])`; await sql`delete from approval_requests where id = any(${[REQ, REQ2, REQ3]}::uuid[])`; };
  beforeAll(async () => {
    process.env.DATABASE_URL = URL_; sql = postgres(URL_, { max: 1 }); login(); await clean();
    await sql`insert into profiles ${sql([{ id: ME, full_name: "Sample User" }, { id: id(8), full_name: "Country" }, { id: id(9), full_name: "Operations" }])} on conflict do nothing`;
    for (const [r, target, after] of [[REQ, WITH, {}], [REQ2, CHAIN, { approvalChain: [{ stage: 1, role: "country_admin", label: "Country Admin" }, { stage: 2, role: "country_operations_admin", label: "Operations" }], approvalStage: 1 }], [REQ3, NO, {}]] as const)
      await sql`insert into approval_requests ${sql({ id: r, request_no: `TST-${r.slice(-3)}`, action: "create", status: "pending", target_table: "enterprise_accounts", target_id: target, requested_by: ME, after_data: sql.json(after as any) })}`;
    let n = 0;
    for (const [a, r] of [[WITH, REQ], [OLD, null], [CHAIN, REQ2], [NO, REQ3]] as const) {
      n += 1; const no = `TST-AC-${n}`;
      await sql`insert into enterprise_accounts ${sql({ id: a, code: no, account_number: no, name: `Sample ${no}`, operational_domain: "business", status: "pending_approval", approval_request_id: r, country_id: CO, scope: "country", category: "customer", kind: "asset", currency: "AED", customer_number: no, account_serial_number: 970 + n, creation_date: new Date(), branch_code: "T", branch_account_sequence: 970 + n, country_serial_number: no, branch_serial_number: no })}`;
      await sql`insert into ledgers ${sql({ enterprise_account_id: a, scope: "country", country_id: CO, code: no, name: no, currency: "AED", normal_balance: "debit", is_active: false })}`;
    }
    await sql`set session_replication_role = origin`;
  });
  afterAll(async () => { if (sql) { await clean(); await sql.end(); } });

  it("shows who prepared it and lets a super admin decide", async () => {
    const r = await call("GET", WITH); expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.data).toMatchObject({ waiting: true, inChain: false, canDecide: true, preparedBy: "Sample User" });
  }, 60_000);
  it("a login without the approve right is refused and nothing changes", async () => {
    login({ isSuperAdmin: false, isGlobalScope: false, roles: ["city_branch_user"], permissions: ["accounts:read"], countryIds: [CO] });
    expect((await call("POST", WITH, { action: "accept" })).status).toBe(403);
    expect(await state(WITH)).toMatchObject({ status: "pending_approval", is_active: false, request: "pending" }); login();
  }, 60_000);
  it("accepting opens the account, its ledger and its request; a second time is refused", async () => {
    const r = await call("POST", WITH, { action: "accept" }); expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(await state(WITH)).toMatchObject({ status: "active", is_active: true, request: "approved" });
    expect((await call("POST", WITH, { action: "accept" })).status).toBe(409);
    expect((await sql`select event_type from enterprise_account_history where enterprise_account_id = ${WITH}`).map((x: any) => x.event_type)).toEqual(["approved"]);
  }, 60_000);
  it("an older waiting account without a request can be accepted too", async () => {
    expect((await call("POST", OLD, { action: "accept" })).status).toBe(200);
    expect(await state(OLD)).toMatchObject({ status: "active", is_active: true });
  }, 60_000);
  it("refusing archives it and keeps the ledger closed", async () => {
    expect((await call("POST", NO, { action: "reject" })).status).toBe(200);
    expect(await state(NO)).toMatchObject({ status: "archived", is_active: false, request: "rejected" });
  }, 60_000);
  it("a shipping account in the two-stage chain: each approver their own stage, then it is active", async () => {
    const who = (role: string, n: number) => login({ userId: n === 7 ? ME : id(n), isSuperAdmin: false, isGlobalScope: false, roles: [role], permissions: ["accounts:read"], countryIds: [CO] });
    who("city_branch_admin", 8); expect((await call("POST", CHAIN, { action: "accept" })).status).toBe(403);
    who("country_admin", 7); expect((await call("POST", CHAIN, { action: "accept" })).status).toBe(403); // raised it himself
    who("country_admin", 8); expect((await call("GET", CHAIN)).body.data).toMatchObject({ inChain: true, canDecide: true });
    expect((await call("POST", CHAIN, { action: "accept" })).body.data).toMatchObject({ status: "pending_approval" });
    expect(await state(CHAIN)).toMatchObject({ status: "pending_approval", is_active: false, request: "pending" });
    expect((await call("POST", CHAIN, { action: "accept" })).status).toBe(403); // stage 2 is not his
    who("country_operations_admin", 9); expect((await call("POST", CHAIN, { action: "accept" })).body.data).toMatchObject({ status: "active" });
    expect(await state(CHAIN)).toMatchObject({ status: "active", is_active: true, request: "approved" }); login();
  }, 60_000);
  it("a super admin accepts a shipping account at once; both stages are written down", async () => { login();
    await sql`update enterprise_accounts set status = 'pending_approval' where id = ${CHAIN}`; await sql`delete from approval_status_history where approval_request_id = ${REQ2}`;
    await sql`update approval_requests set status = 'pending', after_data = ${sql.json({ approvalChain: [{ stage: 1, role: "country_admin", label: "Country Admin" }, { stage: 2, role: "country_operations_admin", label: "Operations" }], approvalStage: 1, stageApprovals: [] })} where id = ${REQ2}`;
    expect((await call("POST", CHAIN, { action: "accept" })).body.data).toMatchObject({ status: "active" });
    expect(await state(CHAIN)).toMatchObject({ status: "active", is_active: true, request: "approved" });
    expect((await sql`select after_data->'stageApprovals' as s from approval_requests where id = ${REQ2}`)[0].s.map((x: any) => x.stage)).toEqual([1, 2]);
    expect((await sql`select count(*)::int as n from approval_status_history where approval_request_id = ${REQ2}`)[0].n).toBe(2);
  }, 60_000);
});
