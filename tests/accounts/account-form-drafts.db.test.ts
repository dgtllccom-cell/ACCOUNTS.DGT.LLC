// @vitest-environment node
/** A filled New Account form: kept without making an account, made and accepted once. Runs only with ORDER_FLOW_TEST_DB. */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import postgres from "postgres";

const URL_ = process.env.ORDER_FLOW_TEST_DB || "";
const local = /@(localhost|127\.0\.0\.1)[:/]/.test(URL_);
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const holder = vi.hoisted(() => ({ session: null as any, create: null as any }));
vi.mock("@/lib/auth/session", async (real) => ({ ...(await real<any>()), requireErpSession: async () => holder.session, getCurrentErpSession: async () => holder.session }));
vi.mock("@/lib/api/audit", () => ({ auditApiAction: async () => undefined }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined, getAll: () => [], set: () => undefined }), headers: async () => new Headers() }));
vi.mock("@/app/api/erp/accounting/accounts/route", () => ({ POST: (req: Request) => holder.create(req) }));

describe.skipIf(!local)("filled account forms in the pending table", () => {
  let sql: any;
  const ME = id(7), CO = id(964), ACC = id(965);
  const login = (x: any = {}) => { holder.session = { userId: ME, fullName: "Sample User", isSuperAdmin: true, isGlobalScope: true, roles: ["super_admin"], permissions: [], countryIds: [], countryBranchIds: [], cityBranchIds: [], clearingAgentIds: [], operationalDomains: ["business", "shipping"], ...x }; };
  const body = { scope: "country", operationalDomain: "business", countryId: CO, code: "AUTO", name: "Sample Party", kind: "asset", currency: "AED", category: "C", contacts: [{ type: "Mobile", value: "+971500000000" }] };
  const api = async (path: string, method: string, data?: any, draft?: string) => {
    const { NextRequest } = await import("next/server"), route: any = draft ? await import("@/app/api/erp/accounting/account-drafts/[id]/route") : await import("@/app/api/erp/accounting/account-drafts/route");
    const res = await route[method](new NextRequest(`http://localhost${path}`, { method, body: data ? JSON.stringify(data) : undefined }), { params: Promise.resolve({ id: draft }) });
    return { status: res.status, body: (await res.json()) as any };
  };
  const clean = async () => { await sql`set session_replication_role = replica`; await sql`delete from document_intake_drafts where target_module = 'account_form'`; await sql`delete from document_intake_jobs where target_module = 'account_form'`; await sql`delete from enterprise_account_history where enterprise_account_id = ${ACC}`; await sql`delete from ledgers where enterprise_account_id = ${ACC}`; await sql`delete from enterprise_accounts where id = ${ACC}`; await sql`delete from countries where id = ${CO}`; };
  beforeAll(async () => {
    process.env.DATABASE_URL = URL_; sql = postgres(URL_, { max: 1 }); login(); await clean();
    await sql`insert into profiles ${sql({ id: ME, full_name: "Sample User" })} on conflict do nothing`;
    await sql`insert into countries ${sql({ id: CO, name: "Sampleland", iso2: "ZQ", iso3: "ZQQ", currency_code: "AED", official_email: "a@example.com", admin_email: "a@example.com" })}`;
    await sql`set session_replication_role = origin`;
  });
  afterAll(async () => { if (sql) { await clean(); await sql.end(); } });
  let draft = "";

  it("is kept and listed, and makes no account", async () => {
    holder.create = vi.fn();
    const r = await api("/a", "POST", { body, form: { accountName: "Sample Party" } }); expect(r.status, JSON.stringify(r.body)).toBe(200);
    draft = r.body.data.id;
    const list = await api("/a", "GET"); expect(list.status, JSON.stringify(list.body)).toBe(200);
    expect(list.body.data.rows).toEqual([expect.objectContaining({ id: draft, name: "Sample Party", created_by_name: "Sample User", country_name: "Sampleland" })]);
    expect(holder.create).not.toHaveBeenCalled();
    expect((await sql`select count(*)::int n from enterprise_accounts where id = ${ACC}`)[0].n).toBe(0);
  }, 60_000);
  it("opens again with its fields and can be written over", async () => {
    await api("/a", "POST", { id: draft, body: { ...body, name: "Sample Party Two" }, form: { accountName: "Sample Party Two" } });
    expect((await api("/a", "GET", undefined, draft)).body.data.form).toEqual({ accountName: "Sample Party Two" });
    expect((await api("/a", "GET")).body.data.rows).toHaveLength(1);
  }, 60_000);
  it("another country does not see it", async () => {
    login({ isSuperAdmin: false, isGlobalScope: false, roles: ["country_admin"], countryIds: [id(1)] });
    const r = await api("/a", "GET"); expect(r.body?.data?.rows ?? []).toEqual([]); login();
  }, 60_000);
  it("waits again when the account could not be made", async () => {
    holder.create = async () => Response.json({ ok: false, error: { message: "Duplicate" } }, { status: 409 });
    const r = await api("/a", "POST", { action: "accept" }, draft); expect(r.status).toBe(409); expect(JSON.stringify(r.body)).toContain("Duplicate");
    expect((await api("/a", "GET")).body.data.rows).toHaveLength(1);
  }, 60_000);
  it("accepting makes the account once and accepts it", async () => {
    let made = 0, sent: any = null;
    holder.create = async (req: Request) => {
      made += 1; sent = await req.json();
      await sql`set session_replication_role = replica`;
      await sql`insert into enterprise_accounts ${sql({ id: ACC, code: "TST-DR-1", account_number: "TST-DR-1", name: sent.name, operational_domain: "business", status: "pending_approval", country_id: CO, scope: "country", category: "C", kind: "asset", currency: "AED", customer_number: "TST-DR-1", account_serial_number: 965, creation_date: new Date(), branch_code: "T", branch_account_sequence: 965, country_serial_number: "TST-DR-1", branch_serial_number: "TST-DR-1" })}`;
      await sql`set session_replication_role = origin`;
      return Response.json({ ok: true, data: { accountId: ACC, accountNumber: "TST-DR-1" } });
    };
    const [a, b] = [await api("/a", "POST", { action: "accept" }, draft), await api("/a", "POST", { action: "accept" }, draft)];
    expect(a.status, JSON.stringify(a.body)).toBe(200); expect(a.body.data.status).toBe("active"); expect(b.status).toBe(409);
    expect(made).toBe(1); expect(sent.name).toBe("Sample Party Two");
    expect((await sql`select status::text from enterprise_accounts where id = ${ACC}`)[0].status).toBe("active");
    expect((await api("/a", "GET")).body.data.rows).toEqual([]);
  }, 60_000);
});
