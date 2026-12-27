// The Warehouse Expenses Bill / charges header query against the real production column set of country_company_profiles
// (logo column = company_logo_url; there is NO logo_url). Naming logo_url failed the whole query (42703) → the bill page got
// no warehouse: "CR — warehouse own account: Not linked", Lots 0, no currency, and Make bill could never post.
/* eslint-disable @typescript-eslint/no-explicit-any -- PGlite rows are untyped */
import { beforeAll, describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { loadScopedWarehouseHeader } from "@/lib/services/warehouse-charges-server";
import { ensureWarehouseBillSerials } from "@/lib/services/warehouse-bill-server";

vi.mock("@/lib/api/scope-middleware", () => ({
  sessionSqlScope: () => ({ kind: "all" }),
  sqlScopeCondition: (sql: any) => sql`TRUE`,
}));

function databaseTag(db: any) {
  class Fragment {
    constructor(readonly compile: (params: unknown[]) => string) {}
    then<T>(resolve: (rows: any[]) => T, reject: (error: unknown) => never) {
      const params: unknown[] = [];
      return db.query(this.compile(params), params).then((r: any) => resolve(r.rows), reject);
    }
  }
  const tag = (parts: TemplateStringsArray, ...values: unknown[]) => new Fragment((params) => parts.reduce((text, part, i) => {
    const value = values[i - 1];
    return text + (!i ? "" : value instanceof Fragment ? value.compile(params) : "$" + params.push(value)) + part;
  }, ""));
  return Object.assign(tag, { unsafe: (text: string) => new Fragment(() => text) });
}

const W = "2a5e834a-d426-4ec7-8f3a-c79ef5acf321";
const ACC = "aa818ba0-7b92-4c61-b9fa-a82be14aad4c";
const AE = "582526d0-0375-41e9-8eba-ccbd2a5e3a0f";
let sql: any;

describe("loadScopedWarehouseHeader on the production column set", () => {
  beforeAll(async () => {
    const db = new PGlite();
    sql = databaseTag(db);
    await db.exec(`
      create table public.warehouses(id uuid primary key, account_id uuid, country_id uuid, warehouse_name text, warehouse_type text, full_address text,
        owner_name text, contact_number text, status text, warehouse_code text, deleted_at timestamptz);
      create table public.enterprise_accounts(id uuid primary key, name text, account_number text, code text, country_id uuid, country_branch_id uuid, city_branch_id uuid, deleted_at timestamptz);
      create table public.enterprise_account_warehouses(warehouse_id uuid, account_id uuid, is_primary bool);
      create table public.countries(id uuid primary key, name text, currency_code text, iso2 text, iso3 text);
      create table public.country_branches(id uuid primary key, name text);
      create table public.city_branches(id uuid primary key, name text, city_name text);
      -- production columns: company_logo_url, no logo_url
      create table public.country_company_profiles(id uuid primary key, country_id uuid, company_name text, company_logo_url text, is_active bool, deleted_at timestamptz);
      insert into public.countries values ('${AE}', 'United Arab Emirates', 'AED', 'AE', 'ARE');
      insert into public.enterprise_accounts values ('${ACC}', 'DAMAAN Warehouse', 'ACC-000069', 'AE-AEDU-WH-001', '${AE}', null, null, null);
      insert into public.warehouses values ('${W}', '${ACC}', '${AE}', 'DAMAAN Warehouse', 'Warehouse', '', '', '', 'Active', null, null);
    `);
  });

  it("returns the warehouse with its account, AED currency and AE iso even with no company profile", async () => {
    const h = await loadScopedWarehouseHeader(sql, { isSuperAdmin: true } as any, W);
    expect(h).toMatchObject({ warehouse_id: W, account_id: ACC, account_no: "ACC-000069", country_currency_code: "AED", country_iso: "AE", company_logo: "" });
    expect(h.company_name).toBe("DAMAAN GENERAL TRADING L.L.C");
  });

  it("reads the logo from company_logo_url and prefers the active, not deleted profile", async () => {
    await sql`insert into public.country_company_profiles values ('00000000-0000-4000-8000-000000000001', ${AE}, 'Old Co', 'old.png', false, now())`;
    await sql`insert into public.country_company_profiles values ('00000000-0000-4000-8000-000000000002', ${AE}, 'DGT UAE', 'logo.png', true, null)`;
    const h = await loadScopedWarehouseHeader(sql, { isSuperAdmin: true } as any, W);
    expect(h).toMatchObject({ company_name: "DGT UAE", company_logo: "logo.png", account_id: ACC });
  });

  it("writes the bill's 4 serials once from the shared allocator, and never fails a database without the columns", async () => {
    await sql`create table public.warehouse_bills(id uuid primary key, bill_no text)`;
    await sql`insert into public.warehouse_bills values ('00000000-0000-4000-8000-0000000000b1', 'WHB-AE-0001')`;
    const allocate = vi.fn(async () => ({ superAdminSerial: "WHB-SA-1", countrySerial: "AE-WHB-1", branchSerial: "DXB-WHB-1", entrySerial: "WHB/DXB/1" }));
    const scope = { countryId: AE, countryBranchId: null, cityBranchId: "00000000-0000-4000-8000-0000000000c1" };
    // migration 20261298 not applied yet: nothing is allocated and nothing throws
    expect(await ensureWarehouseBillSerials(sql, "00000000-0000-4000-8000-0000000000b1", scope, allocate)).toBeNull();
    expect(allocate).not.toHaveBeenCalled();
    await sql`alter table public.warehouse_bills add column super_admin_serial text, add column country_serial text, add column branch_serial text, add column entry_serial text`;
    await ensureWarehouseBillSerials(sql, "00000000-0000-4000-8000-0000000000b1", scope, allocate);
    expect(allocate).toHaveBeenCalledWith("warehouse_bills", { countryId: AE, branchKey: scope.cityBranchId, prefix: "WHB" });
    const [row] = await sql`select super_admin_serial, country_serial, branch_serial, entry_serial from public.warehouse_bills`;
    expect(row).toEqual({ super_admin_serial: "WHB-SA-1", country_serial: "AE-WHB-1", branch_serial: "DXB-WHB-1", entry_serial: "WHB/DXB/1" });
    await ensureWarehouseBillSerials(sql, "00000000-0000-4000-8000-0000000000b1", scope, allocate);
    expect(allocate).toHaveBeenCalledTimes(1); // written once, never re-allocated
  });
});
