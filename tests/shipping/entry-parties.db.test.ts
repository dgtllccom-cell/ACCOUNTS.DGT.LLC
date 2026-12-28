// @vitest-environment node
/** The account search of the transport entries against a real (throw-away, local) PostgreSQL. Runs only with ORDER_FLOW_TEST_DB. */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import postgres from "postgres";

const URL_ = process.env.ORDER_FLOW_TEST_DB || "";
const local = /@(localhost|127\.0\.0\.1)[:/]/.test(URL_);
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const holder = vi.hoisted(() => ({ session: null as any }));
vi.mock("@/lib/auth/session", async (real) => ({ ...(await real<any>()), requireErpSession: async () => holder.session, getCurrentErpSession: async () => holder.session }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined, getAll: () => [], set: () => undefined }), headers: async () => new Headers() }));

describe.skipIf(!local)("parties and lists of a transport entry", () => {
  let sql: any;
  const S = id(951), B = id(952), CU = id(953), CO = id(954);
  const login = (x: any = {}) => { holder.session = { userId: id(7), isSuperAdmin: false, isGlobalScope: true, roles: ["shipping_line_user"], permissions: ["shipping_records:read", "shipping_records:create"], countryIds: [CO], countryBranchIds: [], cityBranchIds: [], operationalDomains: ["shipping"], ...x }; };
  const get = async (q: string) => { const { NextRequest } = await import("next/server"), route = await import("@/app/api/erp/purchases/loading-parties/route"); const res = await route.GET(new NextRequest(`http://localhost/api?${q}`)); return { status: res.status, body: await res.json() }; };
  beforeAll(async () => {
    process.env.DATABASE_URL = URL_; sql = postgres(URL_, { max: 1 }); login();
    await sql`set session_replication_role = replica`;
    // both stand in every ERP database, but no migration of this repository makes them
    await sql`create table if not exists account_companies (account_id uuid, company_id uuid, created_at timestamptz default now())`;
    await sql`alter table enterprise_accounts add column if not exists company_id uuid, add column if not exists linked_companies jsonb`;
    await sql`delete from enterprise_accounts where id in (${S}, ${B})`;
    for (const [a, no, domain] of [[S, "TST-EP-1", "shipping"], [B, "TST-EP-2", "business"]] as const) await sql`insert into enterprise_accounts ${sql({ id: a, code: no, account_number: no, name: `Sample Party ${no}`, operational_domain: domain, country_id: CO, customer_id: CU, scope: "country", category: "customer", kind: "asset", currency: "AED", customer_number: no, account_serial_number: 1, creation_date: new Date(), branch_code: "T", branch_account_sequence: 1, country_serial_number: "1", branch_serial_number: "1" })}`;
    await sql`set session_replication_role = origin`;
  });
  afterAll(async () => { await sql?.end(); });
  const numbers = (r: any) => r.body.data.accounts.map((a: any) => a.no).sort();

  it("a shipping login finds the accounts of its side by number, and a customer's account", async () => {
    const r = await get("accountQuery=TST-EP"); expect(r.status, JSON.stringify(r.body)).toBe(200); expect(numbers(r)).toEqual(["TST-EP-1"]);
    expect(numbers(await get(`customerId=${CU}`))).toEqual(["TST-EP-1"]);
  }, 60_000);
  it("a purchase login keeps its search; a purchase order stays closed to shipping", async () => {
    expect((await get(`purchaseOrderId=${id(1)}`)).status).toBe(403);
    login({ roles: ["country_admin"], permissions: ["purchases:read"], operationalDomains: ["business"] });
    expect(numbers(await get("accountQuery=TST-EP"))).toEqual(["TST-EP-1", "TST-EP-2"]);
  }, 60_000);
  it("the new lists of Settings can be stored", async () => {
    await sql.begin(async (tx: any) => { for (const kind of ["booking_company_type", "booking_company", "vessel_name", "transport_company", "airline", "rail_operator", "truck_type", "quantity_name", "truck_name"]) await tx`insert into erp_option_masters (kind, code, name) values (${kind}, 'TST-X', 'TST-X')`; throw new Error("undo"); }).catch((e: Error) => expect(e.message).toBe("undo"));
  });
});
