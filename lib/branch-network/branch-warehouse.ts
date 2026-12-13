import { withLocalPg } from "@/lib/db/local-postgres";
import { allocateFormSerials } from "@/lib/services/form-serials";
// Reuses the account creation route as-is (numbers, approval chain, warehouse link and ledger all come from that handler).
import { POST as createEnterpriseAccount } from "@/app/api/erp/accounting/accounts/route";

export type BranchWarehouseInput = {
  countryId: string;
  countryBranchId: string;
  /** null for a main branch */
  cityBranchId: string | null;
  branchName: string;
  branchCode: string;
  currency: string;
  stateProvinceId: string | null;
  districtId: string | null;
  cityId: string | null;
  address: string | null;
  phone: string | null;
  actorId: string | null;
};

export type BranchWarehouseResult =
  | { created: true; existed: boolean; warehouseId: string | null; accountCode: string }
  | { created: false; reason: string };

const WAREHOUSE_CATEGORY_CODE = "WH";

/**
 * Gives a new Business branch its own warehouse and warehouse account, so both warehouse registers show it to that branch
 * (the registers take a warehouse's branch from its linked account).
 * Idempotent: a branch that already has a warehouse account keeps it and nothing is created.
 */
export async function createBranchWarehouse(request: Request, input: BranchWarehouseInput): Promise<BranchWarehouseResult> {
  const warehouseName = `${input.branchName} Warehouse`;

  const state = await withLocalPg(async (sql) => {
    const [account] = await sql`
      select code from public.enterprise_accounts
      where deleted_at is null and category = ${WAREHOUSE_CATEGORY_CODE}
        and ${input.cityBranchId
          ? sql`city_branch_id = ${input.cityBranchId}::uuid`
          : sql`city_branch_id is null and country_branch_id = ${input.countryBranchId}::uuid`}
      limit 1`;
    if (account) return { accountCode: String(account.code), warehouseId: null, categoryId: null };

    // A warehouse left without an account by an earlier attempt is picked up again instead of duplicated.
    const [sameName] = await sql`
      select w.id::text as id,
             (w.account_id is not null or exists (select 1 from public.enterprise_account_warehouses l where l.warehouse_id = w.id)) as linked
      from public.warehouses w
      where w.deleted_at is null and w.country_id = ${input.countryId}::uuid and lower(w.warehouse_name) = lower(${warehouseName})
      limit 1`;
    const [category] = await sql`
      select id::text as id from public.account_categories where code = ${WAREHOUSE_CATEGORY_CODE} and deleted_at is null limit 1`;

    let warehouseId: string | null = sameName && !sameName.linked ? String(sameName.id) : null;
    if (!warehouseId) {
      const name = sameName ? `${warehouseName} (${input.branchCode})` : warehouseName;
      const code = `WH-${input.branchCode}`;
      const [codeTaken] = await sql`
        select 1 from public.warehouses where deleted_at is null and upper(warehouse_code) = upper(${code}) limit 1`;
      const [row] = await sql`
        insert into public.warehouses (
          country_id, state_province_id, district_id, city_id, warehouse_code, warehouse_name, warehouse_type,
          full_address, contact_number, status, is_active, created_by
        ) values (
          ${input.countryId}::uuid, ${input.stateProvinceId}::uuid, ${input.districtId}::uuid, ${input.cityId}::uuid,
          ${codeTaken ? null : code}, ${name}, ${"General"}, ${input.address}, ${input.phone}, ${"Active"}, true, ${input.actorId}::uuid
        )
        returning id::text as id`;
      warehouseId = row ? String(row.id) : null;
      if (warehouseId) {
        try {
          const s = await allocateFormSerials("warehouses", { countryId: input.countryId, branchKey: input.countryBranchId });
          await sql`
            update public.warehouses
            set super_admin_serial = ${s.superAdminSerial ?? null}, country_serial = ${s.countrySerial ?? null},
                branch_serial = ${s.branchSerial ?? null}, entry_serial = ${s.entrySerial ?? null}
            where id = ${warehouseId}::uuid`;
        } catch {
          /* serials are display numbers; the warehouse stays usable without them */
        }
      }
    }
    return { accountCode: null, warehouseId, categoryId: category ? String(category.id) : null };
  });

  if (!state) return { created: false, reason: "Database is not available." };
  if (state.accountCode) return { created: true, existed: true, warehouseId: null, accountCode: state.accountCode };
  if (!state.warehouseId) return { created: false, reason: "Warehouse record was not created." };

  const res = await createEnterpriseAccount(
    new Request(new URL("/api/erp/accounting/accounts", request.url), {
      method: "POST",
      headers: {
        "content-type": "application/json",
        cookie: request.headers.get("cookie") ?? "",
        "x-erp-lang": request.headers.get("x-erp-lang") ?? ""
      },
      body: JSON.stringify({
        scope: input.cityBranchId ? "city_branch" : "main_branch",
        countryId: input.countryId,
        countryBranchId: input.countryBranchId,
        cityBranchId: input.cityBranchId ?? undefined,
        operationalDomain: "business",
        category: WAREHOUSE_CATEGORY_CODE,
        categoryId: state.categoryId ?? undefined,
        code: "AUTO",
        name: `${warehouseName} Account`,
        kind: "asset",
        currency: input.currency,
        warehouseId: state.warehouseId,
        contacts: []
      })
    }) as any
  );
  const json = (await res.json().catch(() => ({}))) as any;
  if (!res.ok) {
    return { created: false, reason: String(json?.error?.message ?? json?.message ?? `HTTP ${res.status}`) };
  }
  const data = json?.data ?? json;
  return { created: true, existed: false, warehouseId: state.warehouseId, accountCode: String(data.accountCode) };
}
