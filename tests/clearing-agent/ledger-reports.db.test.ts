// @vitest-environment node
/** The journal search and the outstanding list against a real (throw-away, local) PostgreSQL. Runs only with ORDER_FLOW_TEST_DB. */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import postgres from "postgres";

const URL_ = process.env.ORDER_FLOW_TEST_DB || "";
const local = /@(localhost|127\.0\.0\.1)[:/]/.test(URL_);
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const holder = vi.hoisted(() => ({ session: null as any }));
vi.mock("@/lib/auth/session", async (real) => ({ ...(await real<any>()), requireErpSession: async () => holder.session, getCurrentErpSession: async () => holder.session }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined, getAll: () => [], set: () => undefined }), headers: async () => new Headers() }));

describe.skipIf(!local)("ledger reports on a real database", () => {
  let sql: any;
  const A = id(906), CO = id(907), L = id(901), E = id(902), E2 = id(903);
  const get = async (route: { GET: (r: any) => Promise<Response> }, url: string) => { const { NextRequest } = await import("next/server"); const res = await route.GET(new NextRequest(`http://localhost${url}`)); return { status: res.status, body: await res.json() }; };
  beforeAll(async () => {
    process.env.DATABASE_URL = URL_; sql = postgres(URL_, { max: 1 });
    holder.session = { userId: id(7), isSuperAdmin: true, isGlobalScope: true, roles: ["super_admin"], permissions: ["*:*"], countryIds: [], countryBranchIds: [], cityBranchIds: [], operationalDomains: ["both"] };
    await sql`set session_replication_role = replica`;
    await sql`delete from roznamcha_lines where roznamcha_entry_id in (${E}, ${E2})`; await sql`delete from roznamcha_entries where id in (${E}, ${E2})`; await sql`delete from ledgers where id = ${L}`;
    // both stand in every ERP database, but no migration of this repository makes them
    await sql`alter table enterprise_accounts add column if not exists company_id uuid, add column if not exists linked_companies jsonb`;
    await sql`delete from enterprise_accounts where id = ${A}`; await sql`delete from countries where id = ${CO}`;
    await sql`insert into countries ${sql({ id: CO, name: "Sample Country", iso2: "ZZ", phone_code: "+92", currency_code: "PKR", iso3: "ZZZ", official_email: "sample@example.com", admin_email: "sample@example.com" })}`;
    await sql`insert into enterprise_accounts ${sql({ id: A, code: "TST-LED-9", account_number: "TST-LED-9", name: "Sample 100% Account", kind: "asset", country_id: CO, scope: "country", currency: "AED", contacts: sql.json([{ type: "Mobile", value: "0333 7764088" }]), customer_number: "1", account_serial_number: 1, creation_date: new Date(), branch_code: "T", branch_account_sequence: 1, country_serial_number: "1", branch_serial_number: "1" })}`;
    await sql`insert into ledgers ${sql({ id: L, enterprise_account_id: A, code: "TST-LED-9", name: "Sample 100% Ledger", currency: "AED", scope: "super_admin", current_balance: 75, debit_total: 100, credit_total: 25, is_active: true })}`;
    const [{ kind }] = await sql`select (enum_range(null::roznamcha_type))[1]::text as kind`, [{ pay }] = await sql`select (enum_range(null::payment_entry_type))[1]::text as pay`;
    for (const [entry, no, day] of [[E, "TST-V-1", "2026-11-03"], [E2, "TST-V-2", "2026-11-09"]] as const) await sql`insert into roznamcha_entries ${sql({ id: entry, type: kind, voucher_no: no, journal_no: `J-${no}`, entry_date: day, status: "posted" })}`;
    for (const [n, entry, text] of [[904, E, "Walnut_A for the sample"], [905, E2, "Walnut B"]] as const) await sql`insert into roznamcha_lines ${sql({ id: id(n), roznamcha_entry_id: entry, payment_entry_type: pay, ledger_id: L, enterprise_account_id: A, description: text, debit: 50, credit: 0, currency: "AED" })}`;
    await sql`set session_replication_role = origin`;
  });
  afterAll(async () => { await sql?.end(); });

  it("finds entries by number, account and text, and takes % and _ as typed", async () => {
    const route = await import("@/app/api/erp/reports/journal/route"), find = async (q: string) => { const r = await get(route, `/api?fromDate=2026-11-01&toDate=2026-11-30&currency=AED&search=${encodeURIComponent(q)}`); expect(r.status).toBe(200); return r.body.data.table.rows.map((x: any) => x.voucherNo).sort(); };
    expect(await find("tst-v-2")).toEqual(["TST-V-2"]);
    expect(await find("J-TST")).toEqual(["TST-V-1", "TST-V-2"]);
    expect(await find("walnut_a")).toEqual(["TST-V-1"]);
    expect(await find("100% led")).toEqual(["TST-V-1", "TST-V-2"]);
    expect(await find("nothing like this")).toEqual([]);
  }, 60_000);

  it("the outstanding list gives the day of the last entry, without a time", async () => {
    const r = await get(await import("@/app/api/erp/accounting/reports/ledger/outstanding/route"), "/api?currency=AED"); expect(r.status).toBe(200);
    expect(r.body.data.rows.find((x: any) => x.id === L)).toMatchObject({ code: "TST-LED-9", lastMovementDate: "2026-11-09", finalBalance: 75, balanceDirection: "DR" });
    expect(typeof r.body.data.rows.find((x: any) => x.id === L).daysOutstanding).toBe("number");
  }, 60_000);

  it("the lines of the journal and the outstanding list carry the holder's numbers", async () => {
    const want = { whatsapp: "+923337764088", phone: "+923337764088", email: null };
    const o = await get(await import("@/app/api/erp/accounting/reports/ledger/outstanding/route"), "/api?currency=AED");
    expect(o.body.data.rows.find((x: any) => x.id === L).reach).toEqual(want);
    const j = await get(await import("@/app/api/erp/reports/journal/route"), "/api?fromDate=2026-11-01&toDate=2026-11-30&currency=AED&search=TST-V-1");
    expect(j.body.data.table.rows[0].reach).toEqual(want);
  }, 60_000);
});
